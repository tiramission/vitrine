//! End-to-end acceptance tests for the Vitrine host core against the real fixture plugin
//! (`examples/dist/fixture.wasm`) and fixture site (`examples/fixture-site`).
//!
//! A tiny static HTTP server is started on `127.0.0.1:8123` inside the test so the whole
//! browse → unlock → cache → download flow runs without any external process.

use std::fs::File;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use vitrine_native::downloads::DownloadTask;
use vitrine_native::runtime::HostCore;
use vitrine_native::settings::Settings;

const BASE: &str = "http://127.0.0.1:8123";

fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .canonicalize()
        .expect("repo root")
}

fn dist_file(name: &str) -> String {
    repo_root()
        .join("examples")
        .join("dist")
        .join(name)
        .to_string_lossy()
        .to_string()
}

// --------------------------------------------------------------------------- static server

fn content_type(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "png" => "image/png",
        "mp4" => "video/mp4",
        "zip" => "application/zip",
        "json" => "application/json; charset=utf-8",
        "html" => "text/html; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn handle_conn(mut stream: TcpStream, root: &Path) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut buf = Vec::new();
    let mut chunk = [0u8; 2048];
    loop {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                buf.extend_from_slice(&chunk[..n]);
                if buf.windows(4).any(|w| w == b"\r\n\r\n") || buf.len() > 16 * 1024 {
                    break;
                }
            }
            Err(_) => return,
        }
    }
    let text = String::from_utf8_lossy(&buf);
    let first = text.lines().next().unwrap_or("");
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("/");
    if method != "GET" && method != "HEAD" {
        let _ = stream.write_all(
            b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        );
        return;
    }
    let path_only = target.split('?').next().unwrap_or("/");
    let rel = path_only.trim_start_matches('/');
    if rel.is_empty() || rel.contains("..") {
        let _ = stream
            .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return;
    }
    let file = root.join(rel);
    match std::fs::read(&file) {
        Ok(body) => {
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                content_type(&file),
                body.len()
            );
            let _ = stream.write_all(header.as_bytes());
            if method == "GET" {
                let _ = stream.write_all(&body);
            }
        }
        Err(_) => {
            let _ = stream.write_all(
                b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
        }
    }
    let _ = stream.flush();
}

/// Starts the fixture HTTP server once per test process (tests in one binary run in parallel).
fn ensure_fixture_server() {
    static STARTED: OnceLock<()> = OnceLock::new();
    STARTED.get_or_init(|| {
        let root = repo_root().join("examples").join("fixture-site");
        let listener =
            TcpListener::bind("127.0.0.1:8123").expect("fixture port 127.0.0.1:8123 must be free");
        thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                handle_conn(stream, &root);
            }
        });
    });
}

// --------------------------------------------------------------------------- helpers

fn wait_task(core: &Arc<HostCore>, id: &str, timeout: Duration) -> DownloadTask {
    let started = Instant::now();
    loop {
        let task = core.downloads.get(id).expect("task exists");
        if task.status != "queued" && task.status != "running" {
            return task;
        }
        assert!(
            started.elapsed() < timeout,
            "download {id} timed out: {:?}",
            task
        );
        thread::sleep(Duration::from_millis(40));
    }
}

fn fresh_host(root: &Path) -> Arc<HostCore> {
    let core = HostCore::new(root.to_path_buf());
    let settings = Settings {
        download_dir: root.join("Downloads").to_string_lossy().to_string(),
        download_concurrency: 2,
        ..Settings::default()
    };
    core.update_settings(settings).expect("settings saved");
    core
}

// --------------------------------------------------------------------------- tests

#[test]
fn full_acceptance_flow() {
    ensure_fixture_server();
    let tmp = tempfile::tempdir().unwrap();
    let core = fresh_host(tmp.path());
    let key = "127.0.0.1:8123";

    // ---- 1. bad plugins are rejected with readable messages -------------------------------
    let e = core
        .inspect_plugin(&dist_file("bad-not-wasm.wasm"))
        .unwrap_err();
    assert!(e.contains("不是有效的 WebAssembly 组件"), "unexpected: {e}");
    let e = core
        .inspect_plugin(&dist_file("bad-no-export.wasm"))
        .unwrap_err();
    assert!(e.contains("缺少必需导出"), "unexpected: {e}");
    let e = core
        .inspect_plugin(&dist_file("bad-import.wasm"))
        .unwrap_err();
    assert!(e.contains("不允许的接口"), "unexpected: {e}");
    let e = core.inspect_plugin(&dist_file("bad-api.wasm")).unwrap_err();
    assert!(
        e.contains("api-version") || e.contains("契约版本") || e.contains("API"),
        "unexpected: {e}"
    );
    let e = core.inspect_plugin(&dist_file("bad-id.wasm")).unwrap_err();
    assert!(e.contains("id") || e.contains("标识"), "unexpected: {e}");
    let e = core
        .inspect_plugin(&tmp.path().join("missing.wasm").to_string_lossy())
        .unwrap_err();
    assert!(e.contains("无法读取文件"), "unexpected: {e}");
    assert!(core.list_plugins().is_empty());

    // ---- 2. inspect + install the fixture plugin -----------------------------------------
    let preview = core
        .inspect_plugin(&dist_file("fixture.wasm"))
        .expect("inspect fixture");
    assert_eq!(preview.id, "fixture-site");
    assert_eq!(preview.version, "1.0.0");
    assert!(preview.features.search);
    assert_eq!(preview.fetch_hosts, vec![key.to_string()]);
    assert_eq!(preview.media_hosts, vec![key.to_string()]);
    assert!(preview.existing_version.is_none());
    assert_ne!(preview.size_bytes, 0);
    assert_eq!(preview.sha256.len(), 64);

    let meta = core
        .install_plugin(&dist_file("fixture.wasm"))
        .expect("install fixture");
    assert_eq!(meta.id, "fixture-site");
    assert!(meta.enabled);
    assert_eq!(core.list_plugins().len(), 1);
    // Same version cannot be installed twice.
    let e = core.install_plugin(&dist_file("fixture.wasm")).unwrap_err();
    assert!(e.contains("相同版本"), "unexpected: {e}");
    // on-enable ran: its log line is present.
    assert!(
        core.plugin_logs("fixture-site")
            .iter()
            .any(|l| l.message.contains("已启用"))
    );
    assert!(
        tmp.path()
            .join("plugins")
            .join("fixture-site")
            .join("plugin.wasm")
            .exists()
    );
    assert!(
        tmp.path()
            .join("plugins")
            .join("fixture-site")
            .join("meta.json")
            .exists()
    );

    // ---- 3. categories --------------------------------------------------------------------
    let cats = core.site_categories("fixture-site").expect("categories");
    assert_eq!(cats.len(), 9);
    let names: Vec<(&str, &str)> = cats
        .iter()
        .map(|c| (c.id.as_str(), c.kind.as_str()))
        .collect();
    assert_eq!(names[0], ("sec-collections", "section"));
    assert!(cats.iter().any(|c| c.id == "cat-city"
        && c.kind == "category"
        && c.parent.as_deref() == Some("sec-collections")
        && c.count == Some(6)));
    assert!(
        cats.iter()
            .any(|c| c.id == "tag-4k" && c.kind == "tag" && c.count == Some(3))
    );

    // ---- 4. pagination, search, category filter ------------------------------------------
    let mut all = Vec::new();
    let mut cursor: Option<String> = None;
    let mut seen = Vec::new();
    let mut pages = 0;
    loop {
        let page = core
            .site_list("fixture-site", cursor.clone(), 5, None, None, seen.clone())
            .expect("list page");
        pages += 1;
        assert_eq!(page.total, Some(14));
        all.extend(page.items.iter().map(|p| p.id.clone()));
        match page.next_cursor {
            Some(next) => {
                seen.push(next.clone());
                cursor = Some(next);
            }
            None => break,
        }
        assert!(pages < 10, "too many pages");
    }
    assert_eq!(pages, 3);
    assert_eq!(all.len(), 14);
    assert_eq!(all[0], "p-001");
    assert_eq!(all[1], "p-002");
    let mut unique = all.clone();
    unique.sort();
    unique.dedup();
    assert_eq!(unique.len(), 14);

    let page = core
        .site_list("fixture-site", None, 10, Some("海岸".into()), None, vec![])
        .expect("search");
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].id, "p-005");
    let page = core
        .site_list("fixture-site", None, 50, Some("教程".into()), None, vec![])
        .expect("search2");
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].id, "p-006");
    let page = core
        .site_list(
            "fixture-site",
            None,
            50,
            None,
            Some("cat-city".into()),
            vec![],
        )
        .expect("category");
    assert_eq!(page.items.len(), 6);
    assert_eq!(page.total, Some(6));
    let page = core
        .site_list(
            "fixture-site",
            None,
            50,
            None,
            Some("tag-featured".into()),
            vec![],
        )
        .expect("tag");
    assert_eq!(page.items.len(), 4);
    let page = core
        .site_list(
            "fixture-site",
            None,
            50,
            None,
            Some("cat-landscape".into()),
            vec![],
        )
        .expect("landscape");
    assert_eq!(page.items.len(), 4);
    let page = core
        .site_list("fixture-site", None, 50, None, Some("nope".into()), vec![])
        .expect("empty cat");
    assert_eq!(page.items.len(), 0);

    // ---- 5. detail: media + downloads with password metadata ------------------------------
    let detail = core
        .site_detail("fixture-site", "p-001")
        .expect("detail p-001");
    assert_eq!(detail.summary.id, "p-001");
    assert!(!detail.summary.locked);
    assert_eq!(detail.media.len(), 4);
    assert!(detail.media.iter().all(|m| m.url.starts_with(BASE)));
    assert_eq!(detail.media.iter().filter(|m| m.kind == "image").count(), 3);
    let video = detail
        .media
        .iter()
        .find(|m| m.kind == "video")
        .expect("video item");
    assert_eq!(video.duration_ms, Some(2000));
    assert!(video.thumb.as_deref().unwrap().ends_with("clip-thumb.png"));
    assert_eq!(detail.downloads.len(), 2);
    let direct = &detail.downloads[0];
    assert_eq!(direct.label, "下载完整图集 (ZIP)");
    assert_eq!(direct.url, format!("{BASE}/downloads/city-night.zip"));
    assert_eq!(direct.password.as_deref(), Some("vitrine"));
    assert_eq!(direct.filename.as_deref(), Some("城市夜景.zip"));
    assert!(direct.size.unwrap() > 1000);
    assert!(direct.password.as_deref().is_some());

    let detail = core
        .site_detail("fixture-site", "p-008")
        .expect("detail p-008");
    assert_eq!(detail.media.len(), 1);
    assert_eq!(detail.media[0].kind, "video");
    assert_eq!(detail.downloads.len(), 1);
    assert_eq!(detail.downloads[0].kind, "video");

    let detail = core
        .site_detail("fixture-site", "p-013")
        .expect("detail p-013");
    assert!(detail.media.is_empty());
    assert!(detail.downloads.is_empty());
    assert!(detail.links.is_empty());

    let e = core.site_detail("fixture-site", "p-404").unwrap_err();
    assert_eq!(e.code, "not-found");

    // ---- 6. locked post: password-required → wrong password → unlock ----------------------
    let e = core.site_detail("fixture-site", "p-003").unwrap_err();
    assert_eq!(e.code, "password-required");
    let e = core
        .site_unlock("fixture-site", "p-003", "wrong")
        .unwrap_err();
    assert_eq!(e.code, "forbidden");
    assert!(e.message.contains("密码不正确"));
    let unlocked = core
        .site_unlock("fixture-site", "p-003", "vitrine")
        .expect("unlock p-003");
    assert_eq!(unlocked.summary.id, "p-003");
    assert_eq!(unlocked.media.len(), 3);

    // ---- 7. resolve-download: non-direct link → direct URL + new password -----------------
    let info = core
        .resolve_download("fixture-site", "https://pan.fixture.test/s/city-night")
        .expect("resolve pan link");
    assert_eq!(info.url, format!("{BASE}/downloads/extra.zip"));
    assert_eq!(info.filename.as_deref(), Some("额外图集.zip"));
    assert_eq!(info.password.as_deref(), Some("vitrine"));
    assert!(info.size.unwrap() > 1000);
    let e = core
        .resolve_download("fixture-site", "https://pan.fixture.test/s/unknown")
        .unwrap_err();
    assert_eq!(e.code, "not-found");

    // ---- 8. media cache: allow-list + real bytes ------------------------------------------
    let thumb_url = detail_url(&core, "fixture-site", "p-001", 0);
    let cached = core
        .cache_media("fixture-site", &thumb_url)
        .expect("cache media");
    let cached_path = PathBuf::from(&cached);
    assert!(cached_path.exists());
    let expected = repo_root()
        .join("examples")
        .join("fixture-site")
        .join("media")
        .join("p-001-1.png");
    assert_eq!(
        std::fs::read(&cached_path).unwrap(),
        std::fs::read(&expected).unwrap()
    );
    assert!(cached_path.starts_with(tmp.path().join("cache")));
    // Second call is served from the cache (same path).
    assert_eq!(
        core.cache_media("fixture-site", &thumb_url).unwrap(),
        cached
    );
    let stats = core.cache_stats();
    assert_eq!(stats.file_count, 1);
    assert!(stats.total_bytes >= expected.metadata().unwrap().len());
    // URLs outside media-hosts are refused.
    let e = core
        .cache_media("fixture-site", "http://evil.example.com/x.png")
        .unwrap_err();
    assert_eq!(e.code, "forbidden");
    let e = core
        .cache_media("fixture-site", "https://pan.fixture.test/s/city-night")
        .unwrap_err();
    assert_eq!(e.code, "forbidden");

    // ---- 9. downloads: single / album(zip) / direct external / resolved external ----------
    let dl_dir = tmp.path().join("Downloads");
    let p1_urls: Vec<String> = core
        .site_detail("fixture-site", "p-001")
        .unwrap()
        .media
        .iter()
        .map(|m| m.url.clone())
        .collect();

    let t = core
        .downloads
        .enqueue_single(
            &core,
            "fixture-site",
            Some("p-001".into()),
            "城市夜景：霓虹与雨后的街道",
            1,
            &p1_urls[0],
        )
        .expect("enqueue single");
    let t = wait_task(&core, &t.id, Duration::from_secs(15));
    assert_eq!(t.status, "done", "single failed: {:?}", t.error);
    let single_path = PathBuf::from(t.file_path.clone().expect("single file path"));
    assert!(single_path.starts_with(&dl_dir));
    assert!(
        single_path
            .file_name()
            .unwrap()
            .to_string_lossy()
            .ends_with(".png")
    );
    assert_eq!(
        std::fs::read(&single_path).unwrap(),
        std::fs::read(&expected).unwrap()
    );
    assert_eq!(t.bytes_done, t.bytes_total.unwrap_or(t.bytes_done));

    let t = core
        .downloads
        .enqueue_album(
            &core,
            "fixture-site",
            Some("p-001".into()),
            "城市夜景：霓虹与雨后的街道",
            &p1_urls,
        )
        .expect("enqueue album");
    let t = wait_task(&core, &t.id, Duration::from_secs(30));
    assert_eq!(t.status, "done", "album failed: {:?}", t.error);
    let album_path = PathBuf::from(t.file_path.clone().expect("album zip path"));
    assert!(album_path.exists());
    assert_eq!(album_path.extension().and_then(|e| e.to_str()), Some("zip"));
    let mut zip = zip::ZipArchive::new(File::open(&album_path).unwrap()).expect("valid zip");
    assert_eq!(zip.len(), 4);
    let mut names = Vec::new();
    for i in 0..zip.len() {
        let f = zip.by_index(i).unwrap();
        names.push(f.name().unwrap().to_string());
    }
    assert!(names.iter().any(|n| n.ends_with(".png")));
    assert_eq!(names.len(), 4);
    let mut names_sorted = names.clone();
    names_sorted.sort();
    names_sorted.dedup();
    assert_eq!(names_sorted.len(), 4, "zip names must be unique: {names:?}");

    // Direct external download (URL is inside media-hosts): carries static password.
    let t = core
        .downloads
        .enqueue_external(
            &core,
            "fixture-site",
            Some("p-001".into()),
            "城市夜景",
            direct,
        )
        .expect("enqueue direct");
    let t = wait_task(&core, &t.id, Duration::from_secs(15));
    assert_eq!(t.status, "done", "direct failed: {:?}", t.error);
    assert_eq!(t.password.as_deref(), Some("vitrine"));
    let direct_path = PathBuf::from(t.file_path.clone().unwrap());
    assert_eq!(
        direct_path.file_name().unwrap().to_string_lossy(),
        "城市夜景.zip"
    );
    assert!(direct_path.starts_with(dl_dir.join("示例画廊（Fixture）")));
    assert_eq!(
        direct_path
            .parent()
            .unwrap()
            .file_name()
            .unwrap()
            .to_string_lossy(),
        "城市夜景"
    );
    let zip =
        zip::ZipArchive::new(File::open(&direct_path).unwrap()).expect("valid downloaded zip");
    assert_eq!(zip.len(), 4);

    // Non-direct external link: resolved through the plugin, password comes from DownloadInfo.
    let unlocked_14 = core
        .site_unlock("fixture-site", "p-014", "winter-pass")
        .expect("unlock p-014");
    let pan = &unlocked_14.downloads[0];
    assert_eq!(pan.url, "https://pan.fixture.test/s/winter-window");
    assert_eq!(pan.password, None);
    let t = core
        .downloads
        .enqueue_external(&core, "fixture-site", Some("p-014".into()), "冬日窗景", pan)
        .expect("enqueue pan");
    let t = wait_task(&core, &t.id, Duration::from_secs(20));
    assert_eq!(t.status, "done", "resolved external failed: {:?}", t.error);
    assert_eq!(t.password.as_deref(), Some("winter-pass"));
    let pan_path = PathBuf::from(t.file_path.clone().unwrap());
    assert_eq!(
        pan_path.file_name().unwrap().to_string_lossy(),
        "冬日窗景.zip"
    );
    let zip = zip::ZipArchive::new(File::open(&pan_path).unwrap()).expect("valid resolved zip");
    assert_eq!(zip.len(), 2);

    // Second download of the same name never overwrites the first file.
    let t = core
        .downloads
        .enqueue_external(
            &core,
            "fixture-site",
            Some("p-001".into()),
            "城市夜景",
            direct,
        )
        .expect("enqueue direct 2");
    let t = wait_task(&core, &t.id, Duration::from_secs(15));
    assert_eq!(t.status, "done");
    let direct_path2 = PathBuf::from(t.file_path.clone().unwrap());
    assert_ne!(direct_path, direct_path2);
    assert!(direct_path.exists() && direct_path2.exists());

    // A download URL rejected by the allow-list never enters the queue.
    let e = core
        .downloads
        .enqueue_single(
            &core,
            "fixture-site",
            None,
            "x",
            1,
            "https://pan.fixture.test/s/city-night",
        )
        .unwrap_err();
    assert!(e.contains("media-hosts"), "{e}");
    let bad = vitrine_native::model::DownloadOptionJson {
        label: "evil".into(),
        url: "https://pan.fixture.test/s/not-configured".into(),
        kind: "archive".into(),
        filename: None,
        size: None,
        password: None,
    };
    let t = core
        .downloads
        .enqueue_external(&core, "fixture-site", None, "evil", &bad)
        .expect("enqueue evil");
    let t = wait_task(&core, &t.id, Duration::from_secs(15));
    assert_eq!(t.status, "failed");
    assert!(
        t.error.as_deref().unwrap_or("").contains("无法解析")
            || t.error.as_deref().unwrap_or("").contains("不存在"),
        "{:?}",
        t.error
    );

    // ---- 10. list reflects tasks, history persists ----------------------------------------
    let list = core.downloads.list();
    assert!(list.len() >= 6);
    assert!(list.iter().any(|t| t.kind == "album" && t.status == "done"));
    assert!(
        list.iter()
            .any(|t| t.kind == "external" && t.password.as_deref() == Some("winter-pass"))
    );
    assert!(tmp.path().join("downloads.json").exists());

    // ---- 11. background tick runs and logs -------------------------------------------------
    let started = Instant::now();
    loop {
        assert!(
            started.elapsed() < Duration::from_secs(8),
            "tick did not run"
        );
        if core
            .plugin_logs("fixture-site")
            .iter()
            .any(|l| l.message.contains("fixture tick #1"))
        {
            break;
        }
        thread::sleep(Duration::from_millis(100));
    }

    // ---- 12. settings persist and apply ---------------------------------------------------
    let s = core.settings();
    assert_eq!(s.download_dir, dl_dir.to_string_lossy());
    assert_eq!(s.download_concurrency, 2);
    let raw: Settings =
        serde_json::from_slice(&std::fs::read(tmp.path().join("settings.json")).unwrap()).unwrap();
    assert_eq!(raw.download_dir, dl_dir.to_string_lossy());

    // ---- 13. disable → calls refused; re-enable → works -----------------------------------
    let meta = core.set_enabled("fixture-site", false).expect("disable");
    assert!(!meta.enabled);
    let e = core.site_categories("fixture-site").unwrap_err();
    assert_eq!(e.code, "forbidden");
    assert!(
        core.plugin_logs("fixture-site")
            .iter()
            .any(|l| l.message.contains("已停用"))
    );
    core.set_enabled("fixture-site", true).expect("re-enable");
    assert_eq!(core.site_categories("fixture-site").unwrap().len(), 9);

    // ---- 14. uninstall cleans everything ---------------------------------------------------
    core.uninstall_plugin("fixture-site").expect("uninstall");
    assert!(core.list_plugins().is_empty());
    assert!(!tmp.path().join("plugins").join("fixture-site").exists());
    assert_eq!(core.cache_stats().file_count, 0);

    drop(core);
}

fn detail_url(core: &Arc<HostCore>, plugin: &str, post: &str, index: usize) -> String {
    core.site_detail(plugin, post).unwrap().media[index]
        .url
        .clone()
}

#[test]
fn trapped_plugin_recovers_and_spinning_plugin_times_out() {
    ensure_fixture_server();
    let tmp_a = tempfile::tempdir().unwrap();
    let core_a = fresh_host(tmp_a.path());
    core_a
        .install_plugin(&dist_file("trap.wasm"))
        .expect("install trap");
    let e = core_a
        .site_list("fixture-site", None, 10, None, None, vec![])
        .unwrap_err();
    assert_eq!(e.code, "internal", "{e:?}");
    // The host re-instantiates after a trap, so manifest-level calls still work.
    assert_eq!(
        core_a
            .site_categories("fixture-site")
            .expect("categories after trap")
            .len(),
        9
    );
    // And a second list fault is reported the same way.
    let e = core_a
        .site_list("fixture-site", None, 10, None, None, vec![])
        .unwrap_err();
    assert_eq!(e.code, "internal", "{e:?}");

    let tmp_b = tempfile::tempdir().unwrap();
    let core_b = fresh_host(tmp_b.path());
    core_b.set_call_timeout_ms(800);
    core_b
        .install_plugin(&dist_file("spin.wasm"))
        .expect("install spin");
    let started = Instant::now();
    let e = core_b
        .site_list("fixture-site", None, 10, None, None, vec![])
        .unwrap_err();
    assert_eq!(e.code, "timeout", "{e:?}");
    let elapsed = started.elapsed();
    assert!(
        elapsed >= Duration::from_millis(600) && elapsed < Duration::from_secs(10),
        "elapsed {elapsed:?}"
    );
}

#[test]
fn pending_install_uses_cached_bytes_once_and_supports_retry_or_discard() {
    // 1) 检查后原文件被移除，仍可用缓存字节安装；token 只能消费一次。
    let tmp = tempfile::tempdir().unwrap();
    let core = fresh_host(tmp.path());
    let copied = tmp.path().join("fixture-copy.wasm");
    std::fs::copy(dist_file("fixture.wasm"), &copied).unwrap();
    let preview = core
        .inspect_plugin(&copied.to_string_lossy())
        .expect("inspect copied fixture");
    assert!(!preview.token.is_empty());
    std::fs::remove_file(&copied).unwrap();
    let meta = core
        .install_pending(&preview.token)
        .expect("install from cached bytes");
    assert_eq!(meta.id, "fixture-site");
    assert!(meta.enabled);
    let e = core.install_pending(&preview.token).unwrap_err();
    assert!(e.contains("失效"), "unexpected: {e}");

    // 2) 写入失败后恢复待安装项，排除故障后可直接用同一 token 重试。
    let tmp_retry = tempfile::tempdir().unwrap();
    let core_retry = fresh_host(tmp_retry.path());
    let preview_retry = core_retry
        .inspect_plugin(&dist_file("fixture.wasm"))
        .expect("inspect fixture for retry");
    let blocked = tmp_retry
        .path()
        .join("plugins")
        .join("fixture-site")
        .join("plugin.wasm");
    std::fs::create_dir_all(&blocked).unwrap();
    let e = core_retry
        .install_pending(&preview_retry.token)
        .unwrap_err();
    assert!(!e.is_empty());
    std::fs::remove_dir_all(&blocked).unwrap();
    let meta = core_retry
        .install_pending(&preview_retry.token)
        .expect("retry after fixing target");
    assert_eq!(meta.id, "fixture-site");

    // 3) 丢弃后 token 立即失效，且不会再保留插件字节。
    let tmp_discard = tempfile::tempdir().unwrap();
    let core_discard = fresh_host(tmp_discard.path());
    let preview_discard = core_discard
        .inspect_plugin(&dist_file("fixture.wasm"))
        .expect("inspect fixture for discard");
    core_discard.discard_pending(&preview_discard.token);
    let e = core_discard
        .install_pending(&preview_discard.token)
        .unwrap_err();
    assert!(e.contains("失效"), "unexpected: {e}");
}
