// 分段选择（Prism）：胶囊分段，包装 nsh/base ToggleGroup + Toggle。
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
      class={cx("flex-row bg-secondary/80 p-1", RADIUS.pill, props.class)}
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
                "grow flex-row items-center justify-center gap-1.5 rounded-full hover:bg-card/70 aria-pressed:bg-card aria-pressed:shadow-sm",
                pick("h-7 px-2.5", "h-11 px-3"),
                motionClass("instant", "colors"),
              )}
            >
              <If when={opt().icon}>
                <Icon
                  name={opt().icon as IconName}
                  size={isTouch() ? 16 : 14}
                  tone={pressed() ? "primary" : "muted"}
                />
              </If>
              <Text
                class={cx(
                  "group-aria-pressed:font-semibold",
                  pick("text-xs", "text-[14px]"),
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
