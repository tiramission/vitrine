//! Small shared helpers: time, hashing, Windows-safe file names and atomic writes.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Current Unix time in milliseconds (UTC).
pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Lowercase hex SHA-256 of `input`.
pub fn sha256_hex(input: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(input);
    let mut out = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

/// Characters Windows forbids in a file name component.
const FORBIDDEN: &[char] = &['<', '>', ':', '"', '/', '\\', '|', '?', '*'];

/// Windows device names that cannot be used as a file name (with or without an extension).
const RESERVED: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Cleans a proposed file name so it is safe on Windows (and everywhere else):
/// strips path separators and control characters, Windows reserved names, trailing dots and
/// spaces, and caps the length. Returns `fallback` when nothing usable is left.
pub fn sanitize_filename(name: &str, fallback: &str) -> String {
    let mut cleaned: String = name
        .chars()
        .filter(|c| !c.is_control() && !FORBIDDEN.contains(c))
        .collect();
    // Collapse runs of whitespace into single spaces; trim leading/trailing spaces and dots.
    cleaned = cleaned
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim_matches(|c: char| c == '.' || c == ' ')
        .to_string();
    // A name made only of dots is not a usable name.
    if cleaned.chars().all(|c| c == '.') {
        cleaned.clear();
    }
    if cleaned.is_empty() {
        return fallback.to_string();
    }
    let stem = cleaned
        .split('.')
        .next()
        .unwrap_or("")
        .trim()
        .to_uppercase();
    if RESERVED.contains(&stem.as_str()) {
        cleaned = format!("_{cleaned}");
    }
    truncate_chars(&cleaned, 120)
}

/// Truncates `s` to at most `max` characters (not bytes), appending nothing.
pub fn truncate_chars(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        s.to_string()
    } else {
        s.chars().take(max).collect()
    }
}

/// Cleans a post title for use as a directory name or as the prefix of media file names.
pub fn clean_title(title: &str) -> String {
    sanitize_filename(title, "未命名")
}

/// Extension (lowercase, without the dot) from the last path segment of a URL, when it looks like
/// a media extension.
pub fn extension_from_url(url: &str) -> Option<String> {
    let no_fragment = url.split('#').next().unwrap_or(url);
    let no_query = no_fragment.split('?').next().unwrap_or(no_fragment);
    let last = no_query.trim_end_matches('/').rsplit('/').next()?;
    let (_, ext) = last.rsplit_once('.')?;
    let ext = ext.to_ascii_lowercase();
    if ext.is_empty() || ext.len() > 5 || !ext.chars().all(|c| c.is_ascii_alphanumeric()) {
        return None;
    }
    Some(ext)
}

/// File extension for a media file given its URL and/or a Content-Type header value.
pub fn media_extension(url: Option<&str>, content_type: Option<&str>) -> String {
    if let Some(ct) = content_type {
        let ct = ct
            .split(';')
            .next()
            .unwrap_or(ct)
            .trim()
            .to_ascii_lowercase();
        let mapped = match ct.as_str() {
            "image/jpeg" | "image/jpg" => Some("jpg"),
            "image/png" => Some("png"),
            "image/webp" => Some("webp"),
            "image/gif" => Some("gif"),
            "image/avif" => Some("avif"),
            "image/bmp" => Some("bmp"),
            "image/svg+xml" => Some("svg"),
            "video/mp4" => Some("mp4"),
            "video/webm" => Some("webm"),
            "video/quicktime" => Some("mov"),
            "video/x-m4v" => Some("m4v"),
            "video/x-matroska" => Some("mkv"),
            "video/x-msvideo" => Some("avi"),
            "video/mp2t" => Some("ts"),
            "video/3gpp" => Some("3gp"),
            "audio/mpeg" => Some("mp3"),
            "audio/mp4" => Some("m4a"),
            "audio/aac" => Some("aac"),
            "audio/ogg" => Some("ogg"),
            "audio/wav" | "audio/x-wav" => Some("wav"),
            "application/zip" | "application/x-zip-compressed" => Some("zip"),
            "application/pdf" => Some("pdf"),
            _ => None,
        };
        if let Some(ext) = mapped {
            return ext.to_string();
        }
    }
    if let Some(ext) = url.and_then(extension_from_url) {
        return match ext.as_str() {
            "jpeg" => "jpg".to_string(),
            other => other.to_string(),
        };
    }
    if let Some(ct) = content_type {
        let sub = ct.rsplit('/').next().unwrap_or("").trim();
        if !sub.is_empty()
            && sub
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '-' || c == '.')
        {
            return sub.replace('+', ".");
        }
    }
    "bin".to_string()
}

/// Whether `url` points at an HLS / MPEG-DASH manifest that must be streamed, not cached as a file.
pub fn is_streaming_manifest_url(url: &str) -> bool {
    let no_fragment = url.split('#').next().unwrap_or(url);
    let path = no_fragment
        .split('?')
        .next()
        .unwrap_or(no_fragment)
        .to_ascii_lowercase();
    path.ends_with(".m3u8") || path.ends_with(".mpd")
}

/// Sniffs a media container from the first bytes of a downloaded file. Used when the URL has no
/// usable extension and the server sent a generic Content-Type such as `application/octet-stream`.
pub fn sniff_media_extension(head: &[u8]) -> Option<&'static str> {
    if head.len() >= 8 && &head[0..8] == b"\x89PNG\r\n\x1a\n" {
        return Some("png");
    }
    if head.len() >= 3 && head[0..3] == [0xff, 0xd8, 0xff] {
        return Some("jpg");
    }
    if head.len() >= 6 && (&head[0..6] == b"GIF87a" || &head[0..6] == b"GIF89a") {
        return Some("gif");
    }
    if head.len() >= 12 && &head[0..4] == b"RIFF" && &head[8..12] == b"WEBP" {
        return Some("webp");
    }
    if head.len() >= 12 && &head[0..4] == b"RIFF" && &head[8..12] == b"WAVE" {
        return Some("wav");
    }
    if head.len() >= 12 && &head[4..8] == b"ftyp" {
        return Some(if &head[8..12] == b"qt  " {
            "mov"
        } else {
            "mp4"
        });
    }
    if head.len() >= 4 && head[0..4] == [0x1a, 0x45, 0xdf, 0xa3] {
        return Some("webm");
    }
    if head.len() >= 3 && &head[0..3] == b"FLV" {
        return Some("flv");
    }
    if head.len() >= 4 && &head[0..4] == b"OggS" {
        return Some("ogg");
    }
    if head.len() >= 3 && &head[0..3] == b"ID3" {
        return Some("mp3");
    }
    if head.len() >= 2 && head[0] == 0xff && (head[1] & 0xe0) == 0xe0 {
        return Some("mp3");
    }
    if head.len() >= 4 && &head[0..4] == b"%PDF" {
        return Some("pdf");
    }
    if head.len() >= 4 && &head[0..4] == b"PK\x03\x04" {
        return Some("zip");
    }
    None
}

/// A non-existing path in `dir` for `filename`: `name.ext`, then `name (2).ext`, `name (3).ext`, …
pub fn unique_path(dir: &Path, filename: &str) -> PathBuf {
    let candidate = dir.join(filename);
    if !candidate.exists() {
        return candidate;
    }
    let (stem, ext) = match filename.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() && !e.is_empty() => (s.to_string(), format!(".{e}")),
        _ => (filename.to_string(), String::new()),
    };
    for n in 2..10_000u32 {
        let candidate = dir.join(format!("{stem} ({n}){ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{stem} ({}){ext}", now_ms()))
}

/// Writes `bytes` to `path` atomically: a sibling temp file is written, flushed, then renamed.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".into());
    let tmp = path.with_file_name(format!(".{file_name}.{}.tmp", std::process::id()));
    {
        let mut f = std::fs::File::create(&tmp).map_err(|e| format!("写入失败: {e}"))?;
        f.write_all(bytes).map_err(|e| format!("写入失败: {e}"))?;
        f.sync_all().map_err(|e| format!("落盘失败: {e}"))?;
    }
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("保存失败: {e}")
    })
}

/// Human-readable byte size in Chinese units: `1.2 MB`.
pub fn format_bytes(bytes: u64) -> String {
    const UNITS: [&str; 4] = ["B", "KB", "MB", "GB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if unit == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.1} {}", UNITS[unit])
    }
}

/// Truncates `s` to at most `max` bytes on a UTF-8 char boundary.
pub fn truncate_utf8(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut end = max;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    s[..end].to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_strips_forbidden_and_reserved() {
        assert_eq!(
            sanitize_filename("a/b\\c:d*e?f\"g<h>i|j", "x"),
            "abcdefghij"
        );
        assert_eq!(sanitize_filename("  con  ", "x"), "_con");
        assert_eq!(sanitize_filename("CON.txt", "x"), "_CON.txt");
        assert_eq!(sanitize_filename("....", "fallback"), "fallback");
        assert_eq!(sanitize_filename("", "fallback"), "fallback");
        assert_eq!(sanitize_filename("标题....   ", "x"), "标题");
        assert_eq!(sanitize_filename("a\u{0007}b", "x"), "ab");
    }

    #[test]
    fn sanitize_caps_length() {
        let long = "长".repeat(300);
        assert_eq!(sanitize_filename(&long, "x").chars().count(), 120);
    }

    #[test]
    fn extensions() {
        assert_eq!(
            extension_from_url("http://h/a/b.JPG?x=1"),
            Some("jpg".into())
        );
        assert_eq!(extension_from_url("http://h/a/b"), None);
        assert_eq!(media_extension(Some("http://h/a/b.webp"), None), "webp");
        assert_eq!(media_extension(None, Some("image/jpeg; charset=x")), "jpg");
        assert_eq!(media_extension(Some("http://h/x"), None), "bin");
        assert_eq!(
            media_extension(Some("http://h/x.png"), Some("application/octet-stream")),
            "png"
        );
    }

    #[test]
    fn streaming_manifests() {
        assert!(is_streaming_manifest_url("https://h/a/master.m3u8?token=1"));
        assert!(is_streaming_manifest_url("https://h/a/manifest.MPD#x"));
        assert!(!is_streaming_manifest_url("https://h/a/clip.mp4"));
    }

    #[test]
    fn media_sniffing() {
        assert_eq!(
            sniff_media_extension(b"\x00\x00\x00\x18ftypmp42\x00\x00"),
            Some("mp4")
        );
        assert_eq!(
            sniff_media_extension(b"\x00\x00\x00\x14ftypqt  \x00\x00"),
            Some("mov")
        );
        assert_eq!(
            sniff_media_extension(b"\x1a\x45\xdf\xa3\x01\x00"),
            Some("webm")
        );
        assert_eq!(sniff_media_extension(b"\x89PNG\r\n\x1a\nrest"), Some("png"));
        assert_eq!(sniff_media_extension(b"#EXTM3U"), None);
    }

    #[test]
    fn unique_names() {
        let dir = tempfile::tempdir().unwrap();
        let first = unique_path(dir.path(), "a.jpg");
        assert_eq!(first.file_name().unwrap(), "a.jpg");
        std::fs::write(&first, b"x").unwrap();
        let second = unique_path(dir.path(), "a.jpg");
        assert_eq!(second.file_name().unwrap(), "a (2).jpg");
        std::fs::write(&second, b"x").unwrap();
        let third = unique_path(dir.path(), "a.jpg");
        assert_eq!(third.file_name().unwrap(), "a (3).jpg");
    }

    #[test]
    fn atomic_writes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sub/x.json");
        atomic_write(&path, b"one").unwrap();
        atomic_write(&path, b"two").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"two");
    }

    #[test]
    fn truncation() {
        assert_eq!(truncate_utf8("你好世界", 7), "你好");
        assert_eq!(truncate_utf8("abc", 10), "abc");
    }
}
