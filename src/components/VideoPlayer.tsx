// 视频播放器：经宿主媒体缓存把视频落到本地文件，用 nsh 的 Video 播放，自绘控制条
// （播放/暂停、进度拖拽、时间、音量/静音、缓冲与错误重试）。
import { effect, signal, Text, untracked, Video, View } from "nsh";
import type { VideoRef } from "nsh";
import { ensureMedia, mediaEpoch, mediaKey, mediaStates, retryMedia } from "../store";
import { errorText, formatDuration, playableMediaSrc } from "../format";
import { videoErrorText } from "../media-path";
import { Icon, type IconName } from "../ui/Icon";
import { Button } from "../ui/Button";
import { Slider } from "../ui/Slider";
import { Spinner } from "../ui/Feedback";
import { cx, RADIUS } from "../ui/tokens";
import { isTouch } from "../ui/responsive";

function CtrlButton(props: { icon: IconName; label: string; onPress: () => void; testID?: string; large?: boolean }) {
  return (
    <View
      class={cx(
        "items-center justify-center rounded-full hover:opacity-80 active:opacity-60",
        isTouch() ? (props.large ? "size-12" : "size-11") : props.large ? "size-10" : "size-8",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon name={props.icon} size={isTouch() ? (props.large ? 24 : 20) : props.large ? 22 : 17} tone="onMedia" />
    </View>
  );
}

export function VideoPlayer(props: {
  pluginId: string;
  url: string;
  poster?: string | null;
  /** 插件清单给出的时长（毫秒）；原生播放器尚未报告时长时用它显示与拖动进度。 */
  fallbackDurationMs?: number | null;
  class?: string;
  testID?: string;
}) {
  let videoRef: VideoRef | null = null;

  const playing = signal(false);
  const currentMs = signal(0);
  const durationMs = signal(0);
  const volume = signal(1);
  const muted = signal(false);
  const buffering = signal(false);
  const loadState = signal<"loading" | "ready" | "error">("loading");
  const errMsg = signal("");
  const seekDraft = signal<number | null>(null);

  const urlKey = () => mediaKey(props.pluginId, props.url);
  const entry = () => {
    const m = mediaStates();
    return m[urlKey()];
  };
  const localPath = () => {
    const e = entry();
    return e && e.status === "ready" ? (e.path ?? null) : null;
  };
  const mediaError = () => {
    const e = entry();
    return e && e.status === "error" ? (e.error ?? { code: "internal", message: "媒体加载失败" }) : null;
  };
  const posterPath = () => {
    const p = props.poster;
    if (!p) return null;
    const e = mediaStates()[mediaKey(props.pluginId, p)];
    return e && e.status === "ready" ? (e.path ?? null) : null;
  };

  effect(() => {
    mediaEpoch();
    const id = props.pluginId;
    const u = props.url;
    const p = props.poster ?? null;
    const targets = p ? [u, p] : [u];
    for (const t of targets) {
      const k = mediaKey(id, t);
      const cur = untracked(() => mediaStates()[k]);
      if (!cur || cur.status === "error") {
        void ensureMedia(id, t);
      }
    }
  });

  // 视频文件就绪（或重试成功）后，把错误状态复位为加载中，等待 Video 的 onLoad。
  effect(() => {
    const p = localPath();
    if (!p) return;
    untracked(() => {
      if (loadState() === "error") {
        loadState.set("loading");
        errMsg.set("");
      }
    });
  });

  const totalDuration = () => (durationMs() > 0 ? durationMs() : props.fallbackDurationMs && props.fallbackDurationMs > 0 ? props.fallbackDurationMs : 0);
  const sliderValue = () => seekDraft() ?? Math.min(currentMs(), totalDuration());

  const togglePlay = () => {
    if (loadState() === "error") return;
    if (playing()) {
      playing.set(false);
      return;
    }
    if (totalDuration() > 0 && currentMs() >= totalDuration() - 60) {
      videoRef?.seek(0);
      currentMs.set(0);
    }
    playing.set(true);
  };

  const seekTo = (ms: number) => {
    const clamped = Math.max(0, Math.min(totalDuration(), ms));
    videoRef?.seek(clamped / 1000);
    currentMs.set(clamped);
  };

  return (
    <View
      class={cx("relative overflow-hidden bg-scrim flex flex-col", RADIUS.card, props.class)}
      testID={props.testID ?? "video-player"}
    >
      <View
        class="flex-1 w-full"
        role="button"
        accessibilityLabel={playing() ? "暂停视频" : "播放视频"}
        onPress={togglePlay}
      >
        {() => {
          const path = localPath();
          if (!path) {
            if (mediaError()) {
              const err = mediaError();
              return (
                <View class="flex-1 items-center justify-center gap-2 p-4">
                  <Icon name="circle-alert" size={26} tone="onMedia" />
                  <Text class={isTouch() ? "text-[13px] text-on-media text-center" : "text-xs text-on-media text-center"} style={{ numberOfLines: 2 }}>
                    {err ? errorText(err) : "媒体加载失败"}
                  </Text>
                  <Button
                    label="重试"
                    variant="outline"
                    size="sm"
                    icon="rotate-ccw"
                    onPress={() => retryMedia(props.pluginId, props.url)}
                  />
                </View>
              );
            }
            return (
              <View class="flex-1 items-center justify-center gap-2">
                <Spinner size={22} tone="onMedia" />
                <Text class={isTouch() ? "text-[13px] text-on-media" : "text-xs text-on-media"}>正在缓存视频…</Text>
              </View>
            );
          }
          return (
            <Video
              ref={(r: VideoRef | null) => {
                videoRef = r;
              }}
              src={playableMediaSrc(path)}
              poster={posterPath() ?? undefined}
              paused={!playing()}
              muted={muted()}
              volume={volume()}
              controls={false}
              progressUpdateInterval={200}
              class="flex-1 w-full"
              onLoadStart={() => {
                if (loadState() !== "error") loadState.set("loading");
              }}
              onLoad={(e) => {
                // nsh 的 Video 事件以秒报告时长/进度；本组件内部统一用毫秒。
                if (Number.isFinite(e.duration) && e.duration > 0) durationMs.set(Math.round(e.duration * 1000));
                loadState.set("ready");
                buffering.set(false);
              }}
              onProgress={(e) => {
                if (seekDraft() === null) currentMs.set(Math.round(e.currentTime * 1000));
                if (Number.isFinite(e.duration) && e.duration > 0 && durationMs() === 0) {
                  durationMs.set(Math.round(e.duration * 1000));
                }
              }}
              onBuffer={(e) => buffering.set(e.isBuffering)}
              onError={(e) => {
                loadState.set("error");
                errMsg.set(e.message || "视频解码或播放失败");
                playing.set(false);
              }}
              onEnd={() => {
                playing.set(false);
                currentMs.set(totalDuration());
              }}
            />
          );
        }}
      </View>

      {() => {
        if (loadState() === "error") {
          return (
            <View class="absolute inset-0 items-center justify-center gap-2 p-4 bg-scrim/80">
              <Icon name="triangle-alert" size={28} tone="onMedia" />
              <Text class={isTouch() ? "text-[13px] text-on-media text-center" : "text-xs text-on-media text-center"} style={{ numberOfLines: 3 }}>
                {videoErrorText(errMsg())}
              </Text>
              <Button
                label="重试"
                variant="outline"
                size="sm"
                icon="rotate-ccw"
                onPress={() => {
                  loadState.set("loading");
                  errMsg.set("");
                  retryMedia(props.pluginId, props.url);
                }}
                testID={`${props.testID ?? "video"}-retry`}
              />
            </View>
          );
        }
        if (buffering() && playing()) {
          return (
            <View class="absolute top-3 left-3 flex-row items-center gap-1.5 px-2 py-1 rounded-full bg-scrim/70">
              <Spinner size={12} tone="onMedia" />
              <Text class="text-[11px] text-on-media">缓冲中…</Text>
            </View>
          );
        }
        return null;
      }}

      <View
        class={cx(
          "flex-row items-center border-t border-border/30 shrink-0",
          isTouch() ? "gap-1.5 px-2 h-14" : "gap-2 px-2.5 h-11",
        )}
      >
        <CtrlButton
          icon={playing() ? "pause" : "play"}
          label={playing() ? "暂停" : "播放"}
          onPress={togglePlay}
          large={isTouch()}
          testID={`${props.testID ?? "video"}-play`}
        />
        <Text
          class={cx("text-on-media", isTouch() ? "text-xs w-[86px]" : "text-[11px] w-24")}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {`${formatDuration(sliderValue())} / ${formatDuration(totalDuration())}`}
        </Text>
        <Slider
          value={sliderValue()}
          min={0}
          max={Math.max(1, totalDuration())}
          step={50}
          accessibilityLabel="播放进度"
          disabled={totalDuration() <= 0 || loadState() === "error"}
          class="flex-1"
          onChange={(v) => seekDraft.set(v)}
          onChangeEnd={(v) => {
            seekDraft.set(null);
            seekTo(v);
          }}
          testID={`${props.testID ?? "video"}-seek`}
        />
        <CtrlButton
          icon={muted() || volume() <= 0 ? "volume-x" : "volume-2"}
          label={muted() || volume() <= 0 ? "取消静音" : "静音"}
          onPress={() => {
            if (muted() || volume() <= 0) {
              muted.set(false);
              if (volume() <= 0) volume.set(1);
            } else {
              muted.set(true);
            }
          }}
          testID={`${props.testID ?? "video"}-mute`}
        />
        {/* 移动端由系统音量键控制响度，控制条只保留静音切换与进度，避免挤占拖动区域。 */}
        <If when={!isTouch()}>
          <Slider
            value={muted() ? 0 : volume()}
            min={0}
            max={1}
            step={0.05}
            accessibilityLabel="音量"
            class="w-16"
            onChange={(v) => {
              volume.set(v);
              muted.set(v <= 0);
            }}
            testID={`${props.testID ?? "video"}-volume`}
          />
        </If>
      </View>
    </View>
  );
}
