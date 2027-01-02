// 灯箱查看器（覆盖全窗口）：图片缩放/平移、视频播放、前后切换、下载当前媒体；Esc 关闭、←/→ 切换。
// 触屏（Android）：原生双指捏合缩放（pinch={{ scale }} 绑定 AnimatedValue，跟手无跳变）、
// 双击在触点处放大/还原、放大后单指拖动平移、未放大时左右滑动切换、邻图预取与尺寸记忆避免切图白屏。
import { createAnimatedValue, effect, Image, keymap, Scroll, signal, Text, untracked, View, windowSize } from "nsh";
import type { AnimatedValue } from "nsh";
import { clamp, errorText } from "../format";
import {
  closeViewer,
  ensureMedia,
  mediaEpoch,
  mediaKey,
  mediaStates,
  queueSingle,
  retryMedia,
  viewerJump,
  viewerMove,
  viewerState,
} from "../store";
import type { MediaItem } from "../types";
import { VideoPlayer } from "../components/VideoPlayer";
import { RemoteImage } from "../components/RemoteImage";
import { Icon, type IconName } from "../ui/Icon";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Feedback";
import { cx, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isTouch, safeInsets } from "../ui/responsive";

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
/** 紧凑布局顶部查看器信息栏高度（不含状态栏安全区）。 */
const COMPACT_HEADER = 56;
/** 紧凑布局图片灯箱底部缩放条区域高度（含外边距，不含手势导航条安全区）。 */
const COMPACT_ZOOM_BAR = 66;
/** 桌面右侧暗色信息抽屉宽度。 */
const INFO_PANEL_WIDTH = 300;
/** 桌面底部缩略图条高度（含间距）。 */
const THUMB_STRIP_HEIGHT = 72;

/** 记住已加载图片的原始尺寸（站点 + URL → 宽高），切回已看过的图片时直接按正确尺寸展示。 */
const dimsCache = new Map<string, { w: number; h: number }>();

function cacheKey(pluginId: string, url: string): string {
  return `${pluginId}\n${url}`;
}

function rememberDims(pluginId: string, url: string, dims: { w: number; h: number }) {
  if (dims.w <= 0 || dims.h <= 0) return;
  if (dimsCache.size >= 240) {
    const oldest = dimsCache.keys().next().value;
    if (oldest !== undefined) dimsCache.delete(oldest);
  }
  dimsCache.set(cacheKey(pluginId, url), dims);
}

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
        "flex-row items-center justify-center gap-1.5 shrink-0",
        RADIUS.control,
        isTouch() ? "h-10 min-w-10 px-2.5" : "h-8 min-w-8 px-2",
        motionClass("instant", "colors"),
        "hover:bg-on-media/15 active:bg-on-media/20 active:scale-[0.96]",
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
        <Icon name={props.icon as IconName} size={isTouch() ? 21 : 17} tone="onMedia" />
      </If>
      <If when={props.text}>
        <Text class={cx(isTouch() ? "text-[13px]" : "text-xs", "font-medium text-on-media")}>{props.text ?? ""}</Text>
      </If>
    </View>
  );
}

/**
 * 灯箱图片舞台。作为独立组件挂载：图片节点只在“本地路径就绪”时创建一次，
 * 尺寸/缩放/平移只更新 style 绑定，不重建 `<Image>`，避免 onLoad → natural.set → 重建 → 再 onLoad 的循环闪烁。
 */
function ViewerImageStage(props: {
  pluginId: string;
  item: MediaItem;
  natural: () => { w: number; h: number } | null;
  setNatural: (dims: { w: number; h: number }) => void;
  zoomNow: () => number;
  panX: () => number;
  panY: () => number;
  swipeX: () => number;
  pinchScale: AnimatedValue;
  imageFailed: () => boolean;
  setImageFailed: (failed: boolean) => void;
}) {
  const entry = () => mediaStates()[mediaKey(props.pluginId, props.item.url)];
  const path = () => {
    const e = entry();
    return e && e.status === "ready" ? (e.path ?? null) : null;
  };
  const mediaErr = () => {
    const e = entry();
    return e && e.status === "error" ? (e.error ?? { code: "internal", message: "媒体加载失败" }) : null;
  };
  const retry = () => {
    props.setImageFailed(false);
    retryMedia(props.pluginId, props.item.url);
  };
  const imageStyle = () => {
    const nat = props.natural();
    if (!nat) return { width: 1, height: 1, opacity: 0 };
    const z = props.zoomNow();
    return { width: Math.max(1, nat.w * z), height: Math.max(1, nat.h * z), opacity: 1 };
  };
  const transformStyle = () => ({
    transform: [
      { translateX: props.panX() + props.swipeX() },
      { translateY: props.panY() },
      { scale: props.pinchScale },
    ],
  });
  return (
    <View class="relative w-full h-full items-center justify-center">
      <If when={props.imageFailed()}>
        <View class="absolute inset-0 items-center justify-center gap-3 p-6">
          <Icon name="triangle-alert" size={28} tone="onMedia" />
          <Text class={isTouch() ? "text-[13px] text-on-media" : "text-xs text-on-media"}>图片显示失败</Text>
          <Button label="重试" variant="plate" size="sm" icon="rotate-ccw" onPress={retry} />
        </View>
      </If>
      <If when={!props.imageFailed()}>
        <View class="w-full h-full items-center justify-center">
          <View class="items-center justify-center" style={transformStyle()}>
            <If when={path()}>
              {(p) => (
                <Image
                  src={p()}
                  fadeDuration={0}
                  accessibilityLabel={props.item.caption ?? props.item.url}
                  testID="viewer-image"
                  style={imageStyle()}
                  onLoad={(e) => {
                    const dims = { w: Math.round(e.size.width), h: Math.round(e.size.height) };
                    if (dims.w <= 0 || dims.h <= 0) return;
                    rememberDims(props.pluginId, props.item.url, dims);
                    // 仅当当前仍是这张图时采纳尺寸，避免快速切图时旧图的 onLoad 覆盖新图。
                    const cur = viewerState();
                    const active = cur ? cur.items[cur.index] : null;
                    if (!active || active.kind === "video" || active.url !== props.item.url) return;
                    const prev = untracked(() => props.natural());
                    if (!prev || prev.w !== dims.w || prev.h !== dims.h) props.setNatural(dims);
                  }}
                  onError={() => props.setImageFailed(true)}
                />
              )}
            </If>
          </View>
          <If when={!path()}>
            {() => {
              const err = mediaErr();
              if (err) {
                return (
                  <View class="absolute inset-0 items-center justify-center gap-3 p-6">
                    <Icon name="circle-alert" size={28} tone="onMedia" />
                    <Text
                      class={isTouch() ? "text-[13px] text-on-media text-center" : "text-xs text-on-media text-center"}
                      style={{ numberOfLines: 2 }}
                    >
                      {errorText(err)}
                    </Text>
                    <Button label="重试" variant="plate" size="sm" icon="rotate-ccw" onPress={retry} />
                  </View>
                );
              }
              return (
                <View class="absolute inset-0 items-center justify-center gap-2" style={{ pointerEvents: "none" }}>
                  <Spinner size={24} tone="onMedia" />
                  <Text class={isTouch() ? "text-[13px] text-on-media" : "text-xs text-on-media"}>正在缓存图片…</Text>
                </View>
              );
            }}
          </If>
          <If when={!!path() && !props.natural()}>
            <View
              class="absolute inset-0 items-center justify-center gap-2"
              style={{ pointerEvents: "none" }}
            >
              <Spinner size={24} tone="onMedia" />
              <Text class={isTouch() ? "text-[13px] text-on-media" : "text-xs text-on-media"}>载入图片…</Text>
            </View>
          </If>
        </View>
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
  /** 桌面默认展开右侧暗色信息抽屉；移动端默认收起，按顶部信息按钮展开底部暗色抽屉。 */
  const infoOpen = signal(!isCompact());
  /** 原生双指捏合的实时倍率：Android 在 UI 线程直接驱动它，松手时再提交到 zoom 状态。 */
  const pinchScale = createAnimatedValue(1);

  // 拖动 / 捏合 / 双击的瞬时状态（不进渲染，不需要响应式）。
  let dragStartX = 0;
  let dragStartY = 0;
  let dragPanX = 0;
  let dragPanY = 0;
  let pinching = false;
  let pinchBase = 1;
  let pinchWasFit = true;
  let lastPinchEndAt = 0;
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

  // 切换媒体时复位缩放/平移状态；有缓存的尺寸直接沿用，否则先沿用上一张尺寸等 onLoad 更新，避免白屏闪烁。
  effect(() => {
    currentKey();
    untracked(() => {
      pinching = false;
      lastTapAt = 0;
      pinchScale.set(1);
      zoomMode.set("fit");
      manualZoom.set(1);
      panX.set(0);
      panY.set(0);
      swipeX.set(0);
      imageFailed.set(false);
      const v = viewerState();
      const it = current();
      if (v && it && it.kind !== "video") {
        const cached = dimsCache.get(cacheKey(v.pluginId, it.url));
        if (cached) natural.set(cached);
      } else {
        natural.set(null);
      }
    });
  });

  // 当前图片经宿主媒体缓存落盘后再显示；同时预取下一位图片，切图时直接命中本地缓存。
  effect(() => {
    const v = viewerState();
    const it = current();
    if (!v || !it) return;
    mediaEpoch();
    const id = v.pluginId;
    const idx = v.index;
    const list = v.items;
    untracked(() => {
      const cur = mediaStates()[mediaKey(id, it.url)];
      if (it.kind !== "video" && (!cur || cur.status === "error")) {
        void ensureMedia(id, it.url);
      }
      for (const offset of [-1, 1]) {
        const nb = list[idx + offset];
        if (!nb || nb.kind === "video") continue;
        const st = mediaStates()[mediaKey(id, nb.url)];
        if (!st) void ensureMedia(id, nb.url);
      }
    });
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

  /** 查看器四周被界面占去的尺寸（点）：顶栏与底栏（含系统安全区）。 */
  const chrome = () => {
    const ins = safeInsets();
    if (isCompact()) {
      return {
        side: 0,
        top: COMPACT_HEADER + ins.top,
        bottom: (isImage() ? COMPACT_ZOOM_BAR : 0) + ins.bottom,
      };
    }
    return {
      side: 104 + (infoOpen() ? INFO_PANEL_WIDTH : 0),
      top: 52,
      bottom: 32 + THUMB_STRIP_HEIGHT,
    };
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
  const minZoom = () => Math.min(fitZoom(), 1);
  const isZoomed = () => zoomNow() > fitZoom() * 1.02;

  function setZoom(next: number) {
    const fit = fitZoom();
    const z = clamp(next, MIN_ZOOM, MAX_ZOOM);
    manualZoom.set(z);
    zoomMode.set("manual");
    if (z <= fit * 1.02) {
      panX.set(0);
      panY.set(0);
    } else {
      panTo(panX(), panY());
    }
  }

  function zoomBy(factor: number) {
    setZoom(zoomNow() * factor);
  }

  /** 以触点（相对舞台中心）为锚点缩放到 `next`。 */
  function zoomAt(next: number, px: number, py: number) {
    const z1 = zoomNow();
    const fit = fitZoom();
    const z2 = clamp(next, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(z2 - z1) < 0.0001) return;
    const w = windowSize();
    const c = chrome();
    const centerX = w.width / 2;
    const centerY = c.top + (w.height - c.top - c.bottom) / 2;
    const fx = px - centerX;
    const fy = py - centerY;
    const ratio = z2 / z1;
    const nx = fx - ratio * (fx - panX());
    const ny = fy - ratio * (fy - panY());
    if (z2 <= fit * 1.02) {
      fitToScreen();
      return;
    }
    manualZoom.set(z2);
    zoomMode.set("manual");
    panTo(nx, ny);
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

  /** 触屏双击：未放大时在触点处放大到 2.2 倍适应尺寸，已放大时还原为适应窗口。 */
  function toggleDoubleTapZoom(px: number, py: number) {
    if (isZoomed()) {
      fitToScreen();
    } else {
      zoomAt(fitZoom() * 2.2, px, py);
    }
  }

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

  const ins = () => safeInsets();
  const headerPadX = () => (isCompact() ? 12 : 16) + Math.max(0, ins().left);
  const headerPadRight = () => (isCompact() ? 12 : 16) + Math.max(0, ins().right);

  return (
    <View class="absolute inset-0 z-40 flex flex-col bg-viewer" testID="viewer">
      <View
        class="flex-row items-center gap-1 shrink-0"
        style={{
          height: (isCompact() ? COMPACT_HEADER : 52) + ins().top,
          paddingTop: ins().top,
          paddingLeft: headerPadX(),
          paddingRight: headerPadRight(),
        }}
      >
        {/* 暗色信息栏：序号 + 标题 + 说明直接浮在舞台上方，不放白色卡片，让视线停留在作品上。 */}
        <View class="flex-1 min-w-0 flex-row items-center gap-2.5 pr-2">
          <Text class="text-xs font-medium text-on-media/65 shrink-0" style={{ fontVariant: ["tabular-nums"] }} testID="viewer-counter">
            {`${index() + 1} / ${items().length}`}
          </Text>
          <View class="w-px h-3.5 bg-on-media/15 shrink-0" />
          <View class="flex-1 min-w-0">
            <Text class={cx("font-medium text-on-media", isCompact() ? "text-sm" : "text-[13px]")} style={{ numberOfLines: 1 }}>
              {viewerState()?.title ?? ""}
            </Text>
            {() => {
              const it = current();
              const cap = it?.caption ?? "";
              if (!cap || !isCompact()) return null;
              return (
                <Text class="text-[11px] text-on-media/55" style={{ numberOfLines: 1 }}>
                  {cap}
                </Text>
              );
            }}
          </View>
        </View>
        <If when={isImage() && !isCompact()}>
          <MediaButton
            icon="zoom-out"
            label="缩小"
            disabled={zoomNow() <= MIN_ZOOM + 0.001}
            onPress={() => zoomBy(1 / 1.25)}
            testID="viewer-zoom-out"
          />
          <Text class="text-xs font-semibold text-on-media w-12 text-center" style={{ fontVariant: ["tabular-nums"] }} testID="viewer-zoom-label">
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
        <MediaButton
          icon="info"
          label={infoOpen() ? "隐藏作品信息" : "显示作品信息"}
          onPress={() => infoOpen.set(!infoOpen())}
          testID="viewer-info-toggle"
        />
        <MediaButton icon="download" label="下载当前媒体" onPress={() => downloadCurrent()} testID="viewer-download" />
        <MediaButton icon="x" label="关闭查看器 (Esc)" onPress={() => closeViewer()} testID="viewer-close" />
      </View>

      <View class="flex-1 flex-row min-h-0">
        <View class="flex-1 flex-col min-h-0">
        <View class="flex-1 flex-row items-center min-h-0">
        <If when={!isCompact()}>
          <MediaButton
            icon="chevron-left"
            label="上一项"
            onPress={() => viewerMove(-1)}
            disabled={items().length < 2}
            testID="viewer-prev"
            class="ml-4 size-10"
          />
        </If>
        <View
          class="flex-1 self-stretch overflow-hidden items-center justify-center"
          pinch={{ scale: pinchScale }}
          onWheel={(e) => {
            if (!isImage()) return;
            if (e.modifiers.control || e.modifiers.platform) {
              zoomAt(zoomNow() * (e.delta.y > 0 ? 1 / 1.12 : 1.12), e.pagePosition.x, e.pagePosition.y);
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
            if (!isImage() || e.phase === "end" || pinching) return;
            zoomAt(zoomNow() * (1 + e.delta), e.pagePosition.x, e.pagePosition.y);
          }}
          onPinchStart={() => {
            if (!isImage()) return;
            pinching = true;
            pinchBase = zoomNow();
            pinchWasFit = zoomMode() === "fit";
          }}
          onPinchEnd={(e) => {
            pinching = false;
            lastPinchEndAt = Date.now();
            if (!isImage()) {
              pinchScale.set(1);
              return;
            }
            const scale = e.scale || 1;
            if (Math.abs(scale - 1) > 0.01) {
              const fit = fitZoom();
              const next = clamp(pinchBase * scale, minZoom(), MAX_ZOOM);
              if (pinchWasFit && next <= fit * 1.02) {
                fitToScreen();
              } else {
                setZoom(next);
              }
            }
            // 布局尺寸已按提交后的缩放更新，同一帧把原生临时倍率复位，视觉大小保持连续。
            pinchScale.set(1);
          }}
          onPress={(e) => {
            if (!isTouch() || !isImage()) return;
            if (pinching || Date.now() - lastPinchEndAt < 180) return;
            const now = Date.now();
            if (e.clickCount >= 2 || now - lastTapAt < 320) {
              lastTapAt = 0;
              toggleDoubleTapZoom(e.pagePosition.x, e.pagePosition.y);
            } else {
              lastTapAt = now;
            }
          }}
          onMoveShouldSetResponder={(_e, g) =>
            isTouch() &&
            isImage() &&
            !pinching &&
            Date.now() - lastPinchEndAt > 120 &&
            g.numberActiveTouches <= 1 &&
            (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8)
          }
          onResponderGrant={(e) => {
            dragStartX = e.pageX;
            dragStartY = e.pageY;
            dragPanX = panX();
            dragPanY = panY();
            swipeX.set(0);
          }}
          onResponderMove={(e) => {
            if (!isImage() || pinching) return;
            const dx = e.pageX - dragStartX;
            const dy = e.pageY - dragStartY;
            if (isZoomed()) {
              panTo(dragPanX + dx, dragPanY + dy);
            } else if (items().length > 1) {
              swipeX.set(dx);
            }
          }}
          onResponderRelease={(e) => {
            if (!isImage() || pinching) {
              swipeX.set(0);
              return;
            }
            const dx = e.pageX - dragStartX;
            const dy = e.pageY - dragStartY;
            swipeX.set(0);
            const threshold = Math.min(84, Math.max(56, windowSize().width * 0.18));
            if (!isZoomed() && items().length > 1 && Math.abs(dx) > threshold && Math.abs(dx) > Math.abs(dy) * 1.2) {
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
                    <View
                      class={isCompact() ? "flex-1 w-full px-2 pt-2" : "flex-1 w-full px-5 py-4"}
                      style={isCompact() ? { paddingBottom: 8 + ins().bottom } : undefined}
                    >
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
            return (
              <Each of={[it]} key={(m) => m.url}>
                {(m) => (
                  <ViewerImageStage
                    pluginId={pluginId()}
                    item={m()}
                    natural={natural}
                    setNatural={(dims) => natural.set(dims)}
                    zoomNow={zoomNow}
                    panX={panX}
                    panY={panY}
                    swipeX={swipeX}
                    pinchScale={pinchScale}
                    imageFailed={imageFailed}
                    setImageFailed={(failed) => imageFailed.set(failed)}
                  />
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
            class="mr-4 size-10"
          />
        </If>
        </View>

        <If when={!isCompact() && items().length > 0}>
          <View
            class="shrink-0 flex-row items-center justify-center gap-2 border-t border-viewer-panel-border bg-viewer"
            style={{ height: THUMB_STRIP_HEIGHT }}
            testID="viewer-thumbs"
          >
            <Each of={items().map((m, idx) => ({ m, idx }))} key={(x) => x.m.url}>
              {(x) => (
                <View
                  class={cx(
                    "overflow-hidden border-2",
                    RADIUS.tag,
                    index() === x().idx ? "border-highlight" : "border-on-media/15",
                  )}
                  style={{ width: 44, height: 44, opacity: index() === x().idx ? 1 : 0.62 }}
                  role="button"
                  focusable
                  accessibilityLabel={`查看第 ${x().idx + 1} 项`}
                  accessibilityState={{ selected: index() === x().idx }}
                  testID={`viewer-thumb-${x().idx}`}
                  onPress={() => viewerJump(x().idx)}
                >
                  <RemoteImage
                    pluginId={pluginId()}
                    src={x().m.thumb ?? x().m.url}
                    mode="cover"
                    class="w-full h-full"
                    placeholderIcon={x().m.kind === "video" ? "film" : "image"}
                  />
                </View>
              )}
            </Each>
          </View>
        </If>
        </View>

        <If when={!isCompact() && infoOpen()}>
          <View
            class="shrink-0 border-l border-viewer-panel-border bg-viewer-panel"
            style={{ width: INFO_PANEL_WIDTH }}
            testID="viewer-info"
          >
            <Scroll class="flex-1">
              <View class="p-5 gap-4">
                <View class="gap-1.5">
                  <Text class="text-[10px] font-semibold text-viewer-panel-muted" style={{ letterSpacing: 0.8 }}>
                    当前作品
                  </Text>
                  <Text class="text-[18px] font-semibold text-viewer-panel-foreground" style={{ lineHeight: 25 }}>
                    {viewerState()?.title ?? ""}
                  </Text>
                  {() => {
                    const it = current();
                    const n = natural();
                    const kind = it?.kind === "video" ? "视频" : "图片";
                    const dims = it?.kind === "video" ? "" : n ? ` · ${n.w} × ${n.h}` : "";
                    return (
                      <Text class="text-xs text-viewer-panel-muted" style={{ fontVariant: ["tabular-nums"] }}>
                        {`${index() + 1} / ${items().length} · ${kind}${dims}`}
                      </Text>
                    );
                  }}
                </View>
                <View class="h-px bg-viewer-panel-border" />
                <View class="gap-1.5">
                  <Text class="text-[10px] font-semibold text-viewer-panel-muted" style={{ letterSpacing: 0.8 }}>
                    说明
                  </Text>
                  {() => {
                    const cap = current()?.caption ?? "";
                    if (!cap) {
                      return <Text class="text-xs text-viewer-panel-muted">暂无说明</Text>;
                    }
                    return (
                      <Text class="text-[13px] text-viewer-panel-foreground" style={{ lineHeight: 21 }}>
                        {cap}
                      </Text>
                    );
                  }}
                </View>
                <Button
                  label="下载当前媒体"
                  icon="download"
                  variant="brass"
                  size="sm"
                  onPress={() => downloadCurrent()}
                  testID="viewer-download-info"
                />
                <Text class="text-[11px] text-viewer-panel-muted" style={{ lineHeight: 18 }}>
                  ← / → 切换作品 · Esc 关闭 · Ctrl+0 适应窗口
                </Text>
              </View>
            </Scroll>
          </View>
        </If>
      </View>

      {/* 移动端底部暗色信息抽屉：默认收起，点顶部信息按钮展开。 */}
      <If when={isCompact() && infoOpen()}>
        <View
          class="absolute left-0 right-0 z-30 gap-3 p-4 border-t border-viewer-panel-border bg-viewer-panel"
          style={{
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            bottom: (isImage() ? COMPACT_ZOOM_BAR : 0) + ins().bottom,
          }}
          testID="viewer-info"
        >
          <View class="gap-1">
            <Text class="text-[15px] font-semibold text-viewer-panel-foreground" style={{ numberOfLines: 2 }}>
              {viewerState()?.title ?? ""}
            </Text>
            <Text class="text-[11px] text-viewer-panel-muted" style={{ fontVariant: ["tabular-nums"] }}>
              {`${index() + 1} / ${items().length} · ${current()?.kind === "video" ? "视频" : "图片"}`}
            </Text>
            {() => {
              const cap = current()?.caption ?? "";
              if (!cap) return null;
              return (
                <Text class="text-xs text-viewer-panel-foreground" style={{ lineHeight: 19 }}>
                  {cap}
                </Text>
              );
            }}
          </View>
          <Button
            label="下载当前媒体"
            icon="download"
            variant="brass"
            size="sm"
            onPress={() => downloadCurrent()}
            testID="viewer-download-info"
          />
        </View>
      </If>

      <If when={isCompact() && isImage()}>
        <View
          class="items-center justify-center shrink-0"
          style={{ paddingBottom: 10 + ins().bottom }}
          testID="viewer-zoom-bar"
        >
          <View class="flex-row items-center justify-center gap-0.5 h-12 px-1.5 bg-on-media/10 border border-on-media/15 rounded-[12px]">
            <MediaButton
              icon="zoom-out"
              label="缩小"
              disabled={zoomNow() <= MIN_ZOOM + 0.001}
              onPress={() => zoomBy(1 / 1.25)}
              testID="viewer-zoom-out"
            />
            <Text
              class="text-xs font-medium text-on-media w-14 text-center"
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
        </View>
      </If>

      <If when={!isCompact()}>
        <View class="items-center justify-center shrink-0" style={{ height: 32 }}>
          <Text class="text-[11px] text-on-media/45">{hint()}</Text>
        </View>
      </If>
    </View>
  );
}
