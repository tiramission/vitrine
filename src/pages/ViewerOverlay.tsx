// 灯箱查看器（覆盖全窗口）：图片缩放/平移、视频播放、前后切换、下载当前媒体；Esc 关闭、←/→ 切换。
// 触屏（Android）：原生双指捏合缩放（pinch={{ scale }} 绑定 AnimatedValue，跟手无跳变）、
// 双击在触点处放大/还原、放大后单指拖动平移、未放大时左右滑动切换、邻图预取与尺寸记忆避免切图白屏。
import { createAnimatedValue, effect, Image, keymap, Scroll, signal, Text, token, untracked, View, windowSize } from "nsh";
import type { AnimatedValue } from "nsh";
import { clamp, errorText, formatBytes, formatDuration } from "../format";
import {
  activeSite,
  categoryStateFor,
  closeViewer,
  copyText,
  ensureMedia,
  mediaEpoch,
  mediaKey,
  mediaStates,
  openExternal,
  queueAlbum,
  queueExternal,
  queueSingle,
  retryMedia,
  viewerJump,
  viewerMove,
  viewerState,
} from "../store";
import type { DownloadOption, MediaItem, PostDetail } from "../types";
import { VideoPlayer } from "../components/VideoPlayer";
import { RemoteImage } from "../components/RemoteImage";
import { Icon, type IconName } from "../ui/Icon";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Spinner } from "../ui/Feedback";
import { cx, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isTouch, safeInsets } from "../ui/responsive";

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
/** 紧凑布局顶部查看器信息栏高度（不含状态栏安全区）。 */
const COMPACT_HEADER = 48;
/** 紧凑布局底部常驻作品信息 sheet 的估算高度（含内边距，不含手势安全区）。 */
const COMPACT_SHEET_HEIGHT = 178;
/** 桌面右侧暗色信息抽屉宽度（对齐 Luma 原型 312px）。 */
const INFO_PANEL_WIDTH = 312;
/** 桌面舞台下方缩略图行高度（含间距）。 */
const THUMB_STRIP_HEIGHT = 58;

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
  /** 「更多」对话框：收纳完整正文、图集下载与相关链接，保持主查看器安静。 */
  const moreOpen = signal(false);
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

  /** 查看器四周被界面占去的尺寸（点）：顶栏、底部缩略图行/信息 sheet 与系统安全区。 */
  const chrome = () => {
    const ins = safeInsets();
    if (isCompact()) {
      return {
        side: 0,
        top: COMPACT_HEADER + ins.top,
        bottom: COMPACT_SHEET_HEIGHT + ins.bottom,
      };
    }
    return {
      side: 104 + INFO_PANEL_WIDTH,
      top: 54,
      bottom: 24 + THUMB_STRIP_HEIGHT,
    };
  };

  const fitZoom = () => {
    const nat = natural();
    if (!nat) return 1;
    const w = windowSize();
    const c = chrome();
    const inset = isCompact() ? 16 : 36;
    const vw = Math.max(160, w.width - c.side - inset);
    const vh = Math.max(120, w.height - c.top - c.bottom - (isCompact() ? 16 : 32));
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

  const postDetail = () => viewerState()?.meta?.detail ?? null;
  const summary = () => postDetail()?.summary ?? null;
  const downloads = () => postDetail()?.downloads ?? [];
  const links = () => postDetail()?.links ?? [];
  const excerptText = () => {
    const postExcerpt = (postDetail()?.summary.excerpt || viewerState()?.meta?.excerpt || "").trim();
    return postExcerpt || (current()?.caption ?? "").trim();
  };
  const bodyText = () => (postDetail()?.content || viewerState()?.meta?.content || "").trim();
  const categoryNames = () => {
    const d = postDetail();
    if (!d || d.summary.categoryIds.length === 0) return [];
    const cats = categoryStateFor(pluginId()).items;
    return d.summary.categoryIds.map((id) => cats.find((c) => c.id === id)?.name ?? id).filter(Boolean);
  };
  const downloadLabel = () => (current()?.kind === "video" ? "下载视频" : "下载原图");
  const kindName = () => (current()?.kind === "video" ? "视频" : "图片");
  const sourceName = () => activeSite()?.name ?? "";
  const dimsText = () => {
    const it = current();
    if (!it || it.kind === "video") return it?.durationMs ? formatDuration(it.durationMs) : "";
    const n = natural();
    if (n) return `${n.w} × ${n.h}`;
    return it.width && it.height ? `${it.width} × ${it.height}` : "";
  };

  return (
    <View class="absolute inset-0 z-40 flex flex-col bg-viewer" testID="viewer">
      <View
        class="flex-row items-center shrink-0"
        style={{
          height: (isCompact() ? COMPACT_HEADER : 54) + ins().top,
          paddingTop: ins().top,
          paddingLeft: headerPadX(),
          paddingRight: headerPadRight(),
          gap: isCompact() ? 2 : 4,
        }}
      >
        <MediaButton
          icon="x"
          label="关闭查看器 (Esc)"
          onPress={() => closeViewer()}
          testID="viewer-close"
          class={isCompact() ? "size-10" : "size-9"}
        />
        <Text
          class="text-[11.5px] font-medium text-on-media/65 shrink-0"
          style={{ fontVariant: ["tabular-nums"], marginLeft: 4 }}
          testID="viewer-counter"
        >
          {`${index() + 1} / ${items().length}`}
        </Text>

        <View class="flex-1" />

        <If when={!isCompact()}>
          <MediaButton
            icon="download"
            label="下载当前媒体"
            onPress={() => downloadCurrent()}
            testID="viewer-download"
            class="size-9"
          />
          <If when={!!viewerState()?.meta?.sourceUrl}>
            <MediaButton
              icon="external-link"
              label="打开原帖"
              onPress={() => void openExternal(viewerState()?.meta?.sourceUrl ?? "")}
              testID="viewer-open-top"
              class="size-9"
            />
          </If>
        </If>
        <MediaButton
          icon="ellipsis"
          label="更多操作与下载"
          onPress={() => moreOpen.set(true)}
          testID="viewer-more"
          class={isCompact() ? "size-10" : "size-9"}
        />
      </View>

      <View class={isCompact() ? "flex-1 flex-col min-h-0" : "flex-1 flex-row min-h-0"}>
        <View class={isCompact() ? "flex-1 flex-col min-h-0 relative" : "flex-1 flex-col min-h-0"}>
          <View class="flex-1 flex-row items-center min-h-0">
            <If when={!isCompact()}>
              <MediaButton
                icon="chevron-left"
                label="上一项"
                onPress={() => viewerMove(-1)}
                disabled={items().length < 2}
                testID="viewer-prev"
                class="ml-3 size-9"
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
                        <View class={isCompact() ? "flex-1 w-full px-3 pt-2" : "flex-1 w-full px-6 py-5"}>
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
                class="mr-3 size-9"
              />
            </If>
          </View>

          {/* 桌面：舞台内图片下方缩略图行 + 克制的无底色缩放控件 */}
          <If when={!isCompact() && items().length > 0}>
            <View
              class="relative shrink-0 items-center justify-center"
              style={{ height: THUMB_STRIP_HEIGHT, paddingBottom: 6 }}
              testID="viewer-thumbs"
            >
              <View class="flex-row items-center justify-center" style={{ gap: 7 }}>
                <Each of={items().map((m, idx) => ({ m, idx }))} key={(x) => x.m.url}>
                  {(x) => (
                    <View
                      class="overflow-hidden"
                      style={{
                        width: 44,
                        height: 34,
                        borderRadius: 6,
                        borderWidth: 2,
                        borderStyle: "solid",
                        borderColor: index() === x().idx ? token("on-media") : "transparent",
                        opacity: index() === x().idx ? 1 : 0.45,
                      }}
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
              <If when={isImage()}>
                <View class="absolute flex-row items-center" style={{ right: 14, gap: 2 }}>
                  <MediaButton
                    icon="zoom-out"
                    label="缩小"
                    disabled={zoomNow() <= MIN_ZOOM + 0.001}
                    onPress={() => zoomBy(1 / 1.25)}
                    testID="viewer-zoom-out"
                    class="h-7 min-w-7 px-1"
                  />
                  <Text
                    class="text-[11px] font-medium text-on-media/75 text-center"
                    style={{ width: 44, fontVariant: ["tabular-nums"] }}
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
                    class="h-7 min-w-7 px-1"
                  />
                  <MediaButton
                    icon="scan"
                    label="适应窗口 (Ctrl+0)"
                    onPress={() => fitToScreen()}
                    testID="viewer-fit"
                    class="h-7 min-w-7 px-1"
                  />
                  <MediaButton
                    text="1:1"
                    label="原始大小 (Ctrl+1)"
                    onPress={() => actualSize()}
                    testID="viewer-actual"
                    class="h-7 px-1.5"
                  />
                </View>
              </If>
            </View>
          </If>

          {/* 移动端：暗房内悬浮的克制缩放条（功能保留，不使用亮色胶囊） */}
          <If when={isCompact() && isImage()}>
            <View
              class="absolute left-0 right-0 items-center justify-center"
              style={{ bottom: 8 }}
              testID="viewer-zoom-bar"
            >
              <View
                class="flex-row items-center justify-center gap-0.5 h-9 px-1.5 bg-viewer-panel/85 border border-viewer-panel-border"
                style={{ borderRadius: 10 }}
              >
                <MediaButton
                  icon="zoom-out"
                  label="缩小"
                  disabled={zoomNow() <= MIN_ZOOM + 0.001}
                  onPress={() => zoomBy(1 / 1.25)}
                  testID="viewer-zoom-out"
                  class="size-8"
                />
                <Text
                  class="text-[11px] font-medium text-on-media/80 text-center"
                  style={{ width: 44, fontVariant: ["tabular-nums"] }}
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
                  class="size-8"
                />
                <MediaButton icon="scan" label="适应窗口" onPress={() => fitToScreen()} testID="viewer-fit" class="size-8" />
                <MediaButton text="1:1" label="原始大小" onPress={() => actualSize()} testID="viewer-actual" class="h-8 px-1.5" />
              </View>
            </View>
          </If>
        </View>

        {/* 桌面右侧 312px 暗色信息抽屉（对齐 Luma 原型：常驻、无底色开关） */}
        <If when={!isCompact()}>
          <View
            class="flex-col shrink-0 border-l border-viewer-panel-border bg-viewer-panel"
            style={{ width: INFO_PANEL_WIDTH }}
            testID="viewer-info"
          >
            <Scroll class="flex-1">
              <View class="gap-3.5" style={{ paddingLeft: 22, paddingRight: 22, paddingTop: 22, paddingBottom: 18 }}>
                <View class="gap-1.5">
                  <Text
                    class="text-[10px] font-medium text-viewer-panel-muted"
                    style={{ letterSpacing: 1, fontFamily: token("font-mono") }}
                  >
                    {`${kindName()}${viewerState()?.meta?.date ? ` · ${viewerState()?.meta?.date}` : ""}`}
                  </Text>
                  <Text
                    class="text-[21px] font-bold text-viewer-panel-foreground"
                    style={{ lineHeight: 27, letterSpacing: -0.4 }}
                    testID="viewer-title"
                  >
                    {viewerState()?.title ?? ""}
                  </Text>
                  <Text class="text-[11.5px] text-viewer-panel-muted" style={{ numberOfLines: 1 }}>
                    {[sourceName(), `${index() + 1} / ${items().length}`].filter(Boolean).join(" · ")}
                  </Text>
                </View>

                <If when={!!excerptText()}>
                  <Text class="text-[12.5px] text-viewer-panel-foreground/80" style={{ lineHeight: 20, numberOfLines: 6 }}>
                    {excerptText()}
                  </Text>
                </If>
                <If when={!!bodyText() && bodyText() !== excerptText()}>
                  <View selectable>
                    <Text class="text-[12.5px] text-viewer-panel-foreground/75" style={{ lineHeight: 20, numberOfLines: 8 }}>
                      {bodyText()}
                    </Text>
                  </View>
                </If>

                <If when={categoryNames().length > 0}>
                  <View class="flex-row flex-wrap" style={{ gap: 6 }}>
                    <Each of={categoryNames()} key={(name) => name}>
                      {(name) => (
                        <View
                          class="bg-on-media/10"
                          style={{ borderRadius: 5, paddingLeft: 7, paddingRight: 7, paddingTop: 3, paddingBottom: 3 }}
                        >
                          <Text class="text-[10.5px] text-viewer-panel-foreground/85">{name()}</Text>
                        </View>
                      )}
                    </Each>
                  </View>
                </If>

                <View class="border-t border-viewer-panel-border" style={{ paddingTop: 12, gap: 9 }}>
                  <View class="flex-row items-center justify-between gap-3">
                    <Text class="text-[11.5px] text-viewer-panel-muted">类型</Text>
                    <Text class="text-[11.5px] text-viewer-panel-foreground">{`${kindName()} · ${index() + 1} / ${items().length}`}</Text>
                  </View>
                  <If when={!!dimsText()}>
                    <View class="flex-row items-center justify-between gap-3">
                      <Text class="text-[11.5px] text-viewer-panel-muted">{current()?.kind === "video" ? "时长" : "像素"}</Text>
                      <Text class="text-[11.5px] text-viewer-panel-foreground" style={{ fontVariant: ["tabular-nums"] }}>{dimsText()}</Text>
                    </View>
                  </If>
                  <If when={!!sourceName()}>
                    <View class="flex-row items-center justify-between gap-3">
                      <Text class="text-[11.5px] text-viewer-panel-muted">来源</Text>
                      <Text class="text-[11.5px] text-viewer-panel-foreground" style={{ numberOfLines: 1 }}>{sourceName()}</Text>
                    </View>
                  </If>
                </View>
              </View>
            </Scroll>

            {/* 底部主操作区：始终可见，主按钮 + 原帖链接，与原型一致 */}
            <View
              class="shrink-0 gap-2 border-t border-viewer-panel-border"
              style={{ paddingLeft: 22, paddingRight: 22, paddingTop: 12, paddingBottom: 20 }}
            >
              <Button
                label={downloadLabel()}
                icon="download"
                variant="plate"
                size="md"
                class="w-full"
                onPress={() => downloadCurrent()}
                testID="viewer-download-info"
              />
              <If when={!!viewerState()?.meta?.sourceUrl}>
                <MediaButton
                  icon="external-link"
                  text="打开原帖"
                  label="打开原帖"
                  onPress={() => void openExternal(viewerState()?.meta?.sourceUrl ?? "")}
                  testID="viewer-open-source"
                  class="w-full h-9"
                />
              </If>
            </View>
          </View>
        </If>

        {/* 移动端底部常驻暗色信息 sheet（对齐 Luma 原型：标题、摘要与主操作） */}
        <If when={isCompact()}>
          <View
            class="shrink-0 border-t border-viewer-panel-border bg-viewer-panel"
            style={{
              paddingLeft: 16 + Math.max(0, ins().left),
              paddingRight: 16 + Math.max(0, ins().right),
              paddingTop: 13,
              paddingBottom: 12 + ins().bottom,
            }}
            testID="viewer-info"
          >
            <View class="gap-2.5">
              <View class="gap-0.5">
                <Text class="text-[19px] font-bold text-viewer-panel-foreground" style={{ numberOfLines: 1, letterSpacing: -0.3 }}>
                  {viewerState()?.title ?? ""}
                </Text>
                <Text class="text-[10.5px] text-viewer-panel-muted" style={{ numberOfLines: 1 }}>
                  {[sourceName(), viewerState()?.meta?.date, `${index() + 1} / ${items().length}`].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <If when={!!excerptText()}>
                <Text class="text-[12px] text-viewer-panel-foreground/80" style={{ lineHeight: 18, numberOfLines: 2 }}>
                  {excerptText()}
                </Text>
              </If>
              <View class="flex-row items-center gap-2 pt-0.5">
                <Button
                  label={downloadLabel()}
                  icon="download"
                  variant="plate"
                  size="sm"
                  class="flex-1"
                  onPress={() => downloadCurrent()}
                  testID="viewer-download-info"
                />
                <If when={!!viewerState()?.meta?.sourceUrl}>
                  <MediaButton
                    icon="external-link"
                    text="原帖"
                    label="打开原帖"
                    onPress={() => void openExternal(viewerState()?.meta?.sourceUrl ?? "")}
                    testID="viewer-open-source"
                    class="h-9 px-3 border border-viewer-panel-border"
                  />
                </If>
              </View>
            </View>
          </View>
        </If>
      </View>
      <ViewerMoreDialog
        open={moreOpen}
        onOpenChange={(open) => moreOpen.set(open)}
        onDownloadCurrent={downloadCurrent}
      />
    </View>
  );
}

function downloadOptionIcon(kind: string): IconName {
  if (kind === "archive") return "archive";
  if (kind === "video") return "film";
  if (kind === "image") return "images";
  return "link";
}

function ViewerMoreDialog(props: {
  open: () => boolean;
  onOpenChange: (open: boolean) => void;
  onDownloadCurrent: () => void;
}) {
  const v = () => viewerState();
  const detail = () => v()?.meta?.detail ?? null;
  const summary = () => detail()?.summary ?? null;
  const downloads = () => detail()?.downloads ?? [];
  const links = () => detail()?.links ?? [];
  const body = () => (detail()?.content || v()?.meta?.content || "").trim();
  const sourceUrl = () => v()?.meta?.sourceUrl ?? detail()?.summary.sourceUrl ?? "";

  return (
    <Dialog
      open={props.open()}
      onOpenChange={props.onOpenChange}
      title={v()?.title ?? "更多"}
      description={summary()?.excerpt ?? undefined}
      widthClass="w-[500px]"
      testID="viewer-more-dialog"
      footer={
        <Button label="关闭" variant="outline" size="sm" onPress={() => props.onOpenChange(false)} testID="viewer-more-close" />
      }
    >
      <View class="gap-4">
        <If when={!!body() && body() !== (summary()?.excerpt ?? "").trim()}>
          <View selectable>
            <Text class="text-[13px] text-foreground" style={{ lineHeight: 22 }}>
              {body()}
            </Text>
          </View>
        </If>

        <View class="gap-2">
          <Text class="text-[12px] font-semibold text-muted-foreground" style={{ letterSpacing: 0.4 }}>
            下载
          </Text>
          <View class="flex-row items-center gap-2 flex-wrap">
            <Button
              label={v()?.items[v()?.index ?? 0]?.kind === "video" ? "下载当前视频" : "下载原图"}
              icon="download"
              variant="outline"
              size="sm"
              onPress={() => props.onDownloadCurrent()}
              testID="viewer-more-download-current"
            />
            <If when={(v()?.items.length ?? 0) > 1}>
              <Button
                label="下载图集 (ZIP)"
                icon="archive"
                variant="outline"
                size="sm"
                onPress={() => {
                  const cur = v();
                  const d = summary();
                  if (cur && d) void queueAlbum(cur.pluginId, d, cur.items);
                }}
                testID="download-album"
              />
            </If>
            <If when={!!sourceUrl()}>
              <Button
                label="复制来源链接"
                icon="copy"
                variant="ghost"
                size="sm"
                onPress={() => void copyText(sourceUrl(), "来源链接已复制")}
                testID="viewer-copy-source"
              />
            </If>
          </View>
        </View>

        <If when={downloads().length > 0}>
          <View class="gap-1" testID="viewer-downloads">
            <Text class="text-[12px] font-semibold text-muted-foreground" style={{ letterSpacing: 0.4 }}>
              {`图集下载（${downloads().length}）`}
            </Text>
            <View class="border-t border-border">
              <Each of={downloads()} key={(opt, i) => `${i}-${opt.url}`}>
                {(opt, i) => (
                  <View class="gap-2 py-3 border-b border-border">
                    <View class="flex-row items-start gap-2.5">
                      <View class="items-center justify-center bg-secondary shrink-0" style={{ width: 32, height: 32, borderRadius: 9 }}>
                        <Icon name={downloadOptionIcon(opt().kind)} size={15} tone="muted" />
                      </View>
                      <View class="flex-1 gap-0.5 min-w-0">
                        <Text class="text-[13px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
                          {opt().label}
                        </Text>
                        <Text class="text-[10.5px] text-muted-foreground" style={{ numberOfLines: 2, lineHeight: 16 }}>
                          {[opt().filename, opt().size != null ? formatBytes(opt().size ?? 0) : null, opt().url].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      <Button
                        label="下载"
                        size="sm"
                        variant="ghost"
                        icon="download"
                        onPress={() => {
                          const cur = v();
                          const s = summary();
                          if (cur && s) void queueExternal(cur.pluginId, s, opt());
                        }}
                        accessibilityLabel={`下载 ${opt().label}`}
                        testID={`download-option-${i()}`}
                      />
                    </View>
                    <If when={!!opt().password}>
                      <View class="flex-row items-center gap-1.5 pl-10">
                        <Icon name="key-round" size={12} tone="warning" />
                        <Text class="flex-1 text-[12px] font-medium text-foreground" style={{ lineHeight: 18 }}>
                          {`解压密码：${opt().password ?? ""}`}
                        </Text>
                        <Button
                          label="复制"
                          size="sm"
                          variant="ghost"
                          icon="copy"
                          onPress={() => void copyText(opt().password ?? "", "解压密码已复制")}
                          testID={`download-option-password-${i()}`}
                        />
                      </View>
                    </If>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>

        <If when={links().length > 0}>
          <View class="gap-1">
            <Text class="text-[12px] font-semibold text-muted-foreground" style={{ letterSpacing: 0.4 }}>
              {`相关链接（${links().length}）`}
            </Text>
            <View class="border-t border-border">
              <Each of={links()} key={(l, i) => `${i}-${l.url}`}>
                {(l, i) => (
                  <View
                    class="flex-row items-center gap-2.5 py-3 border-b border-border"
                    role="button"
                    focusable
                    accessibilityLabel={`打开链接 ${l().label}`}
                    testID={`viewer-link-${i()}`}
                    onPress={() => void openExternal(l().url)}
                  >
                    <Icon name="link" size={14} tone="muted" />
                    <Text class="flex-1 text-[13px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
                      {l().label}
                    </Text>
                    <Icon name="external-link" size={13} tone="muted" />
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>
      </View>
    </Dialog>
  );
}
