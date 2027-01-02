// 媒体路径与播放错误处理（纯函数，便于测试）。

export interface MediaUriOptions {
  /** Android 应用包名（`appInfo().id`）；提供时优先走 nsh 打包运行时自带的 FilesProvider。 */
  androidAppId?: string | null;
  /** Android 本地文件地址方案：`content`（FilesProvider，默认）或 `file`（旧方案，作为回退）。 */
  androidScheme?: "content" | "file";
}

/**
 * 把宿主媒体缓存返回的本地路径转为播放器可用的地址。
 *
 * Android 的 `Video` 走 `MediaPlayer.setDataSource(Context, Uri)`。旧方案直接传 `file://`，
 * 在部分机型上会因文件 URI 权限/解析差异报 `media error`；nsh 打包运行时自带 `FilesProvider`
 * （authority `<package>.files`），其 `uriFor` 把绝对路径作为单个编码段拼进 `content://` URI，
 * 系统播放器通过 ContentResolver 读取更稳定。拿不到包名时仍退回 `file://`。
 * 其他平台原样返回（Windows 盘符不能被改写）。
 */
export function mediaFileUri(path: string, os: string, options: MediaUriOptions = {}): string {
  if (!path) return path;
  if (/^(?:[a-z][a-z0-9+.-]*):/i.test(path)) return path;
  if (os !== "android") return path;
  const normalized = path.replace(/\\/g, "/");
  const absolute = normalized.startsWith("/") ? normalized : `/${normalized}`;
  const appId = (options.androidAppId ?? "").trim();
  if (options.androidScheme !== "file" && appId) {
    // 与 FilesProvider.uriFor 一致：authority = <package>.files，整条绝对路径编码为单个路径段。
    return `content://${appId}.files/${encodeURIComponent(absolute)}`;
  }
  const encoded = absolute
    .split("/")
    .map((seg, i) => (i === 0 ? "" : encodeURIComponent(seg)))
    .join("/");
  return `file://${encoded}`;
}

/** 是否为 HLS / DASH 这类分片流媒体地址（不能当普通文件下载后本地播放）。 */
export function isStreamingVideoUrl(url: string | null | undefined): boolean {
  const raw = (url ?? "").trim();
  if (!raw) return false;
  const path = raw.split("#")[0].split("?")[0].toLowerCase();
  return /\.(m3u8|mpd)$/.test(path);
}

/** 是否可直接交给系统播放器的远端 HTTP(S) 地址。 */
export function isRemoteHttpUrl(url: string | null | undefined): boolean {
  return /^https?:\/\//i.test((url ?? "").trim());
}

/** 播放器的三种媒体来源：远端直连、Android content:// 本地文件、Android file:// 本地文件。 */
export type PlaybackSourceMode = "remote" | "content" | "file";

/**
 * 播放器首选播放源：
 * - 所有平台的 HTTP(S) HLS / DASH 流媒体都必须远端直连（宿主不能把清单当普通文件缓存）。
 * - Android 的普通 HTTP(S) 视频也优先交给系统播放器（原生支持重定向与 HLS），失败再回退本地缓存。
 * - 桌面普通 HTTP(S) 与本地路径视频优先宿主缓存，缓存失败或播放失败时再按回退策略处理。
 */
export function prefersRemotePlayback(os: string, url: string): boolean {
  if (!isRemoteHttpUrl(url)) return false;
  return isStreamingVideoUrl(url) || os === "android";
}

/** 首次选择播放源。 */
export function initialPlaybackMode(os: string, url: string): PlaybackSourceMode {
  return prefersRemotePlayback(os, url) ? "remote" : "content";
}

/**
 * 当前播放源失败后应尝试的下一个播放源；没有可用回退时返回 null（进入错误层）。
 *
 * - 流媒体（HLS / DASH）不存在本地缓存回退，任何平台失败都直接报错。
 * - Android 普通 HTTP(S)：`remote → content → file`；普通本地路径：`content → file`。
 * - 桌面普通 HTTP(S)：`content → remote`（缓存失败或本地文件解码失败均可回退远端直连）；
 *   普通本地路径失败后无回退。
 * - `attempted` 记录已经尝试过的来源，保证不会在两种来源之间循环。
 */
export function nextPlaybackFallback(
  os: string,
  url: string,
  failedMode: PlaybackSourceMode,
  attempted: readonly PlaybackSourceMode[],
  hasLocalPath: boolean,
): PlaybackSourceMode | null {
  const tried = new Set(attempted);
  const canTry = (mode: PlaybackSourceMode) => !tried.has(mode);
  const streaming = isStreamingVideoUrl(url);
  const remoteHttp = isRemoteHttpUrl(url);
  if (streaming || !remoteHttp) {
    // 本地路径在 Android 上 content:// 失败可再试 file://；流媒体没有本地回退。
    if (!streaming && failedMode === "content" && os === "android" && hasLocalPath && canTry("file")) {
      return "file";
    }
    return null;
  }
  if (failedMode === "remote") {
    return os === "android" && canTry("content") ? "content" : null;
  }
  if (failedMode === "content") {
    if (canTry("remote")) return "remote";
    if (os === "android" && hasLocalPath && canTry("file")) return "file";
    return null;
  }
  return null;
}

/** 把播放器的原始错误转成面向用户的中文说明。 */
export function videoErrorText(raw: string | null | undefined): string {
  const t = (raw ?? "").trim();
  if (!t) return "视频解码或播放失败";
  // Android MediaPlayer：`media error <what> (<extra>)`；旧版本/其他平台可能只有 `media error -2147483648`。
  const mediaErr = /^media error\s+(-?\d+)(?:\s*\(\s*(-?\d+)\s*\))?$/i.exec(t);
  if (mediaErr) {
    const extra = mediaErr[2] != null ? Number(mediaErr[2]) : null;
    if (extra === -1004) {
      return "视频播放失败：无法读取视频文件或网络连接中断，请重试。";
    }
    if (extra === -1007) {
      return "视频播放失败：视频文件损坏或封装格式异常，可重试或下载后用其他播放器打开。";
    }
    if (extra === -1010) {
      return "视频播放失败：当前设备的系统播放器无法解码这个视频（编码格式不受支持）。可重试、用浏览器打开，或下载后用其他播放器播放。";
    }
    if (extra === -110) {
      return "视频播放失败：加载视频超时，请检查网络后重试。";
    }
    return "视频播放失败：当前设备的系统播放器无法解码这个视频（编码或封装格式不受支持），可下载后用其他播放器打开。";
  }
  if (/^播放超时/.test(t)) {
    return "视频播放超时：长时间没有开始播放，可能是编码格式不受支持或文件读取异常。";
  }
  if (/mediaplayer|exoplayer|source error/i.test(t)) {
    return "视频播放失败：当前设备的系统播放器无法解码这个视频（编码或封装格式不受支持），可下载后用其他播放器打开。";
  }
  return `视频打开失败：${t}`;
}
