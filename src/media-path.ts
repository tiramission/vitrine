// 媒体路径与播放错误处理（纯函数，便于测试）。

/**
 * 把宿主媒体缓存返回的本地路径转为播放器可用的地址。
 * Android 的 `Video` 走 `Uri.parse(...)` + `MediaPlayer.setDataSource`，无 scheme 的绝对路径
 * 会被当成非文件 URI 导致 `media error -2147483648`；这里在 Android 上显式补 `file://`，
 * 并逐段编码路径（保留 `/`）。其他平台原样返回。
 */
export function mediaFileUri(path: string, os: string): string {
  if (!path) return path;
  if (/^(?:[a-z][a-z0-9+.-]*):/i.test(path)) return path;
  if (os !== "android") return path;
  const normalized = path.replace(/\\/g, "/");
  const absolute = normalized.startsWith("/") ? normalized : `/${normalized}`;
  const encoded = absolute
    .split("/")
    .map((seg, i) => (i === 0 ? "" : encodeURIComponent(seg)))
    .join("/");
  return `file://${encoded}`;
}

/** 把播放器的原始错误转成面向用户的中文说明。 */
export function videoErrorText(raw: string | null | undefined): string {
  const t = (raw ?? "").trim();
  if (!t) return "视频解码或播放失败";
  if (/^media error\s+-?\d+$/i.test(t) || /mediaplayer|exoplayer|source error/i.test(t)) {
    return "视频播放失败：当前设备的系统播放器无法解码这个视频（编码或封装格式不受支持），可下载后用其他播放器打开。";
  }
  return `视频打开失败：${t}`;
}
