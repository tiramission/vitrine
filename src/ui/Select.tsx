// 下拉选择：包装 nsh/base Select，统一触发器与弹层外观。
import { Text, View } from "nsh";
import { Select as BaseSelect, type SelectItem } from "nsh/base";
import { Icon } from "./Icon";
import { cx, RADIUS } from "./tokens";
import { motionClass } from "./motion";
import { pick } from "./responsive";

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
      class={cx("min-w-36", props.class)}
      popupClass={cx("border border-border bg-popover p-1 shadow-lg", RADIUS.control)}
      itemClass={cx(
        "px-2.5 text-sm text-popover-foreground focus:bg-accent selected:bg-accent",
        pick("py-2", "py-3"),
        RADIUS.control,
      )}
      trigger={
        <View
          class={cx(
            "flex-row items-center justify-between gap-2 px-3 border border-input bg-card",
            pick("h-9", "h-11"),
            RADIUS.control,
            motionClass("instant", "colors"),
            "hover:bg-accent",
            props.disabled ? "opacity-50" : "",
          )}
        >
          <Text class={title() ? "text-sm text-foreground" : "text-sm text-muted-foreground"} style={{ numberOfLines: 1 }}>
            {title() ?? props.placeholder ?? "请选择"}
          </Text>
          <Icon name="chevron-down" size={14} tone="muted" />
        </View>
      }
    />
  );
}
