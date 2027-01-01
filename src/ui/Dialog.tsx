// 对话框（纸墨 Atelier）：包装 nsh/base Dialog，统一 18px 圆角弹层、半粗标题、说明与按钮区外观。
// 紧凑布局（手机 / 窄窗）下对话框占满可用宽度，正文放进可滚动区域，底部按钮可换行。
import type { JSX } from "nsh";
import { Scroll, Text, View, windowSize } from "nsh";
import { AlertDialog, Dialog as BaseDialog } from "nsh/base";
import { Button } from "./Button";
import { cx, RADIUS } from "./tokens";
import { isCompact, isTouch, pick } from "./responsive";

export function Dialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string | null;
  children?: JSX.Element;
  footer?: JSX.Element;
  widthClass?: string;
  testID?: string;
}) {
  const compact = () => isCompact();
  const compactWidth = () => Math.max(240, windowSize().width - 24);
  const compactHeight = () => Math.max(220, windowSize().height - 48);
  const bodyMaxHeight = () => Math.max(160, windowSize().height - 48 - 200);
  return (
    <BaseDialog
      open={props.open}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      testID={props.testID}
      accessibilityLabel={props.title}
      accessibilityDescription={props.description ?? undefined}
      animation="fade"
      class={cx(
        "m-auto max-w-full gap-3 border border-border bg-popover shadow-lg",
        RADIUS.sheet,
        compact() ? "p-4" : "p-5",
        compact() ? undefined : (props.widthClass ?? "w-[460px]"),
      )}
      style={compact() ? { width: compactWidth(), maxHeight: compactHeight() } : undefined}
    >
      <View class="gap-1">
        <Text role="header" class={cx("font-semibold text-popover-foreground tracking-tight", pick("text-[17px]", "text-[19px]"))}>{props.title}</Text>
        <If when={props.description}>
          <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 19 }}>{props.description ?? ""}</Text>
        </If>
      </View>
      <If when={props.children}>
        {() => {
          if (compact()) {
            return <Scroll style={{ maxHeight: bodyMaxHeight() }}>{props.children}</Scroll>;
          }
          return props.children;
        }}
      </If>
      <If when={props.footer}>
        <View class="flex-row justify-end gap-2 mt-1 flex-wrap">{props.footer}</View>
      </If>
    </BaseDialog>
  );
}

/** 破坏性 / 需要确认的系统级确认框（AlertDialog），返回用户选择的 action id 或 null。 */
export async function confirmAction(options: {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  const { action } = await AlertDialog.show({
    title: options.title,
    description: options.description,
    actions: [
      { id: "cancel", label: options.cancelLabel ?? "取消", role: "cancel" },
      { id: "confirm", label: options.confirmLabel, role: options.destructive ? "destructive" : "default" },
    ],
  });
  return action === "confirm";
}

/** 对话框底部按钮组的常用组合。 */
export function DialogFooter(props: { children?: JSX.Element }) {
  return (
    <View class="flex-row justify-end gap-2 flex-wrap">
      <If when={props.children}>{props.children}</If>
    </View>
  );
}

export { Button as DialogButton };
