// 帖子详情页（覆盖在主区之上）：标题/正文/媒体/下载项/链接；需要密码时提示输入，并支持解锁与重试。
import { Scroll, Text, View } from "nsh";
import { errorText, formatBytes, formatDuration } from "../format";
import {
  categoryStateFor,
  closeDetail,
  copyText,
  detailState,
  openExternal,
  openViewer,
  promptUnlock,
  queueAlbum,
  queueExternal,
  queueSingle,
  retryDetail,
  selectCategory,
} from "../store";
import type { DownloadOption, MediaItem, PostDetail } from "../types";
import { RemoteImage } from "../components/RemoteImage";
import { VideoPlayer } from "../components/VideoPlayer";
import { Badge, ErrorState, Skeleton, Surface } from "../ui/Feedback";
import { Button, IconButton } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { cx, FOCUS_RING, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, pick, safeBottom, safeInsets, safeTop, screenWidth } from "../ui/responsive";

function SectionTitle(props: { title: string; hint?: string }) {
  return (
    <View class="flex-row items-end justify-between gap-3">
      <Text class="text-[15px] font-semibold text-foreground">{props.title}</Text>
      <If when={props.hint && !isCompact()}>
        <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.hint ?? ""}
        </Text>
      </If>
    </View>
  );
}

function downloadIcon(kind: string): IconName {
  if (kind === "archive") return "archive";
  if (kind === "video") return "film";
  if (kind === "image") return "images";
  return "link";
}

function DownloadRow(props: {
  pluginId: string;
  detail: PostDetail;
  option: DownloadOption;
  index: number;
}) {
  const opt = () => props.option;
  return (
    <Surface class="p-3 gap-2.5">
      <View class="flex-row items-center gap-3">
        <View class={cx("size-9 items-center justify-center bg-muted shrink-0", RADIUS.control)}>
          <Icon name={downloadIcon(opt().kind)} size={17} tone="brass" />
        </View>
        <View class="flex-1 gap-0.5">
          <Text class="text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>
            {opt().label}
          </Text>
          <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
            {[opt().filename, opt().size != null ? formatBytes(opt().size ?? 0) : null, opt().url]
              .filter((x) => !!x)
              .join(" · ")}
          </Text>
        </View>
        <Button
          label="下载"
          size="sm"
          variant="outline"
          icon="download"
          onPress={() => void queueExternal(props.pluginId, props.detail.summary, opt())}
          accessibilityLabel={`下载 ${opt().label}`}
          testID={`download-option-${props.index}`}
        />
      </View>
      <If when={opt().password}>
        <View class={isCompact() ? "flex-row items-center gap-1.5 flex-wrap pl-0" : "flex-row items-center gap-1.5 pl-12"}>
          <Icon name="key-round" size={13} tone="brass" />
          <Text class="text-xs text-brass font-medium">{`解压密码：${opt().password ?? ""}`}</Text>
          <IconButton
            icon="copy"
            label="复制解压密码"
            size="sm"
            iconSize={12}
            onPress={() => void copyText(opt().password ?? "", "解压密码已复制")}
          />
        </View>
      </If>
    </Surface>
  );
}

function MediaBlock(props: { pluginId: string; detail: PostDetail; item: MediaItem; index: number }) {
  const item = () => props.item;
  const mediaList = () => props.detail.media;
  const summary = () => props.detail.summary;
  const open = () => openViewer(props.pluginId, summary().id, summary().title, mediaList(), props.index);
  const badge = () => {
    const it = item();
    if (it.kind === "video") return it.durationMs ? formatDuration(it.durationMs) : "视频";
    if (it.width && it.height) return `${it.width}×${it.height}`;
    return "图片";
  };
  /** 窄屏里视频按 16:9 适应当前宽度；桌面固定 384 高。 */
  const videoHeight = () => (isCompact() ? Math.min(384, Math.round(((screenWidth() - 32) * 9) / 16)) : 384);
  return (
    <View class={cx("border border-border bg-card overflow-hidden", RADIUS.card)} testID={`media-${props.index}`}>
      {() => {
        const it = item();
        if (it.kind === "video") {
          return (
            <View style={{ height: videoHeight() }} class="w-full">
              <VideoPlayer
                pluginId={props.pluginId}
                url={it.url}
                poster={it.thumb ?? null}
                fallbackDurationMs={it.durationMs ?? null}
                class="w-full h-full"
                testID={`video-${props.index}`}
              />
            </View>
          );
        }
        return (
          <View
            class={cx("relative w-full bg-muted", isCompact() ? "h-56" : "h-80", FOCUS_RING, "active:opacity-95")}
            role="button"
            focusable
            accessibilityLabel={`查看大图：${it.caption ?? `${props.index + 1}`}`}
            testID={`media-open-${props.index}`}
            onPress={open}
          >
            <RemoteImage
              pluginId={props.pluginId}
              src={it.thumb ?? it.url}
              mode="cover"
              class="w-full h-full"
              showErrorText
            />
            <View class="absolute top-2.5 left-2.5">
              <Badge tone="overlay" icon={it.kind === "video" ? "film" : "images"} label={badge()} />
            </View>
            <View class="absolute top-2.5 right-2.5">
              <Badge tone="overlay" icon="zoom-in" label="查看大图" />
            </View>
          </View>
        );
      }}
      <View class="flex-row items-center gap-2 px-3 py-2 border-t border-border">
        <Text class="flex-1 text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {item().caption ? item().caption : `${props.index + 1} / ${mediaList().length}`}
        </Text>
        <Button
          label="下载"
          size="sm"
          variant="ghost"
          icon="download"
          onPress={() => void queueSingle(props.pluginId, summary(), props.index + 1, item().url)}
          accessibilityLabel={`下载媒体 ${props.index + 1}`}
          testID={`media-download-${props.index}`}
        />
      </View>
    </View>
  );
}

function DetailLoading() {
  return (
    <View class={isCompact() ? "w-full px-4 py-4 gap-4" : "w-full max-w-4xl px-7 py-6 gap-4"}>
      <Skeleton class="h-7 w-[62%]" />
      <Skeleton class="h-4 w-[38%]" />
      <Skeleton class={isCompact() ? "w-full h-56 rounded-(--radius-card)" : "w-full h-80 rounded-(--radius-card)"} />
      <Skeleton class="h-4 w-[88%]" />
      <Skeleton class="h-4 w-[76%]" />
    </View>
  );
}

function DetailContent(props: { pluginId: string; detail: PostDetail }) {
  const d = () => props.detail;
  const summary = () => d().summary;
  const cats = () => categoryStateFor(props.pluginId).items;
  const catName = (id: string) => cats().find((c) => c.id === id)?.name ?? id;
  const catKind = (id: string) => cats().find((c) => c.id === id)?.kind ?? "category";

  return (
    <Scroll class="flex-1" contentClass="items-center" testID="detail-scroll">
      <View
        class={isCompact() ? "w-full max-w-4xl px-4 pt-4 gap-4" : "w-full max-w-4xl px-7 py-6 gap-5"}
        style={isCompact() ? { paddingBottom: 24 + safeBottom() } : undefined}
      >
        <View class="gap-2.5">
          <Text
            class={isCompact() ? "text-[20px] font-semibold text-foreground tracking-tight" : "text-[24px] font-semibold text-foreground tracking-tight"}
            style={{ lineHeight: isCompact() ? 28 : 32 }}
          >
            {summary().title}
          </Text>
          <View class="flex-row items-center gap-2 flex-wrap">
            <If when={summary().date}>
              <View class="flex-row items-center gap-1">
                <Icon name="calendar" size={12} tone="muted" />
                <Text class="text-xs text-muted-foreground">{summary().date ?? ""}</Text>
              </View>
            </If>
            <Each of={summary().categoryIds} key={(id) => id}>
              {(cid) => (
                <View
                  class={cx(
                    "flex-row items-center gap-1 h-6 px-2 border border-border bg-card",
                    RADIUS.pill,
                    FOCUS_RING,
                    motionClass("instant", "colors"),
                    "hover:bg-accent",
                  )}
                  role="button"
                  focusable
                  accessibilityLabel={`按分类 ${catName(cid())} 筛选`}
                  onPress={() =>
                    selectCategory(props.pluginId, {
                      id: cid(),
                      name: catName(cid()),
                      kind: catKind(cid()),
                    })
                  }
                  testID={`detail-cat-${cid()}`}
                >
                  <Icon name={catKind(cid()) === "tag" ? "tag" : "folder"} size={11} tone="muted" />
                  <Text class="text-[11px] text-foreground">{catName(cid())}</Text>
                </View>
              )}
            </Each>
            <If when={summary().locked}>
              <Badge tone="warning" icon="lock" label="密码帖（已解锁）" />
            </If>
          </View>
          <If when={!!summary().excerpt && summary().excerpt !== ""}>
            <Text class="text-sm text-muted-foreground" style={{ lineHeight: 22 }}>
              {summary().excerpt ?? ""}
            </Text>
          </If>
        </View>

        {/* 原帖自带的下载链接（直链或待解析）放在最前面：用户常常就是奔着网盘链接与解压密码来的。 */}
        <If when={d().downloads.length > 0}>
          <View class="gap-3" testID="detail-downloads">
            <SectionTitle title={`图集下载（${d().downloads.length}）`} hint="原帖提供的下载链接，可直接下载或跳转解析；附带解压密码" />
            <Each of={d().downloads} key={(opt, i) => `${i}-${opt.url}`}>
              {(opt, i) => <DownloadRow pluginId={props.pluginId} detail={d()} option={opt()} index={i()} />}
            </Each>
          </View>
        </If>

        <View class="flex-row items-center gap-2 flex-wrap">
          <If when={summary().sourceUrl}>
            <Button
              label="打开原帖"
              variant="outline"
              size="sm"
              icon="external-link"
              onPress={() => void openExternal(summary().sourceUrl)}
              testID="detail-open-source"
            />
          </If>
          <If when={summary().sourceUrl}>
            <Button
              label="复制来源链接"
              variant="ghost"
              size="sm"
              icon="copy"
              onPress={() => void copyText(summary().sourceUrl, "来源链接已复制")}
            />
          </If>
        </View>

        <If when={!!d().content && d().content.trim().length > 0}>
          <Surface class="p-4" selectable>
            <Text class="text-sm text-foreground" style={{ lineHeight: 24 }}>
              {d().content}
            </Text>
          </Surface>
        </If>

        <View class="gap-3">
          <SectionTitle title={`媒体（${d().media.length}）`} hint="图片可点开大图，视频可播放与拖拽进度" />
          <If when={d().media.length === 0}>
            <Surface class="px-4 py-6 items-center">
              <Text class="text-sm text-muted-foreground">该帖子没有可展示的媒体。</Text>
            </Surface>
          </If>
          <If when={d().media.length > 0}>
            <View
              class={isCompact() ? "flex-col items-stretch gap-2.5 px-3 py-3 border border-brass/30 bg-brass/8" : "flex-row items-center gap-2 px-3 py-2.5 border border-brass/30 bg-brass/8"}
              style={{ borderRadius: 10 }}
            >
              <View class={isCompact() ? "flex-row items-start gap-2" : "flex-1 flex-row items-center gap-2"}>
                <Icon name="package" size={16} tone="brass" />
                <Text class="flex-1 text-xs text-foreground" style={{ lineHeight: 18 }}>
                  {`共 ${d().media.length} 个媒体，可一键打包为 ZIP 下载；单个媒体也可单独保存。`}
                </Text>
              </View>
              <Button
                label="下载图集 (ZIP)"
                size="sm"
                variant="brass"
                icon="archive"
                onPress={() => void queueAlbum(props.pluginId, summary(), d().media)}
                testID="download-album"
              />
            </View>
          </If>
          <View class="gap-3">
            <Each of={d().media} key={(m) => m.url}>
              {(m, i) => <MediaBlock pluginId={props.pluginId} detail={d()} item={m()} index={i()} />}
            </Each>
          </View>
        </View>

        <If when={d().links.length > 0}>
          <View class="gap-3">
            <SectionTitle title={`相关链接（${d().links.length}）`} />
            <Surface class="overflow-hidden">
              <Each of={d().links} key={(l, i) => `${i}-${l.url}`}>
                {(l, i) => (
                  <View
                    class={cx(
                      "flex-row items-center gap-2.5 px-3.5",
                      pick("h-10", "h-12"),
                      FOCUS_RING,
                      motionClass("instant", "colors"),
                      "hover:bg-accent active:bg-accent",
                    )}
                    role="button"
                    focusable
                    accessibilityLabel={`打开链接 ${l().label}`}
                    testID={`detail-link-${i()}`}
                    onPress={() => void openExternal(l().url)}
                  >
                    <Icon name="link" size={14} tone="muted" />
                    <Text class="flex-1 text-sm text-foreground" style={{ numberOfLines: 1 }}>
                      {l().label}
                    </Text>
                    <If when={!isCompact()}>
                      <Text class="text-[11px] text-muted-foreground max-w-64" style={{ numberOfLines: 1 }}>
                        {l().url}
                      </Text>
                    </If>
                    <Icon name="external-link" size={13} tone="muted" />
                  </View>
                )}
              </Each>
            </Surface>
          </View>
        </If>
      </View>
    </Scroll>
  );
}

export function DetailPage() {
  const d = detailState;
  const headerTitle = () => {
    const st = d();
    if (st.status === "ready" && st.data) return st.data.summary.title;
    if (st.status === "loading") return "正在打开…";
    return "图集详情";
  };

  return (
    <View class={cx("absolute inset-0 z-20 flex flex-col bg-background")} testID="detail-page">
      <View
        class="flex-row items-center gap-2 h-13 border-b border-border bg-background shrink-0"
        style={{
          paddingTop: safeTop(),
          paddingLeft: (isCompact() ? 8 : 16) + Math.max(0, safeInsets().left),
          paddingRight: (isCompact() ? 8 : 16) + Math.max(0, safeInsets().right),
          height: 52 + safeTop(),
        }}
      >
        <Button label="返回列表" variant="ghost" size="sm" icon="arrow-left" onPress={() => closeDetail()} testID="detail-back" />
        <Text class="flex-1 text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>
          {headerTitle()}
        </Text>
        {() => {
          const st = d();
          if (st.status === "ready" && st.data && st.data.summary.sourceUrl) {
            return (
              <IconButton
                icon="external-link"
                label="在浏览器中打开原帖"
                variant="ghost"
                onPress={() => void openExternal(st.data?.summary.sourceUrl ?? "")}
              />
            );
          }
          return null;
        }}
      </View>

      {() => {
        const st = d();
        if (st.status === "loading") {
          return <DetailLoading />;
        }
        if (st.status === "error" || !st.data) {
          if (st.passwordRequired) {
            return (
              <View class={isCompact() ? "flex-1 items-center justify-center gap-3 px-4 py-8" : "flex-1 items-center justify-center gap-3 px-8 py-12"}>
                <View class="size-14 items-center justify-center bg-brass/15 rounded-(--radius-card)">
                  <Icon name="lock" size={26} tone="brass" />
                </View>
                <Text class="text-base font-semibold text-foreground">此图集需要访问密码</Text>
                <Text class="text-sm text-muted-foreground text-center max-w-96" style={{ lineHeight: 21 }}>
                  输入帖子提供的访问密码后，即可查看媒体与下载项。密码只用于本次解锁，不会上传到别处。
                </Text>
                <View class="flex-row items-center justify-center gap-2 mt-1 flex-wrap">
                  <Button label="输入密码" icon="key-round" onPress={() => promptUnlock()} testID="detail-unlock" />
                  <Button label="返回列表" variant="outline" onPress={() => closeDetail()} />
                </View>
              </View>
            );
          }
          return (
            <ErrorState
              title="详情加载失败"
              message={st.error ? errorText(st.error) : "未知错误"}
              onRetry={() => retryDetail()}
            >
              <Button label="返回列表" variant="outline" size="sm" onPress={() => closeDetail()} />
            </ErrorState>
          );
        }
        return <DetailContent pluginId={st.pluginId ?? ""} detail={st.data} />;
      }}
    </View>
  );
}
