// Vitrine 应用入口：侧栏 + 主区（浏览页常驻底层，详情/下载/插件/设置/组件总览为覆盖层），
// 全局灯箱查看器、解锁密码对话框与 toast 宿主挂在根容器下。
import { effect, mount, Text, View } from "nsh";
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
import { bootError, booting, initApp, route, viewerState } from "./src/store";
import { errorText } from "./src/format";

function App() {
  // 启动：读取设置并应用主题、加载站点与插件、启动下载轮询。
  effect(() => {
    void initApp();
  });

  return (
    <View class="flex-1 h-full w-full flex-row bg-background relative overflow-hidden" testID="app-root">
      <Sidebar />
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
