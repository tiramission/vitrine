// 设计令牌（TS 侧）：尺寸、圆角与语义类名。颜色全部来自 theme/vitrine.json（nsh.json "theme"）。
// 方案 · 流光 Luma：冷白底、近黑前景、单一电光蓝强调；界面退到边缘，让作品成为主角。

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

/** 圆角令牌：控件 10px，卡片 14px，弹层 16px，小标签 4px（不使用胶囊形）。 */
export const RADIUS = {
  control: "rounded-(--radius)",
  card: "rounded-(--radius-card)",
  sheet: "rounded-(--radius-sheet)",
  tag: "rounded-[4px]",
} as const;

/** 键盘焦点环（focus-visible）。 */
export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** 网格卡片封面比例（宽 / 高）。 */
export const COVER_ASPECT = 1.4;

/** 桌面顶部自绘 TitleBar 高度（点，对齐 Luma 原型 58px）。 */
export const TOP_NAV_HEIGHT = 58;

/** 桌面宽窗左侧图标 rail 宽度（点）。 */
export const RAIL_WIDTH = 68;

/** 紧凑布局底部导航高度（点，不含安全区；对齐 Luma 原型 64px）。 */
export const DOCK_HEIGHT = 64;

/** 组合类名，忽略假值。 */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
