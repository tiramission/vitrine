//! Host core: global state, plugin registry, instance lifecycle, settings, cache and the
//! background tick scheduler. All UI-facing operations go through `HostCore` (via `lib.rs`).

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock, Weak};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::allowlist::{Allowlist, validate_request_url};
use crate::downloads::DownloadManager;
use crate::http_engine::{HttpEngine, ProxySettings, header_value};
use crate::kv::KvStore;
use crate::media_cache::{CacheStats, MediaCache};
use crate::model::{
    CategoryJson, DownloadInfoJson, FeaturesJson, MediaItemJson, PageJson, PostDetailJson,
    PostSummaryJson, SiteErrorJson, error_code_str,
};
use crate::settings::Settings;
use crate::util::{
    atomic_write, extension_from_url, is_streaming_manifest_url, media_extension, now_ms,
    sha256_hex, sniff_media_extension,
};
use crate::wasm_host::{
    CALL_TIMEOUT_MS, CallError, HostState, LoadError, LogEntry, PluginInstance, ValidatedManifest,
    validate_manifest, wit,
};

/// Maximum accepted size of a plugin `.wasm` file.
pub const MAX_PLUGIN_FILE: usize = 32 * 1024 * 1024;

/// Persisted plugin metadata (`<app-data>/plugins/<id>/meta.json`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PluginMeta {
    pub id: String,
    pub name: String,
    pub version: String,
    pub api_version: u32,
    pub description: String,
    pub author: Option<String>,
    pub homepage: Option<String>,
    pub features: FeaturesJson,
    pub fetch_hosts: Vec<String>,
    pub media_hosts: Vec<String>,
    pub media_referer: Option<String>,
    pub tick_interval_ms: Option<u32>,
    pub enabled: bool,
    pub installed_at_ms: u64,
    pub updated_at_ms: u64,
    pub size_bytes: u64,
    pub sha256: String,
}

impl PluginMeta {
    fn from_validated(
        v: &ValidatedManifest,
        enabled: bool,
        now: u64,
        size: u64,
        sha: String,
    ) -> Self {
        Self {
            id: v.raw.id.clone(),
            name: v.raw.name.trim().to_string(),
            version: v.raw.version.clone(),
            api_version: v.raw.api_version,
            description: v.description.clone(),
            author: v.author.clone(),
            homepage: v.homepage.clone(),
            features: FeaturesJson::from(&v.raw.features),
            fetch_hosts: v.fetch_hosts.clone(),
            media_hosts: v.media_hosts.clone(),
            media_referer: v.raw.media_referer.clone(),
            tick_interval_ms: v.tick_interval_ms,
            enabled,
            installed_at_ms: now,
            updated_at_ms: now,
            size_bytes: size,
            sha256: sha,
        }
    }
}

/// Preview returned before a plugin is installed or updated; the UI shows a confirmation page.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPreview {
    pub id: String,
    pub name: String,
    pub version: String,
    pub api_version: u32,
    pub description: String,
    pub author: Option<String>,
    pub homepage: Option<String>,
    pub features: FeaturesJson,
    pub fetch_hosts: Vec<String>,
    pub media_hosts: Vec<String>,
    pub media_referer: Option<String>,
    pub tick_interval_ms: Option<u32>,
    pub size_bytes: u64,
    pub sha256: String,
    /// Present when a plugin with the same id is already installed.
    pub existing_version: Option<String>,
    /// True when the new version is lower than the installed one.
    pub downgrade: bool,
    /// Human-readable differences shown on the update confirmation page.
    pub changes: Vec<String>,
    /// Path or display name of the inspected file.
    pub path: String,
    /// Opaque token for [`HostCore::install_pending`]: the inspected bytes are cached by the host
    /// so installing does not re-read, re-validate or re-transfer the plugin.
    pub token: String,
}

/// A validated plugin kept in memory between `inspect_*` and `install_pending`.
struct PendingInstall {
    preview: InstallPreview,
    validated: ValidatedManifest,
    bytes: Vec<u8>,
}

static PENDING_SEQ: AtomicU64 = AtomicU64::new(1);

fn next_pending_token() -> String {
    format!(
        "pending-{}-{}",
        now_ms(),
        PENDING_SEQ.fetch_add(1, Ordering::Relaxed)
    )
}

struct TickState {
    current_interval_ms: u64,
    next_due_ms: u64,
    stopped: bool,
}

struct RuntimeState {
    records: Vec<PluginMeta>,
    instances: HashMap<String, PluginInstance>,
    ticks: HashMap<String, TickState>,
}

/// Global host state. One instance per process (tests may swap it via `set_host_for_tests`).
pub struct HostCore {
    pub root: PathBuf,
    self_weak: OnceLock<Weak<HostCore>>,
    http: Arc<HttpEngine>,
    settings: RwLock<Settings>,
    cache: Mutex<MediaCache>,
    logs: Mutex<HashMap<String, Arc<Mutex<Vec<LogEntry>>>>>,
    runtime: Mutex<RuntimeState>,
    pending_install: Mutex<Option<PendingInstall>>,
    pub downloads: Arc<DownloadManager>,
    call_timeout_ms: AtomicU64,
}

static HOST: RwLock<Option<Arc<HostCore>>> = RwLock::new(None);

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

/// Default app-data directory: the NSH app data dir, falling back to the user data dir.
/// `VITRINE_DATA_DIR` overrides it (portable runs, screenshot seeding, tests).
/// Windows note: the override is read from the process environment on first host use.
pub fn default_root() -> PathBuf {
    if let Ok(dir) = std::env::var("VITRINE_DATA_DIR") {
        let dir = dir.trim();
        if !dir.is_empty() {
            return PathBuf::from(dir);
        }
    }
    if let Some(dir) = nsh_core::data_dir() {
        return dir;
    }
    #[cfg(windows)]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("Vitrine");
        }
    }
    dirs::data_dir()
        .map(|d| d.join("Vitrine"))
        .unwrap_or_else(|| PathBuf::from(".vitrine"))
}

/// Returns the process-wide host, initializing it on first use.
pub fn host() -> Arc<HostCore> {
    if let Some(existing) = lock_read(&HOST) {
        return existing;
    }
    let mut guard = HOST.write().unwrap_or_else(|p| p.into_inner());
    if guard.is_none() {
        *guard = Some(HostCore::new(default_root()));
    }
    guard.as_ref().expect("host initialized").clone()
}

fn lock_read(rw: &RwLock<Option<Arc<HostCore>>>) -> Option<Arc<HostCore>> {
    rw.read().unwrap_or_else(|p| p.into_inner()).clone()
}

/// Replaces the process-wide host with a fresh one rooted at `root` (used by tests and
/// reset flows). The previous host is dropped and its background threads exit.
pub fn set_host_for_tests(root: &Path) -> Arc<HostCore> {
    let core = HostCore::new(root.to_path_buf());
    let mut guard = HOST.write().unwrap_or_else(|p| p.into_inner());
    *guard = Some(core.clone());
    core
}

impl HostCore {
    /// Builds a host rooted at `root` and starts background threads (download dispatcher and
    /// tick scheduler), which hold only weak references and exit when the host is dropped.
    pub fn new(root: PathBuf) -> Arc<Self> {
        let settings = Settings::load(&root);
        let _ = std::fs::create_dir_all(root.join("plugins"));
        let _ = std::fs::create_dir_all(root.join("cache"));
        let _ = std::fs::create_dir_all(root.join("logs"));
        let cache = MediaCache::open(&root.join("cache"), settings.cache_limit_bytes);
        let records = load_records(&root);
        let downloads = Arc::new(DownloadManager::new(&root));
        let core = Arc::new(Self {
            root,
            self_weak: OnceLock::new(),
            http: Arc::new(HttpEngine::new()),
            settings: RwLock::new(settings),
            cache: Mutex::new(cache),
            logs: Mutex::new(HashMap::new()),
            runtime: Mutex::new(RuntimeState {
                records,
                instances: HashMap::new(),
                ticks: HashMap::new(),
            }),
            pending_install: Mutex::new(None),
            downloads,
            call_timeout_ms: AtomicU64::new(CALL_TIMEOUT_MS),
        });
        let _ = core.self_weak.set(Arc::downgrade(&core));
        core.downloads.start(&core);
        spawn_tick_thread(&core);
        core
    }

    pub fn downgrade(&self) -> Weak<HostCore> {
        self.self_weak.get().cloned().unwrap_or_else(Weak::new)
    }

    /// Overrides the per-call deadline used for plugin calls (diagnostics and tests;
    /// defaults to [`CALL_TIMEOUT_MS`], clamped to 200 ms..=120 s).
    pub fn set_call_timeout_ms(&self, ms: u64) {
        self.call_timeout_ms
            .store(ms.clamp(200, 120_000), Ordering::Relaxed);
    }

    // ------------------------------------------------------------------ settings / cache

    pub fn settings(&self) -> Settings {
        self.settings
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }

    /// Saves new settings, applying cache limit changes immediately.
    pub fn update_settings(&self, new: Settings) -> Result<Settings, String> {
        let clean = new.sanitized();
        clean.save(&self.root)?;
        {
            let mut cache = lock(&self.cache);
            if cache.stats().limit_bytes != clean.cache_limit_bytes {
                cache.set_limit(clean.cache_limit_bytes);
            }
        }
        let mut guard = self.settings.write().unwrap_or_else(|p| p.into_inner());
        *guard = clean.clone();
        Ok(clean)
    }

    pub fn proxy_settings(&self) -> ProxySettings {
        let s = self.settings();
        ProxySettings {
            mode: s.proxy_mode,
            url: s.proxy_url,
        }
    }

    pub fn http_engine(&self) -> Arc<HttpEngine> {
        self.http.clone()
    }

    pub fn cache_stats(&self) -> CacheStats {
        lock(&self.cache).stats()
    }

    pub fn clear_cache(&self) {
        lock(&self.cache).clear_all();
    }

    // ------------------------------------------------------------------ logs

    /// Log sink shared with a plugin instance's host state.
    pub fn log_sink(&self, plugin_id: &str) -> Arc<Mutex<Vec<LogEntry>>> {
        let mut logs = lock(&self.logs);
        logs.entry(plugin_id.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(Vec::new())))
            .clone()
    }

    pub fn plugin_logs(&self, plugin_id: &str) -> Vec<LogEntry> {
        match lock(&self.logs).get(plugin_id) {
            Some(sink) => lock(sink).clone(),
            None => Vec::new(),
        }
    }

    pub fn clear_plugin_logs(&self, plugin_id: &str) {
        if let Some(sink) = lock(&self.logs).get(plugin_id) {
            lock(sink).clear();
        }
    }

    pub fn push_internal_log(&self, plugin_id: &str, level: &str, message: &str) {
        let sink = self.log_sink(plugin_id);
        let mut logs = lock(&sink);
        logs.push(LogEntry {
            ts_ms: now_ms(),
            level: level.to_string(),
            message: crate::util::truncate_utf8(message, 4096),
        });
        if logs.len() > crate::wasm_host::MAX_LOG_ENTRIES {
            let overflow = logs.len() - crate::wasm_host::MAX_LOG_ENTRIES;
            logs.drain(0..overflow);
        }
    }

    /// Copies all current logs as plain text (for the "复制日志" button).
    pub fn plugin_logs_text(&self, plugin_id: &str) -> String {
        self.plugin_logs(plugin_id)
            .into_iter()
            .map(|e| {
                format!(
                    "[{}] {} {}",
                    format_ts(e.ts_ms),
                    e.level.to_uppercase(),
                    e.message
                )
            })
            .collect::<Vec<_>>()
            .join("\n")
    }

    // ------------------------------------------------------------------ plugin registry

    pub fn list_plugins(&self) -> Vec<PluginMeta> {
        lock(&self.runtime).records.clone()
    }

    pub fn plugin_meta(&self, id: &str) -> Option<PluginMeta> {
        lock(&self.runtime)
            .records
            .iter()
            .find(|r| r.id == id)
            .cloned()
    }

    pub fn plugin_wasm_path(&self, id: &str) -> PathBuf {
        self.root.join("plugins").join(id).join("plugin.wasm")
    }

    /// Inspects a plugin file and builds the confirmation preview (no files are written).
    /// The validated bytes are cached until [`Self::install_pending`] or [`Self::discard_pending`].
    pub fn inspect_plugin(&self, path: &str) -> Result<InstallPreview, String> {
        let bytes = std::fs::read(path).map_err(|e| format!("无法读取文件：{e}"))?;
        self.prepare_pending(bytes, path)
    }

    /// Inspects plugin bytes picked in-app (Android document picker, share sheet): `name` is
    /// the picked file's display name and is reported back as the preview `path`.
    pub fn inspect_plugin_bytes(&self, name: &str, bytes: &[u8]) -> Result<InstallPreview, String> {
        self.prepare_pending(bytes.to_vec(), name)
    }

    /// Owned variant of [`Self::inspect_plugin_bytes`] that avoids an extra copy of the bytes.
    pub fn inspect_plugin_vec(&self, name: &str, bytes: Vec<u8>) -> Result<InstallPreview, String> {
        self.prepare_pending(bytes, name)
    }

    fn prepare_pending(&self, bytes: Vec<u8>, path: &str) -> Result<InstallPreview, String> {
        // 新的检查开始即释放上一份待安装缓存，旧预览 token 随之失效。
        *lock(&self.pending_install) = None;
        if bytes.len() > MAX_PLUGIN_FILE {
            return Err(format!(
                "插件文件超过 {} MiB 上限",
                MAX_PLUGIN_FILE / (1024 * 1024)
            ));
        }
        let manifest = probe_manifest(&bytes)?;
        let validated = validate_manifest(&manifest)?;
        let raw = &validated.raw;
        let existing = self.plugin_meta(&raw.id);
        let mut changes = Vec::new();
        let mut downgrade = false;
        let mut existing_version = None;
        if let Some(old) = &existing {
            existing_version = Some(old.version.clone());
            use std::cmp::Ordering;
            match crate::wasm_host::compare_semver(&raw.version, &old.version) {
                Ordering::Equal => {
                    return Err(format!(
                        "插件 `{}` 已安装相同版本 {}；如需重装请先卸载",
                        raw.id, old.version
                    ));
                }
                Ordering::Less => {
                    downgrade = true;
                    changes.push(format!(
                        "降级安装：已安装 {}，新版本 {}",
                        old.version, raw.version
                    ));
                }
                Ordering::Greater => {
                    changes.push(format!("版本更新：{} → {}", old.version, raw.version));
                }
            }
            let new_fetch = &validated.fetch_hosts;
            let added: Vec<&String> = new_fetch
                .iter()
                .filter(|h| !old.fetch_hosts.contains(h))
                .collect();
            let removed: Vec<&String> = old
                .fetch_hosts
                .iter()
                .filter(|h| !new_fetch.contains(h))
                .collect();
            if !added.is_empty() {
                changes.push(format!("新增网络访问：{}", join_strings(&added)));
            }
            if !removed.is_empty() {
                changes.push(format!("移除网络访问：{}", join_strings(&removed)));
            }
            let added_m: Vec<&String> = validated
                .media_hosts
                .iter()
                .filter(|h| !old.media_hosts.contains(h))
                .collect();
            let removed_m: Vec<&String> = old
                .media_hosts
                .iter()
                .filter(|h| !validated.media_hosts.contains(h))
                .collect();
            if !added_m.is_empty() {
                changes.push(format!("新增媒体主机：{}", join_strings(&added_m)));
            }
            if !removed_m.is_empty() {
                changes.push(format!("移除媒体主机：{}", join_strings(&removed_m)));
            }
            let nf = FeaturesJson::from(&raw.features);
            let mut feature_changes = Vec::new();
            for (label, old_v, new_v) in [
                ("搜索", old.features.search, nf.search),
                ("分类", old.features.categories, nf.categories),
                ("密码帖", old.features.password, nf.password),
                ("下载项", old.features.downloads, nf.downloads),
            ] {
                if old_v != new_v {
                    feature_changes.push(format!("{label}：{} → {}", yes_no(old_v), yes_no(new_v)));
                }
            }
            if !feature_changes.is_empty() {
                changes.push(format!("功能变化：{}", feature_changes.join("，")));
            }
            if old.tick_interval_ms != validated.tick_interval_ms {
                changes.push(format!(
                    "后台任务间隔：{} → {}",
                    old.tick_interval_ms
                        .map(|v| format!("{v} ms"))
                        .unwrap_or_else(|| "无".into()),
                    validated
                        .tick_interval_ms
                        .map(|v| format!("{v} ms"))
                        .unwrap_or_else(|| "无".into())
                ));
            }
        }
        let token = next_pending_token();
        let preview = InstallPreview {
            id: raw.id.clone(),
            name: raw.name.trim().to_string(),
            version: raw.version.clone(),
            api_version: raw.api_version,
            description: validated.description.clone(),
            author: validated.author.clone(),
            homepage: validated.homepage.clone(),
            features: FeaturesJson::from(&raw.features),
            fetch_hosts: validated.fetch_hosts.clone(),
            media_hosts: validated.media_hosts.clone(),
            media_referer: raw.media_referer.clone(),
            tick_interval_ms: validated.tick_interval_ms,
            size_bytes: bytes.len() as u64,
            sha256: sha256_hex(&bytes),
            existing_version,
            downgrade,
            changes,
            path: path.to_string(),
            token,
        };
        *lock(&self.pending_install) = Some(PendingInstall {
            preview: preview.clone(),
            validated,
            bytes,
        });
        Ok(preview)
    }

    /// Installs or updates the plugin from `path` (inspects and installs in one call).
    pub fn install_plugin(&self, path: &str) -> Result<PluginMeta, String> {
        let preview = self.inspect_plugin(path)?;
        self.install_pending(&preview.token)
    }

    /// Installs or updates the plugin from raw bytes (inspects and installs in one call).
    pub fn install_plugin_bytes(&self, bytes: &[u8], name: &str) -> Result<PluginMeta, String> {
        let preview = self.inspect_plugin_bytes(name, bytes)?;
        self.install_pending(&preview.token)
    }

    /// Installs or updates the plugin from the pending preview identified by `token`.
    /// The cached bytes are consumed once; on failure they are restored so the user can retry.
    pub fn install_pending(&self, token: &str) -> Result<PluginMeta, String> {
        let pending = {
            let mut guard = lock(&self.pending_install);
            match guard.as_ref() {
                Some(p) if p.preview.token == token => guard.take().expect("pending matched"),
                _ => return Err("安装预览已失效，请重新选择插件文件".into()),
            }
        };
        let result = self.install_prepared(&pending);
        if result.is_err() {
            let mut guard = lock(&self.pending_install);
            if guard.is_none() {
                *guard = Some(pending);
            }
        }
        result
    }

    /// Drops the cached pending preview when the user cancels or closes the confirmation dialog.
    pub fn discard_pending(&self, token: &str) {
        let mut guard = lock(&self.pending_install);
        if guard.as_ref().is_some_and(|p| p.preview.token == token) {
            *guard = None;
        }
    }

    fn install_prepared(&self, pending: &PendingInstall) -> Result<PluginMeta, String> {
        let preview = &pending.preview;
        let validated = &pending.validated;
        let bytes = &pending.bytes;
        let id = preview.id.clone();
        let dir = self.root.join("plugins").join(&id);
        std::fs::create_dir_all(dir.join("kv")).map_err(|e| format!("创建插件目录失败：{e}"))?;

        // Persist the wasm atomically, then verify it still loads with real host state.
        let wasm_tmp = dir.join("plugin.wasm.new");
        std::fs::write(&wasm_tmp, bytes).map_err(|e| format!("写入插件文件失败：{e}"))?;
        let wasm_path = dir.join("plugin.wasm");
        if wasm_path.exists() {
            let _ = std::fs::remove_file(&wasm_path);
        }
        std::fs::rename(&wasm_tmp, &wasm_path).map_err(|e| {
            let _ = std::fs::remove_file(&wasm_tmp);
            format!("保存插件文件失败：{e}")
        })?;

        let now = now_ms();
        let old = self.plugin_meta(&id);
        let meta = PluginMeta::from_validated(
            validated,
            true,
            old.as_ref().map(|o| o.installed_at_ms).unwrap_or(now),
            bytes.len() as u64,
            preview.sha256.clone(),
        );
        let mut meta = meta;
        meta.updated_at_ms = now;
        if let Some(o) = &old {
            // An update keeps the plugin's enabled/disabled state.
            meta.enabled = o.enabled;
        }
        write_meta(&dir, &meta)?;

        {
            let mut rt = lock(&self.runtime);
            rt.instances.remove(&id);
            rt.ticks.remove(&id);
            if let Some(existing) = rt.records.iter_mut().find(|r| r.id == id) {
                *existing = meta.clone();
            } else {
                rt.records.push(meta.clone());
            }
            rt.records.sort_by_key(|r| r.installed_at_ms);
        }
        // Fresh installs start enabled and get `on-enable`; updates re-run it too if enabled.
        if meta.enabled {
            let _ = self.activate_plugin(&id);
        }
        Ok(meta)
    }

    /// Enables or disables an installed plugin.
    pub fn set_enabled(&self, id: &str, enabled: bool) -> Result<PluginMeta, String> {
        let mut meta = self
            .plugin_meta(id)
            .ok_or_else(|| "插件未安装".to_string())?;
        if meta.enabled == enabled {
            return Ok(meta);
        }
        if enabled {
            meta.enabled = true;
            write_meta(&self.root.join("plugins").join(id), &meta)?;
            {
                let mut rt = lock(&self.runtime);
                if let Some(rec) = rt.records.iter_mut().find(|r| r.id == id) {
                    rec.enabled = true;
                }
                rt.ticks.remove(id);
            }
            if let Err(e) = self.activate_plugin(id) {
                // Roll back to disabled if the plugin cannot be loaded.
                meta.enabled = false;
                let _ = write_meta(&self.root.join("plugins").join(id), &meta);
                let mut rt = lock(&self.runtime);
                if let Some(rec) = rt.records.iter_mut().find(|r| r.id == id) {
                    rec.enabled = false;
                }
                return Err(e);
            }
        } else {
            self.deactivate_plugin(id, true);
            meta.enabled = false;
            write_meta(&self.root.join("plugins").join(id), &meta)?;
            let mut rt = lock(&self.runtime);
            if let Some(rec) = rt.records.iter_mut().find(|r| r.id == id) {
                rec.enabled = false;
            }
        }
        Ok(meta)
    }

    /// Loads the instance (if needed) and calls `on-enable`.
    fn activate_plugin(&self, id: &str) -> Result<(), String> {
        let mut rt = lock(&self.runtime);
        self.ensure_instance(&mut rt, id)
            .map_err(|e| format!("启用插件失败：{}", e.message))?;
        let tick_interval = rt
            .records
            .iter()
            .find(|r| r.id == id)
            .and_then(|r| r.tick_interval_ms);
        let result = match rt.instances.get_mut(id) {
            Some(inst) => inst.on_enable(),
            None => return Err("启用插件失败：实例未创建".into()),
        };
        if let Some(interval) = tick_interval {
            let ms = interval as u64;
            rt.ticks.insert(
                id.to_string(),
                TickState {
                    current_interval_ms: ms,
                    next_due_ms: now_ms() + ms,
                    stopped: false,
                },
            );
        } else {
            rt.ticks.remove(id);
        }
        match result {
            Ok(()) => Ok(()),
            Err(CallError::Site(e)) => {
                self.push_internal_log(id, "warn", &format!("on-enable 返回错误：{}", e.message));
                Ok(())
            }
            Err(fault) => {
                let msg = format!("on-enable 执行失败：{}", fault.message());
                self.push_internal_log(id, "error", &msg);
                rt.instances.remove(id);
                Ok(())
            }
        }
    }

    /// Calls `on-disable` (best effort) and drops the instance.
    fn deactivate_plugin(&self, id: &str, call_on_disable: bool) {
        let mut rt = lock(&self.runtime);
        rt.ticks.remove(id);
        if let Some(mut inst) = rt.instances.remove(id)
            && call_on_disable
            && let Err(e) = inst.on_disable()
        {
            self.push_internal_log(id, "warn", &format!("on-disable 失败：{}", e.message()));
        }
    }

    /// Uninstalls a plugin: cancels its downloads, calls `on-disable`, deletes its wasm, meta,
    /// KV store and cached media.
    pub fn uninstall_plugin(&self, id: &str) -> Result<(), String> {
        if self.plugin_meta(id).is_none() {
            return Err("插件未安装".into());
        }
        self.deactivate_plugin(id, true);
        self.downloads.cancel_for_plugin(id);
        lock(&self.cache).remove_plugin(id);
        let dir = self.root.join("plugins").join(id);
        if dir.exists() {
            std::fs::remove_dir_all(&dir).map_err(|e| format!("删除插件目录失败：{e}"))?;
        }
        {
            let mut rt = lock(&self.runtime);
            rt.records.retain(|r| r.id != id);
            rt.instances.remove(id);
            rt.ticks.remove(id);
        }
        lock(&self.logs).remove(id);
        Ok(())
    }

    /// Loads the plugin instance if it is not in memory yet.
    fn ensure_instance(&self, rt: &mut RuntimeState, id: &str) -> Result<(), SiteErrorJson> {
        if rt.instances.contains_key(id) {
            return Ok(());
        }
        let meta = rt
            .records
            .iter()
            .find(|r| r.id == id)
            .cloned()
            .ok_or_else(|| SiteErrorJson::new("not-found", "插件未安装"))?;
        if !meta.enabled {
            return Err(SiteErrorJson::new("forbidden", "插件已停用"));
        }
        let dir = self.root.join("plugins").join(id);
        let wasm_path = dir.join("plugin.wasm");
        let bytes = std::fs::read(&wasm_path)
            .map_err(|e| SiteErrorJson::new("internal", format!("读取插件文件失败：{e}")))?;
        let weak = self.downgrade();
        let log_sink = self.log_sink(id);
        let plugin_id = id.to_string();
        let plugin_dir = dir.clone();
        let (instance, manifest) = PluginInstance::load(&bytes, move |manifest| {
            let validated = validate_manifest(manifest)?;
            let kv = KvStore::open(&plugin_dir.join("kv"))
                .map_err(|e| format!("打开插件存储失败：{}", e.message()))?;
            HostState::with_store(
                weak.clone(),
                &plugin_id,
                validated.fetch,
                validated.media,
                manifest.media_referer.clone(),
                kv,
                log_sink.clone(),
            )
        })
        .map_err(|e: LoadError| {
            SiteErrorJson::new("internal", format!("加载插件失败：{}", e.message()))
        })?;
        // Keep the cached metadata in sync with the manifest tick interval.
        if let Some(rec) = rt.records.iter_mut().find(|r| r.id == id)
            && rec.tick_interval_ms.is_none()
        {
            rec.tick_interval_ms = manifest.tick_interval_ms;
        }
        rt.instances.insert(id.to_string(), instance);
        Ok(())
    }

    /// Runs a typed call against a plugin instance, re-instantiating lazily after a fault.
    fn with_instance<T>(
        &self,
        plugin_id: &str,
        f: impl FnOnce(&mut PluginInstance) -> Result<T, CallError>,
    ) -> Result<T, SiteErrorJson> {
        let mut rt = lock(&self.runtime);
        self.ensure_instance(&mut rt, plugin_id)?;
        let timeout = self.call_timeout_ms.load(Ordering::Relaxed);
        let Some(inst) = rt.instances.get_mut(plugin_id) else {
            return Err(SiteErrorJson::new("internal", "插件实例不可用"));
        };
        inst.set_timeout_ms(timeout);
        match f(inst) {
            Ok(v) => Ok(v),
            Err(CallError::Site(e)) => Err(SiteErrorJson::from(&e)),
            Err(fault) => {
                let code = error_code_str(fault.code()).to_string();
                let message = fault.message().to_string();
                rt.instances.remove(plugin_id);
                self.push_internal_log(plugin_id, "error", &format!("插件调用异常：{message}"));
                // Re-instantiate right away so the next call starts from a clean instance.
                if let Err(e) = self.ensure_instance(&mut rt, plugin_id) {
                    self.push_internal_log(
                        plugin_id,
                        "error",
                        &format!("重新实例化失败：{}", e.message),
                    );
                }
                Err(SiteErrorJson {
                    code,
                    message,
                    retry_after_ms: None,
                })
            }
        }
    }

    // ------------------------------------------------------------------ site API

    pub fn site_categories(&self, plugin_id: &str) -> Result<Vec<CategoryJson>, SiteErrorJson> {
        let list = self.with_instance(plugin_id, |inst| inst.categories())?;
        Ok(list.iter().map(CategoryJson::from).collect())
    }

    /// Lists / searches posts. `limit` is clamped to 1..=100. `seen_cursors` contains every
    /// cursor already used in this browse session; a repeated `next-cursor` is a plugin bug and
    /// is reported as `internal`.
    pub fn site_list(
        &self,
        plugin_id: &str,
        cursor: Option<String>,
        limit: u32,
        query: Option<String>,
        category: Option<String>,
        seen_cursors: Vec<String>,
    ) -> Result<PageJson, SiteErrorJson> {
        let cursor = cursor.filter(|c| !c.is_empty());
        let query = query
            .map(|q| q.trim().to_string())
            .filter(|q| !q.is_empty());
        let category = category.filter(|c| !c.is_empty());
        let req = wit::PageRequest {
            cursor: cursor.clone(),
            limit: limit.clamp(1, 100),
            query,
            category,
        };
        let page = self.with_instance(plugin_id, |inst| inst.list_posts(req))?;
        let page = PageJson::from(&page);
        if let Some(next) = &page.next_cursor {
            let repeated = Some(next) == cursor.as_ref() || seen_cursors.iter().any(|c| c == next);
            if repeated {
                return Err(SiteErrorJson::new(
                    "internal",
                    "插件返回了重复的翻页游标，已中止加载",
                ));
            }
        }
        Ok(page)
    }

    pub fn site_detail(&self, plugin_id: &str, id: &str) -> Result<PostDetailJson, SiteErrorJson> {
        let detail = self.with_instance(plugin_id, |inst| inst.detail(id))?;
        Ok(PostDetailJson::from(&detail))
    }

    pub fn site_unlock(
        &self,
        plugin_id: &str,
        id: &str,
        password: &str,
    ) -> Result<PostDetailJson, SiteErrorJson> {
        let detail = self.with_instance(plugin_id, |inst| inst.unlock(id, password))?;
        Ok(PostDetailJson::from(&detail))
    }

    /// Resolves a download option URL through the plugin and validates the result.
    pub fn resolve_download(
        &self,
        plugin_id: &str,
        url: &str,
    ) -> Result<DownloadInfoJson, SiteErrorJson> {
        let meta = self
            .plugin_meta(plugin_id)
            .ok_or_else(|| SiteErrorJson::new("not-found", "插件未安装"))?;
        let info = self.with_instance(plugin_id, |inst| inst.resolve_download(url))?;
        let info = DownloadInfoJson::from(&info);
        let allow = Allowlist::parse(&meta.media_hosts)
            .map_err(|e| SiteErrorJson::new("internal", format!("插件媒体白名单无效：{e}")))?;
        validate_request_url(&info.url).map_err(|e| {
            SiteErrorJson::new("forbidden", format!("resolve-download 返回的地址无效：{e}"))
        })?;
        if !allow.allows_url(&info.url) {
            return Err(SiteErrorJson::new(
                "forbidden",
                "resolve-download 返回的地址不在插件的 media-hosts 白名单内，已拒绝下载",
            ));
        }
        Ok(info)
    }

    // ------------------------------------------------------------------ media cache

    /// Returns a local file path for `url`, downloading it into the LRU cache on a miss.
    pub fn cache_media(&self, plugin_id: &str, url: &str) -> Result<String, SiteErrorJson> {
        if let Some(path) = lock(&self.cache).get(url) {
            return Ok(path.to_string_lossy().to_string());
        }
        let meta = self
            .plugin_meta(plugin_id)
            .ok_or_else(|| SiteErrorJson::new("not-found", "插件未安装"))?;
        let allow = Allowlist::parse(&meta.media_hosts)
            .map_err(|e| SiteErrorJson::new("internal", format!("插件媒体白名单无效：{e}")))?;
        validate_request_url(url).map_err(|e| SiteErrorJson::new("unsupported", e))?;
        if !allow.allows_url(url) {
            return Err(SiteErrorJson::new(
                "forbidden",
                "媒体地址不在插件的 media-hosts 白名单内，已拒绝加载",
            ));
        }
        let settings = self.settings();
        let max_bytes = settings.cache_limit_bytes.max(64 * 1024 * 1024);
        if is_streaming_manifest_url(url) {
            return Err(SiteErrorJson::new(
                "unsupported",
                "HLS / DASH 流媒体地址不能作为普通文件缓存，请直接在线播放或用浏览器打开",
            ));
        }
        let ext = extension_from_url(url)
            .filter(|e| e.len() <= 5 && e.chars().all(|c| c.is_ascii_alphanumeric()))
            .unwrap_or_else(|| "bin".into());
        let dest = lock(&self.cache).path_for(plugin_id, url, &ext);
        let headers: Vec<(String, String)> = meta
            .media_referer
            .as_ref()
            .filter(|r| !r.is_empty())
            .map(|r| vec![("Referer".to_string(), r.clone())])
            .unwrap_or_default();
        let allow_for_hop = allow.clone();
        let validate_hop = move |hop: &str| -> Result<(), crate::http_engine::HttpFail> {
            validate_request_url(hop)
                .map_err(|e| crate::http_engine::HttpFail::new("unsupported", e))?;
            if !allow_for_hop.allows_url(hop) {
                return Err(crate::http_engine::HttpFail::new(
                    "forbidden",
                    "重定向目标不在插件的 media-hosts 白名单内",
                ));
            }
            Ok(())
        };
        let outcome = self
            .http
            .stream_to_file(
                &self.proxy_settings(),
                url,
                &headers,
                "default",
                Duration::from_secs(180),
                max_bytes,
                validate_hop,
                &dest,
                |_, _| true,
            )
            .map_err(|f| {
                let code = match f.code {
                    "timeout" => "timeout",
                    "forbidden" => "forbidden",
                    "too-large" => "too-large",
                    "unsupported" => "unsupported",
                    _ => "network",
                };
                SiteErrorJson::new(code, f.message)
            })?;
        if !(200..=299).contains(&outcome.status) {
            let _ = std::fs::remove_file(&dest);
            let code = if outcome.status == 404 {
                "not-found"
            } else {
                "network"
            };
            return Err(SiteErrorJson::new(
                code,
                format!("媒体服务器返回 HTTP {}", outcome.status),
            ));
        }
        // Refine the extension from Content-Type when the URL had none.
        let content_type = header_value(&outcome.headers, "content-type");
        let mut final_ext = media_extension(
            extension_from_url(url).as_deref().map(|_| url),
            content_type,
        );
        // Generic Content-Type and no URL extension: inspect the first bytes so the local file gets
        // a real media extension (Android's ContentProvider derives MIME from it).
        if final_ext == "bin"
            && let Ok(mut f) = std::fs::File::open(&dest)
        {
            use std::io::Read as _;
            let mut head = [0u8; 16];
            if let Ok(n) = f.read(&mut head)
                && let Some(sniffed) = sniff_media_extension(&head[..n])
            {
                final_ext = sniffed.to_string();
            }
        }
        let mut final_path = dest.clone();
        if final_ext != ext && final_ext.chars().all(|c| c.is_ascii_alphanumeric()) {
            let refined = lock(&self.cache).path_for(plugin_id, url, &final_ext);
            if refined != dest && std::fs::rename(&dest, &refined).is_ok() {
                final_path = refined;
            }
        }
        lock(&self.cache)
            .register(plugin_id, url, &final_path)
            .map_err(|e| SiteErrorJson::new("internal", e))?;
        Ok(final_path.to_string_lossy().to_string())
    }

    // ------------------------------------------------------------------ tick scheduler

    /// Schedules a tick check when a tick-interval exists; called from the tick thread.
    fn tick_once(self: &Arc<Self>) {
        let now = now_ms();
        let mut due: Vec<String> = Vec::new();
        {
            let mut rt = lock(&self.runtime);
            let enabled_with_tick: Vec<(String, u32)> = rt
                .records
                .iter()
                .filter(|r| r.enabled && r.tick_interval_ms.is_some())
                .map(|r| (r.id.clone(), r.tick_interval_ms.unwrap_or(1000)))
                .collect();
            for (id, interval) in &enabled_with_tick {
                let ms = *interval as u64;
                let entry = rt.ticks.entry(id.clone()).or_insert(TickState {
                    current_interval_ms: ms,
                    next_due_ms: now + ms,
                    stopped: false,
                });
                if entry.stopped || entry.next_due_ms > now {
                    continue;
                }
                due.push(id.clone());
            }
            // Remove tick state of plugins that no longer exist / are disabled.
            let valid: HashSet<String> = enabled_with_tick.into_iter().map(|(id, _)| id).collect();
            rt.ticks.retain(|id, _| valid.contains(id));
        }
        for id in due {
            let outcome = {
                let mut rt = lock(&self.runtime);
                if self.ensure_instance(&mut rt, &id).is_err() {
                    if let Some(t) = rt.ticks.get_mut(&id) {
                        t.current_interval_ms = (t.current_interval_ms * 2).min(3_600_000);
                        t.next_due_ms = now_ms() + t.current_interval_ms;
                    }
                    continue;
                }
                match rt.instances.get_mut(&id) {
                    Some(inst) => inst.tick(now),
                    None => continue,
                }
            };
            let mut rt = lock(&self.runtime);
            match outcome {
                Ok(Some(ms)) => {
                    let next = (ms as u64).clamp(1_000, 86_400_000);
                    if let Some(t) = rt.ticks.get_mut(&id) {
                        t.current_interval_ms = next;
                        t.next_due_ms = now_ms() + next;
                    }
                }
                Ok(None) => {
                    if let Some(t) = rt.ticks.get_mut(&id) {
                        t.stopped = true;
                    }
                }
                Err(CallError::Site(e)) => {
                    self.push_internal_log(&id, "warn", &format!("后台任务失败：{}", e.message));
                    if let Some(t) = rt.ticks.get_mut(&id) {
                        t.current_interval_ms = (t.current_interval_ms * 2).min(3_600_000);
                        t.next_due_ms = now_ms() + t.current_interval_ms;
                    }
                }
                Err(fault) => {
                    self.push_internal_log(
                        &id,
                        "error",
                        &format!("后台任务异常：{}", fault.message()),
                    );
                    rt.instances.remove(&id);
                    if let Some(t) = rt.ticks.get_mut(&id) {
                        t.current_interval_ms = (t.current_interval_ms * 2).min(3_600_000);
                        t.next_due_ms = now_ms() + t.current_interval_ms;
                    }
                }
            }
        }
    }

    /// Number of plugins currently holding a live wasm instance (diagnostics / tests).
    pub fn live_instance_count(&self) -> usize {
        lock(&self.runtime).instances.len()
    }
}

fn spawn_tick_thread(core: &Arc<HostCore>) {
    let weak = Arc::downgrade(core);
    let _ = std::thread::Builder::new()
        .name("vitrine-tick".into())
        .spawn(move || {
            loop {
                std::thread::sleep(Duration::from_millis(400));
                let Some(core) = weak.upgrade() else {
                    break;
                };
                core.tick_once();
            }
        });
}

/// Reads `<root>/plugins/<id>/meta.json` for every installed plugin. Plugins whose `plugin.wasm`
/// is missing are ignored.
fn load_records(root: &Path) -> Vec<PluginMeta> {
    let mut records = Vec::new();
    let Ok(entries) = std::fs::read_dir(root.join("plugins")) else {
        return records;
    };
    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let wasm = dir.join("plugin.wasm");
        let meta_path = dir.join("meta.json");
        if !wasm.is_file() {
            continue;
        }
        let Ok(bytes) = std::fs::read(&meta_path) else {
            continue;
        };
        let Ok(meta) = serde_json::from_slice::<PluginMeta>(&bytes) else {
            continue;
        };
        records.push(meta);
    }
    records.sort_by_key(|r| r.installed_at_ms);
    records
}

fn write_meta(dir: &Path, meta: &PluginMeta) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(meta).map_err(|e| e.to_string())?;
    atomic_write(&dir.join("meta.json"), &json)
}

/// Reads only the manifest of a plugin component (no files are written).
fn probe_manifest(bytes: &[u8]) -> Result<wit::SiteManifest, String> {
    let (_instance, manifest) = PluginInstance::load(bytes, |_| {
        HostState::with_store(
            Weak::new(),
            "probe",
            Allowlist::default(),
            Allowlist::default(),
            None,
            KvStore::default(),
            Arc::new(Mutex::new(Vec::new())),
        )
    })
    .map_err(|e| e.message().to_string())?;
    Ok(manifest)
}

fn join_strings(items: &[&String]) -> String {
    items
        .iter()
        .map(|s| s.as_str())
        .collect::<Vec<_>>()
        .join("、")
}

fn yes_no(v: bool) -> &'static str {
    if v { "有" } else { "无" }
}

fn format_ts(ts_ms: u64) -> String {
    let secs = ts_ms / 1000;
    let days = secs / 86_400;
    let rem = secs % 86_400;
    let (h, m, s) = (rem / 3600, (rem % 3600) / 60, rem % 60);
    // Civil date from days since Unix epoch (Howard Hinnant's algorithm).
    let z = days as i64 + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    format!("{year:04}-{month:02}-{d:02} {h:02}:{m:02}:{s:02} UTC")
}

/// A placeholder `MediaItemJson` constructor used by tests.
pub fn empty_media_item() -> MediaItemJson {
    MediaItemJson {
        kind: "image".into(),
        url: String::new(),
        thumb: None,
        width: None,
        height: None,
        duration_ms: None,
        size: None,
        caption: None,
    }
}

/// A placeholder `PostSummaryJson` constructor used by tests.
pub fn empty_post_summary() -> PostSummaryJson {
    PostSummaryJson {
        id: String::new(),
        title: String::new(),
        source_url: String::new(),
        date: None,
        thumb: None,
        excerpt: None,
        category_ids: Vec::new(),
        media_kind: None,
        media_count: None,
        duration_ms: None,
        locked: false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_starts_empty_and_creates_dirs() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("data");
        let core = HostCore::new(root.clone());
        assert!(root.join("plugins").is_dir());
        assert!(root.join("cache").is_dir());
        assert!(core.list_plugins().is_empty());
        assert_eq!(core.settings().download_concurrency, 3);
    }

    #[test]
    fn inspect_rejects_garbage() {
        let dir = tempfile::tempdir().unwrap();
        let core = HostCore::new(dir.path().join("data"));
        let bogus = dir.path().join("bogus.wasm");
        std::fs::write(&bogus, b"not wasm at all").unwrap();
        let err = core
            .inspect_plugin(bogus.to_string_lossy().as_ref())
            .unwrap_err();
        assert!(!err.is_empty());
    }

    #[test]
    fn settings_update_persists_and_applies_cache_limit() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("data");
        let core = HostCore::new(root.clone());
        let mut s = core.settings();
        s.set_concurrency(1).unwrap();
        s.set_theme("dark").unwrap();
        s.set_cache_limit(128 * 1024 * 1024).unwrap();
        let saved = core.update_settings(s).unwrap();
        assert_eq!(saved.download_concurrency, 1);
        assert_eq!(core.cache_stats().limit_bytes, 128 * 1024 * 1024);
        let reloaded = HostCore::new(root);
        assert_eq!(reloaded.settings().theme, "dark");
        assert_eq!(reloaded.settings().download_concurrency, 1);
    }

    #[test]
    fn ts_formatting() {
        assert_eq!(format_ts(0), "1970-01-01 00:00:00 UTC");
        assert_eq!(format_ts(1_700_000_000_000), "2023-11-14 22:13:20 UTC");
    }
}
