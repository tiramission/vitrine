// 加载指示器：用 NSH 原生 motion 持续旋转（`spin` 循环，自动尊重“减少动态效果”）。
import { createMotion, View } from "nsh";
import { Icon } from "./Icon";
import { cx, type Tone } from "./tokens";

export function Spinner(props: { size?: number; tone?: Tone; class?: string }) {
  const spin = createMotion({ enter: "spin" });
  const size = () => props.size ?? 16;
  return (
    <View
      class={cx("items-center justify-center shrink-0", props.class)}
      style={{ width: size(), height: size(), ...spin.style }}
      testID="spinner"
    >
      <Icon name="loader-circle" size={size()} tone={props.tone ?? "muted"} />
    </View>
  );
}
