// 按钮控件（Prism）：胶囊按钮，包装 nsh/base Button，提供变体、尺寸、加载与图标。
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { Button as BaseButton, Tooltip } from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";
import { cx, FOCUS_RING, RADIUS, type Tone } from "./tokens";
import { motionClass } from "./motion";
import { isTouch } from "./responsive";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "brass" | "plate";
export type ButtonSize = "sm" | "md" | "lg";

interface VariantStyle {
  root: string;
  label: string;
  icon: Tone;
}

const VARIANTS: Record<ButtonVariant, VariantStyle> = {
  primary: {
    root: "bg-primary hover:bg-primary/90 border border-transparent shadow-sm",
    label: "text-primary-foreground",
    icon: "primaryFg",
  },
  secondary: {
    root: "bg-secondary hover:bg-secondary/75 border border-transparent",
    label: "text-secondary-foreground",
    icon: "foreground",
  },
  outline: {
    root: "bg-card hover:bg-accent border border-border",
    label: "text-foreground",
    icon: "foreground",
  },
  ghost: {
    root: "bg-transparent hover:bg-accent border border-transparent",
    label: "text-foreground",
    icon: "foreground",
  },
  danger: {
    root: "bg-destructive hover:bg-destructive/90 border border-transparent",
    label: "text-destructive-foreground",
    icon: "onMedia",
  },
  brass: {
    root: "bg-highlight hover:bg-highlight/90 border border-transparent shadow-sm",
    label: "text-highlight-foreground",
    icon: "highlightFg",
  },
  plate: {
    root: "bg-plate hover:bg-plate/90 border border-transparent shadow-sm",
    label: "text-plate-foreground",
    icon: "plateFg",
  },
};

const SIZES: Record<ButtonSize, { root: string; text: string; icon: number }> = {
  sm: { root: "h-7 px-2.5 gap-1.5", text: "text-xs", icon: 13 },
  md: { root: "h-9 px-3.5 gap-2", text: "text-[13px]", icon: 15 },
  lg: { root: "h-10 px-4 gap-2", text: "text-sm", icon: 17 },
};

/** 触控平台（Android / iOS）把按钮加高到 44–52dp 的可点区域，并放大标签字号。 */
const TOUCH_SIZES: Record<ButtonSize, { root: string; text: string; icon: number }> = {
  sm: { root: "h-11 px-4 gap-1.5", text: "text-[14px]", icon: 18 },
  md: { root: "h-12 px-5 gap-2", text: "text-[15px]", icon: 20 },
  lg: { root: "h-[52px] px-6 gap-2", text: "text-base", icon: 22 },
};

/** 提示气泡元素：作为 `tooltip` prop 使用。 */
export function tip(text: string): JSX.Element {
  return (
    <Tooltip class="rounded-(--radius) border border-border bg-popover px-2.5 py-1.5 max-w-72">
      <Text class="text-xs text-popover-foreground">{text}</Text>
    </Tooltip>
  );
}

export function Button(props: {
  label?: string;
  children?: JSX.Element;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  selected?: boolean;
  class?: string;
  accessibilityLabel?: string;
  tooltip?: string;
  testID?: string;
}) {
  const v = () => VARIANTS[props.variant ?? "primary"];
  const s = () => (isTouch() ? TOUCH_SIZES : SIZES)[props.size ?? "md"];
  return (
    <BaseButton
      disabled={props.disabled || props.loading}
      busy={props.loading}
      selected={props.selected}
      onPress={() => props.onPress?.()}
      accessibilityLabel={props.accessibilityLabel}
      tooltip={props.tooltip && !isTouch() ? tip(props.tooltip) : undefined}
      testID={props.testID}
      class={cx(
        "flex-row items-center justify-center shrink-0",
        RADIUS.pill,
        s().root,
        v().root,
        FOCUS_RING,
        motionClass("instant", "colors"),
        "active:scale-[0.97]",
        "disabled:opacity-45",
        props.class,
      )}
    >
      {props.loading ? (
        <Spinner size={s().icon} tone={v().icon} />
      ) : props.icon ? (
        <Icon name={props.icon} size={s().icon} tone={v().icon} />
      ) : null}
      {props.label ? <Text class={cx(s().text, "font-semibold", v().label)}>{props.label}</Text> : null}
      <If when={props.children}>{props.children}</If>
    </BaseButton>
  );
}

export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  selected?: boolean;
  class?: string;
  iconSize?: number;
  testID?: string;
  /** 是否显示悬停提示（默认显示 label）。 */
  hint?: boolean;
}) {
  const v = () => VARIANTS[props.variant ?? "ghost"];
  const box = () => {
    if (isTouch()) return props.size === "lg" ? "size-12" : props.size === "sm" ? "size-11" : "size-12";
    return props.size === "sm" ? "size-7" : props.size === "lg" ? "size-10" : "size-9";
  };
  const ic = () => {
    if (isTouch()) {
      const base = props.size === "lg" ? 22 : props.size === "sm" ? 18 : 20;
      return props.iconSize ? Math.max(18, props.iconSize) : base;
    }
    return props.iconSize ?? (props.size === "sm" ? 13 : props.size === "lg" ? 18 : 16);
  };
  return (
    <BaseButton
      disabled={props.disabled}
      selected={props.selected}
      onPress={() => props.onPress?.()}
      accessibilityLabel={props.label}
      tooltip={isTouch() || props.hint === false ? undefined : tip(props.label)}
      testID={props.testID}
      class={cx(
        "items-center justify-center shrink-0 rounded-full",
        box(),
        v().root,
        FOCUS_RING,
        motionClass("instant", "colors"),
        "active:scale-[0.94]",
        "disabled:opacity-40",
        props.class,
      )}
    >
      <Icon name={props.icon} size={ic()} tone={v().icon} />
    </BaseButton>
  );
}

/** 一行并排按钮的容器。 */
export function ButtonRow(props: { children?: JSX.Element; class?: string }) {
  return (
    <View class={cx("flex-row items-center gap-2", props.class)}>
      <If when={props.children}>{props.children}</If>
    </View>
  );
}
