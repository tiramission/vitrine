// vitrine-native（Rust nshm）的类型化薄封装：解析 JSON 字符串、规整错误对象。
import { AppInfo, Downloads, Plugins, SettingsApi, Site, Updater } from "vitrine-native";
import type {
  CacheStats,
  Category,
  Diagnostics,
  DownloadInfo,
  DownloadOption,
  DownloadTask,
  InstallPreview,
  LogEntry,
  Page,
  PluginMeta,
  PostDetail,
  Settings,
  SiteError,
} from "./types";

/** 把 nshm 抛出的 Error（message 为 `{"code","message","retryAfterMs"}` JSON）或任意异常转为 `SiteError`。 */
export function parseError(error: unknown): SiteError {
  if (error && typeof error === "object" && typeof (error as SiteError).code === "string") {
    const e = error as SiteError;
    return { code: e.code, message: e.message ?? String(e.code), retryAfterMs: e.retryAfterMs };
  }
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<SiteError>;
    if (parsed && typeof parsed.code === "string") {
      return { code: parsed.code, message: parsed.message ?? raw, retryAfterMs: parsed.retryAfterMs };
    }
  } catch {
    // 不是 JSON：按普通文本处理。
  }
  return { code: "internal", message: raw };
}

function json<T>(text: string): T {
  return JSON.parse(text) as T;
}

// ---- 应用信息 ----------------------------------------------------------------

export const appVersion = (): string => AppInfo.version();
export const appRepoUrl = (): string => AppInfo.repoUrl();
export const appDataDir = (): string => AppInfo.dataDir();

// ---- 应用内自更新（按安装方式） ------------------------------------------------

/** 当前安装形态与更新策略（`vitrine-native` Updater.installInfo）。 */
export interface InstallInfo {
  platform: string;
  mode: string;
  modeLabel: string;
  strategy: string;
  supportsInApp: boolean;
  supportsInstallOnQuit: boolean;
  customBackend: boolean;
  manualOnlyReason: string | null;
}

/** setup / MSIX 自更新后端返回的更新描述（字段兼容 `nsh/updater` 的 AppUpdate）。 */
export interface CustomUpdate {
  version: string;
  notes: string;
  url: string;
  canInstall: boolean;
  shell: boolean;
  strategy: string;
  assetName: string;
  assetSize: number | null;
  fallbackUrl: string;
  reason: string | null;
}

/** setup / MSIX 自更新后端的下载进度。 */
export interface CustomUpdateProgress {
  phase: string;
  version: string;
  received: number;
  total: number;
  progress: number;
  filename: string;
  path: string;
  error: string;
}

export async function updaterInstallInfo(): Promise<InstallInfo> {
  return json<InstallInfo>(await Updater.installInfo());
}

export async function updaterCheck(): Promise<CustomUpdate | null> {
  const text = await Updater.check();
  if (!text || text === "null") return null;
  return json<CustomUpdate>(text);
}

export async function updaterDownload(): Promise<CustomUpdateProgress> {
  return json<CustomUpdateProgress>(await Updater.download());
}

export async function updaterProgress(): Promise<CustomUpdateProgress | null> {
  try {
    return json<CustomUpdateProgress>(await Updater.progress());
  } catch {
    return null;
  }
}

export async function updaterInstall(): Promise<void> {
  await Updater.install();
}

export function updaterDismiss(): void {
  try {
    Updater.dismiss();
  } catch {
    // 清理失败不影响界面回到初始状态。
  }
}

// ---- 站点与浏览 --------------------------------------------------------------

export async function getEnabledSites(): Promise<PluginMeta[]> {
  return json<PluginMeta[]>(await Site.enabledSites());
}

export async function getCategories(pluginId: string): Promise<Category[]> {
  return json<Category[]>(await Site.categories(pluginId));
}

export async function getPage(
  pluginId: string,
  cursor: string | null,
  limit: number,
  query: string | null,
  category: string | null,
  seenCursors: string[],
): Promise<Page> {
  return json<Page>(await Site.list(pluginId, cursor, limit, query, category, seenCursors));
}

export async function getPostDetail(pluginId: string, postId: string): Promise<PostDetail> {
  return json<PostDetail>(await Site.detail(pluginId, postId));
}

export async function unlockPost(pluginId: string, postId: string, password: string): Promise<PostDetail> {
  return json<PostDetail>(await Site.unlock(pluginId, postId, password));
}

export async function resolveDownload(pluginId: string, url: string): Promise<DownloadInfo> {
  return json<DownloadInfo>(await Site.resolveDownload(pluginId, url));
}

export async function cacheMedia(pluginId: string, url: string): Promise<string> {
  return await Site.cacheMedia(pluginId, url);
}

// ---- 插件管理 ----------------------------------------------------------------

export async function getPlugins(): Promise<PluginMeta[]> {
  return json<PluginMeta[]>(await Plugins.list());
}

export async function inspectPlugin(path: string): Promise<InstallPreview> {
  return json<InstallPreview>(await Plugins.inspect(path));
}

/** 确认安装 / 更新：凭检查阶段返回的 token 直接安装，不再重复传输字节或校验。 */
export async function installPluginPending(token: string): Promise<PluginMeta> {
  return json<PluginMeta>(await Plugins.installPending(token));
}

/** 丢弃待安装预览缓存（取消或关闭确认对话框时调用）。 */
export async function discardPluginPreview(token: string): Promise<string> {
  return await Plugins.discard(token);
}

/** 检查应用内选取的插件字节（Android 文件选择器），`name` 作为显示用文件名。 */
export async function inspectPluginBytes(name: string, bytes: Uint8Array): Promise<InstallPreview> {
  return json<InstallPreview>(await Plugins.inspectBytes(name, bytes));
}

export async function setPluginEnabled(id: string, enabled: boolean): Promise<PluginMeta> {
  return json<PluginMeta>(await Plugins.setEnabled(id, enabled));
}

export async function uninstallPlugin(id: string): Promise<string> {
  return await Plugins.uninstall(id);
}

export async function getPluginLogs(id: string): Promise<LogEntry[]> {
  return json<LogEntry[]>(await Plugins.logs(id));
}

export async function getPluginLogsText(id: string): Promise<string> {
  return await Plugins.logsText(id);
}

export async function clearPluginLogs(id: string): Promise<string> {
  return await Plugins.clearLogs(id);
}

export async function getPluginActiveDownloads(id: string): Promise<number> {
  return await Plugins.activeDownloads(id);
}

export async function openDataDir(): Promise<string> {
  return await Plugins.openDataDir();
}

// ---- 下载 --------------------------------------------------------------------

export async function listDownloads(): Promise<DownloadTask[]> {
  return json<DownloadTask[]>(await Downloads.list());
}

export async function activeDownloadCount(): Promise<number> {
  return await Downloads.activeCount();
}

export async function enqueueSingle(
  pluginId: string,
  postId: string | null,
  postTitle: string,
  index: number,
  url: string,
): Promise<DownloadTask> {
  return json<DownloadTask>(await Downloads.single(pluginId, postId, postTitle, index, url));
}

export async function enqueueAlbum(
  pluginId: string,
  postId: string | null,
  postTitle: string,
  urls: string[],
): Promise<DownloadTask> {
  return json<DownloadTask>(await Downloads.album(pluginId, postId, postTitle, urls));
}

export async function enqueueExternal(
  pluginId: string,
  postId: string | null,
  postTitle: string,
  option: DownloadOption,
): Promise<DownloadTask> {
  return json<DownloadTask>(await Downloads.external(pluginId, postId, postTitle, JSON.stringify(option)));
}

export async function cancelDownload(id: string): Promise<string> {
  return await Downloads.cancel(id);
}

export async function pauseDownload(id: string): Promise<string> {
  return await Downloads.pause(id);
}

/** 删除任务记录；`deleteFile` 为真时同时删除已完成任务保存的文件。返回 `file` / `missing` / `record`。 */
export async function removeDownload(id: string, deleteFile: boolean): Promise<string> {
  return await Downloads.remove(id, deleteFile);
}

export async function clearFinishedDownloads(): Promise<number> {
  return await Downloads.clearFinished();
}

export async function retryDownload(id: string): Promise<string> {
  return await Downloads.retry(id);
}

export async function openDownloadInFolder(id: string): Promise<string> {
  return await Downloads.openInFolder(id);
}

// ---- 设置与缓存 --------------------------------------------------------------

export async function getSettings(): Promise<Settings> {
  return json<Settings>(await SettingsApi.get());
}

export async function updateSettings(settings: Settings): Promise<Settings> {
  return json<Settings>(await SettingsApi.update(JSON.stringify(settings)));
}

export async function getCacheStats(): Promise<CacheStats> {
  return json<CacheStats>(await SettingsApi.cacheStats());
}

export async function clearMediaCache(): Promise<string> {
  return await SettingsApi.clearCache();
}

export async function openDownloadDir(): Promise<string> {
  return await SettingsApi.openDownloadDir();
}

export async function getDiagnostics(): Promise<Diagnostics> {
  return json<Diagnostics>(await SettingsApi.diagnostics());
}
