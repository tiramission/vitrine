// 应用内 toast（流光 Luma）：全局队列 + 圆角通知卡。包装 nsh/base Toast。
// 卡片带语义色图标徽标、消息正文、可选操作按钮与关闭按钮；进入 / 离场使用同一组 fast 过渡。
import { signal, Text, View } from "nsh";
import { Toast as BaseToast } from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { Button, IconButton } from "./Button";
import { cx, RADIUS } from "./tokens";
import { motionClass } from "./motion";
import { isCompact, safeBottom } from "./responsive";

export type ToastTone = "info" | "success" | "danger";

export interface ToastAction {
  label: string;
  run: () => void;
}

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  /** 新建后的首帧为 true，下一帧置 false 以触发入场过渡。 */
  entering: boolean;
  leaving: boolean;
}

const toasts = signal<ToastItem[]>([]);
let nextToastId = 1;

/** 当前 toast 列表（只读，供 ToastHost 使用）。 */
export const toastItems = () => toasts();

function removeToast(id: string) {
  toasts.update((list) => list.filter((t) => t.id !== id));
}

export function dismissToast(id: string) {
  const target = toasts().find((t) => t.id === id);
  if (!target || target.leaving) return;
  toasts.update((list) => list.map((t) => (t.id === id ? { ...t, leaving: true, entering: false } : t)));
  setTimeout(() => removeToast(id), 200);
}

export interface ShowToastOptions {
  tone?: ToastTone;
  action?: ToastAction;
  durationMs?: number;
}

export function showToast(message: string, options: ShowToastOptions = {}): string {
  const id = `toast-${nextToastId++}`;
  const item: ToastItem = {
    id,
    message,
    tone: options.tone ?? "info",
    action: options.action,
    entering: true,
    leaving: false,
  };
  toasts.update((list) => [...list.slice(-3), item]);
  setTimeout(() => {
    toasts.update((list) => list.map((t) => (t.id === id ? { ...t, entering: false } : t)));
  }, 16);
  const duration = options.durationMs ?? (options.action ? 7000 : 4200);
  setTimeout(() => {
    if (toasts().some((t) => t.id === id && !t.leaving)) dismissToast(id);
  }, duration);
  return id;
}

export const toast = {
  info: (message: string, options?: ShowToastOptions) => showToast(message, { ...options, tone: "info" }),
  success: (message: string, options?: ShowToastOptions) => showToast(message, { ...options, tone: "success" }),
  error: (message: string, options?: ShowToastOptions) => showToast(message, { ...options, tone: "danger", durationMs: options?.durationMs ?? 6500 }),
};

function toastIcon(tone: ToastTone): IconName {
  return tone === "success" ? "circle-check" : tone === "danger" ? "circle-alert" : "info";
}

function badgeClass(tone: ToastTone): string {
  return tone === "danger" ? "bg-destructive/10" : tone === "success" ? "bg-success/10" : "bg-highlight/10";
}

function iconTone(tone: ToastTone): "danger" | "success" | "highlightFg" {
  return tone === "danger" ? "danger" : tone === "success" ? "success" : "highlightFg";
}

/** 固定在窗口右下角的 toast 堆叠（放在根容器的最后，避开底部 Dock 与安全区）。 */
export function ToastHost() {
  return (
    <If when={toasts().length > 0}>
      <View
        testID="toast-stack"
        class={isCompact() ? "absolute left-3 right-3 z-50 items-stretch gap-2" : "absolute bottom-5 right-5 z-50 items-end gap-2.5"}
        style={isCompact() ? { bottom: 76 + safeBottom() } : undefined}
      >
        <Each of={toasts()} key={(t) => t.id}>
          {(t) => (
            <BaseToast
              transitionStatus={t().leaving ? "ending" : "present"}
              role={t().tone === "danger" ? "alert" : "status"}
              accessibilityLabel={t().message}
              class={cx(
                "flex-row items-start border border-border bg-popover shadow-lg",
                isCompact() ? "w-full p-3" : "w-[380px] p-3.5",
                RADIUS.card,
                motionClass("fast", "all"),
                t().entering || t().leaving ? "opacity-0 translate-y-2" : "opacity-100 translate-y-0",
              )}
            >
              <View
                class={cx("size-7 shrink-0 items-center justify-center mt-0.5", RADIUS.control, badgeClass(t().tone))}
              >
                <Icon name={toastIcon(t().tone)} size={15} tone={iconTone(t().tone)} />
              </View>
              <View class="flex-1 min-w-0 gap-2">
                <Text class="text-[13px] text-popover-foreground" style={{ lineHeight: 19 }}>{t().message}</Text>
                <If when={t().action}>
                  <View class="flex-row">
                    <Button
                      label={t().action?.label ?? ""}
                      size="sm"
                      variant="secondary"
                      onPress={() => {
                        t().action?.run();
                        dismissToast(t().id);
                      }}
                    />
                  </View>
                </If>
              </View>
              <IconButton icon="x" label="关闭提示" size="sm" onPress={() => dismissToast(t().id)} />
            </BaseToast>
          )}
        </Each>
      </View>
    </If>
  );
}
