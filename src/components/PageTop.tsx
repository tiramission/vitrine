// 通用整页顶栏（流光 Luma）：680px 单列居中、23px/750 标题与克制说明。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { isCompact, isPhone, safeInsets } from "../ui/responsive";

export function PageTop(props: { title: string; subtitle?: string; children?: JSX.Element }) {
  const padTop = () => (isCompact() ? 6 : 20) + safeInsets().top;
  const padX = () => (isCompact() ? (isPhone() ? 18 : 20) : 24) + Math.max(safeInsets().left, safeInsets().right);
  return (
    <View
      class="flex-row items-end gap-3 pb-3 bg-background shrink-0 w-full"
      style={{ paddingTop: padTop(), paddingLeft: padX(), paddingRight: padX(), maxWidth: isCompact() ? undefined : 728, alignSelf: "center" }}
    >
      <View class="flex-1 gap-1">
        <Text
          class="font-bold text-foreground"
          style={{ fontSize: isCompact() ? 21 : 23, letterSpacing: -0.5, lineHeight: isCompact() ? 26 : 28, numberOfLines: 1 }}
        >
          {props.title}
        </Text>
        <If when={props.subtitle}>
          <Text class="text-[12.5px] text-muted-foreground" style={{ numberOfLines: 1, lineHeight: 18 }}>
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
