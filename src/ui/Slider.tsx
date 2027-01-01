// 滑块与进度条（Prism）：钴蓝进度，包装 nsh/base Slider、Progress。
import { Progress as BaseProgress, Slider as BaseSlider } from "nsh/base";
import { cx } from "./tokens";

export function Slider(props: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  accessibilityLabel: string;
  disabled?: boolean;
  class?: string;
  testID?: string;
}) {
  return (
    <BaseSlider
      value={props.value}
      min={props.min}
      max={props.max}
      step={props.step ?? 1}
      onChange={({ value }) => {
        if (typeof value === "number") props.onChange(value);
      }}
      onChangeEnd={({ value }) => {
        if (typeof value === "number") props.onChangeEnd?.(value);
      }}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      class={cx("h-6 justify-center", props.class)}
      trackClass="h-6 justify-center group"
      indicatorClass="h-1.5 rounded-full bg-muted"
      rangeClass="rounded-full bg-primary"
      thumbClass="size-4 rounded-full bg-plate border-2 border-primary shadow-sm group-hover:scale-110 transition-transform"
    />
  );
}

export function Progress(props: {
  value: number;
  accessibilityLabel?: string;
  class?: string;
}) {
  return (
    <BaseProgress
      value={props.value}
      accessibilityLabel={props.accessibilityLabel}
      class={cx("h-1.5", props.class)}
      trackClass="h-1.5 rounded-full bg-secondary overflow-hidden"
      indicatorClass="h-1.5 rounded-full bg-primary transition-all duration-300 ease-out"
    />
  );
}
