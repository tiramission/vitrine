// 浏览页：当前站点的搜索、分类筛选与帖子网格（分页加载、刷新、滚动加载更多）。
import { cleanup, effect, Scroll, Text, View, windowSize } from "nsh";
import type { ScrollRef } from "nsh";
import { errorText, formatDuration } from "../format";
import {
  activeSite,
  activeSiteId,
  browseScrollReset,
  browseSessions,
  clearBrowseFilters,
  commitSearch,
  enabledSites,
  loadMore,
  openPost,
  refreshBrowse,
  rememberScroll,
  requestInstallFlow,
  searchDraftFor,
  selectCategory,
  sessionFor,
  setSearchDraft,
  openExternal,
} from "../store";
import type { ActiveFilter, PluginMeta, PostSummary } from "../types";
import { RemoteImage } from "../components/RemoteImage";
import { Badge, EmptyState, ErrorState, Skeleton, Spinner } from "../ui/Feedback";
import { Button, IconButton } from "../ui/Button";
import { SearchInput } from "../ui/Input";
import { Icon } from "../ui/Icon";
import { cx, FOCUS_RING, RADIUS, SIDEBAR_WIDTH } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isPhone, isTouch, pick, safeBottom, safeTop } from "../ui/responsive";
import { MenuButton } from "../components/MenuButton";

const SPEC_URL = "https://github.com/tiramission/vitrine/blob/main/docs/plugin-spec.md";

/** 紧凑布局下页面左右边距合计：手机 24（px-3），平板 / 窄窗 32（px-4）。 */
function compactGutter(): number {
  return isPhone() ? 24 : 32;
}

function contentWidth(): number {
  if (isCompact()) return Math.max(240, windowSize().width - compactGutter());
  return Math.max(320, windowSize().width - SIDEBAR_WIDTH - 56);
}

function gridColumns(): number {
  const w = contentWidth();
  if (isCompact()) {
    if (w >= 720) return 4;
    if (w >= 560) return 3;
    if (w >= 300) return 2;
    return 1;
  }
  if (w >= 1120) return 4;
  if (w >= 820) return 3;
  if (w >= 520) return 2;
  return 1;
}

function cardWidth(): number {
  const cols = gridColumns();
  const gap = isPhone() ? 10 : isCompact() ? 12 : 16;
  return Math.floor((contentWidth() - gap * (cols - 1)) / cols);
}

/** 封面高度按卡片宽度取 3:4 左右的统一比例，不同列数下视觉一致。 */
function coverHeight(width: number): number {
  return Math.max(96, Math.round(width * (isCompact() ? 0.72 : 0.66)));
}

function PostCard(props: { pluginId: string; post: PostSummary; width: number }) {
  return (
    <View
      style={{ width: props.width }}
      class={cx(
        "border border-border bg-card overflow-hidden",
        RADIUS.card,
        FOCUS_RING,
        motionClass("fast", "all"),
        "hover:border-brass/60 hover:-translate-y-0.5 active:scale-[0.99]",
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
      <View class={isPhone() ? "p-2.5 gap-1.5" : "p-3 gap-2"}>
        <Text
          class={cx("font-medium text-foreground", pick("text-[13px]", "text-[14px]"))}
          style={{ numberOfLines: 2, lineHeight: isTouch() ? 20 : 19 }}
        >
          {props.post.title}
        </Text>
        <View class="flex-row items-center justify-between gap-2">
          <Text class={cx("flex-1 text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ numberOfLines: 1 }}>
            {props.post.date ?? ""}
          </Text>
          <View class="flex-row items-center gap-1">
            <If when={props.post.mediaKind === "video"}>
              <Badge
                tone="brass"
                icon="film"
                label={props.post.durationMs ? formatDuration(props.post.durationMs) : "视频"}
              />
            </If>
            <If when={props.post.mediaKind !== "video" && props.post.mediaCount != null}>
              <Badge icon="images" label={`${props.post.mediaCount ?? 0} 图`} />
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
    <View class={isPhone() ? "flex-row flex-wrap gap-2.5" : isCompact() ? "flex-row flex-wrap gap-3" : "flex-row flex-wrap gap-4"}>
      <Each of={Array.from({ length: count() }, (_, i) => i)} key={(n) => n}>
        {(n) => (
          <View
            style={{ width: cardWidth() }}
            class={cx("border border-border bg-card overflow-hidden", RADIUS.card)}
          >
            <Skeleton class="w-full rounded-none" style={{ height: coverHeight(cardWidth()) }} />
            <View class={isPhone() ? "p-2.5 gap-1.5" : "p-3 gap-2"}>
              <Skeleton class="h-4 w-[82%]" />
              <Skeleton class="h-3 w-[52%]" />
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

function FilterChip(props: { icon: "tag" | "search"; label: string; clearLabel: string; onClear: () => void }) {
  return (
    <View class={cx("flex-row items-center gap-1.5 pl-2.5 pr-0.5 rounded-full border border-brass/40 bg-brass/10", pick("h-7", "h-11"))}>
      <Icon name={props.icon} size={isTouch() ? 14 : 12} tone="brass" />
      <Text class={cx("font-medium text-brass", pick("text-xs", "text-[13px]"))} style={{ numberOfLines: 1 }}>
        {props.label}
      </Text>
      <IconButton icon="x" label={props.clearLabel} size="sm" iconSize={11} onPress={() => props.onClear()} />
    </View>
  );
}

function BrowseEmptyNoSites() {
  return (
    <EmptyState
      icon="images"
      title="空画廊"
      description="Vitrine 本身不内置任何站点。安装一个站点插件（.wasm），就能在这里浏览、观看和下载它的图集。"
    >
      <Button label="安装插件…" icon="puzzle" onPress={() => requestInstallFlow()} testID="empty-install" />
      <Button label="查看插件规范" variant="outline" icon="file-text" onPress={() => void openExternal(SPEC_URL)} />
    </EmptyState>
  );
}

function BrowseHeader(props: { site: PluginMeta; filter: ActiveFilter | null; query: string }) {
  const id = props.site.id;
  const hasFilter = () => !!props.filter || props.query.trim().length > 0;
  return (
    <View
      class={cx(
        "gap-3 border-b border-border bg-background shrink-0",
        isCompact() ? (isPhone() ? "px-3 pb-3" : "px-4 pb-3") : "px-7 pt-5 pb-4",
      )}
      style={isCompact() ? { paddingTop: 12 + safeTop() } : undefined}
    >
      <View class="flex-row items-center justify-between gap-4">
        <MenuButton />
        <View class="flex-1 gap-1">
          <Text
            class={isCompact() ? "text-[18px] font-semibold text-foreground tracking-tight" : "text-[20px] font-semibold text-foreground tracking-tight"}
            style={{ numberOfLines: 1 }}
          >
            {props.site.name}
          </Text>
          <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))} style={{ numberOfLines: 1 }}>
            {props.site.description}
          </Text>
        </View>
        <View class="flex-row items-center gap-2">
          <If when={!isCompact() && props.site.features.search}>
            <SearchInput
              value={searchDraftFor(id)}
              onChange={(v) => setSearchDraft(id, v)}
              placeholder="搜索标题、标签…"
              accessibilityLabel="搜索图集"
              class="w-64"
              testID="browse-search"
            />
          </If>
          <IconButton
            icon="refresh-cw"
            label="刷新列表"
            variant="outline"
            onPress={() => refreshBrowse(id)}
            testID="browse-refresh"
          />
        </View>
      </View>
      <If when={isCompact() && props.site.features.search}>
        <SearchInput
          value={searchDraftFor(id)}
          onChange={(v) => setSearchDraft(id, v)}
          placeholder="搜索标题、标签…"
          accessibilityLabel="搜索图集"
          class="w-full"
          testID="browse-search"
        />
      </If>
      <If when={hasFilter()}>
        <View class="flex-row items-center gap-2 flex-wrap">
          <If when={props.filter}>
            <FilterChip
              icon="tag"
              label={`分类：${props.filter?.name ?? ""}`}
              clearLabel="清除分类筛选"
              onClear={() => selectCategory(id, null)}
            />
          </If>
          <If when={props.query.trim().length > 0}>
            <FilterChip
              icon="search"
              label={`搜索：${props.query.trim()}`}
              clearLabel="清除搜索"
              onClear={() => {
                setSearchDraft(id, "");
                commitSearch(id);
              }}
            />
          </If>
          <View
            class={cx(
              "px-3 flex-row items-center",
              pick("h-7", "h-11"),
              RADIUS.control,
              FOCUS_RING,
              motionClass("instant", "colors"),
              "hover:bg-accent",
            )}
            role="button"
            focusable
            accessibilityLabel="清除全部筛选"
            onPress={() => clearBrowseFilters(id)}
          >
            <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))}>清除全部</Text>
          </View>
        </View>
      </If>
    </View>
  );
}

export function BrowsePage() {
  let scrollRef: ScrollRef | null = null;
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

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

  return (
    <View class="flex-1 h-full flex-col bg-background" testID="browse-page">
      {() => {
        const site = activeSite();
        if (!site) {
          return <BrowseEmptyNoSites />;
        }
        const id = site.id;
        const s = () => {
          // 读取该站点的会话；切换站点/筛选/查询时随 sessions 更新。
          const all = browseSessions();
          return all[id] ?? sessionFor(id);
        };
        return (
          <>
            {() => {
              const cur = s();
              return <BrowseHeader site={site} filter={cur.category} query={cur.query} />;
            }}
            <Scroll
              class="flex-1"
              ref={(r: ScrollRef | null) => {
                scrollRef = r;
              }}
              onScroll={(e) => {
                const cur = activeSiteId();
                if (!cur) return;
                rememberScroll(cur, e.offset.y);
                const remain = e.contentSize.height - e.offset.y - e.size.height;
                if (remain < 420) void loadMore(cur);
              }}
              testID="browse-scroll"
            >
              <View
                class={cx("w-full gap-5", isCompact() ? (isPhone() ? "px-3 pt-3 gap-3" : "px-4 pt-4 gap-4") : "px-7 py-6")}
                style={isCompact() ? { paddingBottom: 20 + safeBottom() } : undefined}
              >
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
                    <>
                      <View class={isPhone() ? "flex-row flex-wrap gap-2.5" : isCompact() ? "flex-row flex-wrap gap-3" : "flex-row flex-wrap gap-4"}>
                        <Each of={cur.items} key={(p) => p.id}>
                          {(post) => <PostCard pluginId={id} post={post()} width={cardWidth()} />}
                        </Each>
                      </View>
                      <View class="items-center pt-1 pb-3">
                        {() => {
                          const latest = s();
                          if (latest.status === "loadingMore") {
                            return (
                              <View class="flex-row items-center gap-2 py-2">
                                <Spinner size={15} />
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
                    </>
                  );
                }}
              </View>
            </Scroll>
          </>
        );
      }}
    </View>
  );
}
