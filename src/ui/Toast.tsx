// 应用内 toast（纸墨 Atelier）：全局队列 + 圆角通知卡。包装 nsh/base Toast。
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
  toasts.update((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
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
    leaving: false,
  };
  toasts.update((list) => [...list.slice(-3), item]);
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

/** 固定在窗口右下角的 toast 堆叠（放在根容器的最后）。 */
export function ToastHost() {
  return (
    <If when={toasts().length > 0}>
      <View
        class={isCompact() ? "absolute left-3 right-3 z-50 items-stretch gap-2" : "absolute bottom-5 right-5 z-50 items-end gap-2"}
        style={isCompact() ? { bottom: 68 + safeBottom() } : undefined}
      >
        <Each of={toasts()} key={(t) => t.id}>
          {(t) => (
            <BaseToast
              transitionStatus={t().leaving ? "ending" : "present"}
              role="status"
              accessibilityLabel={t().message}
              class={cx(
                "flex-row items-center gap-2.5 px-4 py-3 border border-border bg-popover shadow-lg",
                isCompact() ? "max-w-full" : "max-w-104",
                RADIUS.card,
                motionClass("fast", "all"),
                t().leaving ? "opacity-0 translate-y-2" : "opacity-100 translate-y-0",
              )}
            >
              <Icon name={toastIcon(t().tone)} size={17} tone={t().tone === "danger" ? "danger" : t().tone === "success" ? "success" : "primary"} />
              <Text class="flex-1 text-sm text-popover-foreground" style={{ lineHeight: 20 }}>{t().message}</Text>
              <If when={t().action}>
                <Button
                  label={t().action?.label ?? ""}
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    t().action?.run();
                    dismissToast(t().id);
                  }}
                />
              </If>
              <IconButton icon="x" label="关闭提示" size="sm" onPress={() => dismissToast(t().id)} />
            </BaseToast>
          )}
        </Each>
      </View>
    </If>
  );
}
