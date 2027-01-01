// 侧栏：品牌、已启用站点的分类树、全局入口（浏览 / 下载中心 / 插件管理 / 设置）与版本号。
import { Scroll, signal, Text, View } from "nsh";
import { errorText } from "../format";
import {
  activeSiteId,
  activeDownloadCountSig,
  appVersionLabel,
  browseSessions,
  categoryStates,
  closeDrawer,
  enabledSites,
  expandedSites,
  navigate,
  route,
  selectCategory,
  selectSite,
  sessionFor,
  toggleSiteExpanded,
  ensureCategories,
  type CategoryState,
} from "../store";
import type { Category, PluginMeta } from "../types";
import { AppIcon, Icon, type IconName } from "../ui/Icon";
import { IconButton, Button } from "../ui/Button";
import { Skeleton } from "../ui/Feedback";
import { cx, FOCUS_RING, RADIUS, SIDEBAR_WIDTH } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isTouch, pick, safeInsets } from "../ui/responsive";
import { hasPendingUpdate, updateState } from "../update";

function CategoryLeaf(props: {
  pluginId: string;
  item: Category;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <View
      class={cx(
        "flex-row items-center gap-2 pl-3 pr-2",
        pick("h-7", "h-11"),
        RADIUS.control,
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.selected
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "hover:bg-sidebar-accent/60 active:bg-sidebar-accent",
      )}
      role="button"
      focusable
      accessibilityLabel={`分类 ${props.item.name}`}
      accessibilityState={{ selected: props.selected }}
      testID={`cat-${props.pluginId}-${props.item.id}`}
      onPress={() => props.onPress()}
    >
      <If when={props.item.kind === "tag"}>
        <Icon name="tag" size={isTouch() ? 14 : 12} tone="muted" />
      </If>
      <Text
        class={cx(
          "flex-1",
          pick("text-[13px]", "text-[14px]"),
          props.selected ? "font-semibold text-sidebar-accent-foreground" : "text-sidebar-foreground",
        )}
        style={{ numberOfLines: 1 }}
      >
        {props.item.name}
      </Text>
      <If when={props.item.count != null}>
        <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))}>{props.item.count ?? 0}</Text>
      </If>
    </View>
  );
}

function CategoryTree(props: { site: PluginMeta }) {
  const state = (): CategoryState => categoryStates()[props.site.id] ?? { status: "idle", items: [], error: null };
  const items = () => state().items;
  const leaves = () => items().filter((c) => c.kind !== "section");
  const sections = () => items().filter((c) => c.kind === "section");
  const topLeaves = () => leaves().filter((c) => !c.parent);
  const leavesOf = (sectionId: string) => leaves().filter((c) => c.parent === sectionId);
  const selectedId = () => browseSessions()[props.site.id]?.category?.id ?? null;
  const tagsExpanded = signal(false);
  const previewTagCount = () => (isTouch() ? 5 : 8);
  const visibleTags = () => {
    const list = topLeaves();
    const limit = previewTagCount();
    if (tagsExpanded() || list.length <= limit) return list;
    const shown = list.slice(0, limit);
    const sel = selectedId();
    // 收起时也始终保留当前选中的标签，避免用户看不到正在生效的筛选条件。
    if (sel) {
      const selected = list.find((c) => c.id === sel);
      if (selected && !shown.some((c) => c.id === selected.id)) shown.push(selected);
    }
    return shown;
  };
  const hiddenTagCount = () => Math.max(0, topLeaves().length - visibleTags().length);

  return (
    <View class="gap-0.5 pl-1 pb-1">
      <CategoryLeaf
        pluginId={props.site.id}
        item={{ id: "__all__", name: "全部", kind: "all", count: null }}
        selected={selectedId() === null}
        onPress={() => selectCategory(props.site.id, null)}
      />
      {() => {
        const st = state();
        if (st.status === "loading" && st.items.length === 0) {
          return (
            <View class="gap-1.5 px-2 py-1.5">
              <Skeleton class="h-5 w-[70%]" />
              <Skeleton class="h-5 w-[55%]" />
              <Skeleton class="h-5 w-[62%]" />
            </View>
          );
        }
        if (st.status === "error" && st.items.length === 0) {
          return (
            <View class="gap-1.5 px-2 py-1.5">
              <Text class={cx("text-destructive", pick("text-[11px]", "text-[13px]"))} style={{ numberOfLines: 3, lineHeight: 19 }}>
                {`分类加载失败：${st.error ? errorText(st.error) : "未知错误"}`}
              </Text>
              <Button
                label="重试"
                size="sm"
                variant="outline"
                class="self-start"
                onPress={() => void ensureCategories(props.site.id, true)}
              />
            </View>
          );
        }
        const secs = sections();
        if (secs.length === 0 && topLeaves().length === 0) {
          return null;
        }
        return (
          <>
            <Each of={secs} key={(s) => s.id}>
              {(sec) => (
                <View class="gap-0.5">
                  <Text class="px-2 pt-2.5 pb-0.5 text-[11px] font-medium text-muted-foreground">
                    {sec().name}
                  </Text>
                  <Each of={leavesOf(sec().id)} key={(c) => c.id}>
                    {(leaf) => (
                      <CategoryLeaf
                        pluginId={props.site.id}
                        item={leaf()}
                        selected={selectedId() === leaf().id}
                        onPress={() => selectCategory(props.site.id, leaf())}
                      />
                    )}
                  </Each>
                </View>
              )}
            </Each>
            <If when={topLeaves().length > 0}>
              <View class="flex-row items-center justify-between px-2 pt-3 pb-0.5">
                <Text class="text-[11px] font-medium text-muted-foreground">标签</Text>
                <Text class="text-[11px] text-muted-foreground">{`${topLeaves().length} 个`}</Text>
              </View>
              <Each of={visibleTags()} key={(c) => c.id}>
                {(leaf) => (
                  <CategoryLeaf
                    pluginId={props.site.id}
                    item={leaf()}
                    selected={selectedId() === leaf().id}
                    onPress={() => selectCategory(props.site.id, leaf())}
                  />
                )}
              </Each>
              <If when={topLeaves().length > previewTagCount()}>
                <View
                  class={cx(
                    "flex-row items-center gap-2 pl-3 pr-2",
                    pick("h-7", "h-11"),
                    RADIUS.control,
                    FOCUS_RING,
                    motionClass("instant", "colors"),
                    "hover:bg-sidebar-accent/60 active:bg-sidebar-accent",
                  )}
                  role="button"
                  focusable
                  accessibilityLabel={tagsExpanded() ? "收起标签列表" : `展开其余 ${hiddenTagCount()} 个标签`}
                  accessibilityState={{ expanded: tagsExpanded() }}
                  testID={`tags-toggle-${props.site.id}`}
                  onPress={() => tagsExpanded.set(!tagsExpanded())}
                >
                  <Text class={cx("flex-1 font-medium text-muted-foreground", pick("text-xs", "text-[13px]"))}>
                    {tagsExpanded() ? "收起标签" : `展开其余 ${hiddenTagCount()} 个`}
                  </Text>
                  <Icon name={tagsExpanded() ? "chevron-up" : "chevron-down"} size={isTouch() ? 16 : 13} tone="muted" />
                </View>
              </If>
            </If>
          </>
        );
      }}
    </View>
  );
}

function SiteBlock(props: { site: PluginMeta }) {
  const active = () => activeSiteId() === props.site.id;
  const expanded = () => !!expandedSites()[props.site.id];
  return (
    <View class="gap-0.5">
      <View class="flex-row items-center gap-0.5">
        <View
          class={cx(
            "flex-1 flex-row items-center gap-2 px-2",
            pick("h-8", "h-12"),
            RADIUS.control,
            FOCUS_RING,
            motionClass("instant", "colors"),
            active()
              ? "bg-sidebar-accent"
              : "hover:bg-sidebar-accent/60 active:bg-sidebar-accent",
          )}
          role="button"
          focusable
          accessibilityLabel={`站点 ${props.site.name}`}
          accessibilityState={{ selected: active() }}
          testID={`site-${props.site.id}`}
          onPress={() => selectSite(props.site.id)}
        >
          <Icon name="images" size={isTouch() ? 18 : 14} tone={active() ? "foreground" : "muted"} />
          <Text
            class={cx(
              "flex-1",
              pick("text-sm", "text-[15px]"),
              active() ? "font-semibold text-sidebar-accent-foreground" : "font-medium text-sidebar-foreground",
            )}
           
           style={{ numberOfLines: 1 }}>
            {props.site.name}
          </Text>
        </View>
        <IconButton
          icon={expanded() ? "chevron-down" : "chevron-right"}
          label={expanded() ? `收起 ${props.site.name} 分类` : `展开 ${props.site.name} 分类`}
          size={isTouch() ? "md" : "sm"}
          onPress={() => toggleSiteExpanded(props.site.id)}
          testID={`site-toggle-${props.site.id}`}
        />
      </View>
      <If when={expanded()}>
        <CategoryTree site={props.site} />
      </If>
    </View>
  );
}

function NavItem(props: {
  icon: IconName;
  label: string;
  active: boolean;
  badge?: number;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <View
      class={cx(
        "flex-row items-center gap-2.5 px-2.5",
        pick("h-9", "h-12"),
        RADIUS.control,
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.active ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60 active:bg-sidebar-accent",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon name={props.icon} size={isTouch() ? 19 : 16} tone={props.active ? "foreground" : "muted"} />
      <Text
        class={cx(
          "flex-1",
          pick("text-sm", "text-[15px]"),
          props.active ? "font-semibold text-sidebar-accent-foreground" : "font-medium text-sidebar-foreground",
        )}
      >
        {props.label}
      </Text>
      <If when={(props.badge ?? 0) > 0}>
        <View class="min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-brass">
          <Text class="text-[11px] font-semibold text-brass-foreground">{props.badge ?? 0}</Text>
        </View>
      </If>
    </View>
  );
}

export function Sidebar(props: { drawer?: boolean }) {
  const sites = enabledSites;
  const r = route;
  const ins = (): { top: number; bottom: number; left: number; right: number } =>
    props.drawer ? safeInsets() : { top: 0, bottom: 0, left: 0, right: 0 };
  return (
    <View
      class={cx(
        "h-full flex flex-col bg-sidebar shrink-0",
        props.drawer ? "w-full" : "border-r border-sidebar-border",
      )}
      style={props.drawer ? { paddingTop: ins().top, paddingBottom: ins().bottom } : { width: SIDEBAR_WIDTH }}
      testID="sidebar"
    >
      <View class="flex-row items-center gap-2.5 px-4 pt-4 pb-3">
        <AppIcon size={30} />
        <View class="flex-1 flex-col">
          <Text class="text-[15px] font-semibold text-sidebar-foreground" style={{ letterSpacing: 0.2 }}>
            Vitrine
          </Text>
          <Text class="text-[11px] text-muted-foreground">本地画廊橱窗</Text>
        </View>
        <If when={!!props.drawer}>
          <IconButton icon="x" label="关闭侧栏" size="md" onPress={() => closeDrawer()} testID="drawer-close" />
        </If>
      </View>

      <Scroll class="flex-1">
        <View class="px-2 pb-3 gap-1">
          <Text class="px-2 pt-1 pb-1 text-[11px] font-semibold text-muted-foreground" style={{ letterSpacing: 0.6 }}>
            站点
          </Text>
          {() => {
            const list = sites();
            if (list.length === 0) {
              return (
                <View class="mx-1 mt-1 px-3 py-3 gap-2 border border-dashed border-border" style={{ borderRadius: 10 }}>
                  <Text class={pick("text-xs", "text-[13px]") + " text-muted-foreground"} style={{ lineHeight: 20 }}>
                    尚未启用任何站点。安装一个 .wasm 站点插件后，就能在这里浏览它的图集。
                  </Text>
                  <View
                    class={cx(
                      "self-start flex-row items-center gap-1.5 px-3 border border-border bg-card",
                      pick("h-7", "h-11"),
                      RADIUS.control,
                      FOCUS_RING,
                      "hover:bg-accent",
                    )}
                    role="button"
                    focusable
                    accessibilityLabel="安装站点插件"
                    onPress={() => navigate({ name: "plugins" })}
                  >
                    <Icon name="puzzle" size={isTouch() ? 16 : 13} tone="foreground" />
                    <Text class={cx("font-medium text-foreground", pick("text-xs", "text-[14px]"))}>安装插件…</Text>
                  </View>
                </View>
              );
            }
            return (
              <View class="gap-1">
                <Each of={list} key={(s) => s.id}>
                  {(site) => <SiteBlock site={site()} />}
                </Each>
              </View>
            );
          }}
        </View>
      </Scroll>

      <View class="px-2 py-2 gap-0.5 border-t border-sidebar-border">
        <NavItem
          icon="images"
          label="浏览"
          active={r().name === "browse" || r().name === "detail"}
          onPress={() => navigate({ name: "browse" })}
          testID="nav-browse"
        />
        <NavItem
          icon="download"
          label="下载中心"
          active={r().name === "downloads"}
          badge={activeDownloadCountSig()}
          onPress={() => navigate({ name: "downloads" })}
          testID="nav-downloads"
        />
        <NavItem
          icon="puzzle"
          label="插件管理"
          active={r().name === "plugins"}
          onPress={() => navigate({ name: "plugins" })}
          testID="nav-plugins"
        />
        <NavItem
          icon="settings"
          label="设置"
          active={r().name === "settings"}
          onPress={() => navigate({ name: "settings" })}
          testID="nav-settings"
        />
      </View>

      <View class="px-4 py-2.5 border-t border-sidebar-border flex-row items-center justify-between gap-2">
        <Text class="text-[11px] text-muted-foreground">{`Vitrine v${appVersionLabel()}`}</Text>
        {() => {
          if (!hasPendingUpdate()) {
            return <Text class="text-[11px] text-muted-foreground">本地优先</Text>;
          }
          return (
            <View
              class={cx(
                "flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-brass/15",
                FOCUS_RING,
                motionClass("instant", "colors"),
                "hover:bg-brass/25",
              )}
              role="button"
              focusable
              accessibilityLabel="发现新版本，前往设置更新"
              testID="sidebar-update"
              onPress={() => {
                closeDrawer();
                navigate({ name: "settings" });
              }}
            >
              <Icon name="download" size={11} tone="brass" />
              <Text class="text-[11px] font-medium text-brass">{`发现 v${updateState().update?.version ?? ""}`}</Text>
            </View>
          );
        }}
      </View>
    </View>
  );
}

// 保留：便于类型检查器确认 sessionFor 在切换站点后的会话读取路径被使用。
export function currentSession(pluginId: string) {
  return sessionFor(pluginId);
}
