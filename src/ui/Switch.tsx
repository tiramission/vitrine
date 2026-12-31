// 开关：包装 nsh/base Switch。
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
          ? "w-12 rounded-full p-0.5 bg-muted transition-colors checked:bg-brass disabled:opacity-50"
          : "w-10 rounded-full p-0.5 bg-muted transition-colors checked:bg-brass disabled:opacity-50"
      }
      thumbClass={
        isTouch()
          ? "size-7 rounded-full bg-background shadow-sm transition-transform checked:translate-x-5"
          : "size-5 rounded-full bg-background shadow-sm transition-transform checked:translate-x-4"
      }
    >
      <If when={props.children}>{props.children}</If>
    </BaseSwitch>
  );
}
