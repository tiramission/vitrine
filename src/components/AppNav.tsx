// 全局导航（流光 Luma）：
// 桌面宽窗：极窄左侧图标 rail + 右侧自绘 TitleBar 顶部工具条（拖拽 / 双击 / 系统窗口按钮避让由 TitleBar 负责）；
// 紧凑布局（手机 / 窄窗）：保留 TitleBar 品牌上下文，底部为半透明感 5 栏导航（浏览 / 来源 / 下载 / WIT / 设置）。
import { Text, View } from "nsh";
import { TitleBar } from "nsh/base";
import {
  activeDownloadCountSig,
  activeSite,
  activeSiteId,
  commitSearch,
  navigate,
  openFilterSheet,
  requestInstallFlow,
  route,
  searchDraftFor,
  setSearchDraft,
} from "../store";
import { hasPendingUpdate, updateState } from "../update";
import { AppIcon, Icon, type IconName } from "../ui/Icon";
import { IconButton } from "../ui/Button";
import { SearchInput } from "../ui/Input";
import { cx, DOCK_HEIGHT, FOCUS_RING, RADIUS, RAIL_WIDTH, TOP_NAV_HEIGHT } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isTouch, safeBottom } from "../ui/responsive";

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

function RailItem(props: {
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
        "items-center justify-center gap-1",
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.active
          ? "bg-card border border-border"
          : "bg-transparent border border-transparent hover:bg-card/60 active:scale-[0.97]",
      )}
      style={{ width: 46, height: 46, borderRadius: 13 }}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.active }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <View class="relative items-center justify-center">
        <Icon name={props.icon} size={18} tone={props.active ? "foreground" : "muted"} />
        <If when={(props.count ?? 0) > 0}>
          <View class="absolute -top-1.5 -right-2.5 min-w-3.5 h-3.5 px-1 items-center justify-center rounded-[4px] bg-primary">
            <Text class="text-[9px] font-semibold text-primary-foreground">{props.count ?? 0}</Text>
          </View>
        </If>
      </View>
      <Text class={cx("text-[9px] leading-none", props.active ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>
        {props.label}
      </Text>
    </View>
  );
}

/** 桌面宽窗左侧极窄图标 rail：浏览 / 来源 / 下载 / WIT / 设置 + 底部添加来源。 */
export function DesktopRail() {
  const r = () => route().name;
  return (
    <View
      class="shrink-0 h-full flex-col items-center bg-card/75 border-r border-sidebar-border"
      style={{ width: RAIL_WIDTH, paddingTop: 16, paddingBottom: 14 }}
      testID="desktop-rail"
    >
      <View class="items-center justify-center" style={{ marginBottom: 28 }}>
        <AppIcon size={36} />
      </View>
      <View class="flex-1 w-full items-center" style={{ gap: 8 }}>
        <RailItem icon="images" label="浏览" active={r() === "browse" || r() === "detail"} onPress={() => navigate({ name: "browse" })} testID="nav-browse" />
        <RailItem icon="puzzle" label="来源" active={r() === "plugins"} onPress={() => navigate({ name: "plugins" })} testID="nav-plugins" />
        <RailItem
          icon="download"
          label="下载"
          active={r() === "downloads"}
          count={activeDownloadCountSig()}
          onPress={() => navigate({ name: "downloads" })}
          testID="nav-downloads"
        />
        <RailItem icon="code" label="WIT" active={r() === "wit"} onPress={() => navigate({ name: "wit" })} testID="nav-wit" />
        <RailItem
          icon="settings"
          label="设置"
          active={r() === "settings" || r() === "gallery"}
          onPress={() => navigate({ name: "settings" })}
          testID="nav-settings"
        />
      </View>
      <View class="w-full items-center">
        <View
          class={cx(
            "items-center justify-center bg-primary active:scale-[0.97]",
            FOCUS_RING,
            motionClass("instant", "colors"),
          )}
          style={{ width: 40, height: 40, borderRadius: 12 }}
          role="button"
          focusable
          accessibilityLabel="添加来源"
          testID="rail-install"
          onPress={() => requestInstallFlow()}
        >
          <Icon name="plus" size={18} tone="primaryFg" />
        </View>
      </View>
    </View>
  );
}

/**
 * 桌面顶部工具条：以 nsh/base TitleBar 为唯一行（拖拽、双击最大化、系统窗口按钮避让均由 TitleBar 负责）。
 * Luma 原型：左侧来源切换，右侧浅灰搜索与下载 / 设置图标；品牌只在 rail 出现一次。
 */
export function TopNav() {
  const site = () => activeSite();
  const siteId = () => activeSiteId();
  const showSearch = () => !!site() && !!site()?.features.search;
  const openSource = () => {
    if (!site()) {
      navigate({ name: "plugins" });
      return;
    }
    if (route().name !== "browse") navigate({ name: "browse" });
    openFilterSheet();
  };
  return (
    <TitleBar
      class="w-full shrink-0 border-b border-border bg-card/80"
      style={{ height: isCompact() ? 40 : TOP_NAV_HEIGHT }}
      testID="app-title-bar"
    >
      <If when={isCompact()}>
        <View class="flex-1 h-full" />
      </If>
      <If when={!isCompact()}>
        <View
          class="flex-1 flex-row items-center h-full"
          style={{ paddingLeft: 22, paddingRight: 14, gap: 12 }}
          testID="top-nav"
        >
          <View
            class={cx(
              "flex-row items-center gap-1.5 h-8 px-1.5 shrink-0",
              RADIUS.control,
              FOCUS_RING,
              motionClass("instant", "colors"),
              "hover:bg-accent active:scale-[0.98]",
            )}
            role="button"
            focusable
            accessibilityLabel="切换来源"
            testID="top-source"
            onPress={openSource}
          >
            <View class={cx("size-1.5 rounded-full shrink-0", site() ? "bg-success" : "bg-muted-foreground")} />
            <Text class="text-[13px] font-medium text-foreground" style={{ numberOfLines: 1, maxWidth: 200 }}>
              {site()?.name ?? "选择来源"}
            </Text>
            <Icon name="chevron-down" size={13} tone="muted" />
          </View>

          <View class="flex-1" />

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
              placeholder="搜索作品、艺术家…"
              accessibilityLabel="搜索图集"
              filled
              class="w-[252px]"
              testID="browse-search"
            />
          </If>

          <View class="flex-row items-center shrink-0" style={{ gap: 6 }}>
            <UpdateHint compact />
            <IconButton icon="download" label="下载" variant="ghost" size="sm" class="size-[34px] rounded-[10px]" onPress={() => navigate({ name: "downloads" })} testID="top-download" />
            <IconButton
              icon="settings"
              label="设置"
              variant="ghost"
              size="sm"
              class="size-[34px] rounded-[10px]"
              onPress={() => navigate({ name: "settings" })}
              testID="top-settings"
            />
          </View>
        </View>
      </If>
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
        <View class="absolute top-1 right-[24%] min-w-3.5 h-3.5 px-1 items-center justify-center rounded-[4px] bg-primary">
          <Text class="text-[9px] font-semibold text-primary-foreground">{props.count ?? 0}</Text>
        </View>
      </If>
    </View>
  );
}

/** 紧凑布局（手机 / 窄窗）底部半透明感导航：浏览 / 来源 / 下载 / WIT / 设置。 */
export function MobileDock() {
  const r = () => route().name;
  return (
    <View
      class="absolute left-0 right-0 bottom-0 z-30 border-t border-border bg-card/95"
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
        <DockItem icon="code" label="WIT" active={r() === "wit"} onPress={() => navigate({ name: "wit" })} testID="nav-wit" />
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
