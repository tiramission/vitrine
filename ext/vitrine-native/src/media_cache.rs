//! Disk media cache with LRU eviction. Files live in `<app-data>/cache/<plugin>/<sha>.<ext>`
//! and the index in `<app-data>/cache/index.json`.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::util::{atomic_write, now_ms, sha256_hex};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheEntry {
    pub url: String,
    pub plugin_id: String,
    /// File path relative to the cache root, using forward slashes.
    pub file: String,
    pub size: u64,
    pub last_used_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct CacheIndex {
    entries: HashMap<String, CacheEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub total_bytes: u64,
    pub limit_bytes: u64,
    pub file_count: usize,
}

pub struct MediaCache {
    root: PathBuf,
    limit_bytes: u64,
    entries: HashMap<String, CacheEntry>,
}

impl MediaCache {
    /// Opens (or creates) the cache under `root` and applies `limit_bytes` immediately.
    pub fn open(root: &Path, limit_bytes: u64) -> Self {
        let mut cache = Self {
            root: root.to_path_buf(),
            limit_bytes,
            entries: HashMap::new(),
        };
        let index_path = root.join("index.json");
        if let Ok(bytes) = std::fs::read(&index_path) {
            if let Ok(index) = serde_json::from_slice::<CacheIndex>(&bytes) {
                for (key, entry) in index.entries {
                    if root.join(&entry.file).is_file() {
                        cache.entries.insert(key, entry);
                    }
                }
            }
        }
        // Recompute sizes from disk and drop stale entries.
        let keys: Vec<String> = cache.entries.keys().cloned().collect();
        for key in keys {
            let path = {
                let e = &cache.entries[&key];
                root.join(&e.file)
            };
            match std::fs::metadata(&path) {
                Ok(meta) if meta.is_file() => {
                    if let Some(e) = cache.entries.get_mut(&key) {
                        e.size = meta.len();
                    }
                }
                _ => {
                    cache.entries.remove(&key);
                }
            }
        }
        let _ = cache.evict(None);
        cache.persist();
        cache
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn key_for(url: &str) -> String {
        sha256_hex(url.as_bytes())
    }

    /// Path of the cached file for `url`, if present. Touches the LRU timestamp.
    pub fn get(&mut self, url: &str) -> Option<PathBuf> {
        let key = Self::key_for(url);
        let entry = self.entries.get_mut(&key)?;
        // `file` is stored with forward slashes; rebuild the native path segment by segment.
        let path = entry
            .file
            .split('/')
            .fold(self.root.clone(), |acc, seg| acc.join(seg));
        if !path.is_file() {
            self.entries.remove(&key);
            return None;
        }
        entry.last_used_ms = now_ms();
        Some(path)
    }

    /// Final cache path for `url` with extension `ext` (does not register it yet).
    pub fn path_for(&self, plugin_id: &str, url: &str, ext: &str) -> PathBuf {
        let key = Self::key_for(url);
        self.root
            .join(crate::util::sanitize_filename(plugin_id, "plugin"))
            .join(format!("{key}.{ext}"))
    }

    /// Registers a finished file as the cache entry for `url` and evicts LRU entries.
    pub fn register(&mut self, plugin_id: &str, url: &str, path: &Path) -> Result<(), String> {
        let key = Self::key_for(url);
        let rel = path
            .strip_prefix(&self.root)
            .map_err(|_| "缓存路径异常".to_string())?
            .to_string_lossy()
            .replace('\\', "/");
        let size = std::fs::metadata(path)
            .map(|m| m.len())
            .map_err(|e| format!("读取缓存文件失败: {e}"))?;
        self.entries.insert(
            key.clone(),
            CacheEntry {
                url: url.to_string(),
                plugin_id: plugin_id.to_string(),
                file: rel,
                size,
                last_used_ms: now_ms(),
            },
        );
        self.evict(Some(&key));
        self.persist();
        Ok(())
    }

    /// Removes entries until the total size fits the limit. `keep_key` is never evicted.
    fn evict(&mut self, keep_key: Option<&str>) -> u64 {
        let mut total: u64 = self.entries.values().map(|e| e.size).sum();
        if total <= self.limit_bytes {
            return total;
        }
        let mut order: Vec<(String, u64, u64)> = self
            .entries
            .iter()
            .filter(|(k, _)| Some(k.as_str()) != keep_key)
            .map(|(k, e)| (k.clone(), e.last_used_ms, e.size))
            .collect();
        order.sort_by_key(|(_, ts, _)| *ts);
        for (key, _, _size) in order {
            if total <= self.limit_bytes {
                break;
            }
            if let Some(entry) = self.entries.remove(&key) {
                let _ = std::fs::remove_file(self.root.join(&entry.file));
                total = total.saturating_sub(entry.size);
            }
        }
        total
    }

    pub fn set_limit(&mut self, limit_bytes: u64) {
        self.limit_bytes = limit_bytes;
        let _ = self.evict(None);
        self.persist();
    }

    pub fn stats(&self) -> CacheStats {
        CacheStats {
            total_bytes: self.entries.values().map(|e| e.size).sum(),
            limit_bytes: self.limit_bytes,
            file_count: self.entries.len(),
        }
    }

    /// Deletes every cached file (all plugins).
    pub fn clear_all(&mut self) {
        for entry in self.entries.values() {
            let _ = std::fs::remove_file(self.root.join(&entry.file));
        }
        self.entries.clear();
        // Also sweep leftover plugin directories.
        if let Ok(dir) = std::fs::read_dir(&self.root) {
            for item in dir.flatten() {
                let path = item.path();
                if path.is_dir() {
                    let _ = std::fs::remove_dir_all(path);
                } else if path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.ends_with(".partial"))
                {
                    let _ = std::fs::remove_file(path);
                }
            }
        }
        self.persist();
    }

    /// Drops all cache entries belonging to `plugin_id` (used on uninstall).
    pub fn remove_plugin(&mut self, plugin_id: &str) {
        let keys: Vec<String> = self
            .entries
            .iter()
            .filter(|(_, e)| e.plugin_id == plugin_id)
            .map(|(k, _)| k.clone())
            .collect();
        for key in keys {
            if let Some(entry) = self.entries.remove(&key) {
                let _ = std::fs::remove_file(self.root.join(&entry.file));
            }
        }
        let dir = self.root.join(crate::util::sanitize_filename(plugin_id, "plugin"));
        if dir.is_dir() {
            let _ = std::fs::remove_dir_all(&dir);
        }
        self.persist();
    }

    fn persist(&self) {
        let index = CacheIndex {
            entries: self.entries.clone(),
        };
        if let Ok(json) = serde_json::to_vec(&index) {
            let _ = atomic_write(&self.root.join("index.json"), &json);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_cache_file(cache: &MediaCache, plugin: &str, url: &str, data: &[u8]) -> PathBuf {
        let path = cache.path_for(plugin, url, "bin");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, data).unwrap();
        path
    }

    #[test]
    fn register_get_and_persist() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("cache");
        let url = "http://127.0.0.1/a.jpg";
        {
            let mut cache = MediaCache::open(&root, 1024);
            assert!(cache.get(url).is_none());
            let path = write_cache_file(&cache, "p1", url, b"hello");
            cache.register("p1", url, &path).unwrap();
            assert_eq!(cache.get(url), Some(path));
            assert_eq!(cache.stats().total_bytes, 5);
        }
        let mut cache = MediaCache::open(&root, 1024);
        assert!(cache.get(url).is_some());
        cache.clear_all();
        assert!(cache.get(url).is_none());
        assert_eq!(cache.stats().file_count, 0);
    }

    #[test]
    fn evicts_least_recently_used() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("cache");
        let mut cache = MediaCache::open(&root, 10);
        let p1 = write_cache_file(&cache, "p1", "u1", b"12345");
        cache.register("p1", "u1", &p1).unwrap();
        let p2 = write_cache_file(&cache, "p1", "u2", b"67890");
        cache.register("p1", "u2", &p2).unwrap();
        // Touch u1 so u2 becomes the LRU entry.
        std::thread::sleep(std::time::Duration::from_millis(5));
        assert!(cache.get("u1").is_some());
        let p3 = write_cache_file(&cache, "p1", "u3", b"abcde");
        cache.register("p1", "u3", &p3).unwrap();
        assert!(cache.get("u2").is_none());
        assert!(!p2.exists());
        assert!(cache.get("u1").is_some());
        assert!(cache.get("u3").is_some());
        assert_eq!(cache.stats().total_bytes, 10);
    }

    #[test]
    fn remove_plugin_and_limit_change() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("cache");
        let mut cache = MediaCache::open(&root, 100);
        let a = write_cache_file(&cache, "p1", "a", &[1u8; 50]);
        cache.register("p1", "a", &a).unwrap();
        let b = write_cache_file(&cache, "p2", "b", &[2u8; 50]);
        cache.register("p2", "b", &b).unwrap();
        cache.remove_plugin("p1");
        assert!(cache.get("a").is_none());
        assert!(cache.get("b").is_some());
        cache.set_limit(10);
        assert_eq!(cache.stats().total_bytes, 0);
        assert!(cache.get("b").is_none());
    }
}
