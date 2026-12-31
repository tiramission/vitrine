// 设计令牌（TS 侧）：尺寸、圆角与语义类名。颜色全部来自 theme/vitrine.json（nsh.json "theme"）。

/** 本应用的主题色角色（token 名）。 */
export type Tone =
  | "foreground"
  | "muted"
  | "brass"
  | "primary"
  | "primaryFg"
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
  | "destructive"
  | "success"
  | "warning"
  | "on-media";

export const TONE_TOKEN: Record<Tone, ColorToken> = {
  foreground: "foreground",
  muted: "muted-foreground",
  brass: "brass",
  primary: "primary",
  primaryFg: "primary-foreground",
  danger: "destructive",
  success: "success",
  warning: "warning",
  onMedia: "on-media",
};

/** 圆角令牌。 */
export const RADIUS = {
  control: "rounded-(--radius)",
  card: "rounded-(--radius-card)",
  pill: "rounded-(--radius-pill)",
} as const;

/** 侧栏宽度（点）。 */
export const SIDEBAR_WIDTH = 264;

/** 键盘焦点环（focus-visible）。 */
export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** 网格卡片封面宽高比。 */
export const COVER_ASPECT = 1.6;

/** 组合类名，忽略假值。 */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
