//! Fixture site plugin for Vitrine.
//!
//! Talks to the local fixture site (`examples/fixture-site`, served at
//! `http://127.0.0.1:8123`) through the host `fetch` capability and exports the
//! `vitrine:site/site-api@1.0.0` interface. Feature flags build the "bad plugin" samples used
//! by acceptance tests: `bad-api`, `bad-id`, `trap`, `spin`.

wit_bindgen::generate!({
    path: "../../wit",
    world: "site-plugin",
});

use serde::Deserialize;
use std::collections::HashMap;
use vitrine::site::host;
use vitrine::site::types::{
    Category, CategoryKind, DownloadInfo, DownloadKind, DownloadOption, ErrorCode, Features,
    HttpRequest, LogLevel, MediaItem, MediaKind, Page, PageRequest, PostDetail, PostLink,
    PostSummary, SiteError, SiteManifest, TlsProfile,
};

const BASE: &str = "http://127.0.0.1:8123";
const CACHE_KEY: &str = "posts_cache";

// ---------------------------------------------------------------- fixture JSON shapes

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cat {
    id: String,
    name: String,
    kind: String,
    parent: Option<String>,
    count: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Media {
    kind: String,
    url: String,
    thumb: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    duration_ms: Option<u64>,
    size: Option<u64>,
    caption: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Dl {
    label: String,
    url: String,
    kind: String,
    filename: Option<String>,
    size: Option<u64>,
    password: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Link {
    label: String,
    url: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Post {
    id: String,
    title: String,
    date: String,
    excerpt: String,
    category_ids: Vec<String>,
    #[serde(default)]
    locked: bool,
    password: Option<String>,
    content: String,
    media: Vec<Media>,
    downloads: Vec<Dl>,
    links: Vec<Link>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResolveEntry {
    url: String,
    filename: Option<String>,
    size: Option<u64>,
    password: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct SiteData {
    categories: Vec<Cat>,
    posts: Vec<Post>,
    #[serde(default)]
    resolves: HashMap<String, ResolveEntry>,
}

// ---------------------------------------------------------------- helpers

fn err(code: ErrorCode, message: impl Into<String>) -> SiteError {
    SiteError {
        code,
        message: message.into(),
        retry_after_ms: None,
    }
}

fn parse_data(text: &str) -> Result<SiteData, SiteError> {
    serde_json::from_str(text).map_err(|e| err(ErrorCode::Parse, format!("示例站点数据解析失败：{e}")))
}

fn load_site() -> Result<SiteData, SiteError> {
    let req = HttpRequest {
        url: format!("{BASE}/posts.json"),
        method: "GET".to_string(),
        headers: vec![],
        body: None,
        profile: TlsProfile::Browser,
        timeout_ms: 10_000,
    };
    let cached = || -> Option<SiteData> {
        host::kv_get(CACHE_KEY)
            .and_then(|bytes| String::from_utf8(bytes).ok())
            .and_then(|text| parse_data(&text).ok())
    };
    match host::fetch(&req) {
        Ok(resp) if resp.status == 200 => {
            let text = String::from_utf8(resp.body)
                .map_err(|_| err(ErrorCode::Parse, "示例站点返回了非 UTF-8 内容"))?;
            let data = parse_data(&text)?;
            let _ = host::kv_set(CACHE_KEY, text.as_bytes());
            Ok(data)
        }
        Ok(resp) => {
            let code = match resp.status {
                401 => ErrorCode::AuthRequired,
                403 => ErrorCode::Forbidden,
                404 => ErrorCode::NotFound,
                429 => ErrorCode::RateLimited,
                _ => ErrorCode::Network,
            };
            Err(err(
                code,
                format!("示例站点返回 HTTP {}（请确认 fixture-site 正在 127.0.0.1:8123 运行）", resp.status),
            ))
        }
        Err(e) => match cached() {
            Some(data) => {
                host::log(LogLevel::Warn, "拉取 posts.json 失败，使用 KV 缓存");
                Ok(data)
            }
            None => Err(SiteError {
                code: e.code,
                message: format!("{}（请确认 fixture-site 正在 127.0.0.1:8123 运行）", e.message),
                retry_after_ms: e.retry_after_ms,
            }),
        },
    }
}

/// The host only accepts absolute URLs; posts.json uses site-relative paths for media/downloads.
fn absolute(url: &str) -> String {
    if url.starts_with("http://") || url.starts_with("https://") {
        url.to_string()
    } else if let Some(rest) = url.strip_prefix('/') {
        format!("{BASE}/{rest}")
    } else {
        format!("{BASE}/{url}")
    }
}

fn media_kind_of(s: &str) -> MediaKind {
    if s == "video" {
        MediaKind::Video
    } else {
        MediaKind::Image
    }
}

fn download_kind_of(s: &str) -> DownloadKind {
    match s {
        "image" => DownloadKind::Image,
        "video" => DownloadKind::Video,
        "archive" => DownloadKind::Archive,
        _ => DownloadKind::Other,
    }
}

fn category_kind_of(s: &str) -> CategoryKind {
    match s {
        "section" => CategoryKind::Section,
        "tag" => CategoryKind::Tag,
        _ => CategoryKind::Category,
    }
}

fn to_media(m: &Media) -> MediaItem {
    MediaItem {
        kind: media_kind_of(&m.kind),
        url: absolute(&m.url),
        thumb: m.thumb.as_deref().map(absolute),
        width: m.width,
        height: m.height,
        duration_ms: m.duration_ms,
        size: m.size,
        caption: m.caption.clone(),
    }
}

fn to_download(d: &Dl) -> DownloadOption {
    DownloadOption {
        label: d.label.clone(),
        url: absolute(&d.url),
        kind: download_kind_of(&d.kind),
        filename: d.filename.clone(),
        size: d.size,
        password: d.password.clone(),
    }
}

fn to_summary(p: &Post) -> PostSummary {
    let has_video = p.media.iter().any(|m| m.kind == "video");
    let media_kind = if has_video {
        Some(MediaKind::Video)
    } else if !p.media.is_empty() {
        Some(MediaKind::Image)
    } else {
        None
    };
    let duration_ms = if p.media.len() == 1 && p.media[0].kind == "video" {
        p.media[0].duration_ms
    } else {
        None
    };
    let thumb = p
        .media
        .first()
        .map(|m| absolute(m.thumb.as_deref().unwrap_or(&m.url)));
    PostSummary {
        id: p.id.clone(),
        title: p.title.clone(),
        source_url: format!("{BASE}/p/{}.html", p.id),
        date: Some(p.date.clone()),
        thumb,
        excerpt: Some(p.excerpt.clone()),
        category_ids: p.category_ids.clone(),
        media_kind,
        media_count: if p.media.is_empty() {
            None
        } else {
            Some(p.media.len() as u32)
        },
        duration_ms,
        locked: p.locked,
    }
}

fn to_detail(p: &Post) -> PostDetail {
    PostDetail {
        summary: to_summary(p),
        content: p.content.clone(),
        media: p.media.iter().map(to_media).collect(),
        downloads: p.downloads.iter().map(to_download).collect(),
        links: p
            .links
            .iter()
            .map(|l| PostLink {
                label: l.label.clone(),
                url: l.url.clone(),
            })
            .collect(),
    }
}

#[cfg(feature = "trap")]
fn boom() -> ! {
    #[cfg(target_arch = "wasm32")]
    {
        core::arch::wasm32::unreachable()
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        panic!("fixture trap variant")
    }
}

#[cfg(feature = "spin")]
fn spin_forever() -> ! {
    loop {
        core::hint::spin_loop();
    }
}

// ---------------------------------------------------------------- exported site-api

struct Component;

impl exports::vitrine::site::site_api::Guest for Component {
    fn manifest() -> SiteManifest {
        let id = if cfg!(feature = "bad-id") {
            "Bad_ID"
        } else {
            "fixture-site"
        };
        SiteManifest {
            id: id.to_string(),
            name: "示例画廊（Fixture）".to_string(),
            version: "1.0.0".to_string(),
            api_version: if cfg!(feature = "bad-api") { 2 } else { 1 },
            description: "Vitrine 官方示例插件：内置一个本地示例站点，覆盖分类、搜索、密码帖、视频、直链/非直链下载与解压密码。".to_string(),
            author: Some("Vitrine".to_string()),
            homepage: Some("https://github.com/tiramission/vitrine".to_string()),
            features: Features {
                search: true,
                categories: true,
                password: true,
                downloads: true,
            },
            fetch_hosts: vec!["127.0.0.1:8123".to_string()],
            media_hosts: vec!["127.0.0.1:8123".to_string()],
            media_referer: Some(format!("{BASE}/")),
            tick_interval_ms: Some(1000),
        }
    }

    fn list_posts(req: PageRequest) -> Result<Page, SiteError> {
        #[cfg(feature = "trap")]
        {
            boom();
        }
        #[cfg(feature = "spin")]
        {
            spin_forever();
        }
        let data = load_site()?;
        let query = req
            .query
            .as_deref()
            .map(|q| q.trim().to_lowercase())
            .filter(|q| !q.is_empty());
        let category = req.category.as_deref().filter(|c| !c.is_empty());

        let mut filtered: Vec<&Post> = data
            .posts
            .iter()
            .filter(|p| match category {
                Some(cat) => p.category_ids.iter().any(|c| c == cat),
                None => true,
            })
            .filter(|p| match &query {
                Some(q) => {
                    p.title.to_lowercase().contains(q)
                        || p.excerpt.to_lowercase().contains(q)
                        || p.content.to_lowercase().contains(q)
                }
                None => true,
            })
            .collect();
        if query.is_none() && category.is_none() {
            // Default order: newest first by date, then id.
            filtered.sort_by(|a, b| b.date.cmp(&a.date).then(a.id.cmp(&b.id)));
        }
        let total = filtered.len() as u32;
        let offset = match req.cursor.as_deref() {
            Some(c) => c
                .parse::<usize>()
                .map_err(|_| err(ErrorCode::Parse, "无效的翻页游标"))?,
            None => 0,
        };
        let limit = req.limit.clamp(1, 100) as usize;
        let offset = offset.min(filtered.len());
        let end = (offset + limit).min(filtered.len());
        let items: Vec<PostSummary> = filtered[offset..end].iter().map(|p| to_summary(p)).collect();
        let next_cursor = if end < filtered.len() {
            Some(end.to_string())
        } else {
            None
        };
        Ok(Page {
            items,
            next_cursor,
            total: Some(total),
        })
    }

    fn categories() -> Result<Vec<Category>, SiteError> {
        let data = load_site()?;
        Ok(data
            .categories
            .iter()
            .map(|c| Category {
                id: c.id.clone(),
                name: c.name.clone(),
                kind: category_kind_of(&c.kind),
                parent: c.parent.clone(),
                count: c.count,
            })
            .collect())
    }

    fn detail(id: String) -> Result<PostDetail, SiteError> {
        let data = load_site()?;
        let post = data
            .posts
            .iter()
            .find(|p| p.id == id)
            .ok_or_else(|| err(ErrorCode::NotFound, "帖子不存在或已被删除"))?;
        if post.locked {
            return Err(err(ErrorCode::PasswordRequired, "该帖子受密码保护，请输入密码解锁"));
        }
        Ok(to_detail(post))
    }

    fn unlock(id: String, password: String) -> Result<PostDetail, SiteError> {
        let data = load_site()?;
        let post = data
            .posts
            .iter()
            .find(|p| p.id == id)
            .ok_or_else(|| err(ErrorCode::NotFound, "帖子不存在或已被删除"))?;
        if !post.locked {
            return Ok(to_detail(post));
        }
        match post.password.as_deref() {
            Some(pw) if pw == password => {
                host::log(LogLevel::Info, &format!("帖子 {id} 已解锁"));
                Ok(to_detail(post))
            }
            _ => Err(err(ErrorCode::Forbidden, "密码不正确，请重新输入")),
        }
    }

    fn resolve_download(url: String) -> Result<DownloadInfo, SiteError> {
        let data = load_site()?;
        let entry = data
            .resolves
            .get(&url)
            .ok_or_else(|| err(ErrorCode::NotFound, "无法解析该下载链接（示例站点未配置该解析项）"))?;
        let resolved = if entry.url.starts_with("http://") || entry.url.starts_with("https://") {
            entry.url.clone()
        } else {
            format!("{BASE}{}", entry.url)
        };
        host::log(LogLevel::Info, &format!("resolve-download: {url} -> {resolved}"));
        Ok(DownloadInfo {
            url: resolved,
            filename: entry.filename.clone(),
            size: entry.size,
            password: entry.password.clone(),
        })
    }

    fn tick(now_ms: u64) -> Result<Option<u32>, SiteError> {
        let count = host::kv_get("tick_count")
            .and_then(|b| String::from_utf8(b).ok())
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0)
            + 1;
        host::kv_set("tick_count", count.to_string().as_bytes())?;
        host::log(
            LogLevel::Info,
            &format!("fixture tick #{count} @ {now_ms}"),
        );
        Ok(Some(1000))
    }

    fn on_enable() -> Result<(), SiteError> {
        host::kv_set("enabled_at_ms", host::now_ms().to_string().as_bytes())?;
        host::log(LogLevel::Info, "fixture-site 已启用");
        Ok(())
    }

    fn on_disable() -> Result<(), SiteError> {
        host::log(LogLevel::Info, "fixture-site 已停用");
        Ok(())
    }
}

export!(Component);
