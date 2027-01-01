// 全局导航（Prism）：桌面顶部品牌 + 胶囊 Tab + 搜索胶囊 + 蓝色安装按钮；移动端浮动胶囊 Dock。
import { Text, token, View } from "nsh";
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
import { Button, IconButton } from "../ui/Button";
import { SearchInput } from "../ui/Input";
import { cx, DOCK_HEIGHT, FOCUS_RING, RADIUS, TOP_NAV_HEIGHT } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isTouch, safeBottom } from "../ui/responsive";

/** 启动后静默发现新版本的提示胶囊；点击进入设置的更新面板。 */
export function UpdateHint(props?: { compact?: boolean }) {
  return (
    <If when={hasPendingUpdate()}>
      <View
        class={cx(
          "flex-row items-center gap-1.5 bg-highlight rounded-full shrink-0",
          FOCUS_RING,
          motionClass("instant", "colors"),
          "hover:bg-highlight/90 active:scale-[0.97]",
          props?.compact ? "h-8 px-2.5" : "h-9 px-3",
        )}
        role="button"
        focusable
        accessibilityLabel="发现新版本，前往设置更新"
        testID="sidebar-update"
        onPress={() => navigate({ name: "settings" })}
      >
        <Icon name="download" size={isTouch() ? 13 : 12} tone="highlightFg" />
        <Text class={cx("font-bold text-highlight-foreground", props?.compact ? "text-[11px]" : "text-xs")}>
          {`发现 v${updateState().update?.version ?? ""}`}
        </Text>
      </View>
    </If>
  );
}

function TopTab(props: { label: string; icon: IconName; active: boolean; onPress: () => void; testID: string }) {
  return (
    <View
      class={cx(
        "flex-row items-center gap-1.5 h-9 px-3.5 rounded-full",
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.active ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:text-foreground hover:bg-card/70",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon name={props.icon} size={15} color={props.active ? token("background") : token("muted-foreground")} />
      <Text class={cx("text-[13px] font-bold", props.active ? "text-background" : "text-muted-foreground")}>{props.label}</Text>
    </View>
  );
}

function NavAction(props: { icon: IconName; label: string; count?: number; selected?: boolean; onPress: () => void; testID: string }) {
  return (
    <View
      class={cx(
        "relative size-9 items-center justify-center rounded-full border",
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.selected ? "bg-foreground border-transparent" : "bg-card border-border hover:bg-accent active:scale-[0.94]",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.selected }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon name={props.icon} size={17} color={props.selected ? token("background") : token("foreground")} />
      <If when={(props.count ?? 0) > 0}>
        <View class="absolute -top-1 -right-1 min-w-5 h-5 px-1 items-center justify-center rounded-full bg-highlight border-2 border-background">
          <Text class="text-[10px] font-bold text-highlight-foreground">{props.count ?? 0}</Text>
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
      class="w-full shrink-0 flex-row items-center gap-3 border-b border-border/70 bg-background px-4"
      style={{ height: TOP_NAV_HEIGHT }}
      testID="top-nav"
    >
      <View class="flex-row items-center gap-2 shrink-0">
        <AppIcon size={26} />
        <Text class="text-[18px] font-bold text-foreground tracking-tight" style={{ letterSpacing: -0.4 }}>
          Vitrine
        </Text>
      </View>

      <View class="flex-row items-center gap-1 bg-secondary/80 rounded-full p-1 shrink-0">
        <TopTab label="浏览" icon="images" active={r() === "browse" || r() === "detail"} onPress={() => navigate({ name: "browse" })} testID="nav-browse" />
        <TopTab label="来源" icon="puzzle" active={r() === "plugins"} onPress={() => navigate({ name: "plugins" })} testID="nav-plugins" />
      </View>

      <View class="flex-1 items-center px-2">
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
            class="w-full max-w-[440px]"
            testID="browse-search"
          />
        </If>
      </View>

      <View class="flex-row items-center gap-2 shrink-0">
        <UpdateHint />
        <NavAction
          icon="download"
          label="下载中心"
          count={activeDownloadCountSig()}
          selected={r() === "downloads"}
          onPress={() => navigate({ name: "downloads" })}
          testID="nav-downloads"
        />
        <IconButton
          icon="settings"
          label="设置"
          variant={r() === "settings" || r() === "gallery" ? "secondary" : "outline"}
          onPress={() => navigate({ name: "settings" })}
          testID="nav-settings"
        />
        <Button label="安装插件" icon="plus" size="sm" class="h-9 px-3.5" onPress={() => requestInstallFlow()} testID="nav-install" />
      </View>
    </View>
  );
}

function DockItem(props: {
  icon: IconName;
  label: string;
  active?: boolean;
  accent?: boolean;
  count?: number;
  onPress: () => void;
  testID: string;
}) {
  const activeFill = () => props.active || props.accent;
  const tone = () => (activeFill() ? (props.accent ? "highlightFg" : "primaryFg") : "muted");
  return (
    <View
      class={cx(
        "relative w-14 h-11 rounded-full flex-col items-center justify-center gap-0.5",
        FOCUS_RING,
        motionClass("instant", "colors"),
        props.active ? "bg-primary" : props.accent ? "bg-highlight" : "hover:bg-secondary active:bg-secondary",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ selected: !!props.active }}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon name={props.icon} size={isTouch() ? 20 : 18} tone={tone()} />
      <Text class={cx("text-[10px] font-bold", activeFill() ? (props.accent ? "text-highlight-foreground" : "text-primary-foreground") : "text-muted-foreground")}>
        {props.label}
      </Text>
      <If when={(props.count ?? 0) > 0}>
        <View class="absolute top-0.5 right-1 min-w-4 h-4 px-1 items-center justify-center rounded-full bg-plate border border-background">
          <Text class="text-[9px] font-bold text-plate-foreground">{props.count ?? 0}</Text>
        </View>
      </If>
    </View>
  );
}

/** 紧凑布局（手机 / 窄窗）的白色浮动胶囊 Dock：浏览 / 来源 / 筛选 / 下载 / 设置。 */
export function MobileDock() {
  const r = () => route().name;
  return (
    <View
      class="absolute left-0 right-0 bottom-0 z-30 items-center"
      style={{ paddingBottom: 8 + safeBottom() }}
      testID="mobile-dock"
    >
      <View
        class={cx("flex-row items-center gap-0.5 px-2 py-1.5 bg-card border border-border shadow-lg", RADIUS.pill)}
        style={{ height: DOCK_HEIGHT }}
      >
        <DockItem icon="images" label="浏览" active={r() === "browse" || r() === "detail"} onPress={() => navigate({ name: "browse" })} testID="nav-browse" />
        <DockItem icon="puzzle" label="来源" active={r() === "plugins"} onPress={() => navigate({ name: "plugins" })} testID="nav-plugins" />
        <DockItem
          icon="sliders-horizontal"
          label="筛选"
          accent
          onPress={() => {
            if (route().name !== "browse") navigate({ name: "browse" });
            openFilterSheet();
          }}
          testID="browse-filter"
        />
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
