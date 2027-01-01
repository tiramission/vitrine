// 插件管理：安装 / 更新（先检查 .wasm 并展示权限摘要）、启用 / 停用、卸载、日志查看。
import { createMotion, effect, Scroll, signal, Text, View, windowSize } from "nsh";
import { Picker } from "nsh";
import { FileDialog } from "nsh/desktop";
import { parseError } from "../api";
import { errorText, formatBytes, formatClock, formatTimestamp } from "../format";
import {
  clearPluginLogs,
  copyText,
  installPluginBytes,
  installPluginFile,
  installedPlugins,
  installRequest,
  inspectPluginBytes,
  inspectPluginFile,
  loadPluginLogs,
  openExternal,
  refreshPlugins,
  togglePlugin,
  uninstallPluginAction,
} from "../store";
import type { InstallPreview, LogEntry, PluginMeta } from "../types";
import { PageTop } from "../components/PageTop";
import { Badge, Banner, EmptyState, ErrorState, ProgressBar, Skeleton, Spinner, Surface } from "../ui/Feedback";
import { Button, IconButton } from "../ui/Button";
import { Switch } from "../ui/Switch";
import { Dialog, confirmAction } from "../ui/Dialog";
import { Icon, type IconName } from "../ui/Icon";
import { cx, RADIUS } from "../ui/tokens";
import { toast } from "../ui/Toast";
import { isCompact, isPhone, isTouch, pick, safeBottom } from "../ui/responsive";

const SPEC_URL = "https://github.com/tiramission/vitrine/blob/main/docs/plugin-spec.md";
const STORAGE_QUOTA = "16 MiB";
/** 与宿主 `MAX_PLUGIN_FILE` 一致：移动端选择器不读取更大的文件。 */
const MAX_PLUGIN_BYTES = 32 * 1024 * 1024;

let handledInstallRequest = 0;
/** 移动端文件选择器选中的插件字节（桌面走 FileDialog 的临时路径，不需要这份缓存）。 */
let pickedBytes: { name: string; bytes: Uint8Array } | null = null;

/** 安装过渡动画的阶段：校验清单 → 写入并注册 → 完成（勾选弹出，短暂停留后关闭对话框）。 */
type InstallStage = "idle" | "preparing" | "installing" | "done";

/** 完成态徽标：挂载时用 NSH 原生 popIn 动效弹入（尊重“减少动态效果”）。 */
function InstallDoneBadge() {
  const pop = createMotion({ enter: "popIn" });
  return (
    <View class="size-14 items-center justify-center rounded-full bg-success/15" style={pop.style} testID="install-done">
      <Icon name="circle-check" size={30} tone="success" />
    </View>
  );
}

function InstallProgressPanel(props: { name: string; version: string; stage: InstallStage; progress: number }) {
  const label = () => {
    if (props.stage === "preparing") return "正在校验插件清单与组件…";
    if (props.stage === "installing") return "正在写入插件并注册站点…";
    return "安装完成，正在刷新画廊…";
  };
  const pct = () => (props.stage === "done" ? 100 : Math.max(0, Math.min(100, props.progress)));
  return (
    <View class="gap-4 py-2" testID="install-progress">
      <View class="items-center gap-3 py-2">
        <If when={props.stage === "done"}>
          <InstallDoneBadge />
        </If>
        <If when={props.stage !== "done"}>
          <View class="size-14 items-center justify-center rounded-full bg-brass/15">
            <Spinner size={26} tone="brass" />
          </View>
        </If>
        <View class="items-center gap-1">
          <Text class="text-sm font-semibold text-foreground" testID="install-progress-label">
            {label()}
          </Text>
          <Text class="text-[11px] text-muted-foreground">{`${props.name} v${props.version}`}</Text>
        </View>
      </View>
      <View class="gap-1.5">
        <ProgressBar
          value={pct() / 100}
          tone={props.stage === "done" ? "success" : "brass"}
          testID="install-progress-bar"
        />
        <View class="flex-row items-center justify-between">
          <Text class="text-[11px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{`${pct()}%`}</Text>
          <Text class="text-[11px] text-muted-foreground">
            {props.stage === "done" ? "即将完成" : "请稍候，不要关闭窗口"}
          </Text>
        </View>
      </View>
    </View>
  );
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function featureList(meta: { features: PluginMeta["features"] }): { label: string; on: boolean }[] {
  return [
    { label: "搜索", on: meta.features.search },
    { label: "分类", on: meta.features.categories },
    { label: "密码帖", on: meta.features.password },
    { label: "附加下载", on: meta.features.downloads },
  ];
}

function PermRow(props: { icon: IconName; label: string; value: string }) {
  return (
    <View class="flex-row items-start gap-2.5">
      <View class="mt-0.5">
        <Icon name={props.icon} size={isTouch() ? 16 : 14} tone="muted" />
      </View>
      <Text class={cx("text-muted-foreground w-24 shrink-0", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 18 }}>
        {props.label}
      </Text>
      <Text class={cx("flex-1 text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 18 }}>
        {props.value}
      </Text>
    </View>
  );
}

function Permissions(props: {
  features: PluginMeta["features"];
  fetchHosts: string[];
  mediaHosts: string[];
  mediaReferer?: string | null;
  tickIntervalMs?: number | null;
}) {
  return (
    <View class="gap-2">
      <View class="flex-row items-center gap-2 flex-wrap">
        <Each of={featureList({ features: props.features })} key={(f) => f.label}>
          {(f) => (
            <Badge
              tone={f().on ? "brass" : "neutral"}
              icon={f().on ? "check" : "x"}
              label={f().label}
            />
          )}
        </Each>
      </View>
      <PermRow
        icon="link"
        label="数据请求域名"
        value={props.fetchHosts.length > 0 ? props.fetchHosts.join("、") : "不请求网络（仅使用内置或本地数据）"}
      />
      <PermRow
        icon="images"
        label="媒体域名"
        value={props.mediaHosts.length > 0 ? props.mediaHosts.join("、") : "不加载外部媒体"}
      />
      <If when={props.mediaReferer}>
        <PermRow icon="shield-check" label="媒体 Referer" value={props.mediaReferer ?? ""} />
      </If>
      <PermRow
        icon="clock"
        label="定时刷新"
        value={props.tickIntervalMs ? `每 ${Math.round((props.tickIntervalMs ?? 0) / 1000)} 秒` : "不启用"}
      />
      <PermRow icon="hard-drive" label="本地存储配额" value={`${STORAGE_QUOTA}（每插件）`} />
    </View>
  );
}

function PluginCard(props: {
  meta: PluginMeta;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onLogs: () => void;
  onUninstall: () => void;
}) {
  const m = () => props.meta;
  return (
    <Surface class="p-4 gap-3" testID={`plugin-${m().id}`}>
      <View class="flex-row items-start gap-3">
        <View class={cx("items-center justify-center bg-muted shrink-0", isTouch() ? "size-11" : "size-10", RADIUS.control)}>
          <Icon name="puzzle" size={isTouch() ? 21 : 19} tone="brass" />
        </View>
        <View class="flex-1 gap-1">
          <View class="flex-row items-center gap-2 flex-wrap">
            <Text class={cx("font-semibold text-foreground", pick("text-[15px]", "text-[16px]"))} style={{ numberOfLines: 1 }}>
              {m().name}
            </Text>
            <Badge tone="neutral" label={`v${m().version}`} />
            <If when={!m().enabled}>
              <Badge tone="neutral" label="已停用" />
            </If>
          </View>
          <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ numberOfLines: 1 }}>
            {m().id}
            {m().author ? ` · ${m().author}` : ""}
          </Text>
        </View>
        <View class="flex-row items-center gap-2 shrink-0">
          <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))}>{() => (m().enabled ? "已启用" : "已停用")}</Text>
          <Switch
            checked={m().enabled}
            disabled={props.busy}
            label={m().enabled ? `停用 ${m().name}` : `启用 ${m().name}`}
            onChange={(v) => props.onToggle(v)}
            testID={`plugin-switch-${m().id}`}
          />
        </View>
      </View>

      <If when={!!m().description}>
        <Text class={cx("text-muted-foreground", pick("text-sm", "text-[15px]"))} style={{ lineHeight: isTouch() ? 23 : 21 }}>
          {m().description}
        </Text>
      </If>

      <View class="gap-2 px-3 py-2.5 rounded-(--radius) bg-muted/50 border border-border">
        <Permissions
          features={m().features}
          fetchHosts={m().fetchHosts}
          mediaHosts={m().mediaHosts}
          mediaReferer={m().mediaReferer}
          tickIntervalMs={m().tickIntervalMs}
        />
      </View>

      <View class={isCompact() ? "flex-col items-stretch gap-2.5" : "flex-row items-center justify-between gap-2"}>
        <Text class={cx("flex-1 text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ numberOfLines: 1 }}>
          {`安装于 ${formatTimestamp(m().installedAtMs)} · ${formatBytes(m().sizeBytes)} · sha256 ${m().sha256.slice(0, 12)}…`}
        </Text>
        <View class={isCompact() ? "flex-row items-center gap-2" : "flex-row items-center gap-1.5"}>
          <Button label="日志" size="sm" variant="outline" icon="file-text" class={isCompact() ? "flex-1" : undefined} onPress={() => props.onLogs()} testID={`plugin-logs-${m().id}`} />
          <Button
            label="卸载"
            size="sm"
            variant="ghost"
            icon="trash-2"
            class={isCompact() ? "flex-1" : undefined}
            disabled={props.busy}
            onPress={() => props.onUninstall()}
            testID={`plugin-uninstall-${m().id}`}
          />
        </View>
      </View>
    </Surface>
  );
}

function levelTone(level: string): "danger" | "warning" | "neutral" {
  const l = level.toLowerCase();
  if (l === "error" || l === "fatal") return "danger";
  if (l === "warn" || l === "warning") return "warning";
  return "neutral";
}

export function PluginsPage() {
  const preview = signal<InstallPreview | null>(null);
  const inspectBusy = signal(false);
  const inspectError = signal<string | null>(null);
  const installBusy = signal(false);
  const installError = signal<string | null>(null);
  const installStage = signal<InstallStage>("idle");
  const installProgress = signal(0);
  let installStageTimer: number | null = null;
  const busyPluginId = signal<string | null>(null);

  function clearInstallStageTimer() {
    if (installStageTimer !== null) {
      clearTimeout(installStageTimer);
      installStageTimer = null;
    }
  }

  function resetInstallAnim() {
    clearInstallStageTimer();
    installStage.set("idle");
    installProgress.set(0);
  }

  const logsFor = signal<PluginMeta | null>(null);
  const logEntries = signal<LogEntry[]>([]);
  const logText = signal("");
  const logsBusy = signal(false);
  const logsError = signal<string | null>(null);

  async function pickPluginFile() {
    if (inspectBusy()) return;
    inspectError.set(null);
    pickedBytes = null;
    if (isTouch()) {
      await pickOnMobile();
      return;
    }
    let path: string | null = null;
    try {
      path = await FileDialog.openFile({
        title: "选择站点插件",
        buttonLabel: "检查插件",
        filters: [{ name: "WebAssembly 组件", extensions: ["wasm"] }],
      });
    } catch (e) {
      toast.error("无法打开文件选择器：" + errorText(parseError(e)));
      return;
    }
    if (!path) return;
    await inspectAt(path);
  }

  /** 移动端（Android）：系统文档选择器只交出字节流，读入内存后直接交给宿主检查。 */
  async function pickOnMobile() {
    let picked: { name: string; type: string; size: number; status: string; file: { arrayBuffer(): Promise<ArrayBuffer> } | null } | null = null;
    try {
      const list = await Picker.pickFiles({
        multiple: false,
        maxSize: MAX_PLUGIN_BYTES,
        filters: [{ name: "WebAssembly 组件", extensions: ["wasm"] }],
      });
      picked = (list && list[0]) || null;
    } catch (e) {
      toast.error("无法打开文件选择器：" + errorText(parseError(e)));
      return;
    }
    if (!picked) return;
    if (picked.status === "tooLarge" || !picked.file) {
      inspectError.set(`插件文件超过 ${Math.round(MAX_PLUGIN_BYTES / (1024 * 1024))} MiB 上限，或无法读取。`);
      return;
    }
    inspectBusy.set(true);
    installError.set(null);
    try {
      const bytes = new Uint8Array(await picked.file.arrayBuffer());
      const pv = await inspectPluginBytes(picked.name, bytes);
      pickedBytes = { name: picked.name, bytes };
      preview.set(pv);
    } catch (e) {
      inspectError.set(errorText(parseError(e)));
    } finally {
      inspectBusy.set(false);
    }
  }

  async function inspectAt(path: string) {
    inspectBusy.set(true);
    installError.set(null);
    try {
      const pv = await inspectPluginFile(path);
      preview.set(pv);
    } catch (e) {
      inspectError.set(errorText(parseError(e)));
    } finally {
      inspectBusy.set(false);
    }
  }

  async function confirmInstall() {
    const pv = preview();
    if (!pv || installBusy()) return;
    installBusy.set(true);
    installError.set(null);
    installStage.set("preparing");
    installProgress.set(20);
    clearInstallStageTimer();
    // 真实安装耗时通常超过 160ms：先展示“校验中”，随后切到“写入并注册”。
    installStageTimer = setTimeout(() => {
      installStageTimer = null;
      if (installStage() === "preparing") {
        installStage.set("installing");
        installProgress.set(68);
      }
    }, 160);
    const picked = pickedBytes && pickedBytes.name === pv.path ? pickedBytes : null;
    try {
      const meta = picked ? await installPluginBytes(picked.name, picked.bytes) : await installPluginFile(pv.path);
      clearInstallStageTimer();
      installStage.set("done");
      installProgress.set(100);
      // 完成态停留片刻，让进度条走完、勾选徽标弹入；随后收起对话框并提示结果。
      await new Promise<void>((resolve) => setTimeout(resolve, 420));
      if (picked) pickedBytes = null;
      preview.set(null);
      resetInstallAnim();
      toast.success(`${pv.existingVersion ? "已更新" : "已安装"}「${meta.name}」v${meta.version}`);
    } catch (e) {
      resetInstallAnim();
      installError.set(errorText(parseError(e)));
    } finally {
      clearInstallStageTimer();
      installBusy.set(false);
    }
  }

  async function askUninstall(meta: PluginMeta) {
    const ok = await confirmAction({
      title: `卸载「${meta.name}」？`,
      description: "插件程序、插件数据与该插件进行中的下载任务都会被删除，此操作不可撤销。",
      confirmLabel: "卸载",
      destructive: true,
    });
    if (!ok) return;
    busyPluginId.set(meta.id);
    try {
      await uninstallPluginAction(meta);
    } finally {
      busyPluginId.set(null);
    }
  }

  async function onToggle(meta: PluginMeta, enabled: boolean) {
    busyPluginId.set(meta.id);
    try {
      await togglePlugin(meta, enabled);
    } finally {
      busyPluginId.set(null);
    }
  }

  async function openLogs(meta: PluginMeta) {
    logsFor.set(meta);
    logEntries.set([]);
    logText.set("");
    logsError.set(null);
    logsBusy.set(true);
    try {
      const res = await loadPluginLogs(meta.id);
      logEntries.set(res.entries);
      logText.set(res.text);
    } catch (e) {
      logsError.set(errorText(parseError(e)));
    } finally {
      logsBusy.set(false);
    }
  }

  async function onClearLogs() {
    const meta = logsFor();
    if (!meta) return;
    try {
      await clearPluginLogs(meta.id);
      logEntries.set([]);
      logText.set("");
      toast.info("日志已清空");
    } catch (e) {
      toast.error("清空日志失败：" + errorText(parseError(e)));
    }
  }

  effect(() => {
    void refreshPlugins();
  });

  // 来自空画廊的“安装插件…”：打开文件选择器。先让出微任务，避免在 effect 运行期内同步写信号。
  effect(() => {
    const req = installRequest();
    if (req > handledInstallRequest) {
      handledInstallRequest = req;
      void Promise.resolve().then(() => pickPluginFile());
    }
  });

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="plugins-page">
      <PageTop title="插件管理" subtitle="安装 .wasm 站点插件来添加画廊来源；Vitrine 本身不内置任何站点。">
        <If when={isPhone()}>
          <IconButton
            icon="package"
            label="安装插件…"
            variant="primary"
            onPress={() => void pickPluginFile()}
            testID="install-plugin"
          />
        </If>
        <If when={!isPhone()}>
          <Button
            label="安装插件…"
            icon="package"
            size="sm"
            loading={inspectBusy()}
            onPress={() => void pickPluginFile()}
            testID="install-plugin"
          />
        </If>
      </PageTop>

      <Scroll class="flex-1" contentClass="items-center" testID="plugins-scroll">
        <View
          class={isCompact() ? (isPhone() ? "w-full max-w-4xl px-3 pt-4 gap-4" : "w-full max-w-4xl px-4 pt-4 gap-4") : "w-full max-w-4xl px-7 py-6 gap-4"}
          style={isCompact() ? { paddingBottom: 24 + safeBottom() } : undefined}
        >
          {() => {
            const list = installedPlugins();
            if (list.length === 0) {
              return (
                <EmptyState
                  icon="puzzle"
                  title="还没有安装插件"
                  description="点击「安装插件…」选择一个 .wasm 插件文件。安装前会先检查组件并展示它申请的域名与功能权限。"
                >
                  <Button label="安装插件…" icon="package" onPress={() => void pickPluginFile()} loading={inspectBusy()} />
                  <Button label="查看插件规范" variant="outline" icon="file-text" onPress={() => void openExternal(SPEC_URL)} />
                </EmptyState>
              );
            }
            return (
              <View class="gap-3">
                <Each of={list} key={(p) => p.id}>
                  {(p) => (
                    <PluginCard
                      meta={p()}
                      busy={busyPluginId() === p().id}
                      onToggle={(v) => void onToggle(p(), v)}
                      onLogs={() => void openLogs(p())}
                      onUninstall={() => void askUninstall(p())}
                    />
                  )}
                </Each>
                <View class="flex-row justify-center pt-2">
                  <Button label="查看插件规范" variant="ghost" size="sm" icon="file-text" onPress={() => void openExternal(SPEC_URL)} />
                </View>
              </View>
            );
          }}
        </View>
      </Scroll>

      {/* 安装 / 更新确认 */}
      <Dialog
        open={!!preview()}
        onOpenChange={(open) => {
          if (!open && !installBusy()) {
            preview.set(null);
            pickedBytes = null;
            resetInstallAnim();
          }
        }}
        title={
          preview()?.existingVersion
            ? `更新插件：${preview()?.name ?? ""}`
            : `安装插件：${preview()?.name ?? ""}`
        }
        description={
          installStage() !== "idle"
            ? "正在安装插件，请稍候。"
            : "请确认插件来源与它申请的权限。插件只能访问下列域名与本地存储配额。"
        }
        widthClass="w-[560px]"
        testID="install-dialog"
        footer={
          <>
            <If when={!installBusy() && installStage() === "idle"}>
              <Button
                label="取消"
                variant="outline"
                onPress={() => {
                  preview.set(null);
                  pickedBytes = null;
                }}
              />
            </If>
            <If when={installStage() === "done"}>
              <View
                class="flex-row items-center gap-1.5 h-9 px-3.5 rounded-(--radius) bg-success/15 border border-success/30"
                testID="install-done-footer"
              >
                <Icon name="circle-check" size={16} tone="success" />
                <Text class="text-sm font-medium text-success">安装完成</Text>
              </View>
            </If>
            <If when={installStage() !== "done"}>
              <Button
                label={
                  installBusy()
                    ? installStage() === "installing"
                      ? "正在安装…"
                      : "正在校验…"
                    : preview()?.existingVersion
                      ? preview()?.downgrade
                        ? "降级安装"
                        : "更新"
                      : "安装"
                }
                icon="check"
                loading={installBusy()}
                disabled={installBusy()}
                onPress={() => void confirmInstall()}
                testID="install-confirm"
              />
            </If>
          </>
        }
      >
        {() => {
          const pv = preview();
          if (!pv) return null;
          if (installStage() !== "idle") {
            return (
              <InstallProgressPanel
                name={pv.name}
                version={pv.version}
                stage={installStage()}
                progress={installProgress()}
              />
            );
          }
          return (
            <View class="gap-3">
              <View class="gap-1.5 px-3 py-2.5 rounded-(--radius) bg-muted/50 border border-border">
                <View class="flex-row items-center gap-2 flex-wrap">
                  <Text class={cx("font-semibold text-foreground", pick("text-sm", "text-[15px]"))}>{pv.name}</Text>
                  <Badge tone="brass" label={`v${pv.version}`} />
                  <Badge tone="neutral" label={`插件 API v${pv.apiVersion}`} />
                </View>
                <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))}>
                  {[pv.id, pv.author ? `作者 ${pv.author}` : null, `文件 ${baseName(pv.path)}`, formatBytes(pv.sizeBytes)].filter(Boolean).join(" · ")}
                </Text>
                <If when={!!pv.description}>
                  <Text class={cx("text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 18 }}>{pv.description}</Text>
                </If>
              </View>

              <If when={!!pv.existingVersion}>
                <Banner
                  tone={pv.downgrade ? "warning" : "info"}
                  message={
                    pv.downgrade
                      ? `这是一次降级：已安装 v${pv.existingVersion}，将替换为 v${pv.version}。`
                      : `已安装 v${pv.existingVersion}，将更新为 v${pv.version}。插件数据会保留。`
                  }
                />
              </If>

              <If when={pv.changes.length > 0}>
                <View class="gap-1">
                  <Text class="text-xs font-medium text-foreground">版本变化</Text>
                  <Each of={pv.changes} key={(c, i) => `${i}-${c}`}>
                    {(c) => (
                      <Text class="text-xs text-muted-foreground" style={{ lineHeight: 18 }}>
                        · {c()}
                      </Text>
                    )}
                  </Each>
                </View>
              </If>

              <View class="gap-2">
                <Text class="text-xs font-medium text-foreground">权限与限制</Text>
                <View class="gap-2 px-3 py-2.5 rounded-(--radius) bg-muted/50 border border-border">
                  <Permissions
                    features={pv.features}
                    fetchHosts={pv.fetchHosts}
                    mediaHosts={pv.mediaHosts}
                    mediaReferer={pv.mediaReferer}
                    tickIntervalMs={pv.tickIntervalMs}
                  />
                </View>
                <Text class="text-[11px] text-muted-foreground">
                  {`组件 sha256：${pv.sha256.slice(0, 24)}…`}
                </Text>
              </View>

              <If when={!!installError()}>
                <Banner tone="danger" message={installError() ?? ""} />
              </If>
            </View>
          );
        }}
      </Dialog>

      {/* 检查失败 */}
      <Dialog
        open={!!inspectError()}
        onOpenChange={(open) => {
          if (!open) inspectError.set(null);
        }}
        title="无法安装插件"
        description="所选文件不是有效的 Vitrine 站点插件，或接口版本不受支持。"
        testID="inspect-error-dialog"
        footer={<Button label="知道了" onPress={() => inspectError.set(null)} />}
      >
        <Banner tone="danger" message={inspectError() ?? ""} />
      </Dialog>

      {/* 插件日志 */}
      <Dialog
        open={!!logsFor()}
        onOpenChange={(open) => {
          if (!open) logsFor.set(null);
        }}
        title={`插件日志：${logsFor()?.name ?? ""}`}
        description="最近 200 条宿主调用、网络与错误记录，便于排查插件行为。"
        widthClass="w-[680px]"
        testID="logs-dialog"
        footer={
          <>
            <Button
              label="复制"
              variant="outline"
              size="sm"
              icon="copy"
              disabled={logsBusy() || logEntries().length === 0}
              onPress={() => void copyText(logText(), "日志已复制")}
              testID="logs-copy"
            />
            <Button
              label="清空"
              variant="outline"
              size="sm"
              icon="trash-2"
              disabled={logsBusy() || logEntries().length === 0}
              onPress={() => void onClearLogs()}
              testID="logs-clear"
            />
            <Button label="关闭" variant="outline" size="sm" onPress={() => logsFor.set(null)} />
          </>
        }
      >
        {() => {
          if (logsBusy()) {
            return (
              <View class="items-center justify-center gap-2 py-8">
                <Spinner size={18} />
                <Text class="text-xs text-muted-foreground">正在读取日志…</Text>
              </View>
            );
          }
          if (logsError()) {
            return <ErrorState compact message={logsError() ?? ""} title="日志读取失败" />;
          }
          if (logEntries().length === 0) {
            return (
              <View class="items-center justify-center gap-2 py-8">
                <Icon name="file-text" size={24} tone="muted" />
                <Text class="text-xs text-muted-foreground">暂无日志。插件被调用、请求网络或出错时会记录在这里。</Text>
              </View>
            );
          }
          return (
            <Scroll
              style={{ maxHeight: isCompact() ? Math.max(200, Math.round(windowSize().height * 0.42)) : 360 }}
              class="rounded-(--radius) border border-border bg-muted/40"
              testID="logs-scroll"
            >
              <View class="p-2.5 gap-1.5">
                <Each of={logEntries()} key={(e, i) => `${i}-${e.tsMs}`}>
                  {(entry) => (
                    <View class="flex-row items-start gap-2">
                      <Text class="text-[11px] text-muted-foreground w-16 shrink-0" style={{ fontVariant: ["tabular-nums"] }}>
                        {formatClock(entry().tsMs)}
                      </Text>
                      <Badge tone={levelTone(entry().level)} label={entry().level.toUpperCase()} />
                      <Text class="flex-1 text-xs text-foreground" style={{ lineHeight: 18 }}>
                        {entry().message}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          );
        }}
      </Dialog>
    </View>
  );
}
