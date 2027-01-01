// 全局导航（纸墨 Atelier）：桌面把自绘标题栏与导航融合为单个 TitleBar（品牌、路由上下文、文字 Tab、搜索、动作），
// 移动端为贴底的标准底部导航（浏览 / 来源 / 下载 / 设置）；筛选入口收进浏览页工具栏。
import { Text, View } from "nsh";
import { TitleBar } from "nsh/base";
import {
  activeDownloadCountSig,
  activeSite,
  activeSiteId,
  commitSearch,
  navigate,
  requestInstallFlow,
  route,
  searchDraftFor,
  setSearchDraft,
} from "../store";
import { hasPendingUpdate, updateState } from "../update";
import { AppIcon, Icon, type IconName } from "../ui/Icon";
import { Button } from "../ui/Button";
import { SearchInput } from "../ui/Input";
import { cx, DOCK_HEIGHT, FOCUS_RING, RADIUS, TOP_NAV_HEIGHT } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isTouch, safeBottom } from "../ui/responsive";

function routeLabel(): string {
  const r = route();
  switch (r.name) {
    case "detail":
      return "图集详情";
    case "downloads":
      return "下载中心";
    case "plugins":
      return "来源";
    case "settings":
      return "设置";
    case "gallery":
      return "组件总览";
    default: {
      const site = activeSite();
      return site ? `浏览 · ${site.name}` : "浏览";
    }
  }
}

/** 启动后静默发现新版本的提示；点击进入设置的更新面板。 */
export function UpdateHint(props?: { compact?: boolean }) {
  return (
    <If when={hasPendingUpdate()}>
      <View
        class={cx(
          "flex-row items-center gap-1.5 bg-secondary border border-border shrink-0",
          RADIUS.control,
          FOCUS_RING,
          motionClass("instant", "colors"),
          "hover:bg-accent active:scale-[0.98]",
          props?.compact ? "h-8 px-2.5" : "h-8 px-2.5",
        )}
        role="button"
        focusable
        accessibilityLabel="发现新版本，前往设置更新"
        testID="sidebar-update"
        onPress={() => navigate({ name: "settings" })}
      >
        <Icon name="download" size={isTouch() ? 13 : 12} tone="muted" />
        <Text class={cx("font-medium text-foreground", props?.compact ? "text-[11px]" : "text-xs")}>
          {`发现 v${updateState().update?.version ?? ""}`}
        </Text>
      </View>
    </If>
  );
}

function TopTab(props: { label: string; active: boolean; onPress: () => void; testID: string }) {
  return (
    <View
      class={cx(
        "h-full px-2 items-center justify-center border-b-2",
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.active ? "border-foreground" : "border-transparent hover:border-border",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Text class={cx("text-[13px]", props.active ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>
        {props.label}
      </Text>
    </View>
  );
}

function NavAction(props: { icon: IconName; label: string; count?: number; selected?: boolean; onPress: () => void; testID: string }) {
  return (
    <View
      class={cx(
        "relative size-8 items-center justify-center",
        RADIUS.control,
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.selected ? "bg-secondary" : "hover:bg-accent active:scale-[0.96]",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.selected }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon name={props.icon} size={17} tone="foreground" />
      <If when={(props.count ?? 0) > 0}>
        <View class="absolute -top-0.5 -right-0.5 min-w-3.5 h-3.5 px-1 items-center justify-center rounded-[4px] bg-primary border border-background">
          <Text class="text-[9px] font-semibold text-primary-foreground">{props.count ?? 0}</Text>
        </View>
      </If>
    </View>
  );
}

/**
 * 桌面合并顶栏：直接以 nsh/base TitleBar 为唯一行，融合自绘标题栏与导航（拖拽、双击最大化、
 * 系统窗口按钮避让均由 TitleBar 负责）。窄窗（紧凑布局）只保留品牌与路由上下文，导航收进页面内。
 */
export function TopNav() {
  const r = () => route().name;
  const site = () => activeSite();
  const siteId = () => activeSiteId();
  const showSearch = () => !!site() && !!site()?.features.search;
  return (
    <TitleBar
      class="w-full shrink-0 border-b border-border bg-background"
      style={{ height: TOP_NAV_HEIGHT }}
      testID="app-title-bar"
    >
      <View
        class={cx("flex-1 flex-row items-center h-full", isCompact() ? "gap-2 px-3" : "gap-4 px-4")}
        testID={!isCompact() ? "top-nav" : undefined}
      >
        <View class="flex-row items-center gap-2 shrink-0">
          <AppIcon size={22} />
          <View class="gap-0">
            <Text class="text-[15px] font-semibold text-foreground tracking-tight" style={{ letterSpacing: -0.2 }}>
              Vitrine
            </Text>
            <Text
              class="text-[10px] text-muted-foreground"
              style={{ numberOfLines: 1 }}
              testID="titlebar-context"
            >
              {routeLabel()}
            </Text>
          </View>
        </View>

        <If when={!isCompact()}>
          <View class="flex-row items-center gap-1 h-full shrink-0">
            <TopTab label="浏览" active={r() === "browse" || r() === "detail"} onPress={() => navigate({ name: "browse" })} testID="nav-browse" />
            <TopTab label="来源" active={r() === "plugins"} onPress={() => navigate({ name: "plugins" })} testID="nav-plugins" />
          </View>

          <View class="flex-1 items-center px-1">
            <If when={showSearch()}>
              <SearchInput
                value={searchDraftFor(siteId() ?? "")}
                onChange={(v) => {
                  const id = siteId();
                  if (!id) return;
                  setSearchDraft(id, v);
                }}
                onSubmit={() => {
                  const id = siteId();
                  if (!id) return;
                  commitSearch(id);
                  if (route().name !== "browse") navigate({ name: "browse" });
                }}
                placeholder="搜索标题、标签…"
                accessibilityLabel="搜索图集"
                class="w-full max-w-[380px]"
                testID="browse-search"
              />
            </If>
          </View>

          <View class="flex-row items-center gap-1.5 shrink-0">
            <UpdateHint compact />
            <NavAction
              icon="download"
              label="下载中心"
              count={activeDownloadCountSig()}
              selected={r() === "downloads"}
              onPress={() => navigate({ name: "downloads" })}
              testID="nav-downloads"
            />
            <NavAction
              icon="settings"
              label="设置"
              selected={r() === "settings" || r() === "gallery"}
              onPress={() => navigate({ name: "settings" })}
              testID="nav-settings"
            />
            <View class="w-px h-5 bg-border mx-1" />
            <Button label="添加来源" icon="plus" size="sm" class="h-8 px-3" onPress={() => requestInstallFlow()} testID="nav-install" />
          </View>
        </If>
      </View>
    </TitleBar>
  );
}

function DockItem(props: {
  icon: IconName;
  label: string;
  active?: boolean;
  count?: number;
  onPress: () => void;
  testID: string;
}) {
  return (
    <View
      class={cx(
        "relative flex-1 h-full flex-col items-center justify-center gap-0.5",
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.active ? "text-foreground" : "text-muted-foreground active:bg-accent",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.active }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon name={props.icon} size={isTouch() ? 21 : 18} tone={props.active ? "foreground" : "muted"} />
      <Text class={cx("text-[10px]", props.active ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>
        {props.label}
      </Text>
      <If when={(props.count ?? 0) > 0}>
        <View class="absolute top-1 right-[26%] min-w-3.5 h-3.5 px-1 items-center justify-center rounded-[4px] bg-primary">
          <Text class="text-[9px] font-semibold text-primary-foreground">{props.count ?? 0}</Text>
        </View>
      </If>
    </View>
  );
}

/** 紧凑布局（手机 / 窄窗）的标准底部导航：浏览 / 来源 / 下载 / 设置。 */
export function MobileDock() {
  const r = () => route().name;
  return (
    <View
      class="absolute left-0 right-0 bottom-0 z-30 border-t border-border bg-background"
      style={{ paddingBottom: safeBottom() }}
      testID="mobile-dock"
    >
      <View class="flex-row items-stretch w-full" style={{ height: DOCK_HEIGHT }}>
        <DockItem icon="images" label="浏览" active={r() === "browse" || r() === "detail"} onPress={() => navigate({ name: "browse" })} testID="nav-browse" />
        <DockItem icon="puzzle" label="来源" active={r() === "plugins"} onPress={() => navigate({ name: "plugins" })} testID="nav-plugins" />
        <DockItem
          icon="download"
          label="下载"
          active={r() === "downloads"}
          count={activeDownloadCountSig()}
          onPress={() => navigate({ name: "downloads" })}
          testID="nav-downloads"
        />
        <DockItem
          icon="settings"
          label="设置"
          active={r() === "settings" || r() === "gallery"}
          onPress={() => navigate({ name: "settings" })}
          testID="nav-settings"
        />
      </View>
    </View>
  );
}
