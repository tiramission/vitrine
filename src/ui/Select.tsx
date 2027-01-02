// 下拉选择（流光 Luma）：包装 nsh/base Select，统一 10px 圆角触发器与弹层外观。
import { Text, View } from "nsh";
import { Select as BaseSelect, type SelectItem } from "nsh/base";
import { Icon } from "./Icon";
import { cx, RADIUS } from "./tokens";
import { motionClass } from "./motion";
import { pick, isTouch } from "./responsive";

export function Select(props: {
  value: string | null;
  items: SelectItem[];
  onChange: (value: string | null) => void;
  placeholder?: string;
  accessibilityLabel: string;
  disabled?: boolean;
  searchable?: boolean;
  class?: string;
  testID?: string;
}) {
  const title = () => {
    const v = props.value;
    if (v == null) return null;
    const found = props.items.find((it) => it.value === v);
    return found ? found.title : null;
  };
  return (
    <BaseSelect
      value={props.value}
      items={props.items}
      onChange={({ value }) => props.onChange(value)}
      disabled={props.disabled}
      searchable={props.searchable}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      class={cx("min-w-0", props.class ?? "min-w-36")}
      popupClass={cx("border border-border bg-popover p-1.5 shadow-lg", RADIUS.control)}
      itemClass={cx(
        "px-3 text-popover-foreground focus:bg-accent selected:bg-accent",
        pick("text-sm", "text-[14px]"),
        pick("py-2", "py-2.5"),
        "rounded-[7px]",
      )}
      trigger={
        <View
          class={cx(
            "flex-row items-center justify-between gap-2 px-3 border border-border bg-card",
            pick("h-9", "h-10"),
            RADIUS.control,
            motionClass("instant", "colors"),
            "hover:bg-accent",
            props.disabled ? "opacity-50" : "",
          )}
        >
          <Text
            class={cx(title() ? "text-foreground font-medium" : "text-muted-foreground", pick("text-sm", "text-[14px]"))}
            style={{ numberOfLines: 1 }}
          >
            {title() ?? props.placeholder ?? "请选择"}
          </Text>
          <Icon name="chevron-down" size={isTouch() ? 16 : 15} tone="muted" />
        </View>
      }
    />
  );
}
