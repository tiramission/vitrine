//! Per-plugin key-value storage with quotas, persisted atomically as JSON.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use base64::Engine as _;
use serde::{Deserialize, Serialize};

/// Maximum size of a single value.
pub const MAX_VALUE_BYTES: usize = 1024 * 1024;
/// Maximum size of a key in bytes.
pub const MAX_KEY_BYTES: usize = 256;
/// Maximum total size (keys + values) a plugin may store.
pub const MAX_TOTAL_BYTES: usize = 16 * 1024 * 1024;
/// Maximum number of keys returned by one `kv-keys` call.
pub const MAX_KEYS_RETURNED: usize = 1000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum KvError {
    /// Single value or key too large.
    TooLarge(String),
    /// Would exceed the per-plugin total quota.
    StorageFull(String),
    /// Underlying I/O failure.
    Internal(String),
}

impl KvError {
    pub fn code(&self) -> &'static str {
        match self {
            KvError::TooLarge(_) => "too-large",
            KvError::StorageFull(_) => "storage-full",
            KvError::Internal(_) => "internal",
        }
    }
    pub fn message(&self) -> &str {
        match self {
            KvError::TooLarge(m) | KvError::StorageFull(m) | KvError::Internal(m) => m,
        }
    }
}

#[derive(Serialize, Deserialize, Default)]
struct KvFile {
    entries: BTreeMap<String, String>,
}

/// In-memory map backed by `<plugin_dir>/kv/store.json`.
#[derive(Debug, Default)]
pub struct KvStore {
    path: PathBuf,
    entries: BTreeMap<String, Vec<u8>>,
}

impl KvStore {
    /// Loads the store from `kv_dir` (creating nothing until the first write).
    pub fn open(kv_dir: &Path) -> Result<Self, KvError> {
        let path = kv_dir.join("store.json");
        let mut store = Self {
            path,
            entries: BTreeMap::new(),
        };
        if store.path.exists() {
            let bytes = std::fs::read(&store.path)
                .map_err(|e| KvError::Internal(format!("读取插件存储失败: {e}")))?;
            let parsed: KvFile = serde_json::from_slice(&bytes)
                .map_err(|e| KvError::Internal(format!("插件存储已损坏: {e}")))?;
            for (k, v) in parsed.entries {
                match base64::engine::general_purpose::STANDARD.decode(v.as_bytes()) {
                    Ok(bytes) => {
                        store.entries.insert(k, bytes);
                    }
                    Err(_) => {
                        return Err(KvError::Internal("插件存储包含无效编码".into()));
                    }
                }
            }
        }
        Ok(store)
    }

    fn total_bytes(&self) -> usize {
        self.entries.iter().map(|(k, v)| k.len() + v.len()).sum()
    }

    /// Reads a value. Keys longer than 256 bytes are rejected as `TooLarge`.
    pub fn get(&self, key: &str) -> Result<Option<Vec<u8>>, KvError> {
        check_key(key)?;
        Ok(self.entries.get(key).cloned())
    }

    /// Writes a value, enforcing the key, value, and total quotas.
    pub fn set(&mut self, key: &str, value: &[u8]) -> Result<(), KvError> {
        check_key(key)?;
        if value.len() > MAX_VALUE_BYTES {
            return Err(KvError::TooLarge(format!(
                "单个值不能超过 {} KiB",
                MAX_VALUE_BYTES / 1024
            )));
        }
        let old = self.entries.get(key).map(|v| v.len()).unwrap_or(0);
        let old_total = self.total_bytes();
        let old_cost = if self.entries.contains_key(key) {
            key.len() + old
        } else {
            0
        };
        if old_total - old_cost + key.len() + value.len() > MAX_TOTAL_BYTES {
            return Err(KvError::StorageFull(format!(
                "插件存储超过 {} MiB 上限",
                MAX_TOTAL_BYTES / (1024 * 1024)
            )));
        }
        let previous = self.entries.insert(key.to_string(), value.to_vec());
        if let Err(e) = self.flush() {
            match previous {
                Some(v) => {
                    self.entries.insert(key.to_string(), v);
                }
                None => {
                    self.entries.remove(key);
                }
            }
            return Err(e);
        }
        Ok(())
    }

    /// Deletes a key. Deleting a missing key is a no-op.
    pub fn delete(&mut self, key: &str) -> Result<(), KvError> {
        check_key(key)?;
        if self.entries.remove(key).is_some() {
            self.flush()?;
        }
        Ok(())
    }

    /// Keys starting with `prefix`, sorted, at most 1000.
    pub fn keys(&self, prefix: &str) -> Result<Vec<String>, KvError> {
        Ok(self
            .entries
            .keys()
            .filter(|k| k.starts_with(prefix))
            .take(MAX_KEYS_RETURNED)
            .cloned()
            .collect())
    }

    /// Total number of keys (for tests / diagnostics).
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    fn flush(&self) -> Result<(), KvError> {
        if self.entries.is_empty() {
            if self.path.exists() {
                std::fs::remove_file(&self.path)
                    .map_err(|e| KvError::Internal(format!("清空插件存储失败: {e}")))?;
            }
            return Ok(());
        }
        let file = KvFile {
            entries: self
                .entries
                .iter()
                .map(|(k, v)| {
                    (
                        k.clone(),
                        base64::engine::general_purpose::STANDARD.encode(v),
                    )
                })
                .collect(),
        };
        let json = serde_json::to_vec(&file).map_err(|e| KvError::Internal(e.to_string()))?;
        crate::util::atomic_write(&self.path, &json).map_err(KvError::Internal)
    }
}

fn check_key(key: &str) -> Result<(), KvError> {
    if key.len() > MAX_KEY_BYTES {
        return Err(KvError::TooLarge(format!(
            "键不能超过 {MAX_KEY_BYTES} 字节"
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn set_get_delete_persist() {
        let dir = tempfile::tempdir().unwrap();
        {
            let mut kv = KvStore::open(dir.path()).unwrap();
            assert_eq!(kv.get("a").unwrap(), None);
            kv.set("a", b"1").unwrap();
            kv.set("ab", b"2").unwrap();
            kv.set("b", b"3").unwrap();
            assert_eq!(kv.get("a").unwrap(), Some(b"1".to_vec()));
            kv.delete("a").unwrap();
            kv.delete("missing").unwrap();
            assert_eq!(kv.keys("a").unwrap(), vec!["ab".to_string()]);
            assert_eq!(kv.len(), 2);
        }
        {
            let mut kv = KvStore::open(dir.path()).unwrap();
            assert_eq!(kv.len(), 2);
            assert_eq!(kv.get("b").unwrap(), Some(b"3".to_vec()));
            kv.delete("ab").unwrap();
            kv.delete("b").unwrap();
            assert!(kv.is_empty());
        }
        let kv = KvStore::open(dir.path()).unwrap();
        assert!(kv.is_empty());
    }

    #[test]
    fn quotas() {
        let dir = tempfile::tempdir().unwrap();
        let mut kv = KvStore::open(dir.path()).unwrap();
        assert!(matches!(
            kv.set(&"k".repeat(257), b"x"),
            Err(KvError::TooLarge(_))
        ));
        assert!(matches!(
            kv.set("big", &vec![0u8; MAX_VALUE_BYTES + 1]),
            Err(KvError::TooLarge(_))
        ));
        // Quota counts keys + values: 16 payloads of (1 MiB - 64) bytes plus
        // their key names fit exactly; one more payload must overflow.
        let payload = vec![0u8; MAX_VALUE_BYTES - 64];
        kv.set("big", &payload).unwrap();
        for i in 1..16 {
            kv.set(&format!("big{i}"), &payload).unwrap();
        }
        let err = kv.set("overflow", &payload).unwrap_err();
        assert_eq!(err.code(), "storage-full");
        // Replacing an existing value does not add to the quota.
        kv.set("big", &[1u8; 10]).unwrap();
        kv.set("overflow", &vec![0u8; MAX_VALUE_BYTES - 1024])
            .unwrap();
    }

    #[test]
    fn keys_limited_to_1000() {
        let dir = tempfile::tempdir().unwrap();
        let mut kv = KvStore::open(dir.path()).unwrap();
        for i in 0..1005 {
            kv.set(&format!("k{i:04}"), b"v").unwrap();
        }
        let keys = kv.keys("k").unwrap();
        assert_eq!(keys.len(), 1000);
        assert_eq!(keys[0], "k0000");
    }
}
