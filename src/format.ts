// 展示层格式化：字节、速度、时长、日期与错误文案。
import { appInfo, platform } from "nsh";
import { mediaFileUri } from "./media-path";
import type { SiteError } from "./types";

/**
 * 把宿主媒体缓存返回的本地路径转为播放器可用的地址。
 * Android 默认生成 FilesProvider 的 `content://` URI，`mode="file"` 时退回 `file://`（播放失败自动回退用）；
 * 桌面端保持宿主传入的路径不变。
 */
export function playableMediaSrc(path: string, mode: "content" | "file" = "content"): string {
  const os = platform.os;
  const appId = os === "android" ? appInfo().id : null;
  return mediaFileUri(path, os, { androidAppId: appId, androidScheme: mode });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function formatSpeed(bytesPerSecond: number | null | undefined): string {
  if (!bytesPerSecond || bytesPerSecond <= 0) return "";
  return `${formatBytes(bytesPerSecond)}/s`;
}

/** 把毫秒转为 `m:ss` 或 `h:mm:ss`。 */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !isFinite(ms) || ms < 0) return "";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => (n < 10 ? `0${n}` : String(n));
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** 视频角标：少于 1 分钟显示秒，否则 m:ss。 */
export function formatBadgeDuration(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)} 秒`;
  return formatDuration(ms);
}

/** 把毫秒时间戳格式化为 `YYYY-MM-DD`。 */
export function formatTimestamp(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const two = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** 把 `YYYY-MM-DD` 或 ISO 字符串缩短为日期文本（无法识别时原样返回）。 */
export function formatDateText(date: string | null | undefined): string {
  if (!date) return "";
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(date);
  return m ? m[1] : date;
}

export function formatClock(tsMs: number): string {
  if (!tsMs) return "";
  const d = new Date(tsMs);
  const two = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

export function formatRetryWait(ms: number): string {
  const secs = Math.max(1, Math.ceil(ms / 1000));
  if (secs < 60) return `${secs} 秒`;
  const mins = Math.ceil(secs / 60);
  return `${mins} 分钟`;
}

/** 错误码 → 面向用户的中文说明（插件自身的 message 仍会一并显示）。 */
export function describeErrorCode(code: string): string {
  switch (code) {
    case "network":
      return "网络请求失败，请检查网络或代理设置";
    case "timeout":
      return "操作超时，插件没有在限定时间内完成";
    case "forbidden":
      return "密码错误或无权访问";
    case "not-found":
      return "内容不存在";
    case "password-required":
      return "该帖子需要密码才能查看";
    case "auth-required":
      return "该站点需要登录，当前插件无法访问";
    case "rate-limited":
      return "请求过于频繁，站点限制了访问速度";
    case "unsupported":
      return "当前插件不支持该操作";
    case "too-large":
      return "内容过大，超出了限制";
    case "storage-full":
      return "插件存储配额已满";
    case "parse":
      return "页面解析失败，站点结构可能已变化";
    case "cancelled":
      return "操作已取消";
    case "api-version":
      return "插件接口版本不受支持";
    case "manifest":
      return "插件清单不合法";
    default:
      return "";
  }
}

/** 完整错误文案：通用说明 + 插件原文 + 限流等待建议。 */
export function errorText(error: SiteError): string {
  const base = describeErrorCode(error.code);
  const message = (error.message ?? "").trim();
  let text: string;
  if (base && message && message !== base) text = `${base}：${message}`;
  else if (message) text = message;
  else text = base || "发生未知错误";
  if (error.code === "rate-limited" && error.retryAfterMs && error.retryAfterMs > 0) {
    text += `（建议等待约 ${formatRetryWait(error.retryAfterMs)}后重试）`;
  }
  return text;
}

/** 空搜索词转为 null（宿主把 null 当作“无搜索”）。 */
export function normalizeQuery(query: string): string | null {
  const q = query.trim();
  return q.length > 0 ? q : null;
}

/** 是否为用于灯箱的图片媒体。 */
export function isImage(item: { kind: string }): boolean {
  return item.kind !== "video";
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
