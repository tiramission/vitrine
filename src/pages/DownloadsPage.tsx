// 下载中心（流光 Luma）：干净的分段筛选 + 任务列表，无彩色统计磁贴。
// 功能保持：全部 / 进行中 / 已完成 / 未完成、暂停/继续、重试、取消、删除文件与清理记录。
import { effect, Scroll, signal, Text, untracked, View } from "nsh";
import {
  activeDownloadCountSig,
  cancelTask,
  clearFinishedTasks,
  copyText,
  downloadTasks,
  openDownloadFolder,
  openTaskFolder,
  pauseTask,
  pollDownloads,
  removeTask,
  retryTask,
  settingsState,
} from "../store";
import { formatBytes, formatClock, formatSpeed } from "../format";
import type { DownloadTask } from "../types";
import { PageTop } from "../components/PageTop";
import { EmptyState } from "../ui/Feedback";
import { Button, IconButton } from "../ui/Button";
import { Progress } from "../ui/Slider";
import { Segmented } from "../ui/Segmented";
import { confirmAction } from "../ui/Dialog";
import { Icon, type IconName } from "../ui/Icon";
import { cx, RADIUS } from "../ui/tokens";
import { isCompact, isPhone, isTouch, pick, safeBottom } from "../ui/responsive";

type TaskFilter = "all" | "active" | "done" | "incomplete";

const FILTERS: { value: TaskFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "active", label: "进行中" },
  { value: "done", label: "已完成" },
  { value: "incomplete", label: "未完成" },
];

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
    case "paused":
      return "已暂停";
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

function statusTone(status: string): string {
  if (status === "done") return "text-foreground";
  if (status === "failed") return "text-destructive";
  if (status === "running") return "text-foreground";
  return "text-muted-foreground";
}

function isActiveTask(t: DownloadTask): boolean {
  return t.status === "running" || t.status === "queued";
}

function taskRank(t: DownloadTask): number {
  if (t.status === "running") return 0;
  if (t.status === "queued") return 1;
  if (t.status === "paused") return 2;
  if (t.status === "failed" || t.status === "cancelled") return 3;
  return 4;
}

function matchesFilter(t: DownloadTask, filter: TaskFilter): boolean {
  if (filter === "all") return true;
  if (filter === "active") return isActiveTask(t);
  if (filter === "done") return t.status === "done";
  return t.status !== "done" && !isActiveTask(t);
}

async function confirmRemoveTask(t: DownloadTask, deleteFile: boolean) {
  const ok = await confirmAction({
    title: deleteFile ? `删除文件「${t.title}」？` : "移除任务记录？",
    description: deleteFile
      ? "会从下载目录永久删除这个文件，并移除对应的下载记录；此操作不可撤销。"
      : `将移除「${t.title}」的任务记录，不会删除已下载的文件。`,
    confirmLabel: deleteFile ? "删除文件" : "移除记录",
    destructive: deleteFile,
  });
  if (ok) await removeTask(t.id, deleteFile);
}

function TaskRow(props: { task: DownloadTask }) {
  const t = () => props.task;
  const active = () => isActiveTask(t());
  const showProgress = () => active() || t().status === "done" || (t().status === "paused" && t().progress > 0);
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
    <View class="w-full flex-row items-start gap-3 py-4 border-t border-border" testID={`task-${t().id}`}>
      <View class="items-center justify-center bg-secondary shrink-0" style={{ width: 52, height: 40, borderRadius: 8 }}>
        <Icon name={kindIcon(t().kind)} size={isTouch() ? 17 : 15} tone="muted" />
      </View>

      <View class="flex-1 min-w-0" style={{ gap: 4 }}>
        <View class="flex-row items-center gap-2">
          <Text class="flex-1 text-[13px] font-semibold text-foreground" style={{ numberOfLines: 1 }}>
            {t().title}
          </Text>
          <Text class={cx("text-[10.5px] font-medium shrink-0", statusTone(t().status))}>{statusLabel(t().status)}</Text>
        </View>

        <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
          {[t().pluginName, kindLabel(t().kind), formatClock(t().createdAtMs)].filter(Boolean).join(" · ")}
        </Text>

        <If when={showProgress()}>
          <View class="gap-1 pt-0.5">
            <Progress thin value={percent()} accessibilityLabel={`下载进度 ${percent()}%`} />
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-[10.5px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"], numberOfLines: 1 }}>
                {bytesText()}
              </Text>
              <Text class="text-[11px] font-medium text-foreground shrink-0" style={{ fontVariant: ["tabular-nums"] }}>
                {percent()}%
              </Text>
            </View>
          </View>
        </If>

        <If when={!!t().password}>
          <View class="flex-row items-center gap-1.5 py-0.5">
            <Icon name="key-round" size={12} tone="warning" />
            <Text class="flex-1 text-[11.5px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
              {`解压密码：${t().password ?? ""}`}
            </Text>
            <IconButton
              icon="copy"
              label="复制解压密码"
              size="sm"
              class="size-6 h-6 w-6"
              iconSize={11}
              onPress={() => void copyText(t().password ?? "", "解压密码已复制")}
              testID={`task-copy-password-${t().id}`}
            />
          </View>
        </If>

        <If when={!!t().error && t().status !== "paused"}>
          <View class="flex-row items-start gap-1.5 py-0.5">
            <View class="mt-0.5">
              <Icon name="circle-alert" size={13} tone="danger" />
            </View>
            <Text class="flex-1 text-[11.5px] text-destructive" style={{ lineHeight: 17 }}>
              {t().error ?? ""}
            </Text>
          </View>
        </If>

        <If when={t().status === "paused"}>
          <Text class="text-[11px] text-muted-foreground" style={{ lineHeight: 17 }}>
            已暂停。点击「继续」会重新开始下载（当前版本不支持断点续传）。
          </Text>
        </If>

        <If when={t().status === "done" && !!t().filePath}>
          <View class="flex-row items-center gap-1.5 py-0.5">
            <Icon name="folder" size={12} tone="muted" />
            <Text class="flex-1 text-[10.5px] text-muted-foreground" style={{ numberOfLines: 1 }}>
              {t().filePath ?? ""}
            </Text>
            <IconButton
              icon="copy"
              label="复制文件路径"
              size="sm"
              class="size-6 h-6 w-6"
              iconSize={11}
              onPress={() => void copyText(t().filePath ?? "", "文件路径已复制")}
              testID={`task-copy-path-${t().id}`}
            />
          </View>
        </If>

        <View class="flex-row items-center gap-1 flex-wrap pt-0.5 -ml-2">
          <If when={active()}>
            <Button label="暂停" size="sm" variant="ghost" icon="pause" class="h-7 px-2" onPress={() => void pauseTask(t().id)} testID={`task-pause-${t().id}`} />
            <Button label="取消" size="sm" variant="ghost" icon="x" class="h-7 px-2" onPress={() => void cancelTask(t().id)} testID={`task-cancel-${t().id}`} />
          </If>
          <If when={t().status === "paused"}>
            <Button label="继续" size="sm" variant="primary" icon="play" class="h-7 px-2.5" onPress={() => void retryTask(t().id)} testID={`task-resume-${t().id}`} />
            <Button label="删除" size="sm" variant="ghost" icon="trash-2" class="h-7 px-2" onPress={() => void confirmRemoveTask(t(), false)} testID={`task-remove-${t().id}`} />
          </If>
          <If when={t().status === "failed" || t().status === "cancelled"}>
            <Button label="重试" size="sm" variant="ghost" icon="rotate-ccw" class="h-7 px-2" onPress={() => void retryTask(t().id)} testID={`task-retry-${t().id}`} />
            <Button label="删除" size="sm" variant="ghost" icon="trash-2" class="h-7 px-2" onPress={() => void confirmRemoveTask(t(), false)} testID={`task-remove-${t().id}`} />
          </If>
          <If when={t().status === "done"}>
            <If when={!isTouch()}>
              <Button
                label="打开所在文件夹"
                size="sm"
                variant="ghost"
                icon="folder-open"
                class="h-7 px-2"
                onPress={() => void openTaskFolder(t().id)}
                testID={`task-open-${t().id}`}
              />
            </If>
            <Button
              label={t().filePath ? "删除文件" : "移除记录"}
              size="sm"
              variant="ghost"
              icon="trash-2"
              class="h-7 px-2"
              onPress={() => void confirmRemoveTask(t(), !!t().filePath)}
              testID={`task-remove-${t().id}`}
            />
          </If>
        </View>
      </View>
    </View>
  );
}

export function DownloadsPage() {
  const filter = signal<TaskFilter>("all");

  // 进入下载页时主动刷新一次（不追踪信号，避免轮询写入任务列表后反复重入 effect）。
  effect(() => {
    untracked(() => {
      void pollDownloads(true);
    });
  });

  const countActive = () => downloadTasks().filter(isActiveTask).length;
  const countDone = () => downloadTasks().filter((t) => t.status === "done").length;
  const countFinished = () => downloadTasks().filter((t) => !isActiveTask(t)).length;

  const subtitle = () => {
    const list = downloadTasks();
    if (list.length === 0) return "下载任务会保存在设置中的下载目录";
    const active = activeDownloadCountSig();
    const done = countDone();
    const finished = countFinished();
    if (active > 0) return `进行中 ${active} 个 · 已完成 ${done} 个 · 共 ${list.length} 个任务`;
    return `已完成 ${done} 个 · 已结束 ${finished - done} 个 · 共 ${list.length} 个任务`;
  };

  const visibleTasks = (): DownloadTask[] => {
    const list = downloadTasks().filter((t) => matchesFilter(t, filter()));
    return list.slice().sort((a, b) => {
      const rank = taskRank(a) - taskRank(b);
      return rank !== 0 ? rank : b.createdAtMs - a.createdAtMs;
    });
  };

  async function askClearFinished() {
    const finished = countFinished();
    if (finished <= 0) return;
    const ok = await confirmAction({
      title: "清理已结束记录？",
      description: `将移除 ${finished} 条已完成、失败、取消或暂停的任务记录；已经下载到本地的文件会保留。`,
      confirmLabel: "清理记录",
    });
    if (ok) await clearFinishedTasks();
  }

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="downloads-page">
      <PageTop title="下载" subtitle={subtitle()}>
        <If when={!isTouch()}>
          <Button label="打开下载目录" variant="ghost" size="sm" icon="folder-open" onPress={() => void openDownloadFolder()} />
        </If>
        <If when={isTouch()}>
          <IconButton
            icon="copy"
            label="复制下载目录路径"
            variant="ghost"
            onPress={() => void copyText(settingsState()?.downloadDir ?? "", "下载目录已复制")}
            testID="downloads-copy-dir"
          />
        </If>
      </PageTop>

      {/* 关键：Scroll 必须独立于任务列表的响应式块之外。否则每 500ms 轮询都会重建 Scroll，
          导致移动端手势滚动被不断重置（滚动异常 / 回弹）。只有空态与列表态切换时才挂载 Scroll。 */}
      <If when={downloadTasks().length === 0}>
        <View class="flex-1 items-center justify-center px-4 pb-20">
          <View class="w-full" style={{ maxWidth: 680 }}>
            <EmptyState
              plain
              icon="download"
              title="暂无下载任务"
              description="在图集详情页点击「下载图集 (ZIP)」或单个媒体的下载按钮，任务就会出现在这里；支持直链与需要解析的附加下载。"
            />
          </View>
        </View>
      </If>
      <If when={downloadTasks().length > 0}>
        <Scroll class="flex-1" contentClass="items-center" testID="downloads-scroll">
          <View
            class="w-full"
            style={{
              maxWidth: isCompact() ? undefined : 728,
              paddingLeft: isCompact() ? (isPhone() ? 18 : 20) : 24,
              paddingRight: isCompact() ? (isPhone() ? 18 : 20) : 24,
              paddingTop: isCompact() ? 2 : 4,
              paddingBottom: isCompact() ? 84 + safeBottom() : 30,
            }}
          >
            <View class="gap-3">
              <View class="flex-row items-center justify-between gap-3 flex-wrap">
                <Segmented
                  value={filter()}
                  options={FILTERS}
                  onChange={(v) => filter.set(v as TaskFilter)}
                  accessibilityLabel="筛选下载任务"
                  class={isCompact() ? "w-full" : "w-[320px]"}
                  testID="downloads-filter"
                />
                <If when={!isCompact()}>
                  <Text class="text-[11px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                    {`进行中 ${countActive()} · 已完成 ${countDone()} · 共 ${downloadTasks().length}`}
                  </Text>
                </If>
              </View>
              {() => {
                const list = visibleTasks();
                if (list.length === 0) {
                  return (
                    <View class="pt-2">
                      <EmptyState
                        plain
                        icon="download"
                        title="这个分类暂无任务"
                        description="切换到「全部」查看其他下载任务。"
                      >
                        <Button label="查看全部任务" variant="outline" icon="download" onPress={() => filter.set("all")} testID="downloads-show-all" />
                      </EmptyState>
                    </View>
                  );
                }
                return (
                  <>
                    <View class="border-b border-border">
                      <Each of={list} key={(t) => t.id}>
                        {(task) => <TaskRow task={task()} />}
                      </Each>
                    </View>
                    <If when={countFinished() > 0}>
                      <View class="items-center pt-1">
                        <Button
                          label={`清理已结束记录（保留文件）· ${countFinished()}`}
                          size="sm"
                          variant="ghost"
                          icon="trash-2"
                          onPress={() => void askClearFinished()}
                          testID="downloads-clear-finished"
                        />
                      </View>
                    </If>
                  </>
                );
              }}
            </View>
          </View>
        </Scroll>
      </If>
    </View>
  );
}

