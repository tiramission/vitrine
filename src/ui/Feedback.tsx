// 反馈与容器控件：Spinner、Skeleton、Badge、Separator、Surface、EmptyState、ErrorState、Banner。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { Icon, type IconName } from "./Icon";
import { Button } from "./Button";
import { cx, RADIUS, type Tone } from "./tokens";
import { motionClass } from "./motion";

export function Spinner(props: { size?: number; tone?: Tone; class?: string }) {
  return <Icon name="loader-circle" size={props.size ?? 16} tone={props.tone ?? "muted"} class={cx("animate-spin", props.class)} />;
}

/** 进度条：value 为 0..1；为 null 时显示不确定进度（脉冲占满条）。 */
export function ProgressBar(props: {
  value: number | null;
  tone?: "brass" | "success";
  class?: string;
  testID?: string;
}) {
  const pct = () => (props.value == null ? null : Math.max(0, Math.min(100, Math.round(props.value * 100))));
  const fillStyle = (): { width: `${number}%` } | undefined => {
    const v = pct();
    return v == null ? undefined : { width: `${v}%` };
  };
  return (
    <View class={cx("h-1.5 w-full rounded-full bg-muted overflow-hidden", props.class)} testID={props.testID}>
      <View
        class={cx(
          "h-full rounded-full",
          props.tone === "success" ? "bg-success" : "bg-brass",
          motionClass("base", "all"),
          pct() == null ? "w-full opacity-60 animate-pulse" : undefined,
        )}
        style={fillStyle()}
        testID={props.testID ? `${props.testID}-fill` : undefined}
      />
    </View>
  );
}

export function Skeleton(props: { class?: string }) {
  return <View class={cx("bg-muted animate-pulse", RADIUS.control, props.class)} />;
}

export function Badge(props: {
  label?: string;
  children?: JSX.Element;
  icon?: IconName;
  tone?: "neutral" | "brass" | "danger" | "success" | "warning" | "overlay";
  class?: string;
}) {
  const style = () => {
    switch (props.tone ?? "neutral") {
      case "brass":
        return { root: "bg-brass/15 border-brass/30", text: "text-brass", icon: "brass" as Tone };
      case "danger":
        return { root: "bg-destructive/12 border-destructive/25", text: "text-destructive", icon: "danger" as Tone };
      case "success":
        return { root: "bg-success/12 border-success/25", text: "text-success", icon: "success" as Tone };
      case "warning":
        return { root: "bg-warning/12 border-warning/25", text: "text-warning", icon: "warning" as Tone };
      case "overlay":
        return { root: "bg-scrim/70 border-transparent", text: "text-on-media", icon: "onMedia" as Tone };
      default:
        return { root: "bg-muted border-border", text: "text-muted-foreground", icon: "muted" as Tone };
    }
  };
  return (
    <View class={cx("flex-row items-center gap-1 px-1.5 py-0.5 border rounded-full", RADIUS.pill, style().root, props.class)}>
      <If when={props.icon}>
        <Icon name={props.icon as IconName} size={11} tone={style().icon} />
      </If>
      <If when={props.label}>
        <Text class={cx("text-[11px] font-medium", style().text)}>{props.label}</Text>
      </If>
      <If when={props.children}>{props.children}</If>
    </View>
  );
}

export function Separator(props: { class?: string }) {
  return <View class={cx("h-px bg-border shrink-0", props.class)} />;
}

/** 卡片式表面容器。 */
export function Surface(props: { children?: JSX.Element; class?: string; testID?: string; selectable?: boolean }) {
  return (
    <View class={cx("bg-card border border-border", RADIUS.card, props.class)} testID={props.testID} selectable={props.selectable}>
      <If when={props.children}>{props.children}</If>
    </View>
  );
}

/** 居中空态：图标、标题、说明与可选动作。 */
export function EmptyState(props: {
  icon: IconName;
  title: string;
  description?: string;
  children?: JSX.Element;
  class?: string;
}) {
  return (
    <View class={cx("flex-1 items-center justify-center gap-3 px-8 py-12", props.class)}>
      <View class={cx("size-14 items-center justify-center bg-muted/70", RADIUS.card)}>
        <Icon name={props.icon} size={26} tone="muted" />
      </View>
      <Text class="text-base font-semibold text-foreground text-center">{props.title}</Text>
      <If when={props.description}>
        <Text class="text-sm text-muted-foreground text-center max-w-96" style={{ lineHeight: 21 }}>
          {props.description ?? ""}
        </Text>
      </If>
      <If when={props.children}>
        <View class="flex-row items-center gap-2 mt-1">{props.children}</View>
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
    <View class={cx(props.compact ? "items-center gap-2 px-4 py-6" : "flex-1 items-center justify-center gap-3 px-8 py-12", props.class)}>
      <If when={!props.compact}>
        <View class={cx("size-14 items-center justify-center bg-destructive/10", RADIUS.card)}>
          <Icon name="circle-alert" size={26} tone="danger" />
        </View>
      </If>
      <View class="flex-row items-center gap-2">
        <If when={props.compact}>
          <Icon name="circle-alert" size={15} tone="danger" />
        </If>
        <Text class={cx("font-semibold text-foreground", props.compact ? "text-xs" : "text-base")}>
          {props.title ?? "加载失败"}
        </Text>
      </View>
      <Text class={cx("text-muted-foreground text-center max-w-96", props.compact ? "text-xs" : "text-sm")}>{props.message}</Text>
      <If when={props.onRetry || props.children}>
        <View class="flex-row items-center gap-2 mt-1">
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
        return { root: "border-border bg-muted/60", icon: "muted" as Tone, name: (props.icon ?? "info") as IconName };
    }
  };
  return (
    <View class={cx("flex-row items-start gap-2.5 px-3 py-2.5 border", RADIUS.control, tone().root, props.class)} testID={props.testID}>
      <View class="mt-0.5">
        <Icon name={tone().name} size={15} tone={tone().icon} />
      </View>
      <Text class="flex-1 text-xs text-foreground" style={{ lineHeight: 18 }}>{props.message}</Text>
      <If when={props.children}>{props.children}</If>
    </View>
  );
}
