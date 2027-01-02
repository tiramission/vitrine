// 灯箱查看器（覆盖全窗口）：图片缩放/平移、视频播放、前后切换、下载当前媒体；Esc 关闭、←/→ 切换。
// 触屏（Android）：原生双指捏合缩放（pinch={{ scale }} 绑定 AnimatedValue，跟手无跳变）、
// 双击在触点处放大/还原、放大后单指拖动平移、未放大时左右滑动切换、邻图预取与尺寸记忆避免切图白屏。
import { createAnimatedValue, Easing, effect, Image, keymap, Scroll, signal, Text, token, untracked, View, windowSize } from "nsh";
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
  setViewerFullscreen,
  viewerFullscreen,
  viewerJump,
  viewerMove,
  viewerState,
} from "../store";
import type { DownloadOption, MediaItem, PostDetail } from "../types";
import { VideoPlayer } from "../components/VideoPlayer";
import { RemoteImage } from "../components/RemoteImage";
import { WindowControls } from "../components/WindowControls";
import { Icon, type IconName } from "../ui/Icon";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Spinner } from "../ui/Feedback";
import { cx, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isDesktop, isTouch, safeInsets } from "../ui/responsive";

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
/** 紧凑布局顶部查看器信息栏高度（不含状态栏安全区）。 */
const COMPACT_HEADER = 48;
/** 紧凑布局底部常驻作品信息条的估算高度（含内边距，不含手势安全区）。 */
const COMPACT_SHEET_HEIGHT = 64;
/** 桌面右侧可呼出的暗色信息抽屉宽度（默认收起，不占用媒体舞台）。 */
const INFO_PANEL_WIDTH = 328;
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
      { translateX: props.panX() },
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

/**
 * 左右滑动时露出的相邻媒体预览：图片直接显示本地缓存，视频只显示海报与播放图标，
 * 避免为了预览去下载整段视频；未缓存完成时保留暗房底色，不阻塞当前手势。
 */
function SwipePreview(props: { pluginId: string; item: MediaItem }) {
  const src = () => (props.item.kind === "video" ? (props.item.thumb ?? null) : props.item.url);
  const path = () => {
    const u = src();
    if (!u) return null;
    const e = mediaStates()[mediaKey(props.pluginId, u)];
    return e && e.status === "ready" ? (e.path ?? null) : null;
  };
  return (
    <View class="relative w-full h-full items-center justify-center bg-viewer">
      <If when={path()}>
        {(p) => (
          <Image
            src={p()}
            class="w-full h-full"
            fadeDuration={0}
            style={{ objectFit: "contain", opacity: props.item.kind === "video" ? 0.85 : 1 }}
          />
        )}
      </If>
      <If when={props.item.kind === "video"}>
        <View class="absolute inset-0 items-center justify-center" style={{ pointerEvents: "none" }}>
          <View class="items-center justify-center rounded-full bg-viewer/70 size-12">
            <Icon name="play" size={20} tone="onMedia" />
          </View>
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
  /** 滑动轨道偏移（原生动画值，逐帧跟手不触发 JS 重渲染）。 */
  const swipeX = createAnimatedValue(0);
  /** 当前舞台宽度（点）：相邻页面按它左右排布，松手时滑到整页宽度再切换媒体。 */
  const stageW = signal(0);
  const imageFailed = signal(false);
  /** 「更多」对话框：收纳完整正文、图集下载与相关链接，保持主查看器安静。 */
  const moreOpen = signal(false);
  /** 桌面右侧信息抽屉：默认收起，媒体优先；用户点「信息」时再呼出。 */
  const infoOpen = signal(false);
  /** 信息抽屉里的正文是否展开全文（默认折叠为 4 行，避免长文占满抽屉）。 */
  const bodyExpanded = signal(false);
  /** 原生双指捏合的实时倍率：Android 在 UI 线程直接驱动它，松手时再提交到 zoom 状态。 */
  const pinchScale = createAnimatedValue(1);

  // 拖动 / 捏合 / 双击的瞬时状态（不进渲染，不需要响应式）。
  let dragStartX = 0;
  let dragStartY = 0;
  let dragPanX = 0;
  let dragPanY = 0;
  let touchStartX = 0;
  let touchStartY = 0;
  let hasTouchStart = false;
  let lastMoveX = 0;
  let lastMoveAt = 0;
  /** 递增令牌用于取消过期的滑出动画，避免快速连续切换时串页。 */
  let swipeToken = 0;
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
      swipeToken++;
      swipeX.set(0);
      setViewerFullscreen(false);
      imageFailed.set(false);
      bodyExpanded.set(false);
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
      const n = list.length;
      if (n > 1) {
        for (const offset of [-1, 1]) {
          const nb = list[((idx + offset) % n + n) % n];
          if (!nb) continue;
          const src = nb.kind === "video" ? nb.thumb : nb.url;
          if (!src) continue;
          const st = mediaStates()[mediaKey(id, src)];
          if (!st) void ensureMedia(id, src);
        }
      }
    });
  });

  keymap.bind("arrowleft", () => viewerMove(-1));
  keymap.bind("arrowright", () => viewerMove(1));
  keymap.bind("escape", () => {
    if (viewerFullscreen()) {
      setViewerFullscreen(false);
      return;
    }
    closeViewer();
  });
  keymap.bind("mod+0", () => fitToScreen());
  keymap.bind("mod+1", () => actualSize());

  const isImage = () => {
    const it = current();
    return !!it && it.kind !== "video";
  };
  /** 当前是否真的处于视频全屏（切到图片或关闭查看器时立即失效）。 */
  const fullscreenNow = () => viewerFullscreen() && current()?.kind === "video";
  const neighborItem = (delta: number): MediaItem | null => {
    const list = items();
    if (list.length < 2) return null;
    const n = list.length;
    return list[((index() + delta) % n + n) % n] ?? null;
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
      side: 88 + (infoOpen() ? INFO_PANEL_WIDTH : 0),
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
  // 系统 caption 已关闭（titleBar.controls = "app"），查看器顶栏右侧直接由自绘 WindowControls 收尾，不再额外预留 100px。
  const headerPadRight = () => (isCompact() ? 12 : 16) + Math.max(0, ins().right);

  const categoryNames = () => {
    const d = viewerState()?.meta?.detail;
    if (!d || d.summary.categoryIds.length === 0) return [];
    const cats = categoryStateFor(pluginId()).items;
    return d.summary.categoryIds.map((id) => cats.find((c) => c.id === id)?.name ?? id).filter(Boolean);
  };
  const downloadLabel = () => (current()?.kind === "video" ? "下载视频" : "下载原图");
  const sourceName = () => activeSite()?.name ?? "";
  const dimsText = () => {
    const it = current();
    if (!it || it.kind === "video") return it?.durationMs ? formatDuration(it.durationMs) : "";
    const n = natural();
    if (n) return `${n.w} × ${n.h}`;
    return it.width && it.height ? `${it.width} × ${it.height}` : "";
  };
  const detailSpecText = () => {
    const it = current();
    if (!it) return "";
    const kind = it.kind === "video" ? "视频" : "图片";
    return [kind, dimsText(), ...categoryNames()].filter(Boolean).join(" · ");
  };

  return (
    <View class="absolute inset-0 z-40 flex flex-col bg-viewer" testID="viewer">
      <If when={!fullscreenNow()}>
        <View
          class="flex-row items-center shrink-0"
          desktop={{ windowDrag: true }}
          testID="viewer-header"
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
        </If>
        <MediaButton
          icon="info"
          label={isCompact() ? "查看作品详情与下载" : infoOpen() ? "收起作品信息" : "展开作品信息"}
          onPress={() => {
            if (isCompact()) moreOpen.set(true);
            else infoOpen.set(!infoOpen());
          }}
          testID="viewer-info-toggle"
          class={isCompact() ? "size-10" : cx("size-9", infoOpen() && "bg-on-media/15")}
        />
        <If when={!isCompact()}>
          <MediaButton
            icon="ellipsis"
            label="更多操作与下载"
            onPress={() => moreOpen.set(true)}
            testID="viewer-more"
            class="size-9"
          />
        </If>
        <If when={isDesktop()}>
          <View class="shrink-0 flex-row items-center" style={{ marginLeft: isCompact() ? 2 : 6 }}>
            <WindowControls tone="media" compact={isCompact()} testIDPrefix="viewer-window" />
          </View>
        </If>
      </View>
      </If>

      <View class={isCompact() ? "flex-1 flex-col min-h-0" : "flex-1 flex-row min-h-0"}>
        <View class={isCompact() ? "flex-1 flex-col min-h-0 relative" : "flex-1 flex-col min-h-0"}>
          <View class="flex-1 flex-row items-center min-h-0">
            <If when={!isCompact() && !fullscreenNow()}>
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
              onLayout={(e) => {
                const w = Math.round(e.bounds.size.width);
                if (w > 0 && w !== stageW()) stageW.set(w);
              }}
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
              onTouchStartCapture={(e) => {
                touchStartX = e.pageX;
                touchStartY = e.pageY;
                hasTouchStart = true;
              }}
              onMoveShouldSetResponder={(_e, g) => {
                if (
                  !isTouch() ||
                  pinching ||
                  fullscreenNow() ||
                  Date.now() - lastPinchEndAt <= 120 ||
                  g.numberActiveTouches > 1
                ) {
                  return false;
                }
                const zoomed = isImage() && isZoomed();
                if (zoomed) return Math.abs(g.dx) > 3 || Math.abs(g.dy) > 3;
                // 图片与视频都只在横向主导时接管：视频上的横向滑动切媒体，纵向/控制条交互不被抢走。
                return items().length > 1 && Math.abs(g.dx) > 3 && Math.abs(g.dx) > Math.abs(g.dy) * 0.9;
              }}
              onResponderGrant={(e) => {
                dragStartX = hasTouchStart ? touchStartX : e.pageX;
                dragStartY = hasTouchStart ? touchStartY : e.pageY;
                hasTouchStart = false;
                dragPanX = panX();
                dragPanY = panY();
                lastMoveX = dragStartX;
                lastMoveAt = Date.now();
                swipeToken++;
                swipeX.set(0);
              }}
              onResponderMove={(e) => {
                if (pinching) return;
                const dx = e.pageX - dragStartX;
                const dy = e.pageY - dragStartY;
                if (isImage() && isZoomed()) {
                  panTo(dragPanX + dx, dragPanY + dy);
                  return;
                }
                if (fullscreenNow()) return;
                if (items().length > 1) {
                  swipeX.set(dx);
                  lastMoveX = e.pageX;
                  lastMoveAt = Date.now();
                }
              }}
              onResponderRelease={(e) => {
                hasTouchStart = false;
                if (pinching || (isImage() && isZoomed())) {
                  swipeToken++;
                  swipeX.set(0);
                  return;
                }
                const dx = e.pageX - dragStartX;
                const dy = e.pageY - dragStartY;
                const now = Date.now();
                const vx = now - lastMoveAt > 0 ? (e.pageX - lastMoveX) / (now - lastMoveAt) : 0;
                if (fullscreenNow() || items().length < 2) {
                  swipeToken++;
                  swipeX.set(0);
                  return;
                }
                const w = stageW() || windowSize().width;
                const threshold = Math.min(96, Math.max(52, w * 0.22));
                const horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
                const fling = Math.abs(vx) > 0.35 && Math.abs(dx) > 20;
                if (horizontal && (Math.abs(dx) > threshold || fling)) {
                  const dir = dx < 0 ? 1 : -1;
                  const target = dir === 1 ? -w : w;
                  const token = ++swipeToken;
                  void swipeX.timing(target, { duration: 170, easing: Easing.out(Easing.cubic) }).then(({ finished }) => {
                    if (!finished || token !== swipeToken) return;
                    viewerMove(dir);
                  });
                  return;
                }
                swipeToken++;
                void swipeX.timing(0, { duration: 150, easing: Easing.out(Easing.cubic) });
              }}
              onResponderTerminate={() => {
                hasTouchStart = false;
                swipeToken++;
                swipeX.set(0);
              }}
              onResponderTerminationRequest={() => false}
              testID="viewer-stage"
            >
              <If when={stageW() > 0 && items().length > 1}>
                <View
                  class="absolute top-0 bottom-0 overflow-hidden"
                  style={{
                    left: -stageW(),
                    width: stageW(),
                    transform: [{ translateX: swipeX }],
                  }}
                  testID="viewer-swipe-prev"
                >
                  {() => {
                    const it = neighborItem(-1);
                    return it ? <SwipePreview pluginId={pluginId()} item={it} /> : null;
                  }}
                </View>
              </If>
              <If when={stageW() > 0 && items().length > 1}>
                <View
                  class="absolute top-0 bottom-0 overflow-hidden"
                  style={{
                    left: stageW(),
                    width: stageW(),
                    transform: [{ translateX: swipeX }],
                  }}
                  testID="viewer-swipe-next"
                >
                  {() => {
                    const it = neighborItem(1);
                    return it ? <SwipePreview pluginId={pluginId()} item={it} /> : null;
                  }}
                </View>
              </If>
              <View
                class="absolute inset-0 items-center justify-center"
                style={{ transform: [{ translateX: swipeX }] }}
              >
                {() => {
                  const it = current();
                  if (!it) return null;
                  if (it.kind === "video") {
                    return (
                      <Each of={[it]} key={(m) => m.url}>
                        {(m) => (
                          <View
                            class={
                              fullscreenNow()
                                ? "flex-1 w-full"
                                : isCompact()
                                  ? "flex-1 w-full px-3 pt-2"
                                  : "flex-1 w-full px-6 py-5"
                            }
                            style={fullscreenNow() ? { paddingBottom: ins().bottom } : undefined}
                          >
                            <VideoPlayer
                              pluginId={pluginId()}
                              url={m().url}
                              poster={m().thumb ?? null}
                              fallbackDurationMs={m().durationMs ?? null}
                              class="flex-1 w-full"
                              testID="viewer-video"
                              fullscreen={fullscreenNow}
                              onToggleFullscreen={() => setViewerFullscreen(!viewerFullscreen())}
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
                          pinchScale={pinchScale}
                          imageFailed={imageFailed}
                          setImageFailed={(failed) => imageFailed.set(failed)}
                        />
                      )}
                    </Each>
                  );
                }}
              </View>
            </View>
            <If when={!isCompact() && !fullscreenNow()}>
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
          <If when={!isCompact() && !fullscreenNow() && items().length > 0}>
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

        {/* 桌面右侧可呼出的信息抽屉：默认收起，媒体优先；操作前置、正文可折叠、附加下载可复制密码 */}
        <If when={!isCompact() && infoOpen() && !fullscreenNow()}>
          <View
            class="flex-col shrink-0 border-l border-viewer-panel-border bg-viewer-panel"
            style={{ width: INFO_PANEL_WIDTH }}
            testID="viewer-info"
          >
            <View class="flex-row items-center justify-between shrink-0" style={{ paddingLeft: 20, paddingRight: 10, height: 46 }}>
              <Text class="text-[10.5px] font-medium text-viewer-panel-muted" style={{ letterSpacing: 1, fontFamily: token("font-mono") }}>
                作品信息
              </Text>
              <MediaButton icon="x" label="收起作品信息" onPress={() => infoOpen.set(false)} testID="viewer-info-close" class="size-8" />
            </View>
            <Scroll class="flex-1" testID="viewer-info-scroll">
              <View style={{ paddingLeft: 20, paddingRight: 20, paddingTop: 2, paddingBottom: 24 }}>
                <ViewerDetails
                  variant="drawer"
                  bodyExpanded={bodyExpanded}
                  onToggleBody={() => bodyExpanded.set(!bodyExpanded())}
                  onDownloadCurrent={downloadCurrent}
                  specText={detailSpecText}
                />
              </View>
            </Scroll>
          </View>
        </If>

        {/* 移动端底部极简信息条：只留标题、页码与下载 / 原帖小图标；详情与下载列表在「信息 / 更多」对话框 */}
        <If when={isCompact() && !fullscreenNow()}>
          <View
            class="shrink-0 flex-row items-center gap-2 border-t border-viewer-panel-border bg-viewer-panel"
            style={{
              paddingLeft: 16 + Math.max(0, ins().left),
              paddingRight: 10 + Math.max(0, ins().right),
              paddingTop: 10,
              paddingBottom: 10 + ins().bottom,
              minHeight: COMPACT_SHEET_HEIGHT + ins().bottom,
            }}
            testID="viewer-info"
          >
            <View class="flex-1 min-w-0 gap-0.5">
              <Text class="text-[14px] font-semibold text-viewer-panel-foreground" style={{ numberOfLines: 1 }}>
                {viewerState()?.title ?? ""}
              </Text>
              <Text class="text-[10.5px] text-viewer-panel-muted" style={{ numberOfLines: 1 }}>
                {[sourceName(), `${index() + 1} / ${items().length}`].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <MediaButton icon="download" label={downloadLabel()} onPress={() => downloadCurrent()} testID="viewer-download-info" class="size-10" />
            <If when={!!viewerState()?.meta?.sourceUrl}>
              <MediaButton
                icon="external-link"
                label="打开原帖"
                onPress={() => void openExternal(viewerState()?.meta?.sourceUrl ?? "")}
                testID="viewer-open-source"
                class="size-10"
              />
            </If>
          </View>
        </If>
      </View>
      <ViewerMoreDialog
        open={moreOpen}
        onOpenChange={(open) => moreOpen.set(open)}
        onDownloadCurrent={downloadCurrent}
        specText={detailSpecText}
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
  specText: () => string;
}) {
  const v = () => viewerState();
  const detail = () => v()?.meta?.detail ?? null;
  const summary = () => detail()?.summary ?? null;
  const excerpt = () => (summary()?.excerpt || v()?.meta?.excerpt || "").trim();

  return (
    <Dialog
      open={props.open()}
      onOpenChange={props.onOpenChange}
      title={v()?.title ?? "作品详情"}
      description={excerpt() || undefined}
      widthClass="w-[500px]"
      testID="viewer-more-dialog"
      footer={
        <Button label="关闭" variant="outline" size="sm" onPress={() => props.onOpenChange(false)} testID="viewer-more-close" />
      }
    >
      <ViewerDetails
        variant="dialog"
        onDownloadCurrent={props.onDownloadCurrent}
        specText={props.specText}
      />
    </Dialog>
  );
}

/**
 * 作品详情内容：桌面右侧抽屉与「作品详情」对话框共用同一套信息层级。
 * 画廊优先：标题与元信息 → 便捷操作 → 可折叠正文 → 规格 / 分类 → 附加下载（含解压密码复制）→ 相关链接。
 * 原帖链接只出现一次（快捷操作），相关链接里重复的 sourceUrl 会被过滤掉。
 */
function ViewerDetails(props: {
  variant: "drawer" | "dialog";
  bodyExpanded?: () => boolean;
  onToggleBody?: () => void;
  onDownloadCurrent: () => void;
  specText: () => string;
}) {
  const drawer = () => props.variant === "drawer";
  const v = () => viewerState();
  const pluginId = () => v()?.pluginId ?? "";
  const it = (): MediaItem | null => {
    const cur = v();
    if (!cur) return null;
    return cur.items[cur.index] ?? null;
  };
  const detail = (): PostDetail | null => v()?.meta?.detail ?? null;
  const summary = () => detail()?.summary ?? null;
  const downloads = () => detail()?.downloads ?? [];
  const sourceUrl = () => v()?.meta?.sourceUrl ?? detail()?.summary.sourceUrl ?? "";
  const links = () => (detail()?.links ?? []).map((l, i) => ({ l, i })).filter((x) => x.l.url !== sourceUrl());
  const excerpt = () => {
    const ex = (summary()?.excerpt || v()?.meta?.excerpt || "").trim();
    return ex || (it()?.caption ?? "").trim();
  };
  const body = () => (detail()?.content || v()?.meta?.content || "").trim();
  const metaLine = () => {
    const cur = v();
    if (!cur) return "";
    return [activeSite()?.name ?? "", cur.meta?.date, `${cur.index + 1} / ${cur.items.length}`].filter(Boolean).join(" · ");
  };
  const downloadLabel = () => (it()?.kind === "video" ? "下载视频" : "下载原图");
  const canExpandBody = () => body().length > 48 || body().includes("\n");
  const expanded = () => (props.bodyExpanded ? props.bodyExpanded() : false);
  const openSource = () => {
    const url = sourceUrl();
    if (url) void openExternal(url);
  };
  const downloadAlbum = () => {
    const cur = v();
    const d = summary();
    if (cur && d) void queueAlbum(cur.pluginId, d, cur.items);
  };
  const downloadOption = (opt: DownloadOption) => {
    const cur = v();
    const s = summary();
    if (cur && s) void queueExternal(cur.pluginId, s, opt);
  };

  const fg = () => (drawer() ? "text-viewer-panel-foreground" : "text-foreground");
  const muted = () => (drawer() ? "text-viewer-panel-muted" : "text-muted-foreground");
  const divider = () => (drawer() ? "border-viewer-panel-border" : "border-border");
  const iconTone = (): "onMedia" | "muted" => (drawer() ? "onMedia" : "muted");
  const sectionLabel = () =>
    drawer() ? "text-[10.5px] font-medium text-viewer-panel-muted" : "text-[12px] font-semibold text-muted-foreground";

  return (
    <View class={drawer() ? "gap-4" : "gap-4"}>
      <If when={drawer()}>
        <View class="gap-1">
          <Text class="text-[18px] font-bold text-viewer-panel-foreground" style={{ lineHeight: 24, letterSpacing: -0.3 }} testID="viewer-title">
            {v()?.title ?? ""}
          </Text>
          <Text class="text-[11px] text-viewer-panel-muted" style={{ numberOfLines: 1 }}>
            {metaLine()}
          </Text>
        </View>
      </If>

      <If when={drawer()}>
        <View class="flex-row items-center gap-1.5 flex-wrap">
          <MediaButton
            icon="download"
            text={downloadLabel()}
            label={downloadLabel()}
            onPress={() => props.onDownloadCurrent()}
            testID="viewer-download-info"
            class="h-8 px-2.5 border border-viewer-panel-border"
          />
          <If when={(v()?.items.length ?? 0) > 1}>
            <MediaButton
              icon="archive"
              text="本地打包"
              label="本地打包下载 ZIP"
              onPress={downloadAlbum}
              testID="viewer-drawer-album"
              class="h-8 px-2.5 border border-viewer-panel-border"
            />
          </If>
          <If when={!!sourceUrl()}>
            <MediaButton
              icon="external-link"
              text="原帖"
              label="打开原帖"
              onPress={openSource}
              testID="viewer-open-source"
              class="h-8 px-2.5 border border-viewer-panel-border"
            />
          </If>
        </View>
      </If>
      <If when={!drawer()}>
        <View class="flex-row items-center gap-2 flex-wrap">
          <Button
            label={downloadLabel()}
            icon="download"
            variant="outline"
            size="sm"
            onPress={() => props.onDownloadCurrent()}
            testID="viewer-more-download-current"
          />
          <If when={(v()?.items.length ?? 0) > 1}>
            <Button
              label="本地打包 ZIP"
              icon="archive"
              variant="outline"
              size="sm"
              onPress={downloadAlbum}
              testID="download-album"
            />
          </If>
          <If when={!!sourceUrl()}>
            <Button
              label="打开原帖"
              icon="external-link"
              variant="ghost"
              size="sm"
              onPress={openSource}
              testID="viewer-more-open-source"
            />
            <Button
              label="复制原帖链接"
              icon="copy"
              variant="ghost"
              size="sm"
              onPress={() => void copyText(sourceUrl(), "来源链接已复制")}
              testID="viewer-copy-source"
            />
          </If>
        </View>
      </If>

      <If when={drawer() && !!excerpt()}>
        <Text class="text-[12px] text-viewer-panel-foreground/80" style={{ lineHeight: 19, numberOfLines: 2 }}>
          {excerpt()}
        </Text>
      </If>

      <If when={!!body() && body() !== excerpt()}>
        <If when={drawer() && !expanded()}>
          <View selectable>
            <Text class="text-[12px] text-viewer-panel-foreground/70" style={{ lineHeight: 19, numberOfLines: 4 }}>
              {body()}
            </Text>
          </View>
        </If>
        <If when={!drawer() || expanded()}>
          <View selectable>
            <Text
              class={drawer() ? "text-[12px] text-viewer-panel-foreground/70" : "text-[13px] text-foreground"}
              style={{ lineHeight: drawer() ? 19 : 22 }}
            >
              {body()}
            </Text>
          </View>
        </If>
        <If when={drawer() && canExpandBody()}>
          <View
            class="flex-row items-center"
            style={{ paddingTop: 2, paddingBottom: 2 }}
            role="button"
            focusable
            accessibilityLabel={expanded() ? "收起正文" : "展开全文"}
            testID="viewer-body-toggle"
            onPress={() => props.onToggleBody?.()}
          >
            <Text class="text-[11px] font-medium text-viewer-panel-foreground/80">{expanded() ? "收起正文" : "展开全文"}</Text>
          </View>
        </If>
      </If>

      <If when={!!props.specText()}>
        <Text class={cx(muted(), drawer() ? "text-[11px]" : "text-[11.5px]")} style={{ lineHeight: 18 }} testID="viewer-spec">
          {props.specText()}
        </Text>
      </If>

      <If when={downloads().length > 0}>
        <View
          class={cx("gap-1.5 border-t", divider())}
          style={{ paddingTop: 12 }}
          testID={drawer() ? "viewer-downloads-drawer" : "viewer-downloads"}
        >
          <Text class={cx(sectionLabel())} style={drawer() ? { letterSpacing: 1, fontFamily: token("font-mono") } : { letterSpacing: 0.4 }}>
            {drawer() ? "附加下载" : `附加下载（${downloads().length}）`}
          </Text>
          <If when={drawer()}>
            <Each of={downloads()} key={(opt, i) => `${i}-${opt.url}`}>
              {(opt, i) => (
                <View class="gap-1" style={{ paddingTop: 3, paddingBottom: 3 }}>
                  <View class="flex-row items-center gap-2">
                    <View class="flex-1 min-w-0 gap-0.5">
                      <Text class="text-[12px] text-viewer-panel-foreground" style={{ numberOfLines: 1 }}>
                        {opt().label}
                      </Text>
                      <Text class="text-[10px] text-viewer-panel-muted" style={{ numberOfLines: 1 }}>
                        {[opt().filename, opt().size != null ? formatBytes(opt().size ?? 0) : null].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                    <MediaButton
                      icon={downloadOptionIcon(opt().kind)}
                      label={`下载 ${opt().label}`}
                      onPress={() => downloadOption(opt())}
                      testID={`viewer-drawer-option-${i()}`}
                      class="size-8"
                    />
                  </View>
                  <If when={!!opt().password}>
                    <View class="flex-row items-center gap-1">
                      <Text class="flex-1 text-[10.5px] text-viewer-panel-muted" style={{ numberOfLines: 1 }}>
                        {`解压密码：${opt().password ?? ""}`}
                      </Text>
                      <MediaButton
                        icon="copy"
                        label="复制解压密码"
                        onPress={() => void copyText(opt().password ?? "", "解压密码已复制")}
                        testID={`viewer-drawer-password-${i()}`}
                        class="h-7 min-w-7 px-1"
                      />
                    </View>
                  </If>
                </View>
              )}
            </Each>
          </If>
          <If when={!drawer()}>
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
                        onPress={() => downloadOption(opt())}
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
          </If>
        </View>
      </If>

      <If when={links().length > 0}>
        <If when={drawer()}>
          <View class={cx("gap-1.5 border-t", divider())} style={{ paddingTop: 12 }}>
            <Text class={cx(sectionLabel())} style={{ letterSpacing: 1, fontFamily: token("font-mono") }}>
              相关链接
            </Text>
            <Each of={links()} key={(x) => `${x.i}-${x.l.url}`}>
              {(x) => (
                <View
                  class="flex-row items-center justify-between gap-2"
                  style={{ paddingTop: 4, paddingBottom: 4 }}
                  role="button"
                  focusable
                  accessibilityLabel={`打开链接 ${x().l.label}`}
                  testID={`viewer-drawer-link-${x().i}`}
                  onPress={() => void openExternal(x().l.url)}
                >
                  <Text class="flex-1 text-[12px] text-viewer-panel-foreground" style={{ numberOfLines: 1 }}>
                    {x().l.label}
                  </Text>
                  <Icon name="external-link" size={11} tone={iconTone()} />
                </View>
              )}
            </Each>
          </View>
        </If>
        <If when={!drawer()}>
          <View class="gap-1">
            <Text class={cx(sectionLabel())} style={{ letterSpacing: 0.4 }}>
              {`相关链接（${links().length}）`}
            </Text>
            <View class="border-t border-border">
              <Each of={links()} key={(x) => `${x.i}-${x.l.url}`}>
                {(x) => (
                  <View
                    class="flex-row items-center gap-2.5 py-3 border-b border-border"
                    role="button"
                    focusable
                    accessibilityLabel={`打开链接 ${x().l.label}`}
                    testID={`viewer-link-${x().i}`}
                    onPress={() => void openExternal(x().l.url)}
                  >
                    <Icon name="link" size={14} tone="muted" />
                    <Text class="flex-1 text-[13px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
                      {x().l.label}
                    </Text>
                    <Icon name="external-link" size={13} tone="muted" />
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>
      </If>
    </View>
  );
}
