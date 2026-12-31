// 对话框：包装 nsh/base Dialog，统一标题、说明与按钮区外观。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { AlertDialog, Dialog as BaseDialog } from "nsh/base";
import { Button } from "./Button";
import { cx, RADIUS } from "./tokens";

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
  return (
    <BaseDialog
      open={props.open}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      testID={props.testID}
      accessibilityLabel={props.title}
      accessibilityDescription={props.description ?? undefined}
      animation="fade"
      class={cx(
        "m-auto max-w-full gap-4 border border-border bg-popover p-5 shadow-lg",
        props.widthClass ?? "w-[460px]",
        RADIUS.card,
      )}
    >
      <View class="gap-1">
        <Text role="header" class="text-base font-semibold text-popover-foreground">{props.title}</Text>
        <If when={props.description}>
          <Text class="text-xs text-muted-foreground" style={{ lineHeight: 18 }}>{props.description ?? ""}</Text>
        </If>
      </View>
      <If when={props.children}>{props.children}</If>
      <If when={props.footer}>
        <View class="flex-row justify-end gap-2 mt-1">{props.footer}</View>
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
    <View class="flex-row justify-end gap-2">
      <If when={props.children}>{props.children}</If>
    </View>
  );
}

export { Button as DialogButton };
