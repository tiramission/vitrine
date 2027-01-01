// 通用整页顶栏：标题、说明与右侧动作区。紧凑布局（手机 / 窄窗）下矮一些，并在最左放菜单按钮。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { MenuButton } from "./MenuButton";
import { isCompact, isPhone, safeInsets } from "../ui/responsive";

export function PageTop(props: { title: string; subtitle?: string; children?: JSX.Element }) {
  const padTop = () => (isCompact() ? 12 : 20) + safeInsets().top;
  const padX = () => (isCompact() ? (isPhone() ? 12 : 16) : 28) + Math.max(safeInsets().left, safeInsets().right);
  return (
    <View
      class={isCompact() ? "flex-row items-center gap-1 pb-3 border-b border-border bg-background shrink-0" : "flex-row items-center gap-3 pb-4 border-b border-border bg-background shrink-0"}
      style={{ paddingTop: padTop(), paddingLeft: padX(), paddingRight: padX() }}
    >
      {/* 覆盖页打开时底层浏览页仍挂载（保留滚动位置），两处菜单按钮用不同 testID 区分。 */}
      <MenuButton testID="page-menu-button" />
      <View class="flex-1 gap-0.5">
        <Text
          class={isCompact() ? "text-[19px] font-semibold text-foreground tracking-tight" : "text-[20px] font-semibold text-foreground tracking-tight"}
          style={{ numberOfLines: 1 }}
        >
          {props.title}
        </Text>
        <If when={props.subtitle}>
          <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.subtitle ?? ""}
          </Text>
        </If>
      </View>
      <If when={props.children}>
        <View class="flex-row items-center gap-2 shrink-0">{props.children}</View>
      </If>
    </View>
  );
}
