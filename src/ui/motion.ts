// 动效令牌（毫秒）与类名助手。所有过渡在“减少动态效果”下退化为无过渡。
import { reduceMotion } from "nsh";

export const DURATION = {
  instant: 120,
  fast: 180,
  base: 240,
  slow: 360,
  slower: 500,
} as const;

export type MotionSpeed = keyof typeof DURATION;

const SPEED_CLASS: Record<MotionSpeed, string> = {
  instant: "duration-[120ms]",
  fast: "duration-[180ms]",
  base: "duration-[240ms]",
  slow: "duration-[360ms]",
  slower: "duration-[500ms]",
};

/** 过渡类名（在组件里调用，会跟随 reduceMotion）。 */
export function motionClass(speed: MotionSpeed = "fast", kind: "all" | "colors" | "transform" | "opacity" = "all"): string {
  if (reduceMotion()) return "transition-none";
  const prop = kind === "all" ? "transition-all" : kind === "colors" ? "transition-colors" : kind === "transform" ? "transition-transform" : "transition-opacity";
  return `${prop} ${SPEED_CLASS[speed]} ease-out`;
}

