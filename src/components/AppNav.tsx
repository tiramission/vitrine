// 全局导航（纸墨 Atelier）：桌面为克制的单行顶栏（品牌、文字 Tab、搜索、动作），
// 移动端为贴底的标准底部导航（浏览 / 来源 / 下载 / 设置）；筛选入口收进浏览页工具栏。
import { Text, View } from "nsh";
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
import { isTouch, safeBottom } from "../ui/responsive";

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
        <View class="absolute -top-1 -right-1 min-w-4 h-4 px-1 items-center justify-center rounded-full bg-primary border border-background">
          <Text class="text-[9px] font-semibold text-primary-foreground">{props.count ?? 0}</Text>
        </View>
      </If>
    </View>
  );
}

/** 桌面顶部导航栏（非紧凑布局时显示在所有页面之上）。 */
export function TopNav() {
  const r = () => route().name;
  const site = () => activeSite();
  const siteId = () => activeSiteId();
  const showSearch = () => !!site() && !!site()?.features.search;
  return (
    <View
      class="w-full shrink-0 flex-row items-center gap-4 border-b border-border bg-background px-5"
      style={{ height: TOP_NAV_HEIGHT }}
      testID="top-nav"
    >
      <View class="flex-row items-center gap-2 shrink-0">
        <AppIcon size={22} />
        <Text class="text-[16px] font-semibold text-foreground tracking-tight" style={{ letterSpacing: -0.2 }}>
          Vitrine
        </Text>
      </View>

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
    </View>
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
        <View class="absolute top-1 right-[26%] min-w-4 h-4 px-1 items-center justify-center rounded-full bg-primary">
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
