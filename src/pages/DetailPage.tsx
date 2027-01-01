// 帖子详情页（方案 C · 棱镜 Prism，覆盖在主区之上）：标题/正文/媒体/下载项/链接；
// 需要密码时提示输入，并支持解锁与重试。保留全部协议字段与原有测试标识。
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
import { isCompact, isPhone, isTouch, pick, safeBottom, safeInsets, safeTop, screenWidth } from "../ui/responsive";

function SectionTitle(props: { title: string; hint?: string }) {
  return (
    <View class="flex-row items-end justify-between gap-3">
      <Text class={cx("font-bold text-foreground tracking-tight", pick("text-[17px]", "text-[19px]"))}>{props.title}</Text>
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
  const meta = () =>
    [opt().filename, opt().size != null ? formatBytes(opt().size ?? 0) : null, opt().url]
      .filter((x) => !!x)
      .join(" · ");
  return (
    <Surface class="p-3.5 gap-2.5">
      <View class="flex-row items-center gap-2.5">
        <View class={cx("items-center justify-center bg-primary/12 shrink-0", isTouch() ? "size-10" : "size-10", RADIUS.control)}>
          <Icon name={downloadIcon(opt().kind)} size={isTouch() ? 18 : 17} tone="primary" />
        </View>
        <View class="flex-1 gap-1">
          <Text class={cx("font-bold text-foreground", pick("text-sm", "text-[15px]"))} style={{ numberOfLines: 1 }}>
            {opt().label}
          </Text>
          <Text
            class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))}
            style={{ numberOfLines: isCompact() ? 2 : 1, lineHeight: 17 }}
          >
            {meta()}
          </Text>
        </View>
        <If when={!isCompact()}>
          <Button
            label="下载"
            size="sm"
            variant="outline"
            icon="download"
            onPress={() => void queueExternal(props.pluginId, props.detail.summary, opt())}
            accessibilityLabel={`下载 ${opt().label}`}
            testID={`download-option-${props.index}`}
          />
        </If>
      </View>
      <If when={opt().password}>
        <View class={cx("flex-row items-center gap-1.5 flex-wrap", isCompact() ? "rounded-(--radius) bg-warning/10 border border-warning/25 px-3 py-1" : "pl-14")}>
          <Icon name="key-round" size={isTouch() ? 15 : 13} tone="warning" />
          <Text class={cx("flex-1 text-warning font-semibold", pick("text-xs", "text-[13px]"))} style={{ lineHeight: 20 }}>
            {`解压密码：${opt().password ?? ""}`}
          </Text>
          <IconButton
            icon="copy"
            label="复制解压密码"
            size="sm"
            iconSize={12}
            onPress={() => void copyText(opt().password ?? "", "解压密码已复制")}
          />
        </View>
      </If>
      <If when={isCompact()}>
        <Button
          label="下载"
          size="md"
          variant="primary"
          icon="download"
          class="w-full"
          onPress={() => void queueExternal(props.pluginId, props.detail.summary, opt())}
          accessibilityLabel={`下载 ${opt().label}`}
          testID={`download-option-${props.index}`}
        />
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
  /** 媒体卡内部宽度：紧凑布局减页面边距，桌面按内容列 max-w-4xl（896）与 px-8 估算。 */
  const contentW = () => {
    if (isCompact()) return screenWidth() - (isPhone() ? 28 : 32) - 2;
    return Math.max(260, Math.min(896, screenWidth()) - 48 - 2);
  };
  /** 视频按 16:9 展示（窄屏与桌面都跟随卡片宽度），避免宽卡片里出现大片黑边。 */
  const videoHeight = () => Math.max(200, Math.min(480, Math.round((contentW() * 9) / 16)));
  /** 窄屏图片按原始比例展示（未返回尺寸时按 3:2），并限制在 180–380 高度内。 */
  const imageHeight = () => {
    if (!isCompact()) return 300;
    const it = item();
    const ratio = it.width && it.height ? it.height / it.width : 0.66;
    return Math.max(180, Math.min(380, Math.round(contentW() * ratio)));
  };
  return (
    <View class={cx("border border-border/70 bg-card overflow-hidden shadow-sm", RADIUS.card)} testID={`media-${props.index}`}>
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
            class={cx("relative w-full bg-muted", FOCUS_RING, "active:opacity-95")}
            style={{ height: imageHeight() }}
            role="button"
            focusable
            accessibilityLabel={`查看大图：${it.caption ?? `${props.index + 1}`}`}
            testID={`media-open-${props.index}`}
            onPress={open}
          >
            <RemoteImage
              pluginId={props.pluginId}
              src={it.thumb ?? it.url}
              mode={isCompact() ? "contain" : "cover"}
              class="w-full h-full"
              showErrorText
            />
            <View class="absolute top-3 left-3">
              <Badge tone="overlay" icon={it.kind === "video" ? "film" : "images"} label={badge()} />
            </View>
            <View class="absolute top-3 right-3">
              <ToastOverlay />
            </View>
          </View>
        );
      }}
      <View class="flex-row items-center gap-2 px-3.5 py-1.5 border-t border-border/60">
        <Text class={cx("flex-1 text-muted-foreground", pick("text-xs", "text-[13px]"))} style={{ numberOfLines: 1 }}>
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

function ToastOverlay() {
  return (
    <View class="flex-row items-center gap-1.5 h-7 px-2.5 rounded-full bg-plate">
      <Icon name="zoom-in" size={12} tone="plateFg" />
      <Text class="text-[11px] font-bold text-plate-foreground">查看大图</Text>
    </View>
  );
}

function DetailLoading() {
  return (
    <View class={isCompact() ? (isPhone() ? "w-full px-4 py-4 gap-3" : "w-full px-5 py-4 gap-3") : "w-full max-w-4xl px-6 py-5 gap-4"}>
      <Skeleton class="h-8 w-[68%] rounded-2xl" />
      <Skeleton class="h-4 w-[40%]" />
      <View class="flex-row gap-3">
        <Skeleton class="flex-1 h-20 rounded-3xl" />
        <Skeleton class="w-36 h-20 rounded-3xl" />
      </View>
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
        class={isCompact() ? (isPhone() ? "w-full max-w-4xl px-3.5 pt-4 gap-4" : "w-full max-w-4xl px-4 pt-4 gap-4") : "w-full max-w-4xl px-6 py-5 gap-5"}
        style={isCompact() ? { paddingBottom: 24 + safeBottom() } : undefined}
      >
        <View class="gap-2.5">
          <View class="flex-row items-center gap-2 flex-wrap">
            <View class="h-7 px-3 rounded-full bg-primary items-center justify-center">
              <Text class="text-[11px] font-bold text-primary-foreground">图集详情</Text>
            </View>
            <If when={summary().date}>
              <View class="flex-row items-center gap-1.5">
                <Icon name="calendar" size={13} tone="muted" />
                <Text class="text-xs font-medium text-muted-foreground">{summary().date ?? ""}</Text>
              </View>
            </If>
            <If when={summary().locked}>
              <Badge tone="warning" icon="lock" label="密码帖（已解锁）" />
            </If>
          </View>
          <Text
            class={cx("font-bold text-foreground tracking-tight", isCompact() ? "text-[23px]" : "text-[30px]")}
            style={{ lineHeight: isCompact() ? 30 : 38 }}
          >
            {summary().title}
          </Text>
          <View class="flex-row items-center gap-2 flex-wrap">
            <Each of={summary().categoryIds} key={(id) => id}>
              {(cid) => (
                <View
                  class={cx(
                    "flex-row items-center gap-1.5 border border-border bg-card shadow-sm",
                    pick("h-9 px-3.5", "h-11 px-4"),
                    RADIUS.pill,
                    FOCUS_RING,
                    motionClass("instant", "colors"),
                    "hover:bg-accent active:bg-accent",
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
                  <Icon name={catKind(cid()) === "tag" ? "tag" : "folder"} size={isTouch() ? 14 : 12} tone="primary" />
                  <Text class={cx("font-semibold text-foreground", pick("text-xs", "text-[13px]"))}>{catName(cid())}</Text>
                </View>
              )}
            </Each>
          </View>
          <If when={!!summary().excerpt && summary().excerpt !== ""}>
            <Text class={cx("text-muted-foreground", pick("text-sm", "text-[15px]"))} style={{ lineHeight: isTouch() ? 24 : 23 }}>
              {summary().excerpt ?? ""}
            </Text>
          </If>
        </View>

        {/* 原帖自带的下载链接（直链或待解析）放在最前面：用户常常就是奔着网盘链接与解压密码来的。 */}
        <If when={d().downloads.length > 0}>
          <View class="gap-2.5" testID="detail-downloads">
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
            <Text class={cx("text-foreground", pick("text-sm", "text-sm"))} style={{ lineHeight: isTouch() ? 24 : 23 }}>
              {d().content}
            </Text>
          </Surface>
        </If>

        <View class="gap-3">
          <SectionTitle title={`媒体（${d().media.length}）`} hint="图片可点开大图，视频可播放与拖拽进度" />
          <If when={d().media.length === 0}>
            <Surface class="px-4 py-5 items-center">
              <Text class="text-sm text-muted-foreground">该帖子没有可展示的媒体。</Text>
            </Surface>
          </If>
          <If when={d().media.length > 0}>
            <View
              class={isCompact() ? "flex-col items-stretch gap-2.5 p-3.5 bg-primary" : "flex-row items-center gap-3 px-4 py-3 bg-primary"}
              style={{ borderRadius: 20 }}
            >
              <View class={isCompact() ? "flex-row items-start gap-2.5" : "flex-1 flex-row items-center gap-2.5"}>
                <View class="size-9 items-center justify-center rounded-full bg-plate/15 shrink-0">
                  <Icon name="package" size={isTouch() ? 18 : 16} tone="onMedia" />
                </View>
                <Text class={cx("flex-1 font-medium text-primary-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 19 }}>
                  {`共 ${d().media.length} 个媒体，可一键打包为 ZIP 下载；单个媒体也可单独保存。`}
                </Text>
              </View>
              <Button
                label="下载图集 (ZIP)"
                size={isCompact() ? "md" : "sm"}
                variant="plate"
                icon="archive"
                class={isCompact() ? "w-full" : undefined}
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
          <View class="gap-2.5">
            <SectionTitle title={`相关链接（${d().links.length}）`} />
            <Surface class="overflow-hidden">
              <Each of={d().links} key={(l, i) => `${i}-${l.url}`}>
                {(l, i) => (
                  <View
                    class={cx(
                      "flex-row items-center gap-2.5 px-4",
                      pick("h-10", "h-11"),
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
                    <Icon name="link" size={isTouch() ? 16 : 14} tone="primary" />
                    <Text class={cx("flex-1 font-semibold text-foreground", pick("text-sm", "text-[15px]"))} style={{ numberOfLines: 1 }}>
                      {l().label}
                    </Text>
                    <If when={!isCompact()}>
                      <Text class="text-[11px] text-muted-foreground max-w-64" style={{ numberOfLines: 1 }}>
                        {l().url}
                      </Text>
                    </If>
                    <Icon name="external-link" size={isTouch() ? 16 : 13} tone="muted" />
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
        class="flex-row items-center gap-2 border-b border-border/60 bg-background shrink-0"
        style={{
          paddingTop: safeTop(),
          paddingLeft: (isCompact() ? 10 : 18) + Math.max(0, safeInsets().left),
          paddingRight: (isCompact() ? 10 : 18) + Math.max(0, safeInsets().right),
          height: 48 + safeTop(),
        }}
      >
        <If when={isCompact()}>
          <IconButton icon="arrow-left" label="返回列表" variant="outline" onPress={() => closeDetail()} testID="detail-back" />
        </If>
        <If when={!isCompact()}>
          <Button label="返回列表" variant="outline" size="sm" icon="arrow-left" onPress={() => closeDetail()} testID="detail-back" />
        </If>
        <Text class={cx("flex-1 font-bold text-foreground", pick("text-sm", "text-[15px]"))} style={{ numberOfLines: 1 }}>
          {headerTitle()}
        </Text>
        {() => {
          const st = d();
          if (st.status === "ready" && st.data && st.data.summary.sourceUrl) {
            return (
              <IconButton
                icon="external-link"
                label="在浏览器中打开原帖"
                variant="outline"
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
              <View class={isCompact() ? "flex-1 items-center justify-center px-4 py-6" : "flex-1 items-center justify-center px-6 py-8"}>
                <View class={cx("w-full max-w-[500px] items-center gap-3 px-5 py-7 bg-card border border-border/70 shadow-sm", RADIUS.card)}>
                  <View class={cx("size-14 items-center justify-center bg-primary/12", RADIUS.card)}>
                    <Icon name="lock" size={24} tone="primary" />
                  </View>
                  <Text class={cx("font-bold text-foreground text-center", pick("text-lg", "text-[22px]"))}>此图集需要访问密码</Text>
                  <Text class={cx("text-muted-foreground text-center max-w-96", pick("text-sm", "text-[15px]"))} style={{ lineHeight: isTouch() ? 24 : 22 }}>
                    输入帖子提供的访问密码后，即可查看媒体与下载项。密码只用于本次解锁，不会上传到别处。
                  </Text>
                  <View class="flex-row items-center justify-center gap-2 mt-1.5 flex-wrap">
                    <Button label="输入密码" icon="key-round" onPress={() => promptUnlock()} testID="detail-unlock" />
                    <Button label="返回列表" variant="outline" onPress={() => closeDetail()} />
                  </View>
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
