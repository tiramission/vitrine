// 下载中心：下载任务列表（排队 / 下载中 / 完成 / 失败 / 取消），进度、速度、解压密码与操作。
import { effect, Scroll, Text, View } from "nsh";
import {
  activeDownloadCountSig,
  cancelTask,
  copyText,
  downloadTasks,
  openDownloadFolder,
  openTaskFolder,
  pollDownloads,
  retryTask,
} from "../store";
import { formatBytes, formatClock, formatSpeed } from "../format";
import type { DownloadTask } from "../types";
import { PageTop } from "../components/PageTop";
import { Badge, EmptyState, Surface } from "../ui/Feedback";
import { Button, IconButton } from "../ui/Button";
import { Progress } from "../ui/Slider";
import { Icon, type IconName } from "../ui/Icon";
import { cx, RADIUS } from "../ui/tokens";
import { isCompact, isTouch, safeBottom } from "../ui/responsive";

function kindLabel(kind: string): string {
  if (kind === "album") return "图集（ZIP）";
  if (kind === "external") return "附加下载";
  return "单个媒体";
}

function kindIcon(kind: string): IconName {
  if (kind === "album") return "archive";
  if (kind === "external") return "link";
  return "download";
}

function statusLabel(status: string): string {
  switch (status) {
    case "queued":
      return "排队中";
    case "running":
      return "下载中";
    case "done":
      return "已完成";
    case "failed":
      return "失败";
    case "cancelled":
      return "已取消";
    default:
      return status;
  }
}

function statusTone(status: string): "neutral" | "brass" | "danger" | "success" | "warning" {
  if (status === "done") return "success";
  if (status === "failed") return "danger";
  if (status === "running") return "brass";
  if (status === "queued") return "warning";
  return "neutral";
}

function TaskRow(props: { task: DownloadTask }) {
  const t = () => props.task;
  const active = () => t().status === "running" || t().status === "queued";
  const percent = () => Math.max(0, Math.min(100, Math.round(t().progress)));
  const bytesText = () => {
    const task = t();
    const base =
      task.bytesTotal != null && task.bytesTotal > 0
        ? `${formatBytes(task.bytesDone)} / ${formatBytes(task.bytesTotal)}`
        : formatBytes(task.bytesDone);
    return task.status === "running" && task.speedBps > 0 ? `${base} · ${formatSpeed(task.speedBps)}` : base;
  };
  return (
    <Surface class="p-4 gap-3" testID={`task-${t().id}`}>
      <View class="flex-row items-start gap-3">
        <View class={cx("size-9 items-center justify-center bg-muted shrink-0", RADIUS.control)}>
          <Icon name={kindIcon(t().kind)} size={17} tone="brass" />
        </View>
        <View class="flex-1 gap-1">
          <Text class="text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>
            {t().title}
          </Text>
          <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
            {[t().pluginName, kindLabel(t().kind), formatClock(t().createdAtMs)].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Badge tone={statusTone(t().status)} label={statusLabel(t().status)} />
      </View>

      <If when={active() || t().status === "done"}>
        <View class="gap-1.5">
          <Progress value={percent()} accessibilityLabel={`下载进度 ${percent()}%`} />
          <View class="flex-row items-center justify-between gap-2">
            <Text class="text-[11px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              {bytesText()}
            </Text>
            <Text class="text-[11px] font-medium text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
              {percent()}%
            </Text>
          </View>
        </View>
      </If>

      <If when={!!t().password}>
        <View class="flex-row items-center gap-1.5 px-2.5 py-1.5 rounded-(--radius) bg-brass/8 border border-brass/25">
          <Icon name="key-round" size={13} tone="brass" />
          <Text class="flex-1 text-xs text-brass font-medium" style={{ numberOfLines: 1 }}>
            {`解压密码：${t().password ?? ""}`}
          </Text>
          <IconButton
            icon="copy"
            label="复制解压密码"
            size="sm"
            iconSize={12}
            onPress={() => void copyText(t().password ?? "", "解压密码已复制")}
          />
        </View>
      </If>

      <If when={!!t().error}>
        <View class="flex-row items-start gap-2">
          <View class="mt-0.5">
            <Icon name="circle-alert" size={13} tone="danger" />
          </View>
          <Text class="flex-1 text-xs text-destructive" style={{ lineHeight: 18 }}>
            {t().error ?? ""}
          </Text>
        </View>
      </If>

      <If when={t().status === "done" && !!t().filePath}>
        <View class="flex-row items-center gap-2 px-2.5 py-1.5 rounded-(--radius) bg-muted/60">
          <Icon name="folder" size={13} tone="muted" />
          <Text class="flex-1 text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
            {t().filePath ?? ""}
          </Text>
          <IconButton
            icon="copy"
            label="复制文件路径"
            size="sm"
            iconSize={12}
            onPress={() => void copyText(t().filePath ?? "", "文件路径已复制")}
          />
        </View>
      </If>

      <View class="flex-row items-center gap-2 flex-wrap">
        <If when={active()}>
          <Button
            label="取消"
            size="sm"
            variant="outline"
            icon="x"
            onPress={() => void cancelTask(t().id)}
            testID={`task-cancel-${t().id}`}
          />
        </If>
        <If when={t().status === "failed" || t().status === "cancelled"}>
          <Button
            label="重试"
            size="sm"
            variant="outline"
            icon="rotate-ccw"
            onPress={() => void retryTask(t().id)}
            testID={`task-retry-${t().id}`}
          />
        </If>
        <If when={t().status === "done" && !isTouch()}>
          <Button
            label="打开所在文件夹"
            size="sm"
            variant="outline"
            icon="folder-open"
            onPress={() => void openTaskFolder(t().id)}
            testID={`task-open-${t().id}`}
          />
        </If>
      </View>
    </Surface>
  );
}

export function DownloadsPage() {
  effect(() => {
    void pollDownloads(true);
  });

  const subtitle = () => {
    const list = downloadTasks();
    if (list.length === 0) return "下载任务会保存在设置中的下载目录";
    const active = activeDownloadCountSig();
    return active > 0 ? `进行中 ${active} 个 · 共 ${list.length} 个任务` : `共 ${list.length} 个任务 · 当前没有进行中的下载`;
  };

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="downloads-page">
      <PageTop title="下载中心" subtitle={subtitle()}>
        <If when={!isTouch()}>
          <Button label="打开下载目录" variant="outline" size="sm" icon="folder-open" onPress={() => void openDownloadFolder()} />
        </If>
      </PageTop>
      {() => {
        const list = downloadTasks();
        if (list.length === 0) {
          return (
            <EmptyState
              icon="download"
              title="暂无下载任务"
              description="在图集详情页点击「下载图集 (ZIP)」或单个媒体的下载按钮，任务就会出现在这里；支持直链与需要解析的附加下载。"
            />
          );
        }
        return (
          <Scroll class="flex-1" contentClass="items-center" testID="downloads-scroll">
            <View
              class={isCompact() ? "w-full max-w-4xl px-4 pt-4 gap-3" : "w-full max-w-4xl px-7 py-6 gap-3"}
              style={isCompact() ? { paddingBottom: 24 + safeBottom() } : undefined}
            >
              <Each of={list} key={(t) => t.id}>
                {(task) => <TaskRow task={task()} />}
              </Each>
            </View>
          </Scroll>
        );
      }}
    </View>
  );
}
