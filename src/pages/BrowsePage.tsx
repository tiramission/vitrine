// 浏览页（方案 C · 棱镜 Prism）：
// 桌面 7/5 Bento 首屏（焦点大图 + 钴蓝 / 橘红统计磁贴 + 继续浏览卡）、来源与分类胶囊、五列圆角作品格；
// 紧凑布局为圆角 Hero、蓝橙统计小卡、两列网格与筛选底部弹层。
import { cleanup, effect, reduceMotion, Scroll, signal, Text, token, View, windowSize } from "nsh";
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
  recentPosts,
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
const BENTO_GAP = 14;

function gutter(): number {
  if (!isCompact()) return 24;
  return isPhone() ? 14 : 18;
}

function contentWidth(): number {
  return Math.max(260, Math.min(CONTENT_MAX, windowSize().width - gutter() * 2));
}

function gridGap(): number {
  return isPhone() ? 9 : isCompact() ? 12 : BENTO_GAP;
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

/** 作品格封面高度：接近 4:3 的横向画幅，与原型圆角卡片一致。 */
function coverHeight(width: number): number {
  return Math.max(88, Math.round(width / COVER_ASPECT));
}

function PostCard(props: { pluginId: string; post: PostSummary; width: number; index?: number }) {
  // 列表波浪入场：前 12 张卡片按序号错峰淡入（每张 45ms，封顶约 0.5s）；减少动态效果时直接呈现。
  const instant = reduceMotion() || (props.index ?? 0) > 11;
  const appeared = signal(instant);
  effect(() => {
    if (appeared()) return;
    const idx = props.index ?? 0;
    const timer = setTimeout(() => appeared.set(true), 40 + idx * 45);
    cleanup(() => clearTimeout(timer));
  });
  return (
    <View
      style={{ width: props.width, opacity: appeared() ? 1 : 0 }}
      class={cx(
        "border border-border/60 bg-card overflow-hidden shadow-sm",
        RADIUS.card,
        FOCUS_RING,
        motionClass("slow", "all"),
        "hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.99]",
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
      <View class={isPhone() ? "p-2 gap-1" : "p-2.5 gap-1.5"}>
        <Text
          class={cx("font-bold text-foreground", pick("text-[13px]", "text-[14px]"))}
          style={{ numberOfLines: 2, lineHeight: isTouch() ? 19 : 20 }}
        >
          {props.post.title}
        </Text>
        <View class="flex-row items-center justify-between gap-2">
          <Text class={cx("flex-1 text-muted-foreground font-medium", pick("text-[11px]", "text-xs"))} style={{ numberOfLines: 1 }}>
            {props.post.date ?? ""}
          </Text>
          <View class="flex-row items-center gap-1">
            <If when={props.post.mediaKind === "video"}>
              <Badge tone="highlight" icon="film" label={props.post.durationMs ? formatDuration(props.post.durationMs) : "视频"} />
            </If>
            <If when={props.post.mediaKind !== "video" && props.post.mediaCount != null}>
              <Badge tone="primary" icon="images" label={`${props.post.mediaCount ?? 0} 图`} />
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
          <View style={{ width: cardWidth() }} class={cx("border border-border/60 bg-card overflow-hidden shadow-sm", RADIUS.card)}>
            <Skeleton class="w-full rounded-none" style={{ height: coverHeight(cardWidth()) }} />
            <View class="p-2.5 gap-1.5">
              <Skeleton class="h-3.5 w-[82%]" />
              <Skeleton class="h-2.5 w-[52%]" />
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

/** 首屏焦点大图：用当前列表第一篇作品做 Hero，不引入协议外元数据。 */
function FeatureCard(props: { pluginId: string; post: PostSummary; width: number; height: number }) {
  return (
    <View
      class={cx("relative overflow-hidden bg-foreground shrink-0", FOCUS_RING, motionClass("fast", "transform"), "active:scale-[0.995]")}
      style={{ width: props.width, height: props.height, borderRadius: 24 }}
      role="button"
      focusable
      accessibilityLabel={`查看焦点图集 ${props.post.title}`}
      testID={`feature-post-${props.post.id}`}
      onPress={() => void openPost(props.pluginId, props.post.id, props.post.title)}
    >
      <RemoteImage
        pluginId={props.pluginId}
        src={props.post.thumb}
        mode="cover"
        class="absolute inset-0 w-full h-full"
        placeholderIcon={props.post.mediaKind === "video" ? "film" : "image"}
      />
      <View class={cx("absolute left-0 right-0 bottom-0 p-3.5 gap-1.5 bg-scrim/70")}>
        <View class="flex-row items-center gap-2 flex-wrap">
          <Badge tone="primary" icon="images" label="馆藏焦点" />
          <If when={props.post.mediaKind === "video"}>
            <Badge tone="overlay" icon="film" label={props.post.durationMs ? formatDuration(props.post.durationMs) : "视频"} />
          </If>
          <If when={props.post.mediaKind !== "video" && props.post.mediaCount != null}>
            <Badge tone="overlay" icon="images" label={`${props.post.mediaCount ?? 0} 张媒体`} />
          </If>
          <If when={props.post.locked}>
            <Badge tone="warning" icon="lock" label="需要密码" />
          </If>
        </View>
        <Text
          class={cx("font-bold text-on-media tracking-tight", isCompact() ? "text-[18px]" : "text-[24px]")}
          style={{ numberOfLines: 2, lineHeight: isCompact() ? 23 : 29 }}
        >
          {props.post.title}
        </Text>
        <If when={!!props.post.excerpt}>
          <Text class="text-on-media/80 text-[11px]" style={{ numberOfLines: isCompact() ? 1 : 2, lineHeight: 17 }}>
            {props.post.excerpt ?? ""}
          </Text>
        </If>
        <View class="flex-row items-center justify-between gap-3">
          <Text class="text-[11px] font-medium text-on-media/75">{props.post.date ?? ""}</Text>
          <View class="flex-row items-center gap-1.5 h-8 px-3.5 rounded-full bg-plate">
            <Text class="text-xs font-bold text-plate-foreground">查看图集</Text>
            <Icon name="arrow-right" size={13} tone="plateFg" />
          </View>
        </View>
      </View>
    </View>
  );
}

/** 空画廊 / 无内容时也保持棱镜首屏：钴蓝到橘红的品牌渐变卡 + 站点介绍。 */
function StatementHero(props: { site: PluginMeta | null; width: number; height: number }) {
  return (
    <View
      class="relative overflow-hidden p-4 justify-end"
      style={{
        width: props.width,
        height: props.height,
        borderRadius: 24,
        backgroundImage: `linear-gradient(120deg, ${token("primary")} 0%, ${token("primary")} 46%, ${token("highlight")} 100%)`,
      }}
    >
      <View class="absolute top-4 right-4 size-16 rounded-full bg-plate/15" />
      <View class="absolute top-12 right-12 size-8 rounded-full bg-plate/25" />
      <View class="gap-2">
        <View class="self-start flex-row items-center gap-1.5 h-7 px-2.5 rounded-full bg-plate/90">
          <Icon name="images" size={12} tone="plateFg" />
          <Text class="text-[11px] font-bold text-plate-foreground">本地优先 · 无内置站点</Text>
        </View>
        <Text class={cx("font-bold text-on-media tracking-tight", isCompact() ? "text-[22px]" : "text-[30px]")} style={{ numberOfLines: 2, lineHeight: isCompact() ? 27 : 36 }}>
          {props.site ? props.site.name : "你的私人画廊橱窗"}
        </Text>
        <Text class="text-on-media/90 text-[13px]" style={{ numberOfLines: isCompact() ? 2 : 2, lineHeight: 19 }}>
          {props.site ? props.site.description || "这个站点还没有内容，稍后刷新或检查插件状态。" : "安装一个 .wasm 站点插件，就能在这里浏览、观看和下载它的图集。"}
        </Text>
      </View>
    </View>
  );
}

function StatBlue(props: { total: number | null; loaded: number; compact: boolean }) {
  const value = () => (props.total != null ? props.total : props.loaded);
  return (
    <View class={cx("flex-1 justify-between bg-primary shadow-sm", RADIUS.card, props.compact ? "p-3 h-[80px]" : "p-3.5 h-[128px]")} testID="stat-total">
      <View class="flex-row items-center justify-between">
        <Text class={cx("font-semibold text-primary-foreground/85", props.compact ? "text-[11px]" : "text-xs")}>
          {props.total != null ? "馆藏总数" : "已载入"}
        </Text>
        <Icon name="images" size={props.compact ? 15 : 17} tone="primaryFg" />
      </View>
      <View class="gap-0.5">
        <Text class={cx("font-bold text-primary-foreground tracking-tight", props.compact ? "text-[22px]" : "text-[34px]")} style={{ lineHeight: props.compact ? 25 : 37, fontVariant: ["tabular-nums"] }}>
          {value()}
        </Text>
        <Text class={cx("text-primary-foreground/80", props.compact ? "text-[10px]" : "text-[11px]")}>
          {props.total != null ? "篇图集 · 当前来源全部内容" : "篇图集 · 来源未给出总数"}
        </Text>
      </View>
    </View>
  );
}

function StatOrange(props: { count: number | null; compact: boolean; enabledSites: number }) {
  return (
    <View
      class={cx("justify-between bg-highlight shadow-sm shrink-0", RADIUS.card, props.compact ? "p-3 h-[80px] w-[108px]" : "p-3.5 h-[128px] w-[42%]")}
      testID="stat-categories"
    >
      <View class="flex-row items-center justify-between">
        <Text class={cx("font-semibold text-highlight-foreground/80", props.compact ? "text-[11px]" : "text-xs")}>
          分类标签
        </Text>
        <Icon name="tag" size={props.compact ? 14 : 16} tone="highlightFg" />
      </View>
      <View class="gap-0.5">
        <Text class={cx("font-bold text-highlight-foreground tracking-tight", props.compact ? "text-[22px]" : "text-[32px]")} style={{ lineHeight: props.compact ? 25 : 35, fontVariant: ["tabular-nums"] }}>
          {props.count != null ? props.count : "—"}
        </Text>
        <Text class={cx("text-highlight-foreground/80", props.compact ? "text-[10px]" : "text-[11px]")} style={{ numberOfLines: 1 }}>
          {props.count != null ? `个分类 · ${props.enabledSites} 个来源` : "来源未提供分类"}
        </Text>
      </View>
    </View>
  );
}

/** 继续浏览卡：展示最近打开过的图集（来自当前会话列表），否则给出探索引导。 */
function ContinueCard(props: { site: PluginMeta; compact: boolean }) {
  const recent = () => recentPosts().find((r) => r.pluginId === props.site.id) ?? recentPosts()[0] ?? null;
  return (
    <View class={cx("flex-1 justify-between bg-card border border-border/70 shadow-sm gap-2", RADIUS.card, props.compact ? "p-3" : "p-3.5")}>
      <View class="flex-row items-center justify-between">
        <View class="flex-row items-center gap-2">
          <Text class="text-[14px] font-bold text-foreground">继续浏览</Text>
          <View class="size-2 rounded-full bg-highlight" />
        </View>
        <Icon name="clock" size={16} tone="muted" />
      </View>
      {() => {
        const r = recent();
        if (r) {
          return (
            <View
              class={cx("flex-row items-center gap-2.5 p-1.5 -mx-1 rounded-2xl", FOCUS_RING, motionClass("instant", "colors"), "hover:bg-secondary active:bg-secondary")}
              role="button"
              focusable
              accessibilityLabel={`继续浏览 ${r.post.title}`}
              testID={`recent-post-${r.post.id}`}
              onPress={() => void openPost(r.pluginId, r.post.id, r.post.title)}
            >
              <RemoteImage
                pluginId={r.pluginId}
                src={r.post.thumb}
                class="size-11 rounded-xl shrink-0"
                placeholderIcon={r.post.mediaKind === "video" ? "film" : "image"}
              />
              <View class="flex-1 gap-1">
                <Text class="text-sm font-bold text-foreground" style={{ numberOfLines: 1 }}>{r.post.title}</Text>
                <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
                  {r.post.date ?? "上次打开"}
                </Text>
              </View>
              <Icon name="arrow-right" size={16} tone="primary" />
            </View>
          );
        }
        return (
          <View class="flex-1 justify-center gap-2">
            <Text class="text-sm text-muted-foreground" style={{ lineHeight: props.compact ? 21 : 22 }}>
              从上方分类或标签开始筛选，点开任意封面查看详情；打开过的图集会出现在这里。
            </Text>
            <View class="flex-row items-center gap-2 flex-wrap">
              <Badge tone="primary" icon="puzzle" label={`${enabledSites().length} 个来源已启用`} />
              <Badge tone="neutral" icon="shield-check" label="本地优先" />
            </View>
          </View>
        );
      }}
    </View>
  );
}

function HeroBento(props: { site: PluginMeta; items: PostSummary[]; total: number | null }) {
  const first = () => props.items[0] ?? null;
  const categoryCount = (): number | null => {
    const st = categoryStates()[props.site.id];
    if (!st || st.status !== "ready") return null;
    if (!props.site.features.categories) return 0;
    return st.items.filter((c) => c.kind !== "section").length;
  };
  return (
    <If when={isCompact()}>
      <View class="gap-2.5">
        {() => {
          const post = first();
          return post ? (
            <FeatureCard pluginId={props.site.id} post={post} width={contentWidth()} height={isPhone() ? 216 : 244} />
          ) : (
            <StatementHero site={props.site} width={contentWidth()} height={isPhone() ? 200 : 228} />
          );
        }}
        <View class="flex-row items-stretch gap-2.5">
          <StatBlue total={props.total} loaded={props.items.length} compact />
          <StatOrange count={categoryCount()} compact enabledSites={enabledSites().length} />
        </View>
        <ContinueCard site={props.site} compact />
      </View>
    </If>
  );
}

function HeroBentoDesktop(props: { site: PluginMeta; items: PostSummary[]; total: number | null }) {
  const leftW = () => Math.round((contentWidth() - BENTO_GAP) * 0.58);
  const rightW = () => contentWidth() - BENTO_GAP - leftW();
  const categoryCount = (): number | null => {
    const st = categoryStates()[props.site.id];
    if (!st || st.status !== "ready") return null;
    if (!props.site.features.categories) return 0;
    return st.items.filter((c) => c.kind !== "section").length;
  };
  return (
    <If when={!isCompact()}>
      <View class="flex-row items-stretch" style={{ gap: BENTO_GAP }}>
        {() => {
          const post = props.items[0] ?? null;
          return post ? (
            <FeatureCard pluginId={props.site.id} post={post} width={leftW()} height={300} />
          ) : (
            <StatementHero site={props.site} width={leftW()} height={300} />
          );
        }}
        <View style={{ width: rightW(), height: 300 }} class="gap-3">
          <View class="flex-row items-stretch gap-3">
            <StatBlue total={props.total} loaded={props.items.length} compact={false} />
            <StatOrange count={categoryCount()} compact={false} enabledSites={enabledSites().length} />
          </View>
          <ContinueCard site={props.site} compact={false} />
        </View>
      </View>
    </If>
  );
}

function FilterChip(props: { icon: "tag" | "search"; label: string; clearLabel: string; onClear: () => void }) {
  return (
    <View class={cx("flex-row items-center gap-1.5 pl-3 pr-1 rounded-full border border-primary/25 bg-primary/10", pick("h-8", "h-11"))}>
      <Icon name={props.icon} size={isTouch() ? 14 : 12} tone="primary" />
      <Text class={cx("font-semibold text-foreground", pick("text-xs", "text-[13px]"))} style={{ numberOfLines: 1 }}>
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
        "px-3.5 flex-row items-center bg-foreground",
        pick("h-8", "h-11"),
        RADIUS.pill,
        FOCUS_RING,
        motionClass("instant", "colors"),
        "hover:bg-foreground/85 active:scale-[0.97]",
      )}
      role="button"
      focusable
      accessibilityLabel="清除全部筛选"
      testID="browse-clear-all"
      onPress={() => clearBrowseFilters(props.id)}
    >
      <Text class={cx("font-semibold text-background", pick("text-xs", "text-[13px]"))}>清除全部</Text>
    </View>
  );
}

/** 当前生效的分类 / 搜索胶囊：桌面放在工具条里，紧凑布局只在筛选生效时出现一条。 */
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

/** 桌面端主视图只保留这一条工具条：来源切换 + 筛选入口 + 当前条件 + 结果数 + 刷新，不再把全部胶囊铺在画廊上方。 */
function BrowseToolbar(props: { id: string; onOpenSource: () => void }) {
  const cur = () => browseSessions()[props.id] ?? sessionFor(props.id);
  const siteName = () => activeSite()?.name ?? "";
  const activeCount = () => (cur().category ? 1 : 0) + (cur().query.trim().length > 0 ? 1 : 0);
  const resultText = () => (cur().total != null ? `共 ${cur().total} 篇` : `已载入 ${cur().items.length} 篇`);
  return (
    <If when={!isCompact()}>
      <View
        class={cx("flex-row items-center gap-2 px-3 py-2 bg-card border border-border/70 shadow-sm", RADIUS.card)}
        testID="browse-toolbar"
      >
        <View
          class={cx(
            "flex-row items-center gap-1.5 h-8 px-2.5 bg-secondary/80 shrink-0",
            RADIUS.pill,
            FOCUS_RING,
            motionClass("instant", "colors"),
            "hover:bg-accent active:scale-[0.97]",
          )}
          role="button"
          focusable
          accessibilityLabel="切换来源"
          testID="browse-source"
          onPress={() => props.onOpenSource()}
        >
          <Icon name="puzzle" size={14} tone="muted" />
          <Text class="text-xs font-bold text-foreground" style={{ numberOfLines: 1, maxWidth: 132 }}>
            {siteName()}
          </Text>
          <Icon name="chevron-down" size={13} tone="muted" />
        </View>
        <View
          class={cx(
            "flex-row items-center gap-1.5 h-8 px-3 bg-primary shadow-sm shrink-0",
            RADIUS.pill,
            FOCUS_RING,
            motionClass("fast", "transform"),
            "hover:bg-primary/90 active:scale-[0.97]",
          )}
          role="button"
          focusable
          accessibilityLabel="打开筛选"
          testID="browse-filter"
          onPress={() => openFilterSheet()}
        >
          <Icon name="sliders-horizontal" size={14} tone="primaryFg" />
          <Text class="text-xs font-bold text-primary-foreground">筛选</Text>
          {() =>
            activeCount() > 0 ? (
              <View class="items-center justify-center min-w-5 h-5 px-1 rounded-full bg-primary-foreground/20">
                <Text class="text-[10px] font-bold text-primary-foreground">{activeCount()}</Text>
              </View>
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
          variant="outline"
          size="sm"
          onPress={() => refreshBrowse(props.id)}
          testID="browse-refresh"
        />
      </View>
    </If>
  );
}

/** 紧凑布局：没有筛选时主视图不出现任何筛选块；已有筛选时只显示一条可清除的胶囊行。 */
function CompactFilterBar(props: { id: string }) {
  const cur = () => browseSessions()[props.id] ?? sessionFor(props.id);
  const show = () => isCompact() && (!!cur().category || cur().query.trim().length > 0);
  return (
    <If when={show()}>
      <View class="px-1" testID="browse-active-filters">
        <ActiveFilterChips id={props.id} clearAll />
      </View>
    </If>
  );
}

function BrowseEmptyNoSites() {
  return (
    <View class="flex-1 h-full w-full items-center justify-center px-5 py-10" testID="browse-empty">
      <View class="w-full max-w-[760px]">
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

/** 紧凑布局顶部：品牌行 + 更新提示 + 搜索胶囊；桌面端这些在全局 TopNav 中。 */
function CompactHeader(props: { site: PluginMeta }) {
  return (
    <If when={isCompact()}>
      <View
        class="shrink-0 gap-2 bg-background"
        style={{
          paddingTop: 10 + safeTop(),
          paddingLeft: gutter(),
          paddingRight: gutter(),
          paddingBottom: 8,
        }}
      >
        <View class="flex-row items-center gap-2">
          <AppIcon size={26} />
          <View class="flex-1">
            <Text class="text-[18px] font-bold text-foreground tracking-tight" style={{ letterSpacing: -0.4 }}>Vitrine</Text>
          </View>
          <UpdateHint compact />
          <IconButton
            icon="refresh-cw"
            label="刷新列表"
            variant="secondary"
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
      </View>
    </If>
  );
}

/**
 * 筛选弹层：紧凑布局为底部圆角弹层（选中后自动收起）；桌面端为居中大圆角对话框
 * （可连续组合来源/分类/标签，点「查看结果」或遮罩收起）。来源与分类再多也只在弹层内滚动。
 */
function FilterOverlay(props: { id: string }) {
  const cur = () => browseSessions()[props.id] ?? sessionFor(props.id);
  const activeCount = () => (cur().category ? 1 : 0) + (cur().query.trim().length > 0 ? 1 : 0);
  const scrollHeight = () =>
    isCompact() ? Math.round(windowSize().height * 0.44) : Math.min(480, Math.max(260, windowSize().height - 320));
  const pickAndMaybeClose = () => {
    if (isCompact()) closeFilterSheet();
  };
  return (
    <View
      class={cx("absolute inset-0 z-40", isCompact() ? "flex-col justify-end" : "items-center justify-center px-6")}
      testID="filter-sheet"
    >
      <View class="absolute inset-0 bg-scrim/50" onPress={closeFilterSheet} accessibilityLabel="关闭筛选" testID="filter-sheet-scrim" />
      <View
        class={cx(
          "relative bg-card border border-border shadow-lg",
          isCompact()
            ? "rounded-t-[24px] px-4 pt-3 gap-2.5"
            : "w-full max-w-[760px] rounded-[24px] p-5 gap-3",
        )}
        style={
          isCompact()
            ? { paddingBottom: 18 + safeBottom(), maxHeight: Math.round(windowSize().height * 0.8) }
            : { maxHeight: Math.round(windowSize().height * 0.82) }
        }
      >
        <View class="flex-row items-center justify-between gap-3">
          <View class="flex-row items-center gap-2.5 flex-1 min-w-0">
            <View
              class={cx(
                "items-center justify-center bg-primary shrink-0",
                isCompact() ? "size-9 rounded-xl" : "size-10 rounded-xl",
              )}
            >
              <Icon name="sliders-horizontal" size={isTouch() ? 18 : 17} tone="primaryFg" />
            </View>
            <View class="gap-0.5 flex-1 min-w-0">
              <Text class="text-[18px] font-bold text-foreground tracking-tight">筛选</Text>
              <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                按来源、分类或标签缩小范围
              </Text>
            </View>
          </View>
          <IconButton icon="x" label="关闭筛选" variant="secondary" onPress={closeFilterSheet} testID="filter-sheet-close" />
        </View>
        <Scroll class="w-full" style={{ height: scrollHeight() }} testID="filter-sheet-scroll">
          <View class="gap-3 pb-1 pr-1">
            <View class="gap-2">
              <Text class="text-[11px] font-bold text-muted-foreground" style={{ letterSpacing: 0.4 }}>来源</Text>
              <SitePills onPicked={pickAndMaybeClose} />
            </View>
            <View class="h-px bg-border/70" />
            <View class="gap-2">
              <Text class="text-[11px] font-bold text-muted-foreground" style={{ letterSpacing: 0.4 }}>分类与标签</Text>
              <CategoryPills onPicked={pickAndMaybeClose} />
            </View>
          </View>
        </Scroll>
        <If when={!isCompact()}>
          <View class="flex-row items-center justify-between gap-3 pt-2.5 border-t border-border/70">
            <Text class="text-xs text-muted-foreground">
              {activeCount() > 0 ? `已选 ${activeCount()} 项筛选` : "未选择筛选条件"}
            </Text>
            <View class="flex-row items-center gap-2">
              <Button
                label="清除筛选"
                variant="outline"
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

/** 桌面端来源切换弹层：来源再多也只在这里纵向滚动，主视图只显示当前来源。 */
function SourceOverlay(props: { onClose: () => void }) {
  const maxHeight = () => Math.min(360, Math.max(180, windowSize().height - 300));
  // 列表高度随来源数量收缩：一两个来源时弹层紧凑，来源很多时才出现纵向滚动。
  const listHeight = () => Math.min(maxHeight(), Math.max(72, Math.ceil(enabledSites().length / 2) * 54));
  return (
    <View class="absolute inset-0 z-40 items-center justify-center px-6" testID="source-sheet">
      <View
        class="absolute inset-0 bg-scrim/50"
        onPress={props.onClose}
        accessibilityLabel="关闭来源列表"
        testID="source-sheet-scrim"
      />
      <View class="relative w-full max-w-[420px] rounded-[24px] bg-card border border-border shadow-lg p-4 gap-3">
        <View class="flex-row items-center justify-between gap-3">
          <View class="flex-row items-center gap-2.5 flex-1 min-w-0">
            <View class="size-10 items-center justify-center bg-primary rounded-xl shrink-0">
              <Icon name="puzzle" size={17} tone="primaryFg" />
            </View>
            <View class="gap-0.5 flex-1 min-w-0">
              <Text class="text-[18px] font-bold text-foreground tracking-tight">切换来源</Text>
              <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                {`${enabledSites().length} 个已启用来源`}
              </Text>
            </View>
          </View>
          <IconButton icon="x" label="关闭来源列表" variant="secondary" onPress={props.onClose} testID="source-sheet-close" />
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
          // 读取该站点的会话；切换站点/筛选/查询时随 sessions 更新。
          const all = browseSessions();
          return all[id] ?? sessionFor(id);
        };
        const hasFilter = () => {
          const cur = s();
          return !!cur.category || cur.query.trim().length > 0;
        };
        return (
          <>
            <CompactHeader site={site} />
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
                if (remain < 420) void loadMore(cur);
              }}
              testID="browse-scroll"
            >
              <View
                class="w-full"
                style={{
                  maxWidth: CONTENT_MAX + gutter() * 2,
                  paddingLeft: gutter(),
                  paddingRight: gutter(),
                  paddingTop: isCompact() ? 2 : 16,
                  paddingBottom: isCompact() ? 92 + safeBottom() : 24,
                }}
              >
                <View style={{ gap: isCompact() ? 12 : 16 }}>
                  {() => {
                    const cur = s();
                    const hideHero = hasFilter() || cur.status === "error" && cur.items.length === 0;
                    if (hideHero) return null;
                    return (
                      <>
                        <HeroBento site={site} items={cur.items} total={cur.total ?? null} />
                        <HeroBentoDesktop site={site} items={cur.items} total={cur.total ?? null} />
                      </>
                    );
                  }}

                  <BrowseToolbar id={id} onOpenSource={() => sourceMenuOpen.set(true)} />
                  <CompactFilterBar id={id} />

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
                      <View class="gap-3">
                        {() => {
                          if (!hasFilter()) return null;
                          const latest = s();
                          return (
                            <View class="flex-row items-center justify-between gap-3 px-1">
                              <Text class="text-sm font-bold text-foreground">筛选结果</Text>
                              <Text class="text-xs text-muted-foreground">
                                {latest.total != null ? `共 ${latest.total} 篇` : `已载入 ${latest.items.length} 篇`}
                              </Text>
                            </View>
                          );
                        }}
                        <View class="flex-row flex-wrap" style={{ gap: gridGap() }}>
                          <Each of={cur.items} key={(p) => p.id}>
                            {(post) => <PostCard pluginId={id} post={post()} width={cardWidth()} index={cur.items.findIndex((x) => x.id === post().id)} />}
                          </Each>
                        </View>
                        <View class="items-center pt-0.5 pb-2">
                          {() => {
                            const latest = s();
                            if (latest.status === "loadingMore") {
                              return (
                                <View class="flex-row items-center gap-2 py-2">
                                  <Spinner size={15} tone="primary" />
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
            <If when={sourceMenuOpen() && !isCompact()}>
              <SourceOverlay onClose={() => sourceMenuOpen.set(false)} />
            </If>
          </>
        );
      }}
    </View>
  );
}
