// Vitrine 应用入口（纸墨 Atelier）：
// 桌面端：自绘标题栏 + 单行顶栏（品牌 / 文字 Tab / 搜索框 / 动作 / 添加来源），主区由各页面组成；
// 紧凑布局：无侧栏，标准贴底导航（浏览 / 来源 / 下载 / 设置）；筛选在浏览页工具条内。
// 浏览页常驻底层，详情 / 下载 / 插件 / 设置 / 组件总览为覆盖层；灯箱、解锁框、toast 挂在根容器下。
import { effect, mount, Text, View } from "nsh";
import { BackHandler } from "nsh/mobile";
import { ToastHost } from "./src/ui/Toast";
import { ErrorState, Spinner } from "./src/ui/Feedback";
import { AppTitleBar } from "./src/components/AppTitleBar";
import { MobileDock, TopNav } from "./src/components/AppNav";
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
  closeFilterSheet,
  closeUnlock,
  closeViewer,
  filterSheetOpen,
  initApp,
  navigate,
  route,
  unlockState,
  viewerState,
} from "./src/store";
import { errorText } from "./src/format";
import { isCompact, isDesktop } from "./src/ui/responsive";

function App() {
  // 启动：读取设置并应用主题、加载站点与插件、启动下载轮询。
  effect(() => {
    void initApp();
  });

  // Android 系统返回键：先收覆盖层（灯箱、解锁框、筛选弹层），再退页面，最后交还系统退出应用。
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
      if (filterSheetOpen()) {
        closeFilterSheet();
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
    <View class="flex-1 h-full w-full flex-col bg-background relative overflow-hidden" testID="app-root">
      {/* 桌面端隐藏原生标题栏，改由 nsh/base TitleBar 自绘（支持拖拽、双击最大化并为系统窗口按钮留白）。 */}
      <If when={isDesktop()}>
        <AppTitleBar />
      </If>
      <If when={!isCompact()}>
        <TopNav />
      </If>
      <View class="flex-1 w-full relative overflow-hidden" testID="app-body">
        <View class="flex-1 h-full relative flex-col overflow-hidden" testID="main-area">
          <If when={booting()}>
            <View class="flex-1 items-center justify-center gap-3.5">
              <View class="size-12 items-center justify-center bg-muted border border-border" style={{ borderRadius: 10 }}>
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
              if (r.name === "detail") return <DetailPage />;
              if (r.name === "downloads") return <DownloadsPage />;
              if (r.name === "plugins") return <PluginsPage />;
              if (r.name === "settings") return <SettingsPage />;
              if (r.name === "gallery") return <GalleryPage />;
              return null;
            }}
          </If>
        </View>
      </View>
      <If when={isCompact() && route().name !== "detail" && viewerState() === null && !filterSheetOpen()}>
        <MobileDock />
      </If>
      <If when={viewerState() !== null}>
        <ViewerOverlay />
      </If>
      <UnlockDialog />
      <ToastHost />
    </View>
  );
}

mount(App);
