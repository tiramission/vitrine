// 桌面端自绘标题栏：替代系统原生标题栏（nsh.json window.titleBar = hidden）。
// nsh/base 的 TitleBar 负责拖拽、双击最大化与给系统窗口按钮留出左右内边距。
import { Text, View } from "nsh";
import { TitleBar } from "nsh/base";
import { activeSite, appVersionLabel, route } from "../store";
import { AppIcon, Icon } from "../ui/Icon";

function routeLabel(): string {
  const r = route();
  switch (r.name) {
    case "detail":
      return "图集详情";
    case "downloads":
      return "下载中心";
    case "plugins":
      return "插件管理";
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

export function AppTitleBar() {
  return (
    <TitleBar
      class="h-10 shrink-0 flex-row items-center gap-2 border-b border-border bg-background px-3"
      testID="app-title-bar"
    >
      <AppIcon size={18} />
      <Text class="text-xs font-semibold text-foreground" style={{ letterSpacing: 0.2 }}>
        Vitrine
      </Text>
      <View class="w-px h-3.5 bg-border mx-0.5" />
      <Icon name="images" size={12} tone="muted" />
      <Text class="flex-1 text-xs text-muted-foreground" style={{ numberOfLines: 1 }} testID="titlebar-context">
        {routeLabel()}
      </Text>
      <View class="flex-row items-center gap-1.5">
        <View class="size-1.5 rounded-full bg-brass" />
        <Text class="text-[11px] text-muted-foreground">{`本地画廊 · v${appVersionLabel()}`}</Text>
      </View>
    </TitleBar>
  );
}
