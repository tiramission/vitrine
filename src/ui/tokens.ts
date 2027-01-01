// 设计令牌（TS 侧）：尺寸、圆角与语义类名。颜色全部来自 theme/vitrine.json（nsh.json "theme"）。
// 方案 C · 棱镜 Prism：雾白画布、墨黑文字、电光钴蓝主色与橘红高光。

/** 本应用的主题色角色（token 名）。 */
export type Tone =
  | "foreground"
  | "muted"
  | "brass"
  | "primary"
  | "primaryFg"
  | "highlight"
  | "highlightFg"
  | "plateFg"
  | "danger"
  | "success"
  | "warning"
  | "onMedia";

/** 主题中的颜色令牌名（都是 string，避免把 radius 等数值令牌混进颜色）。 */
type ColorToken =
  | "foreground"
  | "muted-foreground"
  | "brass"
  | "primary"
  | "primary-foreground"
  | "highlight"
  | "highlight-foreground"
  | "plate-foreground"
  | "destructive"
  | "success"
  | "warning"
  | "on-media";

export const TONE_TOKEN: Record<Tone, ColorToken> = {
  foreground: "foreground",
  muted: "muted-foreground",
  brass: "highlight",
  primary: "primary",
  primaryFg: "primary-foreground",
  highlight: "highlight",
  highlightFg: "highlight-foreground",
  plateFg: "plate-foreground",
  danger: "destructive",
  success: "success",
  warning: "warning",
  onMedia: "on-media",
};

/** 圆角令牌：控件 16px，卡片 24px，底部弹层 / 对话框 28px，胶囊 999px。 */
export const RADIUS = {
  control: "rounded-(--radius)",
  card: "rounded-(--radius-card)",
  sheet: "rounded-(--radius-sheet)",
  pill: "rounded-(--radius-pill)",
} as const;

/** 键盘焦点环（focus-visible）。 */
export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** 网格卡片封面比例（宽 / 高）。 */
export const COVER_ASPECT = 1.47;

/** 桌面顶栏高度（点）。 */
export const TOP_NAV_HEIGHT = 56;

/** 移动端浮动 Dock 高度（点，不含安全区）。 */
export const DOCK_HEIGHT = 56;

/** 组合类名，忽略假值。 */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
