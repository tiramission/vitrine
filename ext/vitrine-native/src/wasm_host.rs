//! Wasmtime component host: loads `vitrine:site` plugins, wires the host interface, enforces
//! resource limits and call deadlines, and exposes typed calls into `site-api`.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock, Weak};
use std::time::{Duration, Instant};

use wasmtime::component::{Component, HasSelf, Linker};
use wasmtime::{Config, Engine, Store, StoreLimits, StoreLimitsBuilder};

use crate::allowlist::{validate_request_url, Allowlist};
use crate::http_engine::{
    self, HttpEngine, HttpFail, SingleRequest, MAX_HEADERS, MAX_REDIRECTS,
};
use crate::kv::{KvError, KvStore};
use crate::util::now_ms;

pub mod bindings {
    wasmtime::component::bindgen!({
        path: "wit/site-plugin.wit",
        world: "site-plugin",
    });
}

pub use bindings::vitrine::site::types as wit;

use wit::{
    Category, DownloadInfo, ErrorCode, HttpRequest, HttpResponse, LogLevel, Page, PageRequest,
    PostDetail, SiteError, SiteManifest, TlsProfile,
};

use crate::runtime::HostCore;

/// Host interface name every plugin must import (the only import a plugin may have).
pub const HOST_IMPORT: &str = "vitrine:site/host@1.0.0";
/// Implicit data-type interface import added by component encoding (no functions).
pub const TYPES_IMPORT: &str = "vitrine:site/types@1.0.0";
/// Exported interface name a plugin must provide.
pub const SITE_API_EXPORT: &str = "vitrine:site/site-api@1.0.0";
/// Memory limit for one plugin instance.
pub const MAX_PLUGIN_MEMORY: usize = 256 * 1024 * 1024;
/// Default per-call deadline.
pub const CALL_TIMEOUT_MS: u64 = 30_000;
/// Epoch tick period of the interruption watchdog.
pub const EPOCH_TICK: Duration = Duration::from_millis(50);
/// Deadline sentinel meaning "no deadline": large, yet small enough that wasmtime's
/// `current_epoch + delta` computation cannot overflow.
pub const EPOCH_NEVER: u64 = u64::MAX / 4;
/// Longest single log message kept.
pub const MAX_LOG_BYTES: usize = 4096;
/// Number of log entries kept per plugin.
pub const MAX_LOG_ENTRIES: usize = 500;

static ENGINE: OnceLock<Engine> = OnceLock::new();

/// Shared wasmtime engine with component model + epoch interruption, plus a background
/// watchdog thread that bumps the engine epoch every 50 ms so per-call deadlines can fire.
pub fn engine() -> &'static Engine {
    ENGINE.get_or_init(|| {
        let mut config = Config::new();
        config.wasm_component_model(true);
        config.epoch_interruption(true);
        config.wasm_gc(true);
        config.wasm_function_references(true);
        let engine = Engine::new(&config).expect("初始化 wasmtime 引擎失败");
        let ticker_engine = engine.clone();
        let _ = std::thread::Builder::new()
            .name("vitrine-epoch".into())
            .spawn(move || loop {
                std::thread::sleep(EPOCH_TICK);
                ticker_engine.increment_epoch();
            });
        engine
    })
}

/// One plugin log line.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub ts_ms: u64,
    pub level: String,
    pub message: String,
}

/// Store data for one plugin instance: everything the host interface can touch.
pub struct HostState {
    pub core: Weak<HostCore>,
    pub plugin_id: String,
    pub fetch_allow: Allowlist,
    pub media_allow: Allowlist,
    pub media_referer: Option<String>,
    pub kv: KvStore,
    pub logs: Arc<Mutex<Vec<LogEntry>>>,
    gates: HashMap<String, Instant>,
    limits: StoreLimits,
}

impl HostState {
    /// Builds the store state for one instance. `kv` is the plugin's persistent store.
    #[allow(clippy::too_many_arguments)]
    pub fn with_store(
        core: Weak<HostCore>,
        plugin_id: &str,
        fetch_allow: Allowlist,
        media_allow: Allowlist,
        media_referer: Option<String>,
        kv: KvStore,
        logs: Arc<Mutex<Vec<LogEntry>>>,
    ) -> Result<Self, String> {
        let limits = StoreLimitsBuilder::new()
            .memory_size(MAX_PLUGIN_MEMORY)
            .instances(4)
            .memories(4)
            .tables(8)
            .table_elements(200_000)
            .build();
        Ok(Self {
            core,
            plugin_id: plugin_id.to_string(),
            fetch_allow,
            media_allow,
            media_referer,
            kv,
            logs,
            gates: HashMap::new(),
            limits,
        })
    }
}

fn host_error(code: ErrorCode, message: impl Into<String>, retry_after_ms: Option<u64>) -> SiteError {
    SiteError {
        code,
        message: message.into(),
        retry_after_ms,
    }
}

fn map_kv_error(e: KvError) -> SiteError {
    let code = match e {
        KvError::TooLarge(_) => ErrorCode::TooLarge,
        KvError::StorageFull(_) => ErrorCode::StorageFull,
        KvError::Internal(_) => ErrorCode::Internal,
    };
    host_error(code, e.message().to_string(), None)
}

fn map_fail(f: HttpFail) -> SiteError {
    let code = match f.code {
        "timeout" => ErrorCode::Timeout,
        "forbidden" => ErrorCode::Forbidden,
        "too-large" => ErrorCode::TooLarge,
        "unsupported" => ErrorCode::Unsupported,
        "internal" => ErrorCode::Internal,
        "cancelled" => ErrorCode::Cancelled,
        _ => ErrorCode::Network,
    };
    SiteError {
        code,
        message: f.message,
        retry_after_ms: f.retry_after_ms,
    }
}

impl bindings::vitrine::site::host::Host for HostState {
    fn fetch(&mut self, req: HttpRequest) -> Result<HttpResponse, SiteError> {
        let Some(core) = self.core.upgrade() else {
            return Err(host_error(ErrorCode::Internal, "宿主正在关闭", None));
        };
        let proxy = core.proxy_settings();
        let engine: Arc<HttpEngine> = core.http_engine();

        let timeout_ms = req.timeout_ms.clamp(1_000, 60_000) as u64;
        let deadline = Instant::now() + Duration::from_millis(timeout_ms);
        if req.headers.len() > MAX_HEADERS {
            return Err(host_error(
                ErrorCode::Unsupported,
                format!("请求头数量超过 {MAX_HEADERS} 个上限"),
                None,
            ));
        }
        let mut method = req.method.to_ascii_uppercase();
        if method.is_empty() {
            method = "GET".into();
        }
        let mut body = req.body.clone();
        let profile = match req.profile {
            TlsProfile::Default => "default",
            TlsProfile::Browser => "browser",
            TlsProfile::Raw => "raw",
        };
        let mut url = req.url.clone();
        let mut hops = 0usize;

        loop {
            validate_request_url(&url).map_err(|e| host_error(ErrorCode::Unsupported, e, None))?;
            if !self.fetch_allow.allows_url(&url) {
                let host = url::Url::parse(&url)
                    .ok()
                    .and_then(|u| u.host_str().map(|s| s.to_string()))
                    .unwrap_or_else(|| url.clone());
                return Err(host_error(
                    ErrorCode::Forbidden,
                    format!("主机 `{host}` 不在 manifest.fetchHosts 白名单中"),
                    None,
                ));
            }
            let now = Instant::now();
            if now >= deadline {
                return Err(host_error(ErrorCode::Timeout, "请求超时", None));
            }
            let remaining = deadline - now;
            let single = SingleRequest {
                url: url.clone(),
                method: method.clone(),
                headers: req.headers.clone(),
                body: body.clone(),
                profile: profile.to_string(),
                timeout: remaining,
            };
            let resp = engine.send_once(&proxy, &single).map_err(|mut f| {
                if f.code == "timeout" {
                    f.message = format!("请求超时（{} 秒）", timeout_ms / 1000);
                }
                map_fail(f)
            })?;

            let is_redirect = matches!(resp.status, 301 | 302 | 303 | 307 | 308);
            if is_redirect {
                if let Some(location) = http_engine::header_value(&resp.headers, "location") {
                    hops += 1;
                    if hops > MAX_REDIRECTS {
                        return Err(host_error(
                            ErrorCode::Unsupported,
                            format!("重定向次数超过 {MAX_REDIRECTS} 次上限"),
                            None,
                        ));
                    }
                    let next = http_engine::resolve_location(&url, location)
                        .map_err(|e| host_error(ErrorCode::Parse, e, None))?;
                    // 303 always becomes GET; 301/302 turn POST into GET like browsers do.
                    if resp.status == 303
                        || (matches!(resp.status, 301 | 302) && method == "POST")
                    {
                        method = "GET".into();
                        body = None;
                    }
                    url = next;
                    continue;
                }
            }
            return Ok(HttpResponse {
                status: resp.status,
                headers: resp.headers,
                body: resp.body,
            });
        }
    }

    fn gate(&mut self, name: String, min_interval_ms: u32) -> Result<(), SiteError> {
        let interval = Duration::from_millis(min_interval_ms.min(60_000) as u64);
        if interval.is_zero() {
            self.gates.insert(name, Instant::now());
            return Ok(());
        }
        if let Some(last) = self.gates.get(&name).copied() {
            let elapsed = last.elapsed();
            if elapsed < interval {
                let wait = interval - elapsed;
                if wait > Duration::from_secs(120) {
                    return Err(host_error(ErrorCode::Timeout, "限速等待超过 120 秒", None));
                }
                std::thread::sleep(wait);
            }
        }
        self.gates.insert(name, Instant::now());
        Ok(())
    }

    fn kv_get(&mut self, key: String) -> Option<Vec<u8>> {
        self.kv.get(&key).ok().flatten()
    }

    fn kv_set(&mut self, key: String, value: Vec<u8>) -> Result<(), SiteError> {
        self.kv.set(&key, &value).map_err(map_kv_error)
    }

    fn kv_delete(&mut self, key: String) -> Result<(), SiteError> {
        self.kv.delete(&key).map_err(map_kv_error)
    }

    fn kv_keys(&mut self, prefix: String) -> Vec<String> {
        self.kv.keys(&prefix).unwrap_or_default()
    }

    fn now_ms(&mut self) -> u64 {
        now_ms()
    }

    fn log(&mut self, level: LogLevel, message: String) {
        let level = match level {
            LogLevel::Debug => "debug",
            LogLevel::Info => "info",
            LogLevel::Warn => "warn",
            LogLevel::Error => "error",
        };
        let message = crate::util::truncate_utf8(&message, MAX_LOG_BYTES);
        if let Ok(mut logs) = self.logs.lock() {
            logs.push(LogEntry {
                ts_ms: now_ms(),
                level: level.to_string(),
                message,
            });
            if logs.len() > MAX_LOG_ENTRIES {
                let overflow = logs.len() - MAX_LOG_ENTRIES;
                logs.drain(0..overflow);
            }
        }
    }
}

/// Failure of a plugin call.
#[derive(Debug, Clone)]
pub enum CallError {
    /// The plugin returned a structured `site-error`.
    Site(SiteError),
    /// The call trapped, timed out, or the instance is no longer usable.
    Fault { code: ErrorCode, message: String },
}

impl CallError {
    pub fn code(&self) -> ErrorCode {
        match self {
            CallError::Site(e) => e.code,
            CallError::Fault { code, .. } => *code,
        }
    }
    pub fn message(&self) -> &str {
        match self {
            CallError::Site(e) => &e.message,
            CallError::Fault { message, .. } => message,
        }
    }
    pub fn into_site_error(self) -> SiteError {
        match self {
            CallError::Site(e) => e,
            CallError::Fault { code, message } => host_error(code, message, None),
        }
    }
}

/// One instantiated plugin.
pub struct PluginInstance {
    store: Store<HostState>,
    bindings: bindings::SitePlugin,
    timeout_ms: u64,
}

impl PluginInstance {
    /// Loads, validates the world shape, instantiates, and calls `manifest()`.
    pub fn load(
        wasm: &[u8],
        state_factory: impl FnOnce(&SiteManifest) -> Result<HostState, String>,
    ) -> Result<(Self, SiteManifest), LoadError> {
        let engine = engine();
        let component = Component::new(engine, wasm).map_err(|e| {
            let text = format!("{e:?}");
            if text.contains("component") || text.contains("Component") {
                LoadError::Invalid(format!("不是有效的 WebAssembly 组件（component）：{text}"))
            } else {
                LoadError::Invalid(format!("无法解析 WebAssembly 文件：{text}"))
            }
        })?;
        let ty = component.component_type();
        for (name, _item) in ty.imports(engine) {
            // `types` is the data-type interface shared by host and site-api; wit-component adds
            // it as an implicit import instance next to the explicit `host` import.
            if name != HOST_IMPORT && name != TYPES_IMPORT {
                return Err(LoadError::Invalid(format!(
                    "插件导入了不允许的接口 `{name}`（只允许导入 {HOST_IMPORT}）"
                )));
            }
        }
        let mut has_api = false;
        for (name, item) in ty.exports(engine) {
            if name == SITE_API_EXPORT {
                if !matches!(item, wasmtime::component::types::ComponentItem::ComponentInstance(_)) {
                    return Err(LoadError::Invalid(format!(
                        "导出 `{name}` 不是接口实例"
                    )));
                }
                has_api = true;
            }
        }
        if !has_api {
            return Err(LoadError::Invalid(format!(
                "插件缺少必需导出 `{SITE_API_EXPORT}`"
            )));
        }

        let placeholder = HostState::with_store(
            Weak::new(),
            "probe",
            Allowlist::default(),
            Allowlist::default(),
            None,
            KvStore::default(),
            Arc::new(Mutex::new(Vec::new())),
        )
        .map_err(LoadError::Invalid)?;

        let mut linker: Linker<HostState> = Linker::new(engine);
        bindings::vitrine::site::host::add_to_linker::<HostState, HasSelf<HostState>>(
            &mut linker,
            |s| s,
        )
        .map_err(|e| LoadError::Invalid(format!("注册宿主接口失败：{e:?}")))?;

        let mut store = Store::new(engine, placeholder);
        store.limiter(|state| &mut state.limits);
        store.set_epoch_deadline(EPOCH_NEVER);

        let instance = bindings::SitePlugin::instantiate(&mut store, &component, &linker)
            .map_err(|e| LoadError::Invalid(format!("实例化插件失败：{e:?}")))?;
        let mut inst = Self {
            store,
            bindings: instance,
            timeout_ms: CALL_TIMEOUT_MS,
        };
        // First manifest call runs with the placeholder state (no KV / no network yet).
        let manifest = match inst.raw_manifest() {
            Ok(m) => m,
            Err(e) => {
                return Err(LoadError::Invalid(format!(
                    "读取 manifest() 失败：{}",
                    e.message()
                )));
            }
        };

        // Re-instantiate with real host state bound to the validated manifest.
        let state = state_factory(&manifest).map_err(LoadError::Invalid)?;
        let mut store = Store::new(engine, state);
        store.limiter(|s| &mut s.limits);
        store.set_epoch_deadline(EPOCH_NEVER);
        let instance = bindings::SitePlugin::instantiate(&mut store, &component, &linker)
            .map_err(|e| LoadError::Invalid(format!("实例化插件失败：{e:?}")))?;
        let inst = Self {
            store,
            bindings: instance,
            timeout_ms: CALL_TIMEOUT_MS,
        };
        Ok((inst, manifest))
    }

    /// Overrides the per-call deadline (diagnostics and tests).
    pub fn set_timeout_ms(&mut self, ms: u64) {
        self.timeout_ms = ms.clamp(200, 120_000);
    }

    fn raw_manifest(&mut self) -> Result<SiteManifest, CallError> {
        self.run(self.timeout_ms, |store, b| {
            b.vitrine_site_site_api().call_manifest(store)
        })
    }

    /// Runs `f` with a per-call epoch deadline. Resets the deadline afterwards.
    fn run<T>(
        &mut self,
        timeout_ms: u64,
        f: impl FnOnce(
            &mut Store<HostState>,
            &bindings::SitePlugin,
        ) -> wasmtime::Result<T>,
    ) -> Result<T, CallError> {
        let ticks = timeout_ms / (EPOCH_TICK.as_millis() as u64) + 2;
        self.store.set_epoch_deadline(ticks);
        let result = f(&mut self.store, &self.bindings);
        self.store.set_epoch_deadline(EPOCH_NEVER);
        match result {
            Ok(v) => Ok(v),
            Err(e) => {
                let text = format!("{e:?}");
                let lower = text.to_ascii_lowercase();
                if lower.contains("epoch") || lower.contains("interrupt") {
                    Err(CallError::Fault {
                        code: ErrorCode::Timeout,
                        message: format!("插件调用超时（{} 秒）", timeout_ms / 1000),
                    })
                } else if lower.contains("memory") && lower.contains("limit") {
                    Err(CallError::Fault {
                        code: ErrorCode::TooLarge,
                        message: "插件内存超过 256 MiB 上限".into(),
                    })
                } else {
                    Err(CallError::Fault {
                        code: ErrorCode::Internal,
                        message: format!("插件运行异常：{text}"),
                    })
                }
            }
        }
    }

    fn site_call<T>(
        &mut self,
        f: impl FnOnce(
            &mut Store<HostState>,
            &bindings::SitePlugin,
        ) -> wasmtime::Result<Result<T, SiteError>>,
    ) -> Result<T, CallError> {
        let timeout = self.timeout_ms;
        let outer = self.run(timeout, f)?;
        outer.map_err(CallError::Site)
    }

    pub fn manifest(&mut self) -> Result<SiteManifest, CallError> {
        self.site_call_manifest()
    }
    fn site_call_manifest(&mut self) -> Result<SiteManifest, CallError> {
        self.raw_manifest()
    }

    pub fn list_posts(&mut self, req: PageRequest) -> Result<Page, CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_list_posts(s, &req))
    }

    pub fn categories(&mut self) -> Result<Vec<Category>, CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_categories(s))
    }

    pub fn detail(&mut self, id: &str) -> Result<PostDetail, CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_detail(s, id))
    }

    pub fn unlock(&mut self, id: &str, password: &str) -> Result<PostDetail, CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_unlock(s, id, password))
    }

    pub fn resolve_download(&mut self, url: &str) -> Result<DownloadInfo, CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_resolve_download(s, url))
    }

    pub fn tick(&mut self, now: u64) -> Result<Option<u32>, CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_tick(s, now))
    }

    pub fn on_enable(&mut self) -> Result<(), CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_on_enable(s))
    }

    pub fn on_disable(&mut self) -> Result<(), CallError> {
        self.site_call(|s, b| b.vitrine_site_site_api().call_on_disable(s))
    }

    /// Access to the store state (for tests / diagnostics).
    pub fn state(&mut self) -> &mut HostState {
        self.store.data_mut()
    }
}

/// Why a plugin file could not be loaded.
#[derive(Debug, Clone)]
pub enum LoadError {
    /// The file is not a valid plugin component or fails validation.
    Invalid(String),
}

impl LoadError {
    pub fn message(&self) -> &str {
        match self {
            LoadError::Invalid(m) => m,
        }
    }
}

/// Validated manifest (raw + parsed allow-lists).
#[derive(Debug, Clone)]
pub struct ValidatedManifest {
    pub raw: SiteManifest,
    pub fetch: Allowlist,
    pub media: Allowlist,
    pub fetch_hosts: Vec<String>,
    pub media_hosts: Vec<String>,
    pub tick_interval_ms: Option<u32>,
    pub homepage: Option<String>,
    pub author: Option<String>,
    pub description: String,
}

/// The `id` rule from the spec: `^[a-z][a-z0-9-]{1,31}$`.
pub fn valid_plugin_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    if bytes.len() < 2 || bytes.len() > 32 {
        return false;
    }
    if !bytes[0].is_ascii_lowercase() {
        return false;
    }
    bytes[1..]
        .iter()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-')
}

/// SemVer 2.0.0 (major.minor.patch with optional pre-release / build).
pub fn valid_semver(v: &str) -> bool {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        regex::Regex::new(
            r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$",
        )
        .unwrap()
    });
    v.len() <= 64 && re.is_match(v)
}

/// Parses a SemVer string into comparable (major, minor, patch, prerelease) parts.
pub fn compare_semver(a: &str, b: &str) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    fn split(v: &str) -> (u64, u64, u64, Option<String>) {
        let v = v.split('+').next().unwrap_or(v);
        let (core, pre) = match v.split_once('-') {
            Some((c, p)) => (c, Some(p.to_string())),
            None => (v, None),
        };
        let mut it = core.split('.').map(|s| s.parse::<u64>().unwrap_or(0));
        (
            it.next().unwrap_or(0),
            it.next().unwrap_or(0),
            it.next().unwrap_or(0),
            pre,
        )
    }
    let (amaj, amin, apat, apre) = split(a);
    let (bmaj, bmin, bpat, bpre) = split(b);
    let core = (amaj, amin, apat).cmp(&(bmaj, bmin, bpat));
    if core != Ordering::Equal {
        return core;
    }
    match (apre, bpre) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(x), Some(y)) => x.cmp(&y),
    }
}

/// Validates a manifest returned by a plugin. Errors are user-facing Chinese messages.
pub fn validate_manifest(m: &SiteManifest) -> Result<ValidatedManifest, String> {
    if !valid_plugin_id(&m.id) {
        return Err(format!(
            "清单 id `{}` 不合法（需匹配 ^[a-z][a-z0-9-]{{1,31}}$）",
            m.id
        ));
    }
    let name = m.name.trim();
    if name.is_empty() || name.chars().count() > 64 {
        return Err("清单 name 需为 1–64 个字符".into());
    }
    if !valid_semver(&m.version) {
        return Err(format!("清单 version `{}` 不是有效的 SemVer（如 1.0.0）", m.version));
    }
    if m.api_version != 1 {
        return Err(format!(
            "插件 api-version 为 {}，当前宿主只支持 api-version 1",
            m.api_version
        ));
    }
    if m.description.chars().count() > 2000 {
        return Err("清单 description 超过 2000 个字符".into());
    }
    if let Some(author) = &m.author {
        if author.chars().count() > 64 {
            return Err("清单 author 超过 64 个字符".into());
        }
    }
    if let Some(homepage) = &m.homepage {
        if homepage.len() > 512 || !(homepage.starts_with("https://") || homepage.starts_with("http://")) {
            return Err("清单 homepage 需为 http(s) 链接且不超过 512 个字符".into());
        }
    }
    if m.media_referer.as_ref().is_some_and(|r| r.len() > 512 || r.contains(['\r', '\n'])) {
        return Err("清单 media-referer 不合法".into());
    }
    let fetch = Allowlist::parse(&m.fetch_hosts)
        .map_err(|e| format!("清单 fetch-hosts 不合法：{e}"))?;
    let media = Allowlist::parse(&m.media_hosts)
        .map_err(|e| format!("清单 media-hosts 不合法：{e}"))?;
    if let Some(tick) = m.tick_interval_ms {
        if !(1_000..=86_400_000).contains(&tick) {
            return Err(format!(
                "清单 tick-interval-ms 为 {tick}，需在 1000–86400000 之间"
            ));
        }
    }
    Ok(ValidatedManifest {
        fetch_hosts: fetch.canonical(),
        media_hosts: media.canonical(),
        fetch,
        media,
        tick_interval_ms: m.tick_interval_ms,
        homepage: m.homepage.clone(),
        author: m.author.clone(),
        description: m.description.clone(),
        raw: m.clone(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn id_rule() {
        assert!(valid_plugin_id("ab"));
        assert!(valid_plugin_id("fixture-site"));
        assert!(valid_plugin_id("a1"));
        assert!(!valid_plugin_id("a"));
        assert!(!valid_plugin_id("Abc"));
        assert!(!valid_plugin_id("1abc"));
        assert!(!valid_plugin_id("a_b"));
        assert!(!valid_plugin_id(&"a".repeat(33)));
    }

    #[test]
    fn semver() {
        assert!(valid_semver("1.0.0"));
        assert!(valid_semver("0.1.0-beta.1+build.5"));
        assert!(!valid_semver("1.0"));
        assert!(!valid_semver("v1.0.0"));
        assert!(!valid_semver("01.0.0"));
        use std::cmp::Ordering::*;
        assert_eq!(compare_semver("1.0.0", "1.0.1"), Less);
        assert_eq!(compare_semver("1.10.0", "1.9.0"), Greater);
        assert_eq!(compare_semver("1.0.0", "1.0.0"), Equal);
        assert_eq!(compare_semver("1.0.0-beta", "1.0.0"), Less);
    }
}
