// 灯箱查看器（覆盖全窗口）：图片缩放/平移、视频播放、前后切换、下载当前媒体；Esc 关闭、←/→ 切换。
// 触屏（Android）：双指捏合缩放、双击放大/还原、单指拖动平移或左右滑动切换、底部缩放条，顶/底栏避开系统安全区。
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
import { cx } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isTouch, safeInsets } from "../ui/responsive";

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
        "flex-row items-center justify-center gap-1.5 rounded-(--radius)",
        isTouch() ? "h-11 px-3" : "h-8 px-2.5",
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
        <Icon name={props.icon as IconName} size={isTouch() ? 20 : 17} tone="onMedia" />
      </If>
      <If when={props.text}>
        <Text class={isTouch() ? "text-[13px] font-medium text-on-media" : "text-xs font-medium text-on-media"}>
          {props.text ?? ""}
        </Text>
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
  const swipeX = signal(0);
  const imageFailed = signal(false);

  // 拖动 / 捏合 / 双击的瞬时状态（不进渲染，不需要响应式）。
  let dragStartX = 0;
  let dragStartY = 0;
  let dragPanX = 0;
  let dragPanY = 0;
  let pinchBase = 1;
  let lastTapAt = 0;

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
      swipeX.set(0);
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

  const isImage = () => {
    const it = current();
    return !!it && it.kind !== "video";
  };

  /** 查看器四周被界面占去的尺寸（点）：左右切换按钮、顶栏与底栏（含系统安全区）。 */
  const chrome = () => {
    const ins = safeInsets();
    if (isCompact()) {
      return {
        side: 0,
        top: 52 + ins.top,
        bottom: (isImage() ? 48 : 0) + 28 + ins.bottom,
      };
    }
    return { side: 104, top: 52, bottom: 36 };
  };

  const fitZoom = () => {
    const nat = natural();
    if (!nat) return 1;
    const w = windowSize();
    const c = chrome();
    const inset = isCompact() ? 24 : 48;
    const vw = Math.max(160, w.width - c.side - inset);
    const vh = Math.max(120, w.height - c.top - c.bottom - (isCompact() ? 24 : 40));
    return clamp(Math.min(vw / nat.w, vh / nat.h), MIN_ZOOM, MAX_ZOOM);
  };
  const zoomNow = () => (zoomMode() === "fit" ? fitZoom() : manualZoom());
  const isZoomed = () => zoomNow() > fitZoom() * 1.02;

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

  /** 当前缩放下平移的边界（图片各边外再多留 24 点）。 */
  function panBounds(): { maxX: number; maxY: number } {
    const nat = natural();
    if (!nat) return { maxX: 0, maxY: 0 };
    const w = windowSize();
    const c = chrome();
    const vw = w.width - c.side;
    const vh = w.height - c.top - c.bottom;
    const z = zoomNow();
    return {
      maxX: Math.max(0, (nat.w * z - vw) / 2 + 24),
      maxY: Math.max(0, (nat.h * z - vh) / 2 + 24),
    };
  }

  function panTo(x: number, y: number) {
    const b = panBounds();
    panX.set(clamp(x, -b.maxX, b.maxX));
    panY.set(clamp(y, -b.maxY, b.maxY));
  }

  function panBy(dx: number, dy: number) {
    panTo(panX() + dx, panY() + dy);
  }

  /** 触屏双击：未放大时放大到 2.2 倍适应尺寸，已放大时还原为适应窗口。 */
  function toggleDoubleTapZoom() {
    if (isZoomed()) {
      fitToScreen();
    } else {
      setZoom(fitZoom() * 2.2);
    }
  }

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
    if (isTouch()) {
      if (isImage()) return "双指缩放 · 双击放大 · 左右滑动切换 · 返回键关闭";
      return "点按视频播放 · 左右滑动切换 · 返回键关闭";
    }
    if (isImage()) return "Ctrl+滚轮缩放 · 滚轮平移 · Shift+滚轮横移 · ←/→ 切换 · Esc 关闭";
    return "空格/点按视频播放 · ←/→ 切换 · Esc 关闭";
  };

  const downloadCurrent = () => {
    const v = viewerState();
    const it = current();
    if (!v || !it) return;
    void queueSingle(v.pluginId, { id: v.postId, title: v.title }, v.index + 1, it.url);
  };

  const ins = () => safeInsets();
  const headerPadX = () => (isCompact() ? 12 : 16) + Math.max(0, ins().left);
  const headerPadRight = () => (isCompact() ? 12 : 16) + Math.max(0, ins().right);

  return (
    <View class="absolute inset-0 z-40 flex flex-col bg-scrim" testID="viewer">
      <View
        class="flex-row items-center gap-2 border-b border-border/30 shrink-0"
        style={{
          height: 52 + ins().top,
          paddingTop: ins().top,
          paddingLeft: headerPadX(),
          paddingRight: headerPadRight(),
        }}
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
        <If when={isImage() && !isCompact()}>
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
        <If when={!isCompact()}>
          <MediaButton
            icon="chevron-left"
            label="上一项"
            onPress={() => viewerMove(-1)}
            disabled={items().length < 2}
            testID="viewer-prev"
          />
        </If>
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
          onPinchStart={() => {
            if (!isImage()) return;
            pinchBase = zoomNow();
          }}
          onPinchEnd={(e) => {
            if (!isImage()) return;
            const scale = e.scale || 1;
            if (Math.abs(scale - 1) > 0.01) setZoom(pinchBase * scale);
          }}
          onPress={() => {
            if (!isTouch() || !isImage()) return;
            const now = Date.now();
            if (now - lastTapAt < 300) {
              lastTapAt = 0;
              toggleDoubleTapZoom();
            } else {
              lastTapAt = now;
            }
          }}
          onMoveShouldSetResponder={(_e, g) =>
            isTouch() && isImage() && g.numberActiveTouches <= 1 && (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8)
          }
          onResponderGrant={(e) => {
            dragStartX = e.pageX;
            dragStartY = e.pageY;
            dragPanX = panX();
            dragPanY = panY();
            swipeX.set(0);
          }}
          onResponderMove={(e) => {
            if (!isImage()) return;
            const dx = e.pageX - dragStartX;
            const dy = e.pageY - dragStartY;
            if (isZoomed()) {
              panTo(dragPanX + dx, dragPanY + dy);
            } else if (items().length > 1) {
              swipeX.set(dx);
            }
          }}
          onResponderRelease={(e) => {
            if (!isImage()) return;
            const dx = e.pageX - dragStartX;
            const dy = e.pageY - dragStartY;
            swipeX.set(0);
            if (!isZoomed() && items().length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              viewerMove(dx < 0 ? 1 : -1);
            }
          }}
          onResponderTerminate={() => swipeX.set(0)}
          onResponderTerminationRequest={() => false}
          testID="viewer-stage"
        >
          {() => {
            const it = current();
            if (!it) return null;
            if (it.kind === "video") {
              return (
                <Each of={[it]} key={(m) => m.url}>
                  {(m) => (
                    <View class={isCompact() ? "flex-1 w-full px-2 py-2" : "flex-1 w-full px-5 py-4"}>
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
                        transform: [{ translateX: panX() + swipeX() }, { translateY: panY() }],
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
        <If when={!isCompact()}>
          <MediaButton
            icon="chevron-right"
            label="下一项"
            onPress={() => viewerMove(1)}
            disabled={items().length < 2}
            testID="viewer-next"
          />
        </If>
      </View>

      <If when={isCompact() && isImage()}>
        <View
          class="flex-row items-center justify-center gap-1 border-t border-border/30 shrink-0"
          style={{ height: 48 + ins().bottom, paddingBottom: ins().bottom }}
          testID="viewer-zoom-bar"
        >
          <MediaButton
            icon="zoom-out"
            label="缩小"
            disabled={zoomNow() <= MIN_ZOOM + 0.001}
            onPress={() => zoomBy(1 / 1.25)}
            testID="viewer-zoom-out"
          />
          <Text
            class="text-xs text-on-media w-14 text-center"
            style={{ fontVariant: ["tabular-nums"] }}
            testID="viewer-zoom-label"
          >
            {Math.round(zoomNow() * 100)}%
          </Text>
          <MediaButton
            icon="zoom-in"
            label="放大"
            disabled={zoomNow() >= MAX_ZOOM - 0.001}
            onPress={() => zoomBy(1.25)}
            testID="viewer-zoom-in"
          />
          <MediaButton icon="scan" label="适应窗口" onPress={() => fitToScreen()} testID="viewer-fit" />
          <MediaButton text="1:1" label="原始大小" onPress={() => actualSize()} testID="viewer-actual" />
        </View>
      </If>

      <View
        class="items-center justify-center border-t border-border/30 shrink-0"
        style={{ height: (isCompact() ? 28 : 36) + ins().bottom, paddingBottom: ins().bottom }}
      >
        <Text class={isCompact() ? "text-[10px] text-on-media opacity-70" : "text-[11px] text-on-media opacity-70"}>
          {hint()}
        </Text>
      </View>
    </View>
  );
}
