// Vitrine 应用入口：侧栏 + 主区（浏览页常驻底层，详情/下载/插件/设置/组件总览为覆盖层），
// 全局灯箱查看器、解锁密码对话框与 toast 宿主挂在根容器下。
// 紧凑布局（手机 / 窄窗）下侧栏收进左侧抽屉，由各页顶栏的菜单按钮打开。
import { effect, mount, Text, View } from "nsh";
import { BackHandler } from "nsh/mobile";
import { ToastHost } from "./src/ui/Toast";
import { ErrorState, Spinner } from "./src/ui/Feedback";
import { Sidebar } from "./src/pages/Sidebar";
import { BrowsePage } from "./src/pages/BrowsePage";
import { DetailPage } from "./src/pages/DetailPage";
import { DownloadsPage } from "./src/pages/DownloadsPage";
import { PluginsPage } from "./src/pages/PluginsPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { GalleryPage } from "./src/pages/GalleryPage";
import { ViewerOverlay } from "./src/pages/ViewerOverlay";
import { UnlockDialog } from "./src/components/UnlockDialog";
import {
  bootError,
  booting,
  closeDetail,
  closeDrawer,
  closeUnlock,
  closeViewer,
  drawerOpen,
  initApp,
  navigate,
  route,
  unlockState,
  viewerState,
} from "./src/store";
import { errorText } from "./src/format";
import { isCompact, isDesktop, screenWidth } from "./src/ui/responsive";

/** 紧凑布局抽屉宽度：窄屏占 84%，上限 300。 */
function drawerWidth(): number {
  return Math.min(300, Math.round(screenWidth() * 0.84));
}

/** 紧凑布局的侧栏抽屉：半透明遮罩 + 左侧滑出的侧栏，点击遮罩收起。 */
function SidebarDrawer() {
  return (
    <View class="absolute inset-0 z-30 flex-row" testID="sidebar-drawer">
      <View
        class="flex-1 bg-scrim/60"
        onPress={closeDrawer}
        accessibilityLabel="关闭侧栏"
        testID="drawer-scrim"
      />
      <View class="h-full bg-background shadow-lg" style={{ width: drawerWidth() }} testID="drawer-panel">
        <Sidebar drawer />
      </View>
    </View>
  );
}

function App() {
  // 启动：读取设置并应用主题、加载站点与插件、启动下载轮询。
  effect(() => {
    void initApp();
  });

  // Android 系统返回键：先收覆盖层（灯箱、解锁框、抽屉），再退页面，最后交还系统退出应用。
  if (!isDesktop()) {
    BackHandler.on("press", () => {
      if (viewerState() !== null) {
        closeViewer();
        return true;
      }
      if (unlockState().open) {
        closeUnlock();
        return true;
      }
      if (drawerOpen()) {
        closeDrawer();
        return true;
      }
      const r = route();
      if (r.name === "detail") {
        closeDetail();
        return true;
      }
      if (r.name === "gallery") {
        navigate({ name: "settings" });
        return true;
      }
      if (r.name !== "browse") {
        navigate({ name: "browse" });
        return true;
      }
      return false;
    });
  }

  return (
    <View class="flex-1 h-full w-full flex-row bg-background relative overflow-hidden" testID="app-root">
      <If when={!isCompact()}>
        <Sidebar />
      </If>
      <View class="flex-1 h-full relative flex-col overflow-hidden" testID="main-area">
        <If when={booting()}>
          <View class="flex-1 items-center justify-center gap-3">
            <Spinner size={26} tone="brass" />
            <Text class="text-sm text-muted-foreground">正在准备画廊…</Text>
          </View>
        </If>
        <If when={!booting() && bootError() !== null}>
          <ErrorState
            title="启动失败"
            message={bootError() ? errorText(bootError()!) : ""}
            onRetry={() => {
              void initApp();
            }}
          />
        </If>
        <If when={!booting() && bootError() === null}>
          <BrowsePage />
          {() => {
            const r = route();
            if (r.name === "detail") return <DetailPage />;
            if (r.name === "downloads") return <DownloadsPage />;
            if (r.name === "plugins") return <PluginsPage />;
            if (r.name === "settings") return <SettingsPage />;
            if (r.name === "gallery") return <GalleryPage />;
            return null;
          }}
        </If>
        <If when={isCompact() && drawerOpen()}>
          <SidebarDrawer />
        </If>
      </View>
      <If when={viewerState() !== null}>
        <ViewerOverlay />
      </If>
      <UnlockDialog />
      <ToastHost />
    </View>
  );
}

mount(App);
