//! HTTP transport for plugins and media downloads.
//!
//! Built on `reqwest::blocking` with rustls (ring provider). Redirects are never followed
//! automatically: the caller validates every hop against the plugin's host allow-list. Clients
//! are cached per proxy configuration and rebuilt whenever the user changes proxy settings.

use std::io::{Read, Write};
use std::sync::{Mutex, Once};
use std::time::{Duration, Instant};

use reqwest::blocking::Client;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::redirect::Policy;

/// Upper bound for any response body read by the host.
pub const MAX_RESPONSE_BYTES: usize = 8 * 1024 * 1024;
/// Upper bound for a plugin-supplied request body.
pub const MAX_REQUEST_BYTES: usize = 1024 * 1024;
/// Upper bound for the number of redirects followed.
pub const MAX_REDIRECTS: usize = 10;
/// Upper bound for plugin-supplied request headers.
pub const MAX_HEADERS: usize = 64;
/// Default UA for the `default` and `raw` TLS profiles.
pub const DEFAULT_UA: &str = concat!(
    "Vitrine/",
    env!("CARGO_PKG_VERSION"),
    " (+https://github.com/tiramission/vitrine)"
);
/// Browser-like UA used by the `browser` profile.
pub const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

static CRYPTO_INIT: Once = Once::new();

/// Installs the rustls ring crypto provider once. Safe to call from any thread.
pub fn ensure_crypto_provider() {
    CRYPTO_INIT.call_once(|| {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
}

/// Proxy configuration snapshot used as the client cache key.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ProxySettings {
    pub mode: String,
    pub url: String,
}

/// A fully prepared single HTTP request (no redirect following).
#[derive(Debug, Clone)]
pub struct SingleRequest {
    pub url: String,
    pub method: String,
    pub headers: Vec<(String, String)>,
    pub body: Option<Vec<u8>>,
    pub profile: String,
    pub timeout: Duration,
}

/// Raw response of one hop.
#[derive(Debug, Clone)]
pub struct RawResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

/// Engine error mapped onto plugin error codes by the caller.
#[derive(Debug, Clone)]
pub struct HttpFail {
    pub code: &'static str,
    pub message: String,
    pub retry_after_ms: Option<u64>,
}

impl HttpFail {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            retry_after_ms: None,
        }
    }
}

/// Blocking HTTP client cache keyed by proxy configuration.
#[derive(Default)]
pub struct HttpEngine {
    clients: Mutex<Vec<(ProxySettings, Client)>>,
}

impl HttpEngine {
    pub fn new() -> Self {
        Self::default()
    }

    fn client_for(&self, proxy: &ProxySettings) -> Result<Client, HttpFail> {
        if let Ok(cache) = self.clients.lock()
            && let Some((_, client)) = cache.iter().find(|(k, _)| k == proxy)
        {
            return Ok(client.clone());
        }
        let client = build_client(proxy)?;
        if let Ok(mut cache) = self.clients.lock() {
            // Keep at most one client per proxy configuration; usually there is exactly one.
            cache.retain(|(k, _)| k != proxy);
            cache.push((proxy.clone(), client.clone()));
        }
        Ok(client)
    }

    /// Performs one request without following redirects.
    pub fn send_once(
        &self,
        proxy: &ProxySettings,
        req: &SingleRequest,
    ) -> Result<RawResponse, HttpFail> {
        crate::allowlist::validate_request_url(&req.url)
            .map_err(|e| HttpFail::new("unsupported", e))?;
        if let Some(body) = &req.body
            && body.len() > MAX_REQUEST_BYTES
        {
            return Err(HttpFail::new(
                "too-large",
                format!("请求体超过 {} KiB 上限", MAX_REQUEST_BYTES / 1024),
            ));
        }
        if req.headers.len() > MAX_HEADERS {
            return Err(HttpFail::new(
                "unsupported",
                format!("请求头数量超过 {MAX_HEADERS} 个上限"),
            ));
        }
        let client = self.client_for(proxy)?;
        let method = match req.method.to_ascii_uppercase().as_str() {
            "GET" => reqwest::Method::GET,
            "POST" => reqwest::Method::POST,
            "PUT" => reqwest::Method::PUT,
            "DELETE" => reqwest::Method::DELETE,
            "PATCH" => reqwest::Method::PATCH,
            "HEAD" => reqwest::Method::HEAD,
            "OPTIONS" => reqwest::Method::OPTIONS,
            other => {
                return Err(HttpFail::new(
                    "unsupported",
                    format!("不支持的请求方法 `{other}`"),
                ));
            }
        };

        let mut builder = client
            .request(method.clone(), &req.url)
            .timeout(req.timeout);

        // Default headers per profile; plugin-supplied headers override them case-insensitively.
        let mut default_headers: Vec<(String, String)> = vec![
            ("user-agent".into(), DEFAULT_UA.into()),
            ("accept".into(), "*/*".into()),
            ("accept-language".into(), "zh-CN,zh;q=0.9,en;q=0.8".into()),
        ];
        if req.profile == "browser" {
            default_headers = vec![
                ("user-agent".into(), BROWSER_UA.into()),
                (
                    "accept".into(),
                    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8"
                        .into(),
                ),
                ("accept-language".into(), "zh-CN,zh;q=0.9,en;q=0.8".into()),
                ("sec-fetch-dest".into(), "document".into()),
                ("sec-fetch-mode".into(), "navigate".into()),
                ("sec-fetch-site".into(), "none".into()),
                ("upgrade-insecure-requests".into(), "1".into()),
            ];
        }
        let overridden: Vec<String> = req
            .headers
            .iter()
            .map(|(k, _)| k.to_ascii_lowercase())
            .collect();
        let mut headers = HeaderMap::new();
        for (name, value) in &default_headers {
            if overridden.contains(name) {
                continue;
            }
            // `accept-encoding` is left to reqwest so its decompression features stay transparent.
            if let (Ok(n), Ok(v)) = (
                HeaderName::from_bytes(name.as_bytes()),
                HeaderValue::from_str(value),
            ) {
                headers.insert(n, v);
            }
        }
        for (name, value) in &req.headers {
            let lower = name.to_ascii_lowercase();
            // Host and Content-Length are managed by the transport layer.
            if lower == "host" || lower == "content-length" || lower == "accept-encoding" {
                continue;
            }
            let n = HeaderName::from_bytes(name.as_bytes())
                .map_err(|_| HttpFail::new("unsupported", format!("无效的请求头名 `{name}`")))?;
            let v = HeaderValue::from_str(value)
                .map_err(|_| HttpFail::new("unsupported", format!("请求头 `{name}` 含无效字符")))?;
            headers.insert(n, v);
        }
        builder = builder.headers(headers);
        if let Some(body) = &req.body
            && method != reqwest::Method::GET
            && method != reqwest::Method::HEAD
        {
            builder = builder.body(body.clone());
        }

        let started = Instant::now();
        let response = builder
            .send()
            .map_err(|e| classify_reqwest_error(&e, started, req.timeout))?;
        let status = response.status().as_u16();
        let mut out_headers = Vec::new();
        for (name, value) in response.headers() {
            out_headers.push((
                name.as_str().to_string(),
                String::from_utf8_lossy(value.as_bytes()).to_string(),
            ));
        }
        let mut body = Vec::new();
        let mut reader = response.take((MAX_RESPONSE_BYTES + 1) as u64);
        reader.read_to_end(&mut body).map_err(|e| {
            let timed_out = started.elapsed() >= req.timeout;
            HttpFail::new(
                if timed_out { "timeout" } else { "network" },
                format!("读取响应失败: {e}"),
            )
        })?;
        if body.len() > MAX_RESPONSE_BYTES {
            return Err(HttpFail::new(
                "too-large",
                format!("响应体超过 {} MiB 上限", MAX_RESPONSE_BYTES / (1024 * 1024)),
            ));
        }
        Ok(RawResponse {
            status,
            headers: out_headers,
            body,
        })
    }
}

fn classify_reqwest_error(err: &reqwest::Error, started: Instant, timeout: Duration) -> HttpFail {
    if err.is_timeout() || started.elapsed() >= timeout {
        return HttpFail::new("timeout", "请求超时");
    }
    let msg = error_chain(err);
    HttpFail::new("network", format!("网络请求失败: {msg}"))
}

fn error_chain(err: &dyn std::error::Error) -> String {
    let mut parts = vec![err.to_string()];
    let mut source = err.source();
    while let Some(e) = source {
        let s = e.to_string();
        if !parts.iter().any(|p| p == &s) {
            parts.push(s);
        }
        source = e.source();
    }
    parts.join(": ")
}

/// The ring-backed crypto provider (chosen over aws-lc-rs for simple cross-compilation to Android).
#[allow(deprecated)]
fn ring_provider() -> std::sync::Arc<rustls::crypto::CryptoProvider> {
    std::sync::Arc::new(rustls::crypto::ring::default_provider())
}

/// Builds a self-contained rustls configuration from the compiled-in Mozilla root store.
///
/// We deliberately do not use reqwest's default `rustls-platform-verifier`: on Android it
/// calls into a JNI bridge that the embedding app has to initialise. NSH's Android host does
/// not, so constructing a client panicked inside reqwest's event-loop thread and every request
/// surfaced as `后台任务失败：task N panicked with message "event loop thread panicked"`.
/// A bundled root store behaves identically on Windows, Linux and Android and needs no host
/// integration. ALPN is set explicitly because a preconfigured config bypasses reqwest's defaults.
pub(crate) fn tls_config() -> Result<rustls::ClientConfig, String> {
    ensure_crypto_provider();
    let mut roots = rustls::RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    if roots.is_empty() {
        return Err("内置 TLS 根证书为空".into());
    }
    let provider = ring_provider();
    let mut config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|e| format!("初始化 TLS 协议版本失败: {e}"))?
        .with_root_certificates(roots)
        .with_no_client_auth();
    config.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
    Ok(config)
}

fn build_client(proxy: &ProxySettings) -> Result<Client, HttpFail> {
    ensure_crypto_provider();
    let mode = proxy.mode.clone();
    let url = proxy.url.clone();
    // Build the blocking client on a fresh thread so no tokio runtime context is inherited.
    let joined = std::thread::Builder::new()
        .name("vitrine-http-build".into())
        .spawn(move || -> Result<Client, String> {
            let mut builder = Client::builder()
                .redirect(Policy::none())
                .connect_timeout(Duration::from_secs(10))
                .pool_max_idle_per_host(4)
                .tcp_keepalive(Duration::from_secs(30))
                .use_preconfigured_tls(tls_config()?);
            builder = match mode.as_str() {
                "direct" => builder.no_proxy(),
                "custom" => {
                    let p = reqwest::Proxy::all(&url).map_err(|e| format!("代理地址无效: {e}"))?;
                    builder.proxy(p)
                }
                // `system` (and any unexpected value) keeps reqwest's system proxy detection.
                _ => builder,
            };
            builder
                .build()
                .map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))
        })
        .map_err(|e| HttpFail::new("internal", format!("启动网络线程失败: {e}")))?;
    match joined.join() {
        Ok(Ok(client)) => Ok(client),
        Ok(Err(msg)) => Err(HttpFail::new("internal", msg)),
        Err(_) => Err(HttpFail::new("internal", "网络线程异常退出")),
    }
}

/// Outcome of a streaming download (body already written to disk for 2xx responses).
#[derive(Debug, Clone)]
pub struct StreamOutcome {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub bytes: u64,
}

/// Maps an I/O error while writing to disk onto a descriptive fail code.
pub fn classify_io_error(err: &std::io::Error, context: &str) -> HttpFail {
    let raw = err.raw_os_error().unwrap_or(0);
    // Windows ERROR_DISK_FULL (112) / ERROR_HANDLE_DISK_FULL (39); Unix ENOSPC (28), EDQUOT (122).
    if err.kind() == std::io::ErrorKind::StorageFull || matches!(raw, 112 | 39 | 28 | 122) {
        return HttpFail::new("disk-full", format!("{context}：磁盘空间不足"));
    }
    if err.kind() == std::io::ErrorKind::PermissionDenied || raw == 5 {
        return HttpFail::new("permission-denied", format!("{context}：没有写入权限"));
    }
    HttpFail::new("io", format!("{context}：{err}"))
}

impl HttpEngine {
    /// Downloads `url` into `dest` (via a `.partial` sibling that is renamed on success),
    /// following up to 10 redirects. `validate_hop` is consulted for the initial URL and every
    /// redirect target before any bytes are requested. `on_progress(bytes, total)` returning
    /// `false` cancels the transfer (reported as code `cancelled`).
    #[allow(clippy::too_many_arguments)]
    pub fn stream_to_file<V, P>(
        &self,
        proxy: &ProxySettings,
        url: &str,
        headers: &[(String, String)],
        profile: &str,
        overall_timeout: Duration,
        max_bytes: u64,
        mut validate_hop: V,
        dest: &std::path::Path,
        mut on_progress: P,
    ) -> Result<StreamOutcome, HttpFail>
    where
        V: FnMut(&str) -> Result<(), HttpFail>,
        P: FnMut(u64, Option<u64>) -> bool,
    {
        let client = self.client_for(proxy)?;
        let mut url = url.to_string();
        let mut hops = 0usize;
        loop {
            validate_hop(&url)?;
            let mut builder = client.get(&url).timeout(overall_timeout);
            let mut header_map = HeaderMap::new();
            let overridden: Vec<String> = headers
                .iter()
                .map(|(k, _)| k.to_ascii_lowercase())
                .collect();
            let defaults: Vec<(&str, &str)> = if profile == "browser" {
                vec![
                    ("user-agent", BROWSER_UA),
                    (
                        "accept",
                        "image/avif,image/webp,image/apng,image/*,video/*,*/*;q=0.8",
                    ),
                    ("accept-language", "zh-CN,zh;q=0.9,en;q=0.8"),
                    ("referer", ""),
                ]
            } else {
                vec![
                    ("user-agent", DEFAULT_UA),
                    ("accept", "*/*"),
                    ("accept-language", "zh-CN,zh;q=0.9,en;q=0.8"),
                ]
            };
            for (name, value) in defaults {
                if value.is_empty() || overridden.contains(&name.to_string()) {
                    continue;
                }
                if let (Ok(n), Ok(v)) = (
                    HeaderName::from_bytes(name.as_bytes()),
                    HeaderValue::from_str(value),
                ) {
                    header_map.insert(n, v);
                }
            }
            for (name, value) in headers {
                let lower = name.to_ascii_lowercase();
                if lower == "host" || lower == "content-length" || lower == "accept-encoding" {
                    continue;
                }
                if let (Ok(n), Ok(v)) = (
                    HeaderName::from_bytes(name.as_bytes()),
                    HeaderValue::from_str(value),
                ) {
                    header_map.insert(n, v);
                }
            }
            builder = builder.headers(header_map);
            let started = Instant::now();
            let mut response = builder
                .send()
                .map_err(|e| classify_reqwest_error(&e, started, overall_timeout))?;
            let status = response.status().as_u16();
            let out_headers: Vec<(String, String)> = response
                .headers()
                .iter()
                .map(|(k, v)| {
                    (
                        k.as_str().to_string(),
                        String::from_utf8_lossy(v.as_bytes()).to_string(),
                    )
                })
                .collect();
            if matches!(status, 301 | 302 | 303 | 307 | 308)
                && let Some(location) = header_value(&out_headers, "location")
            {
                hops += 1;
                if hops > MAX_REDIRECTS {
                    return Err(HttpFail::new(
                        "unsupported",
                        format!("重定向次数超过 {MAX_REDIRECTS} 次上限"),
                    ));
                }
                url = resolve_location(&url, location).map_err(|e| HttpFail::new("parse", e))?;
                continue;
            }
            if !(200..=299).contains(&status) {
                return Ok(StreamOutcome {
                    status,
                    headers: out_headers,
                    bytes: 0,
                });
            }
            let total = header_value(&out_headers, "content-length")
                .and_then(|v| v.trim().parse::<u64>().ok());
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| classify_io_error(&e, "创建下载目录失败"))?;
            }
            let partial = partial_path(dest);
            let mut file = std::fs::File::create(&partial)
                .map_err(|e| classify_io_error(&e, "创建文件失败"))?;
            let mut written: u64 = 0;
            let mut buf = vec![0u8; 64 * 1024];
            let result: Result<u64, HttpFail> = (|| {
                loop {
                    let n = match response.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) => n,
                        Err(e) => {
                            let timed_out = started.elapsed() >= overall_timeout;
                            return Err(HttpFail::new(
                                if timed_out { "timeout" } else { "network" },
                                format!("下载中断: {e}"),
                            ));
                        }
                    };
                    written += n as u64;
                    if written > max_bytes {
                        return Err(HttpFail::new(
                            "too-large",
                            format!("文件超过 {} 上限", crate::util::format_bytes(max_bytes)),
                        ));
                    }
                    file.write_all(&buf[..n])
                        .map_err(|e| classify_io_error(&e, "写入文件失败"))?;
                    if !on_progress(written, total) {
                        return Err(HttpFail::new("cancelled", "下载已取消"));
                    }
                }
                file.flush()
                    .map_err(|e| classify_io_error(&e, "写入文件失败"))?;
                let _ = file.sync_all();
                Ok(written)
            })();
            drop(file);
            match result {
                Ok(bytes) => {
                    if dest.exists() {
                        let _ = std::fs::remove_file(dest);
                    }
                    if let Err(e) = std::fs::rename(&partial, dest) {
                        let _ = std::fs::remove_file(&partial);
                        return Err(classify_io_error(&e, "保存文件失败"));
                    }
                    return Ok(StreamOutcome {
                        status,
                        headers: out_headers,
                        bytes,
                    });
                }
                Err(e) => {
                    let _ = std::fs::remove_file(&partial);
                    return Err(e);
                }
            }
        }
    }
}

/// Sibling path used while a file is being downloaded.
pub fn partial_path(dest: &std::path::Path) -> std::path::PathBuf {
    let name = dest
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".into());
    dest.with_file_name(format!(".{name}.partial"))
}

/// Extracts a header value (case-insensitive) from a raw header list.
pub fn header_value<'a>(headers: &'a [(String, String)], name: &str) -> Option<&'a str> {
    headers
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(name))
        .map(|(_, v)| v.as_str())
}

/// Resolves a `Location` header against the URL it was received from.
pub fn resolve_location(base: &str, location: &str) -> Result<String, String> {
    let base_url = url::Url::parse(base).map_err(|_| "当前 URL 无效".to_string())?;
    let joined = base_url
        .join(location.trim())
        .map_err(|_| "重定向地址无效".to_string())?;
    Ok(joined.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    /// Minimal one-shot HTTP server on localhost; handles `expect` connections sequentially.
    fn spawn_server(responses: Vec<String>) -> (String, std::thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = std::thread::spawn(move || {
            use std::io::{Read, Write};
            for resp in responses {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = [0u8; 4096];
                let mut data = Vec::new();
                // Read until end of headers.
                loop {
                    let n = stream.read(&mut buf).unwrap();
                    if n == 0 {
                        break;
                    }
                    data.extend_from_slice(&buf[..n]);
                    if data.windows(4).any(|w| w == b"\r\n\r\n") {
                        break;
                    }
                }
                stream.write_all(resp.as_bytes()).unwrap();
            }
        });
        (format!("http://127.0.0.1:{}", addr.port()), handle)
    }

    fn ok_response(body: &str) -> String {
        format!(
            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        )
    }

    #[test]
    fn sends_request_and_reads_body() {
        let (base, handle) = spawn_server(vec![ok_response("hello")]);
        let engine = HttpEngine::new();
        let resp = engine
            .send_once(
                &ProxySettings {
                    mode: "direct".into(),
                    url: String::new(),
                },
                &SingleRequest {
                    url: format!("{base}/x"),
                    method: "GET".into(),
                    headers: vec![],
                    body: None,
                    profile: "default".into(),
                    timeout: Duration::from_secs(5),
                },
            )
            .unwrap();
        assert_eq!(resp.status, 200);
        assert_eq!(resp.body, b"hello");
        assert_eq!(
            header_value(&resp.headers, "content-type"),
            Some("text/plain")
        );
        handle.join().unwrap();
    }

    #[test]
    fn rejects_large_response() {
        let big = "x".repeat(MAX_RESPONSE_BYTES + 10);
        let (base, handle) = spawn_server(vec![ok_response(&big)]);
        let engine = HttpEngine::new();
        let err = engine
            .send_once(
                &ProxySettings {
                    mode: "direct".into(),
                    url: String::new(),
                },
                &SingleRequest {
                    url: format!("{base}/big"),
                    method: "GET".into(),
                    headers: vec![],
                    body: None,
                    profile: "default".into(),
                    timeout: Duration::from_secs(10),
                },
            )
            .unwrap_err();
        assert_eq!(err.code, "too-large");
        handle.join().unwrap();
    }

    #[test]
    fn invalid_url_is_unsupported() {
        let engine = HttpEngine::new();
        let err = engine
            .send_once(
                &ProxySettings {
                    mode: "direct".into(),
                    url: String::new(),
                },
                &SingleRequest {
                    url: "ftp://example.com/x".into(),
                    method: "GET".into(),
                    headers: vec![],
                    body: None,
                    profile: "default".into(),
                    timeout: Duration::from_secs(5),
                },
            )
            .unwrap_err();
        assert_eq!(err.code, "unsupported");
    }

    #[test]
    fn resolves_locations() {
        assert_eq!(
            resolve_location("https://a.com/x/y.jpg", "/z/w.jpg").unwrap(),
            "https://a.com/z/w.jpg"
        );
        assert_eq!(
            resolve_location("https://a.com/x/y.jpg", "https://b.com/q").unwrap(),
            "https://b.com/q"
        );
    }

    #[test]
    fn build_client_uses_bundled_roots_without_platform_verifier() {
        // Regression test for the Android panic: the client must build on any platform
        // without relying on rustls-platform-verifier's JNI bridge.
        let cfg = tls_config().expect("bundled roots build a TLS config");
        assert!(cfg.alpn_protocols.iter().any(|p| p == b"h2"));
        assert!(cfg.alpn_protocols.iter().any(|p| p == b"http/1.1"));

        for mode in ["direct", "custom", "system"] {
            let proxy = ProxySettings {
                mode: mode.into(),
                url: if mode == "custom" {
                    "http://127.0.0.1:7890".into()
                } else {
                    String::new()
                },
            };
            let client = build_client(&proxy).unwrap_or_else(|e| panic!("{mode}: {e:?}"));
            drop(client);
        }
    }
}
