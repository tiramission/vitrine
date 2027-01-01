// 宿主 nshm（vitrine-native）返回的 JSON 数据结构与本应用的界面状态类型。

/** 宿主 / 插件统一错误对象（与 Rust `SiteErrorJson` 对应）。 */
export interface SiteError {
  code: string;
  message: string;
  retryAfterMs?: number;
}

export interface Features {
  search: boolean;
  categories: boolean;
  password: boolean;
  downloads: boolean;
}

export interface Category {
  id: string;
  name: string;
  kind: "section" | "category" | "tag" | string;
  parent?: string | null;
  count?: number | null;
}

export interface MediaItem {
  kind: "image" | "video" | string;
  url: string;
  thumb?: string | null;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  size?: number | null;
  caption?: string | null;
}

export interface DownloadOption {
  label: string;
  url: string;
  kind: "image" | "video" | "archive" | "other" | string;
  filename?: string | null;
  size?: number | null;
  password?: string | null;
}

export interface DownloadInfo {
  url: string;
  filename?: string | null;
  size?: number | null;
  password?: string | null;
}

export interface PostSummary {
  id: string;
  title: string;
  sourceUrl: string;
  date?: string | null;
  thumb?: string | null;
  excerpt?: string | null;
  categoryIds: string[];
  mediaKind?: "image" | "video" | string | null;
  mediaCount?: number | null;
  durationMs?: number | null;
  locked: boolean;
}

export interface PostLink {
  label: string;
  url: string;
}

export interface PostDetail {
  summary: PostSummary;
  content: string;
  media: MediaItem[];
  downloads: DownloadOption[];
  links: PostLink[];
}

export interface Page {
  items: PostSummary[];
  nextCursor?: string | null;
  total?: number | null;
}

export interface PluginMeta {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
  description: string;
  author?: string | null;
  homepage?: string | null;
  features: Features;
  fetchHosts: string[];
  mediaHosts: string[];
  mediaReferer?: string | null;
  tickIntervalMs?: number | null;
  enabled: boolean;
  installedAtMs: number;
  updatedAtMs: number;
  sizeBytes: number;
  sha256: string;
}

export interface InstallPreview {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
  description: string;
  author?: string | null;
  homepage?: string | null;
  features: Features;
  fetchHosts: string[];
  mediaHosts: string[];
  mediaReferer?: string | null;
  tickIntervalMs?: number | null;
  sizeBytes: number;
  sha256: string;
  existingVersion?: string | null;
  downgrade: boolean;
  changes: string[];
  path: string;
  /** 宿主缓存的待安装预览 token；确认安装时原样传回，避免重复读取与传输字节。 */
  token: string;
}

export interface DownloadTask {
  id: string;
  pluginId: string;
  pluginName: string;
  postId?: string | null;
  title: string;
  kind: "single" | "album" | "external" | string;
  status: "queued" | "running" | "paused" | "done" | "failed" | "cancelled" | string;
  progress: number;
  bytesDone: number;
  bytesTotal?: number | null;
  speedBps: number;
  filePath?: string | null;
  error?: string | null;
  password?: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LogEntry {
  tsMs: number;
  level: string;
  message: string;
}

export interface Settings {
  downloadDir: string;
  downloadConcurrency: number;
  proxyMode: "system" | "direct" | "custom" | string;
  proxyUrl: string;
  cacheLimitBytes: number;
  theme: "system" | "light" | "dark" | string;
}

export interface CacheStats {
  totalBytes: number;
  limitBytes: number;
  fileCount: number;
}

export interface Diagnostics {
  root: string;
  instances: number;
}

/** 侧栏站点上选中的分类筛选条件。 */
export interface ActiveFilter {
  id: string;
  name: string;
  kind: string;
}

/** 每个站点在会话内的浏览状态（切换站点再切回仍保留）。 */
export interface BrowseSession {
  category: ActiveFilter | null;
  query: string;
  items: PostSummary[];
  nextCursor: string | null;
  seenCursors: string[];
  total?: number | null;
  loadedOnce: boolean;
  /** 首屏加载中 / 翻页加载中 / 首屏或翻页失败。 */
  status: "idle" | "loading" | "loadingMore" | "ready" | "error";
  error: SiteError | null;
  moreError: SiteError | null;
  /** 每次重新查询（刷新、切分类、搜索）递增，用于丢弃过期响应。 */
  generation: number;
  /** 浏览列表的滚动位置，从详情返回时恢复。 */
  scrollY: number;
}
