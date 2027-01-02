//! Per-install-mode self-update for Vitrine.
//!
//! Windows installs come in four shapes: the portable ZIP, the Inno Setup installer, the
//! sideloaded MSIX package, and development runs that are never self-updated. Portable builds
//! and Android APKs keep using the NSH updater host (`nsh/updater`) — the signed manifest keeps
//! the `platforms` entries it consumes. The Inno Setup and MSIX modes cannot be updated by
//! swapping the portable archive, so this module reads the same signed `latest.json` /
//! `latest.json.sig` pair, selects the `variants.windows-x86_64.{setup,msix}` asset, verifies
//! its SHA-256 and applies it with the matching mechanism:
//!
//! - `setup`: spawns a hidden PowerShell helper that waits for this process to exit, runs
//!   `setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /DIR=<exe dir>`, then
//!   relaunches Vitrine.
//! - `msix`: deploys the `.msix` in-process through the Windows `PackageManager` API with
//!   `ForceTargetAppShutdown` + `RegisterApplicationRestart`, then relaunches if Windows has not
//!   already done so.
//!
//! Install mode detection is pure (`detect_install_mode`) and unit-tested for every edge case:
//! MSIX package identity, `portable.flag`, Inno uninstaller / registry location, packaged layout
//! and unpackaged development runs.

use std::collections::BTreeMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use base64::Engine as _;
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::host;
use crate::http_engine::{ProxySettings, ensure_crypto_provider, tls_config};

pub const APP_ID: &str = "io.github.tiramission.vitrine";
pub const PUBLIC_KEY_B64: &str = "hZJkG/c+5DbQ4Ft4/1BXasFWCioXsAyFyS+NRfwX0Yo=";
pub const PRIMARY_MANIFEST_URL: &str =
    "https://github.com/tiramission/vitrine/releases/latest/download/latest.json";
pub const MIRROR_MANIFEST_URL: &str = "https://tiramission.github.io/vitrine/latest.json";
pub const RELEASE_PAGE_URL: &str = "https://github.com/tiramission/vitrine/releases/latest";

const MANIFEST_SIGNATURE_CONTEXT: &[u8] = b"nsh-updater-manifest\0";
const WINDOWS_PLATFORM_KEY: &str = "windows-x86_64";
const ANDROID_PLATFORM_KEY: &str = "android-aarch64";
const MAX_MANIFEST_BYTES: u64 = 1024 * 1024;
const DOWNLOAD_BUFFER_BYTES: usize = 64 * 1024;

// ---------------------------------------------------------------------------
// Install-mode detection and update plans
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InstallMode {
    /// Inno Setup installer (`unins000.exe` / matching uninstall registry entry).
    Setup,
    /// Extracted portable ZIP archive.
    Portable,
    /// Sideloaded MSIX package with package identity.
    Msix,
    /// Android APK installed through the system package installer.
    AndroidApk,
    /// Unpackaged development run; in-app self-update is unavailable.
    Dev,
}

impl InstallMode {
    pub fn id(self) -> &'static str {
        match self {
            Self::Setup => "setup",
            Self::Portable => "portable",
            Self::Msix => "msix",
            Self::AndroidApk => "android-apk",
            Self::Dev => "dev",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Setup => "安装程序安装",
            Self::Portable => "便携版",
            Self::Msix => "MSIX 应用包",
            Self::AndroidApk => "Android APK",
            Self::Dev => "开发运行",
        }
    }

    pub fn strategy(self) -> &'static str {
        match self {
            Self::Setup => "下载安装包后静默运行 setup.exe 覆盖升级，并自动重启",
            Self::Portable => "下载更新归档，替换程序目录后重启（保留数据与卸载信息）",
            Self::Msix => "下载 MSIX 包，通过 Windows 应用包管理器就地升级并重启",
            Self::AndroidApk => "下载 APK 后交给系统安装器；需允许「安装未知应用」",
            Self::Dev => "开发运行（未打包），不支持应用内更新，请前往发布页下载安装包",
        }
    }

    pub fn supports_in_app(self) -> bool {
        !matches!(self, Self::Dev)
    }

    pub fn supports_install_on_quit(self) -> bool {
        matches!(self, Self::Portable)
    }

    /// Whether the TSX side uses this crate's `Updater` backend instead of `nsh/updater`.
    pub fn uses_custom_backend(self) -> bool {
        matches!(self, Self::Setup | Self::Msix)
    }

    pub fn manual_only_reason(self) -> Option<&'static str> {
        match self {
            Self::Dev => Some("开发运行未经过安装器部署，无法应用内替换程序文件。"),
            _ => None,
        }
    }

    pub fn asset_key(self) -> &'static str {
        match self {
            Self::Setup => "setup",
            Self::Portable => "portable",
            Self::Msix => "msix",
            Self::AndroidApk => "apk",
            Self::Dev => "",
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct InstallProbe {
    pub platform: String,
    pub is_msix: bool,
    pub has_portable_flag: bool,
    pub has_inno_uninstaller: bool,
    pub registry_matches: bool,
    pub packaged_layout: bool,
}

/// Pure install-mode classifier. Precedence mirrors how Windows actually treats these folders:
/// package identity always wins; an explicit `portable.flag` opts out of Inno upgrades; a
/// leftover Inno uninstaller or matching registry `InstallLocation` identifies an installed copy
/// even if the exe moved inside the directory; a packaged `nsh/app.json` without an uninstaller
/// is an extracted portable ZIP; everything else is a development run.
pub fn detect_install_mode(probe: &InstallProbe) -> InstallMode {
    match probe.platform.as_str() {
        "android" => InstallMode::AndroidApk,
        "windows" => {
            if probe.is_msix {
                InstallMode::Msix
            } else if probe.has_portable_flag {
                InstallMode::Portable
            } else if probe.has_inno_uninstaller || probe.registry_matches {
                InstallMode::Setup
            } else if probe.packaged_layout {
                InstallMode::Portable
            } else {
                InstallMode::Dev
            }
        }
        _ => InstallMode::Dev,
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallInfo {
    pub platform: String,
    pub mode: String,
    pub mode_label: String,
    pub strategy: String,
    pub supports_in_app: bool,
    pub supports_install_on_quit: bool,
    pub custom_backend: bool,
    pub manual_only_reason: Option<String>,
}

pub fn install_info_for(platform: &str, mode: InstallMode) -> InstallInfo {
    InstallInfo {
        platform: platform.to_string(),
        mode: mode.id().to_string(),
        mode_label: mode.label().to_string(),
        strategy: mode.strategy().to_string(),
        supports_in_app: mode.supports_in_app(),
        supports_install_on_quit: mode.supports_install_on_quit(),
        custom_backend: mode.uses_custom_backend(),
        manual_only_reason: mode.manual_only_reason().map(str::to_string),
    }
}

pub fn current_install_info() -> InstallInfo {
    #[cfg(target_os = "android")]
    {
        return install_info_for("android", InstallMode::AndroidApk);
    }
    #[cfg(target_os = "windows")]
    {
        let probe = current_windows_probe();
        let mode = detect_install_mode(&probe);
        return install_info_for("windows", mode);
    }
    #[cfg(not(any(target_os = "windows", target_os = "android")))]
    {
        install_info_for(std::env::consts::OS, InstallMode::Dev)
    }
}

/// Matches Inno Setup's uninstaller naming (`unins000.exe`, `unins001.exe`, ...) while rejecting
/// unrelated names such as `uninstall.exe`.
pub fn is_inno_uninstaller_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    let Some(rest) = lower.strip_prefix("unins") else {
        return false;
    };
    let Some(stem) = rest.strip_suffix(".exe") else {
        return false;
    };
    !stem.is_empty() && stem.chars().all(|c| c.is_ascii_digit())
}

pub fn dir_has_inno_uninstaller(dir: &Path) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().any(|entry| {
        entry
            .file_name()
            .to_str()
            .is_some_and(is_inno_uninstaller_name)
    })
}

pub fn registry_location_matches(exe_dir: &Path, install_location: &str) -> bool {
    let normalize = |s: &str| {
        s.trim()
            .trim_end_matches(['\\', '/'])
            .replace('/', "\\")
            .to_ascii_lowercase()
    };
    let location = normalize(install_location);
    !location.is_empty() && location == normalize(&exe_dir.to_string_lossy())
}

#[cfg(target_os = "windows")]
fn current_windows_probe() -> InstallProbe {
    use std::path::PathBuf;

    let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("Vitrine.exe"));
    let exe_dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    let install_location = registry_install_location();
    InstallProbe {
        platform: "windows".into(),
        is_msix: is_msix_package(),
        has_portable_flag: exe_dir.join("portable.flag").is_file(),
        has_inno_uninstaller: dir_has_inno_uninstaller(&exe_dir),
        registry_matches: install_location
            .as_deref()
            .is_some_and(|location| registry_location_matches(&exe_dir, location)),
        packaged_layout: exe_dir.join("nsh").join("app.json").is_file(),
    }
}

#[cfg(target_os = "windows")]
fn registry_install_location() -> Option<String> {
    use std::ffi::{OsString, c_void};
    use std::os::windows::ffi::OsStringExt;

    #[link(name = "advapi32")]
    unsafe extern "system" {
        fn RegGetValueW(
            hkey: *mut c_void,
            lpsubkey: *const u16,
            lpvalue: *const u16,
            dwflags: u32,
            pdwtype: *mut u32,
            pvdata: *mut c_void,
            pcbdata: *mut u32,
        ) -> i32;
    }

    const HKEY_CURRENT_USER: *mut c_void = 0x8000_0001u32 as usize as *mut c_void;
    const HKEY_LOCAL_MACHINE: *mut c_void = 0x8000_0002u32 as usize as *mut c_void;
    const RRF_RT_REG_SZ: u32 = 0x0000_0002;
    const ERROR_SUCCESS: i32 = 0;
    const UNINSTALL_KEY: &str =
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall\io.github.tiramission.vitrine_is1";

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    let subkey = wide(UNINSTALL_KEY);
    let value = wide("InstallLocation");
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let mut size = 0u32;
        let probe = unsafe {
            RegGetValueW(
                root,
                subkey.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut size,
            )
        };
        if probe != ERROR_SUCCESS || size == 0 {
            continue;
        }
        let mut buf = vec![0u16; (size as usize).div_ceil(2)];
        let read = unsafe {
            RegGetValueW(
                root,
                subkey.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                buf.as_mut_ptr().cast(),
                &mut size,
            )
        };
        if read != ERROR_SUCCESS {
            continue;
        }
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        if len > 0 {
            let text = OsString::from_wide(&buf[..len])
                .to_string_lossy()
                .to_string();
            if !text.trim().is_empty() {
                return Some(text);
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn is_msix_package() -> bool {
    use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
    let mut len: u32 = 0;
    let err = unsafe { GetCurrentPackageFullName(&mut len, None) };
    err.0 == 122 && len > 0
}

#[cfg(not(target_os = "windows"))]
fn is_msix_package() -> bool {
    false
}

/// Arguments passed to the Inno Setup installer for a silent in-place upgrade.
pub fn setup_installer_args(dir_override: Option<&Path>) -> Vec<String> {
    let mut args = vec![
        "/VERYSILENT".to_string(),
        "/SUPPRESSMSGBOXES".to_string(),
        "/NORESTART".to_string(),
        "/CLOSEAPPLICATIONS".to_string(),
    ];
    if let Some(dir) = dir_override {
        let text = dir.to_string_lossy();
        if !text.trim().is_empty() {
            let trimmed = text.trim_end_matches(['\\', '/']);
            args.push(format!("/DIR=\"{trimmed}\""));
        }
    }
    args
}

// ---------------------------------------------------------------------------
// Signed manifest parsing and verification
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReleaseAsset {
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub size: Option<u64>,
    #[serde(default)]
    pub filename: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReleaseManifest {
    pub id: String,
    pub version: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub platforms: BTreeMap<String, ReleaseAsset>,
    #[serde(default)]
    pub variants: BTreeMap<String, BTreeMap<String, ReleaseAsset>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SelectedAsset {
    pub asset: ReleaseAsset,
    pub filename: String,
}

pub fn verify_manifest_with_key(
    manifest_bytes: &[u8],
    signature_b64: &str,
    public_key_b64: &str,
) -> Result<(), String> {
    let key_bytes = base64::engine::general_purpose::STANDARD
        .decode(public_key_b64.trim())
        .map_err(|e| format!("更新公钥格式无效：{e}"))?;
    let key_array: [u8; 32] = key_bytes
        .try_into()
        .map_err(|_| "更新公钥长度无效".to_string())?;
    let verifying_key =
        VerifyingKey::from_bytes(&key_array).map_err(|e| format!("更新公钥无效：{e}"))?;
    let sig_bytes = base64::engine::general_purpose::STANDARD
        .decode(signature_b64.trim())
        .map_err(|e| format!("更新清单签名格式无效：{e}"))?;
    let sig_array: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| "更新清单签名长度无效".to_string())?;
    let signature = Signature::from_bytes(&sig_array);
    let mut message = Vec::with_capacity(MANIFEST_SIGNATURE_CONTEXT.len() + manifest_bytes.len());
    message.extend_from_slice(MANIFEST_SIGNATURE_CONTEXT);
    message.extend_from_slice(manifest_bytes);
    verifying_key
        .verify(&message, &signature)
        .map_err(|_| "更新清单签名校验失败".to_string())
}

pub fn verify_manifest_signature(manifest_bytes: &[u8], signature_b64: &str) -> Result<(), String> {
    verify_manifest_with_key(manifest_bytes, signature_b64, PUBLIC_KEY_B64)
}

/// Validates the signed manifest's identity, signature and version before parsing it.
pub fn parse_signed_manifest(
    manifest_bytes: &[u8],
    signature_b64: &str,
    public_key_b64: &str,
) -> Result<ReleaseManifest, String> {
    verify_manifest_with_key(manifest_bytes, signature_b64, public_key_b64)?;
    let manifest: ReleaseManifest =
        serde_json::from_slice(manifest_bytes).map_err(|e| format!("更新清单格式无效：{e}"))?;
    if manifest.id != APP_ID {
        return Err(format!("更新清单应用标识不匹配：{}", manifest.id));
    }
    if parse_version(&manifest.version).is_none() {
        return Err(format!("更新清单版本号无效：{}", manifest.version));
    }
    Ok(manifest)
}

pub fn select_asset(
    manifest: &ReleaseManifest,
    _platform: &str,
    mode: InstallMode,
) -> Option<SelectedAsset> {
    let asset = match mode {
        InstallMode::Setup | InstallMode::Msix => manifest
            .variants
            .get(WINDOWS_PLATFORM_KEY)
            .and_then(|variants| variants.get(mode.asset_key()))
            .cloned(),
        InstallMode::Portable => manifest
            .variants
            .get(WINDOWS_PLATFORM_KEY)
            .and_then(|variants| variants.get("portable"))
            .cloned()
            .or_else(|| manifest.platforms.get(WINDOWS_PLATFORM_KEY).cloned()),
        InstallMode::AndroidApk => manifest
            .platforms
            .get(ANDROID_PLATFORM_KEY)
            .or_else(|| manifest.platforms.get("android"))
            .cloned(),
        InstallMode::Dev => None,
    }?;
    let filename = asset_filename(&asset, &manifest.version, mode);
    validate_asset(&asset, &filename)?;
    Some(SelectedAsset { asset, filename })
}

fn validate_asset(asset: &ReleaseAsset, filename: &str) -> Option<()> {
    if !is_trusted_asset_url(&asset.url) {
        return None;
    }
    if asset.sha256.len() != 64 || !asset.sha256.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    if !is_safe_asset_filename(filename) {
        return None;
    }
    Some(())
}

fn is_trusted_asset_url(url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(url) else {
        return false;
    };
    parsed.scheme() == "https"
        && matches!(
            parsed.host_str(),
            Some("github.com" | "tiramission.github.io" | "objects.githubusercontent.com")
        )
}

pub fn is_safe_asset_filename(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 180
        && name != "."
        && name != ".."
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
}

fn asset_filename(asset: &ReleaseAsset, version: &str, mode: InstallMode) -> String {
    if let Some(name) = asset.filename.as_deref()
        && is_safe_asset_filename(name)
    {
        return name.to_string();
    }
    if let Ok(parsed) = url::Url::parse(&asset.url)
        && let Some(segment) = parsed.path_segments().and_then(|s| s.last())
        && is_safe_asset_filename(segment)
    {
        return segment.to_string();
    }
    let suffix = match mode {
        InstallMode::Setup => "setup.exe",
        InstallMode::Msix => "msix",
        InstallMode::Portable => "windows-x86_64.zip",
        InstallMode::AndroidApk => "android-aarch64.apk",
        InstallMode::Dev => "download",
    };
    format!("Vitrine-{version}-{suffix}")
}

// ---------------------------------------------------------------------------
// Version comparison
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq)]
struct Version {
    major: u64,
    minor: u64,
    patch: u64,
    pre: Vec<String>,
}

fn parse_version(raw: &str) -> Option<Version> {
    let trimmed = raw.trim().trim_start_matches('v');
    let (core_and_pre, _build) = trimmed.split_once('+').unwrap_or((trimmed, ""));
    let (core, pre_text) = core_and_pre
        .split_once('-')
        .map_or((core_and_pre, None), |(c, p)| (c, Some(p)));
    let mut parts = core.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    let pre = pre_text
        .map(|text| {
            text.split('.')
                .filter(|part| !part.is_empty())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    Some(Version {
        major,
        minor,
        patch,
        pre,
    })
}

fn compare_versions(left: &Version, right: &Version) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    left.major
        .cmp(&right.major)
        .then_with(|| left.minor.cmp(&right.minor))
        .then_with(|| left.patch.cmp(&right.patch))
        .then_with(|| match (left.pre.is_empty(), right.pre.is_empty()) {
            (true, true) => Ordering::Equal,
            (true, false) => Ordering::Greater,
            (false, true) => Ordering::Less,
            (false, false) => {
                for (a, b) in left.pre.iter().zip(right.pre.iter()) {
                    let ord = match (a.parse::<u64>(), b.parse::<u64>()) {
                        (Ok(x), Ok(y)) => x.cmp(&y),
                        (Ok(_), Err(_)) => Ordering::Less,
                        (Err(_), Ok(_)) => Ordering::Greater,
                        (Err(_), Err(_)) => a.cmp(b),
                    };
                    if ord != Ordering::Equal {
                        return ord;
                    }
                }
                left.pre.len().cmp(&right.pre.len())
            }
        })
}

pub fn is_newer_version(latest: &str, current: &str) -> bool {
    match (parse_version(latest), parse_version(current)) {
        (Some(l), Some(c)) => compare_versions(&l, &c).is_gt(),
        _ => false,
    }
}

pub fn current_version() -> String {
    if let Ok(v) = std::env::var("VITRINE_CURRENT_VERSION")
        && !v.trim().is_empty()
    {
        return v.trim().to_string();
    }
    if let Ok(exe) = std::env::current_exe()
        && let Some(dir) = exe.parent()
    {
        for candidate in [dir.join("nsh").join("app.json"), dir.join("app.json")] {
            if let Ok(content) = fs::read_to_string(&candidate)
                && let Ok(value) = serde_json::from_str::<serde_json::Value>(&content)
                && let Some(version) = value.get("version").and_then(|v| v.as_str())
                && parse_version(version).is_some()
            {
                return version.to_string();
            }
        }
    }
    env!("CARGO_PKG_VERSION").to_string()
}

// ---------------------------------------------------------------------------
// Runtime state, network fetch and download
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDescriptor {
    pub version: String,
    pub notes: String,
    pub url: String,
    pub can_install: bool,
    pub shell: bool,
    pub strategy: String,
    pub asset_name: String,
    pub asset_size: Option<u64>,
    pub fallback_url: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadState {
    pub phase: String,
    pub version: String,
    pub received: u64,
    pub total: u64,
    pub progress: f64,
    pub filename: String,
    pub path: String,
    pub error: String,
}

impl Default for DownloadState {
    fn default() -> Self {
        Self {
            phase: "idle".into(),
            version: String::new(),
            received: 0,
            total: 0,
            progress: 0.0,
            filename: String::new(),
            path: String::new(),
            error: String::new(),
        }
    }
}

#[derive(Debug, Clone)]
struct CheckedUpdate {
    mode: InstallMode,
    descriptor: UpdateDescriptor,
    selected: Option<SelectedAsset>,
}

#[derive(Default)]
struct UpdateRuntime {
    checked: Option<CheckedUpdate>,
    state: DownloadState,
}

static RUNTIME: OnceLock<Mutex<UpdateRuntime>> = OnceLock::new();

fn runtime() -> &'static Mutex<UpdateRuntime> {
    RUNTIME.get_or_init(|| Mutex::new(UpdateRuntime::default()))
}

fn with_runtime<T>(f: impl FnOnce(&mut UpdateRuntime) -> T) -> T {
    let mut guard = runtime().lock().unwrap_or_else(|p| p.into_inner());
    f(&mut guard)
}

fn set_download_state(next: DownloadState) {
    with_runtime(|r| r.state = next);
}

fn update_download_state(f: impl FnOnce(&mut DownloadState)) {
    with_runtime(|r| f(&mut r.state));
}

pub fn download_state() -> DownloadState {
    with_runtime(|r| r.state.clone())
}

pub fn download_state_json() -> String {
    serde_json::to_string(&download_state()).unwrap_or_else(|_| "{}".into())
}

pub fn dismiss_update() -> String {
    with_runtime(|r| {
        r.checked = None;
        r.state = DownloadState::default();
    });
    "ok".to_string()
}

fn build_update_client(proxy: &ProxySettings, timeout: Duration) -> Result<Client, String> {
    ensure_crypto_provider();
    let mode = proxy.mode.clone();
    let url = proxy.url.clone();
    let tls = tls_config()?;
    // Build on a fresh thread so reqwest's blocking client never inherits an ambient runtime.
    let joined = std::thread::Builder::new()
        .name("vitrine-update-http".into())
        .spawn(move || -> Result<Client, String> {
            let mut builder = Client::builder()
                .redirect(reqwest::redirect::Policy::limited(10))
                .connect_timeout(Duration::from_secs(15))
                .timeout(timeout)
                .pool_max_idle_per_host(2)
                .user_agent(format!("Vitrine/{} (updater)", env!("CARGO_PKG_VERSION")))
                .use_preconfigured_tls(tls);
            builder = match mode.as_str() {
                "direct" => builder.no_proxy(),
                "custom" => {
                    let p = reqwest::Proxy::all(&url).map_err(|e| format!("代理地址无效：{e}"))?;
                    builder.proxy(p)
                }
                _ => builder,
            };
            builder
                .build()
                .map_err(|e| format!("初始化更新 HTTP 客户端失败：{e}"))
        })
        .map_err(|e| format!("启动更新网络线程失败：{e}"))?;
    match joined.join() {
        Ok(result) => result,
        Err(_) => Err("更新网络线程异常退出".to_string()),
    }
}

fn read_limited_body(
    mut response: reqwest::blocking::Response,
    limit: u64,
) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    let mut handle = (&mut response).take(limit + 1);
    handle
        .read_to_end(&mut bytes)
        .map_err(|e| format!("读取响应失败：{e}"))?;
    if bytes.len() as u64 > limit {
        return Err("响应内容超过大小上限".to_string());
    }
    Ok(bytes)
}

fn fetch_text(client: &Client, url: &str, limit: u64) -> Result<Vec<u8>, String> {
    let response = client
        .get(url)
        .send()
        .map_err(|e| format!("请求失败：{e}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("HTTP {}", status.as_u16()));
    }
    read_limited_body(response, limit)
}

fn fetch_signed_manifest_from(
    client: &Client,
    manifest_url: &str,
    public_key_b64: &str,
) -> Result<ReleaseManifest, String> {
    let mut manifest_url = manifest_url.to_string();
    let mut signature_url = format!("{manifest_url}.sig");
    if manifest_url.ends_with("latest.json") {
        signature_url = format!("{manifest_url}.sig");
    } else {
        manifest_url = format!("{manifest_url}/latest.json");
        signature_url = format!("{manifest_url}.sig");
    }
    let manifest_bytes = fetch_text(client, &manifest_url, MAX_MANIFEST_BYTES)?;
    let sig_bytes = fetch_text(client, &signature_url, 4096)?;
    let signature =
        String::from_utf8(sig_bytes).map_err(|_| "更新清单签名不是有效文本".to_string())?;
    parse_signed_manifest(&manifest_bytes, &signature, public_key_b64)
}

fn fetch_signed_manifest(public_key_b64: &str) -> Result<ReleaseManifest, String> {
    let proxy = host().proxy_settings();
    let client = build_update_client(&proxy, Duration::from_secs(45))?;
    let primary = fetch_signed_manifest_from(&client, PRIMARY_MANIFEST_URL, public_key_b64);
    match primary {
        Ok(manifest) => Ok(manifest),
        Err(primary_err) => {
            match fetch_signed_manifest_from(&client, MIRROR_MANIFEST_URL, public_key_b64) {
                Ok(manifest) => Ok(manifest),
                Err(mirror_err) => Err(format!(
                    "检查更新失败：GitHub Releases {primary_err}；官网镜像 {mirror_err}"
                )),
            }
        }
    }
}

/// Checks the signed manifest for the current install mode. Returns `None` when already up to
/// date. Only the setup / msix modes use this backend from the UI (portable and Android are
/// served by `nsh/updater`), but the function works for any Windows mode for diagnostics.
pub fn check_for_update() -> Result<Option<UpdateDescriptor>, String> {
    let info = current_install_info();
    let mode = mode_from_id(&info.mode).unwrap_or(InstallMode::Dev);
    if mode == InstallMode::Dev {
        return Err("开发运行不支持应用内更新，请前往发布页下载安装包。".to_string());
    }
    let manifest = fetch_signed_manifest(PUBLIC_KEY_B64)?;
    let current = current_version();
    if !is_newer_version(&manifest.version, &current) {
        with_runtime(|r| {
            r.checked = None;
            r.state = DownloadState::default();
        });
        return Ok(None);
    }
    let platform = if mode == InstallMode::AndroidApk {
        "android"
    } else {
        "windows"
    };
    let selected = select_asset(&manifest, platform, mode);
    let (can_install, url, asset_name, asset_size, reason) = match &selected {
        Some(chosen) => (
            true,
            chosen.asset.url.clone(),
            chosen.filename.clone(),
            chosen.asset.size,
            None,
        ),
        None => (
            false,
            RELEASE_PAGE_URL.to_string(),
            String::new(),
            None,
            Some(format!(
                "更新清单尚未提供「{}」安装方式的更新包，请前往发布页手动下载。",
                mode.label()
            )),
        ),
    };
    let descriptor = UpdateDescriptor {
        version: manifest.version.clone(),
        notes: manifest.notes.clone(),
        url,
        can_install,
        shell: true,
        strategy: mode.strategy().to_string(),
        asset_name,
        asset_size,
        fallback_url: RELEASE_PAGE_URL.to_string(),
        reason,
    };
    let selected_for_install = if can_install { selected } else { None };
    let checked_descriptor = descriptor.clone();
    with_runtime(|r| {
        r.checked = Some(CheckedUpdate {
            mode,
            descriptor: checked_descriptor,
            selected: selected_for_install,
        });
        r.state = DownloadState {
            phase: "idle".into(),
            version: descriptor.version.clone(),
            ..DownloadState::default()
        };
    });
    Ok(Some(descriptor))
}

pub fn mode_from_id(id: &str) -> Option<InstallMode> {
    match id {
        "setup" => Some(InstallMode::Setup),
        "portable" => Some(InstallMode::Portable),
        "msix" => Some(InstallMode::Msix),
        "android-apk" => Some(InstallMode::AndroidApk),
        "dev" => Some(InstallMode::Dev),
        _ => None,
    }
}

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(|e| format!("读取文件失败：{e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; DOWNLOAD_BUFFER_BYTES];
    loop {
        let read = file
            .read(&mut buf)
            .map_err(|e| format!("读取文件失败：{e}"))?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }
    Ok(hex_lower(&hasher.finalize()))
}

fn hex_lower(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write as _;
        let _ = write!(&mut out, "{byte:02x}");
    }
    out
}

fn updates_dir(version: &str) -> PathBuf {
    host()
        .root
        .join("cache")
        .join("updates")
        .join(format!("v{}", sanitize_component(version)))
}

fn sanitize_component(value: &str) -> String {
    value
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+') {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn install_error_text(code: &str, message: impl Into<String>) -> String {
    let message = message.into();
    serde_json::json!({ "code": code, "message": message }).to_string()
}

fn set_download_error(message: &str) {
    update_download_state(|s| {
        s.phase = "error".into();
        s.error = message.to_string();
    });
}

/// Downloads the asset selected by the last `check_for_update` call, verifies its SHA-256 and
/// leaves it staged for `install_update`.
pub fn download_update() -> Result<DownloadState, String> {
    let (mode, version, selected) = with_runtime(|r| match &r.checked {
        Some(checked) if checked.descriptor.can_install => checked
            .selected
            .clone()
            .map(|asset| (checked.mode, checked.descriptor.version.clone(), asset))
            .ok_or_else(|| {
                install_error_text(
                    "ERR_UPDATE_ASSET_MISSING",
                    "当前更新没有可下载的安装包，请重新检查更新或前往发布页下载。",
                )
            }),
        Some(checked) => Err(install_error_text(
            "ERR_UPDATE_ASSET_MISSING",
            checked
                .descriptor
                .reason
                .clone()
                .unwrap_or_else(|| "当前更新没有可下载的安装包。".into()),
        )),
        None => Err(install_error_text(
            "ERR_UPDATE_NOT_CHECKED",
            "尚未检查更新，请先检查更新。",
        )),
    })?;

    let info = current_install_info();
    if info.custom_backend && info.mode != mode.id() {
        return Err(install_error_text(
            "ERR_UPDATE_MODE_CHANGED",
            "安装方式已变化，请重新检查更新。",
        ));
    }

    let dir = updates_dir(&version);
    let dest = dir.join(&selected.filename);
    let expected_sha = selected.asset.sha256.to_ascii_lowercase();

    if dest.is_file()
        && let Ok(existing_sha) = sha256_file(&dest)
        && existing_sha == expected_sha
    {
        let size = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
        let state = DownloadState {
            phase: "ready".into(),
            version: version.clone(),
            received: size,
            total: size,
            progress: 100.0,
            filename: selected.filename.clone(),
            path: dest.to_string_lossy().to_string(),
            error: String::new(),
        };
        set_download_state(state.clone());
        return Ok(state);
    }

    let total = selected.asset.size.unwrap_or(0);
    set_download_state(DownloadState {
        phase: "downloading".into(),
        version: version.clone(),
        received: 0,
        total,
        progress: 0.0,
        filename: selected.filename.clone(),
        path: String::new(),
        error: String::new(),
    });

    let result = (|| -> Result<DownloadState, String> {
        if !is_trusted_asset_url(&selected.asset.url) {
            return Err("更新包下载地址不受信任。".to_string());
        }
        fs::create_dir_all(&dir).map_err(|e| format!("创建更新缓存目录失败：{e}"))?;
        let partial = dest.with_extension(format!(
            "{}.partial",
            dest.extension().and_then(|e| e.to_str()).unwrap_or("bin")
        ));
        let _ = fs::remove_file(&partial);

        let proxy = host().proxy_settings();
        let client = build_update_client(&proxy, Duration::from_secs(1800))?;
        let mut response = client
            .get(&selected.asset.url)
            .send()
            .map_err(|e| format!("下载更新包失败：{e}"))?;
        let status = response.status();
        if !status.is_success() {
            return Err(format!("下载更新包失败：HTTP {}", status.as_u16()));
        }
        let content_total = response.content_length().filter(|n| *n > 0);
        let total_bytes = content_total.or(selected.asset.size);
        if let Some(total) = total_bytes {
            update_download_state(|s| s.total = total);
        }

        let mut file =
            fs::File::create(&partial).map_err(|e| format!("创建更新包文件失败：{e}"))?;
        let mut hasher = Sha256::new();
        let mut received: u64 = 0;
        let mut last_report = Instant::now();
        let mut buf = vec![0u8; DOWNLOAD_BUFFER_BYTES];
        loop {
            let read = response
                .read(&mut buf)
                .map_err(|e| format!("读取更新包数据失败：{e}"))?;
            if read == 0 {
                break;
            }
            file.write_all(&buf[..read])
                .map_err(|e| format!("写入更新包失败：{e}"))?;
            hasher.update(&buf[..read]);
            received += read as u64;
            let report_now = last_report.elapsed() >= Duration::from_millis(120);
            if report_now || total_bytes.is_some_and(|total| received >= total) {
                last_report = Instant::now();
                update_download_state(|s| {
                    s.received = received;
                    s.total = total_bytes.unwrap_or(0);
                    s.progress = total_bytes
                        .filter(|total| *total > 0)
                        .map(|total| ((received as f64 / total as f64) * 100.0).clamp(0.0, 100.0))
                        .unwrap_or(0.0);
                });
            }
        }
        file.flush().map_err(|e| format!("写入更新包失败：{e}"))?;
        drop(file);

        let actual_sha = hex_lower(&hasher.finalize());
        if actual_sha != expected_sha {
            let _ = fs::remove_file(&partial);
            return Err(format!(
                "更新包 SHA-256 校验失败（期望 {expected_sha}，实际 {actual_sha}）。"
            ));
        }
        if let Some(expected_size) = selected.asset.size
            && expected_size > 0
            && received != expected_size
        {
            let _ = fs::remove_file(&partial);
            return Err(format!(
                "更新包大小校验失败（期望 {expected_size} 字节，实际 {received} 字节）。"
            ));
        }
        fs::rename(&partial, &dest).map_err(|e| format!("保存更新包失败：{e}"))?;
        let state = DownloadState {
            phase: "ready".into(),
            version: version.clone(),
            received,
            total: received,
            progress: 100.0,
            filename: selected.filename.clone(),
            path: dest.to_string_lossy().to_string(),
            error: String::new(),
        };
        set_download_state(state.clone());
        Ok(state)
    })();

    if let Err(message) = &result {
        set_download_error(message);
        return Err(install_error_text("ERR_UPDATE_DOWNLOAD", message));
    }
    result.map_err(|message| install_error_text("ERR_UPDATE_DOWNLOAD", message))
}

// ---------------------------------------------------------------------------
// Applying the staged update
// ---------------------------------------------------------------------------

pub fn ps_single(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

/// Silent Inno Setup upgrade helper. Waits for the old Vitrine process to exit, runs setup.exe
/// with `/DIR=<current exe dir>` (quoted for paths with spaces), writes a JSON status file and
/// relaunches Vitrine from the installed directory.
pub fn build_setup_script(
    setup_exe: &Path,
    old_pid: u32,
    restart_exe: &Path,
    dir_override: Option<&Path>,
    done_path: &Path,
) -> String {
    let setup = ps_single(&setup_exe.to_string_lossy());
    let restart = ps_single(&restart_exe.to_string_lossy());
    let done = ps_single(&done_path.to_string_lossy());
    let dir_lit = dir_override
        .map(|d| ps_single(&d.to_string_lossy()))
        .unwrap_or_else(|| "''".to_string());
    format!(
        r#"$ErrorActionPreference = 'Stop'
$SetupExe = {setup}
$OldPid = {old_pid}
$RestartExe = {restart}
$DonePath = {done}
$DirOverride = {dir_lit}
function Write-Done($ok, $message) {{
    $obj = @{{ ok = [bool]$ok; message = [string]$message; at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }}
    $obj | ConvertTo-Json -Compress | Set-Content -LiteralPath $DonePath -Encoding UTF8
}}
try {{
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {{
        $p = Get-Process -Id $OldPid -ErrorAction SilentlyContinue
        if (-not $p) {{ break }}
        Start-Sleep -Milliseconds 200
    }}
    Start-Sleep -Milliseconds 500
    $args = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS')
    if ($DirOverride -and $DirOverride.Trim().Length -gt 0) {{
        $trimmed = $DirOverride.TrimEnd('\')
        $args += ('/DIR="' + $trimmed + '"')
    }}
    $proc = Start-Process -FilePath $SetupExe -ArgumentList $args -PassThru
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) {{
        Write-Done $false ("安装程序静默升级退出码: " + $proc.ExitCode)
        exit $proc.ExitCode
    }}
    Write-Done $true "安装程序静默升级完成"
    $targetExe = $RestartExe
    if ($DirOverride -and (Test-Path -LiteralPath (Join-Path $DirOverride 'Vitrine.exe'))) {{
        $targetExe = Join-Path $DirOverride 'Vitrine.exe'
    }}
    Start-Process -FilePath $targetExe -WorkingDirectory (Split-Path -Parent $targetExe)
    exit 0
}} catch {{
    Write-Done $false ("安装程序升级异常: " + $_.Exception.Message)
    exit 2
}}
"#,
    )
}

fn write_script_utf8_bom(path: &Path, script: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建脚本目录失败：{e}"))?;
    }
    let mut bytes = Vec::with_capacity(script.len() + 3);
    bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    bytes.extend_from_slice(script.as_bytes());
    fs::write(path, bytes).map_err(|e| format!("写入更新脚本失败：{e}"))?;
    Ok(())
}

fn run_hidden_powershell(script_path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let sysroot = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let ps_exe = format!(r"{sysroot}\System32\WindowsPowerShell\v1.0\powershell.exe");
        let ps_exe = if Path::new(&ps_exe).is_file() {
            ps_exe
        } else {
            "powershell.exe".to_string()
        };
        let builtin_mods = format!(r"{sysroot}\System32\WindowsPowerShell\v1.0\Modules");
        let mut mods = builtin_mods;
        if let Ok(pf) = std::env::var("ProgramFiles") {
            mods.push(';');
            mods.push_str(&format!(r"{pf}\WindowsPowerShell\Modules"));
        }
        if let Ok(existing) = std::env::var("PSModulePath")
            && !existing.trim().is_empty()
        {
            mods.push(';');
            mods.push_str(&existing);
        }
        std::process::Command::new(&ps_exe)
            .env("PSModulePath", mods)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-WindowStyle",
                "Hidden",
            ])
            .arg("-File")
            .arg(script_path)
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("启动安装程序脚本失败：{e}"))
    }
    #[cfg(not(windows))]
    {
        let _ = script_path;
        Err("安装程序升级仅支持 Windows".to_string())
    }
}

#[cfg(windows)]
fn msix_error_text(err: &windows::core::Error) -> String {
    let code = err.code().0 as u32;
    let msg = err.message();
    if msg.trim().is_empty() {
        format!("HRESULT 0x{code:08X}")
    } else {
        format!("{msg} (HRESULT 0x{code:08X})")
    }
}

pub fn path_to_file_uri(path: &Path) -> String {
    fn encode(s: &str) -> String {
        let mut out = String::with_capacity(s.len() + 16);
        for &b in s.as_bytes() {
            if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~' | b'/' | b':') {
                out.push(b as char);
            } else {
                use std::fmt::Write as _;
                let _ = write!(&mut out, "%{b:02X}");
            }
        }
        out
    }
    let normalized = path.to_string_lossy().replace('\\', "/");
    let normalized = if let Some(rest) = normalized.strip_prefix("//?/") {
        if rest
            .get(..4)
            .is_some_and(|p| p.eq_ignore_ascii_case("UNC/"))
        {
            format!("//{}", &rest[4..])
        } else {
            rest.to_string()
        }
    } else {
        normalized
    };
    if let Some(rest) = normalized.strip_prefix("//") {
        let (host, tail) = rest.split_once('/').unwrap_or((rest, ""));
        return format!("file://{}/{}", encode(host), encode(tail));
    }
    let stripped = normalized.strip_prefix('/').unwrap_or(&normalized);
    format!("file:///{}", encode(stripped))
}

#[cfg(windows)]
fn package_family_name() -> Option<String> {
    use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName;
    use windows::core::PWSTR;
    unsafe {
        let mut len: u32 = 0;
        let err = GetCurrentPackageFamilyName(&mut len, None);
        if err.0 != 122 || len == 0 {
            return None;
        }
        let mut buf = vec![0u16; len as usize];
        let err = GetCurrentPackageFamilyName(&mut len, Some(PWSTR(buf.as_mut_ptr())));
        if err.0 != 0 {
            return None;
        }
        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16(&buf[..end]).ok()
    }
}

#[cfg(windows)]
fn apply_msix_package_update(msix_path: &Path) -> Result<(), String> {
    use windows::Foundation::Uri;
    use windows::Management::Deployment::{AddPackageOptions, PackageManager};
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
    use windows::Win32::System::Recovery::{
        REGISTER_APPLICATION_RESTART_FLAGS, RegisterApplicationRestart,
    };
    use windows::core::{HSTRING, PCWSTR};
    use windows_future::AsyncStatus;

    let meta = fs::metadata(msix_path).map_err(|e| format!("更新包不存在或不可读：{e}"))?;
    if meta.len() == 0 {
        return Err("MSIX 更新包为空，已拒绝安装。".into());
    }
    let abs = fs::canonicalize(msix_path).map_err(|e| format!("解析更新包路径失败：{e}"))?;
    let uri_text = path_to_file_uri(&abs);

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    unsafe {
        let _ = RegisterApplicationRestart(PCWSTR::null(), REGISTER_APPLICATION_RESTART_FLAGS(0));
    }

    let uri = Uri::CreateUri(&HSTRING::from(uri_text.as_str()))
        .map_err(|e| format!("MSIX 更新包地址无效：{}", msix_error_text(&e)))?;
    let pm = PackageManager::new()
        .map_err(|e| format!("无法连接 Windows 包管理器：{}", msix_error_text(&e)))?;
    let opts = AddPackageOptions::new()
        .map_err(|e| format!("初始化 MSIX 安装选项失败：{}", msix_error_text(&e)))?;
    opts.SetForceTargetAppShutdown(true)
        .map_err(|e| format!("设置 MSIX 更新选项失败：{}", msix_error_text(&e)))?;
    let _ = opts.SetForceAppShutdown(true);
    let _ = opts.SetRetainFilesOnFailure(false);

    let op = pm
        .AddPackageByUriAsync(&uri, &opts)
        .map_err(|e| format!("启动 MSIX 更新失败：{}", msix_error_text(&e)))?;
    let timeout_ms = 120_000u64;
    let started = Instant::now();
    let final_status = loop {
        let status = op
            .Status()
            .map_err(|e| format!("查询 MSIX 更新状态失败：{}", msix_error_text(&e)))?;
        if status != AsyncStatus::Started {
            break status;
        }
        if started.elapsed() >= Duration::from_millis(timeout_ms) {
            return Err(format!(
                "MSIX 更新超时（{} 秒内 Windows 未完成部署）。请确认已退出其他 Vitrine 窗口后重试，或前往发布页手动下载安装。",
                timeout_ms / 1000
            ));
        }
        std::thread::sleep(Duration::from_millis(150));
    };
    let result = op
        .GetResults()
        .map_err(|e| format!("MSIX 更新被 Windows 拒绝：{}", msix_error_text(&e)))?;
    let err_text = result
        .ErrorText()
        .map(|s| s.to_string())
        .unwrap_or_default();
    let ext = result.ExtendedErrorCode().map(|hr| hr.0).unwrap_or(0);
    if ext < 0 || !err_text.trim().is_empty() {
        return Err(if !err_text.trim().is_empty() {
            format!("MSIX 更新失败：{}", err_text.trim())
        } else {
            format!("MSIX 更新失败（HRESULT 0x{:08X}）", ext as u32)
        });
    }
    let _ = final_status;
    Ok(())
}

#[cfg(not(windows))]
fn apply_msix_package_update(_msix_path: &Path) -> Result<(), String> {
    Err("MSIX 更新仅支持 Windows。".to_string())
}

#[cfg(windows)]
fn relaunch_current_package_after_update() -> bool {
    let Some(pfn) = package_family_name() else {
        return false;
    };
    let aumid = format!("shell:AppsFolder\\{pfn}!App");
    std::process::Command::new("explorer.exe")
        .arg(aumid)
        .spawn()
        .is_ok()
}

#[cfg(not(windows))]
fn relaunch_current_package_after_update() -> bool {
    false
}

/// Applies the staged update with the mechanism matching the current install mode. On success
/// the process exits so the helper / deployment can replace the binaries and relaunch Vitrine.
pub fn install_update() -> Result<String, String> {
    let (mode, selected, staged, state_phase) = with_runtime(|r| {
        let checked = r.checked.clone().ok_or_else(|| {
            install_error_text("ERR_UPDATE_NOT_CHECKED", "尚未检查更新，请先检查更新。")
        })?;
        let selected = checked.selected.clone().ok_or_else(|| {
            install_error_text(
                "ERR_UPDATE_ASSET_MISSING",
                checked
                    .descriptor
                    .reason
                    .clone()
                    .unwrap_or_else(|| "当前更新没有可安装的安装包。".into()),
            )
        })?;
        Ok::<_, String>((
            checked.mode,
            selected,
            r.state.path.clone(),
            r.state.phase.clone(),
        ))
    })?;
    if state_phase != "ready" || staged.is_empty() {
        return Err(install_error_text(
            "ERR_NSH_UPDATE_NOT_DOWNLOADED",
            "更新包尚未下载完成，请先下载更新。",
        ));
    }
    let staged_path = PathBuf::from(&staged);
    let actual_sha = sha256_file(&staged_path).map_err(|e| {
        install_error_text("ERR_UPDATE_VERIFY", format!("无法读取已下载更新包：{e}"))
    })?;
    if actual_sha != selected.asset.sha256.to_ascii_lowercase() {
        return Err(install_error_text(
            "ERR_UPDATE_VERIFY",
            "已下载更新包校验失败，请重新下载。",
        ));
    }
    let info = current_install_info();
    if info.mode != mode.id() {
        return Err(install_error_text(
            "ERR_UPDATE_MODE_CHANGED",
            "安装方式已变化，请重新检查更新。",
        ));
    }

    match mode {
        InstallMode::Setup => {
            #[cfg(windows)]
            {
                let exe = std::env::current_exe().map_err(|e| {
                    install_error_text("ERR_UPDATE_INSTALL", format!("无法定位当前程序：{e}"))
                })?;
                let exe_dir = exe
                    .parent()
                    .map(Path::to_path_buf)
                    .unwrap_or_else(|| PathBuf::from("."));
                let script_dir = staged_path.parent().unwrap_or(Path::new("."));
                let script_path = script_dir.join("apply-setup.ps1");
                let done_path = script_dir.join("setup-result.json");
                let script = build_setup_script(
                    &staged_path,
                    std::process::id(),
                    &exe,
                    Some(&exe_dir),
                    &done_path,
                );
                write_script_utf8_bom(&script_path, &script)?;
                update_download_state(|s| s.phase = "installing".into());
                run_hidden_powershell(&script_path)
                    .map_err(|e| install_error_text("ERR_UPDATE_INSTALL", e))?;
                std::thread::sleep(Duration::from_millis(450));
                std::process::exit(0);
            }
            #[cfg(not(windows))]
            {
                Err(install_error_text(
                    "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM",
                    "安装程序升级仅支持 Windows。",
                ))
            }
        }
        InstallMode::Msix => {
            #[cfg(windows)]
            {
                update_download_state(|s| s.phase = "installing".into());
                apply_msix_package_update(&staged_path)
                    .map_err(|e| install_error_text("ERR_UPDATE_INSTALL", e))?;
                std::thread::sleep(Duration::from_millis(1500));
                let _ = relaunch_current_package_after_update();
                std::thread::sleep(Duration::from_millis(500));
                std::process::exit(0);
            }
            #[cfg(not(windows))]
            {
                Err(install_error_text(
                    "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM",
                    "MSIX 更新仅支持 Windows。",
                ))
            }
        }
        other => Err(install_error_text(
            "ERR_UPDATE_MODE_UNSUPPORTED",
            format!("当前安装方式「{}」不使用内置更新器。", other.label()),
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::SigningKey;

    fn probe(platform: &str) -> InstallProbe {
        InstallProbe {
            platform: platform.into(),
            ..InstallProbe::default()
        }
    }

    fn signed_manifest(manifest: &ReleaseManifest, key: &SigningKey) -> (Vec<u8>, String) {
        let bytes = serde_json::to_vec(manifest).unwrap();
        let mut message = Vec::new();
        message.extend_from_slice(MANIFEST_SIGNATURE_CONTEXT);
        message.extend_from_slice(&bytes);
        let signature = ed25519_dalek::Signer::sign(key, &message);
        let sig_b64 = base64::engine::general_purpose::STANDARD.encode(signature.to_bytes());
        (bytes, sig_b64)
    }

    fn sample_manifest() -> ReleaseManifest {
        let asset = |url: &str, filename: &str| ReleaseAsset {
            url: url.into(),
            sha256: "a".repeat(64),
            size: Some(1234),
            filename: Some(filename.into()),
        };
        let mut variants = BTreeMap::new();
        variants.insert(
            WINDOWS_PLATFORM_KEY.to_string(),
            BTreeMap::from([
                (
                    "portable".to_string(),
                    asset(
                        "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-windows-x86_64.zip",
                        "Vitrine-0.8.0-windows-x86_64.zip",
                    ),
                ),
                (
                    "setup".to_string(),
                    asset(
                        "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-windows-x86_64-setup.exe",
                        "Vitrine-0.8.0-windows-x86_64-setup.exe",
                    ),
                ),
                (
                    "msix".to_string(),
                    asset(
                        "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-windows-x86_64.msix",
                        "Vitrine-0.8.0-windows-x86_64.msix",
                    ),
                ),
            ]),
        );
        ReleaseManifest {
            id: APP_ID.into(),
            version: "0.8.0".into(),
            notes: "## v0.8.0\n\n- 按安装方式自更新".into(),
            platforms: BTreeMap::from([
                (
                    "android-aarch64".into(),
                    asset(
                        "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-android-aarch64.apk",
                        "Vitrine-0.8.0-android-aarch64.apk",
                    ),
                ),
                (
                    WINDOWS_PLATFORM_KEY.into(),
                    asset(
                        "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-windows-x86_64.zip",
                        "Vitrine-0.8.0-windows-x86_64.zip",
                    ),
                ),
            ]),
            variants,
        }
    }

    #[test]
    fn detects_windows_install_modes() {
        let mut p = probe("windows");
        p.packaged_layout = true;
        assert_eq!(detect_install_mode(&p), InstallMode::Portable);

        let mut p = probe("windows");
        p.packaged_layout = true;
        p.is_msix = true;
        p.has_inno_uninstaller = true;
        assert_eq!(detect_install_mode(&p), InstallMode::Msix);

        let mut p = probe("windows");
        p.packaged_layout = true;
        p.has_inno_uninstaller = true;
        p.registry_matches = true;
        assert_eq!(detect_install_mode(&p), InstallMode::Setup);

        let mut p = probe("windows");
        p.packaged_layout = true;
        p.registry_matches = true;
        assert_eq!(detect_install_mode(&p), InstallMode::Setup);

        // portable.flag opts out even if an old uninstaller is present.
        let mut p = probe("windows");
        p.packaged_layout = true;
        p.has_portable_flag = true;
        p.has_inno_uninstaller = true;
        assert_eq!(detect_install_mode(&p), InstallMode::Portable);

        assert_eq!(detect_install_mode(&probe("windows")), InstallMode::Dev);
        assert_eq!(
            detect_install_mode(&probe("android")),
            InstallMode::AndroidApk
        );
        assert_eq!(detect_install_mode(&probe("linux")), InstallMode::Dev);
    }

    #[test]
    fn matches_only_inno_uninstaller_names() {
        for name in ["unins000.exe", "UNINS001.EXE", "unins12.exe"] {
            assert!(is_inno_uninstaller_name(name), "{name}");
        }
        for name in [
            "uninstall.exe",
            "unins.exe",
            "unins000.dat",
            "uninsabc.exe",
            "setup.exe",
        ] {
            assert!(!is_inno_uninstaller_name(name), "{name}");
        }
        let dir = tempfile::tempdir().unwrap();
        assert!(!dir_has_inno_uninstaller(dir.path()));
        fs::write(dir.path().join("unins000.exe"), b"").unwrap();
        assert!(dir_has_inno_uninstaller(dir.path()));
    }

    #[test]
    fn compares_registry_install_locations() {
        let dir = Path::new(r"C:\Users\demo\AppData\Local\Programs\Vitrine");
        assert!(registry_location_matches(
            dir,
            r"c:\users\demo\appdata\local\programs\vitrine\"
        ));
        assert!(registry_location_matches(
            dir,
            r"C:/Users/demo/AppData/Local/Programs/Vitrine"
        ));
        assert!(!registry_location_matches(dir, r"C:\Program Files\Vitrine"));
        assert!(!registry_location_matches(dir, ""));
    }

    #[test]
    fn plans_and_labels_cover_every_install_mode() {
        for mode in [
            InstallMode::Setup,
            InstallMode::Portable,
            InstallMode::Msix,
            InstallMode::AndroidApk,
            InstallMode::Dev,
        ] {
            let info = install_info_for("windows", mode);
            assert_eq!(info.mode, mode.id());
            assert_eq!(
                info.custom_backend,
                matches!(mode, InstallMode::Setup | InstallMode::Msix)
            );
            assert_eq!(info.supports_in_app, mode != InstallMode::Dev);
            assert_eq!(info.supports_install_on_quit, mode == InstallMode::Portable);
            assert!(!info.strategy.is_empty());
            if mode == InstallMode::Dev {
                assert!(info.manual_only_reason.is_some());
            }
        }
        assert_eq!(InstallMode::Setup.asset_key(), "setup");
        assert_eq!(InstallMode::Msix.asset_key(), "msix");
        assert_eq!(InstallMode::Portable.asset_key(), "portable");
        assert_eq!(InstallMode::AndroidApk.asset_key(), "apk");
    }

    #[test]
    fn setup_args_quote_directory_override() {
        let args = setup_installer_args(Some(Path::new(r"C:\Program Files\Vitrine\")));
        assert!(args.contains(&"/VERYSILENT".to_string()));
        assert!(args.contains(&"/SUPPRESSMSGBOXES".to_string()));
        assert!(args.contains(&"/NORESTART".to_string()));
        assert!(args.contains(&"/CLOSEAPPLICATIONS".to_string()));
        assert!(args.contains(&r#"/DIR="C:\Program Files\Vitrine""#.to_string()));
        assert!(
            !setup_installer_args(None)
                .iter()
                .any(|a| a.starts_with("/DIR="))
        );
    }

    #[test]
    fn selects_variant_asset_per_install_mode() {
        let manifest = sample_manifest();
        let setup = select_asset(&manifest, "windows", InstallMode::Setup).unwrap();
        assert!(setup.filename.ends_with("-setup.exe"));
        let msix = select_asset(&manifest, "windows", InstallMode::Msix).unwrap();
        assert!(msix.filename.ends_with(".msix"));
        let portable = select_asset(&manifest, "windows", InstallMode::Portable).unwrap();
        assert!(portable.filename.ends_with(".zip"));
        let android = select_asset(&manifest, "android", InstallMode::AndroidApk).unwrap();
        assert!(android.filename.ends_with(".apk"));
        assert!(select_asset(&manifest, "windows", InstallMode::Dev).is_none());
    }

    #[test]
    fn setup_and_msix_do_not_fall_back_to_portable_archive() {
        let mut manifest = sample_manifest();
        manifest.variants.clear();
        assert!(select_asset(&manifest, "windows", InstallMode::Setup).is_none());
        assert!(select_asset(&manifest, "windows", InstallMode::Msix).is_none());
        // Portable still works from the NSH-compatible platforms map.
        assert!(select_asset(&manifest, "windows", InstallMode::Portable).is_some());
    }

    #[test]
    fn rejects_unsafe_asset_urls_and_filenames() {
        let mut manifest = sample_manifest();
        for asset in manifest
            .variants
            .get_mut(WINDOWS_PLATFORM_KEY)
            .unwrap()
            .values_mut()
        {
            asset.url = "http://example.test/Vitrine.exe".into();
        }
        assert!(select_asset(&manifest, "windows", InstallMode::Setup).is_none());
        let mut manifest = sample_manifest();
        manifest
            .variants
            .get_mut(WINDOWS_PLATFORM_KEY)
            .unwrap()
            .get_mut("setup")
            .unwrap()
            .filename = Some("../evil.exe".into());
        manifest.variants.get_mut(WINDOWS_PLATFORM_KEY).unwrap().get_mut("setup").unwrap().url =
            "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-windows-x86_64-setup.exe".into();
        let selected = select_asset(&manifest, "windows", InstallMode::Setup).unwrap();
        assert_eq!(selected.filename, "Vitrine-0.8.0-windows-x86_64-setup.exe");
    }

    #[test]
    fn verifies_signed_manifest_and_rejects_tampering() {
        let key = SigningKey::from_bytes(&[7u8; 32]);
        let pubkey_b64 =
            base64::engine::general_purpose::STANDARD.encode(key.verifying_key().to_bytes());
        let manifest = sample_manifest();
        let (bytes, sig) = signed_manifest(&manifest, &key);
        let parsed = parse_signed_manifest(&bytes, &sig, &pubkey_b64).unwrap();
        assert_eq!(parsed.version, "0.8.0");
        assert_eq!(parsed.notes, manifest.notes);

        let mut tampered = bytes.clone();
        tampered.extend_from_slice(b" ");
        assert!(parse_signed_manifest(&tampered, &sig, &pubkey_b64).is_err());

        let mut wrong_id = manifest.clone();
        wrong_id.id = "io.github.tiramission.other".into();
        let (wrong_bytes, wrong_sig) = signed_manifest(&wrong_id, &key);
        assert!(parse_signed_manifest(&wrong_bytes, &wrong_sig, &pubkey_b64).is_err());
    }

    #[test]
    fn compares_semver_versions() {
        assert!(is_newer_version("0.8.0", "0.7.0"));
        assert!(is_newer_version("v0.7.1", "0.7.0"));
        assert!(is_newer_version("0.8.0", "0.8.0-rc.1"));
        assert!(is_newer_version("0.8.0-rc.2", "0.8.0-rc.1"));
        assert!(!is_newer_version("0.7.0", "0.7.0"));
        assert!(!is_newer_version("0.7.0", "0.7.1"));
        assert!(!is_newer_version("not-a-version", "0.7.0"));
    }

    #[test]
    fn builds_safe_setup_helper_script() {
        let script = build_setup_script(
            Path::new(r"C:\Users\a b\AppData\Local\Temp\Vitrine-0.8.0-setup.exe"),
            std::process::id(),
            Path::new(r"C:\Users\a b\AppData\Local\Programs\Vitrine\Vitrine.exe"),
            Some(Path::new(r"C:\Users\a b\AppData\Local\Programs\Vitrine")),
            Path::new(r"C:\Temp\setup-result.json"),
        );
        assert!(script.contains("/VERYSILENT"));
        assert!(script.contains("$DirOverride"));
        assert!(script.contains("/DIR=\"' + $trimmed + '\""));
        assert!(script.contains("Vitrine.exe"));
        assert!(script.contains("Write-Done"));
        assert!(script.contains("Start-Process -FilePath $targetExe"));
    }

    #[test]
    fn encodes_file_uris() {
        assert_eq!(
            path_to_file_uri(Path::new(r"C:\Program Files\Vitrine\Vitrine-0.8.0.msix")),
            "file:///C:/Program%20Files/Vitrine/Vitrine-0.8.0.msix"
        );
        assert_eq!(
            path_to_file_uri(Path::new(r"\\?\C:\Users\测试\a.msix")),
            "file:///C:/Users/%E6%B5%8B%E8%AF%95/a.msix"
        );
    }
}
