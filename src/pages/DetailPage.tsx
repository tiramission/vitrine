// 帖子详情页（流光 Luma）：680px 单列编辑式排版，零卡片外壳。
// 标题 / 摘要 / 分类 / 下载 / 正文 / 媒体 / 链接全部使用分隔线与留白组织，保留全部协议字段与测试标识。
import { Scroll, Text, token, View } from "nsh";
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
import { ErrorState, Skeleton } from "../ui/Feedback";
import { Button, IconButton } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { cx, FOCUS_RING, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isPhone, isTouch, safeBottom, screenWidth } from "../ui/responsive";

const SECTION_LABEL = "text-[12px] font-semibold text-muted-foreground";

function SectionTitle(props: { title: string; hint?: string }) {
  return (
    <View class="flex-row items-baseline justify-between gap-3 pb-1">
      <Text class={SECTION_LABEL} style={{ letterSpacing: 0.4 }}>
        {props.title}
      </Text>
      <If when={props.hint && !isCompact()}>
        <Text class="text-[10.5px] text-muted-foreground" style={{ numberOfLines: 1 }}>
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
    <View class="gap-2 py-3.5 border-t border-border">
      <View class="flex-row items-start gap-3">
        <View class="items-center justify-center bg-secondary shrink-0" style={{ width: 36, height: 36, borderRadius: 10 }}>
          <Icon name={downloadIcon(opt().kind)} size={isTouch() ? 17 : 15} tone="muted" />
        </View>
        <View class="flex-1 gap-0.5 min-w-0">
          <Text class="text-[13.5px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
            {opt().label}
          </Text>
          <Text
            class="text-[10.5px] text-muted-foreground"
            style={{ numberOfLines: isCompact() ? 2 : 1, lineHeight: 16 }}
          >
            {meta()}
          </Text>
        </View>
        <Button
          label="下载"
          size="sm"
          variant="ghost"
          icon="download"
          class={isCompact() ? "-mr-1 h-8 px-1.5" : "h-7 px-2"}
          onPress={() => void queueExternal(props.pluginId, props.detail.summary, opt())}
          accessibilityLabel={`下载 ${opt().label}`}
          testID={`download-option-${props.index}`}
        />
      </View>
      <If when={opt().password}>
        <View class="flex-row items-center gap-1.5 pl-12">
          <Icon name="key-round" size={12} tone="warning" />
          <Text class="flex-1 text-[12px] font-medium text-foreground" style={{ lineHeight: 18 }}>
            {`解压密码：${opt().password ?? ""}`}
          </Text>
          <IconButton
            icon="copy"
            label="复制解压密码"
            size="sm"
            class="size-6"
            iconSize={11}
            onPress={() => void copyText(opt().password ?? "", "解压密码已复制")}
          />
        </View>
      </If>

    </View>
  );
}

function MediaBlock(props: { pluginId: string; detail: PostDetail; item: MediaItem; index: number }) {
  const item = () => props.item;
  const mediaList = () => props.detail.media;
  const summary = () => props.detail.summary;
  const open = () =>
    openViewer(props.pluginId, summary().id, summary().title, mediaList(), props.index, {
      date: summary().date ?? undefined,
      excerpt: summary().excerpt ?? undefined,
      content: props.detail.content ?? undefined,
      sourceUrl: summary().sourceUrl ?? undefined,
    });
  /** 内容列宽（桌面 680，紧凑屏减页面左右边距）。 */
  const contentW = () => {
    if (isCompact()) return screenWidth() - (isPhone() ? 36 : 40);
    return Math.min(680, screenWidth() - 48);
  };
  /** 视频按 16:9 展示，避免窄屏里出现大片黑边。 */
  const videoHeight = () => Math.max(190, Math.min(420, Math.round((contentW() * 9) / 16)));
  /** 窄屏图片按原始比例展示（未返回尺寸时按 3:2），并限制在 200–420 高度内。 */
  const imageHeight = () => {
    if (!isCompact()) return 320;
    const it = item();
    const ratio = it.width && it.height ? it.height / it.width : 0.66;
    return Math.max(200, Math.min(420, Math.round(contentW() * ratio)));
  };
  return (
    <View class="gap-2" testID={`media-${props.index}`}>
      {() => {
        const it = item();
        if (it.kind === "video") {
          return (
            <View style={{ height: videoHeight() }} class="w-full overflow-hidden bg-muted" >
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
            class={cx("relative w-full overflow-hidden bg-muted", FOCUS_RING, "active:opacity-95")}
            style={{ height: imageHeight(), borderRadius: 8 }}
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
          </View>
        );
      }}
      <View class="flex-row items-center gap-1">
        <Text class="flex-1 text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
          {item().caption
            ? item().caption
            : `${props.index + 1} / ${mediaList().length}${item().kind === "video" && item().durationMs ? ` · ${formatDuration(item().durationMs ?? 0)}` : ""}`}
        </Text>
        <Button
          label="下载"
          size="sm"
          variant="ghost"
          icon="download"
          class="h-7 px-2"
          onPress={() => void queueSingle(props.pluginId, summary(), props.index + 1, item().url)}
          accessibilityLabel={`下载媒体 ${props.index + 1}`}
          testID={`media-download-${props.index}`}
        />
        <If when={item().kind !== "video"}>
          <Button
            label="查看大图"
            size="sm"
            variant="ghost"
            icon="zoom-in"
            class="h-7 px-2"
            onPress={open}
            accessibilityLabel={`查看大图 ${props.index + 1}`}
          />
        </If>
      </View>
    </View>
  );
}

function DetailLoading() {
  return (
    <View class="gap-3 pt-2">
      <Skeleton class="h-3 w-28" />
      <Skeleton class="h-8 w-[68%]" />
      <Skeleton class="h-4 w-[86%]" />
      <Skeleton class="h-[300px] w-full" />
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
    <View class="gap-6">
      {/* 标题区 */}
      <View class="gap-2.5">
        <View class="flex-row items-center gap-2 flex-wrap">
          <Text class="text-[10.5px] font-medium text-muted-foreground" style={{ letterSpacing: 0.6, fontFamily: token("font-mono") }}>
            图集详情
          </Text>
          <If when={summary().date}>
            <Text class="text-[10.5px] text-muted-foreground" style={{ fontFamily: token("font-mono") }}>
              {`· ${summary().date ?? ""}`}
            </Text>
          </If>
          <If when={summary().locked}>
            <View class="flex-row items-center gap-1">
              <Icon name="lock" size={11} tone="warning" />
              <Text class="text-[10.5px] text-muted-foreground">密码帖（已解锁）</Text>
            </View>
          </If>
        </View>

        <Text
          class="font-bold text-foreground"
          style={{ fontSize: isCompact() ? 22 : 30, lineHeight: isCompact() ? 28 : 36, letterSpacing: isCompact() ? -0.5 : -0.8 }}
        >
          {summary().title}
        </Text>

        <If when={!!summary().excerpt && summary().excerpt !== ""}>
          <Text class="text-[13px] text-muted-foreground" style={{ lineHeight: 21 }}>
            {summary().excerpt ?? ""}
          </Text>
        </If>

        <If when={summary().categoryIds.length > 0}>
          <View class="flex-row items-center gap-3 flex-wrap pt-0.5">
            <Each of={summary().categoryIds} key={(id) => id}>
              {(cid) => (
                <View
                  class={cx(
                    "flex-row items-center gap-1 h-7",
                    FOCUS_RING,
                    RADIUS.control,
                    motionClass("instant", "colors"),
                    "active:opacity-70",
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
                  <Icon name={catKind(cid()) === "tag" ? "tag" : "folder"} size={12} tone="muted" />
                  <Text class="text-[11.5px] font-medium text-foreground">{catName(cid())}</Text>
                </View>
              )}
            </Each>
          </View>
        </If>
      </View>

      {/* 原帖自带的下载链接 */}
      <If when={d().downloads.length > 0}>
        <View class="gap-0" testID="detail-downloads">
          <SectionTitle title={`图集下载（${d().downloads.length}）`} hint="原帖提供的下载链接；附带解压密码" />
          <View class="border-b border-border">
            <Each of={d().downloads} key={(opt, i) => `${i}-${opt.url}`}>
              {(opt, i) => <DownloadRow pluginId={props.pluginId} detail={d()} option={opt()} index={i()} />}
            </Each>
          </View>
        </View>
      </If>

      <View class="flex-row items-center gap-1 flex-wrap -ml-2">
        <If when={summary().sourceUrl}>
          <Button
            label="打开原帖"
            variant="ghost"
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

      {/* 正文 */}
      <If when={!!d().content && d().content.trim().length > 0}>
        <View selectable>
          <Text class="text-[13.5px] text-foreground" style={{ lineHeight: 24 }}>
            {d().content}
          </Text>
        </View>
      </If>

      {/* 媒体 */}
      <View class="gap-3">
        <SectionTitle title={`媒体（${d().media.length}）`} hint="图片可点开大图，视频可播放与拖拽进度" />
        <If when={d().media.length === 0}>
          <Text class="text-[12px] text-muted-foreground py-4">该帖子没有可展示的媒体。</Text>
        </If>
        <If when={d().media.length > 0}>
          <View class={cx("gap-3 py-3 border-t border-b border-border", isCompact() ? "flex-col items-stretch" : "flex-row items-center")}>
            <Icon name="archive" size={16} tone="muted" />
            <Text class="flex-1 text-[11.5px] text-muted-foreground" style={{ lineHeight: 18 }}>
              {`共 ${d().media.length} 个媒体，可打包为 ZIP 下载，单个媒体也可单独保存。`}
            </Text>
            <Button
              label="下载图集 (ZIP)"
              size="sm"
              variant="primary"
              icon="archive"
              onPress={() => void queueAlbum(props.pluginId, summary(), d().media)}
              testID="download-album"
            />
          </View>
        </If>
        <View class="gap-6">
          <Each of={d().media} key={(m) => m.url}>
            {(m, i) => <MediaBlock pluginId={props.pluginId} detail={d()} item={m()} index={i()} />}
          </Each>
        </View>
      </View>

      <If when={d().links.length > 0}>
        <View class="gap-0">
          <SectionTitle title={`相关链接（${d().links.length}）`} />
          <View class="border-b border-border">
            <Each of={d().links} key={(l, i) => `${i}-${l.url}`}>
              {(l, i) => (
                <View
                  class={cx(
                    "flex-row items-center gap-2.5 py-3 border-t border-border",
                    FOCUS_RING,
                    motionClass("instant", "colors"),
                    "active:opacity-70",
                  )}
                  role="button"
                  focusable
                  accessibilityLabel={`打开链接 ${l().label}`}
                  testID={`detail-link-${i()}`}
                  onPress={() => void openExternal(l().url)}
                >
                  <Icon name="link" size={13} tone="muted" />
                  <Text class="flex-1 text-[13px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
                    {l().label}
                  </Text>
                  <If when={!isCompact()}>
                    <Text class="text-[10.5px] text-muted-foreground max-w-64" style={{ numberOfLines: 1 }}>
                      {l().url}
                    </Text>
                  </If>
                  <Icon name="external-link" size={13} tone="muted" />
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}

export function DetailPage() {
  const d = detailState;

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="detail-page">
      <Scroll class="flex-1" contentClass="items-center" testID="detail-scroll">
        <View
          class="w-full flex-col"
          style={{
            maxWidth: isCompact() ? undefined : 728,
            alignSelf: "center",
            paddingLeft: isCompact() ? (isPhone() ? 18 : 20) : 24,
            paddingRight: isCompact() ? (isPhone() ? 18 : 20) : 24,
            paddingTop: isCompact() ? 2 : 6,
            paddingBottom: isCompact() ? 28 + safeBottom() : 36,
          }}
        >
          <View class="flex-row items-center justify-between pb-3">
            <If when={isCompact()}>
              <IconButton icon="arrow-left" label="返回列表" variant="ghost" onPress={() => closeDetail()} testID="detail-back" />
            </If>
            <If when={!isCompact()}>
              <Button
                label="返回"
                variant="ghost"
                size="sm"
                icon="arrow-left"
                class="-ml-2 h-8 px-2"
                onPress={() => closeDetail()}
                testID="detail-back"
              />
            </If>
            {() => {
              const st = d();
              if (st.status === "ready" && st.data && st.data.summary.sourceUrl) {
                return (
                  <IconButton
                    icon="external-link"
                    label="在浏览器中打开原帖"
                    variant="ghost"
                    class="size-8"
                    onPress={() => void openExternal(st.data?.summary.sourceUrl ?? "")}
                  />
                );
              }
              return <View />;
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
                  <View class="items-center justify-center gap-3 px-2 py-14">
                    <View class="size-12 items-center justify-center bg-secondary" style={{ borderRadius: 12 }}>
                      <Icon name="lock" size={22} tone="muted" />
                    </View>
                    <Text class="text-[20px] font-bold text-foreground text-center">此图集需要访问密码</Text>
                    <Text class="text-[13px] text-muted-foreground text-center max-w-80" style={{ lineHeight: 21 }}>
                      输入帖子提供的访问密码后，即可查看媒体与下载项。密码只用于本次解锁，不会上传到别处。
                    </Text>
                    <View class="flex-row items-center justify-center gap-2 mt-1.5 flex-wrap">
                      <Button label="输入密码" icon="key-round" onPress={() => promptUnlock()} testID="detail-unlock" />
                      <Button label="返回列表" variant="ghost" onPress={() => closeDetail()} />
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
                  <Button label="返回列表" variant="ghost" size="sm" onPress={() => closeDetail()} />
                </ErrorState>
              );
            }
            return <DetailContent pluginId={st.pluginId ?? ""} detail={st.data} />;
          }}
        </View>
      </Scroll>
    </View>
  );
}



