//! JSON-serializable view models shared with the TSX frontend (camelCase).
//!
//! The WIT-generated types from `wasm_host::wit` are converted into these plain structs so the
//! UI JSON contract stays stable and independent of wasmtime codegen details.

use serde::{Deserialize, Serialize};

use crate::wasm_host::wit;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SiteErrorJson {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_after_ms: Option<u64>,
}

impl SiteErrorJson {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
            retry_after_ms: None,
        }
    }
}

pub fn error_code_str(code: wit::ErrorCode) -> &'static str {
    match code {
        wit::ErrorCode::Network => "network",
        wit::ErrorCode::Timeout => "timeout",
        wit::ErrorCode::Forbidden => "forbidden",
        wit::ErrorCode::NotFound => "not-found",
        wit::ErrorCode::PasswordRequired => "password-required",
        wit::ErrorCode::AuthRequired => "auth-required",
        wit::ErrorCode::RateLimited => "rate-limited",
        wit::ErrorCode::Unsupported => "unsupported",
        wit::ErrorCode::TooLarge => "too-large",
        wit::ErrorCode::StorageFull => "storage-full",
        wit::ErrorCode::Parse => "parse",
        wit::ErrorCode::Cancelled => "cancelled",
        wit::ErrorCode::Internal => "internal",
    }
}

impl From<&wit::SiteError> for SiteErrorJson {
    fn from(e: &wit::SiteError) -> Self {
        Self {
            code: error_code_str(e.code).to_string(),
            message: e.message.clone(),
            retry_after_ms: e.retry_after_ms,
        }
    }
}

impl From<wit::SiteError> for SiteErrorJson {
    fn from(e: wit::SiteError) -> Self {
        Self::from(&e)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct FeaturesJson {
    pub search: bool,
    pub categories: bool,
    pub password: bool,
    pub downloads: bool,
}

impl From<&wit::Features> for FeaturesJson {
    fn from(f: &wit::Features) -> Self {
        Self {
            search: f.search,
            categories: f.categories,
            password: f.password,
            downloads: f.downloads,
        }
    }
}

fn media_kind_str(k: wit::MediaKind) -> &'static str {
    match k {
        wit::MediaKind::Image => "image",
        wit::MediaKind::Video => "video",
    }
}

fn download_kind_str(k: wit::DownloadKind) -> &'static str {
    match k {
        wit::DownloadKind::Image => "image",
        wit::DownloadKind::Video => "video",
        wit::DownloadKind::Archive => "archive",
        wit::DownloadKind::Other => "other",
    }
}

fn category_kind_str(k: wit::CategoryKind) -> &'static str {
    match k {
        wit::CategoryKind::Section => "section",
        wit::CategoryKind::Category => "category",
        wit::CategoryKind::Tag => "tag",
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryJson {
    pub id: String,
    pub name: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub count: Option<u32>,
}

impl From<&wit::Category> for CategoryJson {
    fn from(c: &wit::Category) -> Self {
        Self {
            id: c.id.clone(),
            name: c.name.clone(),
            kind: category_kind_str(c.kind).to_string(),
            parent: c.parent.clone(),
            count: c.count,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MediaItemJson {
    pub kind: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumb: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
}

impl From<&wit::MediaItem> for MediaItemJson {
    fn from(m: &wit::MediaItem) -> Self {
        Self {
            kind: media_kind_str(m.kind).to_string(),
            url: m.url.clone(),
            thumb: m.thumb.clone(),
            width: m.width,
            height: m.height,
            duration_ms: m.duration_ms,
            size: m.size,
            caption: m.caption.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOptionJson {
    pub label: String,
    pub url: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub filename: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub password: Option<String>,
}

impl From<&wit::DownloadOption> for DownloadOptionJson {
    fn from(d: &wit::DownloadOption) -> Self {
        Self {
            label: d.label.clone(),
            url: d.url.clone(),
            kind: download_kind_str(d.kind).to_string(),
            filename: d.filename.clone(),
            size: d.size,
            password: d.password.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadInfoJson {
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub filename: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub password: Option<String>,
}

impl From<&wit::DownloadInfo> for DownloadInfoJson {
    fn from(i: &wit::DownloadInfo) -> Self {
        Self {
            url: i.url.clone(),
            filename: i.filename.clone(),
            size: i.size,
            password: i.password.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PostSummaryJson {
    pub id: String,
    pub title: String,
    pub source_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumb: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub excerpt: Option<String>,
    pub category_ids: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub media_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub media_count: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<u64>,
    pub locked: bool,
}

impl From<&wit::PostSummary> for PostSummaryJson {
    fn from(s: &wit::PostSummary) -> Self {
        Self {
            id: s.id.clone(),
            title: s.title.clone(),
            source_url: s.source_url.clone(),
            date: s.date.clone(),
            thumb: s.thumb.clone(),
            excerpt: s.excerpt.clone(),
            category_ids: s.category_ids.clone(),
            media_kind: s.media_kind.map(|k| media_kind_str(k).to_string()),
            media_count: s.media_count,
            duration_ms: s.duration_ms,
            locked: s.locked,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PostLinkJson {
    pub label: String,
    pub url: String,
}

impl From<&wit::PostLink> for PostLinkJson {
    fn from(l: &wit::PostLink) -> Self {
        Self {
            label: l.label.clone(),
            url: l.url.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PostDetailJson {
    pub summary: PostSummaryJson,
    pub content: String,
    pub media: Vec<MediaItemJson>,
    pub downloads: Vec<DownloadOptionJson>,
    pub links: Vec<PostLinkJson>,
}

impl From<&wit::PostDetail> for PostDetailJson {
    fn from(d: &wit::PostDetail) -> Self {
        Self {
            summary: PostSummaryJson::from(&d.summary),
            content: d.content.clone(),
            media: d.media.iter().map(MediaItemJson::from).collect(),
            downloads: d.downloads.iter().map(DownloadOptionJson::from).collect(),
            links: d.links.iter().map(PostLinkJson::from).collect(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PageJson {
    pub items: Vec<PostSummaryJson>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_cursor: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total: Option<u32>,
}

impl From<&wit::Page> for PageJson {
    fn from(p: &wit::Page) -> Self {
        Self {
            items: p.items.iter().map(PostSummaryJson::from).collect(),
            next_cursor: p.next_cursor.clone(),
            total: p.total,
        }
    }
}
