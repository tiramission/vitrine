// 视频播放器：经宿主媒体缓存把视频落到本地文件，用 nsh 的 Video 播放，自绘控制条
// （播放/暂停、进度拖拽、时间、音量/静音、缓冲与错误重试）。
// Prism 风格：深色舞台 + 居中的播放/缓冲反馈 + 底部一体式控制条；Android 优先 FilesProvider 的
// content:// URI，失败时自动回退 file://；播放长时间不启动会转为超时错误，避免永久停在「缓冲中…」。
import { cleanup, effect, platform, signal, Text, untracked, Video, View } from "nsh";
import type { VideoRef } from "nsh";
import { ensureMedia, mediaEpoch, mediaKey, mediaStates, retryMedia } from "../store";
import { errorText, formatDuration, playableMediaSrc } from "../format";
import { videoErrorText } from "../media-path";
import { Icon, type IconName } from "../ui/Icon";
import { Button } from "../ui/Button";
import { Slider } from "../ui/Slider";
import { Spinner } from "../ui/Feedback";
import { cx, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isTouch } from "../ui/responsive";

/** 点击播放后长时间没有进度时转为超时错误，防止界面永久停在「缓冲中…」。 */
const PLAY_START_TIMEOUT_MS = 15000;

function CtrlButton(props: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID?: string;
  large?: boolean;
  primary?: boolean;
}) {
  return (
    <View
      class={cx(
        "items-center justify-center rounded-full shrink-0",
        motionClass("fast", "transform"),
        props.large ? (isTouch() ? "size-12" : "size-10") : isTouch() ? "size-11" : "size-8",
        props.primary
          ? "bg-primary shadow-sm hover:bg-primary/90 active:scale-95"
          : "hover:bg-on-media/15 active:bg-on-media/25 active:scale-95",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon
        name={props.icon}
        size={isTouch() ? (props.large ? 24 : 20) : props.large ? 20 : 17}
        tone={props.primary ? "primaryFg" : "onMedia"}
      />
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
  let lastResetKey = "";

  const playing = signal(false);
  const currentMs = signal(0);
  const durationMs = signal(0);
  const volume = signal(1);
  const muted = signal(false);
  const buffering = signal(false);
  const loadState = signal<"loading" | "ready" | "error">("loading");
  const errMsg = signal("");
  const seekDraft = signal<number | null>(null);
  /** Android 上 content:// 播放失败后是否已回退到 file://。 */
  const usingFallback = signal(false);
  /** 重试播放时递增，用于重建 Video 元素让宿主重新 prepare（无需重新下载缓存）。 */
  const playbackAttempt = signal(0);
  const tid = () => props.testID ?? "video";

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

  // 切换视频、缓存路径首次就绪或重试拿到新文件时复位播放状态；海报或旁路缓存更新不触发。
  effect(() => {
    const key = `${props.pluginId}\n${props.url}\n${localPath() ?? ""}`;
    if (key === lastResetKey) return;
    lastResetKey = key;
    untracked(() => {
      usingFallback.set(false);
      playbackAttempt.set(0);
      playing.set(false);
      currentMs.set(0);
      durationMs.set(0);
      seekDraft.set(null);
      buffering.set(false);
      loadState.set("loading");
      errMsg.set("");
    });
  });

  // 点击播放后若时长与进度一直为 0，说明播放器没有真正启动：转为超时错误并给出重试。
  effect(() => {
    const active = playing();
    const state = loadState();
    const pos = currentMs();
    if (!active || state === "error" || pos > 0) return;
    const timer = setTimeout(() => {
      untracked(() => {
        if (playing() && loadState() !== "error" && currentMs() === 0) {
          loadState.set("error");
          errMsg.set("播放超时");
          buffering.set(false);
          playing.set(false);
        }
      });
    }, PLAY_START_TIMEOUT_MS);
    cleanup(() => clearTimeout(timer));
  });

  const totalDuration = () =>
    durationMs() > 0 ? durationMs() : props.fallbackDurationMs && props.fallbackDurationMs > 0 ? props.fallbackDurationMs : 0;
  const sliderValue = () => seekDraft() ?? Math.min(currentMs(), totalDuration());
  const hasPath = () => localPath() !== null;
  const videoSrc = () => {
    const p = localPath();
    if (!p) return "";
    return playableMediaSrc(p, usingFallback() ? "file" : "content");
  };

  const togglePlay = () => {
    if (loadState() === "error") return;
    if (playing()) {
      playing.set(false);
      buffering.set(false);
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

  const retryPlayback = () => {
    loadState.set("loading");
    errMsg.set("");
    buffering.set(false);
    playing.set(false);
    currentMs.set(0);
    seekDraft.set(null);
    if (localPath()) {
      usingFallback.set(false);
      playbackAttempt.update((n) => n + 1);
    } else {
      retryMedia(props.pluginId, props.url);
    }
  };

  return (
    <View
      class={cx("relative overflow-hidden bg-viewer flex flex-col", RADIUS.card, props.class)}
      testID={props.testID ?? "video-player"}
    >
      <View class="relative flex-1 min-h-0 w-full">
        <View
          class="absolute inset-0 w-full h-full"
          role="button"
          accessibilityLabel={playing() ? "暂停视频" : "播放视频"}
          onPress={togglePlay}
        >
          {/* 本地缓存就绪后挂载播放器；路径保持稳定，海报或相邻缓存更新不会重建 Video。 */}
          <If when={hasPath()}>
            <Each of={[playbackAttempt()]} key={(n) => n}>
              {() => (
                <Video
                  ref={(r: VideoRef | null) => {
                    videoRef = r;
                  }}
                  src={videoSrc()}
                  poster={posterPath() ?? undefined}
                  paused={!playing()}
                  muted={muted()}
                  volume={volume()}
                  controls={false}
                  progressUpdateInterval={200}
                  class="w-full h-full"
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
                    const ms = Math.round(e.currentTime * 1000);
                    if (ms > 0) {
                      if (loadState() === "loading") loadState.set("ready");
                      if (buffering()) buffering.set(false);
                    }
                    if (seekDraft() === null) currentMs.set(ms);
                    if (Number.isFinite(e.duration) && e.duration > 0 && durationMs() === 0) {
                      durationMs.set(Math.round(e.duration * 1000));
                    }
                  }}
                  onBuffer={(e) => buffering.set(e.isBuffering)}
                  onError={(e) => {
                    // Android 部分机型不接受 file:// 或 content:// 之一：先自动换另一种 URI 重试一次。
                    if (platform.os === "android" && localPath() && !usingFallback()) {
                      usingFallback.set(true);
                      loadState.set("loading");
                      errMsg.set("");
                      buffering.set(false);
                      return;
                    }
                    loadState.set("error");
                    errMsg.set(e.message || "视频解码或播放失败");
                    buffering.set(false);
                    playing.set(false);
                  }}
                  onEnd={() => {
                    playing.set(false);
                    buffering.set(false);
                    currentMs.set(totalDuration());
                  }}
                />
              )}
            </Each>
          </If>

          {/* 还没有本地缓存文件：显示缓存进度或缓存失败原因。 */}
          <If when={!hasPath()}>
            {() => {
              const err = mediaError();
              if (err) {
                return (
                  <View class="absolute inset-0 items-center justify-center gap-3 p-5" testID={`${tid()}-cache-error`}>
                    <View class="size-11 rounded-full bg-on-media/10 items-center justify-center">
                      <Icon name="circle-alert" size={22} tone="onMedia" />
                    </View>
                    <Text
                      class={isTouch() ? "text-[13px] text-on-media text-center" : "text-xs text-on-media text-center"}
                      style={{ numberOfLines: 3, lineHeight: 20 }}
                    >
                      {errorText(err)}
                    </Text>
                    <Button
                      label="重试"
                      variant="plate"
                      size="sm"
                      icon="rotate-ccw"
                      onPress={() => retryMedia(props.pluginId, props.url)}
                    />
                  </View>
                );
              }
              return (
                <View class="absolute inset-0 items-center justify-center gap-2.5 p-5" testID={`${tid()}-preparing`}>
                  <Spinner size={24} tone="onMedia" />
                  <Text class={isTouch() ? "text-[13px] font-medium text-on-media" : "text-xs font-medium text-on-media"}>
                    正在准备视频…
                  </Text>
                  <Text class="text-[11px] text-on-media/70">首次播放会先缓存到本地</Text>
                </View>
              );
            }}
          </If>

          {/* 点击播放后、首帧或进度出现前的居中缓冲反馈。 */}
          <If when={hasPath() && playing() && (loadState() === "loading" || buffering())}>
            <View
              class="absolute inset-0 items-center justify-center"
              style={{ pointerEvents: "none" }}
              testID={`${tid()}-buffering`}
            >
              <View class="flex-row items-center gap-2 px-4 h-10 rounded-full bg-viewer/80 border border-on-media/10">
                <Spinner size={16} tone="onMedia" />
                <Text class="text-[13px] font-medium text-on-media">缓冲中…</Text>
              </View>
            </View>
          </If>

          {/* 暂停时的居中播放按钮：点击舞台任意位置都能播放。 */}
          <If when={hasPath() && !playing() && loadState() !== "error"}>
            <View
              class="absolute inset-0 items-center justify-center"
              style={{ pointerEvents: "none" }}
              testID={`${tid()}-play-cue`}
            >
              <View
                class={cx(
                  "items-center justify-center rounded-full bg-primary shadow-lg",
                  isTouch() ? "size-16" : "size-14",
                )}
              >
                <Icon name="play" size={isTouch() ? 28 : 24} tone="primaryFg" />
              </View>
            </View>
          </If>
        </View>

        {/* 播放失败覆盖层：友好原因 + 重试播放（无需重新缓存）。 */}
        <If when={loadState() === "error"}>
          <View class="absolute inset-0 z-10 items-center justify-center gap-3 p-5 bg-viewer/90" testID={`${tid()}-error`}>
            <View class="size-11 rounded-full bg-on-media/10 items-center justify-center">
              <Icon name="triangle-alert" size={22} tone="onMedia" />
            </View>
            <Text class={isTouch() ? "text-[15px] font-bold text-on-media" : "text-sm font-bold text-on-media"}>
              无法播放这个视频
            </Text>
            <Text
              class={isTouch() ? "text-[13px] text-on-media/80 text-center" : "text-xs text-on-media/80 text-center"}
              style={{ numberOfLines: 3, lineHeight: 19 }}
            >
              {videoErrorText(errMsg())}
            </Text>
            <Button
              label="重试播放"
              variant="plate"
              size="sm"
              icon="rotate-ccw"
              onPress={retryPlayback}
              testID={`${tid()}-retry`}
            />
          </View>
        </If>
      </View>

      <View
        class={cx(
          "flex-row items-center border-t border-on-media/10 bg-viewer/95 shrink-0",
          isTouch() ? "gap-1.5 px-2.5 h-14" : "gap-2.5 px-3.5 h-12",
        )}
      >
        <CtrlButton
          icon={playing() ? "pause" : "play"}
          label={playing() ? "暂停" : "播放"}
          onPress={togglePlay}
          large
          primary
          testID={`${tid()}-play`}
        />
        <Text
          class={cx("text-on-media shrink-0", isTouch() ? "text-xs w-[92px]" : "text-[11px] w-24")}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {`${formatDuration(sliderValue())} / ${formatDuration(totalDuration())}`}
        </Text>
        <Slider
          tone="media"
          value={sliderValue()}
          min={0}
          max={Math.max(1, totalDuration())}
          step={50}
          accessibilityLabel="播放进度"
          disabled={totalDuration() <= 0 || loadState() === "error"}
          class="flex-1 min-w-0"
          onChange={(v) => seekDraft.set(v)}
          onChangeEnd={(v) => {
            seekDraft.set(null);
            seekTo(v);
          }}
          testID={`${tid()}-seek`}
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
          testID={`${tid()}-mute`}
        />
        {/* 移动端由系统音量键控制响度，控制条只保留静音切换与进度，避免挤占拖动区域。 */}
        <If when={!isTouch()}>
          <Slider
            tone="media"
            value={muted() ? 0 : volume()}
            min={0}
            max={1}
            step={0.05}
            accessibilityLabel="音量"
            class="w-16 shrink-0"
            onChange={(v) => {
              volume.set(v);
              muted.set(v <= 0);
            }}
            testID={`${tid()}-volume`}
          />
        </If>
      </View>
    </View>
  );
}
