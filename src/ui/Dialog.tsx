// 对话框（流光 Luma）：包装 nsh/base Dialog，统一 16px 圆角弹层、半粗标题、说明与按钮区外观。
// 紧凑布局（手机 / 窄窗）下对话框占满可用宽度，正文放进可滚动区域，底部按钮可换行。
import type { JSX } from "nsh";
import { Scroll, signal, Text, View, windowSize } from "nsh";
import { Dialog as BaseDialog } from "nsh/base";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { cx, RADIUS } from "./tokens";
import { isCompact, isTouch, pick } from "./responsive";

export function Dialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancel?: () => void;
  title: string;
  description?: string | null;
  /** 只给屏幕阅读器的补充描述（正文用自定义布局展示时避免重复可见文本）。 */
  accessibilityDescription?: string | null;
  role?: "dialog" | "alertdialog";
  closeOnEscape?: boolean;
  closeOnBackdropPress?: boolean;
  backdropClass?: string;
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
      onCancel={props.onCancel}
      role={props.role}
      closeOnEscape={props.closeOnEscape}
      closeOnBackdropPress={props.closeOnBackdropPress}
      backdropClass={props.backdropClass}
      testID={props.testID}
      accessibilityLabel={props.title}
      accessibilityDescription={props.accessibilityDescription ?? props.description ?? undefined}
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

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ConfirmRequest {
  id: number;
  options: ConfirmOptions;
  resolve: (ok: boolean) => void;
}

const activeConfirm = signal<ConfirmRequest | null>(null);
const confirmQueue: ConfirmRequest[] = [];
let nextConfirmId = 1;

function finishConfirm(id: number, ok: boolean) {
  const cur = activeConfirm();
  if (!cur || cur.id !== id) return;
  activeConfirm.set(null);
  cur.resolve(ok);
  // 让当前对话框先完成卸载，再挂载队列中的下一个确认请求，避免复用旧标题。
  if (confirmQueue.length > 0) {
    setTimeout(() => {
      if (activeConfirm()) return;
      const next = confirmQueue.shift();
      if (next) activeConfirm.set(next);
    }, 0);
  }
}

/**
 * 应用内自绘确认框：返回 Promise<boolean>，替代系统原生 AlertDialog。
 * 由根组件挂载的 ConfirmHost 渲染，支持遮罩 / Esc 取消、键盘焦点与危险操作样式。
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const req: ConfirmRequest = { id: nextConfirmId++, options, resolve };
    if (activeConfirm()) confirmQueue.push(req);
    else activeConfirm.set(req);
  });
}

function ConfirmDialog() {
  const req = activeConfirm();
  if (!req) return <></>;
  const o = req.options;
  const destructive = o.destructive === true;
  const settle = (ok: boolean) => finishConfirm(req.id, ok);
  return (
    <Dialog
      open={true}
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
      onCancel={() => settle(false)}
      title={o.title}
      accessibilityDescription={o.description}
      role="alertdialog"
      backdropClass="bg-scrim/45"
      widthClass="w-[420px]"
      testID="confirm-dialog"
      footer={
        <>
          <Button
            label={o.cancelLabel ?? "取消"}
            variant="outline"
            size="md"
            onPress={() => settle(false)}
            testID="confirm-cancel"
          />
          <Button
            label={o.confirmLabel}
            variant={destructive ? "danger" : "primary"}
            size="md"
            onPress={() => settle(true)}
            testID="confirm-accept"
          />
        </>
      }
    >
      <View class="flex-row items-start gap-3 pb-0.5">
        <View
          class={cx(
            "size-9 shrink-0 items-center justify-center",
            RADIUS.control,
            destructive ? "bg-destructive/10" : "bg-highlight/10",
          )}
        >
          <Icon name={destructive ? "triangle-alert" : "info"} size={17} tone={destructive ? "danger" : "highlightFg"} />
        </View>
        <If when={!!o.description}>
          <Text class={cx("flex-1 text-muted-foreground", pick("text-[12.5px]", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 19 }}>
            {o.description ?? ""}
          </Text>
        </If>
      </View>
    </Dialog>
  );
}

/** 挂在应用根节点的自绘确认框宿主。 */
export function ConfirmHost() {
  return (
    <If when={activeConfirm()}>
      <ConfirmDialog />
    </If>
  );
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
