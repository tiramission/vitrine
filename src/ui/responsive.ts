// 响应式与平台适配：紧凑（手机 / 窄窗）布局、触控尺寸与安全区。
// 布局按窗口宽度判定（isCompact），交互尺寸按平台判定（isTouch）：
// 桌面窄窗只收紧布局，Android / iOS 额外放大可点击区域并启用安全区。
import { platform, safeArea, windowSize } from "nsh";
import { RAIL_WIDTH } from "./tokens";

/** 低于此宽度进入紧凑布局：侧栏收进抽屉，顶栏出现菜单按钮，页面边距收窄。 */
export const COMPACT_BREAKPOINT = 760;

/** 桌面端（含终端与桌面浏览器）返回 true；Android / iOS 等触控平台返回 false。 */
export function isDesktop(): boolean {
  return platform.desktop;
}

/** 触控优先平台（手机 / 平板）：放大可点击区域到 44–48dp。 */
export function isTouch(): boolean {
  return !platform.desktop;
}

/** 当前窗口宽度是否进入紧凑布局（按宽度判定，桌面窄窗与 headless 测试同样适用）。 */
export function isCompact(): boolean {
  return windowSize().width < COMPACT_BREAKPOINT;
}

/** 手机竖屏的窄版紧凑布局（宽度 < 480）：卡片与对话框进一步收紧。 */
export function isPhone(): boolean {
  return windowSize().width < 480;
}

/** 当前窗口宽度（点）。 */
export function screenWidth(): number {
  return windowSize().width;
}

/** 桌面宽窗（左侧 rail + 顶部工具条）；窄窗与触控平台为 false。 */
export function isWideDesktop(): boolean {
  return isDesktop() && !isCompact();
}

/** 内容区可用宽度：桌面宽窗扣除左侧图标 rail，其余等于窗口宽度。 */
export function viewportWidth(): number {
  return Math.max(240, windowSize().width - (isWideDesktop() ? RAIL_WIDTH : 0));
}

/** 当前窗口高度（点）。 */
export function screenHeight(): number {
  return windowSize().height;
}

/** 触控平台的安全区（状态栏、刘海、手势导航条）；桌面端恒为 0，保持原有布局。 */
export function safeInsets(): { top: number; bottom: number; left: number; right: number } {
  if (platform.desktop) return { top: 0, bottom: 0, left: 0, right: 0 };
  const e = safeArea();
  return { top: e.top, bottom: e.bottom, left: e.left, right: e.right };
}

/** 触控平台下把顶部系统安全区折算成额外内边距；桌面端为 0。 */
export function safeTop(): number {
  return safeInsets().top;
}

/** 触控平台下把底部系统安全区折算成额外内边距；桌面端为 0。 */
export function safeBottom(): number {
  return safeInsets().bottom;
}

/** 尺寸按平台切换：桌面用第一项，触控平台用第二项（例如 `pick("h-8", "h-11")`）。 */
export function pick(desktop: string, touch: string): string {
  return isTouch() ? touch : desktop;
}
