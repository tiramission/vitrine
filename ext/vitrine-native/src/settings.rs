//! Application settings persisted to `<app-data>/settings.json`.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Default per-plugin cache (media) budget: 2 GiB.
pub const DEFAULT_CACHE_LIMIT: u64 = 2 * 1024 * 1024 * 1024;
pub const MIN_CACHE_LIMIT: u64 = 64 * 1024 * 1024;
pub const MAX_CACHE_LIMIT: u64 = 64 * 1024 * 1024 * 1024;
pub const MIN_CONCURRENCY: u8 = 1;
pub const MAX_CONCURRENCY: u8 = 4;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Directory downloads are written to. Default: `<系统下载目录>/Vitrine`.
    pub download_dir: String,
    /// Concurrent downloads (1–4).
    pub download_concurrency: u8,
    /// `system` | `direct` | `custom`.
    pub proxy_mode: String,
    /// Proxy URL used when `proxy_mode == "custom"`.
    pub proxy_url: String,
    /// Media cache budget in bytes.
    pub cache_limit_bytes: u64,
    /// `system` | `light` | `dark`.
    pub theme: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            download_dir: default_download_dir().to_string_lossy().to_string(),
            download_concurrency: 3,
            proxy_mode: "system".into(),
            proxy_url: String::new(),
            cache_limit_bytes: DEFAULT_CACHE_LIMIT,
            theme: "system".into(),
        }
    }
}

/// `<系统下载目录>/Vitrine`, falling back to `<home>/Downloads/Vitrine`.
/// On Android the app-private `<app-data>/downloads` is used instead (no system Downloads dir).
pub fn default_download_dir() -> PathBuf {
    #[cfg(target_os = "android")]
    {
        if let Some(dir) = nsh_core::data_dir() {
            return dir.join("downloads");
        }
    }
    let base = dirs::download_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join("Downloads")))
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("Vitrine")
}

/// `<app-data>/downloads`, the fallback when the configured directory is unusable.
pub fn fallback_download_dir(root: &Path) -> PathBuf {
    root.join("downloads")
}

impl Settings {
    /// Loads settings from `<root>/settings.json`, merging missing fields with defaults.
    pub fn load(root: &Path) -> Self {
        let path = root.join("settings.json");
        let Ok(bytes) = std::fs::read(&path) else {
            return Self::default();
        };
        let value: serde_json::Value = match serde_json::from_slice(&bytes) {
            Ok(v) => v,
            Err(_) => return Self::default(),
        };
        let defaults = serde_json::to_value(Self::default()).unwrap_or_default();
        let mut merged = defaults;
        if let (Some(dst), Some(src)) = (merged.as_object_mut(), value.as_object()) {
            for (k, v) in src {
                if dst.contains_key(k) {
                    dst.insert(k.clone(), v.clone());
                }
            }
        }
        let parsed: Self = serde_json::from_value(merged).unwrap_or_default();
        parsed.sanitized()
    }

    /// Clamps out-of-range values back to something usable.
    pub fn sanitized(mut self) -> Self {
        if !(MIN_CONCURRENCY..=MAX_CONCURRENCY).contains(&self.download_concurrency) {
            self.download_concurrency = 3;
        }
        if !matches!(self.proxy_mode.as_str(), "system" | "direct" | "custom") {
            self.proxy_mode = "system".into();
        }
        if self.proxy_mode == "custom" && !is_valid_proxy_url(&self.proxy_url) {
            self.proxy_mode = "system".into();
        }
        if !matches!(self.theme.as_str(), "system" | "light" | "dark") {
            self.theme = "system".into();
        }
        self.cache_limit_bytes = self
            .cache_limit_bytes
            .clamp(MIN_CACHE_LIMIT, MAX_CACHE_LIMIT);
        if self.download_dir.trim().is_empty() {
            self.download_dir = default_download_dir().to_string_lossy().to_string();
        }
        self
    }

    pub fn save(&self, root: &Path) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(self).map_err(|e| e.to_string())?;
        crate::util::atomic_write(&root.join("settings.json"), &bytes)
    }

    pub fn set_download_dir(&mut self, dir: &str) -> Result<(), String> {
        let trimmed = dir.trim();
        if trimmed.is_empty() {
            return Err("下载目录不能为空".into());
        }
        let p = Path::new(trimmed);
        if p.exists() && !p.is_dir() {
            return Err("所选路径不是文件夹".into());
        }
        self.download_dir = trimmed.to_string();
        Ok(())
    }

    pub fn set_concurrency(&mut self, n: u8) -> Result<(), String> {
        if !(MIN_CONCURRENCY..=MAX_CONCURRENCY).contains(&n) {
            return Err(format!(
                "并发数必须在 {MIN_CONCURRENCY}–{MAX_CONCURRENCY} 之间"
            ));
        }
        self.download_concurrency = n;
        Ok(())
    }

    pub fn set_proxy(&mut self, mode: &str, url: &str) -> Result<(), String> {
        match mode {
            "system" | "direct" => {
                self.proxy_mode = mode.to_string();
                if mode == "direct" {
                    self.proxy_url.clear();
                }
                Ok(())
            }
            "custom" => {
                let url = url.trim();
                if !is_valid_proxy_url(url) {
                    return Err(
                        "代理地址需形如 http://127.0.0.1:7890 或 socks5://127.0.0.1:1080".into(),
                    );
                }
                self.proxy_mode = "custom".into();
                self.proxy_url = url.to_string();
                Ok(())
            }
            _ => Err("未知的代理模式".into()),
        }
    }

    pub fn set_cache_limit(&mut self, bytes: u64) -> Result<(), String> {
        if !(MIN_CACHE_LIMIT..=MAX_CACHE_LIMIT).contains(&bytes) {
            return Err(format!(
                "缓存上限必须在 {} MiB 到 {} GiB 之间",
                MIN_CACHE_LIMIT / (1024 * 1024),
                MAX_CACHE_LIMIT / (1024 * 1024 * 1024)
            ));
        }
        self.cache_limit_bytes = bytes;
        Ok(())
    }

    pub fn set_theme(&mut self, theme: &str) -> Result<(), String> {
        if !matches!(theme, "system" | "light" | "dark") {
            return Err("未知的主题".into());
        }
        self.theme = theme.to_string();
        Ok(())
    }
}

/// True for `http://`, `https://`, `socks5://`, `socks5h://` or `socks4://` URLs with a host.
pub fn is_valid_proxy_url(url: &str) -> bool {
    match url::Url::parse(url) {
        Ok(u) => {
            matches!(
                u.scheme(),
                "http" | "https" | "socks5" | "socks5h" | "socks4"
            ) && u.host().is_some()
        }
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_and_persistence() {
        let dir = tempfile::tempdir().unwrap();
        let s = Settings::load(dir.path());
        assert_eq!(s.download_concurrency, 3);
        assert_eq!(s.proxy_mode, "system");
        assert_eq!(s.cache_limit_bytes, DEFAULT_CACHE_LIMIT);
        assert!(s.download_dir.ends_with("Vitrine"));

        let mut s = s;
        s.set_concurrency(4).unwrap();
        s.set_proxy("custom", "http://127.0.0.1:7890").unwrap();
        s.set_theme("dark").unwrap();
        s.set_download_dir(dir.path().join("dl").to_string_lossy().as_ref())
            .unwrap();
        s.set_cache_limit(100 * 1024 * 1024).unwrap();
        s.save(dir.path()).unwrap();

        let loaded = Settings::load(dir.path());
        assert_eq!(loaded, s);
    }

    #[test]
    fn validation() {
        let mut s = Settings::default();
        assert!(s.set_concurrency(0).is_err());
        assert!(s.set_concurrency(5).is_err());
        assert!(s.set_proxy("custom", "not a url").is_err());
        assert!(s.set_proxy("custom", "ftp://x").is_err());
        assert!(s.set_proxy("bogus", "").is_err());
        assert!(s.set_cache_limit(1024).is_err());
        assert!(s.set_theme("blue").is_err());
        assert!(s.set_download_dir("  ").is_err());
        s.set_proxy("direct", "").unwrap();
        assert_eq!(s.proxy_mode, "direct");
    }

    #[test]
    fn corrupt_file_falls_back_to_defaults() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("settings.json"), b"{not json").unwrap();
        assert_eq!(Settings::load(dir.path()), Settings::default());
    }
}
