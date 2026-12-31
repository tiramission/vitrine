//! Host allow-list parsing and matching for plugin manifests and `resolve-download` results.
//!
//! Pattern grammar (from the plugin spec):
//! - `example.com`        exact host, any port
//! - `example.com:8443`   exact host, that port only
//! - `*.example.com`      any sub-domain (not the apex itself), any port
//! - `127.0.0.1` / `[::1]:9000`  IP literals match precisely
//!
//! Host names are compared case-insensitively after IDN → punycode normalization.

use std::fmt;
use url::{Host, Url};

#[derive(Debug, Clone, PartialEq, Eq)]
enum HostKind {
    Domain(String),
    Wildcard(String),
    Ip(IpAddrKey),
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum IpAddrKey {
    V4(std::net::Ipv4Addr),
    V6(std::net::Ipv6Addr),
}

/// One parsed allow-list entry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostPattern {
    kind: HostKind,
    port: Option<u16>,
}

impl HostPattern {
    /// Parses a single pattern. Returns a human-readable reason on failure.
    pub fn parse(raw: &str) -> Result<Self, String> {
        let pattern = raw.trim();
        if pattern.is_empty() {
            return Err("空的主机模式".into());
        }
        if pattern.len() > 255 {
            return Err("主机模式过长".into());
        }
        if pattern.chars().any(|c| c.is_whitespace() || c.is_control()) {
            return Err(format!("主机模式包含空白或控制字符: {raw}"));
        }
        if pattern.contains('/')
            || pattern.contains('?')
            || pattern.contains('#')
            || pattern.contains('@')
        {
            return Err(format!("主机模式不能包含路径、查询或用户信息: {raw}"));
        }
        let lower = pattern.to_ascii_lowercase();
        let (wildcard, rest) = match lower.strip_prefix("*.") {
            Some(rest) => (true, rest),
            None => (false, lower.as_str()),
        };
        if rest.is_empty() || rest.starts_with("*.") || rest.contains('*') {
            return Err(format!("通配符只能出现在最左侧的 `*.` 中: {raw}"));
        }
        let parsed = Url::parse(&format!("http://{rest}"))
            .map_err(|_| format!("无法解析主机模式: {raw}"))?;
        if !parsed.username().is_empty() || parsed.password().is_some() {
            return Err(format!("主机模式不能包含用户信息: {raw}"));
        }
        if parsed.path() != "/" || parsed.query().is_some() || parsed.fragment().is_some() {
            return Err(format!("主机模式只能包含主机与可选端口: {raw}"));
        }
        let port = parsed.port();
        let kind = match parsed.host() {
            Some(Host::Domain(domain)) => {
                if domain.is_empty() {
                    return Err(format!("主机为空: {raw}"));
                }
                if !valid_dns_name(domain) {
                    return Err(format!("主机名包含非法标签: {raw}"));
                }
                if wildcard {
                    if !domain.contains('.') {
                        return Err(format!("通配符模式需要至少两级域名: {raw}"));
                    }
                    HostKind::Wildcard(domain.to_string())
                } else {
                    HostKind::Domain(domain.to_string())
                }
            }
            Some(Host::Ipv4(ip)) => {
                if wildcard {
                    return Err(format!("通配符不能用于 IP 地址: {raw}"));
                }
                HostKind::Ip(IpAddrKey::V4(ip))
            }
            Some(Host::Ipv6(ip)) => {
                if wildcard {
                    return Err(format!("通配符不能用于 IP 地址: {raw}"));
                }
                HostKind::Ip(IpAddrKey::V6(ip))
            }
            None => return Err(format!("无法识别的主机: {raw}")),
        };
        Ok(Self { kind, port })
    }

    /// Canonical textual form (punycode, lower-case).
    pub fn canonical(&self) -> String {
        let host = match &self.kind {
            HostKind::Domain(d) => d.clone(),
            HostKind::Wildcard(d) => format!("*.{d}"),
            HostKind::Ip(IpAddrKey::V4(ip)) => ip.to_string(),
            HostKind::Ip(IpAddrKey::V6(ip)) => format!("[{ip}]"),
        };
        match self.port {
            Some(p) => format!("{host}:{p}"),
            None => host,
        }
    }

    fn matches(&self, host: &Host<&str>, port: Option<u16>) -> bool {
        if let Some(required) = self.port
            && port != Some(required)
        {
            return false;
        }
        match (&self.kind, host) {
            (HostKind::Domain(d), Host::Domain(h)) => h.eq_ignore_ascii_case(d),
            (HostKind::Wildcard(base), Host::Domain(h)) => {
                let h = h.to_ascii_lowercase();
                let suffix = format!(".{base}");
                h.len() > suffix.len() && h.ends_with(&suffix)
            }
            (HostKind::Ip(IpAddrKey::V4(a)), Host::Ipv4(b)) => a == b,
            (HostKind::Ip(IpAddrKey::V6(a)), Host::Ipv6(b)) => a == b,
            _ => false,
        }
    }
}

impl fmt::Display for HostPattern {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.canonical())
    }
}

/// RFC 1123 host-name sanity check: non-empty labels of 1–63 characters that
/// are ASCII alphanumerics or `-`, never starting or ending with `-`.
fn valid_dns_name(domain: &str) -> bool {
    if domain.is_empty() || domain.len() > 253 {
        return false;
    }
    domain.split('.').all(|label| {
        !label.is_empty()
            && label.len() <= 63
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    })
}

/// A validated set of allow-list patterns.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Allowlist {
    patterns: Vec<HostPattern>,
}

impl Allowlist {
    /// Parses and validates a list of patterns (format + count limit of 64).
    pub fn parse(patterns: &[String]) -> Result<Self, String> {
        if patterns.len() > 64 {
            return Err("主机白名单最多 64 条".into());
        }
        let mut out = Vec::with_capacity(patterns.len());
        for p in patterns {
            out.push(HostPattern::parse(p)?);
        }
        Ok(Self { patterns: out })
    }

    /// Canonicalized patterns, in manifest order, de-duplicated.
    pub fn canonical(&self) -> Vec<String> {
        let mut seen = Vec::new();
        for p in &self.patterns {
            let c = p.canonical();
            if !seen.contains(&c) {
                seen.push(c);
            }
        }
        seen
    }

    pub fn is_empty(&self) -> bool {
        self.patterns.is_empty()
    }

    /// Returns `true` when `url` is a plain `http`/`https` URL without userinfo whose host (and
    /// port, when the pattern pins one) matches an allow-list entry.
    pub fn allows_url(&self, url: &str) -> bool {
        let Ok(parsed) = Url::parse(url) else {
            return false;
        };
        if !matches!(parsed.scheme(), "http" | "https") {
            return false;
        }
        if !parsed.username().is_empty() || parsed.password().is_some() {
            return false;
        }
        let Some(host) = parsed.host() else {
            return false;
        };
        let port = parsed.port_or_known_default();
        self.patterns.iter().any(|p| p.matches(&host, port))
    }
}

/// Validates that `url` is a plain http(s) URL without userinfo. Returns it unchanged.
pub fn validate_request_url(url: &str) -> Result<(), String> {
    if url.len() > 4096 {
        return Err("URL 过长".into());
    }
    match Url::parse(url) {
        Ok(u) => match u.scheme() {
            "http" | "https" => {
                if !u.username().is_empty() || u.password().is_some() {
                    Err("URL 不能包含用户信息（user:pass@）".into())
                } else if u.host().is_none() {
                    Err("URL 缺少主机".into())
                } else {
                    Ok(())
                }
            }
            other => Err(format!("不支持的协议 `{other}`，只允许 http/https")),
        },
        Err(_) => Err("URL 格式无效".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(items: &[&str]) -> Allowlist {
        Allowlist::parse(&items.iter().map(|s| s.to_string()).collect::<Vec<_>>()).unwrap()
    }

    #[test]
    fn exact_domain_any_port() {
        let l = list(&["example.com"]);
        assert!(l.allows_url("https://example.com/a.jpg"));
        assert!(l.allows_url("http://EXAMPLE.com:8080/a.jpg"));
        assert!(!l.allows_url("https://sub.example.com/a.jpg"));
        assert!(!l.allows_url("https://example.com.evil.net/a.jpg"));
    }

    #[test]
    fn pinned_port() {
        let l = list(&["example.com:8443"]);
        assert!(l.allows_url("https://example.com:8443/x"));
        assert!(l.allows_url("http://example.com:8443/x"));
        assert!(!l.allows_url("https://example.com/x"));
        assert!(!l.allows_url("https://example.com:444/x"));
        // Default port is implied by the scheme.
        let l = list(&["example.com:443"]);
        assert!(l.allows_url("https://example.com/x"));
        assert!(!l.allows_url("http://example.com/x"));
    }

    #[test]
    fn wildcard() {
        let l = list(&["*.cdn.example.com"]);
        assert!(l.allows_url("https://a.cdn.example.com/x.png"));
        assert!(l.allows_url("https://a.b.CDN.example.com:99/x.png"));
        assert!(!l.allows_url("https://cdn.example.com/x.png"));
        assert!(!l.allows_url("https://evilcdn.example.com/x.png"));
    }

    #[test]
    fn ips_and_ipv6() {
        let l = list(&["127.0.0.1:8123", "[::1]"]);
        assert!(l.allows_url("http://127.0.0.1:8123/x"));
        assert!(!l.allows_url("http://127.0.0.1:8124/x"));
        assert!(!l.allows_url("http://127.0.0.2:8123/x"));
        assert!(l.allows_url("http://[::1]:9999/x"));
        assert!(!l.allows_url("http://[::2]/x"));
    }

    #[test]
    fn rejects_bad_urls_and_patterns() {
        let l = list(&["example.com"]);
        assert!(!l.allows_url("ftp://example.com/x"));
        assert!(!l.allows_url("file:///c:/x"));
        assert!(!l.allows_url("https://user:pw@example.com/x"));
        assert!(!l.allows_url("javascript:alert(1)"));
        assert!(HostPattern::parse("").is_err());
        assert!(HostPattern::parse("http://a.com").is_err());
        assert!(HostPattern::parse("a.com/path").is_err());
        assert!(HostPattern::parse("*.*.a.com").is_err());
        assert!(HostPattern::parse("*.127.0.0.1").is_err());
        assert!(HostPattern::parse("a..b").is_err());
    }

    #[test]
    fn idn_is_punycoded() {
        let p = HostPattern::parse("例子.测试").unwrap();
        assert!(p.canonical().starts_with("xn--"));
        let l = Allowlist::parse(&["例子.测试".to_string()]).unwrap();
        assert!(l.allows_url("https://例子.测试/x"));
        assert!(l.allows_url("https://xn--fsqu00a.xn--0zwm56d/x"));
    }

    #[test]
    fn canonical_dedup() {
        let l = list(&["Example.COM", "example.com:443", "*.Example.com"]);
        assert_eq!(
            l.canonical(),
            vec!["example.com", "example.com:443", "*.example.com"]
        );
    }

    #[test]
    fn validate_url() {
        assert!(validate_request_url("https://a.com/x").is_ok());
        assert!(validate_request_url("https://u@a.com/x").is_err());
        assert!(validate_request_url("data:text/plain,hi").is_err());
    }
}
