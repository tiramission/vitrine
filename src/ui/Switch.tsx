// 开关（流光 Luma）：高对比轨道，包装 nsh/base Switch。
import type { JSX } from "nsh";
import { Switch as BaseSwitch } from "nsh/base";
import { cx } from "./tokens";
import { isTouch } from "./responsive";

export function Switch(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  children?: JSX.Element;
  class?: string;
  testID?: string;
}) {
  return (
    <BaseSwitch
      checked={props.checked}
      onChange={({ checked }) => props.onChange(checked)}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      testID={props.testID}
      class={cx("flex-row items-center gap-2.5", props.class)}
      trackClass={
        isTouch()
          ? "w-13 rounded-full p-0.5 bg-secondary transition-colors checked:bg-primary disabled:opacity-50"
          : "w-11 rounded-full p-0.5 bg-secondary transition-colors checked:bg-primary disabled:opacity-50"
      }
      thumbClass={
        (isTouch()
          ? "size-7 rounded-full transition-transform checked:translate-x-5 "
          : "size-5 rounded-full transition-transform checked:translate-x-5 ") +
        // 开启时用 primary 轨道的反色做滑块（浅色深轨白钮 / 深色白轨深钮），关闭时保持高对比
        (props.checked ? "bg-primary-foreground" : "bg-foreground")
      }
    >
      <If when={props.children}>{props.children}</If>
    </BaseSwitch>
  );
}
