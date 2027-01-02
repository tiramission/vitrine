// 桌面窗口控制按钮（全局自绘）：nsh.json 设置 titleBar.controls = "app" 后由应用绘制，系统不再叠加 caption。
// 每个按钮用 desktop={{ windowControl }} 交给平台命中测试与执行（Windows 11 最大化吸附布局仍可用）。
import { View } from "nsh";
import { Icon, type IconName } from "../ui/Icon";
import { cx, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";

export type WindowControlsTone = "default" | "media";

function WindowButton(props: {
  control: "minimize" | "maximize" | "close";
  icon: IconName;
  label: string;
  testID: string;
  tone: WindowControlsTone;
  compact?: boolean;
}) {
  const media = () => props.tone === "media";
  return (
    <View
      class={cx(
        "items-center justify-center",
        RADIUS.control,
        motionClass("instant", "colors"),
        media()
          ? "bg-transparent hover:bg-on-media/15 active:bg-on-media/20"
          : "bg-transparent hover:bg-accent active:bg-accent/80",
        props.control === "close" && (media() ? "hover:bg-destructive/45" : "hover:bg-destructive/15"),
      )}
      style={{ width: props.compact ? 30 : 36, height: 30 }}
      desktop={{ windowDrag: false, windowControl: props.control }}
      accessibilityLabel={props.label}
      testID={props.testID}
    >
      <Icon
        name={props.icon}
        size={props.compact ? 12 : 13}
        tone={media() ? "onMedia" : "foreground"}
      />
    </View>
  );
}

/** 桌面窗口右上角的最小化 / 最大化 / 关闭按钮组；Android / iOS 不渲染。 */
export function WindowControls(props: {
  tone?: WindowControlsTone;
  compact?: boolean;
  testIDPrefix?: string;
}) {
  const prefix = () => props.testIDPrefix ?? "window";
  const tone = () => props.tone ?? "default";
  return (
    <View class="flex-row items-center shrink-0" style={{ gap: 2 }} testID={`${prefix()}-controls`}>
      <WindowButton
        control="minimize"
        icon="minus"
        label="最小化"
        testID={`${prefix()}-minimize`}
        tone={tone()}
        compact={props.compact}
      />
      <WindowButton
        control="maximize"
        icon="square"
        label="最大化或还原"
        testID={`${prefix()}-maximize`}
        tone={tone()}
        compact={props.compact}
      />
      <WindowButton
        control="close"
        icon="x"
        label="关闭"
        testID={`${prefix()}-close`}
        tone={tone()}
        compact={props.compact}
      />
    </View>
  );
}
