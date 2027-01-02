// 输入控件（流光 Luma）：包装 nsh/base Input，提供统一外观、Field 组合与搜索框。
import type { InputRef, JSX } from "nsh";
import { Text, View } from "nsh";
import { Input as BaseInput } from "nsh/base";
import { Icon } from "./Icon";
import { IconButton } from "./Button";
import { cx, FOCUS_RING, RADIUS } from "./tokens";
import { motionClass } from "./motion";
import { pick, isTouch } from "./responsive";

export function Input(props: {
  value?: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  masked?: boolean;
  multiline?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  selectTextOnFocus?: boolean;
  returnKeyType?: "done" | "next" | "go" | "search" | "send";
  accessibilityLabel?: string;
  inputRef?: (ref: InputRef) => void;
  class?: string;
  testID?: string;
}) {
  return (
    <BaseInput
      ref={props.inputRef}
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      onSubmit={() => props.onSubmit?.()}
      placeholder={props.placeholder}
      masked={props.masked}
      multiline={props.multiline}
      readonly={props.disabled}
      autoFocus={props.autoFocus}
      selectTextOnFocus={props.selectTextOnFocus}
      returnKeyType={props.returnKeyType}
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{ invalid: !!props.invalid, disabled: !!props.disabled }}
      testID={props.testID}
      class={cx(
        "bg-card px-3.5 placeholder:text-muted-foreground",
        pick("text-sm", "text-[16px]"),
        RADIUS.control,
        "border",
        props.invalid ? "border-destructive" : "border-input focus-visible:border-primary",
        FOCUS_RING,
        motionClass("instant", "colors"),
        "text-foreground",
        props.multiline ? "min-h-24 py-2" : pick("h-9 py-1", "h-12 py-2"),
        props.disabled ? "opacity-60" : "",
        props.class,
      )}
    />
  );
}

/** 表单字段：可见标签 + 控件 + 说明/错误行。 */
export function Field(props: {
  label: string;
  description?: string | null;
  error?: string | null;
  children: JSX.Element;
  class?: string;
}) {
  const msg = () => props.error ?? props.description ?? null;
  return (
    <View class={cx("gap-1.5", props.class)}>
      <Text class={cx("font-semibold text-foreground", pick("text-xs", "text-[13px]"))}>{props.label}</Text>
      {props.children}
      <If when={msg()}>
        <Text class={cx(props.error ? "text-destructive" : "text-muted-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: 19 }}>{msg()}</Text>
      </If>
    </View>
  );
}

/** 搜索框：左侧搜索图标，有内容时右侧出现清除按钮；filled 用于顶栏的浅灰无边框搜索。 */
export function SearchInput(props: {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  accessibilityLabel?: string;
  filled?: boolean;
  class?: string;
  testID?: string;
}) {
  return (
    <View class={cx("flex-row items-center relative", props.class)}>
      <View class="absolute left-3 z-10" style={{ pointerEvents: "none" }}>
        <Icon name="search" size={isTouch() ? 18 : 15} tone="muted" />
      </View>
      <BaseInput
        value={props.value}
        onChange={({ value }) => props.onChange(value)}
        onSubmit={() => props.onSubmit?.()}
        placeholder={props.placeholder}
        accessibilityLabel={props.accessibilityLabel ?? props.placeholder ?? "搜索"}
        returnKeyType="search"
        testID={props.testID}
        class={cx(
          "flex-1 pl-9 pr-9 placeholder:text-muted-foreground",
          props.filled ? "bg-accent border-transparent focus-visible:border-foreground" : "bg-card border border-border focus-visible:border-foreground",
          pick("h-8", "h-11"),
          pick("text-[13px]", "text-[16px]"),
          "text-foreground",
          RADIUS.control,
          FOCUS_RING,
          motionClass("instant", "colors"),
        )}
      />
      <If when={props.value.length > 0}>
        <View class="absolute right-1.5 z-10">
          <IconButton icon="x" label="清除搜索" size="sm" onPress={() => props.onChange("")} />
        </View>
      </If>
    </View>
  );
}
