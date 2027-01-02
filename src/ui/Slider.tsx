// 滑块与进度条（流光 Luma）：电光蓝进度，包装 nsh/base Slider、Progress。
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
  /** 所在表面：默认浅色表面；`media` 用于深色视频/灯箱（半透明轨道 + 白色滑块）。 */
  tone?: "default" | "media";
}) {
  const media = () => props.tone === "media";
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
      indicatorClass={media() ? "h-1 rounded-full bg-on-media/25" : "h-1.5 rounded-full bg-muted"}
      rangeClass={media() ? "rounded-full bg-on-media" : "rounded-full bg-primary"}
      thumbClass={
        media()
          ? "size-3.5 rounded-full bg-on-media group-hover:scale-110 transition-transform"
          : "size-4 rounded-full bg-card border-2 border-primary group-hover:scale-110 transition-transform"
      }
    />
  );
}

export function Progress(props: {
  value: number;
  accessibilityLabel?: string;
  thin?: boolean;
  class?: string;
}) {
  const h = props.thin ? "h-[3px]" : "h-1.5";
  return (
    <BaseProgress
      value={props.value}
      accessibilityLabel={props.accessibilityLabel}
      class={cx(h, props.class)}
      trackClass={cx(h, "rounded-full bg-secondary overflow-hidden")}
      indicatorClass={cx(h, "rounded-full bg-primary transition-all duration-300 ease-out")}
    />
  );
}
