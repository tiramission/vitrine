// 通用整页顶栏：标题、说明与右侧动作区。
import type { JSX } from "nsh";
import { Text, View } from "nsh";

export function PageTop(props: { title: string; subtitle?: string; children?: JSX.Element }) {
  return (
    <View class="flex-row items-center gap-3 px-7 pt-5 pb-4 border-b border-border bg-background shrink-0">
      <View class="flex-1 gap-0.5">
        <Text class="text-[20px] font-semibold text-foreground tracking-tight" style={{ numberOfLines: 1 }}>
          {props.title}
        </Text>
        <If when={props.subtitle}>
          <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.subtitle ?? ""}
          </Text>
        </If>
      </View>
      <If when={props.children}>
        <View class="flex-row items-center gap-2">{props.children}</View>
      </If>
    </View>
  );
}
