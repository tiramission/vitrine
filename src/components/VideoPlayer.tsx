// 视频播放器：HLS / DASH 流媒体在所有平台都直接远端播放（宿主不能把清单当普通文件缓存）；
// Android 的 HTTP(S) 视频也优先远端直连，失败再回退宿主缓存的本地文件（content:// → file://）；
// 桌面普通 HTTP(S) 视频优先本地缓存，缓存失败或本地播放失败时回退远端直连。
// 自绘控制条：播放/暂停、进度拖拽、时间、静音/音量、缓冲与错误重试；失败时可用浏览器打开。
import { cleanup, effect, platform, signal, Text, untracked, Video, View } from "nsh";
import type { VideoRef } from "nsh";
import { ensureMedia, mediaEpoch, mediaKey, mediaStates, retryMedia } from "../store";
import { errorText, formatDuration, playableMediaSrc } from "../format";
import {
  initialPlaybackMode,
  isRemoteHttpUrl,
  isStreamingVideoUrl,
  nextPlaybackFallback,
  videoErrorText,
  type PlaybackSourceMode,
} from "../media-path";
import { openExternal } from "../store";
import { Icon, type IconName } from "../ui/Icon";
import { Button } from "../ui/Button";
import { Slider } from "../ui/Slider";
import { Spinner } from "../ui/Feedback";
import { cx, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isTouch } from "../ui/responsive";

/** 点击播放后长时间没有进度时转为超时错误，防止界面永久停在「缓冲中…」。 */
const PLAY_START_TIMEOUT_MS = 20000;

type SourceMode = PlaybackSourceMode;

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
        "items-center justify-center shrink-0 rounded-full",
        motionClass("fast", "transform"),
        props.large ? (isTouch() ? "size-11" : "size-8") : isTouch() ? "size-10" : "size-8",
        props.primary
          ? "bg-primary hover:bg-primary/90 active:scale-95"
          : "hover:bg-on-media/15 active:bg-on-media/20 active:scale-95",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      testID={props.testID}
      onPress={() => props.onPress()}
    >
      <Icon
        name={props.icon}
        size={isTouch() ? (props.large ? 20 : 18) : props.large ? 15 : 16}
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
  /** 当前是否处于查看器全屏模式（由外层控制布局，播放器只切换按钮状态与圆角）。 */
  fullscreen?: () => boolean;
  onToggleFullscreen?: () => void;
}) {
  let videoRef: VideoRef | null = null;
  let lastResetKey = "";

  const initialMode = (): SourceMode => initialPlaybackMode(platform.os, props.url);

  const playing = signal(false);
  const currentMs = signal(0);
  const durationMs = signal(0);
  const volume = signal(1);
  const muted = signal(false);
  const buffering = signal(false);
  const loadState = signal<"loading" | "ready" | "error">("loading");
  const errMsg = signal("");
  const seekDraft = signal<number | null>(null);
  /** 当前播放源：远端直连、本地 content:// 或本地 file://。 */
  const sourceMode = signal<SourceMode>(initialMode());
  /** 已经尝试过的播放源，避免失败回退时在两种来源之间循环。 */
  const attemptedModes = signal<SourceMode[]>([initialMode()]);
  /** 重试播放时递增，用于重建 Video 元素让宿主重新 prepare。 */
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

  // 需要本地文件时再向宿主请求缓存（远端直连时跳过视频下载，只缓存海报）。
  effect(() => {
    mediaEpoch();
    const mode = sourceMode();
    const id = props.pluginId;
    const u = props.url;
    const p = props.poster ?? null;
    untracked(() => {
      if (mode !== "remote") {
        const k = mediaKey(id, u);
        const cur = mediaStates()[k];
        if (!cur || cur.status === "error") void ensureMedia(id, u);
      }
      if (p) {
        const pk = mediaKey(id, p);
        const cur = mediaStates()[pk];
        if (!cur || cur.status === "error") void ensureMedia(id, p);
      }
    });
  });

  /** 切换到下一个播放源并复位当前播放状态。 */
  const switchSource = (mode: SourceMode) => {
    attemptedModes.update((tried) => (tried.includes(mode) ? tried : [...tried, mode]));
    sourceMode.set(mode);
    loadState.set("loading");
    errMsg.set("");
    buffering.set(false);
    playing.set(false);
    currentMs.set(0);
    seekDraft.set(null);
    playbackAttempt.update((n) => n + 1);
  };

  // 本地缓存失败（例如桌面端缓存超时 / 被拒绝）时按策略自动回退，例如桌面普通视频回退远端直连。
  effect(() => {
    const e = entry();
    const mode = sourceMode();
    if (!e || e.status !== "error" || mode === "remote") return;
    const next = nextPlaybackFallback(platform.os, props.url, mode, attemptedModes(), localPath() !== null);
    if (!next) return;
    untracked(() => switchSource(next));
  });

  // 切换视频时复位播放状态并重新选择初始播放源。
  effect(() => {
    const key = `${props.pluginId}\n${props.url}`;
    if (key === lastResetKey) return;
    lastResetKey = key;
    untracked(() => {
      const mode = initialMode();
      sourceMode.set(mode);
      attemptedModes.set([mode]);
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

  // 点击播放后若进度一直为 0，说明播放器没有真正启动：转为超时错误并给出重试。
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
  const isRemote = () => sourceMode() === "remote";
  const hasSource = () => isRemote() || localPath() !== null;
  const canOpenExternal = () => isRemoteHttpUrl(props.url);
  const videoSrc = () => {
    if (isRemote()) return props.url;
    const p = localPath();
    if (!p) return "";
    return playableMediaSrc(p, sourceMode() === "file" ? "file" : "content");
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
    const mode = initialMode();
    attemptedModes.set([mode]);
    loadState.set("loading");
    errMsg.set("");
    buffering.set(false);
    playing.set(false);
    currentMs.set(0);
    seekDraft.set(null);
    sourceMode.set(mode);
    if (mode === "remote" || localPath()) {
      playbackAttempt.update((n) => n + 1);
    } else {
      retryMedia(props.pluginId, props.url);
    }
  };

  const handleVideoError = (raw: string) => {
    const mode = sourceMode();
    // 按平台策略回退（Android 远端 → 缓存 → file://；桌面缓存播放失败 → 远端直连，且不循环）。
    const next = nextPlaybackFallback(platform.os, props.url, mode, attemptedModes(), localPath() !== null);
    if (next) {
      switchSource(next);
      return;
    }
    loadState.set("error");
    errMsg.set(raw || "视频解码或播放失败");
    buffering.set(false);
    playing.set(false);
  };

  return (
    <View
      class={cx(
        "relative overflow-hidden bg-viewer flex flex-col",
        props.fullscreen?.() ? "rounded-none" : RADIUS.card,
        props.class,
      )}
      testID={props.testID ?? "video-player"}
    >
      <View class="relative flex-1 min-h-0 w-full">
        <View
          class="absolute inset-0 w-full h-full"
          role="button"
          accessibilityLabel={playing() ? "暂停视频" : "播放视频"}
          onPress={togglePlay}
        >
          <If when={hasSource()}>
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
                  onError={(e) => handleVideoError(e.message || "")}
                  onEnd={() => {
                    playing.set(false);
                    buffering.set(false);
                    currentMs.set(totalDuration());
                  }}
                />
              )}
            </Each>
          </If>

          {/* 正在准备本地缓存（远端直连不显示此层）。 */}
          <If when={!hasSource()}>
            {() => {
              const err = mediaError();
              if (err) {
                return (
                  <View class="absolute inset-0 items-center justify-center gap-3 p-5" testID={`${tid()}-cache-error`}>
                    <Icon name="circle-alert" size={24} tone="onMedia" />
                    <Text
                      class={isTouch() ? "text-[13px] text-on-media text-center" : "text-xs text-on-media text-center"}
                      style={{ numberOfLines: 3, lineHeight: 20 }}
                    >
                      {errorText(err)}
                    </Text>
                    <View class="flex-row items-center gap-2">
                      <Button
                        label="重试"
                        variant="plate"
                        size="sm"
                        icon="rotate-ccw"
                        onPress={() => retryMedia(props.pluginId, props.url)}
                      />
                      <If when={canOpenExternal()}>
                        <Button
                          label="浏览器打开"
                          variant="plate"
                          size="sm"
                          icon="external-link"
                          onPress={() => void openExternal(props.url)}
                          testID={`${tid()}-open-external`}
                        />
                      </If>
                    </View>
                  </View>
                );
              }
              return (
                <View class="absolute inset-0 items-center justify-center gap-2.5 p-5" testID={`${tid()}-preparing`}>
                  <Spinner size={22} tone="onMedia" />
                  <Text class={isTouch() ? "text-[13px] font-medium text-on-media" : "text-xs font-medium text-on-media"}>
                    正在准备视频…
                  </Text>
                  <Text class="text-[11px] text-on-media/65">正在缓存到本地，以便离线播放</Text>
                </View>
              );
            }}
          </If>

          <If when={hasSource() && playing() && (loadState() === "loading" || buffering())}>
            <View
              class="absolute inset-0 items-center justify-center"
              style={{ pointerEvents: "none" }}
              testID={`${tid()}-buffering`}
            >
              <View class="flex-row items-center gap-2 px-3 h-9 rounded-[8px] bg-viewer/80">
                <Spinner size={14} tone="onMedia" />
                <Text class="text-xs font-medium text-on-media">缓冲中…</Text>
              </View>
            </View>
          </If>

          <If when={hasSource() && !playing() && loadState() !== "error"}>
            <View
              class="absolute inset-0 items-center justify-center"
              style={{ pointerEvents: "none" }}
              testID={`${tid()}-play-cue`}
            >
              <View
                class={cx(
                  "items-center justify-center rounded-full bg-primary",
                  isTouch() ? "size-14" : "size-12",
                )}
              >
                <Icon name="play" size={isTouch() ? 24 : 20} tone="primaryFg" />
              </View>
            </View>
          </If>
        </View>

        <If when={loadState() === "error"}>
          <View class="absolute inset-0 z-10 items-center justify-center gap-3 p-5 bg-viewer/95" testID={`${tid()}-error`}>
            <Icon name="triangle-alert" size={24} tone="onMedia" />
            <Text class={isTouch() ? "text-[15px] font-semibold text-on-media" : "text-sm font-semibold text-on-media"}>
              无法播放这个视频
            </Text>
            <Text
              class={isTouch() ? "text-[13px] text-on-media/75 text-center" : "text-xs text-on-media/75 text-center"}
              style={{ numberOfLines: 3, lineHeight: 19 }}
            >
              {videoErrorText(errMsg())}
            </Text>
            <If when={isStreamingVideoUrl(props.url)}>
              <Text class={isTouch() ? "text-xs text-on-media/65 text-center" : "text-[11px] text-on-media/65 text-center"} style={{ lineHeight: 17 }}>
                这是 HLS / DASH 流媒体地址，已尝试在线播放；能否解码取决于系统播放器支持，可在浏览器中打开查看。
              </Text>
            </If>
            <View class="flex-row items-center justify-center gap-2 flex-wrap">
              <Button
                label="重试播放"
                variant="plate"
                size="sm"
                icon="rotate-ccw"
                onPress={retryPlayback}
                testID={`${tid()}-retry`}
              />
              <If when={canOpenExternal()}>
                <Button
                  label="在浏览器中打开"
                  variant="plate"
                  size="sm"
                  icon="external-link"
                  onPress={() => void openExternal(props.url)}
                  testID={`${tid()}-open-external`}
                />
              </If>
            </View>
          </View>
        </If>
      </View>

      <View
        class={cx(
          "flex-row items-center bg-viewer shrink-0",
          isTouch() ? "gap-1.5 px-3 h-14" : "gap-2.5 px-3.5 h-12",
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
          class={cx("text-on-media/75 shrink-0", isTouch() ? "text-[11px] w-[88px]" : "text-[11px] w-[88px]")}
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
        <If when={!!props.onToggleFullscreen}>
          <CtrlButton
            icon={props.fullscreen?.() ? "minimize" : "maximize"}
            label={props.fullscreen?.() ? "退出全屏" : "全屏"}
            onPress={() => props.onToggleFullscreen?.()}
            testID={`${tid()}-fullscreen`}
          />
        </If>
        <If when={!isTouch()}>
          <Slider
            tone="media"
            value={muted() ? 0 : volume()}
            min={0}
            max={1}
            step={0.05}
            accessibilityLabel="音量"
            class="w-20 shrink-0"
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
