//! Vitrine native extension (`vitrine-native`, `nshm`) for NSH 0.12.
//!
//! Exposes the plugin host, site browsing, download manager and settings to TSX as JSON
//! strings. Every fallible function returns `Err` carrying a JSON `SiteError` object
//! (`{ code, message, retryAfterMs? }`) so the UI can react to structured error codes.

pub mod allowlist;
pub mod downloads;
pub mod http_engine;
pub mod kv;
pub mod media_cache;
pub mod model;
pub mod runtime;
pub mod settings;
pub mod updater;
pub mod util;
pub mod wasm_host;

use std::sync::Arc;

use nsh_core::element::Registry;
use nsh_core::prelude::{blocking, module, native_module};
use serde_json::json;

use crate::downloads::DownloadManager;
use crate::model::{DownloadOptionJson, SiteErrorJson};
use crate::runtime::{HostCore, host};
use crate::settings::Settings;

fn error_json(error: SiteErrorJson) -> String {
    serde_json::to_string(&error)
        .unwrap_or_else(|_| r#"{"code":"internal","message":"序列化错误失败"}"#.to_string())
}

fn internal(message: impl Into<String>) -> String {
    error_json(SiteErrorJson::new("internal", message))
}

fn to_json<T: serde::Serialize>(value: &T) -> Result<String, String> {
    serde_json::to_string(value).map_err(|e| internal(e.to_string()))
}

/// Runs a blocking closure on a worker thread and awaits it.
async fn offload<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    match blocking(f).await {
        Ok(result) => result,
        Err(e) => Err(internal(format!("后台任务失败：{e}"))),
    }
}

/// Application metadata shown on the About screen.
#[module]
pub struct AppInfo;

#[allow(non_snake_case)]
#[module]
impl AppInfo {
    /// Vitrine version.
    pub fn version() -> String {
        env!("CARGO_PKG_VERSION").to_string()
    }

    /// Source repository URL.
    pub fn repoUrl() -> String {
        "https://github.com/tiramission/vitrine".to_string()
    }

    /// Absolute path of the application data directory.
    pub fn dataDir() -> String {
        host().root.to_string_lossy().to_string()
    }
}

/// Site browsing through installed plugins: sites, categories, posts, detail, unlock, media.
#[module]
pub struct Site;

#[allow(non_snake_case)]
#[module]
impl Site {
    /// Enabled sites as JSON `PluginMeta[]`.
    pub async fn enabledSites() -> String {
        let h = host();
        offload(move || {
            let sites: Vec<_> = h.list_plugins().into_iter().filter(|p| p.enabled).collect();
            to_json(&sites)
        })
        .await
        .unwrap_or_else(|e| e)
    }

    /// Installed plugins (enabled or not) as JSON `PluginMeta[]`.
    pub async fn plugins() -> String {
        let h = host();
        offload(move || to_json(&h.list_plugins()))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Category tree for a plugin as JSON `CategoryJson[]`.
    pub async fn categories(pluginId: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            let list = h.site_categories(&pluginId).map_err(error_json)?;
            to_json(&list)
        })
        .await
    }

    /// One page of posts as JSON `PageJson`.
    pub async fn list(
        pluginId: String,
        cursor: Option<String>,
        limit: u32,
        query: Option<String>,
        category: Option<String>,
        seenCursors: Vec<String>,
    ) -> Result<String, String> {
        let h = host();
        offload(move || {
            let page = h
                .site_list(&pluginId, cursor, limit, query, category, seenCursors)
                .map_err(error_json)?;
            to_json(&page)
        })
        .await
    }

    /// Post detail as JSON `PostDetailJson`. Password-protected posts fail with
    /// `password-required`.
    pub async fn detail(pluginId: String, postId: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            let detail = h.site_detail(&pluginId, &postId).map_err(error_json)?;
            to_json(&detail)
        })
        .await
    }

    /// Unlocks a password-protected post and returns its detail as JSON `PostDetailJson`.
    pub async fn unlock(
        pluginId: String,
        postId: String,
        password: String,
    ) -> Result<String, String> {
        let h = host();
        offload(move || {
            let detail = h
                .site_unlock(&pluginId, &postId, &password)
                .map_err(error_json)?;
            to_json(&detail)
        })
        .await
    }

    /// Resolves a non-direct download link through the plugin into a direct URL
    /// (JSON `DownloadInfoJson`).
    pub async fn resolveDownload(pluginId: String, url: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            let info = h.resolve_download(&pluginId, &url).map_err(error_json)?;
            to_json(&info)
        })
        .await
    }

    /// Downloads `url` into the LRU media cache (if missing) and resolves with its local path.
    pub async fn cacheMedia(pluginId: String, url: String) -> Result<String, String> {
        let h = host();
        offload(move || h.cache_media(&pluginId, &url).map_err(error_json)).await
    }
}

/// Plugin management: install, update, enable/disable, uninstall, logs.
#[module]
pub struct Plugins;

#[allow(non_snake_case)]
#[module]
impl Plugins {
    /// Installed plugins as JSON `PluginMeta[]`.
    pub async fn list() -> String {
        let h = host();
        offload(move || to_json(&h.list_plugins()))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Inspects a `.wasm` file and returns the install/update confirmation preview
    /// (JSON `InstallPreview`).
    pub async fn inspect(path: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            let preview = h.inspect_plugin(&path).map_err(internal)?;
            to_json(&preview)
        })
        .await
    }

    /// Installs or updates the plugin from a previously inspected file (JSON `PluginMeta`).
    pub async fn install(path: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            let meta = h.install_plugin(&path).map_err(internal)?;
            to_json(&meta)
        })
        .await
    }

    /// Inspects `.wasm` bytes picked in-app (Android document picker): `name` is the picked
    /// file's display name, used as the preview's `path`. Returns JSON `InstallPreview`.
    pub async fn inspectBytes(name: String, bytes: Vec<u8>) -> Result<String, String> {
        let h = host();
        offload(move || {
            let preview = h.inspect_plugin_vec(&name, bytes).map_err(internal)?;
            to_json(&preview)
        })
        .await
    }

    /// Installs or updates the plugin from bytes previously picked in-app (JSON `PluginMeta`).
    pub async fn installBytes(name: String, bytes: Vec<u8>) -> Result<String, String> {
        let h = host();
        offload(move || {
            let meta = h.install_plugin_bytes(&bytes, &name).map_err(internal)?;
            to_json(&meta)
        })
        .await
    }

    /// Installs the plugin prepared by the preceding `inspect` / `inspectBytes` call using its
    /// preview token (JSON `PluginMeta`). The pending bytes are consumed once.
    pub async fn installPending(token: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            let meta = h.install_pending(&token).map_err(internal)?;
            to_json(&meta)
        })
        .await
    }

    /// Discards a pending preview (dialog cancelled or closed) to release cached plugin bytes.
    pub async fn discard(token: String) -> String {
        let h = host();
        h.discard_pending(&token);
        "ok".to_string()
    }

    /// Enables or disables an installed plugin (JSON `PluginMeta`).
    pub async fn setEnabled(id: String, enabled: bool) -> Result<String, String> {
        let h = host();
        offload(move || {
            let meta = h.set_enabled(&id, enabled).map_err(internal)?;
            to_json(&meta)
        })
        .await
    }

    /// Uninstalls a plugin, deleting its files, KV store and cached media. Unfinished
    /// downloads are cancelled.
    pub async fn uninstall(id: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            h.uninstall_plugin(&id).map_err(internal)?;
            Ok("ok".to_string())
        })
        .await
    }

    /// Logs of a plugin as JSON `LogEntry[]` (at most 500 entries).
    pub async fn logs(id: String) -> String {
        let h = host();
        offload(move || to_json(&h.plugin_logs(&id)))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Logs of a plugin as plain text (for copying).
    pub async fn logsText(id: String) -> String {
        let h = host();
        offload(move || Ok(h.plugin_logs_text(&id)))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Clears the log buffer of a plugin.
    pub async fn clearLogs(id: String) -> String {
        let h = host();
        offload(move || {
            h.clear_plugin_logs(&id);
            Ok("ok".to_string())
        })
        .await
        .unwrap_or_else(|e| e)
    }

    /// Number of queued/running downloads belonging to a plugin.
    pub async fn activeDownloads(id: String) -> u32 {
        let h = host();
        offload(move || Ok(h.downloads.active_count_for_plugin(&id) as u32))
            .await
            .unwrap_or(0)
    }

    /// Opens the application data directory in the system file manager.
    pub async fn openDataDir() -> Result<String, String> {
        let h = host();
        offload(move || {
            crate::downloads::open_folder(&h.root).map_err(internal)?;
            Ok("ok".to_string())
        })
        .await
    }
}

/// Download center: queue, cancel, retry, open folder.
#[module]
pub struct Downloads;

#[allow(non_snake_case)]
#[module]
impl Downloads {
    /// All download tasks with live progress overlaid, as JSON `DownloadTask[]`.
    pub async fn list() -> String {
        let h = host();
        offload(move || to_json(&h.downloads.list()))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Number of queued/running tasks (for the sidebar badge).
    pub async fn activeCount() -> u32 {
        let h = host();
        offload(move || {
            Ok(h.downloads
                .list()
                .iter()
                .filter(|t| t.status == "queued" || t.status == "running")
                .count() as u32)
        })
        .await
        .unwrap_or(0)
    }

    /// Enqueues a single media download. `index` is the 1-based position in the post.
    pub async fn single(
        pluginId: String,
        postId: Option<String>,
        postTitle: String,
        index: u32,
        url: String,
    ) -> Result<String, String> {
        let h = host();
        offload(move || {
            let task = h
                .downloads
                .enqueue_single(
                    &h,
                    &pluginId,
                    postId,
                    &postTitle,
                    index.max(1) as usize,
                    &url,
                )
                .map_err(internal)?;
            to_json(&task)
        })
        .await
    }

    /// Enqueues an album: downloads every media URL and packs them into one ZIP.
    pub async fn album(
        pluginId: String,
        postId: Option<String>,
        postTitle: String,
        urls: Vec<String>,
    ) -> Result<String, String> {
        let h = host();
        offload(move || {
            let task = h
                .downloads
                .enqueue_album(&h, &pluginId, postId, &postTitle, &urls)
                .map_err(internal)?;
            to_json(&task)
        })
        .await
    }

    /// Enqueues an external `detail.downloads` option. `optionJson` is a JSON
    /// `DownloadOptionJson` (`{label,url,kind,filename?,size?,password?}`).
    pub async fn external(
        pluginId: String,
        postId: Option<String>,
        postTitle: String,
        optionJson: String,
    ) -> Result<String, String> {
        let h = host();
        offload(move || {
            let option: DownloadOptionJson = serde_json::from_str(&optionJson)
                .map_err(|e| internal(format!("下载项格式无效：{e}")))?;
            let task = h
                .downloads
                .enqueue_external(&h, &pluginId, postId, &postTitle, &option)
                .map_err(internal)?;
            to_json(&task)
        })
        .await
    }

    /// Cancels a queued or running task.
    pub async fn cancel(id: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            h.downloads.cancel(&id).map_err(internal)?;
            Ok("ok".to_string())
        })
        .await
    }

    /// Pauses a queued or running task (it stays in the list and can be resumed).
    pub async fn pause(id: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            h.downloads.pause(&id).map_err(internal)?;
            Ok("ok".to_string())
        })
        .await
    }

    /// Removes a finished task; with `deleteFile`, also deletes the saved file.
    /// Returns `"file"`, `"missing"` or `"record"`.
    pub async fn remove(id: String, deleteFile: bool) -> Result<String, String> {
        let h = host();
        offload(move || h.downloads.remove(&id, deleteFile).map_err(internal)).await
    }

    /// Clears every finished task record (files are kept). Returns the number removed.
    pub async fn clearFinished() -> Result<u32, String> {
        let h = host();
        offload(move || Ok(h.downloads.clear_finished())).await
    }

    /// Re-queues a failed, cancelled or paused task.
    pub async fn retry(id: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            h.downloads.retry(&id).map_err(internal)?;
            Ok("ok".to_string())
        })
        .await
    }

    /// Opens the file manager with the task's file selected (or its folder).
    pub async fn openInFolder(id: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            h.downloads.open_in_folder(&id).map_err(internal)?;
            Ok("ok".to_string())
        })
        .await
    }
}

/// Settings and cache management.
#[module]
pub struct SettingsApi;

#[allow(non_snake_case)]
#[module]
impl SettingsApi {
    /// Current settings as JSON `Settings`.
    pub async fn get() -> String {
        let h = host();
        offload(move || to_json(&h.settings()))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Validates, persists and applies new settings (JSON `Settings`); returns the saved
    /// settings. Cache limit and proxy changes take effect immediately.
    pub async fn update(jsonText: String) -> Result<String, String> {
        let h = host();
        offload(move || {
            let parsed: Settings = serde_json::from_str(&jsonText)
                .map_err(|e| internal(format!("设置格式无效：{e}")))?;
            let saved = h.update_settings(parsed).map_err(internal)?;
            to_json(&saved)
        })
        .await
    }

    /// Media cache statistics (`{ totalBytes, limitBytes, fileCount }`).
    pub async fn cacheStats() -> String {
        let h = host();
        offload(move || to_json(&h.cache_stats()))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Clears all cached media files.
    pub async fn clearCache() -> Result<String, String> {
        let h = host();
        offload(move || {
            h.clear_cache();
            Ok("ok".to_string())
        })
        .await
    }

    /// Opens the configured download directory in the system file manager (creating it
    /// when missing).
    pub async fn openDownloadDir() -> Result<String, String> {
        let h = host();
        offload(move || {
            let dir = h.settings().download_dir;
            std::fs::create_dir_all(&dir)
                .map_err(|e| internal(format!("创建下载目录失败：{e}")))?;
            crate::downloads::open_folder(std::path::Path::new(&dir)).map_err(internal)?;
            Ok("ok".to_string())
        })
        .await
    }

    /// Host diagnostics: live instance count and root path (`{ root, instances }`).
    pub async fn diagnostics() -> String {
        let h = host();
        offload(move || {
            to_json(&json!({
                "root": h.root.to_string_lossy(),
                "instances": h.live_instance_count(),
            }))
        })
        .await
        .unwrap_or_else(|e| e)
    }
}

/// Per-install-mode self-update for the Windows setup.exe / MSIX channels. Portable builds and
/// Android APKs continue to use `nsh/updater`; this module supplies the install-mode descriptor
/// shown in the update panel for every platform and implements signed manifest handling for the
/// two Windows package formats that cannot swap the portable archive.
#[module]
pub struct Updater;

#[allow(non_snake_case)]
#[module]
impl Updater {
    /// Detected install form and update strategy as JSON `InstallInfo`.
    pub async fn installInfo() -> String {
        offload(|| to_json(&crate::updater::current_install_info()))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Checks the signed release manifest for the current install mode. Returns a JSON
    /// `UpdateDescriptor` or the string `null` when already up to date.
    pub async fn check() -> Result<String, String> {
        offload(|| match crate::updater::check_for_update()? {
            Some(update) => to_json(&update),
            None => Ok("null".to_string()),
        })
        .await
    }

    /// Downloads the asset selected by the last `check`, verifies its SHA-256, and returns the
    /// resulting JSON `DownloadState`.
    pub async fn download() -> Result<String, String> {
        offload(|| {
            let state = crate::updater::download_update()?;
            to_json(&state)
        })
        .await
    }

    /// Current download / install progress as JSON `DownloadState`.
    pub async fn progress() -> String {
        offload(|| Ok(crate::updater::download_state_json()))
            .await
            .unwrap_or_else(|e| e)
    }

    /// Applies the staged update according to the detected install mode (silently runs
    /// setup.exe or deploys the MSIX in-process). The process exits on success.
    pub async fn install() -> Result<String, String> {
        offload(crate::updater::install_update).await
    }

    /// Clears checked-update and download state.
    pub fn dismiss() -> String {
        crate::updater::dismiss_update()
    }
}

/// The crate's UI set: what `App.tsx` imports from `vitrine-native`.
#[native_module("vitrine-native")]
fn native(registry: &mut Registry) {
    registry
        .module::<AppInfo>()
        .module::<Site>()
        .module::<Plugins>()
        .module::<Downloads>()
        .module::<SettingsApi>()
        .module::<Updater>();
}

/// Convenience for tests: install a host rooted at `root` as the process-wide host.
pub fn use_test_host(root: &std::path::Path) -> Arc<HostCore> {
    runtime::set_host_for_tests(root)
}

/// Access to the download manager of the given host.
pub fn downloads_of(host: &HostCore) -> &DownloadManager {
    &host.downloads
}
