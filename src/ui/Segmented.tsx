// 分段选择（流光 Luma）：10px 圆角分段，包装 nsh/base ToggleGroup + Toggle。
import { Text } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { cx, RADIUS } from "./tokens";
import { motionClass } from "./motion";
import { pick, isTouch } from "./responsive";

export interface SegmentedOption {
  value: string;
  label: string;
  icon?: IconName;
}

export function Segmented(props: {
  value: string;
  options: SegmentedOption[];
  onChange: (value: string) => void;
  accessibilityLabel: string;
  disabled?: boolean;
  class?: string;
  /** 每个选项的测试 id 前缀。 */
  testID?: string;
}) {
  return (
    <ToggleGroup
      class={cx("flex-row bg-secondary p-0.5", RADIUS.control, props.class)}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
    >
      <Each of={props.options} key={(o) => o.value}>
        {(opt) => {
          const pressed = () => props.value === opt().value;
          return (
            <Toggle
              pressed={pressed()}
              onChange={() => props.onChange(opt().value)}
              accessibilityLabel={opt().label}
              testID={props.testID ? `${props.testID}-${opt().value}` : undefined}
              class={cx(
                "grow flex-row items-center justify-center gap-1.5 rounded-[7px] hover:bg-card/60 aria-pressed:bg-card",
                pick("h-7 px-2.5", "h-9 px-2.5"),
                motionClass("instant", "colors"),
              )}
            >
              <If when={opt().icon}>
                <Icon
                  name={opt().icon as IconName}
                  size={isTouch() ? 15 : 14}
                  tone={pressed() ? "foreground" : "muted"}
                />
              </If>
              <Text
                class={cx(
                  "group-aria-pressed:font-semibold",
                  pick("text-xs", "text-[13px]"),
                  pressed() ? "text-foreground font-semibold" : "text-muted-foreground",
                )}
              >
                {opt().label}
              </Text>
            </Toggle>
          );
        }}
      </Each>
    </ToggleGroup>
  );
}
