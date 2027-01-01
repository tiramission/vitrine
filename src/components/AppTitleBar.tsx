// 桌面端自绘标题栏（纸墨 Atelier）：替代系统原生标题栏（nsh.json window.titleBar = hidden）。
// nsh/base 的 TitleBar 负责拖拽、双击最大化与给系统窗口按钮留出左右内边距。
import { Text, View } from "nsh";
import { TitleBar } from "nsh/base";
import { activeSite, appVersionLabel, route } from "../store";
import { AppIcon, Icon, type IconName } from "../ui/Icon";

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

function routeIcon(): IconName {
  const r = route().name;
  if (r === "downloads") return "download";
  if (r === "plugins") return "puzzle";
  if (r === "settings" || r === "gallery") return "settings";
  return "images";
}

export function AppTitleBar() {
  return (
    <TitleBar
      class="h-8 shrink-0 flex-row items-center gap-2 border-b border-border bg-background px-3"
      testID="app-title-bar"
    >
      <AppIcon size={14} />
      <Text class="text-[11px] font-semibold text-foreground tracking-tight">Vitrine</Text>
      <View class="w-px h-3 bg-border mx-0.5" />
      <Icon name={routeIcon()} size={12} tone="muted" />
      <Text class="flex-1 text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }} testID="titlebar-context">
        {routeLabel()}
      </Text>
      <Text class="text-[11px] text-muted-foreground">{`v${appVersionLabel()}`}</Text>
    </TitleBar>
  );
}
