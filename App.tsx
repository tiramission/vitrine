// Vitrine 应用入口（流光 Luma）：
// 桌面宽窗：左侧极窄图标 rail + 右侧单个自绘 TitleBar 顶部工具条；内容区全宽展开。
// 紧凑布局：保留 TitleBar 品牌上下文，底部 4 栏半透明感导航（浏览 / 来源 / 下载 / 设置）。
// 浏览页常驻底层，下载 / 插件 / 设置 / 组件总览为覆盖层；灯箱、解锁框、打开提示、toast 挂在根容器下。
// 图集点击直接进入全屏查看器（原型没有独立详情页）。
import { effect, mount, Text, View } from "nsh";
import { BackHandler } from "nsh/mobile";
import { ToastHost } from "./src/ui/Toast";
import { ConfirmHost } from "./src/ui/Dialog";
import { ErrorState, Spinner } from "./src/ui/Feedback";
import { DesktopRail, MobileDock, TopNav } from "./src/components/AppNav";
import { BrowsePage } from "./src/pages/BrowsePage";
import { DownloadsPage } from "./src/pages/DownloadsPage";
import { PluginsPage } from "./src/pages/PluginsPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { GalleryPage } from "./src/pages/GalleryPage";
import { ViewerOverlay } from "./src/pages/ViewerOverlay";
import { UnlockDialog } from "./src/components/UnlockDialog";
import { PostOpenNotice } from "./src/components/PostOpenNotice";
import {
  bootError,
  booting,
  closeFilterSheet,
  closePostOpen,
  closeUnlock,
  closeViewer,
  filterSheetOpen,
  initApp,
  navigate,
  postOpenState,
  route,
  setViewerFullscreen,
  unlockState,
  viewerFullscreen,
  viewerState,
} from "./src/store";
import { errorText } from "./src/format";
import { isCompact, isDesktop } from "./src/ui/responsive";

function MainBody() {
  return (
    <View class="flex-1 w-full relative overflow-hidden" testID="app-body">
      <View class="flex-1 h-full relative flex-col overflow-hidden" testID="main-area">
        <If when={booting()}>
          <View class="flex-1 items-center justify-center gap-3.5">
            <View class="size-12 items-center justify-center bg-card border border-border" style={{ borderRadius: 10 }}>
              <Spinner size={22} tone="muted" />
            </View>
            <Text class="text-sm font-medium text-muted-foreground">正在准备画廊…</Text>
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
            if (r.name === "downloads") return <DownloadsPage />;
            if (r.name === "plugins") return <PluginsPage />;
            if (r.name === "settings") return <SettingsPage />;
            if (r.name === "gallery") return <GalleryPage />;
            return null;
          }}
        </If>
      </View>
    </View>
  );
}

function App() {
  // 启动：读取设置并应用主题、加载站点与插件、启动下载轮询。
  effect(() => {
    void initApp();
  });

  const wideDesktop = () => isDesktop() && !isCompact();

  // Android 系统返回键：先收覆盖层（灯箱、解锁框、筛选弹层），再退页面，最后交还系统退出应用。
  if (!isDesktop()) {
    BackHandler.on("press", () => {
      if (viewerFullscreen()) {
        setViewerFullscreen(false);
        return true;
      }
      if (viewerState() !== null) {
        closeViewer();
        return true;
      }
      if (unlockState().open) {
        closeUnlock();
        return true;
      }
      if (postOpenState().status !== "idle") {
        closePostOpen();
        return true;
      }
      if (filterSheetOpen()) {
        closeFilterSheet();
        return true;
      }
      const r = route();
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
    <View class="flex-1 h-full w-full flex-col bg-background relative overflow-hidden" testID="app-root">
      <If when={wideDesktop()}>
        <View class="flex-1 flex-row min-h-0">
          <DesktopRail />
          <View class="flex-1 flex-col min-w-0">
            <TopNav />
            <MainBody />
          </View>
        </View>
      </If>
      <If when={!wideDesktop()}>
        <If when={isDesktop()}>
          <TopNav />
        </If>
        <MainBody />
      </If>
      <If when={isCompact() && viewerState() === null && !filterSheetOpen()}>
        <MobileDock />
      </If>
      <If when={viewerState() !== null}>
        <ViewerOverlay />
      </If>
      <UnlockDialog />
      <PostOpenNotice />
      <ConfirmHost />
      <ToastHost />
    </View>
  );
}

mount(App);
