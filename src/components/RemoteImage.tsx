// 远程图片：经宿主媒体缓存下载到本地后显示；加载中显示占位，失败可点重试。
import type { ViewStyle } from "nsh";
import { effect, Image, Text, untracked, View } from "nsh";
import { ensureMedia, mediaEpoch, mediaKey, mediaStates, retryMedia } from "../store";
import { errorText } from "../format";
import { cx } from "../ui/tokens";
import { Icon, type IconName } from "../ui/Icon";

export interface RemoteImageProps {
  pluginId: string;
  src?: string | null;
  mode?: "cover" | "contain";
  /** 外层容器的类（尺寸、圆角、背景由调用方决定）。 */
  class?: string;
  /** 外层容器的内联样式（需要按宽度计算封面高度时使用）。 */
  style?: ViewStyle;
  placeholderIcon?: IconName;
  testID?: string;
  /** 失败时是否直接显示错误原因文本（详情页媒体用）。 */
  showErrorText?: boolean;
  /** 是否禁用点按（图片本身无点击动作时，让外层接收点击）。 */
  passive?: boolean;
}

export function RemoteImage(props: RemoteImageProps) {
  const url = () => props.src ?? null;
  const key = () => {
    const u = url();
    return u ? mediaKey(props.pluginId, u) : "";
  };
  const entry = () => {
    const k = key();
    return k ? mediaStates()[k] : undefined;
  };
  const readyPath = () => {
    const e = entry();
    return e && e.status === "ready" ? (e.path ?? null) : null;
  };
  const failed = () => {
    const e = entry();
    return e ? e.status === "error" : false;
  };

  effect(() => {
    mediaEpoch();
    const u = url();
    const id = props.pluginId;
    if (!u) return;
    const k = mediaKey(id, u);
    const cur = untracked(() => mediaStates()[k]);
    if (!cur || cur.status === "error") {
      void ensureMedia(id, u);
    }
  });

  return (
    <View class={cx("relative overflow-hidden bg-muted flex flex-col items-center justify-center", props.class)} style={props.style}>
      {() => {
        const path = readyPath();
        if (path) {
          return (
            <Image
              src={path}
              class="flex-1 w-full"
              style={{ objectFit: props.mode ?? "cover" }}
              testID={props.testID}
            />
          );
        }
        if (failed()) {
          const err = entry()?.error;
          if (props.showErrorText && err) {
            return (
              <View class="flex flex-col items-center gap-2 p-4">
                <Icon name="image" size={24} tone="muted" />
                <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 2 }}>
                  {errorText(err)}
                </Text>
                <View class="rounded-md border border-border bg-background px-3 py-1" onPress={() => retryMedia(props.pluginId, url() ?? "")} role="button" focusable>
                  <Text class="text-xs text-foreground">重试</Text>
                </View>
              </View>
            );
          }
          return (
            <View class="flex flex-col items-center gap-1.5">
              <Icon name="image" size={22} tone="muted" />
              <View class="rounded-md border border-border bg-background px-2.5 py-1" onPress={() => retryMedia(props.pluginId, url() ?? "")} role="button" accessibilityLabel="重试加载图片" focusable>
                <Text class="text-xs text-foreground">重试</Text>
              </View>
            </View>
          );
        }
        return (
          <View class="flex flex-col items-center gap-2">
            <Icon name={props.placeholderIcon ?? "image"} size={24} tone="muted" />
            {() => {
              const e = entry();
              if (url() && e && e.status === "loading" && props.passive) {
                return <Text class="text-xs text-muted-foreground">加载中…</Text>;
              }
              return null;
            }}
          </View>
        );
      }}
    </View>
  );
}
