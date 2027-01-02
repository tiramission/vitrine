// 反馈与容器控件（流光 Luma）：Skeleton、Badge、Separator、Surface、EmptyState、ErrorState、Banner。
import type { JSX, ViewStyle } from "nsh";
import { createMotion, Text, View } from "nsh";
import { Icon, type IconName } from "./Icon";
import { Button } from "./Button";
import { cx, RADIUS, type Tone } from "./tokens";
import { motionClass } from "./motion";
import { isTouch, pick } from "./responsive";

export { Spinner } from "./Spinner";

/** 进度条：value 为 0..1；为 null 时显示不确定进度（用原生 glow 循环脉冲）。 */
export function ProgressBar(props: {
  value: number | null;
  tone?: "brass" | "success";
  class?: string;
  testID?: string;
}) {
  const pulse = createMotion({ enter: "glow" });
  const pct = () => (props.value == null ? null : Math.max(0, Math.min(100, Math.round(props.value * 100))));
  const fillStyle = () => {
    const v = pct();
    return v == null ? pulse.style : { width: `${v}%` as const };
  };
  return (
    <View class={cx("h-2 w-full rounded-full bg-secondary overflow-hidden", props.class)} testID={props.testID}>
      <View
        class={cx(
          "h-full rounded-full",
          props.tone === "success" ? "bg-success" : "bg-primary",
          motionClass("base", "all"),
          pct() == null ? "w-full" : undefined,
        )}
        style={fillStyle()}
        testID={props.testID ? `${props.testID}-fill` : undefined}
      />
    </View>
  );
}

export function Skeleton(props: { class?: string; style?: ViewStyle }) {
  const glow = createMotion({ enter: "glow" });
  return <View class={cx("bg-muted", RADIUS.control, props.class)} style={props.style ? { ...glow.style, ...props.style } : glow.style} />;
}

export function Badge(props: {
  label?: string;
  children?: JSX.Element;
  icon?: IconName;
  tone?: "neutral" | "primary" | "highlight" | "brass" | "danger" | "success" | "warning" | "overlay";
  class?: string;
}) {
  const style = () => {
    switch (props.tone ?? "neutral") {
      case "primary":
        return { root: "bg-primary/10", text: "text-foreground", icon: "primary" as Tone };
      case "highlight":
      case "brass":
        return { root: "bg-highlight/12", text: "text-foreground", icon: "highlight" as Tone };
      case "danger":
        return { root: "bg-destructive/10", text: "text-destructive", icon: "danger" as Tone };
      case "success":
        return { root: "bg-success/10", text: "text-success", icon: "success" as Tone };
      case "warning":
        return { root: "bg-warning/10", text: "text-warning", icon: "warning" as Tone };
      case "overlay":
        return { root: "bg-scrim/75", text: "text-on-media", icon: "onMedia" as Tone };
      default:
        return { root: "bg-secondary", text: "text-muted-foreground", icon: "muted" as Tone };
    }
  };
  return (
    <View class={cx("flex-row items-center gap-1 px-1.5 py-0.5", RADIUS.tag, style().root, props.class)}>
      <If when={props.icon}>
        <Icon name={props.icon as IconName} size={isTouch() ? 12 : 11} tone={style().icon} />
      </If>
      <If when={props.label}>
        <Text class={cx("font-medium", pick("text-[11px]", "text-xs"), style().text)}>{props.label}</Text>
      </If>
      <If when={props.children}>{props.children}</If>
    </View>
  );
}

export function Separator(props: { class?: string }) {
  return <View class={cx("h-px bg-border shrink-0", props.class)} />;
}

/** 卡片式表面容器：白纸圆角卡片。 */
export function Surface(props: { children?: JSX.Element; class?: string; style?: ViewStyle; testID?: string; selectable?: boolean }) {
  return (
    <View class={cx("bg-card border border-border", RADIUS.card, props.class)} style={props.style} testID={props.testID} selectable={props.selectable}>
      <If when={props.children}>{props.children}</If>
    </View>
  );
}

/** 居中空态：中性图标磁贴、半粗标题、说明与可选动作；plain 模式不带卡片外壳（Luma 二级页）。 */
export function EmptyState(props: {
  icon: IconName;
  title: string;
  description?: string;
  children?: JSX.Element;
  plain?: boolean;
  class?: string;
}) {
  return (
    <View
      class={cx(
        "flex-1 items-center justify-center gap-3 px-8 py-10",
        props.plain ? "bg-transparent" : "bg-card border border-border",
        !props.plain && RADIUS.card,
        props.class,
      )}
    >
      <View class={cx("size-14 items-center justify-center bg-muted", RADIUS.control, !props.plain && "border border-border")}>
        <Icon name={props.icon} size={24} tone="muted" />
      </View>
      <Text class={cx("font-bold text-foreground text-center", pick("text-base", "text-[20px]"))}>{props.title}</Text>
      <If when={props.description}>
        <Text class={cx("text-muted-foreground text-center max-w-96", pick("text-sm", "text-[13px]"))} style={{ lineHeight: isTouch() ? 23 : 21 }}>
          {props.description ?? ""}
        </Text>
      </If>
      <If when={props.children}>
        <View class="flex-row items-center justify-center flex-wrap gap-2 mt-1.5">{props.children}</View>
      </If>
    </View>
  );
}

/** 错误面板：错误信息 + 重试（如给定）+ 可选附加动作。 */
export function ErrorState(props: {
  message: string;
  title?: string;
  onRetry?: () => void;
  retrying?: boolean;
  children?: JSX.Element;
  compact?: boolean;
  class?: string;
}) {
  return (
    <View class={cx(props.compact ? "items-center gap-2 px-4 py-6" : "flex-1 items-center justify-center gap-3.5 px-8 py-12", props.class)}>
      <If when={!props.compact}>
        <View class={cx("size-14 items-center justify-center bg-destructive/10", RADIUS.control)}>
          <Icon name="circle-alert" size={28} tone="danger" />
        </View>
      </If>
      <View class="flex-row items-center gap-2">
        <If when={props.compact}>
          <Icon name="circle-alert" size={15} tone="danger" />
        </If>
        <Text class={cx("font-bold text-foreground", props.compact ? "text-xs" : pick("text-base", "text-[20px]"))}>
          {props.title ?? "加载失败"}
        </Text>
      </View>
      <Text
        class={cx("text-muted-foreground text-center max-w-96", props.compact ? "text-xs" : pick("text-sm", "text-[15px]"))}
        style={{ lineHeight: props.compact ? 18 : isTouch() ? 23 : 22 }}
      >
        {props.message}
      </Text>
      <If when={props.onRetry || props.children}>
        <View class="flex-row items-center justify-center flex-wrap gap-2 mt-1">
          <If when={props.onRetry}>
            <Button label={props.retrying ? "重试中…" : "重试"} icon="rotate-ccw" size="sm" variant="outline" loading={props.retrying} onPress={() => props.onRetry?.()} />
          </If>
          <If when={props.children}>{props.children}</If>
        </View>
      </If>
    </View>
  );
}

/** 行内提示条（信息 / 警告 / 错误）。 */
export function Banner(props: {
  tone?: "info" | "warning" | "danger" | "success";
  icon?: IconName;
  message: string;
  children?: JSX.Element;
  class?: string;
  testID?: string;
}) {
  const tone = () => {
    switch (props.tone ?? "info") {
      case "warning":
        return { root: "border-warning/30 bg-warning/10", icon: "warning" as Tone, name: (props.icon ?? "triangle-alert") as IconName };
      case "danger":
        return { root: "border-destructive/30 bg-destructive/8", icon: "danger" as Tone, name: (props.icon ?? "circle-alert") as IconName };
      case "success":
        return { root: "border-success/30 bg-success/10", icon: "success" as Tone, name: (props.icon ?? "circle-check") as IconName };
      default:
        return { root: "border-primary/20 bg-primary/8", icon: "primary" as Tone, name: (props.icon ?? "info") as IconName };
    }
  };
  return (
    <View class={cx("flex-row items-start gap-2.5 px-3.5 py-3 border", RADIUS.control, tone().root, props.class)} testID={props.testID}>
      <View class="mt-0.5">
        <Icon name={tone().name} size={15} tone={tone().icon} />
      </View>
      <Text class={cx("flex-1 text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 19 }}>{props.message}</Text>
      <If when={props.children}>{props.children}</If>
    </View>
  );
}
