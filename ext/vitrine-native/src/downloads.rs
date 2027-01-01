//! Download queue: single media, album ZIP packing, and external download options
//! (optionally resolved through the plugin's `resolve-download`). Progress is persisted in
//! `<app-data>/downloads.json`; running downloads update a lock-free "live" overlay so the UI
//! can poll without blocking on the worker threads.

use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, Weak};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::allowlist::Allowlist;
use crate::http_engine::{HttpFail, ProxySettings, StreamOutcome, classify_io_error};
use crate::model::DownloadOptionJson;
use crate::runtime::HostCore;
use crate::util::{
    atomic_write, clean_title, format_bytes, media_extension, now_ms, sanitize_filename,
    sha256_hex, truncate_chars, unique_path,
};

/// One file inside a download task.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItem {
    /// URL to download (for external tasks this is the source URL handed to `resolve-download`).
    pub url: String,
    /// File stem (without extension) suggested for this item.
    pub filename: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTask {
    pub id: String,
    pub plugin_id: String,
    pub plugin_name: String,
    pub post_id: Option<String>,
    /// Display title (final file name once finished).
    pub title: String,
    /// `single` | `album` | `external`
    pub kind: String,
    /// `queued` | `running` | `paused` | `done` | `failed` | `cancelled`
    pub status: String,
    /// 0–100.
    pub progress: f64,
    pub bytes_done: u64,
    pub bytes_total: Option<u64>,
    pub speed_bps: u64,
    pub file_path: Option<String>,
    pub error: Option<String>,
    /// Extraction password for an external archive (static or resolved), if any.
    pub password: Option<String>,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,

    // ---- internal bookkeeping (persisted, not meant for display) ----
    /// Cleaned post title: directory name under `<download dir>/<plugin>/`.
    pub base_title: String,
    pub items: Vec<DownloadItem>,
    /// Original `download-option.kind` for external tasks.
    pub external_kind: Option<String>,
    /// True when the source URL must go through `resolve-download` before downloading.
    pub needs_resolve: bool,
    /// True when all items are packed into one ZIP (album).
    pub make_zip: bool,
    pub filename_hint: Option<String>,
    pub attempts: u32,
}

impl DownloadTask {
    pub fn is_active(&self) -> bool {
        self.status == "queued" || self.status == "running"
    }
}

#[derive(Default)]
struct TaskLive {
    bytes_done: AtomicU64,
    bytes_total: AtomicU64,
    speed_bps: AtomicU64,
    cancel: AtomicBool,
    /// Set when the user pauses instead of cancels, so the worker records `paused`.
    paused: AtomicBool,
    /// Progress in basis points (0–10000); used when bytes alone cannot express progress
    /// (album downloads, unknown Content-Length).
    fraction_bp: AtomicU64,
}

struct Inner {
    tasks: Vec<DownloadTask>,
}

/// Handle used by a worker to report progress and observe cancellation.
struct Progress {
    live: Arc<TaskLive>,
    last_at: Instant,
    last_bytes: u64,
}

impl Progress {
    fn new(live: Arc<TaskLive>) -> Self {
        Self {
            live,
            last_at: Instant::now(),
            last_bytes: 0,
        }
    }
    fn cancelled(&self) -> bool {
        self.live.cancel.load(Ordering::Relaxed)
    }
    fn report(&mut self, done: u64, total: Option<u64>) -> bool {
        if self.cancelled() {
            return false;
        }
        self.live.bytes_done.store(done, Ordering::Relaxed);
        if let Some(t) = total {
            self.live.bytes_total.store(t, Ordering::Relaxed);
        }
        let now = Instant::now();
        let dt = now.duration_since(self.last_at);
        if dt >= Duration::from_millis(250) {
            let delta = done.saturating_sub(self.last_bytes);
            let bps = (delta as f64 / dt.as_secs_f64()) as u64;
            self.live.speed_bps.store(bps, Ordering::Relaxed);
            self.last_at = now;
            self.last_bytes = done;
        }
        true
    }
}

/// Download manager shared through `HostCore`.
pub struct DownloadManager {
    root: PathBuf,
    core: OnceLock<Weak<HostCore>>,
    inner: Mutex<Inner>,
    live: Mutex<HashMap<String, Arc<TaskLive>>>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

impl DownloadManager {
    /// Loads persisted tasks. Interrupted tasks (queued/running at exit) become failed so the
    /// user can retry them.
    pub fn new(root: &Path) -> Self {
        let mut tasks: Vec<DownloadTask> = Vec::new();
        let path = root.join("downloads.json");
        if let Ok(bytes) = std::fs::read(&path)
            && let Ok(loaded) = serde_json::from_slice::<Vec<DownloadTask>>(&bytes)
        {
            tasks = loaded;
        }
        let mut changed = false;
        for task in &mut tasks {
            if task.is_active() {
                task.status = "failed".into();
                task.error = Some("应用重启，任务已中断，请重试".into());
                task.speed_bps = 0;
                task.updated_at_ms = now_ms();
                changed = true;
            }
        }
        let manager = Self {
            root: root.to_path_buf(),
            core: OnceLock::new(),
            inner: Mutex::new(Inner { tasks }),
            live: Mutex::new(HashMap::new()),
        };
        if changed {
            manager.persist();
        }
        manager
    }

    /// Binds the manager to its host and starts the dispatcher thread.
    pub fn start(self: &Arc<Self>, core: &Arc<HostCore>) {
        let _ = self.core.set(Arc::downgrade(core));
        let weak_dm = Arc::downgrade(self);
        let weak_core = Arc::downgrade(core);
        let _ = std::thread::Builder::new()
            .name("vitrine-downloads".into())
            .spawn(move || {
                loop {
                    std::thread::sleep(Duration::from_millis(120));
                    let Some(dm) = weak_dm.upgrade() else {
                        break;
                    };
                    let Some(core) = weak_core.upgrade() else {
                        break;
                    };
                    dm.dispatch(&core);
                }
            });
    }

    fn persist(&self) {
        let tasks = lock(&self.inner).tasks.clone();
        if let Ok(json) = serde_json::to_vec_pretty(&tasks) {
            let _ = atomic_write(&self.root.join("downloads.json"), &json);
        }
    }

    /// Spawns workers for queued tasks while below the configured concurrency.
    fn dispatch(self: &Arc<Self>, core: &Arc<HostCore>) {
        let concurrency = core.settings().download_concurrency.clamp(1, 4) as usize;
        let mut to_start: Vec<String> = Vec::new();
        {
            let mut live = lock(&self.live);
            // Drop live entries whose worker vanished unexpectedly.
            let tasks = lock(&self.inner).tasks.clone();
            let active_ids: HashSet<&str> = tasks
                .iter()
                .filter(|t| t.status == "running")
                .map(|t| t.id.as_str())
                .collect();
            live.retain(|id, _| active_ids.contains(id.as_str()));
            let mut running = live.len();
            if running >= concurrency {
                return;
            }
            for task in &tasks {
                if task.status == "queued" && !live.contains_key(&task.id) {
                    live.insert(task.id.clone(), Arc::new(TaskLive::default()));
                    to_start.push(task.id.clone());
                    running += 1;
                    if running >= concurrency {
                        break;
                    }
                }
            }
        }
        for id in to_start {
            let weak_dm = Arc::downgrade(self);
            let core = core.clone();
            let _ = std::thread::Builder::new()
                .name(format!("vitrine-dl-{id}"))
                .spawn(move || {
                    let Some(dm) = weak_dm.upgrade() else {
                        return;
                    };
                    dm.run_task(&core, &id);
                });
        }
    }

    fn live_for(&self, id: &str) -> Arc<TaskLive> {
        let mut live = lock(&self.live);
        live.entry(id.to_string())
            .or_insert_with(|| Arc::new(TaskLive::default()))
            .clone()
    }

    /// Tasks with live progress overlaid, newest first.
    pub fn list(&self) -> Vec<DownloadTask> {
        let mut tasks = lock(&self.inner).tasks.clone();
        let live = lock(&self.live);
        for task in &mut tasks {
            if let Some(l) = live.get(&task.id)
                && task.status == "running"
            {
                let done = l.bytes_done.load(Ordering::Relaxed);
                let total = l.bytes_total.load(Ordering::Relaxed);
                task.bytes_done = done;
                if total > 0 {
                    task.bytes_total = Some(total);
                }
                let bp = l.fraction_bp.load(Ordering::Relaxed);
                if bp > 0 {
                    task.progress = (bp as f64 / 100.0).clamp(0.0, 99.5);
                } else if total > 0 {
                    task.progress = ((done as f64 / total as f64) * 100.0).clamp(0.0, 99.5);
                }
                task.speed_bps = l.speed_bps.load(Ordering::Relaxed);
            }
        }
        tasks.sort_by_key(|t| std::cmp::Reverse(t.created_at_ms));
        tasks
    }

    pub fn get(&self, id: &str) -> Option<DownloadTask> {
        self.list().into_iter().find(|t| t.id == id)
    }

    /// Number of queued/running tasks belonging to `plugin_id`.
    pub fn active_count_for_plugin(&self, plugin_id: &str) -> usize {
        lock(&self.inner)
            .tasks
            .iter()
            .filter(|t| t.plugin_id == plugin_id && t.is_active())
            .count()
    }

    /// Cancels queued and running tasks of a plugin (used before uninstalling it).
    pub fn cancel_for_plugin(&self, plugin_id: &str) -> usize {
        let mut count = 0;
        {
            let mut inner = lock(&self.inner);
            let now = now_ms();
            for task in &mut inner.tasks {
                if task.plugin_id == plugin_id && task.is_active() {
                    task.status = "cancelled".into();
                    task.error = Some("插件已卸载，下载已取消".into());
                    task.updated_at_ms = now;
                    task.speed_bps = 0;
                    count += 1;
                }
            }
        }
        let live = lock(&self.live);
        for l in live.values() {
            l.cancel.store(true, Ordering::Relaxed);
        }
        if count > 0 {
            self.persist();
        }
        count
    }

    fn push_task(&self, task: DownloadTask) {
        {
            let mut inner = lock(&self.inner);
            inner.tasks.push(task);
            // Keep history bounded: drop the oldest finished tasks beyond 300.
            if inner.tasks.len() > 300 {
                let mut removed = 0;
                let excess = inner.tasks.len() - 300;
                inner.tasks.retain(|t| {
                    if removed < excess && !t.is_active() {
                        removed += 1;
                        false
                    } else {
                        true
                    }
                });
            }
        }
        self.persist();
    }

    /// Enqueues a single media file. `url` must be on the plugin's media-hosts allow-list.
    pub fn enqueue_single(
        &self,
        core: &HostCore,
        plugin_id: &str,
        post_id: Option<String>,
        post_title: &str,
        index: usize,
        url: &str,
    ) -> Result<DownloadTask, String> {
        let (plugin_name, media_allow) = plugin_identity(core, plugin_id)?;
        if !media_allow.allows_url(url) {
            return Err("媒体地址不在插件的 media-hosts 白名单内，已拒绝下载".into());
        }
        let base_title = clean_title(post_title);
        let stem = truncate_chars(&format!("{base_title}_{index}"), 100);
        let task = DownloadTask {
            id: new_task_id(),
            plugin_id: plugin_id.to_string(),
            plugin_name,
            post_id,
            title: stem.to_string(),
            kind: "single".into(),
            status: "queued".into(),
            progress: 0.0,
            bytes_done: 0,
            bytes_total: None,
            speed_bps: 0,
            file_path: None,
            error: None,
            password: None,
            created_at_ms: now_ms(),
            updated_at_ms: now_ms(),
            base_title,
            items: vec![DownloadItem {
                url: url.to_string(),
                filename: stem,
            }],
            external_kind: None,
            needs_resolve: false,
            make_zip: false,
            filename_hint: None,
            attempts: 0,
        };
        self.push_task(task.clone());
        Ok(task)
    }

    /// Enqueues an album: every media URL is downloaded, then packed into one ZIP.
    pub fn enqueue_album(
        &self,
        core: &HostCore,
        plugin_id: &str,
        post_id: Option<String>,
        post_title: &str,
        urls: &[String],
    ) -> Result<DownloadTask, String> {
        let (plugin_name, media_allow) = plugin_identity(core, plugin_id)?;
        if urls.is_empty() {
            return Err("该帖子没有可下载的媒体".into());
        }
        for url in urls {
            if !media_allow.allows_url(url) {
                return Err("媒体地址不在插件的 media-hosts 白名单内，已拒绝下载".into());
            }
        }
        let base_title = clean_title(post_title);
        let items: Vec<DownloadItem> = urls
            .iter()
            .enumerate()
            .map(|(i, url)| DownloadItem {
                url: url.clone(),
                filename: truncate_chars(&format!("{base_title}_{}", i + 1), 100),
            })
            .collect();
        let task = DownloadTask {
            id: new_task_id(),
            plugin_id: plugin_id.to_string(),
            plugin_name,
            post_id,
            title: format!("{base_title}.zip"),
            kind: "album".into(),
            status: "queued".into(),
            progress: 0.0,
            bytes_done: 0,
            bytes_total: None,
            speed_bps: 0,
            file_path: None,
            error: None,
            password: None,
            created_at_ms: now_ms(),
            updated_at_ms: now_ms(),
            base_title,
            items,
            external_kind: None,
            needs_resolve: false,
            make_zip: true,
            filename_hint: None,
            attempts: 0,
        };
        self.push_task(task.clone());
        Ok(task)
    }

    /// Enqueues one `detail.downloads` entry. URLs outside `media-hosts` are treated as
    /// non-direct links and resolved through `resolve-download` when the task runs.
    #[allow(clippy::too_many_arguments)]
    pub fn enqueue_external(
        &self,
        core: &HostCore,
        plugin_id: &str,
        post_id: Option<String>,
        post_title: &str,
        option: &DownloadOptionJson,
    ) -> Result<DownloadTask, String> {
        let (plugin_name, media_allow) = plugin_identity(core, plugin_id)?;
        if option.url.trim().is_empty() {
            return Err("下载项缺少地址".into());
        }
        let needs_resolve = !media_allow.allows_url(&option.url);
        let base_title = clean_title(post_title);
        let display = option
            .filename
            .clone()
            .unwrap_or_else(|| option.label.clone());
        let task = DownloadTask {
            id: new_task_id(),
            plugin_id: plugin_id.to_string(),
            plugin_name,
            post_id,
            title: truncate_chars(display.trim(), 120),
            kind: "external".into(),
            status: "queued".into(),
            progress: 0.0,
            bytes_done: 0,
            bytes_total: None,
            speed_bps: 0,
            file_path: None,
            error: None,
            password: option.password.clone(),
            created_at_ms: now_ms(),
            updated_at_ms: now_ms(),
            base_title,
            items: vec![DownloadItem {
                url: option.url.clone(),
                filename: String::new(),
            }],
            external_kind: Some(option.kind.clone()),
            needs_resolve,
            make_zip: false,
            filename_hint: option.filename.clone(),
            attempts: 0,
        };
        self.push_task(task.clone());
        Ok(task)
    }

    /// Cancels a queued or running task.
    pub fn cancel(&self, id: &str) -> Result<(), String> {
        let mut inner = lock(&self.inner);
        let task = inner
            .tasks
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or_else(|| "任务不存在".to_string())?;
        match task.status.as_str() {
            "queued" => {
                task.status = "cancelled".into();
                task.error = Some("已取消".into());
                task.updated_at_ms = now_ms();
                drop(inner);
                self.persist();
                Ok(())
            }
            "running" => {
                drop(inner);
                let live = lock(&self.live);
                if let Some(l) = live.get(id) {
                    l.cancel.store(true, Ordering::Relaxed);
                }
                Ok(())
            }
            "done" => Err("任务已完成，无法取消".into()),
            _ => Err("任务已结束".into()),
        }
    }

    /// Pauses a queued or running task. A paused task keeps its history entry and can be
    /// resumed with `retry`; resuming restarts the transfer from the beginning (no HTTP Range
    /// resume in this version).
    pub fn pause(&self, id: &str) -> Result<(), String> {
        let mut inner = lock(&self.inner);
        let task = inner
            .tasks
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or_else(|| "任务不存在".to_string())?;
        match task.status.as_str() {
            "queued" => {
                task.status = "paused".into();
                task.error = None;
                task.speed_bps = 0;
                task.updated_at_ms = now_ms();
                drop(inner);
                self.persist();
                Ok(())
            }
            "running" => {
                drop(inner);
                let live = lock(&self.live);
                if let Some(l) = live.get(id) {
                    l.paused.store(true, Ordering::Relaxed);
                    l.cancel.store(true, Ordering::Relaxed);
                    Ok(())
                } else {
                    Err("任务未在运行中".into())
                }
            }
            "paused" => Err("任务已暂停".into()),
            _ => Err("任务已结束，无法暂停".into()),
        }
    }

    /// Removes one finished task record. With `delete_file`, also deletes the saved file of a
    /// completed task. Returns `"file"` (file deleted), `"missing"` (file already absent) or
    /// `"record"` (record only), so the UI can word the confirmation.
    pub fn remove(&self, id: &str, delete_file: bool) -> Result<String, String> {
        let file_path = {
            let inner = lock(&self.inner);
            let task = inner
                .tasks
                .iter()
                .find(|t| t.id == id)
                .ok_or_else(|| "任务不存在".to_string())?;
            if task.is_active() {
                return Err("任务正在进行，请先暂停或取消".into());
            }
            task.file_path.clone()
        };
        let mut deleted = false;
        if delete_file && let Some(path) = file_path.as_deref() {
            let file = PathBuf::from(path);
            if file.is_file() {
                std::fs::remove_file(&file).map_err(|e| format!("删除文件失败：{e}"))?;
                deleted = true;
                if let Some(parent) = file.parent() {
                    // Best effort: drop the now-empty post folder, keep anything else.
                    let _ = std::fs::remove_dir(parent);
                }
            }
        }
        {
            let mut inner = lock(&self.inner);
            if let Some(pos) = inner.tasks.iter().position(|t| t.id == id) {
                inner.tasks.remove(pos);
            }
        }
        self.persist();
        Ok(if !delete_file {
            "record".into()
        } else if deleted {
            "file".into()
        } else {
            "missing".into()
        })
    }

    /// Removes every finished task record (done / failed / cancelled / paused), keeping all
    /// files on disk. Returns how many records were removed.
    pub fn clear_finished(&self) -> u32 {
        let removed = {
            let mut inner = lock(&self.inner);
            let before = inner.tasks.len();
            inner.tasks.retain(|t| t.is_active());
            (before - inner.tasks.len()) as u32
        };
        if removed > 0 {
            self.persist();
        }
        removed
    }

    /// Re-queues a failed, cancelled or paused task.
    pub fn retry(&self, id: &str) -> Result<(), String> {
        let mut inner = lock(&self.inner);
        let task = inner
            .tasks
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or_else(|| "任务不存在".to_string())?;
        if task.status == "running" || task.status == "queued" {
            return Err("任务正在进行中".into());
        }
        if task.status == "done" {
            return Err("任务已完成；如需再次下载请重新发起".into());
        }
        task.status = "queued".into();
        task.error = None;
        task.progress = 0.0;
        task.bytes_done = 0;
        task.bytes_total = None;
        task.speed_bps = 0;
        task.file_path = None;
        task.updated_at_ms = now_ms();
        drop(inner);
        self.persist();
        Ok(())
    }

    /// Opens the task's file (selected) or destination folder in the system file manager.
    pub fn open_in_folder(&self, id: &str) -> Result<(), String> {
        let task = self.get(id).ok_or_else(|| "任务不存在".to_string())?;
        let Some(file) = task.file_path.as_ref().map(PathBuf::from) else {
            return Err("任务尚未生成文件".into());
        };
        if file.is_file() {
            reveal_in_file_manager(&file)
        } else if let Some(dir) = file.parent().filter(|d| d.is_dir()) {
            open_folder(dir)
        } else {
            Err("文件已被移动或删除".into())
        }
    }

    fn run_task(&self, core: &Arc<HostCore>, id: &str) {
        let live_arc = self.live_for(id);
        // Mark running.
        let task_snapshot = {
            let mut inner = lock(&self.inner);
            let Some(task) = inner.tasks.iter_mut().find(|t| t.id == id) else {
                self.live
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .remove(id);
                return;
            };
            if task.status != "queued" {
                // Cancelled before start.
                drop(inner);
                lock(&self.live).remove(id);
                return;
            }
            task.status = "running".into();
            task.progress = 0.0;
            task.bytes_done = 0;
            task.bytes_total = None;
            task.speed_bps = 0;
            task.error = None;
            task.attempts += 1;
            task.updated_at_ms = now_ms();
            task.clone()
        };
        self.persist();

        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let mut progress = Progress::new(live_arc.clone());
            match task_snapshot.kind.as_str() {
                "single" => self.exec_single(core, &task_snapshot, &mut progress),
                "album" => self.exec_album(core, &task_snapshot, &mut progress),
                "external" => self.exec_external(core, &task_snapshot, &mut progress),
                other => Err(TaskFailure::fatal(format!("未知的任务类型 `{other}`"))),
            }
        }));

        let outcome = match result {
            Ok(r) => r,
            Err(_) => Err(TaskFailure::fatal("下载线程异常终止")),
        };

        let was_paused = live_arc.paused.load(Ordering::Relaxed);
        {
            let mut inner = lock(&self.inner);
            if let Some(task) = inner.tasks.iter_mut().find(|t| t.id == id) {
                let now = now_ms();
                match outcome {
                    Ok(done) => {
                        task.status = "done".into();
                        task.progress = 100.0;
                        task.bytes_done = done.bytes;
                        task.bytes_total = Some(done.bytes);
                        task.speed_bps = 0;
                        task.file_path = Some(done.file_path.to_string_lossy().to_string());
                        task.title = done
                            .file_path
                            .file_name()
                            .map(|n| n.to_string_lossy().to_string())
                            .unwrap_or(task.title.clone());
                        task.error = None;
                    }
                    Err(fail) => {
                        if fail.cancelled && was_paused {
                            task.status = "paused".into();
                            task.error = None;
                            let done = live_arc.bytes_done.load(Ordering::Relaxed);
                            let total = live_arc.bytes_total.load(Ordering::Relaxed);
                            let bp = live_arc.fraction_bp.load(Ordering::Relaxed);
                            task.bytes_done = done;
                            if total > 0 {
                                task.bytes_total = Some(total);
                            }
                            if bp > 0 {
                                task.progress = (bp as f64 / 100.0).clamp(0.0, 99.5);
                            } else if let Some(t) = task.bytes_total
                                && t > 0
                            {
                                task.progress = ((done as f64 / t as f64) * 100.0).clamp(0.0, 99.5);
                            }
                        } else if fail.cancelled {
                            task.status = "cancelled".into();
                            task.error = Some(fail.message);
                        } else {
                            task.status = "failed".into();
                            task.error = Some(fail.message);
                        }
                        task.speed_bps = 0;
                    }
                }
                task.updated_at_ms = now;
            }
        }
        self.persist();
        lock(&self.live).remove(id);
    }

    // ------------------------------------------------------------ executors

    fn exec_single(
        &self,
        core: &HostCore,
        task: &DownloadTask,
        progress: &mut Progress,
    ) -> Result<DoneFile, TaskFailure> {
        let item = task
            .items
            .first()
            .ok_or_else(|| TaskFailure::fatal("任务缺少下载项"))?;
        let meta = core
            .plugin_meta(&task.plugin_id)
            .ok_or_else(|| TaskFailure::fatal("来源插件已被卸载或不存在，无法下载"))?;
        let media_allow = Allowlist::parse(&meta.media_hosts)
            .map_err(|e| TaskFailure::fatal(format!("插件媒体白名单无效：{e}")))?;
        if !media_allow.allows_url(&item.url) {
            return Err(TaskFailure::fatal(
                "媒体地址不在插件的 media-hosts 白名单内，已拒绝下载",
            ));
        }
        let dest_dir = self.post_dir(core, &meta.name, &task.base_title)?;
        let staging_name = format!(".dl-{}-{}", task.id, new_task_id());
        let staging = dest_dir.join(&staging_name);
        let outcome = stream_item(
            core,
            &media_allow,
            &meta,
            &item.url,
            progress,
            0,
            0,
            None,
            &staging,
        )?;
        let content_type = crate::http_engine::header_value(&outcome.headers, "content-type");
        let ext = media_extension(Some(&item.url), content_type);
        let final_name = format!("{}.{ext}", sanitize_filename(&item.filename, "file"));
        let final_path = unique_path(&dest_dir, &final_name);
        if let Err(e) = std::fs::rename(&staging, &final_path) {
            let _ = std::fs::remove_file(&staging);
            return Err(io_failure(&e, "保存文件失败"));
        }
        Ok(DoneFile {
            file_path: final_path,
            bytes: outcome.bytes,
        })
    }

    fn exec_album(
        &self,
        core: &HostCore,
        task: &DownloadTask,
        progress: &mut Progress,
    ) -> Result<DoneFile, TaskFailure> {
        let meta = core
            .plugin_meta(&task.plugin_id)
            .ok_or_else(|| TaskFailure::fatal("来源插件已被卸载或不存在，无法下载"))?;
        let media_allow = Allowlist::parse(&meta.media_hosts)
            .map_err(|e| TaskFailure::fatal(format!("插件媒体白名单无效：{e}")))?;
        let dest_dir = self.post_dir(core, &meta.name, &task.base_title)?;
        let staging_dir = self.root.join("tmp").join(format!("album-{}", task.id));
        let _ = std::fs::remove_dir_all(&staging_dir);
        std::fs::create_dir_all(&staging_dir).map_err(|e| io_failure(&e, "创建临时目录失败"))?;
        let cleanup = |dir: &Path| {
            let _ = std::fs::remove_dir_all(dir);
        };
        if task.items.is_empty() {
            cleanup(&staging_dir);
            return Err(TaskFailure::fatal("该帖子没有可打包的媒体"));
        }

        let mut prefix_bytes: u64 = 0;
        let mut prefix_total: u64 = 0;
        let mut total_known = true;
        let mut staged: Vec<(String, PathBuf, u64)> = Vec::new();
        let count = task.items.len();

        for (idx, item) in task.items.iter().enumerate() {
            if progress.cancelled() {
                cleanup(&staging_dir);
                return Err(TaskFailure::cancelled());
            }
            if !media_allow.allows_url(&item.url) {
                cleanup(&staging_dir);
                return Err(TaskFailure::fatal(format!(
                    "第 {} 个媒体的地址不在插件的 media-hosts 白名单内，已拒绝下载",
                    idx + 1
                )));
            }
            let mut attempt = 0u32;
            let outcome = loop {
                if progress.cancelled() {
                    cleanup(&staging_dir);
                    return Err(TaskFailure::cancelled());
                }
                let staging = staging_dir.join(format!("item-{idx}-a{attempt}"));
                match stream_item(
                    core,
                    &media_allow,
                    &meta,
                    &item.url,
                    progress,
                    prefix_bytes,
                    prefix_total,
                    Some((idx, count)),
                    &staging,
                ) {
                    Ok(outcome) => break (outcome, staging),
                    Err(fail) => {
                        let _ = std::fs::remove_file(&staging);
                        if fail.cancelled || attempt >= 2 {
                            cleanup(&staging_dir);
                            return Err(TaskFailure {
                                message: format!("第 {} 张下载失败：{}", idx + 1, fail.message),
                                cancelled: fail.cancelled,
                            });
                        }
                        let backoff = Duration::from_millis(400 * (1u64 << attempt));
                        attempt += 1;
                        // Cancellation-aware sleep.
                        let deadline = Instant::now() + backoff;
                        while Instant::now() < deadline {
                            if progress.cancelled() {
                                cleanup(&staging_dir);
                                return Err(TaskFailure::cancelled());
                            }
                            std::thread::sleep(Duration::from_millis(50));
                        }
                    }
                }
            };
            let (outcome, staging) = outcome;
            let content_type = crate::http_engine::header_value(&outcome.headers, "content-type");
            let ext = media_extension(Some(&item.url), content_type);
            let final_name = format!("{}.{ext}", sanitize_filename(&item.filename, "file"));
            let staged_path = staging_dir.join(&final_name);
            if let Err(e) = std::fs::rename(&staging, &staged_path) {
                cleanup(&staging_dir);
                return Err(io_failure(&e, "整理临时文件失败"));
            }
            prefix_bytes += outcome.bytes;
            match crate::http_engine::header_value(&outcome.headers, "content-length")
                .and_then(|v| v.trim().parse::<u64>().ok())
            {
                Some(t) => prefix_total += t,
                None => total_known = false,
            }
            let _ = progress.report(prefix_bytes, total_known.then_some(prefix_total));
            staged.push((final_name, staged_path, outcome.bytes));
        }

        // Pack into `<base_title>.zip` inside the destination directory.
        let zip_name = format!("{}.zip", sanitize_filename(&task.base_title, "album"));
        let zip_path = unique_path(&dest_dir, &zip_name);
        let partial = crate::http_engine::partial_path(&zip_path);
        let zip_result: Result<u64, TaskFailure> = (|| {
            let file = File::create(&partial).map_err(|e| io_failure(&e, "创建 ZIP 文件失败"))?;
            let mut writer = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            for (name, path, _) in &staged {
                let bytes =
                    std::fs::read(path).map_err(|e| io_failure(&e, "读取临时媒体文件失败"))?;
                writer
                    .start_file(name.as_str(), options)
                    .map_err(|e| TaskFailure::fatal(format!("写入 ZIP 失败：{e}")))?;
                writer
                    .write_all(&bytes)
                    .map_err(|e| io_failure(&e, "写入 ZIP 失败"))?;
            }
            let file = writer
                .finish()
                .map_err(|e| TaskFailure::fatal(format!("完成 ZIP 失败：{e}")))?;
            let _ = file.sync_all();
            let size = std::fs::metadata(&partial).map(|m| m.len()).unwrap_or(0);
            Ok(size)
        })();
        let zip_size = match zip_result {
            Ok(size) => size,
            Err(e) => {
                let _ = std::fs::remove_file(&partial);
                cleanup(&staging_dir);
                return Err(e);
            }
        };
        if let Err(e) = std::fs::rename(&partial, &zip_path) {
            let _ = std::fs::remove_file(&partial);
            cleanup(&staging_dir);
            return Err(io_failure(&e, "保存 ZIP 文件失败"));
        }
        cleanup(&staging_dir);
        Ok(DoneFile {
            file_path: zip_path,
            bytes: zip_size,
        })
    }

    fn exec_external(
        &self,
        core: &HostCore,
        task: &DownloadTask,
        progress: &mut Progress,
    ) -> Result<DoneFile, TaskFailure> {
        let meta = core
            .plugin_meta(&task.plugin_id)
            .ok_or_else(|| TaskFailure::fatal("来源插件已被卸载或不存在，无法下载"))?;
        let media_allow = Allowlist::parse(&meta.media_hosts)
            .map_err(|e| TaskFailure::fatal(format!("插件媒体白名单无效：{e}")))?;
        let source_url = task
            .items
            .first()
            .map(|i| i.url.clone())
            .ok_or_else(|| TaskFailure::fatal("任务缺少下载项"))?;

        let mut url = source_url.clone();
        let mut filename: Option<String> = task.filename_hint.clone();
        let mut password: Option<String> = task.password.clone();
        let mut known_size: Option<u64> = None;

        if task.needs_resolve {
            if progress.cancelled() {
                return Err(TaskFailure::cancelled());
            }
            let info = core
                .resolve_download(&task.plugin_id, &source_url)
                .map_err(|e| TaskFailure::fatal(format!("解析下载地址失败：{}", e.message)))?;
            if !media_allow.allows_url(&info.url) {
                return Err(TaskFailure::fatal(
                    "resolve-download 返回的地址不在插件的 media-hosts 白名单内，已拒绝下载",
                ));
            }
            url = info.url;
            if info.filename.is_some() {
                filename = info.filename;
            }
            if let Some(pw) = info.password {
                // Resolved password overrides the static option password.
                password = Some(pw);
            }
            known_size = info.size;
            // Persist resolved password / filename so the UI can show them right away.
            {
                let mut inner = lock(&self.inner);
                if let Some(t) = inner.tasks.iter_mut().find(|t| t.id == task.id) {
                    t.password = password.clone();
                    t.filename_hint = filename.clone();
                    t.updated_at_ms = now_ms();
                }
            }
            self.persist();
        }
        if !media_allow.allows_url(&url) {
            return Err(TaskFailure::fatal(
                "下载地址的主机不在插件的 media-hosts 白名单内，已拒绝下载",
            ));
        }
        // Determine the file name: explicit hint, else the last URL segment, else a fallback.
        let candidate = filename
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .or_else(|| {
                url::Url::parse(&url)
                    .ok()
                    .and_then(|u| {
                        u.path_segments()
                            .and_then(|mut s| s.next_back().map(|x| x.to_string()))
                    })
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or_else(|| "download".into());
        let candidate = sanitize_filename(&candidate, "download");
        let (stem, explicit_ext) = match candidate.rsplit_once('.') {
            Some((s, e)) if !s.is_empty() && !e.is_empty() && e.len() <= 8 => {
                (s.to_string(), Some(e.to_ascii_lowercase()))
            }
            _ => (candidate.clone(), None),
        };

        let dest_dir = self.post_dir(core, &meta.name, &task.base_title)?;
        let staging = dest_dir.join(format!(".dl-{}-{}", task.id, new_task_id()));
        let outcome = stream_item(
            core,
            &media_allow,
            &meta,
            &url,
            progress,
            0,
            0,
            None,
            &staging,
        )?;
        let content_type = crate::http_engine::header_value(&outcome.headers, "content-type");
        let ext = explicit_ext
            .filter(|e| e.chars().all(|c| c.is_ascii_alphanumeric()))
            .unwrap_or_else(|| media_extension(Some(&url), content_type));
        let final_name = format!("{}.{ext}", sanitize_filename(&stem, "download"));
        let final_path = unique_path(&dest_dir, &final_name);
        if let Err(e) = std::fs::rename(&staging, &final_path) {
            let _ = std::fs::remove_file(&staging);
            return Err(io_failure(&e, "保存文件失败"));
        }
        let _ = known_size;
        Ok(DoneFile {
            file_path: final_path,
            bytes: outcome.bytes,
        })
    }

    /// `<download dir>/<plugin name>/<post title>/`, created on demand.
    fn post_dir(
        &self,
        core: &HostCore,
        plugin_name: &str,
        base_title: &str,
    ) -> Result<PathBuf, TaskFailure> {
        let settings = core.settings();
        let dir = PathBuf::from(&settings.download_dir)
            .join(sanitize_filename(plugin_name, "plugin"))
            .join(sanitize_filename(base_title, "未命名"));
        std::fs::create_dir_all(&dir).map_err(|e| io_failure(&e, "创建下载目录失败"))?;
        Ok(dir)
    }
}

struct DoneFile {
    file_path: PathBuf,
    bytes: u64,
}

struct TaskFailure {
    message: String,
    cancelled: bool,
}

impl TaskFailure {
    fn fatal(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            cancelled: false,
        }
    }
    fn cancelled() -> Self {
        Self {
            message: "已取消".into(),
            cancelled: true,
        }
    }
}

fn io_failure(err: &std::io::Error, context: &str) -> TaskFailure {
    let fail = classify_io_error(err, context);
    TaskFailure::fatal(fail.message)
}

fn http_failure(fail: HttpFail) -> TaskFailure {
    if fail.code == "cancelled" {
        return TaskFailure::cancelled();
    }
    let prefix = match fail.code {
        "timeout" => "网络超时",
        "network" => "网络失败",
        "disk-full" => "磁盘空间不足",
        "permission-denied" => "没有写入权限",
        "too-large" => "文件过大",
        "unsupported" => "不支持的请求",
        "io" => "文件读写失败",
        _ => "下载失败",
    };
    if fail.message.starts_with(prefix) || fail.message.contains(prefix) {
        TaskFailure::fatal(fail.message)
    } else {
        TaskFailure::fatal(format!("{prefix}：{}", fail.message))
    }
}

/// Streams one URL to `staging` with media-host validation, media Referer and progress mapping.
/// `prefix_bytes` / `prefix_total` are bytes already finished in earlier album items.
#[allow(clippy::too_many_arguments)]
fn stream_item(
    core: &HostCore,
    media_allow: &Allowlist,
    meta: &crate::runtime::PluginMeta,
    url: &str,
    progress: &mut Progress,
    prefix_bytes: u64,
    prefix_total: u64,
    album: Option<(usize, usize)>,
    staging: &Path,
) -> Result<StreamOutcome, TaskFailure> {
    let proxy: ProxySettings = core.proxy_settings();
    let engine = core.http_engine();
    let mut headers: Vec<(String, String)> = Vec::new();
    if let Some(referer) = &meta.media_referer
        && !referer.is_empty()
    {
        headers.push(("Referer".into(), referer.clone()));
    }
    let allow = media_allow.clone();
    let validate_hop = move |hop_url: &str| -> Result<(), HttpFail> {
        crate::allowlist::validate_request_url(hop_url)
            .map_err(|e| HttpFail::new("unsupported", e))?;
        if !allow.allows_url(hop_url) {
            return Err(HttpFail::new(
                "forbidden",
                "重定向目标的主机不在插件的 media-hosts 白名单内，已拒绝下载",
            ));
        }
        Ok(())
    };
    // Album items: progress is measured in item fractions so each item weighs the same; the
    // real byte counters still accumulate for the "size / speed" display.
    let on_progress = |written: u64, total: Option<u64>| -> bool {
        if progress.cancelled() {
            return false;
        }
        match album {
            Some((idx, count)) if count > 0 => {
                let frac = match total {
                    Some(t) if t > 0 => (written as f64 / t as f64).min(1.0),
                    _ => 0.0,
                };
                let overall = ((idx as f64 + frac) / count as f64).clamp(0.0, 1.0);
                progress
                    .live
                    .fraction_bp
                    .store((overall * 10_000.0) as u64, Ordering::Relaxed);
                progress.report(
                    prefix_bytes + written,
                    Some(prefix_total + total.unwrap_or(0)),
                )
            }
            _ => progress.report(written, total),
        }
    };
    let outcome = engine
        .stream_to_file(
            &proxy,
            url,
            &headers,
            "default",
            Duration::from_secs(3600),
            4 * 1024 * 1024 * 1024,
            validate_hop,
            staging,
            on_progress,
        )
        .map_err(http_failure)?;
    if !(200..=299).contains(&outcome.status) {
        return Err(TaskFailure::fatal(format!(
            "服务器返回 HTTP {}，下载未完成",
            outcome.status
        )));
    }
    Ok(outcome)
}

fn plugin_identity(core: &HostCore, plugin_id: &str) -> Result<(String, Allowlist), String> {
    let Some(meta) = core.plugin_meta(plugin_id) else {
        return Err("插件未安装或已被卸载".into());
    };
    if !meta.enabled {
        return Err("插件已停用，无法发起下载".into());
    }
    let allow =
        Allowlist::parse(&meta.media_hosts).map_err(|e| format!("插件媒体白名单无效：{e}"))?;
    Ok((meta.name, allow))
}

fn new_task_id() -> String {
    use std::sync::atomic::AtomicU64;
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let raw = format!(
        "{}-{}-{}",
        now_ms(),
        COUNTER.fetch_add(1, Ordering::Relaxed),
        std::process::id()
    );
    sha256_hex(raw.as_bytes())[..16].to_string()
}

/// Opens the system file manager with `file` selected (Windows: `explorer /select,...`).
pub fn reveal_in_file_manager(file: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        let abs = std::fs::canonicalize(file).unwrap_or_else(|_| file.to_path_buf());
        let arg = format!("/select,\"{}\"", abs.to_string_lossy());
        std::process::Command::new("explorer")
            .arg(arg)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法打开资源管理器：{e}"))
    }
    #[cfg(not(windows))]
    {
        let parent = file.parent().unwrap_or(file);
        open_folder(parent)
    }
}

/// Opens a folder in the system file manager.
pub fn open_folder(dir: &Path) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = dir;
        Err("Android 上无法打开系统文件夹，请在设置页复制下载目录路径".to_string())
    }
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(dir)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法打开文件夹：{e}"))
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(dir)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法打开文件夹：{e}"))
    }
    #[cfg(all(unix, not(target_os = "macos"), not(target_os = "android")))]
    {
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法打开文件夹：{e}"))
    }
}

/// Human summary used in some error strings.
pub fn describe_size(bytes: u64) -> String {
    format_bytes(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interrupted_tasks_become_failed_on_restart() {
        let dir = tempfile::tempdir().unwrap();
        let tasks = vec![
            serde_json::json!({
                "id": "a", "pluginId": "p", "pluginName": "P", "postId": null, "title": "t",
                "kind": "single", "status": "running", "progress": 40.0, "bytesDone": 4,
                "bytesTotal": 10, "speedBps": 0, "filePath": null, "error": null, "password": null,
                "createdAtMs": 1, "updatedAtMs": 1, "baseTitle": "t",
                "items": [{"url": "http://127.0.0.1/a", "filename": "t_1"}],
                "externalKind": null, "needsResolve": false, "makeZip": false,
                "filenameHint": null, "attempts": 1
            }),
            serde_json::json!({
                "id": "b", "pluginId": "p", "pluginName": "P", "postId": null, "title": "t2",
                "kind": "single", "status": "done", "progress": 100.0, "bytesDone": 4,
                "bytesTotal": 4, "speedBps": 0, "filePath": "C:/x", "error": null, "password": null,
                "createdAtMs": 2, "updatedAtMs": 2, "baseTitle": "t2",
                "items": [{"url": "http://127.0.0.1/b", "filename": "t2_1"}],
                "externalKind": null, "needsResolve": false, "makeZip": false,
                "filenameHint": null, "attempts": 1
            }),
        ];
        std::fs::write(
            dir.path().join("downloads.json"),
            serde_json::to_vec(&tasks).unwrap(),
        )
        .unwrap();
        let dm = DownloadManager::new(dir.path());
        let list = dm.list();
        let a = list.iter().find(|t| t.id == "a").unwrap();
        assert_eq!(a.status, "failed");
        assert!(a.error.as_ref().unwrap().contains("重启"));
        let b = list.iter().find(|t| t.id == "b").unwrap();
        assert_eq!(b.status, "done");
    }

    #[test]
    fn queue_cancel_retry_lifecycle() {
        let dir = tempfile::tempdir().unwrap();
        let dm = DownloadManager::new(dir.path());
        let task = DownloadTask {
            id: "t1".into(),
            plugin_id: "p".into(),
            plugin_name: "P".into(),
            post_id: None,
            title: "t".into(),
            kind: "single".into(),
            status: "queued".into(),
            progress: 0.0,
            bytes_done: 0,
            bytes_total: None,
            speed_bps: 0,
            file_path: None,
            error: None,
            password: None,
            created_at_ms: 1,
            updated_at_ms: 1,
            base_title: "t".into(),
            items: vec![],
            external_kind: None,
            needs_resolve: false,
            make_zip: false,
            filename_hint: None,
            attempts: 0,
        };
        dm.push_task(task);
        dm.cancel("t1").unwrap();
        assert_eq!(dm.get("t1").unwrap().status, "cancelled");
        dm.retry("t1").unwrap();
        assert_eq!(dm.get("t1").unwrap().status, "queued");
        assert!(dm.cancel("missing").is_err());
        // Persisted across reopen.
        let dm2 = DownloadManager::new(dir.path());
        assert_eq!(dm2.get("t1").unwrap().status, "failed");
    }

    #[test]
    fn pause_remove_and_clear_finished_lifecycle() {
        let dir = tempfile::tempdir().unwrap();
        let dm = DownloadManager::new(dir.path());
        let make_task = |id: &str, status: &str, path: Option<String>| DownloadTask {
            id: id.into(),
            plugin_id: "p".into(),
            plugin_name: "P".into(),
            post_id: None,
            title: format!("{id}.zip"),
            kind: "single".into(),
            status: status.into(),
            progress: 0.0,
            bytes_done: 0,
            bytes_total: None,
            speed_bps: 0,
            file_path: path,
            error: None,
            password: None,
            created_at_ms: 1,
            updated_at_ms: 1,
            base_title: id.into(),
            items: vec![],
            external_kind: None,
            needs_resolve: false,
            make_zip: false,
            filename_hint: None,
            attempts: 0,
        };
        dm.push_task(make_task("q1", "queued", None));
        dm.pause("q1").unwrap();
        assert_eq!(dm.get("q1").unwrap().status, "paused");
        assert!(!dm.get("q1").unwrap().is_active());
        assert!(dm.remove("q1", false).unwrap().contains("record"));
        assert!(dm.get("q1").is_none());

        let file = dir.path().join("album.zip");
        std::fs::write(&file, b"zip").unwrap();
        dm.push_task(make_task(
            "d1",
            "done",
            Some(file.to_string_lossy().to_string()),
        ));
        dm.push_task(make_task("f1", "failed", None));
        dm.push_task(make_task("r1", "running", None));
        assert_eq!(
            dm.remove("r1", false).unwrap_err(),
            "任务正在进行，请先暂停或取消"
        );
        let outcome = dm.remove("d1", true).unwrap();
        assert_eq!(outcome, "file");
        assert!(!file.exists());
        assert!(dm.get("d1").is_none());

        assert_eq!(dm.clear_finished(), 1);
        assert!(dm.get("f1").is_none());
        assert!(dm.get("r1").is_some());
        // Active tasks are kept; failed/done records are removed and persisted.
        let reopened = DownloadManager::new(dir.path());
        assert!(reopened.get("f1").is_none());
    }
}
