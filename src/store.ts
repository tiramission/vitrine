// 应用状态与动作（TSX 侧）：页面状态、会话内的浏览状态、下载轮询、媒体缓存与 toast 通知。
// Rust 拥有插件、KV、缓存文件、下载任务与设置等跨页面状态；这里保存页面级状态并通过 nshm 读写宿主。
import { Clipboard, openUrl, setColorScheme } from "nsh";
import {
  activeDownloadCount,
  appDataDir,
  appRepoUrl,
  appVersion,
  cancelDownload,
  clearFinishedDownloads,
  clearMediaCache,
  enqueueAlbum,
  enqueueExternal,
  enqueueSingle,
  getCategories,
  getDiagnostics,
  getEnabledSites,
  getPage,
  getPluginLogs,
  getPluginLogsText,
  getPlugins,
  getPostDetail,
  getSettings,
  getCacheStats as readCacheStats,
  inspectPluginBytes as inspectPluginBytesApi,
  installPluginPending as installPluginPendingApi,
  discardPluginPreview as discardPluginPreviewApi,
  openDataDir,
  openDownloadDir,
  openDownloadInFolder,
  parseError,
  pauseDownload,
  removeDownload,
  retryDownload,
  setPluginEnabled,
  uninstallPlugin,
  unlockPost,
  updateSettings,
  cacheMedia,
  listDownloads,
  clearPluginLogs as clearLogsApi,
  inspectPlugin,
} from "./api";
import { errorText, formatDuration, normalizeQuery } from "./format";
import { toast } from "./ui/Toast";
import { startupUpdateCheck } from "./update";
import type {
  BrowseSession,
  CacheStats,
  Category,
  Diagnostics,
  DownloadOption,
  DownloadTask,
  InstallPreview,
  LogEntry,
  MediaItem,
  PluginMeta,
  PostDetail,
  PostSummary,
  Settings,
  SiteError,
} from "./types";
import { signal } from "nsh";

/** 每页帖子数量。 */
export const PAGE_SIZE = 15;

// ---------------------------------------------------------------------------
// 路由
// ---------------------------------------------------------------------------

export type Route =
  | { name: "browse" }
  | { name: "downloads" }
  | { name: "plugins" }
  | { name: "settings" }
  | { name: "gallery" };

const routeSig = signal<Route>({ name: "browse" });
export const route = () => routeSig();
/** 紧凑布局下侧栏抽屉是否展开（桌面常驻侧栏时始终为 false）。 */
const drawerOpenSig = signal(false);
export const drawerOpen = () => drawerOpenSig();
export function openDrawer() {
  drawerOpenSig.set(true);
}
export function closeDrawer() {
  drawerOpenSig.set(false);
}
/** 紧凑布局「筛选」底部弹层是否展开。 */
const filterSheetOpenSig = signal(false);
export const filterSheetOpen = () => filterSheetOpenSig();
export function openFilterSheet() {
  filterSheetOpenSig.set(true);
}
export function closeFilterSheet() {
  filterSheetOpenSig.set(false);
}
export function navigate(next: Route) {
  closeViewer();
  drawerOpenSig.set(false);
  filterSheetOpenSig.set(false);
  routeSig.set(next);
}

// ---------------------------------------------------------------------------
// 启动 / 全局
// ---------------------------------------------------------------------------

const bootingSig = signal(true);
const bootErrorSig = signal<SiteError | null>(null);
export const booting = () => bootingSig();
export const bootError = () => bootErrorSig();

export function applyTheme(theme: string) {
  if (theme === "light" || theme === "dark" || theme === "system") setColorScheme(theme);
}

// 应用信息（版本 / 仓库 / 数据目录）：启动时向宿主读取一次，供侧栏与设置页展示。
const appInfoSig = signal<{ version: string; repoUrl: string; dataDir: string }>({ version: "", repoUrl: "", dataDir: "" });
export const appVersionLabel = () => appInfoSig().version || "0.7.0";
export const appRepoUrlLabel = () => appInfoSig().repoUrl || "https://github.com/tiramission/vitrine";

let initialized = false;

/** 应用启动：读取设置并应用主题，加载插件与站点，启动下载轮询。失败可重试。 */
export async function initApp() {
  if (initialized) return;
  initialized = true;
  // 让出当前执行上下文：启动写在 effect 中触发，不能在 effect 的运行期内同步改信号。
  await Promise.resolve();
  bootingSig.set(true);
  bootErrorSig.set(null);
  try {
    const s = await getSettings();
    settingsSig.set(s);
    applyTheme(s.theme);
    try {
      const info = await Promise.all([appVersion(), appRepoUrl(), appDataDir()]);
      appInfoSig.set({ version: info[0] || "", repoUrl: info[1] || "", dataDir: info[2] || "" });
    } catch {
      // 读取应用信息失败不影响启动：界面使用默认值。
    }
    await refreshPlugins();
    await refreshSites();
    await pollDownloads(true);
    startDownloadPolling();
    bootingSig.set(false);
    // 启动后的静默更新检查：不阻塞界面，发现新版本时在侧栏给出提示。
    startupUpdateCheck();
  } catch (e) {
    bootErrorSig.set(parseError(e));
    bootingSig.set(false);
    initialized = false;
  }
}

// ---------------------------------------------------------------------------
// 站点、分类与浏览会话
// ---------------------------------------------------------------------------

const sitesSig = signal<PluginMeta[]>([]);
const activeSiteIdSig = signal<string | null>(null);
const expandedSitesSig = signal<Record<string, boolean>>({});
const categoriesSig = signal<Record<string, CategoryState>>({});
const sessionsSig = signal<Record<string, BrowseSession>>({});
const searchDraftsSig = signal<Record<string, string>>({});
/** 每次需要把浏览列表滚回顶部时递增。 */
const browseScrollResetSig = signal(0);
/** 空画廊“安装插件…”按钮：跳转插件管理并请求打开文件选择器（递增序号）。 */
const installRequestSig = signal(0);

/** 最近打开过的图集（来自当前会话已加载列表，供浏览页「继续浏览」卡使用）。 */
export interface RecentPost {
  pluginId: string;
  post: PostSummary;
}
const recentPostsSig = signal<RecentPost[]>([]);
export const recentPosts = () => recentPostsSig();
function rememberRecentPost(pluginId: string, postId: string) {
  const sum = sessionsSig()[pluginId]?.items.find((p) => p.id === postId);
  if (!sum) return;
  recentPostsSig.update((list) => [{ pluginId, post: sum }, ...list.filter((r) => !(r.pluginId === pluginId && r.post.id === postId))].slice(0, 6));
}

export const installRequest = () => installRequestSig();
export function requestInstallFlow() {
  navigate({ name: "plugins" });
  installRequestSig.update((n) => n + 1);
}

export interface CategoryState {
  status: "idle" | "loading" | "ready" | "error";
  items: Category[];
  error: SiteError | null;
}

export function emptySession(): BrowseSession {
  return {
    category: null,
    query: "",
    items: [],
    nextCursor: null,
    seenCursors: [],
    total: null,
    loadedOnce: false,
    status: "idle",
    error: null,
    moreError: null,
    generation: 0,
    scrollY: 0,
  };
}

export const enabledSites = () => sitesSig();
export const activeSiteId = () => activeSiteIdSig();
export const expandedSites = () => expandedSitesSig();
export const categoryStates = () => categoriesSig();
export const browseSessions = () => sessionsSig();
export const browseScrollReset = () => browseScrollResetSig();

export function activeSite(): PluginMeta | null {
  const id = activeSiteIdSig();
  return sitesSig().find((s) => s.id === id) ?? null;
}

export function sessionFor(pluginId: string): BrowseSession {
  return sessionsSig()[pluginId] ?? emptySession();
}

export function categoryStateFor(pluginId: string): CategoryState {
  return categoriesSig()[pluginId] ?? { status: "idle", items: [], error: null };
}

export function searchDraftFor(pluginId: string): string {
  const d = searchDraftsSig()[pluginId];
  if (d !== undefined) return d;
  return sessionsSig()[pluginId]?.query ?? "";
}

function updateSession(pluginId: string, fn: (s: BrowseSession) => BrowseSession) {
  sessionsSig.update((all) => ({ ...all, [pluginId]: fn(all[pluginId] ?? emptySession()) }));
}

function updateCategoryState(pluginId: string, next: CategoryState) {
  categoriesSig.update((all) => ({ ...all, [pluginId]: next }));
}

/** 加载已启用站点；维持当前选中站点（被停用/卸载则回退到第一个站点）。 */
export async function refreshSites() {
  let list: PluginMeta[];
  try {
    list = await getEnabledSites();
  } catch (e) {
    toast.error("读取站点失败：" + errorText(parseError(e)));
    return;
  }
  sitesSig.set(list);
  const prev = activeSiteIdSig();
  const active = prev && list.some((s) => s.id === prev) ? prev : (list[0]?.id ?? null);
  if (active !== prev) activeSiteIdSig.set(active);
  if (active) {
    expandedSitesSig.update((e) => (e[active] ? e : { ...e, [active]: true }));
    ensureCategories(active);
    ensureSessionLoaded(active);
  }
  // 当前查看器 / 待打开帖子所属站点已不可用：回到浏览页。
  const v = viewerSig();
  if (v && !list.some((s) => s.id === v.pluginId)) closeViewer();
  const open = postOpenSig();
  if (open.pluginId && !list.some((s) => s.id === open.pluginId)) postOpenSig.set(emptyPostOpen());
}

/** 选中某个站点（侧栏点击）：展开分类并回到浏览页。 */
export function selectSite(pluginId: string) {
  activeSiteIdSig.set(pluginId);
  expandedSitesSig.update((e) => ({ ...e, [pluginId]: true }));
  if (routeSig().name !== "browse") routeSig.set({ name: "browse" });
  ensureCategories(pluginId);
  ensureSessionLoaded(pluginId);
}

export function toggleSiteExpanded(pluginId: string) {
  expandedSitesSig.update((e) => ({ ...e, [pluginId]: !e[pluginId] }));
  if (expandedSitesSig()[pluginId]) ensureCategories(pluginId);
}

/** 加载某站点的分类树（只加载一次；失败可重试）。 */
export async function ensureCategories(pluginId: string, force = false) {
  const meta = sitesSig().find((s) => s.id === pluginId);
  if (!meta) return;
  if (meta.features && meta.features.categories === false) {
    updateCategoryState(pluginId, { status: "ready", items: [], error: null });
    return;
  }
  const cur = categoryStateFor(pluginId);
  if (!force && (cur.status === "loading" || cur.status === "ready")) return;
  updateCategoryState(pluginId, { status: "loading", items: cur.items, error: null });
  try {
    const items = await getCategories(pluginId);
    if (!sitesSig().some((s) => s.id === pluginId)) return;
    updateCategoryState(pluginId, { status: "ready", items, error: null });
  } catch (e) {
    if (!sitesSig().some((s) => s.id === pluginId)) return;
    updateCategoryState(pluginId, { status: "error", items: [], error: parseError(e) });
  }
}

export function ensureSessionLoaded(pluginId: string) {
  const s = sessionsSig()[pluginId];
  if (!s || !s.loadedOnce) {
    if (s && s.status === "loading") return;
    void loadFirstPage(pluginId);
  }
}

/** 重新查询当前站点列表（刷新 / 切分类 / 搜索）：重置分页并回到第一页。 */
export async function loadFirstPage(pluginId: string) {
  if (!sitesSig().some((s) => s.id === pluginId)) return;
  const gen = (sessionsSig()[pluginId]?.generation ?? 0) + 1;
  updateSession(pluginId, (s) => ({
    ...s,
    generation: gen,
    status: "loading",
    error: null,
    moreError: null,
    loadedOnce: true,
  }));
  const current = sessionsSig()[pluginId] ?? emptySession();
  try {
    const page = await getPage(
      pluginId,
      null,
      PAGE_SIZE,
      normalizeQuery(current.query),
      current.category?.id ?? null,
      [],
    );
    if ((sessionsSig()[pluginId]?.generation ?? 0) !== gen) return;
    updateSession(pluginId, (s) => ({
      ...s,
      items: page.items,
      nextCursor: page.nextCursor ?? null,
      seenCursors: page.nextCursor ? [page.nextCursor] : [],
      total: page.total ?? null,
      status: "ready",
      error: null,
      moreError: null,
      scrollY: 0,
    }));
    browseScrollResetSig.update((n) => n + 1);
  } catch (e) {
    if ((sessionsSig()[pluginId]?.generation ?? 0) !== gen) return;
    updateSession(pluginId, (s) => ({
      ...s,
      items: [],
      nextCursor: null,
      seenCursors: [],
      total: null,
      status: "error",
      error: parseError(e),
    }));
  }
}

/** 加载下一页；并发与过期响应由 generation / status 保护。 */
export async function loadMore(pluginId: string) {
  const s = sessionFor(pluginId);
  if (s.status !== "ready" || !s.nextCursor) return;
  const gen = s.generation;
  const cursor = s.nextCursor;
  const seen = s.seenCursors;
  updateSession(pluginId, (cur) => ({ ...cur, status: "loadingMore", moreError: null }));
  try {
    const page = await getPage(
      pluginId,
      cursor,
      PAGE_SIZE,
      normalizeQuery(s.query),
      s.category?.id ?? null,
      seen,
    );
    const latest = sessionFor(pluginId);
    if (latest.generation !== gen) return;
    const known = new Set(latest.items.map((it) => it.id));
    const fresh = page.items.filter((it) => !known.has(it.id));
    updateSession(pluginId, (cur) => ({
      ...cur,
      items: [...cur.items, ...fresh],
      nextCursor: page.nextCursor ?? null,
      seenCursors: page.nextCursor ? [...cur.seenCursors, page.nextCursor] : cur.seenCursors,
      total: page.total ?? cur.total,
      status: "ready",
      moreError: null,
    }));
  } catch (e) {
    if (sessionFor(pluginId).generation !== gen) return;
    updateSession(pluginId, (cur) => ({ ...cur, status: "ready", moreError: parseError(e) }));
  }
}

/** 切换分类筛选（null 表示“全部”）。 */
export function selectCategory(pluginId: string, filter: { id: string; name: string; kind: string } | null) {
  activeSiteIdSig.set(pluginId);
  expandedSitesSig.update((e) => ({ ...e, [pluginId]: true }));
  updateSession(pluginId, (s) => ({ ...s, category: filter }));
  if (routeSig().name !== "browse") routeSig.set({ name: "browse" });
  void loadFirstPage(pluginId);
}

/** 更新搜索框文本（防抖提交由页面负责）。 */
export function setSearchDraft(pluginId: string, text: string) {
  searchDraftsSig.update((d) => ({ ...d, [pluginId]: text }));
}

/** 提交搜索：文本与已生效的查询相同时不重复请求。 */
export function commitSearch(pluginId: string) {
  const draft = (searchDraftsSig()[pluginId] ?? sessionFor(pluginId).query).trim();
  if (searchFor(pluginId) === draft) return;
  updateSession(pluginId, (s) => ({ ...s, query: draft }));
  void loadFirstPage(pluginId);
}

function searchFor(pluginId: string): string {
  return (sessionsSig()[pluginId]?.query ?? "").trim();
}

/** 清空搜索词与分类筛选并重新加载。 */
export function clearBrowseFilters(pluginId: string) {
  searchDraftsSig.update((d) => ({ ...d, [pluginId]: "" }));
  updateSession(pluginId, (s) => ({ ...s, query: "", category: null }));
  void loadFirstPage(pluginId);
}

export function refreshBrowse(pluginId: string) {
  void loadFirstPage(pluginId);
}

// 浏览列表的滚动位置：只做普通记录（不进入响应式状态，避免滚动时触发重渲染）。
const scrollPositions = new Map<string, number>();

export function rememberScroll(pluginId: string, y: number) {
  scrollPositions.set(pluginId, y);
}

export function scrollPositionFor(pluginId: string): number {
  return scrollPositions.get(pluginId) ?? 0;
}

// ---------------------------------------------------------------------------
// 打开帖子（直接进入查看器）与密码解锁
// ---------------------------------------------------------------------------

export interface PostOpenState {
  status: "idle" | "loading" | "error";
  pluginId: string | null;
  postId: string | null;
  postTitle: string;
  error: SiteError | null;
}

function emptyPostOpen(): PostOpenState {
  return { status: "idle", pluginId: null, postId: null, postTitle: "", error: null };
}

const postOpenSig = signal<PostOpenState>(emptyPostOpen());
export const postOpenState = () => postOpenSig();

export interface UnlockState {
  open: boolean;
  pluginId: string;
  postId: string;
  postTitle: string;
  error: SiteError | null;
  busy: boolean;
}

const unlockSig = signal<UnlockState>({ open: false, pluginId: "", postId: "", postTitle: "", error: null, busy: false });
export const unlockState = () => unlockSig();

let postOpenToken = 0;

/** 收到完整详情后：有媒体则直接进入查看器；没有媒体则以轻量错误提示兜底。 */
function presentPostDetail(pluginId: string, detail: PostDetail) {
  if (detail.media.length > 0) {
    postOpenSig.set(emptyPostOpen());
    openViewer(pluginId, detail.summary.id, detail.summary.title, detail.media, 0, {
      date: detail.summary.date ?? undefined,
      excerpt: detail.summary.excerpt ?? undefined,
      content: detail.content,
      sourceUrl: detail.summary.sourceUrl,
      detail,
    });
    return;
  }
  postOpenSig.set({
    status: "error",
    pluginId,
    postId: detail.summary.id,
    postTitle: detail.summary.title,
    error: { code: "empty-media", message: "该帖子没有可展示的媒体。" },
  });
}

/** 打开帖子：直接拉取详情并进入查看器；密码帖先弹出密码框，解锁后继续进入查看器。 */
export async function openPost(pluginId: string, postId: string, title?: string) {
  const token = ++postOpenToken;
  closeViewer();
  filterSheetOpenSig.set(false);
  drawerOpenSig.set(false);
  rememberRecentPost(pluginId, postId);
  postOpenSig.set({ status: "loading", pluginId, postId, postTitle: title ?? "", error: null });
  try {
    const data = await getPostDetail(pluginId, postId);
    if (token !== postOpenToken) return;
    presentPostDetail(pluginId, data);
  } catch (e) {
    if (token !== postOpenToken) return;
    const err = parseError(e);
    if (err.code === "password-required") {
      postOpenSig.set(emptyPostOpen());
      unlockSig.set({ open: true, pluginId, postId, postTitle: title ?? "", error: null, busy: false });
    } else {
      postOpenSig.set({ status: "error", pluginId, postId, postTitle: title ?? "", error: err });
    }
  }
}

export function retryPostOpen() {
  const st = postOpenSig();
  if (!st.pluginId || !st.postId) return;
  void openPost(st.pluginId, st.postId, st.postTitle);
}

/** 关闭打开中的提示（加载取消或错误关闭）；浏览列表保持原位。 */
export function closePostOpen() {
  postOpenToken++;
  postOpenSig.set(emptyPostOpen());
}

export function closeUnlock() {
  unlockSig.update((u) => ({ ...u, open: false, busy: false, error: null }));
}

/** 提交密码解锁；成功后直接打开查看器展示解锁后的媒体。 */
export async function submitUnlock(password: string) {
  const u = unlockSig();
  if (!u.open) return;
  unlockSig.set({ ...u, busy: true, error: null });
  try {
    const data = await unlockPost(u.pluginId, u.postId, password);
    const cur = unlockSig();
    // 用户可能在请求期间取消 / 关闭了密码对话框：忽略过期的解锁结果。
    if (!cur.open || cur.pluginId !== u.pluginId || cur.postId !== u.postId) return;
    postOpenToken++;
    unlockSig.update((s) => ({ ...s, open: false, busy: false, error: null }));
    toast.success("已解锁");
    presentPostDetail(u.pluginId, data);
  } catch (e) {
    const cur = unlockSig();
    if (!cur.open || cur.pluginId !== u.pluginId || cur.postId !== u.postId) return;
    unlockSig.update((s) => ({ ...s, busy: false, error: parseError(e) }));
  }
}

// ---------------------------------------------------------------------------
// 图片 / 视频查看器（灯箱）
// ---------------------------------------------------------------------------

export interface ViewerMeta {
  date?: string;
  excerpt?: string;
  content?: string;
  sourceUrl?: string;
  /** 完整帖子详情：供查看器信息面板与「更多」对话框展示下载项、链接与正文。 */
  detail?: PostDetail;
}

export interface ViewerState {
  pluginId: string;
  postId: string;
  title: string;
  items: MediaItem[];
  index: number;
  meta?: ViewerMeta;
}

const viewerSig = signal<ViewerState | null>(null);
export const viewerState = () => viewerSig();
/** 视频全屏状态：由查看器驱动，系统返回键先退出全屏再关闭查看器。 */
const viewerFullscreenSig = signal(false);
export const viewerFullscreen = () => viewerFullscreenSig();

export function setViewerFullscreen(on: boolean) {
  if (viewerFullscreenSig() !== on) viewerFullscreenSig.set(on);
}

export function openViewer(pluginId: string, postId: string, title: string, items: MediaItem[], index: number, meta?: ViewerMeta) {
  if (items.length === 0) return;
  setViewerFullscreen(false);
  viewerSig.set({ pluginId, postId, title, items, index: Math.max(0, Math.min(items.length - 1, index)), meta });
}

export function closeViewer() {
  setViewerFullscreen(false);
  if (viewerSig() !== null) viewerSig.set(null);
}

export function viewerMove(delta: number) {
  const v = viewerSig();
  if (!v || v.items.length === 0) return;
  const n = v.items.length;
  viewerSig.set({ ...v, index: (((v.index + delta) % n) + n) % n });
}

export function viewerJump(index: number) {
  const v = viewerSig();
  if (!v) return;
  const clamped = Math.max(0, Math.min(v.items.length - 1, index));
  viewerSig.set({ ...v, index: clamped });
}

// ---------------------------------------------------------------------------
// 媒体缓存（宿主下载并落盘后的本地路径）
// ---------------------------------------------------------------------------

export interface MediaEntry {
  status: "loading" | "ready" | "error";
  path?: string;
  error?: SiteError;
}

const mediaSig = signal<Record<string, MediaEntry>>({});
/** 清空缓存后递增，让所有 RemoteImage 重新取图。 */
const mediaEpochSig = signal(0);
export const mediaStates = () => mediaSig();
export const mediaEpoch = () => mediaEpochSig();

export function mediaKey(pluginId: string, url: string): string {
  return `${pluginId}\n${url}`;
}

/** 请求宿主把 URL 下载到媒体缓存并返回本地路径（已在缓存或正在加载则跳过）。 */
export async function ensureMedia(pluginId: string, url: string) {
  const key = mediaKey(pluginId, url);
  const cur = mediaSig()[key];
  if (cur && (cur.status === "loading" || cur.status === "ready")) return;
  // 让出当前执行上下文：本函数会从 RemoteImage 的 effect 里直接调用，不能在 effect 运行期内同步改信号。
  await Promise.resolve();
  const again = mediaSig()[key];
  if (again && (again.status === "loading" || again.status === "ready")) return;
  mediaSig.update((m) => ({ ...m, [key]: { status: "loading" } }));
  try {
    const path = await cacheMedia(pluginId, url);
    mediaSig.update((m) => ({ ...m, [key]: { status: "ready", path } }));
  } catch (e) {
    mediaSig.update((m) => ({ ...m, [key]: { status: "error", error: parseError(e) } }));
  }
}

export function retryMedia(pluginId: string, url: string) {
  const key = mediaKey(pluginId, url);
  mediaSig.update((m) => {
    const next = { ...m };
    delete next[key];
    return next;
  });
  void ensureMedia(pluginId, url);
}

/** 设置页清空媒体缓存后：丢弃本地路径映射，重新取图。 */
export function invalidateMediaCache() {
  mediaSig.set({});
  mediaEpochSig.update((n) => n + 1);
}

// ---------------------------------------------------------------------------
// 下载任务
// ---------------------------------------------------------------------------

const downloadsSig = signal<DownloadTask[]>([]);
const activeDownloadsSig = signal(0);
export const downloadTasks = () => downloadsSig();
export const activeDownloadCountSig = () => activeDownloadsSig();

let pollingTimer: ReturnType<typeof setInterval> | null = null;
let pollingBusy = false;

function notifyDownloadTransitions(prev: DownloadTask[], next: DownloadTask[]) {
  const before = new Map(prev.map((t) => [t.id, t.status]));
  for (const task of next) {
    const old = before.get(task.id);
    if (task.status === "done" && old !== "done") {
      const message = task.password
        ? `下载完成：${task.title}（解压密码：${task.password}）`
        : `下载完成：${task.title}`;
      toast.success(message, {
        action: task.password
          ? {
              label: "复制密码",
              run: () => {
                void copyText(task.password ?? "", "解压密码已复制");
              },
            }
          : undefined,
      });
    } else if (task.status === "failed" && old !== "failed") {
      toast.error(`下载失败：${task.title}${task.error ? `：${task.error}` : ""}`);
    }
  }
}

/** 拉取下载任务与进行中数量；initial 为真时不弹完成/失败通知。 */
export async function pollDownloads(initial = false) {
  if (pollingBusy) return;
  pollingBusy = true;
  try {
    const tasks = await listDownloads();
    let active = 0;
    try {
      active = await activeDownloadCount();
    } catch {
      active = tasks.filter((t) => t.status === "queued" || t.status === "running").length;
    }
    const prev = downloadsSig();
    downloadsSig.set(tasks);
    activeDownloadsSig.set(active);
    if (!initial) notifyDownloadTransitions(prev, tasks);
  } catch {
    // 轮询失败不打扰用户，保留上一次快照。
  } finally {
    pollingBusy = false;
  }
}

function startDownloadPolling() {
  if (pollingTimer !== null) return;
  pollingTimer = setInterval(() => {
    void pollDownloads();
  }, 500);
}

async function afterDownloadChange() {
  await pollDownloads();
}

/** 单媒体下载：index 为帖子内从 1 开始的序号。 */
export interface PostRef {
  id: string;
  title: string;
}

export async function queueSingle(pluginId: string, post: PostRef, index: number, url: string) {
  try {
    await enqueueSingle(pluginId, post.id, post.title, index, url);
    toast.info("已加入下载队列");
    await afterDownloadChange();
  } catch (e) {
    toast.error("加入下载队列失败：" + errorText(parseError(e)));
  }
}

/** 整帖图集下载：宿主逐一下载并打包为 ZIP。 */
export async function queueAlbum(pluginId: string, post: PostRef, media: MediaItem[]) {
  if (media.length === 0) {
    toast.error("该帖子没有可下载的媒体");
    return;
  }
  try {
    await enqueueAlbum(pluginId, post.id, post.title, media.map((m) => m.url));
    toast.info("已加入下载队列：图集打包为 ZIP");
    await afterDownloadChange();
  } catch (e) {
    toast.error("加入下载队列失败：" + errorText(parseError(e)));
  }
}

/** 附加下载项（直链或非直链由宿主解析；解析失败的任务会显示失败原因）。 */
export async function queueExternal(pluginId: string, post: PostRef, option: DownloadOption) {
  try {
    await enqueueExternal(pluginId, post.id, post.title, option);
    toast.info(`已加入下载队列：${option.label}`);
    await afterDownloadChange();
  } catch (e) {
    toast.error("加入下载队列失败：" + errorText(parseError(e)));
  }
}

export async function cancelTask(id: string) {
  try {
    await cancelDownload(id);
    await afterDownloadChange();
  } catch (e) {
    toast.error("取消失败：" + errorText(parseError(e)));
  }
}

export async function pauseTask(id: string) {
  try {
    await pauseDownload(id);
    toast.info("任务已暂停");
    await afterDownloadChange();
  } catch (e) {
    toast.error("暂停失败：" + errorText(parseError(e)));
  }
}

export async function retryTask(id: string) {
  try {
    await retryDownload(id);
    await afterDownloadChange();
  } catch (e) {
    toast.error("重试失败：" + errorText(parseError(e)));
  }
}

/** 删除任务记录；`deleteFile` 为真时同时删除已完成任务保存的文件。 */
export async function removeTask(id: string, deleteFile: boolean) {
  try {
    const outcome = await removeDownload(id, deleteFile);
    if (!deleteFile) {
      toast.info("任务记录已删除");
    } else if (outcome === "file") {
      toast.success("已删除文件并移除任务");
    } else {
      toast.info("文件已不存在，已移除任务");
    }
    await afterDownloadChange();
  } catch (e) {
    toast.error("删除失败：" + errorText(parseError(e)));
  }
}

/** 清理已完成 / 失败 / 取消 / 暂停的任务记录（本地文件保留）。 */
export async function clearFinishedTasks() {
  try {
    const count = await clearFinishedDownloads();
    if (count > 0) {
      toast.success(`已清理 ${count} 条记录（本地文件保留）`);
    } else {
      toast.info("没有可清理的任务记录");
    }
    await afterDownloadChange();
  } catch (e) {
    toast.error("清理失败：" + errorText(parseError(e)));
  }
}

export async function openTaskFolder(id: string) {
  try {
    await openDownloadInFolder(id);
  } catch (e) {
    toast.error("无法打开所在文件夹：" + errorText(parseError(e)));
  }
}

// ---------------------------------------------------------------------------
// 设置
// ---------------------------------------------------------------------------

const settingsSig = signal<Settings | null>(null);
export const settingsState = () => settingsSig();

/** 保存设置；成功后立即生效（主题、代理、缓存上限在宿主侧即时应用）。 */
export async function saveSettings(next: Settings): Promise<boolean> {
  try {
    const saved = await updateSettings(next);
    settingsSig.set(saved);
    applyTheme(saved.theme);
    return true;
  } catch (e) {
    toast.error("保存设置失败：" + errorText(parseError(e)));
    return false;
  }
}

// ---------------------------------------------------------------------------
// 插件管理
// ---------------------------------------------------------------------------

const pluginsSig = signal<PluginMeta[]>([]);
export const installedPlugins = () => pluginsSig();

export async function refreshPlugins() {
  try {
    pluginsSig.set(await getPlugins());
  } catch (e) {
    toast.error("读取插件列表失败：" + errorText(parseError(e)));
  }
}

/** 启用 / 停用插件：即时生效并更新侧栏站点。 */
export async function togglePlugin(plugin: PluginMeta, enabled: boolean) {
  try {
    await setPluginEnabled(plugin.id, enabled);
    await refreshPlugins();
    await refreshSites();
    await pollDownloads();
    toast.success(enabled ? `已启用「${plugin.name}」` : `已停用「${plugin.name}」`);
  } catch (e) {
    toast.error((enabled ? "启用" : "停用") + "插件失败：" + errorText(parseError(e)));
    await refreshPlugins();
  }
}

/** 卸载插件（调用方先做二次确认）。 */
export async function uninstallPluginAction(plugin: PluginMeta) {
  try {
    await uninstallPlugin(plugin.id);
    await refreshPlugins();
    await refreshSites();
    await pollDownloads();
    toast.success(`已卸载「${plugin.name}」`);
  } catch (e) {
    toast.error("卸载失败：" + errorText(parseError(e)));
  }
}

/** 确认后安装 / 更新插件：凭预览 token 安装，宿主直接使用检查阶段缓存的字节。 */
export async function installPluginPending(token: string): Promise<PluginMeta> {
  const meta = await installPluginPendingApi(token);
  await refreshPlugins();
  await refreshSites();
  await pollDownloads();
  return meta;
}

/** 取消 / 关闭安装确认对话框时释放宿主缓存的待安装插件字节。 */
export async function discardPluginPreview(token: string) {
  try {
    await discardPluginPreviewApi(token);
  } catch {
    // 释放缓存失败不影响界面；下一次检查或应用退出时会自动覆盖 / 释放。
  }
}

/** 检查 .wasm 文件并返回安装/更新预览（宿主会缓存待安装字节并返回 token）。 */
export async function inspectPluginFile(path: string): Promise<InstallPreview> {
  return await inspectPlugin(path);
}

/** 检查应用内选取的 .wasm 字节（移动端文件选择器）并返回安装/更新预览。 */
export async function inspectPluginBytes(name: string, bytes: Uint8Array): Promise<InstallPreview> {
  return await inspectPluginBytesApi(name, bytes);
}

export async function loadPluginLogs(id: string): Promise<{ entries: LogEntry[]; text: string }> {
  const [entries, text] = await Promise.all([getPluginLogs(id), getPluginLogsText(id)]);
  return { entries, text };
}

export async function clearPluginLogs(id: string) {
  await clearLogsApi(id);
}

// ---------------------------------------------------------------------------
// 设置页辅助：缓存、诊断、数据目录
// ---------------------------------------------------------------------------

export async function loadCacheStats(): Promise<CacheStats> {
  return await readCacheStats();
}

export async function clearCacheAction() {
  try {
    await clearMediaCache();
    invalidateMediaCache();
    toast.success("媒体缓存已清空");
  } catch (e) {
    toast.error("清空缓存失败：" + errorText(parseError(e)));
  }
}

export async function openDownloadFolder() {
  try {
    await openDownloadDir();
  } catch (e) {
    toast.error("无法打开下载目录：" + errorText(parseError(e)));
  }
}

export async function openAppDataFolder() {
  try {
    await openDataDir();
  } catch (e) {
    toast.error("无法打开数据目录：" + errorText(parseError(e)));
  }
}

export async function loadDiagnostics(): Promise<Diagnostics> {
  return await getDiagnostics();
}

export function dataDirectory(): string {
  return appInfoSig().dataDir;
}

// ---------------------------------------------------------------------------
// 剪贴板与系统外链
// ---------------------------------------------------------------------------

export async function copyText(text: string, okMessage = "已复制"): Promise<void> {
  try {
    const result = await Clipboard.writeText(text);
    if (result === "failed") {
      toast.error("复制失败：系统剪贴板拒绝了请求");
    } else {
      toast.success(okMessage);
    }
  } catch (e) {
    toast.error("复制失败：" + errorText(parseError(e)));
  }
}

/** 用系统默认程序打开 http/https 链接。 */
export async function openExternal(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) {
    toast.error("只能打开 http/https 链接");
    return;
  }
  try {
    const result = await openUrl(url);
    if (!result.opened) toast.error("系统没有可打开该链接的程序");
  } catch (e) {
    toast.error("无法打开链接：" + errorText(parseError(e)));
  }
}

// ---------------------------------------------------------------------------
// 界面用的小工具
// ---------------------------------------------------------------------------

/** 媒体项角标文本：视频显示时长，图片显示尺寸（如可得）。 */
export function mediaBadge(item: MediaItem): string {
  if (item.kind === "video") return item.durationMs ? formatDuration(item.durationMs) : "视频";
  if (item.width && item.height) return `${item.width}×${item.height}`;
  return "图片";
}

