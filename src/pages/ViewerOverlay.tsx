// 灯箱查看器（覆盖全窗口）：图片缩放/平移、视频播放、前后切换、下载当前媒体；Esc 关闭、←/→ 切换。
import { effect, Image, keymap, signal, Text, untracked, View, windowSize } from "nsh";
import { clamp, errorText } from "../format";
import {
  closeViewer,
  ensureMedia,
  mediaEpoch,
  mediaKey,
  mediaStates,
  queueSingle,
  retryMedia,
  viewerMove,
  viewerState,
} from "../store";
import type { MediaItem } from "../types";
import { VideoPlayer } from "../components/VideoPlayer";
import { Icon, type IconName } from "../ui/Icon";
import { Spinner } from "../ui/Feedback";
import { cx, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;

function MediaButton(props: {
  icon?: IconName;
  text?: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  class?: string;
}) {
  return (
    <View
      class={cx(
        "flex-row items-center justify-center gap-1.5 h-8 px-2.5 rounded-(--radius)",
        motionClass("instant", "opacity"),
        "hover:opacity-80 active:opacity-60",
        props.disabled ? "opacity-30" : "",
        props.class,
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) props.onPress();
      }}
    >
      <If when={props.icon}>
        <Icon name={props.icon as IconName} size={17} tone="onMedia" />
      </If>
      <If when={props.text}>
        <Text class="text-xs font-medium text-on-media">{props.text ?? ""}</Text>
      </If>
    </View>
  );
}

export function ViewerOverlay() {
  const natural = signal<{ w: number; h: number } | null>(null);
  const zoomMode = signal<"fit" | "manual">("fit");
  const manualZoom = signal(1);
  const panX = signal(0);
  const panY = signal(0);
  const imageFailed = signal(false);

  const pluginId = () => viewerState()?.pluginId ?? "";
  const items = () => viewerState()?.items ?? [];
  const index = () => viewerState()?.index ?? 0;
  const current = (): MediaItem | null => {
    const v = viewerState();
    if (!v) return null;
    return v.items[v.index] ?? null;
  };
  const currentKey = () => {
    const v = viewerState();
    const it = current();
    return v && it ? `${v.pluginId}\n${v.index}\n${it.url}` : "";
  };

  // 切换媒体时复位缩放/平移/尺寸状态。
  effect(() => {
    currentKey();
    untracked(() => {
      natural.set(null);
      zoomMode.set("fit");
      manualZoom.set(1);
      panX.set(0);
      panY.set(0);
      imageFailed.set(false);
    });
  });

  // 当前图片经宿主媒体缓存落盘后再显示。
  effect(() => {
    const v = viewerState();
    const it = current();
    if (!v || !it || it.kind === "video") return;
    mediaEpoch();
    const k = mediaKey(v.pluginId, it.url);
    const cur = untracked(() => mediaStates()[k]);
    if (!cur || cur.status === "error") {
      void ensureMedia(v.pluginId, it.url);
    }
  });

  keymap.bind("arrowleft", () => viewerMove(-1));
  keymap.bind("arrowright", () => viewerMove(1));
  keymap.bind("escape", () => closeViewer());
  keymap.bind("mod+0", () => fitToScreen());
  keymap.bind("mod+1", () => actualSize());

  const fitZoom = () => {
    const nat = natural();
    if (!nat) return 1;
    const w = windowSize();
    const vw = Math.max(200, w.width - 48 - 104);
    const vh = Math.max(160, w.height - 52 - 36 - 40);
    return clamp(Math.min(vw / nat.w, vh / nat.h), MIN_ZOOM, MAX_ZOOM);
  };
  const zoomNow = () => (zoomMode() === "fit" ? fitZoom() : manualZoom());

  function setZoom(next: number) {
    const z = clamp(next, MIN_ZOOM, MAX_ZOOM);
    manualZoom.set(z);
    zoomMode.set("manual");
    if (z <= fitZoom() * 1.02) {
      panX.set(0);
      panY.set(0);
    }
  }

  function zoomBy(factor: number) {
    setZoom(zoomNow() * factor);
  }

  function fitToScreen() {
    zoomMode.set("fit");
    panX.set(0);
    panY.set(0);
  }

  function actualSize() {
    manualZoom.set(1);
    zoomMode.set("manual");
    panX.set(0);
    panY.set(0);
  }

  function panBy(dx: number, dy: number) {
    const nat = natural();
    if (!nat) return;
    const w = windowSize();
    const vw = w.width - 104;
    const vh = w.height - 52 - 36;
    const z = zoomNow();
    const maxX = Math.max(0, (nat.w * z - vw) / 2 + 24);
    const maxY = Math.max(0, (nat.h * z - vh) / 2 + 24);
    panX.set(clamp(panX() + dx, -maxX, maxX));
    panY.set(clamp(panY() + dy, -maxY, maxY));
  }

  const isImage = () => {
    const it = current();
    return !!it && it.kind !== "video";
  };

  const mediaEntry = () => {
    const v = viewerState();
    const it = current();
    if (!v || !it) return undefined;
    return mediaStates()[mediaKey(v.pluginId, it.url)];
  };
  const localPath = () => {
    const e = mediaEntry();
    return e && e.status === "ready" ? (e.path ?? null) : null;
  };
  const mediaErr = () => {
    const e = mediaEntry();
    return e && e.status === "error" ? (e.error ?? { code: "internal", message: "媒体加载失败" }) : null;
  };

  const hint = () => {
    if (isImage()) return "Ctrl+滚轮缩放 · 滚轮平移 · Shift+滚轮横移 · ←/→ 切换 · Esc 关闭";
    return "空格/点按视频播放 · ←/→ 切换 · Esc 关闭";
  };

  const downloadCurrent = () => {
    const v = viewerState();
    const it = current();
    if (!v || !it) return;
    void queueSingle(v.pluginId, { id: v.postId, title: v.title }, v.index + 1, it.url);
  };

  return (
    <View class="absolute inset-0 z-40 flex flex-col bg-scrim" testID="viewer">
      <View
        class="flex-row items-center gap-2 px-4 border-b border-border/30 shrink-0"
        style={{ height: 52 }}
      >
        <View class="px-2 h-6 flex-row items-center rounded-full bg-on-media/15">
          <Text class="text-[11px] font-medium text-on-media" style={{ fontVariant: ["tabular-nums"] }}>
            {`${index() + 1} / ${items().length}`}
          </Text>
        </View>
        <View class="flex-1 gap-0">
          <Text class="text-sm font-medium text-on-media" style={{ numberOfLines: 1 }}>
            {viewerState()?.title ?? ""}
          </Text>
          {() => {
            const it = current();
            const cap = it?.caption ?? "";
            if (!cap) return null;
            return (
              <Text class="text-[11px] text-on-media opacity-70" style={{ numberOfLines: 1 }}>
                {cap}
              </Text>
            );
          }}
        </View>
        <If when={isImage()}>
          <MediaButton
            icon="zoom-out"
            label="缩小"
            disabled={zoomNow() <= MIN_ZOOM + 0.001}
            onPress={() => zoomBy(1 / 1.25)}
            testID="viewer-zoom-out"
          />
          <Text class="text-xs text-on-media w-12 text-center" style={{ fontVariant: ["tabular-nums"] }} testID="viewer-zoom-label">
            {Math.round(zoomNow() * 100)}%
          </Text>
          <MediaButton
            icon="zoom-in"
            label="放大"
            disabled={zoomNow() >= MAX_ZOOM - 0.001}
            onPress={() => zoomBy(1.25)}
            testID="viewer-zoom-in"
          />
          <MediaButton icon="scan" text="适应" label="适应窗口 (Ctrl+0)" onPress={() => fitToScreen()} testID="viewer-fit" />
          <MediaButton text="1:1" label="原始大小 (Ctrl+1)" onPress={() => actualSize()} testID="viewer-actual" />
        </If>
        <MediaButton icon="download" label="下载当前媒体" onPress={() => downloadCurrent()} testID="viewer-download" />
        <MediaButton icon="x" label="关闭查看器 (Esc)" onPress={() => closeViewer()} testID="viewer-close" />
      </View>

      <View class="flex-1 flex-row items-center min-h-0">
        <MediaButton
          icon="chevron-left"
          label="上一项"
          onPress={() => viewerMove(-1)}
          disabled={items().length < 2}
          testID="viewer-prev"
        />
        <View
          class="flex-1 self-stretch overflow-hidden items-center justify-center"
          onWheel={(e) => {
            if (!isImage()) return;
            if (e.modifiers.control || e.modifiers.platform) {
              zoomBy(e.delta.y > 0 ? 1 / 1.12 : 1.12);
              return;
            }
            const unit = e.deltaMode === "lines" ? 28 : 1;
            if (e.modifiers.shift) {
              panBy(-(e.delta.y || e.delta.x) * unit, 0);
            } else {
              panBy(-e.delta.x * unit, -e.delta.y * unit);
            }
          }}
          onPinch={(e) => {
            if (!isImage() || e.phase === "end") return;
            zoomBy(1 + e.delta);
          }}
          testID="viewer-stage"
        >
          {() => {
            const it = current();
            if (!it) return null;
            if (it.kind === "video") {
              return (
                <Each of={[it]} key={(m) => m.url}>
                  {(m) => (
                    <View class="flex-1 w-full px-5 py-4">
                      <VideoPlayer
                        pluginId={pluginId()}
                        url={m().url}
                        poster={m().thumb ?? null}
                        fallbackDurationMs={m().durationMs ?? null}
                        class="flex-1 w-full"
                        testID="viewer-video"
                      />
                    </View>
                  )}
                </Each>
              );
            }
            if (imageFailed()) {
              return (
                <View class="items-center justify-center gap-2 p-6">
                  <Icon name="triangle-alert" size={26} tone="onMedia" />
                  <Text class="text-xs text-on-media">图片显示失败</Text>
                  <View
                    class="mt-1 rounded-(--radius) border border-border bg-card px-3 py-1"
                    role="button"
                    focusable
                    onPress={() => {
                      imageFailed.set(false);
                      if (pluginId() && it) retryMedia(pluginId(), it.url);
                    }}
                  >
                    <Text class="text-xs text-foreground">重试</Text>
                  </View>
                </View>
              );
            }
            const path = localPath();
            if (!path) {
              const err = mediaErr();
              if (err) {
                return (
                  <View class="items-center justify-center gap-2 p-6">
                    <Icon name="circle-alert" size={26} tone="onMedia" />
                    <Text class="text-xs text-on-media text-center" style={{ numberOfLines: 2 }}>
                      {errorText(err)}
                    </Text>
                    <View
                      class="mt-1 rounded-(--radius) border border-border bg-card px-3 py-1"
                      role="button"
                      focusable
                      onPress={() => retryMedia(pluginId(), it.url)}
                    >
                      <Text class="text-xs text-foreground">重试</Text>
                    </View>
                  </View>
                );
              }
              return (
                <View class="items-center justify-center gap-2">
                  <Spinner size={22} tone="onMedia" />
                  <Text class="text-xs text-on-media">正在缓存图片…</Text>
                </View>
              );
            }
            const nat = natural();
            const z = zoomNow();
            return (
              <Each of={[it]} key={(m) => m.url}>
                {(m) => (
                  <View class="w-full h-full items-center justify-center">
                    <Image
                      src={path}
                      fadeDuration={120}
                      accessibilityLabel={m().caption ?? m().url}
                      testID="viewer-image"
                      style={{
                        width: nat ? Math.max(1, nat.w * z) : 1,
                        height: nat ? Math.max(1, nat.h * z) : 1,
                        opacity: nat ? 1 : 0,
                        transform: [{ translateX: panX() }, { translateY: panY() }],
                      }}
                      onLoad={(e) => {
                        natural.set({ w: e.size.width, h: e.size.height });
                      }}
                      onError={() => imageFailed.set(true)}
                    />
                    <If when={!nat}>
                      <View class="absolute items-center justify-center gap-2">
                        <Spinner size={22} tone="onMedia" />
                        <Text class="text-xs text-on-media">载入图片…</Text>
                      </View>
                    </If>
                  </View>
                )}
              </Each>
            );
          }}
        </View>
        <MediaButton
          icon="chevron-right"
          label="下一项"
          onPress={() => viewerMove(1)}
          disabled={items().length < 2}
          testID="viewer-next"
        />
      </View>

      <View class="items-center justify-center border-t border-border/30 shrink-0" style={{ height: 36 }}>
        <Text class="text-[11px] text-on-media opacity-70">{hint()}</Text>
      </View>
    </View>
  );
}
