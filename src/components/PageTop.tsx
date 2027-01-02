// 通用整页顶栏（流光 Luma）：大号标题、克制说明与右侧动作区。紧凑布局下让出状态栏安全区。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { isCompact, isPhone, safeInsets } from "../ui/responsive";

export function PageTop(props: { title: string; subtitle?: string; children?: JSX.Element }) {
  const padTop = () => (isCompact() ? 12 : 28) + safeInsets().top;
  const padX = () => (isCompact() ? (isPhone() ? 16 : 20) : 32) + Math.max(safeInsets().left, safeInsets().right);
  return (
    <View
      class="flex-row items-center gap-3 pb-4 bg-background shrink-0"
      style={{ paddingTop: padTop(), paddingLeft: padX(), paddingRight: padX() }}
    >
      <View class="flex-1 gap-1">
        <Text
          class={isCompact() ? "text-[24px] font-semibold text-foreground tracking-tight" : "text-[28px] font-semibold text-foreground tracking-tight"}
          style={{ numberOfLines: 1 }}
        >
          {props.title}
        </Text>
        <If when={props.subtitle}>
          <Text class="text-[13px] text-muted-foreground" style={{ numberOfLines: 1 }}>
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
