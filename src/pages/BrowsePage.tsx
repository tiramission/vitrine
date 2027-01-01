// 浏览页（纸墨 Atelier）：内容优先的干净画廊。
// 首屏直接进入工具栏 + 作品网格；来源切换与筛选收进弹层，不再堆叠 Bento 首屏、统计磁贴与装饰卡。
// 紧凑布局：品牌行 + 搜索 + 一行来源/筛选工具条 + 两列网格 + 贴底导航。
import { cleanup, effect, reduceMotion, Scroll, signal, Text, View, windowSize } from "nsh";
import type { ScrollRef } from "nsh";
import { errorText, formatDuration } from "../format";
import {
  activeSite,
  activeSiteId,
  browseScrollReset,
  browseSessions,
  categoryStates,
  clearBrowseFilters,
  closeFilterSheet,
  commitSearch,
  enabledSites,
  filterSheetOpen,
  loadMore,
  openExternal,
  openFilterSheet,
  openPost,
  refreshBrowse,
  rememberScroll,
  requestInstallFlow,
  route,
  searchDraftFor,
  selectCategory,
  sessionFor,
  setSearchDraft,
} from "../store";
import type { PluginMeta, PostSummary } from "../types";
import { RemoteImage } from "../components/RemoteImage";
import { CategoryPills, SitePills } from "../components/BrowseFilters";
import { UpdateHint } from "../components/AppNav";
import { Badge, EmptyState, ErrorState, Skeleton, Spinner } from "../ui/Feedback";
import { Button, IconButton } from "../ui/Button";
import { SearchInput } from "../ui/Input";
import { AppIcon, Icon } from "../ui/Icon";
import { COVER_ASPECT, cx, FOCUS_RING, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isPhone, isTouch, pick, safeBottom, safeTop } from "../ui/responsive";

const SPEC_URL = "https://github.com/tiramission/vitrine/blob/main/docs/plugin-spec.md";
const CONTENT_MAX = 1280;

function gutter(): number {
  if (!isCompact()) return 24;
  return isPhone() ? 14 : 18;
}

function contentWidth(): number {
  return Math.max(260, Math.min(CONTENT_MAX, windowSize().width - gutter() * 2));
}

function gridGap(): number {
  return isPhone() ? 10 : isCompact() ? 14 : 16;
}

function gridColumns(): number {
  const w = contentWidth();
  if (isCompact()) {
    if (w >= 700) return 4;
    if (w >= 500) return 3;
    return 2;
  }
  if (w >= 1200) return 5;
  if (w >= 960) return 4;
  if (w >= 720) return 3;
  if (w >= 480) return 2;
  return 1;
}

function cardWidth(): number {
  const cols = gridColumns();
  const gap = gridGap();
  return Math.floor((contentWidth() - gap * (cols - 1)) / cols);
}

/** 作品格封面高度：统一的横向画幅，网格保持安静整齐的节奏。 */
function coverHeight(width: number): number {
  return Math.max(92, Math.round(width / COVER_ASPECT));
}

function PostCard(props: { pluginId: string; post: PostSummary; width: number; index?: number }) {
  // 列表前 12 张轻微错峰淡入（每张 35ms）；减少动态效果时直接呈现。
  const instant = reduceMotion() || (props.index ?? 0) > 11;
  const appeared = signal(instant);
  effect(() => {
    if (appeared()) return;
    const idx = props.index ?? 0;
    const timer = setTimeout(() => appeared.set(true), 30 + idx * 35);
    cleanup(() => clearTimeout(timer));
  });
  return (
    <View
      style={{ width: props.width, opacity: appeared() ? 1 : 0 }}
      class={cx(
        "bg-card overflow-hidden border border-border",
        RADIUS.card,
        FOCUS_RING,
        motionClass("fast", "all"),
        "hover:border-foreground/25 active:scale-[0.995]",
      )}
      role="button"
      focusable
      accessibilityLabel={`打开图集 ${props.post.title}`}
      testID={`post-${props.post.id}`}
      onPress={() => void openPost(props.pluginId, props.post.id, props.post.title)}
    >
      <RemoteImage
        pluginId={props.pluginId}
        src={props.post.thumb}
        class="w-full"
        style={{ height: coverHeight(props.width) }}
        placeholderIcon={props.post.mediaKind === "video" ? "film" : "image"}
        testID={`post-cover-${props.post.id}`}
      />
      <View class={isPhone() ? "px-2.5 pt-2 pb-2.5 gap-1.5" : "px-3 pt-2.5 pb-3 gap-1.5"}>
        <Text
          class={cx("font-medium text-foreground", pick("text-[13px]", "text-sm"))}
          style={{ numberOfLines: 2, lineHeight: isTouch() ? 19 : 20 }}
        >
          {props.post.title}
        </Text>
        <View class="flex-row items-center justify-between gap-2">
          <Text class="flex-1 text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.post.date ?? ""}
          </Text>
          <View class="flex-row items-center gap-1 shrink-0">
            <If when={props.post.mediaKind === "video"}>
              <Badge tone="neutral" icon="film" label={props.post.durationMs ? formatDuration(props.post.durationMs) : "视频"} />
            </If>
            <If when={props.post.mediaKind !== "video" && props.post.mediaCount != null}>
              <Badge tone="neutral" icon="images" label={`${props.post.mediaCount ?? 0}`} />
            </If>
            <If when={props.post.locked}>
              <Badge tone="warning" icon="lock" label="密码" />
            </If>
          </View>
        </View>
      </View>
    </View>
  );
}

function SkeletonGrid() {
  const count = () => gridColumns() * 2;
  return (
    <View class="flex-row flex-wrap" style={{ gap: gridGap() }}>
      <Each of={Array.from({ length: count() }, (_, i) => i)} key={(n) => n}>
        {(n) => (
          <View style={{ width: cardWidth() }} class={cx("border border-border bg-card overflow-hidden", RADIUS.card)}>
            <Skeleton class="w-full rounded-none" style={{ height: coverHeight(cardWidth()) }} />
            <View class="px-3 pt-2.5 pb-3 gap-2">
              <Skeleton class="h-3.5 w-[80%]" />
              <Skeleton class="h-2.5 w-[46%]" />
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

function FilterChip(props: { icon: "tag" | "search"; label: string; clearLabel: string; onClear: () => void }) {
  return (
    <View class={cx("flex-row items-center gap-1 pl-2.5 pr-1 border border-border bg-card", RADIUS.control, pick("h-8", "h-9"))}>
      <Icon name={props.icon} size={isTouch() ? 14 : 12} tone="muted" />
      <Text class={cx("font-medium text-foreground", pick("text-xs", "text-[13px]"))} style={{ numberOfLines: 1 }}>
        {props.label}
      </Text>
      <IconButton icon="x" label={props.clearLabel} size="sm" iconSize={12} onPress={() => props.onClear()} />
    </View>
  );
}

function ClearAllChip(props: { id: string }) {
  return (
    <View
      class={cx(
        "px-2.5 flex-row items-center border border-border bg-transparent",
        pick("h-8", "h-9"),
        RADIUS.control,
        FOCUS_RING,
        motionClass("instant", "colors"),
        "hover:bg-accent active:scale-[0.98]",
      )}
      role="button"
      focusable
      accessibilityLabel="清除全部筛选"
      testID="browse-clear-all"
      onPress={() => clearBrowseFilters(props.id)}
    >
      <Text class={cx("font-medium text-muted-foreground", pick("text-xs", "text-[13px]"))}>清除全部</Text>
    </View>
  );
}

/** 当前生效的分类 / 搜索条件：只显示一行紧凑摘要，可单独清除或全部清除。 */
function ActiveFilterChips(props: { id: string; clearAll?: boolean }) {
  const cur = () => browseSessions()[props.id] ?? sessionFor(props.id);
  const filter = () => cur().category;
  const query = () => cur().query.trim();
  const has = () => !!filter() || query().length > 0;
  return (
    <If when={has()}>
      <View class="flex-row items-center gap-2 flex-wrap">
        <If when={!!filter()}>
          <FilterChip
            icon="tag"
            label={`分类：${filter()?.name ?? ""}`}
            clearLabel="清除分类筛选"
            onClear={() => selectCategory(props.id, null)}
          />
        </If>
        <If when={query().length > 0}>
          <FilterChip
            icon="search"
            label={`搜索：${query()}`}
            clearLabel="清除搜索"
            onClear={() => {
              setSearchDraft(props.id, "");
              commitSearch(props.id);
            }}
          />
        </If>
        <If when={props.clearAll !== false}>
          <ClearAllChip id={props.id} />
        </If>
      </View>
    </If>
  );
}

/** 桌面端一条干净的工具条：来源切换 + 筛选入口 + 当前条件摘要 + 结果数 + 刷新。 */
function BrowseToolbar(props: { id: string; onOpenSource: () => void }) {
  const cur = () => browseSessions()[props.id] ?? sessionFor(props.id);
  const siteName = () => activeSite()?.name ?? "";
  const activeCount = () => (cur().category ? 1 : 0) + (cur().query.trim().length > 0 ? 1 : 0);
  const resultText = () => (cur().total != null ? `共 ${cur().total} 篇` : `已载入 ${cur().items.length} 篇`);
  return (
    <If when={!isCompact()}>
      <View
        class="flex-row items-center gap-2 pb-3 border-b border-border shrink-0"
        testID="browse-toolbar"
      >
        <View
          class={cx(
            "flex-row items-center gap-1.5 h-8 px-2.5 border border-border bg-card shrink-0",
            RADIUS.control,
            FOCUS_RING,
            motionClass("instant", "colors"),
            "hover:bg-accent active:scale-[0.98]",
          )}
          role="button"
          focusable
          accessibilityLabel="切换来源"
          testID="browse-source"
          onPress={() => props.onOpenSource()}
        >
          <Text class="text-[13px] font-medium text-foreground" style={{ numberOfLines: 1, maxWidth: 160 }}>
            {siteName()}
          </Text>
          <Icon name="chevron-down" size={13} tone="muted" />
        </View>
        <View
          class={cx(
            "flex-row items-center gap-1.5 h-8 px-3 border shrink-0",
            RADIUS.control,
            FOCUS_RING,
            motionClass("instant", "colors"),
            activeCount() > 0
              ? "bg-primary border-primary hover:bg-primary/90"
              : "bg-card border-border hover:bg-accent",
            "active:scale-[0.98]",
          )}
          role="button"
          focusable
          accessibilityLabel="打开筛选"
          testID="browse-filter"
          onPress={() => openFilterSheet()}
        >
          <Icon name="sliders-horizontal" size={14} tone={activeCount() > 0 ? "primaryFg" : "muted"} />
          <Text class={cx("text-[13px] font-medium", activeCount() > 0 ? "text-primary-foreground" : "text-foreground")}>筛选</Text>
          {() =>
            activeCount() > 0 ? (
              <Text class="text-[11px] font-medium text-primary-foreground/75">{activeCount()}</Text>
            ) : null
          }
        </View>
        <View class="flex-1 min-w-0 flex-row items-center gap-2 flex-wrap">
          <If
            when={activeCount() > 0}
            else={
              <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                {`当前：${siteName()} · 全部图集`}
              </Text>
            }
          >
            <ActiveFilterChips id={props.id} />
          </If>
        </View>
        <Text class="text-xs text-muted-foreground shrink-0" style={{ fontVariant: ["tabular-nums"] }}>
          {resultText()}
        </Text>
        <IconButton
          icon="refresh-cw"
          label="刷新列表"
          variant="ghost"
          size="sm"
          onPress={() => refreshBrowse(props.id)}
          testID="browse-refresh"
        />
      </View>
    </If>
  );
}

/** 紧凑布局工具条：来源切换 + 筛选入口 + 结果数；筛选条件生效时只多一行可清除摘要。 */
function CompactToolbar(props: { id: string; site: PluginMeta; onOpenSource: () => void }) {
  const cur = () => browseSessions()[props.id] ?? sessionFor(props.id);
  const activeCount = () => (cur().category ? 1 : 0) + (cur().query.trim().length > 0 ? 1 : 0);
  const resultText = () => (cur().total != null ? `共 ${cur().total} 篇` : `${cur().items.length} 篇`);
  return (
    <If when={isCompact()}>
      <View class="flex-row items-center gap-2" testID="browse-compact-toolbar">
        <View
          class={cx(
            "flex-row items-center gap-1 h-8 px-2.5 border border-border bg-card shrink-0 min-w-0",
            RADIUS.control,
            FOCUS_RING,
            "active:bg-accent",
          )}
          role="button"
          focusable
          accessibilityLabel="切换来源"
          testID="browse-source"
          onPress={() => props.onOpenSource()}
        >
          <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1, maxWidth: 128 }}>
            {props.site.name}
          </Text>
          <Icon name="chevron-down" size={12} tone="muted" />
        </View>
        <View
          class={cx(
            "flex-row items-center gap-1.5 h-8 px-2.5 border shrink-0",
            RADIUS.control,
            FOCUS_RING,
            activeCount() > 0
              ? "bg-primary border-primary"
              : "bg-card border-border active:bg-accent",
          )}
          role="button"
          focusable
          accessibilityLabel="打开筛选"
          testID="browse-filter"
          onPress={() => openFilterSheet()}
        >
          <Icon name="sliders-horizontal" size={isTouch() ? 15 : 13} tone={activeCount() > 0 ? "primaryFg" : "muted"} />
          <Text class={cx("text-xs font-medium", activeCount() > 0 ? "text-primary-foreground" : "text-foreground")}>
            {activeCount() > 0 ? `筛选 · ${activeCount()}` : "筛选"}
          </Text>
        </View>
        <View class="flex-1" />
        <Text class="text-[11px] text-muted-foreground shrink-0" style={{ fontVariant: ["tabular-nums"] }}>
          {resultText()}
        </Text>
      </View>
      <If when={activeCount() > 0}>
        <View testID="browse-active-filters">
          <ActiveFilterChips id={props.id} clearAll />
        </View>
      </If>
    </If>
  );
}

function BrowseEmptyNoSites() {
  return (
    <View class="flex-1 h-full w-full items-center justify-center px-5 py-10" testID="browse-empty">
      <View class="w-full max-w-[620px]">
        <EmptyState
          icon="images"
          title="空画廊"
          description="Vitrine 本身不内置任何站点。安装一个站点插件（.wasm），就能在这里浏览、观看和下载它的图集。"
        >
          <Button label="安装插件…" icon="puzzle" onPress={() => requestInstallFlow()} testID="empty-install" />
          <Button label="查看插件规范" variant="outline" icon="file-text" onPress={() => void openExternal(SPEC_URL)} />
        </EmptyState>
      </View>
    </View>
  );
}

/** 紧凑布局顶部：品牌行 + 搜索 + 来源/筛选工具条；桌面端这些在全局 TopNav 与 BrowseToolbar 中。 */
function CompactHeader(props: { site: PluginMeta; onOpenSource: () => void }) {
  return (
    <If when={isCompact()}>
      <View
        class="shrink-0 gap-2.5 bg-background border-b border-border"
        style={{
          paddingTop: 10 + safeTop(),
          paddingLeft: gutter(),
          paddingRight: gutter(),
          paddingBottom: 10,
        }}
      >
        <View class="flex-row items-center gap-2">
          <AppIcon size={24} />
          <View class="flex-1">
            <Text class="text-[17px] font-semibold text-foreground tracking-tight" style={{ letterSpacing: -0.2 }}>Vitrine</Text>
          </View>
          <UpdateHint compact />
          <IconButton
            icon="refresh-cw"
            label="刷新列表"
            variant="ghost"
            size="sm"
            onPress={() => refreshBrowse(props.site.id)}
            testID="browse-refresh"
          />
        </View>
        <If when={!!props.site.features.search}>
          <SearchInput
            value={searchDraftFor(props.site.id)}
            onChange={(v) => setSearchDraft(props.site.id, v)}
            placeholder="搜索标题、标签…"
            accessibilityLabel="搜索图集"
            class="w-full"
            testID="browse-search"
          />
        </If>
        <CompactToolbar id={props.site.id} site={props.site} onOpenSource={props.onOpenSource} />
      </View>
    </If>
  );
}

/** 筛选弹层：紧凑布局为底部圆角弹层（选中后自动收起）；桌面端为居中对话框（可连续组合条件）。 */
function FilterOverlay(props: { id: string }) {
  const cur = () => browseSessions()[props.id] ?? sessionFor(props.id);
  const activeCount = () => (cur().category ? 1 : 0) + (cur().query.trim().length > 0 ? 1 : 0);
  const scrollHeight = () =>
    isCompact() ? Math.round(windowSize().height * 0.46) : Math.min(500, Math.max(260, windowSize().height - 300));
  const pickAndMaybeClose = () => {
    if (isCompact()) closeFilterSheet();
  };
  return (
    <View
      class={cx("absolute inset-0 z-40", isCompact() ? "flex-col justify-end" : "items-center justify-center px-6")}
      testID="filter-sheet"
    >
      <View class="absolute inset-0 bg-scrim/45" onPress={closeFilterSheet} accessibilityLabel="关闭筛选" testID="filter-sheet-scrim" />
      <View
        class={cx(
          "relative bg-card border border-border",
          isCompact()
            ? "rounded-t-[18px] px-4 pt-4 gap-3"
            : "w-full max-w-[660px] p-5 gap-4",
          RADIUS.sheet,
        )}
        style={
          isCompact()
            ? { paddingBottom: 18 + safeBottom(), maxHeight: Math.round(windowSize().height * 0.82) }
            : { maxHeight: Math.round(windowSize().height * 0.82) }
        }
      >
        <View class="flex-row items-center justify-between gap-3">
          <View class="gap-0.5 flex-1 min-w-0">
            <Text class="text-[17px] font-semibold text-foreground tracking-tight">筛选</Text>
            <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              按来源、分类或标签缩小范围
            </Text>
          </View>
          <IconButton icon="x" label="关闭筛选" variant="ghost" onPress={closeFilterSheet} testID="filter-sheet-close" />
        </View>
        <Scroll class="w-full" style={{ maxHeight: scrollHeight() }} testID="filter-sheet-scroll">
          <View class="gap-4 pb-1 pr-1">
            <View class="gap-2">
              <Text class="text-[11px] font-medium text-muted-foreground">来源</Text>
              <SitePills onPicked={pickAndMaybeClose} />
            </View>
            <View class="h-px bg-border" />
            <View class="gap-2">
              <Text class="text-[11px] font-medium text-muted-foreground">分类与标签</Text>
              <CategoryPills onPicked={pickAndMaybeClose} />
            </View>
          </View>
        </Scroll>
        <If when={!isCompact()}>
          <View class="flex-row items-center justify-between gap-3 pt-3 border-t border-border">
            <Text class="text-xs text-muted-foreground">
              {activeCount() > 0 ? `已选 ${activeCount()} 项筛选` : "未选择筛选条件"}
            </Text>
            <View class="flex-row items-center gap-2">
              <Button
                label="清除筛选"
                variant="ghost"
                size="sm"
                icon="rotate-ccw"
                onPress={() => clearBrowseFilters(props.id)}
                testID="filter-sheet-clear"
              />
              <Button label="查看结果" size="sm" icon="check" onPress={closeFilterSheet} testID="filter-sheet-done" />
            </View>
          </View>
        </If>
      </View>
    </View>
  );
}

/** 来源切换弹层：来源再多也只在这里纵向滚动，主视图只显示当前来源。 */
function SourceOverlay(props: { onClose: () => void }) {
  const maxHeight = () => Math.min(360, Math.max(180, windowSize().height - 300));
  const listHeight = () => Math.min(maxHeight(), Math.max(72, Math.ceil(enabledSites().length / 2) * 48));
  return (
    <View class={cx("absolute inset-0 z-40 items-center justify-center px-6", isCompact() ? "pb-20" : "")} testID="source-sheet">
      <View
        class="absolute inset-0 bg-scrim/45"
        onPress={props.onClose}
        accessibilityLabel="关闭来源列表"
        testID="source-sheet-scrim"
      />
      <View class={cx("relative w-full max-w-[400px] bg-card border border-border p-4 gap-3", RADIUS.sheet)}>
        <View class="flex-row items-center justify-between gap-3">
          <View class="gap-0.5 flex-1 min-w-0">
            <Text class="text-[17px] font-semibold text-foreground tracking-tight">切换来源</Text>
            <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              {`${enabledSites().length} 个已启用来源`}
            </Text>
          </View>
          <IconButton icon="x" label="关闭来源列表" variant="ghost" onPress={props.onClose} testID="source-sheet-close" />
        </View>
        <Scroll class="w-full" style={{ height: listHeight() }} testID="source-sheet-scroll">
          <View class="pb-1 pr-1">
            <SitePills onPicked={props.onClose} />
          </View>
        </Scroll>
        <Text class="text-[11px] text-muted-foreground">切换来源只改变当前画廊内容，不会卸载插件。</Text>
      </View>
    </View>
  );
}

export function BrowsePage() {
  let scrollRef: ScrollRef | null = null;
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  const sourceMenuOpen = signal(false);

  // 搜索防抖：草稿文本变化 320ms 后提交查询；切站点/卸载时清理计时器。
  effect(() => {
    const id = activeSiteId();
    if (!id) return;
    const meta = enabledSites().find((s) => s.id === id);
    if (!meta || !meta.features.search) return;
    const text = searchDraftFor(id);
    const applied = sessionFor(id).query;
    if (text.trim() === applied.trim()) return;
    const timer = setTimeout(() => {
      if (searchTimer === timer) searchTimer = null;
      commitSearch(id);
    }, 320);
    searchTimer = timer;
    cleanup(() => {
      clearTimeout(timer);
      if (searchTimer === timer) searchTimer = null;
    });
  });

  // 重新查询（刷新 / 切分类 / 搜索）后回到列表顶部。
  effect(() => {
    browseScrollReset();
    if (scrollRef) scrollRef.scrollTo({ x: 0, y: 0, animated: false });
  });

  // 离开浏览页时收起来源弹层，避免返回时残留遮罩。
  effect(() => {
    if (route().name !== "browse" && sourceMenuOpen()) sourceMenuOpen.set(false);
  });

  return (
    <View class="flex-1 h-full flex-col bg-background relative" testID="browse-page">
      {() => {
        const site = activeSite();
        if (!site) {
          return <BrowseEmptyNoSites />;
        }
        const id = site.id;
        const s = () => {
          const all = browseSessions();
          return all[id] ?? sessionFor(id);
        };
        const hasFilter = () => {
          const cur = s();
          return !!cur.category || cur.query.trim().length > 0;
        };
        return (
          <>
            <CompactHeader site={site} onOpenSource={() => sourceMenuOpen.set(true)} />
            <Scroll
              class="flex-1"
              contentClass="items-center"
              ref={(r: ScrollRef | null) => {
                scrollRef = r;
              }}
              onScroll={(e) => {
                const cur = activeSiteId();
                if (!cur) return;
                rememberScroll(cur, e.offset.y);
                const remain = e.contentSize.height - e.offset.y - e.size.height;
                // 初始布局完成时的 onScroll（offset 0）不自动翻页；只有用户真正滚动接近底部才加载下一页。
                if (e.offset.y > 24 && remain < 320) void loadMore(cur);
              }}
              testID="browse-scroll"
            >
              <View
                class="w-full"
                style={{
                  maxWidth: CONTENT_MAX + gutter() * 2,
                  paddingLeft: gutter(),
                  paddingRight: gutter(),
                  paddingTop: isCompact() ? 12 : 20,
                  paddingBottom: isCompact() ? 76 + safeBottom() : 28,
                }}
              >
                <View style={{ gap: isCompact() ? 14 : 16 }}>
                  <BrowseToolbar id={id} onOpenSource={() => sourceMenuOpen.set(true)} />

                  {() => {
                    const cur = s();
                    if (cur.status === "loading" && cur.items.length === 0) {
                      return <SkeletonGrid />;
                    }
                    if (cur.status === "error" && cur.error && cur.items.length === 0) {
                      return (
                        <ErrorState
                          message={errorText(cur.error)}
                          title="列表加载失败"
                          onRetry={() => refreshBrowse(id)}
                        />
                      );
                    }
                    if (cur.items.length === 0) {
                      const filtered = !!cur.category || cur.query.trim().length > 0;
                      if (filtered) {
                        return (
                          <EmptyState
                            icon="search"
                            title="没有匹配的图集"
                            description="换一个关键词试试，或清除分类与搜索词后查看全部内容。"
                          >
                            <Button label="清除筛选" variant="outline" icon="rotate-ccw" onPress={() => clearBrowseFilters(id)} />
                          </EmptyState>
                        );
                      }
                      return (
                        <EmptyState
                          icon="images"
                          title="这个站点还没有内容"
                          description="插件返回了空的列表。可以稍后刷新，或检查站点插件的状态。"
                        >
                          <Button label="刷新" variant="outline" icon="refresh-cw" onPress={() => refreshBrowse(id)} />
                        </EmptyState>
                      );
                    }
                    return (
                      <View class="gap-4">
                        <If when={hasFilter()}>
                          <Text class="text-xs text-muted-foreground" testID="browse-results-summary">
                            {s().total != null ? `筛选结果 · 共 ${s().total} 篇` : `筛选结果 · 已载入 ${s().items.length} 篇`}
                          </Text>
                        </If>
                        <View class="flex-row flex-wrap" style={{ gap: gridGap() }}>
                          <Each of={cur.items} key={(p) => p.id}>
                            {(post) => <PostCard pluginId={id} post={post()} width={cardWidth()} index={cur.items.findIndex((x) => x.id === post().id)} />}
                          </Each>
                        </View>
                        <View class="items-center pt-1 pb-2">
                          {() => {
                            const latest = s();
                            if (latest.status === "loadingMore") {
                              return (
                                <View class="flex-row items-center gap-2 py-2">
                                  <Spinner size={15} tone="muted" />
                                  <Text class="text-xs text-muted-foreground">正在加载更多…</Text>
                                </View>
                              );
                            }
                            if (latest.moreError) {
                              return (
                                <ErrorState
                                  compact
                                  title="加载更多失败"
                                  message={errorText(latest.moreError)}
                                  onRetry={() => void loadMore(id)}
                                />
                              );
                            }
                            if (!latest.nextCursor) {
                              return (
                                <Text class="text-xs text-muted-foreground py-2">
                                  {latest.total != null ? `已经到底了 · 共 ${latest.total} 篇` : "已经到底了"}
                                </Text>
                              );
                            }
                            return (
                              <Button label="加载更多" variant="outline" size="sm" onPress={() => void loadMore(id)} />
                            );
                          }}
                        </View>
                      </View>
                    );
                  }}
                </View>
              </View>
            </Scroll>
            <If when={filterSheetOpen()}>
              <FilterOverlay id={id} />
            </If>
            <If when={sourceMenuOpen()}>
              <SourceOverlay onClose={() => sourceMenuOpen.set(false)} />
            </If>
          </>
        );
      }}
    </View>
  );
}
