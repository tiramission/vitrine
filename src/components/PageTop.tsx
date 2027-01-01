// 通用整页顶栏（Prism）：粗体标题、说明与右侧动作区。紧凑布局下让出状态栏安全区。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { isCompact, isPhone, safeInsets } from "../ui/responsive";

export function PageTop(props: { title: string; subtitle?: string; children?: JSX.Element }) {
  const padTop = () => (isCompact() ? 10 : 16) + safeInsets().top;
  const padX = () => (isCompact() ? (isPhone() ? 16 : 20) : 24) + Math.max(safeInsets().left, safeInsets().right);
  return (
    <View
      class="flex-row items-center gap-2.5 pb-3 bg-background shrink-0"
      style={{ paddingTop: padTop(), paddingLeft: padX(), paddingRight: padX() }}
    >
      <View class="flex-1 gap-0.5">
        <Text
          class={isCompact() ? "text-[23px] font-bold text-foreground tracking-tight" : "text-[27px] font-bold text-foreground tracking-tight"}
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
