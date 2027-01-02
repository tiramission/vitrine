// 无头测试用的内存宿主：用 `open("./App.tsx", { modules })` 注入，模拟 vitrine-native 与文件选择器。
import type { OpenOptions } from "nsh/test";
import type {
  CacheStats,
  Category,
  DownloadTask,
  Features,
  InstallPreview,
  LogEntry,
  PluginMeta,
  PostDetail,
  PostSummary,
  Settings,
} from "../src/types";

export const SITE_ID = "fixture.site";
export const NEW_SITE_ID = "new.site";

const ALL_FEATURES: Features = { search: true, categories: true, password: true, downloads: true };

export function fixturePlugin(overrides?: Partial<PluginMeta>): PluginMeta {
  return {
    id: SITE_ID,
    name: "示例站点",
    version: "0.1.0",
    apiVersion: 1,
    description: "本地演示用的示例图集站点（分页 / 分类 / 搜索 / 密码 / 视频 / 下载）",
    author: "Vitrine",
    homepage: "https://fixture.test",
    features: { ...ALL_FEATURES },
    fetchHosts: ["127.0.0.1:8123"],
    mediaHosts: ["127.0.0.1:8123", "127.0.0.1"],
    mediaReferer: "https://fixture.test/",
    tickIntervalMs: null,
    enabled: true,
    installedAtMs: 1767000000000,
    updatedAtMs: 1767000000000,
    sizeBytes: 120000,
    sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    ...overrides,
  };
}

export const FIXTURE_CATEGORIES: Category[] = [
  { id: "sec-city", name: "城市", kind: "section", parent: null, count: null },
  { id: "cat-night", name: "夜景", kind: "category", parent: "sec-city", count: 8 },
  { id: "cat-street", name: "街拍", kind: "category", parent: "sec-city", count: 10 },
  { id: "tag-winter", name: "冬天", kind: "tag", parent: null, count: 14 },
  { id: "tag-film", name: "胶片", kind: "tag", parent: null, count: 2 },
];

function basePost(id: string, title: string, categoryIds: string[], extra?: Partial<PostSummary>): PostSummary {
  return {
    id,
    title,
    sourceUrl: `https://fixture.test/posts/${id}`,
    date: "2026-12-20",
    thumb: `/media/${id}-1.png`,
    excerpt: `${title} 的简介`,
    categoryIds,
    mediaKind: "image",
    mediaCount: 2,
    durationMs: null,
    locked: false,
    ...extra,
  };
}

/** 18 篇帖子：未筛选时两页（15 + 3），分类/搜索见各条的 categoryIds 与标题。 */
export function fixturePosts(): PostSummary[] {
  const posts: PostSummary[] = [
    basePost("p-001", "城市夜景", ["cat-night", "tag-film"], { mediaCount: 3 }),
    basePost("p-002", "城市街拍", ["cat-street"], { mediaCount: 2 }),
    basePost("p-003", "巷尾的灯", ["cat-night"], { mediaCount: 2, locked: true }),
    basePost("p-004", "雨夜短片", ["cat-street", "tag-film"], {
      mediaKind: "video",
      mediaCount: 1,
      durationMs: 2000,
      thumb: "/media/p-004-poster.png",
    }),
  ];
  for (let i = 5; i <= 18; i++) {
    const n = i < 10 ? `0${i}` : String(i);
    const id = `p-0${n}`;
    if (i <= 10) {
      posts.push(basePost(id, `冬日图集 ${n}`, ["cat-night", "tag-winter"], { mediaCount: 2 }));
    } else if (i === 13) {
      posts.push(basePost(id, "没有媒体的帖子", ["cat-street"], { mediaCount: 0, thumb: null, mediaKind: null }));
    } else if (i === 14) {
      posts.push(basePost(id, "冬日窗景", ["cat-street", "tag-winter"], { mediaCount: 2, locked: true }));
    } else {
      posts.push(basePost(id, `日常图集 ${n}`, ["cat-street", "tag-winter"], { mediaCount: 2 }));
    }
  }
  return posts;
}

export const FIXTURE_PASSWORDS: Record<string, string> = {
  "p-003": "vitrine",
  "p-014": "winter-pass",
};

function defaultSettings(): Settings {
  return {
    downloadDir: "C:\\Users\\mock\\Downloads\\Vitrine",
    downloadConcurrency: 3,
    proxyMode: "system",
    proxyUrl: "",
    cacheLimitBytes: 2 * 1024 * 1024 * 1024,
    theme: "system",
  };
}

export interface ListCall {
  pluginId: string;
  cursor: string | null;
  limit: number;
  query: string | null;
  category: string | null;
  seen: string[];
}

export interface MockState {
  plugins: PluginMeta[];
  posts: PostSummary[];
  categories: Record<string, Category[]>;
  passwords: Record<string, string>;
  unlocked: Record<string, boolean>;
  tasks: DownloadTask[];
  taskSeq: number;
  openedTasks: string[];
  pausedTasks: string[];
  removedTasks: { id: string; deleteFile: boolean }[];
  clearedFinishedCalls: number;
  settings: Settings;
  settingsSaves: Settings[];
  cacheTotalBytes: number;
  cacheFiles: number;
  cacheCleared: number;
  logs: Record<string, LogEntry[]>;
  listCalls: ListCall[];
  detailCalls: string[];
  categoryCalls: string[];
  cacheMediaCalls: string[];
  /** 这些 URL 片段的缓存请求会抛出宿主错误，用于验证播放源回退。 */
  failCacheMedia: string | null;
  /** p-004 视频地址覆盖（用于流媒体 / 远端 URL 场景）。 */
  videoUrlOverride: string | null;
  enqueueExternalOptions: string[];
  pickFile: string | null;
  pickFolder: string | null;
  /** `Picker.pickFiles`（移动端文件选择器）下一次返回的条目；null 表示用户取消。 */
  pickFilesResult: { name: string; bytes: Uint8Array }[] | null;
  pickFilesCalls: { multiple?: boolean | null; maxSize?: number | null; filters?: unknown }[];
  installCalls: string[];
  inspectCalls: string[];
  installBytesCalls: string[];
  inspectBytesCalls: string[];
  installPendingCalls: string[];
  discardCalls: string[];
  pendingPaths: Record<string, string>;
  pendingTokenSeq: number;
  uninstallCalls: string[];
  openDataDirCalls: number;
  openDownloadDirCalls: number;
  /** 下一次 Plugins.inspect 的结果（缺省按路径生成新站点预览）。 */
  inspectPreview: ((path: string, existingVersion: string | null) => InstallPreview) | null;
  /** 下一次 Settings.update 抛出的错误文本（用于失败路径）。 */
  failSettingsSave: string | null;
  /** 安装插件时挂起宿主返回，便于测试安装过渡态；调用 releaseInstall() 继续。 */
  holdInstall: boolean;
  releaseInstall: (() => void) | null;
  /** 下一次 Site.list 抛出的错误（{code,message,retryAfterMs}）。 */
  failList: { code: string; message: string; retryAfterMs?: number } | null;
  /** 插件读取是否抛错（模拟插件 trap 隔离后的错误呈现）。 */
  failDetail: { code: string; message: string } | null;
  /** 应用更新（nsh/updater 测试替身）：下一次 checkForUpdate 的结果。 */
  updateResult: MockUpdate | null;
  updateCheckCalls: number;
  updateDownloadCalls: number;
  updateInstallCalls: number;
  updateInstallOnQuitCalls: number;
  failUpdateCheck: string | null;
  failUpdateDownload: string | null;
  failUpdateInstall: string | null;
  /** 当前安装形态（vitrine-native Updater 测试替身）；默认便携版以保持旧版更新流程断言。 */
  installInfo: MockInstallInfo;
  customUpdateResult: MockUpdate | null;
  customUpdateProgress: MockCustomProgress;
  customUpdateCheckCalls: number;
  customUpdateDownloadCalls: number;
  customUpdateInstallCalls: number;
  customUpdateDismissCalls: number;
  failCustomUpdateCheck: string | null;
  failCustomUpdateDownload: string | null;
  failCustomUpdateInstall: string | null;
}

export interface MockInstallInfo {
  platform: string;
  mode: string;
  modeLabel: string;
  strategy: string;
  supportsInApp: boolean;
  supportsInstallOnQuit: boolean;
  customBackend: boolean;
  manualOnlyReason: string | null;
}

export interface MockCustomProgress {
  phase: string;
  version: string;
  received: number;
  total: number;
  progress: number;
  filename: string;
  path: string;
  error: string;
}

export interface MockUpdate {
  version: string;
  notes?: string | null;
  url: string;
  canInstall: boolean;
  shell: boolean;
  strategy?: string;
  assetName?: string;
  assetSize?: number | null;
  fallbackUrl?: string;
  reason?: string | null;
}

export interface HostOptions {
  plugins?: PluginMeta[];
  pickFile?: string | null;
  pickFolder?: string | null;
  pickFilesResult?: { name: string; bytes: Uint8Array }[] | null;
  tasks?: DownloadTask[];
  settings?: Partial<Settings>;
  inspectPreview?: (path: string, existingVersion: string | null) => InstallPreview;
  updateResult?: MockUpdate | null;
  installInfo?: Partial<MockInstallInfo>;
  customUpdateResult?: MockUpdate | null;
  customUpdateProgress?: Partial<MockCustomProgress>;
}

export function makeState(options?: HostOptions): MockState {
  const plugins = options?.plugins ?? [fixturePlugin()];
  return {
    plugins,
    posts: fixturePosts(),
    categories: { [SITE_ID]: FIXTURE_CATEGORIES },
    passwords: { ...FIXTURE_PASSWORDS },
    unlocked: {},
    tasks: options?.tasks ?? [],
    taskSeq: (options?.tasks ?? []).length + 1,
    openedTasks: [],
    pausedTasks: [],
    removedTasks: [],
    clearedFinishedCalls: 0,
    settings: { ...defaultSettings(), ...(options?.settings ?? {}) },
    settingsSaves: [],
    cacheTotalBytes: 8 * 1024 * 1024,
    cacheFiles: 12,
    cacheCleared: 0,
    logs: {
      [SITE_ID]: [
        { tsMs: 1767000001000, level: "info", message: "插件已启用，开始后台调度" },
        { tsMs: 1767000002000, level: "warn", message: "list-posts 第 2 页响应较慢（820ms）" },
      ],
    },
    listCalls: [],
    detailCalls: [],
    categoryCalls: [],
    cacheMediaCalls: [],
    failCacheMedia: null,
    videoUrlOverride: null,
    enqueueExternalOptions: [],
    pickFile: options?.pickFile ?? null,
    pickFolder: options?.pickFolder ?? null,
    pickFilesResult: options?.pickFilesResult ?? null,
    pickFilesCalls: [],
    installCalls: [],
    inspectCalls: [],
    installBytesCalls: [],
    inspectBytesCalls: [],
    installPendingCalls: [],
    discardCalls: [],
    pendingPaths: {},
    pendingTokenSeq: 1,
    uninstallCalls: [],
    openDataDirCalls: 0,
    openDownloadDirCalls: 0,
    inspectPreview: options?.inspectPreview ?? null,
    failSettingsSave: null,
    holdInstall: false,
    releaseInstall: null,
    failList: null,
    failDetail: null,
    updateResult: options?.updateResult ?? null,
    updateCheckCalls: 0,
    updateDownloadCalls: 0,
    updateInstallCalls: 0,
    updateInstallOnQuitCalls: 0,
    failUpdateCheck: null,
    failUpdateDownload: null,
    failUpdateInstall: null,
    installInfo: {
      platform: "windows",
      mode: "portable",
      modeLabel: "便携版",
      strategy: "下载更新归档，替换程序目录后重启（保留数据与卸载信息）",
      supportsInApp: true,
      supportsInstallOnQuit: true,
      customBackend: false,
      manualOnlyReason: null,
      ...(options?.installInfo ?? {}),
    },
    customUpdateResult: options?.customUpdateResult ?? null,
    customUpdateProgress: {
      phase: "idle",
      version: "",
      received: 0,
      total: 0,
      progress: 0,
      filename: "",
      path: "",
      error: "",
      ...(options?.customUpdateProgress ?? {}),
    },
    customUpdateCheckCalls: 0,
    customUpdateDownloadCalls: 0,
    customUpdateInstallCalls: 0,
    customUpdateDismissCalls: 0,
    failCustomUpdateCheck: null,
    failCustomUpdateDownload: null,
    failCustomUpdateInstall: null,
  };
}

// ---- 错误（与 Rust 宿主一致：Error.message 为 SiteError JSON） --------------------

function siteError(code: string, message: string, retryAfterMs?: number): Error {
  const body: { code: string; message: string; retryAfterMs?: number } = { code, message };
  if (retryAfterMs != null) body.retryAfterMs = retryAfterMs;
  return new Error(JSON.stringify(body));
}

function json(value: unknown): string {
  return JSON.stringify(value);
}

/** 测试替身拿到的字节参数会跨 QuickJS 边界按 JSON 值传递（Uint8Array 变成数字键对象）；统一取长度。 */
function byteLengthOf(value: unknown): number {
  if (value instanceof Uint8Array || Array.isArray(value)) return value.length;
  if (value && typeof value === "object") return Object.keys(value as Record<string, unknown>).length;
  return 0;
}

// ---- 详情构造 ---------------------------------------------------------------------

function mediaImages(pluginId: string, post: PostSummary, count: number): PostDetail["media"] {
  const out: PostDetail["media"] = [];
  for (let i = 1; i <= count; i++) {
    out.push({
      kind: "image",
      url: `/media/${post.id}-${i}.png`,
      thumb: `/media/${post.id}-${i}.png`,
      width: 640,
      height: 400,
      durationMs: null,
      size: 20480,
      caption: i === 1 ? "第一张" : `第 ${i} 张`,
    });
  }
  return out;
}

function buildDetail(state: MockState, pluginId: string, post: PostSummary): PostDetail {
  const summary: PostSummary = { ...post, sourceUrl: `https://fixture.test/posts/${post.id}` };
  if (post.id === "p-001") {
    return {
      summary,
      content: "夜晚的城市灯光，三张照片与一段短片。\n第二段用于验证正文换行。",
      media: [
        ...mediaImages(pluginId, post, 3),
        {
          kind: "video",
          url: "/media/clip.mp4",
          thumb: "/media/p-004-poster.png",
          width: 640,
          height: 360,
          durationMs: 2000,
          size: 512000,
          caption: "夜色短片",
        },
      ],
      downloads: [
        {
          label: "整帖 ZIP（网盘链接）",
          url: "https://pan.fixture.test/s/city-night",
          kind: "archive",
          filename: "城市夜景.zip",
          size: 123456,
          password: "vitrine",
        },
        {
          label: "直链 ZIP",
          url: "/downloads/city-night.zip",
          kind: "archive",
          filename: "城市夜景.zip",
          size: 123456,
          password: null,
        },
      ],
      links: [{ label: "作者主页", url: "https://fixture.test/u/alice" }],
    };
  }
  if (post.id === "p-003" || post.id === "p-014") {
    const pwd = state.passwords[post.id] ?? "";
    return {
      summary,
      content: `${post.title} 解锁后的正文内容。`,
      media: mediaImages(pluginId, post, post.mediaCount ?? 2),
      downloads:
        post.id === "p-014"
          ? [
              {
                label: "网盘 ZIP（需解析）",
                url: "https://pan.fixture.test/s/winter-window",
                kind: "archive",
                filename: "冬日窗景.zip",
                size: 234567,
                password: pwd,
              },
            ]
          : [],
      links: [],
    };
  }
  if (post.id === "p-004") {
    return {
      summary,
      content: "一段 2 秒的雨夜短片。",
      media: [
        {
          kind: "video",
          url: state.videoUrlOverride ?? "/media/clip.mp4",
          thumb: "/media/p-004-poster.png",
          width: 640,
          height: 360,
          durationMs: 2000,
          size: 512000,
          caption: "雨夜",
        },
      ],
      downloads: [
        {
          label: "原始视频",
          url: "/media/clip.mp4",
          kind: "video",
          filename: "雨夜短片.mp4",
          size: 512000,
          password: null,
        },
      ],
      links: [],
    };
  }
  if (post.id === "p-013") {
    return { summary, content: "这个帖子没有媒体，也没有下载项。", media: [], downloads: [], links: [] };
  }
  return {
    summary,
    content: `${post.title} 的正文。`,
    media: mediaImages(pluginId, post, post.mediaCount ?? 0),
    downloads: [],
    links: [{ label: "原站说明", url: `https://fixture.test/about` }],
  };
}

// ---- 列表查询 ---------------------------------------------------------------------

function matches(post: PostSummary, query: string | null, category: string | null): boolean {
  if (category && !post.categoryIds.includes(category)) return false;
  if (query) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const hay = `${post.title} ${post.excerpt ?? ""}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function listPage(state: MockState, call: ListCall): { items: PostSummary[]; nextCursor: string | null; total: number } {
  if (call.pluginId !== SITE_ID) return { items: [], nextCursor: null, total: 0 };
  const filtered = state.posts.filter((p) => matches(p, call.query, call.category));
  const total = filtered.length;
  let offset = 0;
  if (call.cursor) {
    const m = /^cursor-(\d+)$/.exec(call.cursor);
    offset = m ? parseInt(m[1], 10) : total;
  }
  const end = Math.min(total, offset + call.limit);
  const slice = filtered.slice(offset, end);
  // 模拟“边界重复”：第二页会重复上一页的最后一条，界面应按 id 去重。
  const items = offset > 0 && offset < total ? [filtered[offset - 1], ...slice] : slice;
  const nextCursor = end < total ? `cursor-${end}` : null;
  return { items, nextCursor, total };
}

// ---- 插件安装预览 ------------------------------------------------------------------

function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function defaultPreview(state: MockState, path: string, existingVersion: string | null): InstallPreview {
  const isUpdate = existingVersion !== null;
  return {
    id: NEW_SITE_ID,
    name: "新站点",
    version: isUpdate ? "1.1.0" : "1.0.0",
    apiVersion: 1,
    description: "从 .wasm 文件安装的测试站点插件",
    author: "Tester",
    homepage: "https://new.fixture.test",
    features: { ...ALL_FEATURES },
    fetchHosts: ["new.fixture.test", "api.new.fixture.test"],
    mediaHosts: ["cdn.new.fixture.test"],
    mediaReferer: "https://new.fixture.test/",
    tickIntervalMs: null,
    sizeBytes: 65536,
    sha256: "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
    existingVersion,
    downgrade: false,
    changes: isUpdate ? ["新增媒体主机 cdn.new.fixture.test", "新增下载能力"] : [],
    path,
    token: "",
  };
}

/** 为检查结果分配一次性安装 token，并记住它对应哪个路径（模拟宿主待安装缓存）。 */
function issuePreview(state: MockState, path: string): InstallPreview {
  const preview = previewFor(state, path);
  const token = `mock-preview-${state.pendingTokenSeq++}`;
  state.pendingPaths[token] = path;
  return { ...preview, token };
}

function previewFor(state: MockState, path: string): InstallPreview {
  const existing = state.plugins.find((p) => p.id === NEW_SITE_ID) ?? null;
  // 路径里带 bad-* 的文件模拟非法插件，抛出对应的错误码。
  if (path.includes("bad-component")) {
    throw siteError("invalid-component", "不是合法的 WebAssembly 组件：缺少 vitrine:site/site-api 导出");
  }
  if (path.includes("no-export")) {
    throw siteError("invalid-component", "组件缺少必需导出 manifest()");
  }
  if (path.includes("bad-manifest")) {
    throw siteError("manifest", "清单字段不合法：id 必须匹配 ^[a-z][a-z0-9-]{1,31}$");
  }
  if (path.includes("bad-api")) {
    throw siteError("api-version", "插件声明的契约版本为 2，宿主只支持 API v1");
  }
  if (path.includes("bad-page")) {
    throw siteError("network", "检查插件时无法访问它的首页");
  }
  if (path.includes("legacy")) {
    return {
      ...defaultPreview(state, path, existing?.version ?? "2.0.0"),
      id: NEW_SITE_ID,
      name: "新站点",
      version: "1.0.0",
      downgrade: true,
      existingVersion: existing?.version ?? "2.0.0",
      changes: ["降级为旧版本", "移除媒体主机 extra.new.fixture.test"],
    };
  }
  if (state.inspectPreview) return state.inspectPreview(path, existing?.version ?? null);
  return defaultPreview(state, path, existing?.version ?? null);
}

// ---- 宿主模块表 -------------------------------------------------------------------

export interface MockHost {
  modules: NonNullable<OpenOptions["modules"]>;
  state: MockState;
}

export function makeHost(options?: HostOptions): MockHost {
  const state = makeState(options);
  const findPlugin = (id: string): PluginMeta | undefined => state.plugins.find((p) => p.id === id);

  function cancelTasksOf(pluginId: string) {
    for (const t of state.tasks) {
      if (t.pluginId === pluginId && (t.status === "queued" || t.status === "running")) {
        t.status = "cancelled";
      }
    }
  }

  function installFromPreview(pv: InstallPreview): PluginMeta {
    const meta: PluginMeta = {
      id: pv.id,
      name: pv.name,
      version: pv.version,
      apiVersion: pv.apiVersion,
      description: pv.description,
      author: pv.author ?? null,
      homepage: pv.homepage ?? null,
      features: pv.features,
      fetchHosts: pv.fetchHosts,
      mediaHosts: pv.mediaHosts,
      mediaReferer: pv.mediaReferer ?? null,
      tickIntervalMs: pv.tickIntervalMs ?? null,
      enabled: true,
      installedAtMs: 1767100000000,
      updatedAtMs: 1767100000000,
      sizeBytes: pv.sizeBytes,
      sha256: pv.sha256,
    };
    const idx = state.plugins.findIndex((p) => p.id === meta.id);
    if (idx >= 0) {
      meta.installedAtMs = state.plugins[idx].installedAtMs;
      state.plugins[idx] = meta;
    } else {
      state.plugins.push(meta);
    }
    return meta;
  }

  function installWithHold(path: string): string | Promise<string> {
    state.installCalls.push(path);
    const meta = json(installFromPreview(previewFor(state, path)));
    if (!state.holdInstall) return meta;
    state.holdInstall = false;
    return new Promise((resolve) => {
      state.releaseInstall = () => {
        state.releaseInstall = null;
        resolve(meta);
      };
    });
  }

  const native: Record<string, {} | null | ((...args: any[]) => unknown)> = {
    // ---- 应用信息 ----
    "AppInfo.version": () => "0.8.0",
    "AppInfo.repoUrl": () => "https://github.com/tiramission/vitrine",
    "AppInfo.dataDir": () => "C:\\Users\\mock\\AppData\\Vitrine",

    // ---- 站点 ----
    "Site.enabledSites": () => json(state.plugins.filter((p) => p.enabled)),
    "Site.categories": (pluginId: string) => {
      state.categoryCalls.push(pluginId);
      return json(state.categories[pluginId] ?? []);
    },
    "Site.list": (
      pluginId: string,
      cursor: string | null,
      limit: number,
      query: string | null,
      category: string | null,
      seen: string[],
    ) => {
      const call: ListCall = { pluginId, cursor, limit, query, category, seen: seen ?? [] };
      state.listCalls.push(call);
      if (state.failList) {
        const f = state.failList;
        state.failList = null;
        throw siteError(f.code, f.message, f.retryAfterMs);
      }
      return json(listPage(state, call));
    },
    "Site.detail": (pluginId: string, postId: string) => {
      state.detailCalls.push(postId);
      if (state.failDetail) {
        const f = state.failDetail;
        state.failDetail = null;
        throw siteError(f.code, f.message);
      }
      const post = state.posts.find((p) => p.id === postId);
      if (!post) throw siteError("not-found", "帖子不存在或已被删除");
      if (post.locked && !state.unlocked[postId]) {
        throw siteError("password-required", "此图集需要访问密码");
      }
      return json(buildDetail(state, pluginId, post));
    },
    "Site.unlock": (pluginId: string, postId: string, password: string) => {
      const post = state.posts.find((p) => p.id === postId);
      if (!post) throw siteError("not-found", "帖子不存在或已被删除");
      const expected = state.passwords[postId];
      if (!expected || password !== expected) {
        throw siteError("forbidden", "密码不正确，请再试一次");
      }
      state.unlocked[postId] = true;
      return json(buildDetail(state, pluginId, post));
    },
    "Site.resolveDownload": (_pluginId: string, url: string) => {
      if (url === "https://pan.fixture.test/s/city-night") {
        return json({ url: "/downloads/city-night.zip", filename: "城市夜景.zip", size: 234567, password: "vitrine" });
      }
      if (url === "https://pan.fixture.test/s/winter-window") {
        return json({ url: "/downloads/winter-window.zip", filename: "冬日窗景.zip", size: 345678, password: "winter-pass" });
      }
      throw siteError("forbidden", "解析出的下载地址不在插件的媒体主机白名单内");
    },
    "Site.cacheMedia": (pluginId: string, url: string) => {
      state.cacheMediaCalls.push(`${pluginId}|${url}`);
      if (state.failCacheMedia && url.includes(state.failCacheMedia)) {
        throw siteError("unsupported", "HLS / DASH 流媒体地址不能作为普通文件缓存，请直接在线播放或用浏览器打开");
      }
      return `C:\\Users\\mock\\media-cache\\${url.replace(/[^a-zA-Z0-9.]+/g, "_")}`;
    },

    // ---- 插件管理 ----
    "Plugins.list": () => json(state.plugins),
    "Plugins.inspect": (path: string) => {
      state.inspectCalls.push(path);
      return json(issuePreview(state, path));
    },
    "Plugins.install": (path: string) => installWithHold(path),
    "Plugins.inspectBytes": (name: string, bytes: Uint8Array) => {
      state.inspectBytesCalls.push(`${name}:${byteLengthOf(bytes)}`);
      return json(issuePreview(state, name));
    },
    "Plugins.installBytes": (name: string, bytes: Uint8Array) => {
      state.installBytesCalls.push(`${name}:${byteLengthOf(bytes)}`);
      return json(installFromPreview(previewFor(state, name)));
    },
    "Plugins.installPending": (token: string) => {
      const path = state.pendingPaths[token];
      if (!path) throw siteError("not-found", "安装预览已失效，请重新选择插件文件");
      state.installPendingCalls.push(token);
      delete state.pendingPaths[token];
      return installWithHold(path);
    },
    "Plugins.discard": (token: string) => {
      state.discardCalls.push(token);
      delete state.pendingPaths[token];
      return "ok";
    },
    "Plugins.setEnabled": (id: string, enabled: boolean) => {
      const p = findPlugin(id);
      if (!p) throw siteError("not-found", `插件 ${id} 不存在`);
      p.enabled = enabled;
      if (!enabled) cancelTasksOf(id);
      return json(p);
    },
    "Plugins.uninstall": (id: string) => {
      state.uninstallCalls.push(id);
      state.plugins = state.plugins.filter((p) => p.id !== id);
      cancelTasksOf(id);
      return "";
    },
    "Plugins.logs": (id: string) => json(state.logs[id] ?? []),
    "Plugins.logsText": (id: string) =>
      (state.logs[id] ?? []).map((e) => `[${e.level}] ${e.message}`).join("\n"),
    "Plugins.clearLogs": (id: string) => {
      state.logs[id] = [];
      return "";
    },
    "Plugins.activeDownloads": (id: string) =>
      state.tasks.filter((t) => t.pluginId === id && (t.status === "running" || t.status === "queued")).length,
    "Plugins.openDataDir": () => {
      state.openDataDirCalls += 1;
      return "";
    },

    // ---- 下载 ----
    "Downloads.list": () => json(state.tasks),
    "Downloads.activeCount": () =>
      state.tasks.filter((t) => t.status === "queued" || t.status === "running").length,
    "Downloads.single": (pluginId: string, postId: string | null, postTitle: string, index: number) => {
      const t: DownloadTask = {
        id: `task-${state.taskSeq++}`,
        pluginId,
        pluginName: findPlugin(pluginId)?.name ?? pluginId,
        postId,
        title: `${postTitle} · 第 ${index} 张`,
        kind: "single",
        status: "queued",
        progress: 0,
        bytesDone: 0,
        bytesTotal: 20480,
        speedBps: 0,
        filePath: null,
        error: null,
        password: null,
        createdAtMs: 1767200000000,
        updatedAtMs: 1767200000000,
      };
      state.tasks.push(t);
      return json(t);
    },
    "Downloads.album": (pluginId: string, postId: string | null, postTitle: string) => {
      const t: DownloadTask = {
        id: `task-${state.taskSeq++}`,
        pluginId,
        pluginName: findPlugin(pluginId)?.name ?? pluginId,
        postId,
        title: `${postTitle}.zip`,
        kind: "album",
        status: "queued",
        progress: 0,
        bytesDone: 0,
        bytesTotal: 123456,
        speedBps: 0,
        filePath: null,
        error: null,
        password: null,
        createdAtMs: 1767200000000,
        updatedAtMs: 1767200000000,
      };
      state.tasks.push(t);
      return json(t);
    },
    "Downloads.external": (pluginId: string, postId: string | null, postTitle: string, optionJson: string) => {
      state.enqueueExternalOptions.push(optionJson);
      let opt: { label?: string; url?: string; kind?: string; password?: string | null; filename?: string | null } = {};
      try {
        opt = JSON.parse(optionJson);
      } catch {
        // 保持空对象
      }
      const t: DownloadTask = {
        id: `task-${state.taskSeq++}`,
        pluginId,
        pluginName: findPlugin(pluginId)?.name ?? pluginId,
        postId,
        title: opt.label ?? postTitle,
        kind: "external",
        status: "queued",
        progress: 0,
        bytesDone: 0,
        bytesTotal: 234567,
        speedBps: 0,
        filePath: null,
        error: null,
        password: opt.password ?? null,
        createdAtMs: 1767200000000,
        updatedAtMs: 1767200000000,
      };
      state.tasks.push(t);
      return json(t);
    },
    "Downloads.cancel": (id: string) => {
      const t = state.tasks.find((x) => x.id === id);
      if (t && t.status !== "done") t.status = "cancelled";
      return "";
    },
    "Downloads.pause": (id: string) => {
      const t = state.tasks.find((x) => x.id === id);
      if (t && (t.status === "queued" || t.status === "running")) {
        t.status = "paused";
        t.error = null;
        t.speedBps = 0;
        state.pausedTasks.push(id);
      }
      return "";
    },
    "Downloads.remove": (id: string, deleteFile: boolean) => {
      const idx = state.tasks.findIndex((x) => x.id === id);
      state.removedTasks.push({ id, deleteFile });
      if (idx < 0) return "record";
      const t = state.tasks[idx]!;
      if (deleteFile && t.status === "done" && t.filePath) {
        state.tasks.splice(idx, 1);
        return "file";
      }
      state.tasks.splice(idx, 1);
      return deleteFile ? "missing" : "record";
    },
    "Downloads.clearFinished": () => {
      state.clearedFinishedCalls += 1;
      const before = state.tasks.length;
      state.tasks = state.tasks.filter((t) => t.status === "queued" || t.status === "running");
      return before - state.tasks.length;
    },
    "Downloads.retry": (id: string) => {
      const t = state.tasks.find((x) => x.id === id);
      if (t) {
        t.status = "queued";
        t.error = null;
        t.progress = 0;
        t.bytesDone = 0;
        t.speedBps = 0;
      }
      return "";
    },
    "Downloads.openInFolder": (id: string) => {
      state.openedTasks.push(id);
      return "";
    },

    // ---- 设置 ----
    "SettingsApi.get": () => json(state.settings),
    "SettingsApi.update": (settingsJson: string) => {
      if (state.failSettingsSave) {
        const msg = state.failSettingsSave;
        state.failSettingsSave = null;
        throw siteError("internal", msg);
      }
      const next = JSON.parse(settingsJson) as Settings;
      state.settings = next;
      state.settingsSaves.push(next);
      return json(next);
    },
    "SettingsApi.cacheStats": (): string => {
      const stats: CacheStats = {
        totalBytes: state.cacheTotalBytes,
        limitBytes: state.settings.cacheLimitBytes,
        fileCount: state.cacheFiles,
      };
      return json(stats);
    },
    "SettingsApi.clearCache": () => {
      state.cacheTotalBytes = 0;
      state.cacheFiles = 0;
      state.cacheCleared += 1;
      return "";
    },
    "SettingsApi.openDownloadDir": () => {
      state.openDownloadDirCalls += 1;
      return "";
    },
    "SettingsApi.diagnostics": () =>
      json({ root: "C:\\Users\\mock\\AppData\\Vitrine", instances: state.plugins.filter((p) => p.enabled).length }),
  };

  const desktop: Record<string, {} | null | ((...args: any[]) => unknown)> = {
    "FileDialog.openFile": () => state.pickFile,
    "FileDialog.openFolder": () => state.pickFolder,
    "FileDialog.saveFile": () => null,
  };

  // vitrine-native Updater 测试替身：setup.exe / MSIX 安装方式的自更新流程。
  native["Updater.installInfo"] = async () => json(state.installInfo);
  native["Updater.check"] = async () => {
    state.customUpdateCheckCalls += 1;
    if (state.failCustomUpdateCheck) {
      const msg = state.failCustomUpdateCheck;
      state.failCustomUpdateCheck = null;
      throw new Error(msg);
    }
    return state.customUpdateResult ? json(state.customUpdateResult) : "null";
  };
  native["Updater.download"] = async () => {
    state.customUpdateDownloadCalls += 1;
    if (state.failCustomUpdateDownload) {
      const msg = state.failCustomUpdateDownload;
      state.failCustomUpdateDownload = null;
      throw new Error(msg);
    }
    const version = state.customUpdateResult?.version ?? "";
    const filename = state.customUpdateResult?.assetName ?? "Vitrine-update.bin";
    state.customUpdateProgress = {
      phase: "ready",
      version,
      received: 100,
      total: 100,
      progress: 100,
      filename,
      path: `C:\\Users\\mock\\AppData\\Vitrine\\cache\\updates\\v${version}\\${filename}`,
      error: "",
    };
    return json(state.customUpdateProgress);
  };
  native["Updater.progress"] = async () => json(state.customUpdateProgress);
  native["Updater.install"] = async () => {
    state.customUpdateInstallCalls += 1;
    if (state.failCustomUpdateInstall) {
      const msg = state.failCustomUpdateInstall;
      state.failCustomUpdateInstall = null;
      throw new Error(msg);
    }
    state.customUpdateProgress = { ...state.customUpdateProgress, phase: "installing" };
    return "installing";
  };
  native["Updater.dismiss"] = () => {
    state.customUpdateDismissCalls += 1;
    state.customUpdateProgress = {
      phase: "idle",
      version: "",
      received: 0,
      total: 0,
      progress: 0,
      filename: "",
      path: "",
      error: "",
    };
    return "ok";
  };

  // nsh/updater 测试替身：验证检查 → 下载 → 安装 / 退出时安装 / 前往发布页的完整流程。
  const updater: Record<string, {} | null | ((...args: any[]) => unknown)> = {
    checkForUpdate: async (_options?: unknown) => {
      state.updateCheckCalls += 1;
      if (state.failUpdateCheck) {
        const msg = state.failUpdateCheck;
        state.failUpdateCheck = null;
        throw new Error(msg);
      }
      return state.updateResult;
    },
    downloadUpdate: async (onProgress?: ((p: { received: number; total?: number | null }) => void) | null) => {
      state.updateDownloadCalls += 1;
      if (state.failUpdateDownload) {
        const msg = state.failUpdateDownload;
        state.failUpdateDownload = null;
        throw new Error(msg);
      }
      onProgress?.({ received: 42, total: 100 });
      onProgress?.({ received: 100, total: 100 });
    },
    installAndRestart: async () => {
      state.updateInstallCalls += 1;
      if (state.failUpdateInstall) {
        const msg = state.failUpdateInstall;
        state.failUpdateInstall = null;
        throw new Error(msg);
      }
    },
    installOnQuit: async () => {
      state.updateInstallOnQuitCalls += 1;
    },
    shellInfo: () => ({ version: "0.8.0", build: 16, nshVersion: "0.12.0", packages: false }),
  };

  return {
    modules: {
      "vitrine-native": native,
      "nsh/desktop": desktop,
      "nsh/updater": updater,
    },
    state,
  };
}

// ---- 测试里驱动任务状态 -----------------------------------------------------------------

export function addTask(state: MockState, id: string, overrides?: Partial<DownloadTask>): DownloadTask {
  const t: DownloadTask = {
    id,
    pluginId: SITE_ID,
    pluginName: "示例站点",
    postId: "p-001",
    title: `任务 ${id}`,
    kind: "single",
    status: "running",
    progress: 40,
    bytesDone: 4096,
    bytesTotal: 10240,
    speedBps: 2048,
    filePath: null,
    error: null,
    password: null,
    createdAtMs: 1767200000000,
    updatedAtMs: 1767200000000,
    ...overrides,
  };
  state.tasks.push(t);
  return t;
}

export function setTask(state: MockState, id: string, patch: Partial<DownloadTask>) {
  const t = state.tasks.find((x) => x.id === id);
  if (t) Object.assign(t, patch);
}

export function baseNameOf(path: string): string {
  return baseName(path);
}

