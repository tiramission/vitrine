// Vitrine 界面层无头测试：用内存宿主（tests/mock-host.ts）替换 vitrine-native 与文件选择器，
// 覆盖 README「验收对照」里的首次安装、浏览筛选、分页去重、密码帖、灯箱、视频、下载闭环、插件管理与设置。
import { expect, open, test, type App } from "nsh/test";
import type { OpenOptions } from "nsh/test";
import {
  addTask,
  FIXTURE_CATEGORIES,
  fixturePlugin,
  makeHost,
  setTask,
  NEW_SITE_ID,
  SITE_ID,
  type MockHost,
} from "./tests/mock-host";
import {
  initialPlaybackMode,
  isRemoteHttpUrl,
  isStreamingVideoUrl,
  mediaFileUri,
  nextPlaybackFallback,
  prefersRemotePlayback,
  videoErrorText,
} from "./src/media-path";

async function openApp(host: MockHost, options?: Partial<OpenOptions>): Promise<App> {
  return await open("./App.tsx", {
    modules: host.modules,
    clock: {},
    platform: "windows",
    width: 1280,
    height: 840,
    ...options,
  });
}

function joined(app: App, selector?: string): string {
  return app.texts(selector).join(" | ");
}

const NEW_PLUGIN_PATH = "C:\\plugins\\new-site-1.0.0.wasm";
const NEW_PLUGIN_UPDATE_PATH = "C:\\plugins\\new-site-1.1.0.wasm";

// ---------------------------------------------------------------------------
// 首次安装 / 空画廊
// ---------------------------------------------------------------------------

test("空画廊：没有插件时给出引导，安装向导完成首次安装后站点出现在侧栏", async () => {
  const host = makeHost({ plugins: [], pickFile: NEW_PLUGIN_PATH });
  const app = await openApp(host);
  await app.waitFor("text:空画廊");
  expect(app.shows("id:desktop-rail")).toBe(true);
  expect(app.shows("id:empty-install")).toBe(true);
  expect(joined(app)).toContain("Vitrine 本身不内置任何站点");
  expect(host.state.plugins).toHaveLength(0);
  expect(host.state.listCalls).toHaveLength(0);

  // 空画廊的“安装插件…”直接跳到插件页并弹出文件选择器
  await app.press("id:empty-install");
  await app.waitFor("id:install-dialog");
  expect(host.state.inspectCalls).toEqual([NEW_PLUGIN_PATH]);
  const dialog = joined(app, "id:install-dialog");
  expect(dialog).toContain("安装插件：新站点");
  expect(dialog).toContain("v1.0.0");
  expect(dialog).toContain("插件 API v1");
  expect(dialog).toContain("作者 Tester");
  expect(dialog).toContain("new-site-1.0.0.wasm");
  expect(dialog).toContain("数据请求域名");
  expect(dialog).toContain("new.fixture.test、api.new.fixture.test");
  expect(dialog).toContain("cdn.new.fixture.test");
  expect(dialog).toContain("媒体 Referer");
  expect(dialog).toContain("本地存储配额");
  expect(dialog).toContain("组件 sha256：00112233445566778899aabb");

  // 确认安装：挂起宿主返回，展示真实的安装中状态；完成后立即收起对话框并提示
  host.state.holdInstall = true;
  const pressing = app.press("id:install-confirm");
  await app.waitFor("id:install-progress");
  const installing = joined(app, "id:install-progress");
  expect(installing).toContain("正在安装插件…");
  expect(installing).toContain("正在写入插件并注册站点");
  expect(app.texts("id:install-confirm")).toContain("正在安装…");
  host.state.releaseInstall?.();
  await pressing;
  await app.waitFor("text:已安装「新站点」v1.0.0");
  expect(host.state.plugins.map((p) => p.id)).toEqual([NEW_SITE_ID]);
  expect(host.state.installPendingCalls).toHaveLength(1);
  expect(host.state.installCalls).toEqual([NEW_PLUGIN_PATH]);
  expect(app.shows("id:install-dialog")).toBe(false);
  // 新站点自动成为当前来源：工具条摘要更新，新站点没有帖子时浏览页展示空列表提示
  await app.waitFor("text:这个站点还没有内容");
  expect(joined(app, "id:browse-head")).toContain("全部作品");
  expect(joined(app, "id:browse-head")).toContain("来自 新站点");
  expect(app.shows("id:install-dialog")).toBe(false);
});

test("非法插件：检查失败给出具体原因且不写入插件列表", async () => {
  const host = makeHost({ plugins: [], pickFile: "C:\\plugins\\bad-component.wasm" });
  const app = await openApp(host);
  await app.waitFor("text:空画廊");
  await app.press("id:nav-plugins");
  await app.waitFor("id:plugins-page");
  expect(app.shows("text:还没有安装插件")).toBe(true);

  await app.press("id:install-plugin");
  await app.waitFor("id:inspect-error-dialog");
  let texts = joined(app, "id:inspect-error-dialog");
  expect(texts).toContain("无法安装插件");
  expect(texts).toContain("不是合法的 WebAssembly 组件：缺少 vitrine:site/site-api 导出");
  await app.press("text:知道了");
  await app.waitFor("id:plugins-page");
  expect(app.shows("id:inspect-error-dialog")).toBe(false);
  expect(host.state.plugins).toHaveLength(0);

  // 接口版本过新
  host.state.pickFile = "C:\\plugins\\bad-api.wasm";
  await app.press("id:install-plugin");
  await app.waitFor("id:inspect-error-dialog");
  texts = joined(app, "id:inspect-error-dialog");
  expect(texts).toContain("插件接口版本不受支持");
  expect(texts).toContain("宿主只支持 API v1");
  await app.press("text:知道了");
  expect(host.state.plugins).toHaveLength(0);
  expect(host.state.installCalls).toEqual([]);

  // 取消文件选择：什么都不发生
  host.state.pickFile = null;
  await app.press("id:install-plugin");
  await app.wait(50);
  expect(app.shows("id:install-dialog")).toBe(false);
  expect(app.shows("id:inspect-error-dialog")).toBe(false);
});

test("更新与降级：预览展示已安装版本、版本变化与降级警告", async () => {
  const host = makeHost({
    plugins: [fixturePlugin(), fixturePlugin({ id: NEW_SITE_ID, name: "新站点", version: "1.0.0", enabled: true })],
    pickFile: NEW_PLUGIN_UPDATE_PATH,
  });
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-plugins");
  await app.waitFor(`id:plugin-${NEW_SITE_ID}`);

  await app.press("id:install-plugin");
  await app.waitFor("id:install-dialog");
  let dialog = joined(app, "id:install-dialog");
  expect(dialog).toContain("更新插件：新站点");
  expect(dialog).toContain("已安装 v1.0.0，将更新为 v1.1.0。插件数据会保留。");
  expect(dialog).toContain("版本变化");
  expect(dialog).toContain("新增媒体主机 cdn.new.fixture.test");
  expect(app.texts("id:install-confirm")).toContain("更新");

  // 确认更新后版本刷新
  await app.press("id:install-confirm");
  await app.waitFor("text:已更新「新站点」v1.1.0");
  expect(host.state.plugins.find((p) => p.id === NEW_SITE_ID)?.version).toBe("1.1.0");
  await app.wait(30);
  expect(app.shows("id:install-dialog")).toBe(false);

  // 降级预览有单独警告与按钮文案
  host.state.pickFile = "C:\\plugins\\new-site-legacy.wasm";
  await app.press("id:install-plugin");
  await app.waitFor("id:install-dialog");
  dialog = joined(app, "id:install-dialog");
  expect(dialog).toContain("更新插件：新站点");
  expect(dialog).toContain("这是一次降级：已安装 v1.1.0，将替换为 v1.0.0。");
  expect(dialog).toContain("降级为旧版本");
  expect(app.texts("id:install-confirm")).toContain("降级安装");
});

// ---------------------------------------------------------------------------
// 浏览：分类树、游标分页、搜索、空结果与限流重试
// ---------------------------------------------------------------------------

test("浏览：分类树、游标分页去重、搜索与清除筛选", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.waitFor("id:post-p-001");
  expect(host.state.listCalls[0]).toMatchObject({
    pluginId: SITE_ID,
    cursor: null,
    limit: 15,
    query: null,
    category: null,
  });
  expect(host.state.listCalls[0].seen).toEqual([]);

  // 主视图：标题右侧直接放纯文字分类 tabs，来源与完整分类树/标签收在弹层
  expect(app.shows("id:browse-head")).toBe(true);
  expect(app.shows("id:browse-categories")).toBe(true);
  expect(app.shows("id:browse-toolbar")).toBe(false);
  expect(app.shows(`id:cat-${SITE_ID}-cat-night`)).toBe(false);
  expect(app.shows(`id:site-${SITE_ID}`)).toBe(false);
  await app.press("id:browse-filter");
  await app.waitFor("id:filter-sheet");

  // 分类树：section 是分组标签不是按钮；分类/标签是带计数的可点条目
  expect(app.shows(`id:cat-${SITE_ID}-sec-city`)).toBe(false);
  expect(app.shows(`id:cat-${SITE_ID}-cat-night`)).toBe(true);
  expect(app.shows(`id:cat-${SITE_ID}-cat-street`)).toBe(true);
  expect(joined(app, `id:cat-${SITE_ID}-cat-night`)).toContain("夜景");
  expect(joined(app, `id:cat-${SITE_ID}-cat-night`)).toContain("8");
  await app.press("id:filter-sheet-close");
  await app.wait(80);
  expect(app.shows("id:filter-sheet")).toBe(false);

  // 第一页 15 条，还有下一页
  expect(app.shows("id:post-p-001")).toBe(true);
  expect(app.shows("id:post-p-015")).toBe(true);
  expect(app.shows("id:post-p-016")).toBe(false);
  expect(app.texts()).toContain("加载更多");

  // 滚动到底触发加载更多；模拟“边界重复”的插件返回应按 id 去重
  await app.scroll("id:browse-scroll", 4200);
  await app.waitFor("text:已经到底了 · 共 18 篇");
  expect(host.state.listCalls.length).toBeGreaterThanOrEqual(2);
  const second = host.state.listCalls[1];
  expect(second.cursor).toBe("cursor-15");
  expect(second.seen).toEqual(["cursor-15"]);
  expect(second.limit).toBe(15);
  await app.waitFor("id:post-p-018");
  expect(app.count("id:post-p-015")).toBe(1);
  expect(app.shows("id:post-p-016")).toBe(true);

  // 按分类筛选：只保留“夜景”（8 篇）；标题切换为分类名，分类 tabs 保持选中态
  await app.press("id:browse-filter");
  await app.waitFor("id:filter-sheet");
  await app.press(`id:cat-${SITE_ID}-cat-night`);
  await app.press("id:filter-sheet-done");
  await app.waitFor("text:已经到底了 · 共 8 篇");
  expect(host.state.listCalls[host.state.listCalls.length - 1].category).toBe("cat-night");
  expect(host.state.listCalls[host.state.listCalls.length - 1].cursor).toBeNull();
  expect(app.shows("id:post-p-002")).toBe(false);
  expect(app.shows("id:post-p-001")).toBe(true);
  expect(joined(app, "id:browse-head")).toContain("夜景");
  expect(joined(app, "id:browse-category-cat-night")).toContain("夜景");

  // 搜索（320ms 防抖后再请求）：在“夜景”分类内搜“城市”只剩“城市夜景”一篇
  await app.type("id:browse-search", "城市");
  await app.wait(420);
  await app.waitFor("id:post-p-001");
  expect(joined(app)).toContain("搜索匹配");
  const searchCall = host.state.listCalls[host.state.listCalls.length - 1];
  expect(searchCall.query).toBe("城市");
  expect(searchCall.category).toBe("cat-night"); // 分类 + 搜索可组合
  await app.waitFor("id:post-p-001");
  expect(app.shows("id:post-p-003")).toBe(false);

  // 清除筛选：点「全部」tab 并清空搜索框
  await app.press("id:browse-category-all");
  await app.clear("id:browse-search");
  await app.wait(420);
  const cleared = host.state.listCalls[host.state.listCalls.length - 1];
  expect(cleared.query).toBe(null);
  expect(cleared.category).toBe(null);
  await app.waitFor("id:post-p-001");
  expect(host.state.listCalls[host.state.listCalls.length - 1].cursor).toBeNull();

  // 空结果：搜索不存在的内容 → 空态 + 清除筛选按钮
  await app.type("id:browse-search", "不存在的关键词");
  await app.wait(420);
  await app.waitFor("text:没有匹配的图集");
  expect(joined(app)).toContain("换一个关键词试试");
  await app.press("text:清除筛选");
  await app.wait(100);
  await app.waitFor("id:post-p-001");
  expect(app.value("id:browse-search")).toBe("");
});

test("浏览：分类 tabs 只显示少量顶层分类，完整分类与标签收在筛选弹层", async () => {
  const host = makeHost();
  const manyCategories = [
    ...FIXTURE_CATEGORIES,
    ...Array.from({ length: 24 }, (_, i) => ({
      id: `cat-many-${i}`,
      name: `分类 ${i}`,
      kind: "folder" as const,
      parent: null,
      count: i + 1,
    })),
    ...Array.from({ length: 18 }, (_, i) => ({
      id: `tag-many-${i}`,
      name: `标签 ${i}`,
      kind: "tag" as const,
      parent: null,
      count: i + 1,
    })),
  ];
  host.state.categories[SITE_ID] = manyCategories;
  const app = await openApp(host);
  await app.waitFor("id:post-p-001");

  // 主视图：标题右侧只放少量纯文字分类 tabs；完整分类树与标签收在筛选弹层
  await app.waitFor("id:browse-categories");
  expect(app.shows("id:browse-toolbar")).toBe(false);
  expect(app.shows("id:browse-head")).toBe(true);
  expect(joined(app, "id:browse-head")).toContain("全部作品");
  expect(app.shows("id:browse-category-cat-night")).toBe(true);
  expect(app.shows(`id:cat-${SITE_ID}-cat-night`)).toBe(false);
  expect(app.shows(`id:cat-${SITE_ID}-cat-many-0`)).toBe(false);
  expect(app.shows(`id:cat-${SITE_ID}-tag-many-0`)).toBe(false);
  expect(app.shows(`id:site-${SITE_ID}`)).toBe(false);

  // 来源收在顶部来源按钮里：点开筛选弹层后列出全部来源，关闭后不占主视图
  await app.press("id:top-source");
  await app.waitFor("id:filter-sheet");
  await app.waitFor(`id:site-${SITE_ID}`);
  expect(app.shows(`id:site-${SITE_ID}`)).toBe(true);
  await app.press("id:filter-sheet-close");
  await app.wait(60);
  expect(app.shows("id:filter-sheet")).toBe(false);

  // 打开筛选弹层后，分类/标签在可滚动区域内完整可选
  await app.press("id:browse-filter");
  await app.waitFor("id:filter-sheet");
  await app.waitFor("id:filter-sheet-scroll");
  await app.waitFor(`id:cat-${SITE_ID}-cat-many-0`);
  await app.waitFor(`id:site-${SITE_ID}`);
  expect(app.shows(`id:cat-${SITE_ID}-cat-many-0`)).toBe(true);
  expect(app.shows(`id:site-${SITE_ID}`)).toBe(true);

  // 选中一个分类后关闭弹层：标题切换为分类名，分类 tabs 仍保持一行
  await app.press(`id:cat-${SITE_ID}-cat-night`);
  await app.press("id:filter-sheet-done");
  await app.wait(80);
  expect(app.shows("id:filter-sheet")).toBe(false);
  expect(joined(app, "id:browse-head")).toContain("夜景");
  expect(app.shows(`id:cat-${SITE_ID}-cat-many-0`)).toBe(false);
  await app.press("id:browse-category-all");
  await app.waitFor("id:post-p-001");
  expect(joined(app, "id:browse-head")).toContain("全部作品");
});

test("纸墨浏览：首屏直接进入画廊，无 Bento 统计、装饰磁贴与继续浏览卡", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:post-p-001");
  expect(app.shows("id:top-nav")).toBe(true);
  expect(app.shows("id:browse-head")).toBe(true);
  expect(app.shows("id:browse-toolbar")).toBe(false);
  // 旧 Prism 的 Bento 首屏、彩色统计磁贴与继续浏览卡全部移除
  expect(app.shows("id:feature-post-p-001")).toBe(false);
  expect(app.shows("id:stat-total")).toBe(false);
  expect(app.shows("id:stat-categories")).toBe(false);
  expect(app.shows("id:recent-post-p-001")).toBe(false);
  // 第一条内容就是作品卡：点击直接进入查看器，关闭后仍回到干净的画廊网格
  expect(joined(app, "id:post-p-001")).toContain("城市夜景");
  const head = app.layout("id:browse-head");
  expect(head).toBeTruthy();
  expect(head!.height).toBeLessThanOrEqual(96);
  const first = app.layout("id:post-p-001");
  expect(first).toBeTruthy();
  expect(head!.y + head!.height).toBeLessThanOrEqual(first!.y + 24);
  await app.press("id:post-p-001");
  await app.waitFor("id:viewer");
  await app.press("id:viewer-info-toggle");
  await app.waitFor("id:viewer-info");
  expect(joined(app, "id:viewer-info")).toContain("城市夜景");
  expect(app.shows("id:detail-page")).toBe(false);
  await app.press("id:viewer-close");
  await app.waitFor("id:browse-page");
  expect(app.shows("id:viewer")).toBe(false);
  expect(app.shows("id:post-p-001")).toBe(true);
  expect(app.shows("id:recent-post-p-001")).toBe(false);
});

test("浏览：限流错误展示等待建议，重试恢复", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:post-p-001");

  host.state.failList = { code: "rate-limited", message: "站点限流", retryAfterMs: 30000 };
  await app.press("id:browse-refresh");
  await app.waitFor("text:列表加载失败");
  const text = joined(app);
  expect(text).toContain("请求过于频繁，站点限制了访问速度");
  expect(text).toContain("站点限流");
  expect(text).toContain("建议等待约 30 秒后重试");

  // 限流只触发一次，重试后恢复
  await app.press("text:重试");
  await app.waitFor("id:post-p-001");
  expect(app.shows("text:列表加载失败")).toBe(false);
});

// ---------------------------------------------------------------------------
// 图集直达查看器、密码帖、视频与失败兜底
// ---------------------------------------------------------------------------

test("图集直达查看器：媒体优先无侧栏、可呼出信息抽屉、更多下载与链接、缩放切换与键盘导航", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:post-p-001");

  // 点击作品卡直接进入全屏查看器：没有独立详情长页，也没有二次「打开媒体」入口
  await app.press("id:post-p-001");
  await app.waitFor("id:viewer");
  await app.waitFor("id:viewer-image");
  expect(app.shows("id:detail-page")).toBe(false);
  expect(app.shows("id:media-open-0")).toBe(false);
  expect(joined(app)).toContain("1 / 4");
  expect(app.texts("id:viewer-zoom-label")).toEqual(["100%"]);

  // 媒体优先：桌面默认收起信息抽屉，不再常驻文章式侧栏与底部全宽大按钮
  expect(app.shows("id:viewer-info")).toBe(false);
  expect(app.shows("id:viewer-info-toggle")).toBe(true);
  expect(app.shows("id:viewer-thumbs")).toBe(true);
  expect(app.shows("id:viewer-thumb-3")).toBe(true);
  expect(app.layout("id:viewer-thumbs")!.height).toBeLessThanOrEqual(58);
  // 全局自绘窗口按钮：查看器顶栏自带最小化 / 最大化 / 关闭，并与右侧媒体图标错开（不再靠 100px 避让原生 caption）
  expect(app.shows("id:viewer-window-controls")).toBe(true);
  expect(app.shows("id:viewer-window-minimize")).toBe(true);
  expect(app.shows("id:viewer-window-maximize")).toBe(true);
  expect(app.shows("id:viewer-window-close")).toBe(true);
  const viewerMore = app.layout("id:viewer-more")!;
  const viewerWin = app.layout("id:viewer-window-controls")!;
  expect(viewerWin.x).toBeGreaterThanOrEqual(viewerMore.x + viewerMore.width);
  const viewerHeader = app.layout("id:viewer-header")!;
  expect(viewerWin.x + viewerWin.width).toBeLessThanOrEqual(viewerHeader.x + viewerHeader.width + 1);

  // 点「信息」呼出 328px 暗色信息抽屉，快捷操作前置，正文默认折叠可展开
  await app.press("id:viewer-info-toggle");
  await app.waitFor("id:viewer-info");
  const info = joined(app, "id:viewer-info");
  expect(info).toContain("城市夜景");
  expect(info).toContain("城市夜景 的简介");
  expect(info).toContain("夜晚的城市灯光");
  expect(info).toContain("夜景");
  expect(info).toContain("胶片");
  expect(Math.abs(app.layout("id:viewer-info")!.width - 328)).toBeLessThanOrEqual(1);
  expect(app.shows("id:viewer-open-source")).toBe(true);
  expect(app.shows("id:viewer-download-info")).toBe(true);
  expect(app.shows("id:viewer-body-toggle")).toBe(true);
  await app.press("id:viewer-body-toggle");
  expect(joined(app, "id:viewer-info")).toContain("第二段用于验证正文换行。");
  await app.press("id:viewer-info-close");
  await app.wait(60);
  expect(app.shows("id:viewer-info")).toBe(false);

  // 「作品详情」对话框：规格信息 + 快捷操作 + 正文全文 + 附加下载项、解压密码与相关链接
  await app.press("id:viewer-more");
  await app.waitFor("id:viewer-more-dialog");
  const more = joined(app, "id:viewer-more-dialog");
  expect(more).toContain("第二段用于验证正文换行。");
  expect(more).toContain("附加下载（2）");
  expect(more).toContain("整帖 ZIP（网盘链接）");
  expect(more).toContain("解压密码：vitrine");
  expect(more).toContain("作者主页");
  expect(more).toContain("图片");
  expect(more).toContain("夜景");
  expect(app.shows("id:viewer-more-open-source")).toBe(true);
  expect(app.shows("id:viewer-copy-source")).toBe(true);
  expect(app.shows("id:download-album")).toBe(true);
  expect(app.shows("id:download-option-0")).toBe(true);
  expect(app.shows("id:download-option-1")).toBe(true);
  expect(app.shows("id:viewer-link-0")).toBe(true);
  await app.press("id:viewer-more-close");
  await app.wait(60);
  expect(app.shows("id:viewer-more-dialog")).toBe(false);

  // 缩放
  await app.press("id:viewer-zoom-in");
  expect(app.texts("id:viewer-zoom-label")).toEqual(["125%"]);
  await app.press("id:viewer-actual");
  expect(app.texts("id:viewer-zoom-label")).toEqual(["100%"]);
  await app.press("id:viewer-zoom-out");
  expect(app.texts("id:viewer-zoom-label")).toEqual(["80%"]);
  await app.press("id:viewer-fit");
  expect(app.texts("id:viewer-zoom-label")).toEqual(["100%"]);

  // 切换媒体：第 4 项是视频，不显示图片缩放按钮
  await app.press("id:viewer-next");
  expect(joined(app)).toContain("2 / 4");
  await app.press("id:viewer-next");
  await app.press("id:viewer-next");
  expect(joined(app)).toContain("4 / 4");
  await app.waitFor("id:viewer-video");
  expect(app.shows("id:viewer-image")).toBe(false);
  expect(app.shows("id:viewer-zoom-in")).toBe(false);
  expect(app.shows("id:viewer-fit")).toBe(false);

  // 键盘导航
  await app.keyboard.press("arrowleft");
  expect(joined(app)).toContain("3 / 4");
  expect(app.shows("id:viewer-image")).toBe(true);
  await app.keyboard.press("arrowright");
  expect(joined(app)).toContain("4 / 4");
  await app.keyboard.press("arrowleft");
  await app.keyboard.press("escape");
  await app.wait(30);
  expect(app.shows("id:viewer")).toBe(false);
  expect(app.shows("id:browse-page")).toBe(true);
  expect(app.shows("id:detail-page")).toBe(false);
});

test("密码帖：错误密码提示并保留输入，正确密码解锁后直接进入查看器", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:post-p-003");

  await app.press("id:post-p-003");
  await app.waitFor("id:unlock-dialog");
  let dialog = joined(app, "id:unlock-dialog");
  expect(dialog).toContain("巷尾的灯");
  expect(dialog).toContain("需要访问密码才能查看媒体与下载项");
  expect(app.shows("id:viewer")).toBe(false);

  // 错误密码
  await app.type("id:unlock-input", "wrong-pass");
  await app.press("id:unlock-submit");
  await app.wait(50);
  dialog = joined(app, "id:unlock-dialog");
  expect(dialog).toContain("密码错误或无权访问");
  expect(dialog).toContain("密码不正确，请再试一次");
  expect(app.shows("id:unlock-dialog")).toBe(true);
  expect(app.value("id:unlock-input")).toBe("wrong-pass");

  // 正确密码：解锁后直接进入查看器，正文与媒体都在查看器里
  await app.clear("id:unlock-input");
  await app.type("id:unlock-input", "vitrine");
  await app.press("id:unlock-submit");
  await app.waitFor("text:已解锁");
  await app.waitFor("id:viewer");
  expect(app.shows("id:unlock-dialog")).toBe(false);
  expect(app.shows("id:detail-page")).toBe(false);
  expect(joined(app)).toContain("1 / 2");
  await app.press("id:viewer-info-toggle");
  await app.waitFor("id:viewer-info");
  const info = joined(app, "id:viewer-info");
  expect(info).toContain("巷尾的灯");
  expect(info).toContain("巷尾的灯 解锁后的正文内容。");
  await app.waitFor("id:viewer-image");
});

test("视频图集：直接进入查看器播放，无媒体帖给出轻量提示", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:post-p-004");

  await app.press("id:post-p-004");
  await app.waitFor("id:viewer");
  await app.waitFor("id:viewer-video");
  expect(app.shows("id:detail-page")).toBe(false);
  expect(app.shows("id:viewer-video-play")).toBe(true);
  expect(app.shows("id:viewer-video-seek")).toBe(true);
  expect(app.shows("id:viewer-video-mute")).toBe(true);
  expect(app.shows("id:viewer-video-volume")).toBe(true);
  expect(app.shows("label:播放视频")).toBe(true);
  await app.press("id:viewer-info-toggle");
  await app.waitFor("id:viewer-info");
  expect(joined(app, "id:viewer-info")).toContain("雨夜短片");
  await app.press("id:viewer-info-close");
  await app.wait(50);

  // 切换播放/暂停
  await app.press("id:viewer-video-play");
  await app.wait(30);
  expect(app.shows("label:暂停视频")).toBe(true);
  await app.press("id:viewer-video-play");
  await app.wait(30);
  expect(app.shows("label:播放视频")).toBe(true);

  // 静音切换
  await app.press("id:viewer-video-mute");
  await app.wait(30);
  expect(app.shows("label:取消静音")).toBe(true);

  // 「更多」里保留附加下载项
  await app.press("id:viewer-more");
  await app.waitFor("id:viewer-more-dialog");
  expect(joined(app, "id:viewer-more-dialog")).toContain("原始视频");
  await app.press("id:viewer-more-close");
  await app.wait(50);
  await app.press("id:viewer-close");
  await app.waitFor("id:browse-page");

  // 无媒体帖：留在画廊并弹出轻量提示，不进入空查看器
  await app.waitFor("id:post-p-013");
  await app.press("id:post-p-013");
  await app.waitFor("id:post-open-dialog");
  const empty = joined(app, "id:post-open-dialog");
  expect(empty).toContain("没有可展示的媒体");
  expect(empty).toContain("该帖子没有可展示的媒体。");
  expect(app.shows("id:viewer")).toBe(false);
  expect(app.shows("id:download-album")).toBe(false);
  await app.press("id:post-open-close");
  await app.wait(50);
  expect(app.shows("id:post-open-dialog")).toBe(false);
  expect(app.shows("id:browse-page")).toBe(true);
});

test("桌面视频：HLS / DASH 直连不请求缓存，普通远端视频缓存失败自动回退远端", async () => {
  // 1) 流媒体地址在所有平台都直接远端播放，不进入本地缓存。
  const streamHost = makeHost();
  streamHost.state.videoUrlOverride = "https://cdn.example.com/a/master.m3u8?token=1";
  const streamApp = await openApp(streamHost);
  await streamApp.waitFor("id:post-p-004");
  await streamApp.press("id:post-p-004");
  await streamApp.waitFor("id:viewer-video");
  await streamApp.wait(80);
  expect(streamHost.state.cacheMediaCalls.some((c) => c.includes("master.m3u8"))).toBe(false);
  expect(streamApp.shows("id:viewer-video-preparing")).toBe(false);
  expect(streamApp.shows("id:viewer-video-cache-error")).toBe(false);

  // 2) 桌面普通 HTTP(S) 视频缓存失败时自动切到远端直连，不再停在缓存错误层。
  const fallbackHost = makeHost();
  fallbackHost.state.videoUrlOverride = "https://cdn.example.com/a/clip.mp4";
  fallbackHost.state.failCacheMedia = "clip.mp4";
  const fallbackApp = await openApp(fallbackHost);
  await fallbackApp.waitFor("id:post-p-004");
  await fallbackApp.press("id:post-p-004");
  await fallbackApp.waitFor("id:viewer-video");
  await fallbackApp.wait(120);
  expect(fallbackHost.state.cacheMediaCalls.some((c) => c.includes("clip.mp4"))).toBe(true);
  expect(fallbackApp.shows("id:viewer-video-preparing")).toBe(false);
  expect(fallbackApp.shows("id:viewer-video-cache-error")).toBe(false);
});

test("图集加载失败：轻量对话框给出原因并可重试或返回列表", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:post-p-002");
  host.state.failDetail = { code: "not-found", message: "帖子不存在或已被删除" };
  await app.press("id:post-p-002");
  await app.waitFor("id:post-open-dialog");
  const text = joined(app, "id:post-open-dialog");
  expect(text).toContain("详情加载失败");
  expect(text).toContain("内容不存在");
  expect(text).toContain("帖子不存在或已被删除");
  expect(app.shows("id:viewer")).toBe(false);
  expect(app.shows("id:detail-page")).toBe(false);
  await app.press("id:post-open-close");
  await app.wait(40);
  expect(app.shows("id:post-open-dialog")).toBe(false);
  expect(app.shows("id:browse-page")).toBe(true);
});

// ---------------------------------------------------------------------------
// 下载闭环
// ---------------------------------------------------------------------------

test("下载闭环：媒体/图集/网盘链接入队，轮询推进，完成后提示并带解压密码操作", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:post-p-001");
  await app.press("id:post-p-001");
  await app.waitFor("id:viewer");
  await app.waitFor("id:viewer-image");

  // 1) 当前媒体（查看器顶部安静图标按钮）
  await app.press("id:viewer-download");
  await app.waitFor("text:已加入下载队列");
  expect(host.state.tasks).toHaveLength(1);
  expect(host.state.tasks[0]).toMatchObject({ kind: "single", postId: "p-001", status: "queued" });

  // 2-4) 整帖 ZIP、网盘下载项与直链下载项都在「更多」对话框里
  await app.press("id:viewer-more");
  await app.waitFor("id:viewer-more-dialog");
  await app.press("id:download-album");
  await app.waitFor("text:已加入下载队列：图集打包为 ZIP");
  expect(host.state.tasks[1]).toMatchObject({ kind: "album", postId: "p-001" });
  expect(host.state.tasks[1].title).toBe("城市夜景.zip");

  // 网盘下载项（非直链，带解压密码）
  await app.press("id:download-option-0");
  await app.waitFor("text:已加入下载队列：整帖 ZIP（网盘链接）");
  expect(host.state.tasks[2]).toMatchObject({ kind: "external", password: "vitrine" });
  const opt = JSON.parse(host.state.enqueueExternalOptions[0]) as Record<string, string>;
  expect(opt.url).toBe("https://pan.fixture.test/s/city-night");
  expect(opt.password).toBe("vitrine");
  expect(opt.filename).toBe("城市夜景.zip");

  // 直链下载项
  await app.press("id:download-option-1");
  await app.waitFor("text:已加入下载队列：直链 ZIP");
  expect(host.state.tasks[3]).toMatchObject({ kind: "external", password: null });
  await app.wait(30);
  await app.press("id:viewer-more-close");
  await app.wait(50);
  await app.press("id:viewer-close");
  await app.waitFor("id:browse-page");

  // 侧栏“下载中心”徽标显示进行中数量
  expect(joined(app, "id:nav-downloads")).toContain("4");

  // 打开下载中心
  await app.press("id:nav-downloads");
  await app.waitFor("id:downloads-page");
  const ids = host.state.tasks.map((t) => t.id);
  for (const id of ids) await app.waitFor(`id:task-${id}`);
  expect(joined(app, "id:downloads-page")).toContain("共 4 个任务");
  // 外部任务的解压密码直接展示
  expect(joined(app, `id:task-${ids[2]}`)).toContain("解压密码：vitrine");

  // 任务推进：轮询 500ms 后更新进度
  setTask(host.state, ids[0], {
    status: "running",
    progress: 62,
    bytesDone: 12000,
    bytesTotal: 20480,
    speedBps: 4096,
  });
  await app.wait(560);
  await app.waitFor("text:62%");
  const row = joined(app, `id:task-${ids[0]}`);
  expect(row).toContain("下载中");
  expect(row).toContain("11.7 KB / 20.0 KB");

  // 完成：toast 带「复制密码」操作（有解压密码的任务）
  setTask(host.state, ids[2], {
    status: "done",
    progress: 100,
    filePath: "C:\\Users\\mock\\Downloads\\Vitrine\\城市夜景.zip",
  });
  await app.wait(560);
  await app.waitFor("text:下载完成：整帖 ZIP（网盘链接）（解压密码：vitrine）");
  const toastText = joined(app);
  expect(toastText).toContain("解压密码：vitrine");
  await app.press("text:复制密码");
  await app.wait(30);
  expect(app.clipboard()).toBe("vitrine");

  // 已完成任务可打开所在文件夹
  await app.press(`id:task-open-${ids[2]}`);
  await app.wait(30);
  expect(host.state.openedTasks).toContain(ids[2]);
  expect(joined(app, `id:task-${ids[2]}`)).toContain("已完成");

  // 取消排队任务
  await app.press(`id:task-cancel-${ids[1]}`);
  await app.wait(50);
  expect(host.state.tasks[1].status).toBe("cancelled");
  expect(joined(app, `id:task-${ids[1]}`)).toContain("已取消");

  // 重试已取消任务
  await app.press(`id:task-retry-${ids[1]}`);
  await app.wait(50);
  expect(host.state.tasks[1].status).toBe("queued");
  expect(joined(app, `id:task-${ids[1]}`)).toContain("排队中");

  // 失败任务：toast 含错误原因，可重试
  setTask(host.state, ids[3], { status: "failed", error: "网络中断，请检查代理设置" });
  await app.wait(560);
  await app.waitFor("text:下载失败：直链 ZIP：网络中断，请检查代理设置");
  expect(joined(app)).toContain("网络中断，请检查代理设置");
  const failedRow = joined(app, `id:task-${ids[3]}`);
  expect(failedRow).toContain("失败");
  expect(app.shows(`id:task-retry-${ids[3]}`)).toBe(true);
});

test("移动端：下载中心列表滚动位置在轮询刷新后保持稳定", async () => {
  const host = makeHost();
  for (let i = 1; i <= 16; i++) {
    addTask(host.state, `t${String(i).padStart(2, "0")}`, {
      title: `长列表任务 ${i}.zip`,
      kind: "album",
      status: "running",
      progress: 30,
      bytesDone: 2048,
      bytesTotal: 10240,
      createdAtMs: 1767200000000 + i * 1000,
    });
  }
  const app = await openApp(host, PHONE);
  await app.waitFor("id:post-p-001");
  await app.press("id:nav-downloads");
  await app.waitFor("id:downloads-page");
  await app.waitFor("id:task-t01");
  const before = app.layout("id:task-t10");
  expect(before).toBeTruthy();
  await app.scroll("id:downloads-scroll", 520);
  await app.wait(80);
  const scrolled = app.layout("id:task-t10");
  expect(scrolled).toBeTruthy();
  expect(scrolled!.y).toBeLessThan(before!.y - 300);
  // 轮询每 500ms 写入新的任务快照：Scroll 不应被重建，滚动位置保持不变。
  setTask(host.state, "t16", { progress: 55, bytesDone: 5632 });
  await app.wait(700);
  const afterPoll = app.layout("id:task-t10");
  expect(afterPoll).toBeTruthy();
  expect(Math.abs(afterPoll!.y - scrolled!.y)).toBeLessThan(2);
  expect(joined(app, "id:task-t16")).toContain("55%");
});

test("下载中心：空态与打开下载目录按钮", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-downloads");
  await app.waitFor("id:downloads-page");
  expect(app.shows("text:暂无下载任务")).toBe(true);
  expect(app.texts("id:nav-downloads")).not.toContain("1");
  await app.press("text:打开下载目录");
  await app.wait(30);
  expect(host.state.openDownloadDirCalls).toBe(1);
});

// ---------------------------------------------------------------------------
// 插件管理
// ---------------------------------------------------------------------------

test("插件管理：极简来源行、详情对话框承载权限/安装信息，启停、日志与卸载确认", async () => {
  const host = makeHost({
    plugins: [fixturePlugin(), fixturePlugin({ id: "second.site", name: "第二站点", enabled: true })],
  });
  const app = await openApp(host);
  await app.waitFor("id:top-source");
  await app.press("id:top-source");
  await app.waitFor("id:filter-sheet");
  expect(app.shows(`id:site-${SITE_ID}`)).toBe(true);
  expect(app.shows("id:site-second.site")).toBe(true);
  await app.press("id:filter-sheet-close");
  await app.wait(60);

  await app.press("id:nav-plugins");
  await app.waitFor(`id:plugin-${SITE_ID}`);
  let card = joined(app, `id:plugin-${SITE_ID}`);
  expect(card).toContain("示例站点");
  expect(card).toContain("v0.1.0");
  expect(card).toContain("已启用");
  expect(card).toContain("本地演示用的示例图集站点");
  expect(card).toContain(`${SITE_ID}  /  wasm32-wasi`);
  // 行内保持极简：权限、安装信息与日志/卸载都收进单一任务详情对话框
  expect(card).not.toContain("数据请求域名");
  expect(app.shows(`id:plugin-permissions-${SITE_ID}`)).toBe(false);

  await app.press(`id:plugin-details-${SITE_ID}`);
  await app.waitFor("id:plugin-details-dialog");
  let details = joined(app, "id:plugin-details-dialog");
  for (const feature of ["搜索", "分类", "密码帖", "附加下载"]) {
    expect(details).toContain(feature);
  }
  expect(details).toContain("数据请求域名（1）");
  expect(details).toContain("127.0.0.1:8123");
  expect(details).toContain("媒体域名（2）");
  expect(details).toContain("媒体 Referer");
  expect(details).toContain("不启用");
  expect(details).toContain("每插件");
  expect(details).toContain("安装时间");
  expect(details).toContain("2025-12-29");
  expect(details).toContain("abcdef012345");
  await app.press("text:关闭");
  await app.waitFor("id:plugins-page");
  expect(app.shows("id:plugin-details-dialog")).toBe(false);

  // 停用：活动站点回退到另一个站点，来源行状态随之更新
  await app.press(`id:plugin-switch-${SITE_ID}`);
  await app.waitFor("text:已停用「示例站点」");
  expect(host.state.plugins.find((p) => p.id === SITE_ID)?.enabled).toBe(false);
  await app.wait(30);
  card = joined(app, `id:plugin-${SITE_ID}`);
  expect(card).toContain("已停用");
  await app.press("id:nav-browse");
  await app.waitFor("id:top-source");
  expect(joined(app, "id:top-source")).toContain("第二站点");
  await app.press("id:nav-plugins");
  await app.waitFor(`id:plugin-${SITE_ID}`);

  // 启用：站点回到来源切换列表
  await app.press(`id:plugin-switch-${SITE_ID}`);
  await app.waitFor("text:已启用「示例站点」");
  expect(host.state.plugins.find((p) => p.id === SITE_ID)?.enabled).toBe(true);
  await app.press("id:nav-browse");
  await app.waitFor("id:top-source");
  await app.press("id:top-source");
  await app.waitFor("id:filter-sheet");
  await app.waitFor(`id:site-${SITE_ID}`);
  await app.press("id:filter-sheet-close");
  await app.wait(60);
  await app.press("id:nav-plugins");
  await app.waitFor(`id:plugin-${SITE_ID}`);

  // 查看日志：从来源详情对话框进入
  await app.press(`id:plugin-details-${SITE_ID}`);
  await app.waitFor("id:plugin-details-dialog");
  await app.press(`id:plugin-logs-${SITE_ID}`);
  await app.waitFor("id:logs-dialog");
  const logs = joined(app, "id:logs-dialog");
  expect(logs).toContain("插件日志：示例站点");
  expect(logs).toContain("插件已启用，开始后台调度");
  expect(logs).toContain("list-posts 第 2 页响应较慢（820ms）");

  // 复制日志
  await app.press("id:logs-copy");
  await app.wait(30);
  expect(app.clipboard()).toContain("插件已启用，开始后台调度");

  // 清空日志
  await app.press("id:logs-clear");
  await app.waitFor("text:日志已清空");
  expect(host.state.logs[SITE_ID]).toEqual([]);
  expect(joined(app, "id:logs-dialog")).toContain("暂无日志。插件被调用、请求网络或出错时会记录在这里。");
  await app.press("text:关闭");
  await app.wait(30);
  expect(app.shows("id:logs-dialog")).toBe(false);

  // 卸载：从详情对话框触发，需要二次确认（自绘确认框，不是系统原生弹窗）
  await app.press(`id:plugin-details-${SITE_ID}`);
  await app.waitFor("id:plugin-details-dialog");
  await app.waitFor(`id:plugin-uninstall-${SITE_ID}`);
  await app.press(`id:plugin-uninstall-${SITE_ID}`);
  await app.waitFor("id:confirm-dialog");
  const uninstallConfirm = joined(app, "id:confirm-dialog");
  expect(uninstallConfirm).toContain("卸载「示例站点」？");
  expect(uninstallConfirm).toContain("此操作不可撤销");
  expect(app.shows("id:confirm-cancel")).toBe(true);
  expect(app.shows("id:confirm-accept")).toBe(true);
  await app.press("id:confirm-accept");
  await app.waitFor("text:已卸载「示例站点」");
  expect(host.state.uninstallCalls).toEqual([SITE_ID]);
  expect(host.state.plugins.map((p) => p.id)).toEqual(["second.site"]);
  await app.wait(30);
  expect(app.shows(`id:plugin-${SITE_ID}`)).toBe(false);
  expect(app.shows("id:plugin-second.site")).toBe(true);
  await app.press("id:nav-browse");
  await app.waitFor("id:top-source");
  expect(joined(app, "id:top-source")).toContain("第二站点");
});

test("插件管理：取消卸载（Esc / 取消按钮）不会删除插件", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-plugins");
  await app.waitFor(`id:plugin-${SITE_ID}`);
  await app.press(`id:plugin-details-${SITE_ID}`);
  await app.waitFor("id:plugin-details-dialog");
  await app.waitFor(`id:plugin-uninstall-${SITE_ID}`);

  // Esc 取消
  await app.press(`id:plugin-uninstall-${SITE_ID}`);
  await app.waitFor("id:confirm-dialog");
  expect(joined(app, "id:confirm-dialog")).toContain("卸载「示例站点」？");
  await app.keyboard.press("escape");
  await app.wait(80);
  expect(app.shows("id:confirm-dialog")).toBe(false);
  expect(host.state.uninstallCalls).toEqual([]);

  // 取消按钮（再次打开详情）
  await app.press(`id:plugin-details-${SITE_ID}`);
  await app.waitFor("id:plugin-details-dialog");
  await app.waitFor(`id:plugin-uninstall-${SITE_ID}`);
  await app.press(`id:plugin-uninstall-${SITE_ID}`);
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-cancel");
  await app.wait(80);
  expect(app.shows("id:confirm-dialog")).toBe(false);
  expect(host.state.uninstallCalls).toEqual([]);
  expect(host.state.plugins).toHaveLength(1);
  expect(app.shows(`id:plugin-${SITE_ID}`)).toBe(true);
});

// ---------------------------------------------------------------------------
// 设置
// ---------------------------------------------------------------------------

/** 推进时钟让 toast 自然消失，避免遮挡下方控件的点击（手动时钟下真实耗时≈0）。 */
async function clearToasts(app: App): Promise<void> {
  await app.wait(7600);
  await app.wait(60);
}

test("设置：单页安静行式，全部设置直接可见并可即时生效", async () => {
  const host = makeHost({ pickFolder: "D:\\VitrineDownloads" });
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  await app.waitFor("id:settings-version");

  let page = joined(app, "id:settings-page");
  expect(page).toContain("所有更改立即生效，并保存到本地数据目录");
  // 全部设置直接分组可见，不再藏进「高级设置」大弹窗
  for (const label of ["外观", "下载与存储", "网络", "数据与诊断", "关于", "开源与协议"]) {
    expect(page).toContain(label);
  }
  // 不做只读/静态的伪设置行；说明文案只保留真正有信息量的部分
  expect(page).not.toContain("图片圆角");
  expect(page).not.toContain("14 px");
  expect(page).not.toContain("跟随系统，或固定浅色 / 深色");
  expect(page).toContain("C:\\Users\\mock\\Downloads\\Vitrine");
  expect(page).toContain("代理模式");
  expect(page).toContain("同时下载数");
  expect(page).toContain("运行诊断");
  expect(page).toContain("插件规范");
  expect(app.shows("id:settings-advanced")).toBe(false);
  expect(app.shows("id:settings-concurrency-2")).toBe(true);
  expect(app.shows("id:settings-proxy-mode-system")).toBe(true);
  // 非自定义代理模式不展示代理地址输入，减少噪音
  expect(app.shows("id:settings-proxy-url")).toBe(false);

  // 保存位置（桌面点击整行选择文件夹）
  await app.press("id:settings-choose-dir");
  await app.waitFor("text:下载目录已更新");
  expect(host.state.settings.downloadDir).toBe("D:\\VitrineDownloads");
  expect(joined(app, "id:settings-page")).toContain("D:\\VitrineDownloads");
  await clearToasts(app);

  // 主题：三选一分段控件，直接生效
  await app.press("id:settings-theme-dark");
  await app.waitFor("text:主题已切换为「深色」");
  expect(host.state.settings.theme).toBe("dark");
  await clearToasts(app);
  await app.press("id:settings-theme-light");
  await app.waitFor("text:主题已切换为「浅色」");
  expect(host.state.settings.theme).toBe("light");
  await clearToasts(app);

  // 缓存上限：下拉选择
  await app.press("id:settings-cache-limit");
  await app.waitFor("text:8 GB");
  await app.press("text:8 GB");
  await app.waitFor("text:缓存上限已更新");
  expect(host.state.settings.cacheLimitBytes).toBe(8 * 1024 * 1024 * 1024);
  await clearToasts(app);

  // 并发：内联分段控件
  await app.press("id:settings-concurrency-2");
  await app.waitFor("text:同时下载数已设为 2");
  expect(host.state.settings.downloadConcurrency).toBe(2);
  await clearToasts(app);

  // 媒体缓存统计与清理直接可见
  expect(joined(app, "id:settings-page")).toContain("已用 8.00 MB / 8 GB");
  await app.press("id:settings-clear-cache");
  await app.waitFor("text:媒体缓存已清空");
  expect(host.state.cacheCleared).toBe(1);
  await app.wait(40);
  expect(joined(app, "id:settings-page")).toContain("已用 0 B / 8 GB");
  await clearToasts(app);

  // 代理模式：先切到自定义才展开地址输入；地址无效时保存禁用并提示
  await app.press("id:settings-proxy-mode-custom");
  await app.waitFor("id:settings-proxy-url");
  expect(host.state.settings.proxyMode).toBe("custom");
  await app.type("id:settings-proxy-url", "not-a-url");
  await app.wait(30);
  expect(joined(app, "id:settings-page")).toContain("格式应为 http://host:port 或 socks5://host:port");
  expect(app.enabled("id:settings-proxy-save")).toBe(false);
  await app.clear("id:settings-proxy-url");
  await app.type("id:settings-proxy-url", "http://127.0.0.1:7890");
  await app.wait(30);
  expect(app.enabled("id:settings-proxy-save")).toBe(true);
  await app.press("id:settings-proxy-save");
  await app.waitFor("text:代理地址已保存");
  expect(host.state.settings.proxyUrl).toBe("http://127.0.0.1:7890");
  await clearToasts(app);
  await app.press("id:settings-proxy-mode-direct");
  await app.waitFor("text:已切换为不使用代理");
  expect(host.state.settings.proxyMode).toBe("direct");
  expect(joined(app, "id:settings-page")).not.toContain("当前生效：");
  expect(app.shows("id:settings-proxy-url")).toBe(false);
  await clearToasts(app);

  // 数据与诊断
  page = joined(app, "id:settings-page");
  expect(page).toContain("C:\\Users\\mock\\AppData\\Vitrine");
  expect(page).toContain("插件实例：1");
  expect(page).toContain("宿主状态正常");
  await app.scroll("id:settings-scroll", 420);
  await app.wait(60);
  await app.press("id:settings-open-data");
  await app.wait(30);
  expect(host.state.openDataDirCalls).toBe(1);
  await app.press("id:settings-open-dir");
  await app.wait(30);
  expect(host.state.openDownloadDirCalls).toBe(1);

  // 开源与协议外链（页面收敛后已滚到底部，所有链接直接可见）
  await app.wait(30);
  await app.press("id:settings-repo");
  await app.wait(50);
  expect(app.openedUrls()).toContain("https://github.com/tiramission/vitrine");
  await app.press("id:settings-spec");
  await app.wait(50);
  expect(app.openedUrls()[1]).toContain("plugin-spec");
  await app.press("id:settings-website");
  await app.wait(50);
  expect(app.openedUrls()).toContain("https://tiramission.github.io/vitrine/");
  await app.press("id:settings-privacy");
  await app.wait(50);
  expect(app.openedUrls().some((u) => u.includes("PRIVACY.md"))).toBe(true);

  // 关于：极简版本行
  page = joined(app, "id:settings-page");
  expect(joined(app, "id:settings-version")).toContain("v0.8.0 · NSH 0.12.0");
  expect(page).not.toContain("build 13");

  // 设置已逐次写入宿主
  expect(host.state.settingsSaves.length).toBeGreaterThanOrEqual(6);
});

test("设置：保存失败时提示错误并保留旧值", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  host.state.failSettingsSave = "磁盘只读，无法写入设置";
  await app.press("id:settings-theme-dark");
  await app.waitFor("text:保存设置失败：磁盘只读，无法写入设置");
  expect(joined(app)).toContain("磁盘只读，无法写入设置");
  expect(host.state.settings.theme).toBe("system");
});

test("设置页遵循 Luma 极简分组：协议与官网链接直接可见，不留界面预览入口", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  // 设置页直接可见协议与官网链接，不再保留 WIT 页面入口
  expect(app.shows("id:settings-open-gallery")).toBe(false);
  expect(joined(app)).not.toContain("界面预览");
  await app.scroll("id:settings-scroll", 1400);
  await app.wait(80);
  await app.waitFor("id:settings-spec");
  expect(app.shows("id:settings-wit")).toBe(false);
  expect(joined(app, "id:settings-page")).not.toContain("WIT 协议");
});

// ---------------------------------------------------------------------------
// 桌面自绘标题栏与应用内更新（v0.3.0 产品化）
// ---------------------------------------------------------------------------

test("桌面端：Luma 58px 顶栏只放来源切换与搜索/下载/设置，品牌只在左侧 rail 出现", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:app-title-bar");
  await app.waitFor("id:post-p-001");
  expect(app.shows("id:top-nav")).toBe(true);
  expect(app.shows("id:desktop-rail")).toBe(true);
  // 顶栏不再重复放 Vitrine 品牌或「浏览 · 示例站点」上下文
  expect(joined(app, "id:app-title-bar")).not.toContain("Vitrine");
  expect(joined(app, "id:top-source")).toContain("示例站点");
  expect(app.shows("id:top-source")).toBe(true);
  expect(app.shows("id:browse-search")).toBe(true);
  expect(app.shows("id:top-download")).toBe(true);
  expect(app.shows("id:top-settings")).toBe(true);
  // 窗口控制按钮全局自绘，位于顶栏最右侧且不压住设置图标
  expect(app.shows("id:window-controls")).toBe(true);
  expect(app.shows("id:window-minimize")).toBe(true);
  expect(app.shows("id:window-maximize")).toBe(true);
  expect(app.shows("id:window-close")).toBe(true);
  const topSettings = app.layout("id:top-settings")!;
  const topWin = app.layout("id:window-controls")!;
  expect(topWin.x).toBeGreaterThanOrEqual(topSettings.x + topSettings.width);
  const bar = app.layout("id:app-title-bar");
  const nav = app.layout("id:top-nav");
  expect(bar).toBeTruthy();
  expect(nav).toBeTruthy();
  expect(bar!.height).toBeLessThanOrEqual(60);
  expect(nav!.y).toBeGreaterThanOrEqual(bar!.y);
  expect(nav!.y + nav!.height).toBeLessThanOrEqual(bar!.y + bar!.height + 1);

  await app.press("id:post-p-001");
  await app.waitFor("id:viewer");
  await app.wait(30);
  // 查看器是全屏暗色覆盖层，先关闭回到画廊；顶栏来源仍可展开筛选
  expect(joined(app, "id:top-source")).toContain("示例站点");
  await app.keyboard.press("escape");
  await app.wait(40);
  expect(app.shows("id:viewer")).toBe(false);
  expect(app.shows("id:detail-page")).toBe(false);
  expect(app.shows("id:titlebar-context")).toBe(false);
  await app.press("id:top-source");
  await app.waitFor("id:browse-page");
  await app.waitFor("id:filter-sheet");
  await app.keyboard.press("escape");
  await app.wait(30);
});

test("应用内更新：启动静默发现新版本，下载、退出时安装与立即安装", async () => {
  const host = makeHost({
    updateResult: {
      version: "0.5.0",
      notes: "## 更新内容\n\n- **全新的**下载体验\n- 修复若干问题\n\n[v0.5.0 发布说明](https://example.test/releases/v0.5.0)",
      url: "https://github.com/tiramission/vitrine/releases/download/v0.5.0/Vitrine-0.5.0-windows-x86_64.zip",
      canInstall: true,
      shell: false,
    },
  });
  const app = await openApp(host);
  await app.waitFor("id:sidebar-update");
  expect(joined(app, "id:sidebar-update")).toContain("发现 v0.5.0");
  expect(host.state.updateCheckCalls).toBe(1);

  await app.press("id:nav-settings");
  await app.waitFor("id:update-available");
  const panel = joined(app, "id:update-panel");
  expect(panel).toContain("发现新版本 v0.5.0");
  // 更新说明使用 Markdown 渲染：标题、列表与链接文字可见，原始 Markdown 标记不再直接显示。
  expect(panel).toContain("更新内容");
  expect(panel).toContain("全新的");
  expect(panel).toContain("下载体验");
  expect(panel).toContain("修复若干问题");
  expect(panel).toContain("v0.5.0 发布说明");
  expect(panel).not.toContain("## 更新内容");
  expect(panel).not.toContain("**全新的**");
  expect(panel).not.toContain("](https://example.test/releases/v0.5.0)");
  expect(panel).toContain("下载并安装");
  expect(panel).toContain("已签名");
  expect(app.shows("id:update-check")).toBe(false);

  await app.press("id:update-download");
  await app.waitFor("id:update-ready-banner");
  await app.wait(30);
  expect(host.state.updateDownloadCalls).toBe(1);
  const ready = joined(app, "id:update-panel");
  expect(ready).toContain("已下载并通过完整性校验");
  expect(ready).toContain("立即安装并重启");
  expect(app.shows("id:update-on-quit")).toBe(true);

  await app.press("id:update-on-quit");
  await app.waitFor("id:update-notice");
  await app.wait(30);
  expect(joined(app, "id:update-notice")).toContain("退出时安装");
  expect(host.state.updateInstallOnQuitCalls).toBe(1);

  await app.press("id:update-install");
  await app.wait(30);
  expect(joined(app, "id:update-notice")).toContain("安装程序已打开");
  expect(host.state.updateInstallCalls).toBe(1);
});

test("应用内更新：已是最新、手动检查、前往发布页与失败重试", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.wait(50);
  expect(host.state.updateCheckCalls).toBe(1);

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  // 极简设置页不放长更新面板：点击「检查更新」才打开对话框并触发检查
  expect(app.shows("id:update-panel")).toBe(false);
  await app.press("id:settings-check-update");
  await app.waitFor("id:update-dialog");
  await app.waitFor("id:update-latest");
  expect(joined(app, "id:update-latest")).toContain("已是最新版本");
  expect(host.state.updateCheckCalls).toBe(2);

  // 无应用内安装能力（例如商店版本）：提供前往发布页
  host.state.updateResult = {
    version: "0.6.0",
    notes: null,
    url: "https://example.test/vitrine-0.6.0.apk",
    canInstall: false,
    shell: false,
  };
  await app.press("id:update-check");
  await app.waitFor("id:update-available");
  expect(app.shows("id:update-download")).toBe(false);
  await app.press("id:update-open-url");
  await app.wait(40);
  expect(app.openedUrls()).toContain("https://example.test/vitrine-0.6.0.apk");
  await app.press("id:update-dismiss");
  await app.wait(40);
  expect(app.shows("id:update-available")).toBe(false);

  // 检查失败 → 重试后恢复
  host.state.updateResult = null;
  host.state.failUpdateCheck = "network unreachable";
  await app.press("id:update-check");
  await app.waitFor("id:update-error");
  expect(joined(app, "id:update-error")).toContain("network unreachable");
  await app.press("id:update-retry");
  await app.waitFor("id:update-latest");
});

test("应用内更新（#38）：安装程序版走 setup.exe 静默升级，不提供退出时安装", async () => {
  const host = makeHost({
    installInfo: {
      platform: "windows",
      mode: "setup",
      modeLabel: "安装程序安装",
      strategy: "下载安装包后静默运行 setup.exe 覆盖升级，并自动重启",
      supportsInApp: true,
      supportsInstallOnQuit: false,
      customBackend: true,
      manualOnlyReason: null,
    },
    customUpdateResult: {
      version: "0.8.0",
      notes: "## 更新内容\n\n- 按安装方式自更新",
      url: "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-windows-x86_64-setup.exe",
      canInstall: true,
      shell: true,
      strategy: "下载安装包后静默运行 setup.exe 覆盖升级，并自动重启",
      assetName: "Vitrine-0.8.0-windows-x86_64-setup.exe",
      assetSize: 100,
      fallbackUrl: "https://github.com/tiramission/vitrine/releases/latest",
      reason: null,
    },
  });
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.wait(80);
  expect([host.state.updateCheckCalls, host.state.customUpdateCheckCalls]).toEqual([0, 1]);
  await app.waitFor("id:sidebar-update");
  // setup 模式不再触发 nsh/updater 的便携归档检查，而是走按安装方式的 Updater 后端。
  expect(host.state.updateCheckCalls).toBe(0);
  expect(host.state.customUpdateCheckCalls).toBe(1);

  await app.press("id:nav-settings");
  await app.waitFor("id:update-available");
  const panel = joined(app, "id:update-panel");
  expect(joined(app, "id:update-install-mode")).toContain("当前安装方式：安装程序安装");
  expect(panel).toContain("setup.exe");
  expect(panel).toContain("发现新版本 v0.8.0");
  expect(panel).not.toContain("## 更新内容");

  await app.press("id:update-download");
  await app.waitFor("id:update-ready-banner");
  expect(host.state.customUpdateDownloadCalls).toBe(1);
  expect(app.shows("id:update-on-quit")).toBe(false);

  await app.press("id:update-install");
  await app.wait(40);
  expect(host.state.customUpdateInstallCalls).toBe(1);
  expect(joined(app, "id:update-notice")).toContain("安装程序已启动");
  expect(host.state.updateInstallCalls).toBe(0);
});

test("应用内更新（#38）：MSIX 缺失更新包回退发布页，部署失败可重试并打开发布页", async () => {
  const host = makeHost({
    installInfo: {
      platform: "windows",
      mode: "msix",
      modeLabel: "MSIX 应用包",
      strategy: "下载 MSIX 包，通过 Windows 应用包管理器就地升级并重启",
      supportsInApp: true,
      supportsInstallOnQuit: false,
      customBackend: true,
      manualOnlyReason: null,
    },
    customUpdateResult: {
      version: "0.8.0",
      notes: "MSIX 更新",
      url: "https://github.com/tiramission/vitrine/releases/latest",
      canInstall: false,
      shell: true,
      strategy: "下载 MSIX 包，通过 Windows 应用包管理器就地升级并重启",
      assetName: "",
      assetSize: null,
      fallbackUrl: "https://github.com/tiramission/vitrine/releases/latest",
      reason: "更新清单尚未提供「MSIX 应用包」安装方式的更新包，请前往发布页手动下载。",
    },
  });
  const app = await openApp(host);
  await app.waitFor("id:sidebar-update");
  await app.press("id:nav-settings");
  await app.waitFor("id:update-available");
  expect(joined(app, "id:update-install-mode")).toContain("当前安装方式：MSIX 应用包");
  expect(app.shows("id:update-download")).toBe(false);
  await app.press("id:update-open-url");
  await app.wait(30);
  expect(app.openedUrls()).toContain("https://github.com/tiramission/vitrine/releases/latest");
  await app.press("id:update-dismiss");
  await app.wait(30);

  host.state.customUpdateResult = {
    version: "0.8.0",
    notes: "- MSIX 更新",
    shell: true,
    url: "https://github.com/tiramission/vitrine/releases/download/v0.8.0/Vitrine-0.8.0-windows-x86_64.msix",
    canInstall: true,
    strategy: "下载 MSIX 包，通过 Windows 应用包管理器就地升级并重启",
    assetName: "Vitrine-0.8.0-windows-x86_64.msix",
    assetSize: 200,
    fallbackUrl: "https://github.com/tiramission/vitrine/releases/latest",
    reason: null,
  };
  await app.press("id:update-check");
  await app.waitFor("id:update-available");
  await app.press("id:update-download");
  await app.waitFor("id:update-ready-banner");
  expect(app.shows("id:update-on-quit")).toBe(false);

  host.state.failCustomUpdateInstall = JSON.stringify({ code: "ERR_UPDATE_INSTALL", message: "MSIX 更新失败：部署被拒绝" });
  await app.press("id:update-install");
  await app.waitFor("id:update-error");
  expect(joined(app, "id:update-error")).toContain("MSIX 更新失败：部署被拒绝");
  expect(app.shows("id:update-open-release")).toBe(true);
  await app.press("id:update-open-release");
  await app.wait(30);
  expect(app.openedUrls()).toContain("https://github.com/tiramission/vitrine/releases/latest");

  await app.press("id:update-retry");
  await app.waitFor("id:update-notice");
  expect(host.state.customUpdateInstallCalls).toBe(2);
  expect(joined(app, "id:update-notice")).toContain("应用即将重启");
});
// ---------------------------------------------------------------------------
// 移动端（Android）：紧凑布局、抽屉、系统返回键、灯箱手势、文件选择器与设置
// ---------------------------------------------------------------------------

/** 典型 Android 手机竖屏：390×844dp，顶部状态栏 32dp，底部手势条 24dp。 */
const PHONE: Partial<OpenOptions> = {
  platform: "android",
  width: 390,
  height: 844,
  safeArea: { top: 32, right: 0, bottom: 24, left: 0 },
};

const WASM_BYTES = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

test("移动端：底部浮动 Dock 导航与筛选弹层，系统返回键依次收起并退页面", async () => {
  const host = makeHost();
  const app = await openApp(host, PHONE);
  await app.waitFor("id:browse-page");
  await app.waitFor("id:post-p-001");

  // 旧侧栏与抽屉已移除：紧凑布局显示品牌头 + 搜索胶囊 + 白色浮动 Dock，并让出顶部安全区（32 + 12 内边距 = 44）
  expect(app.shows("id:sidebar")).toBe(false);
  expect(app.shows("id:menu-button")).toBe(false);
  expect(app.shows("id:app-title-bar")).toBe(false);
  expect(app.shows("id:window-controls")).toBe(false);
  expect(app.shows("id:mobile-dock")).toBe(true);
  // 搜索默认收成顶部图标，点开后展开搜索框，给分类 tabs 与瀑布流留出首屏
  expect(app.shows("id:browse-search-toggle")).toBe(true);
  expect(app.shows("id:browse-search")).toBe(false);
  await app.press("id:browse-search-toggle");
  await app.waitFor("id:browse-search");
  const search = app.layout("id:browse-search");
  expect(search).toBeTruthy();
  expect(search!.y).toBeGreaterThanOrEqual(44);
  const dock = app.layout("id:mobile-dock");
  expect(dock).toBeTruthy();
  expect(dock!.y).toBeGreaterThan(700);

  // 点「筛选」打开底部圆角弹层，再点关闭按钮收起
  await app.press("id:browse-filter");
  await app.waitFor("id:filter-sheet");
  expect(joined(app, "id:filter-sheet")).toContain("筛选");
  // 弹层打开时收起 Dock，避免遮挡底部弹层
  expect(app.shows("id:mobile-dock")).toBe(false);
  await app.press("id:filter-sheet-close");
  await app.wait(80);
  expect(app.shows("id:filter-sheet")).toBe(false);
  expect(app.shows("id:mobile-dock")).toBe(true);

  // 系统返回键：先关筛选弹层，仍留在浏览页
  await app.press("id:browse-filter");
  await app.waitFor("id:filter-sheet");
  await app.back();
  await app.wait(80);
  expect(app.shows("id:filter-sheet")).toBe(false);
  expect(app.shows("id:browse-page")).toBe(true);

  // Dock 进设置；系统返回键退回浏览页
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  expect(app.shows("id:mobile-dock")).toBe(true);
  await app.back();
  await app.wait(80);
  expect(app.shows("id:settings-page")).toBe(false);
  expect(app.shows("id:browse-page")).toBe(true);

  // 图集直接进入查看器并隐藏 Dock；返回键关闭查看器回到浏览页
  await app.scroll("id:browse-scroll", 340);
  await app.wait(60);
  await app.press("id:post-p-001");
  await app.waitFor("id:viewer");
  expect(app.shows("id:mobile-dock")).toBe(false);
  expect(app.shows("id:viewer-window-controls")).toBe(false);
  await app.back();
  await app.wait(80);
  expect(app.shows("id:viewer")).toBe(false);
  expect(app.shows("id:browse-page")).toBe(true);
  expect(app.shows("id:mobile-dock")).toBe(true);
});

test("WIT 页面已移除：桌面导轨与移动 Dock 均只剩四项导航，设置不再保留协议页入口", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  expect(app.shows("id:nav-wit")).toBe(false);
  expect(app.shows("id:nav-browse")).toBe(true);
  expect(app.shows("id:nav-plugins")).toBe(true);
  expect(app.shows("id:nav-downloads")).toBe(true);
  expect(app.shows("id:nav-settings")).toBe(true);
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  expect(app.shows("id:settings-wit")).toBe(false);
  expect(joined(app, "id:settings-page")).not.toContain("WIT 协议");

  const phoneHost = makeHost();
  const mobile = await openApp(phoneHost, PHONE);
  await mobile.waitFor("id:mobile-dock");
  expect(mobile.shows("id:nav-wit")).toBe(false);
  expect(mobile.shows("id:nav-browse")).toBe(true);
  expect(mobile.shows("id:nav-plugins")).toBe(true);
  expect(mobile.shows("id:nav-downloads")).toBe(true);
  expect(mobile.shows("id:nav-settings")).toBe(true);
});

test("移动端：灯箱底部缩放条与左右滑动切换，返回键关闭灯箱", async () => {
  const host = makeHost();
  const app = await openApp(host, PHONE);
  await app.waitFor("id:post-p-001");
  await app.scroll("id:browse-scroll", 340);
  await app.wait(60);
  await app.press("id:post-p-001");
  await app.waitFor("id:viewer");
  await app.waitFor("id:viewer-image");
  expect(app.shows("id:detail-page")).toBe(false);

  // 紧凑布局：左右箭头隐藏，缩放移到底部缩放条
  expect(app.shows("id:viewer-prev")).toBe(false);
  expect(app.shows("id:viewer-next")).toBe(false);
  expect(app.shows("id:viewer-zoom-bar")).toBe(true);
  expect(joined(app, "id:viewer-zoom-label")).toContain("100%");
  expect(joined(app, "id:viewer")).toContain("1 / 4");

  // 缩放按钮
  await app.press("id:viewer-zoom-in");
  await app.wait(60);
  expect(joined(app, "id:viewer-zoom-label")).not.toContain("100%");
  await app.press("id:viewer-fit");
  await app.wait(60);
  expect(joined(app, "id:viewer-zoom-label")).toContain("100%");

  // 左滑切到下一张（松手滑出动画结束后提交切换）
  await app.drag("id:viewer-image", { x: -140, y: 0 });
  await app.wait(360);
  expect(joined(app, "id:viewer")).toContain("2 / 4");
  expect(app.shows("id:viewer-image")).toBe(true);

  // 右滑回到上一张
  await app.drag("id:viewer-image", { x: 140, y: 0 });
  await app.wait(360);
  expect(joined(app, "id:viewer")).toContain("1 / 4");

  // 返回键关闭查看器，回到浏览页
  await app.back();
  await app.wait(80);
  expect(app.shows("id:viewer")).toBe(false);
  expect(app.shows("id:detail-page")).toBe(false);
  expect(app.shows("id:browse-page")).toBe(true);
  expect(app.shows("id:mobile-dock")).toBe(true);
});

test("移动端：查看器视频支持全屏，并能在视频上左右滑动切换图片/视频", async () => {
  const host = makeHost();
  const app = await openApp(host, PHONE);
  await app.waitFor("id:post-p-001");
  await app.scroll("id:browse-scroll", 340);
  await app.wait(60);
  await app.press("id:post-p-001");
  await app.waitFor("id:viewer");
  await app.waitFor("id:viewer-image");

  // 第 4 项是视频：连续左滑切入
  for (let i = 0; i < 3; i++) {
    await app.drag("id:viewer-image", { x: -150, y: 0 });
    await app.wait(360);
  }
  await app.waitFor("id:viewer-video");
  expect(joined(app, "id:viewer")).toContain("4 / 4");
  expect(app.shows("id:viewer-video-fullscreen")).toBe(true);

  // 进入全屏：查看器顶部关闭按钮与底部信息条隐藏，视频仍保留
  await app.press("id:viewer-video-fullscreen");
  await app.wait(100);
  expect(app.shows("id:viewer-video")).toBe(true);
  expect(app.shows("id:viewer-close")).toBe(false);
  expect(app.shows("label:退出全屏")).toBe(true);

  // 返回键先退出全屏，不关闭查看器
  await app.back();
  await app.wait(100);
  expect(app.shows("id:viewer")).toBe(true);
  expect(app.shows("id:viewer-video")).toBe(true);
  expect(app.shows("id:viewer-close")).toBe(true);
  expect(app.shows("label:全屏")).toBe(true);

  // 在视频画面上左滑：应切换到下一项（回到第 1 张图片），而不是拖进度
  await app.drag("id:viewer-video", { x: -160, y: 0 });
  await app.wait(360);
  expect(joined(app, "id:viewer")).toContain("1 / 4");
  await app.waitFor("id:viewer-image");
  expect(app.shows("id:viewer-video")).toBe(false);

  // 再右滑回到视频
  await app.drag("id:viewer-image", { x: 160, y: 0 });
  await app.wait(360);
  await app.waitFor("id:viewer-video");
  expect(joined(app, "id:viewer")).toContain("4 / 4");

  await app.press("id:viewer-close");
  await app.wait(80);
  expect(app.shows("id:viewer")).toBe(false);
});

test("移动端：安装插件走系统文件选择器，按字节检查并安装", async () => {
  const host = makeHost({
    plugins: [],
    pickFilesResult: [{ name: "new-site-1.0.0.wasm", bytes: WASM_BYTES }],
  });
  const app = await openApp(host, PHONE);
  // 用测试引擎的 onPick 回答系统文件选择器（Picker.pickFiles），并记录请求参数。
  app.onPick((pick) => {
    host.state.pickFilesCalls.push(pick);
    const picked = host.state.pickFilesResult;
    if (!picked) return null;
    return picked.map((p) => ({ name: p.name, type: "application/wasm", data: p.bytes }));
  });
  await app.waitFor("text:空画廊");
  await app.press("id:empty-install");
  await app.waitFor("id:install-dialog");

  // 不经过桌面 FileDialog，直接向宿主提交字节
  expect(host.state.inspectCalls).toEqual([]);
  expect(host.state.pickFilesCalls).toHaveLength(1);
  expect(host.state.pickFilesCalls[0].multiple).toBe(false);
  expect(host.state.pickFilesCalls[0].maxSize).toBe(32 * 1024 * 1024);
  expect(host.state.inspectBytesCalls).toEqual(["new-site-1.0.0.wasm:8"]);
  const dialog = joined(app, "id:install-dialog");
  expect(dialog).toContain("安装插件：新站点");
  expect(dialog).toContain("v1.0.0");
  expect(dialog).toContain("new-site-1.0.0.wasm");

  await app.press("id:install-confirm");
  await app.waitFor("text:已安装「新站点」v1.0.0");
  // 手机端字节只在检查时传一次；确认安装只发送预览 token
  expect(host.state.inspectBytesCalls).toEqual(["new-site-1.0.0.wasm:8"]);
  expect(host.state.installBytesCalls).toEqual([]);
  expect(host.state.installPendingCalls).toHaveLength(1);
  expect(host.state.installCalls).toEqual(["new-site-1.0.0.wasm"]);
  expect(host.state.plugins.map((p) => p.id)).toEqual([NEW_SITE_ID]);
  expect(app.shows("id:install-dialog")).toBe(false);

  // 取消选择：什么都不发生
  host.state.pickFilesResult = null;
  await app.press("id:install-plugin");
  await app.wait(80);
  expect(app.shows("id:install-dialog")).toBe(false);
  expect(app.shows("id:inspect-error-dialog")).toBe(false);

  // 超过 32 MiB 上限：不读入字节，提示原因
  host.state.pickFilesResult = [{ name: "huge.wasm", bytes: new Uint8Array(33 * 1024 * 1024) }];
  await app.press("id:install-plugin");
  await app.waitFor("id:inspect-error-dialog");
  expect(joined(app, "id:inspect-error-dialog")).toContain("插件文件超过 32 MiB 上限");
  expect(host.state.inspectBytesCalls).toHaveLength(1);
  await app.press("text:知道了");
  await app.wait(60);

  // 非法组件：错误原因来自宿主对字节的检查
  host.state.pickFilesResult = [{ name: "bad-component.wasm", bytes: WASM_BYTES }];
  await app.press("id:install-plugin");
  await app.waitFor("id:inspect-error-dialog");
  const err = joined(app, "id:inspect-error-dialog");
  expect(err).toContain("无法安装插件");
  expect(err).toContain("不是合法的 WebAssembly 组件");
  await app.press("text:知道了");
  expect(host.state.installBytesCalls).toEqual([]);
  expect(host.state.installPendingCalls).toHaveLength(1);
  expect(host.state.plugins).toHaveLength(1);
});

test("移动端：单页内联设置，复制路径与下载中心动作一致", async () => {
  const host = makeHost();
  addTask(host.state, "task-m1", { title: "城市夜景.zip", kind: "album", status: "done", progress: 100, filePath: "C:\\mock\\城市夜景.zip" });
  const app = await openApp(host, PHONE);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");

  // 单页内联设置：所有分组直接可见，无「高级设置」大弹窗收纳
  const page = joined(app, "id:settings-page");
  for (const label of ["外观", "下载与存储", "网络", "数据与诊断", "关于", "开源与协议"]) {
    expect(page).toContain(label);
  }
  expect(app.shows("id:settings-advanced")).toBe(false);
  expect(app.shows("id:settings-theme-dark")).toBe(true);
  expect(app.shows("id:settings-check-update")).toBe(true);
  // 触控平台：保存位置整行点击复制路径；打开文件夹类桌面动作不出现
  expect(app.shows("id:settings-choose-dir")).toBe(false);
  expect(app.shows("id:settings-open-dir")).toBe(false);
  expect(app.shows("id:settings-open-data")).toBe(false);
  expect(app.shows("id:settings-copy-dir")).toBe(true);
  expect(app.shows("id:settings-copy-data")).toBe(true);

  // 主题：内联分段控件直接生效
  await app.press("id:settings-theme-dark");
  await app.waitFor("text:主题已切换为「深色」");
  expect(host.state.settings.theme).toBe("dark");
  await app.waitFor("id:settings-page");
  await clearToasts(app);

  await app.press("id:settings-copy-dir");
  await app.waitFor("text:下载目录已复制");
  expect(app.clipboard()).toBe(host.state.settings.downloadDir);
  await clearToasts(app);

  // 数据目录复制直接可见，不需进入高级设置
  await app.scroll("id:settings-scroll", 760);
  await app.wait(80);
  await app.press("id:settings-copy-data");
  await app.waitFor("text:数据目录已复制");
  expect(app.clipboard()).toBe("C:\\Users\\mock\\AppData\\Vitrine");
  await clearToasts(app);

  // 下载中心：任务行不提供“打开所在文件夹”，顶栏不提供“打开下载目录”
  await app.press("id:nav-downloads");
  await app.waitFor("id:downloads-page");
  await app.waitFor("text:城市夜景.zip");
  const downloads = joined(app, "id:downloads-page");
  expect(downloads).not.toContain("打开所在文件夹");
  expect(downloads).not.toContain("打开下载目录");
});

test("移动端：设置页避让系统状态栏，行式控件保持紧凑协调", async () => {
  const host = makeHost();
  const app = await openApp(host, PHONE);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  await app.waitFor("id:settings-title");

  // 顶部标题在 32dp 状态栏安全区之下，左右同样避让安全区
  const title = app.layout("id:settings-title")!;
  expect(title.y).toBeGreaterThanOrEqual(40);

  // 主题 / 并发 / 代理分段不再全宽铺开，高度与 13px 设置行协调
  const themeRow = app.layout("id:settings-theme-row")!;
  expect(themeRow.height).toBeLessThanOrEqual(76);
  const themeDark = app.layout("id:settings-theme-dark")!;
  expect(themeDark.height).toBeLessThanOrEqual(42);
  expect(themeDark.width).toBeLessThanOrEqual(90);
  const concurrencyRow = app.layout("id:settings-concurrency-row")!;
  expect(concurrencyRow.height).toBeLessThanOrEqual(100);
  const concurrency1 = app.layout("id:settings-concurrency-1")!;
  expect(concurrency1.height).toBeLessThanOrEqual(42);
  expect(concurrency1.width).toBeLessThanOrEqual(60);
  const proxyCustom = app.layout("id:settings-proxy-mode-custom")!;
  expect(proxyCustom.height).toBeLessThanOrEqual(42);
  expect(proxyCustom.x + proxyCustom.width).toBeLessThanOrEqual(390 - 18 + 1);

  // 缓存上限下拉与清理按钮紧凑，不占满整行
  const select = app.layout("id:settings-cache-limit")!;
  expect(select.height).toBeLessThanOrEqual(44);
  expect(select.width).toBeLessThanOrEqual(110);
  expect(app.shows("id:settings-clear-cache")).toBe(true);

  // 设置交互与滚动保持正常
  await app.press("id:settings-theme-dark");
  await app.waitFor("text:主题已切换为「深色」");
  expect(host.state.settings.theme).toBe("dark");
  await clearToasts(app);
  await app.press("id:settings-cache-limit");
  await app.waitFor("text:8 GB");
  await app.press("text:8 GB");
  await app.waitFor("text:缓存上限已更新");
  expect(host.state.settings.cacheLimitBytes).toBe(8 * 1024 * 1024 * 1024);
  await clearToasts(app);
});

test("移动端：更新面板下载后显示「安装更新」，不提供退出时安装", async () => {
  const host = makeHost({
    installInfo: {
      platform: "android",
      mode: "android-apk",
      modeLabel: "Android APK",
      strategy: "下载 APK 后交给系统安装器；需允许「安装未知应用」",
      supportsInApp: true,
      supportsInstallOnQuit: false,
      customBackend: false,
      manualOnlyReason: null,
    },
    updateResult: {
      version: "0.5.0",
      notes: "移动端更新",
      url: "https://example.test/vitrine-0.5.0.apk",
      canInstall: true,
      shell: false,
    },
  });
  const app = await openApp(host, PHONE);
  await app.waitFor("id:browse-page");
  await app.waitFor("id:sidebar-update");
  await app.press("id:sidebar-update");
  await app.waitFor("id:update-available");
  expect(app.shows("id:settings-page")).toBe(true);
  expect(joined(app, "id:update-install-mode")).toContain("当前安装方式：Android APK");
  expect(joined(app, "id:update-install-mode")).toContain("安装未知应用");
  await app.press("id:update-download");
  await app.waitFor("id:update-ready-banner");
  expect(app.shows("id:update-on-quit")).toBe(false);
  const ready = joined(app, "id:update-ready");
  expect(ready).toContain("安装更新");
  expect(ready).not.toContain("立即安装并重启");
  await app.press("id:update-install");
  await app.wait(30);
  expect(joined(app, "id:update-notice")).toContain("安装程序已打开");
  expect(host.state.updateInstallCalls).toBe(1);
});

test("移动端：APK 更新权限错误给出「安装未知应用」中文指引", async () => {
  const host = makeHost({
    installInfo: {
      platform: "android",
      mode: "android-apk",
      modeLabel: "Android APK",
      strategy: "下载 APK 后交给系统安装器；需允许「安装未知应用」",
      supportsInApp: true,
      supportsInstallOnQuit: false,
      customBackend: false,
      manualOnlyReason: null,
    },
  });
  const app = await openApp(host, PHONE);
  await app.waitFor("id:browse-page");
  await app.wait(60);
  host.state.failUpdateCheck = "ERR_NSH_UPDATE_PERMISSION_REQUIRED";
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  await app.scroll("id:settings-scroll", 1400);
  await app.wait(60);
  await app.press("id:settings-check-update");
  await app.waitFor("id:update-error");
  expect(joined(app, "id:update-error")).toContain("安装未知应用");
  expect(joined(app, "id:update-install-mode")).toContain("当前安装方式：Android APK");
});

test("桌面窄窗：同样进入紧凑布局，但保留触控不相关的桌面动作", async () => {
  const host = makeHost();
  const app = await openApp(host, { width: 720, height: 800 });
  await app.waitFor("id:browse-page");
  expect(app.shows("id:sidebar")).toBe(false);
  expect(app.shows("id:menu-button")).toBe(false);
  expect(app.shows("id:top-nav")).toBe(false);
  expect(app.shows("id:app-title-bar")).toBe(true);
  // 窄窗桌面同样保留紧凑自绘窗口按钮
  expect(app.shows("id:window-controls")).toBe(true);
  expect(app.shows("id:window-close")).toBe(true);
  expect(app.shows("id:mobile-dock")).toBe(true);
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  expect(app.shows("id:settings-choose-dir")).toBe(true);
  expect(app.shows("id:settings-copy-dir")).toBe(false);
  // 桌面窄窗保留打开数据/下载目录动作，且直接可见
  expect(app.shows("id:settings-open-data")).toBe(true);
  expect(app.shows("id:settings-open-dir")).toBe(true);
  expect(app.shows("id:settings-advanced")).toBe(false);
});

// ---------------------------------------------------------------------------
// v0.4.0：Android 媒体路径、下载中心任务管理
// ---------------------------------------------------------------------------

test("Android 媒体地址与播放入口：优先 FilesProvider content://，回退 file://，解码失败给出友好提示", () => {
  const path = "/data/user/0/app/cache/a b/视频 1.mp4";
  const content = mediaFileUri(path, "android", { androidAppId: "io.example.app" });
  expect(content).toBe(`content://io.example.app.files/${encodeURIComponent(path)}`);
  expect(mediaFileUri("cache/clip.mp4", "android", { androidAppId: "io.example.app" })).toBe(
    `content://io.example.app.files/${encodeURIComponent("/cache/clip.mp4")}`,
  );
  expect(mediaFileUri(path, "android", { androidAppId: "io.example.app", androidScheme: "file" })).toBe(
    "file:///data/user/0/app/cache/a%20b/%E8%A7%86%E9%A2%91%201.mp4",
  );
  // 拿不到包名时退回旧的 file:// 方案
  expect(mediaFileUri(path, "android")).toBe(
    "file:///data/user/0/app/cache/a%20b/%E8%A7%86%E9%A2%91%201.mp4",
  );
  expect(mediaFileUri("file:///already/encoded.mp4", "android")).toBe("file:///already/encoded.mp4");
  expect(mediaFileUri("content://media/external/video/1", "android")).toBe("content://media/external/video/1");
  // 桌面端保持宿主传入的路径不变（Windows 盘符不能被改写）
  expect(mediaFileUri("C:\\Users\\mock\\clip.mp4", "windows")).toBe("C:\\Users\\mock\\clip.mp4");
  expect(mediaFileUri("/Users/mock/clip.mp4", "macos")).toBe("/Users/mock/clip.mp4");
  // 移动端播放策略：Android 上 HTTP(S) 优先远端直连，失败再回退本地缓存；
  // 桌面普通视频保持本地缓存优先，但 HLS / DASH 在所有平台都直接远端播放。
  expect(prefersRemotePlayback("android", "https://cdn.example.com/a/master.m3u8?token=1")).toBe(true);
  expect(prefersRemotePlayback("android", "https://cdn.example.com/a/clip.mp4")).toBe(true);
  expect(prefersRemotePlayback("windows", "https://cdn.example.com/a/clip.mp4")).toBe(false);
  expect(prefersRemotePlayback("windows", "https://cdn.example.com/a/master.m3u8?token=1")).toBe(true);
  expect(prefersRemotePlayback("windows", "https://cdn.example.com/a/manifest.MPD#h")).toBe(true);
  expect(prefersRemotePlayback("android", "/cache/clip.mp4")).toBe(false);
  expect(initialPlaybackMode("windows", "https://cdn.example.com/a/clip.mp4")).toBe("content");
  expect(initialPlaybackMode("windows", "https://cdn.example.com/a/master.m3u8")).toBe("remote");
  expect(initialPlaybackMode("android", "https://cdn.example.com/a/clip.mp4")).toBe("remote");
  expect(initialPlaybackMode("android", "/media/clip.mp4")).toBe("content");
  // 桌面普通视频：缓存失败 / 本地播放失败都可回退远端一次，远端再失败就停止（不循环）。
  expect(nextPlaybackFallback("windows", "https://cdn.example.com/a/clip.mp4", "content", ["content"], false)).toBe("remote");
  expect(nextPlaybackFallback("windows", "https://cdn.example.com/a/clip.mp4", "content", ["content"], true)).toBe("remote");
  expect(nextPlaybackFallback("windows", "https://cdn.example.com/a/clip.mp4", "remote", ["content", "remote"], true)).toBe(null);
  // Android：remote → content → file；流媒体没有本地回退。
  expect(nextPlaybackFallback("android", "https://cdn.example.com/a/clip.mp4", "remote", ["remote"], false)).toBe("content");
  expect(nextPlaybackFallback("android", "https://cdn.example.com/a/clip.mp4", "content", ["remote", "content"], false)).toBe(null);
  expect(nextPlaybackFallback("android", "https://cdn.example.com/a/clip.mp4", "content", ["remote", "content"], true)).toBe("file");
  expect(nextPlaybackFallback("android", "https://cdn.example.com/a/clip.mp4", "file", ["remote", "content", "file"], true)).toBe(null);
  expect(nextPlaybackFallback("android", "https://cdn.example.com/a/master.m3u8", "remote", ["remote"], false)).toBe(null);
  expect(nextPlaybackFallback("windows", "https://cdn.example.com/a/manifest.mpd", "remote", ["remote"], false)).toBe(null);
  // 本地路径：桌面无回退，Android content:// 失败可换 file://。
  expect(nextPlaybackFallback("windows", "/media/clip.mp4", "content", ["content"], true)).toBe(null);
  expect(nextPlaybackFallback("android", "/media/clip.mp4", "content", ["content"], true)).toBe("file");
  expect(isRemoteHttpUrl("https://cdn.example.com/a/clip.mp4")).toBe(true);
  expect(isRemoteHttpUrl("file:///cache/clip.mp4")).toBe(false);
  expect(isStreamingVideoUrl("https://cdn.example.com/a/master.m3u8?token=1")).toBe(true);
  expect(isStreamingVideoUrl("https://cdn.example.com/a/manifest.MPD#h")).toBe(true);
  expect(isStreamingVideoUrl("https://cdn.example.com/a/clip.mp4")).toBe(false);
  const friendly = videoErrorText("media error -2147483648");
  expect(friendly).toContain("无法解码");
  expect(friendly).not.toContain("-2147483648");
  // Android MediaPlayer 的 what (extra) 形式：按 extra 给出可操作说明，不透出原始错误码
  const ioErr = videoErrorText("media error 1 (-1004)");
  expect(ioErr).toContain("无法读取");
  expect(ioErr).not.toContain("-1004");
  expect(videoErrorText("media error 1 (-1007)")).toContain("损坏");
  const unsupported = videoErrorText("media error 1 (-1010)");
  expect(unsupported).toContain("无法解码");
  expect(unsupported).not.toContain("-1010");
  expect(videoErrorText("播放超时")).toContain("播放超时");
  expect(videoErrorText("其他错误")).toContain("其他错误");
});

test("消息通知：自绘 Toast 带语义图标 / 操作按钮并可手动关闭", async () => {
  const host = makeHost();
  const app = await openApp(host);
  await app.waitFor("id:browse-page");
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-page");
  await app.press("id:settings-theme-dark");
  await app.waitFor("id:toast-stack");
  expect(joined(app, "id:toast-stack")).toContain("主题已切换为「深色」");
  expect(app.shows("label:关闭提示")).toBe(true);
  await app.wait(40);
  await app.press("label:关闭提示");
  await app.wait(260);
  expect(app.shows("id:toast-stack")).toBe(false);
});

test("下载中心：按状态筛选、暂停/继续、删除文件、清理记录与移除暂停任务", async () => {
  const host = makeHost();
  addTask(host.state, "r1", { title: "进行中.zip", kind: "album", status: "running", progress: 40 });
  addTask(host.state, "d1", {
    title: "已完成.zip",
    kind: "album",
    status: "done",
    progress: 100,
    bytesDone: 1024,
    bytesTotal: 1024,
    speedBps: 0,
    filePath: "C:\\mock\\已完成.zip",
    password: "unzip-me",
  });
  addTask(host.state, "f1", { title: "失败.zip", kind: "single", status: "failed", progress: 0, speedBps: 0, error: "网络中断" });
  const app = await openApp(host);
  await app.waitFor("id:post-p-001");
  await app.press("id:nav-downloads");
  await app.waitFor("id:downloads-page");
  await app.waitFor("id:task-r1");

  // 汇总文案与筛选分段
  const page = joined(app, "id:downloads-page");
  expect(page).toContain("进行中 1 个");
  expect(page).toContain("共 3 个任务");
  expect(joined(app, "id:task-d1")).toContain("解压密码：unzip-me");

  await app.press("id:downloads-filter-done");
  await app.wait(40);
  expect(app.shows("id:task-d1")).toBe(true);
  expect(app.shows("id:task-r1")).toBe(false);
  expect(app.shows("id:task-f1")).toBe(false);

  await app.press("id:downloads-filter-incomplete");
  await app.wait(40);
  expect(app.shows("id:task-f1")).toBe(true);
  expect(app.shows("id:task-r1")).toBe(false);
  expect(app.shows("id:task-d1")).toBe(false);

  await app.press("id:downloads-filter-active");
  await app.wait(40);
  expect(app.shows("id:task-r1")).toBe(true);
  expect(app.shows("id:task-d1")).toBe(false);

  await app.press("id:downloads-filter-all");
  await app.wait(40);
  expect(app.shows("id:task-d1")).toBe(true);
  expect(app.shows("id:task-f1")).toBe(true);

  // 暂停 → 已暂停 → 继续 → 重新排队
  await app.press("id:task-pause-r1");
  await app.waitFor("text:任务已暂停");
  expect(host.state.pausedTasks).toEqual(["r1"]);
  expect(host.state.tasks.find((t) => t.id === "r1")?.status).toBe("paused");
  await app.wait(40);
  const pausedRow = joined(app, "id:task-r1");
  expect(pausedRow).toContain("已暂停");
  expect(app.shows("id:task-resume-r1")).toBe(true);
  expect(app.shows("id:task-remove-r1")).toBe(true);
  await app.press("id:task-resume-r1");
  await app.wait(60);
  expect(host.state.tasks.find((t) => t.id === "r1")?.status).toBe("queued");
  expect(joined(app, "id:task-r1")).toContain("排队中");

  // 删除已完成任务的文件（自绘二次确认）
  await app.press("id:task-remove-d1");
  await app.waitFor("id:confirm-dialog");
  const deleteConfirm = joined(app, "id:confirm-dialog");
  expect(deleteConfirm).toContain("删除文件「已完成.zip」？");
  expect(deleteConfirm).toContain("此操作不可撤销");
  await app.press("id:confirm-accept");
  await app.waitFor("text:已删除文件并移除任务");
  expect(host.state.removedTasks).toContainEqual({ id: "d1", deleteFile: true });
  await app.wait(40);
  expect(app.shows("id:task-d1")).toBe(false);

  // 清理已结束记录（保留文件）
  await clearToasts(app);
  await app.press("id:downloads-clear-finished");
  await app.waitFor("id:confirm-dialog");
  const clearConfirm = joined(app, "id:confirm-dialog");
  expect(clearConfirm).toContain("清理已结束记录？");
  expect(clearConfirm).toContain("已经下载到本地的文件会保留");
  await app.press("id:confirm-accept");
  await app.waitFor("text:已清理 1 条记录（本地文件保留）");
  expect(host.state.clearedFinishedCalls).toBe(1);
  await app.wait(40);
  expect(app.shows("id:task-f1")).toBe(false);
  expect(app.shows("id:task-r1")).toBe(true);

  // 暂停后移除任务记录（不删文件）
  await app.press("id:task-pause-r1");
  await app.wait(60);
  await app.press("id:task-remove-r1");
  await app.waitFor("id:confirm-dialog");
  const removeConfirm = joined(app, "id:confirm-dialog");
  expect(removeConfirm).toContain("移除任务记录？");
  expect(removeConfirm).toContain("不会删除已下载的文件");
  await app.press("id:confirm-accept");
  await app.waitFor("text:任务记录已删除");
  expect(host.state.removedTasks).toContainEqual({ id: "r1", deleteFile: false });
  await app.wait(40);
  expect(app.shows("id:task-r1")).toBe(false);
});

test("插件安装：取消确认时释放宿主待安装缓存", async () => {
  const host = makeHost({ plugins: [] });
  const app = await openApp(host, PHONE);
  app.onPick((pick) => {
    host.state.pickFilesCalls.push(pick);
    return [{ name: "new-site-1.0.0.wasm", type: "application/wasm", data: WASM_BYTES }];
  });
  await app.waitFor("text:空画廊");
  await app.press("id:empty-install");
  await app.waitFor("id:install-dialog");
  expect(host.state.inspectBytesCalls).toEqual(["new-site-1.0.0.wasm:8"]);
  const tokens = Object.keys(host.state.pendingPaths);
  expect(tokens).toHaveLength(1);
  await app.press("text:取消");
  await app.wait(80);
  expect(app.shows("id:install-dialog")).toBe(false);
  expect(host.state.discardCalls).toEqual(tokens);
  expect(host.state.pendingPaths).toEqual({});
  expect(host.state.plugins).toHaveLength(0);
});

test("移动端：侧栏长标签组默认收起，展开后可收起且保留已选标签", async () => {
  const host = makeHost();
  const extraTags = Array.from({ length: 10 }, (_, i) => ({
    id: `tag-extra-${i}`,
    name: `艺术时期 ${i} · Extra ${i}`,
    kind: "tag" as const,
    parent: null,
    count: i + 1,
  }));
  host.state.categories[SITE_ID] = [...FIXTURE_CATEGORIES, ...extraTags];
  const app = await openApp(host, PHONE);
  await app.waitFor("id:post-p-001");
  expect(app.shows(`id:cat-${SITE_ID}-tag-winter`)).toBe(false);
  await app.press("id:browse-filter");
  await app.waitFor("id:filter-sheet");
  await app.waitFor(`id:cat-${SITE_ID}-tag-winter`);

  // 手机端默认只展示前 5 个标签，其余收起
  expect(app.shows(`id:cat-${SITE_ID}-tag-extra-3`)).toBe(false);
  expect(app.shows(`id:tags-toggle-${SITE_ID}`)).toBe(true);
  expect(joined(app, `id:tags-toggle-${SITE_ID}`)).toContain("展开其余 7 个");

  // 展开全部标签
  await app.press(`id:tags-toggle-${SITE_ID}`);
  await app.waitFor(`id:cat-${SITE_ID}-tag-extra-9`);
  expect(joined(app, `id:tags-toggle-${SITE_ID}`)).toContain("收起标签");

  // 选中最末标签后列表刷新，底部弹层自动收起
  await app.press(`id:cat-${SITE_ID}-tag-extra-9`);
  await app.waitFor("text:没有匹配的图集");
  await app.wait(80);
  expect(app.shows("id:filter-sheet")).toBe(false);

  // 重新打开筛选：标签区回到收起态，已选中的末位标签仍保持可见
  await app.press("id:browse-filter");
  await app.waitFor("id:filter-sheet");
  await app.waitFor("text:展开其余 6 个");
  expect(app.shows(`id:cat-${SITE_ID}-tag-extra-9`)).toBe(true);
  expect(app.shows(`id:cat-${SITE_ID}-tag-extra-8`)).toBe(false);

  // 再次展开可看到其余标签
  await app.press(`id:tags-toggle-${SITE_ID}`);
  await app.waitFor(`id:cat-${SITE_ID}-tag-extra-8`);
});





