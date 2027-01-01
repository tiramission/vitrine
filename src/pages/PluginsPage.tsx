// 来源（插件管理，Prism）：安装 / 更新（先检查 .wasm 并展示权限摘要）、启用 / 停用、卸载、日志查看。
// 桌面为两列白色圆角卡片 + 蓝橙渐变「接入新来源」卡；紧凑布局为单列。
import { effect, Scroll, signal, Text, token, View, windowSize } from "nsh";
import { Picker } from "nsh";
import { FileDialog } from "nsh/desktop";
import { parseError } from "../api";
import { errorText, formatBytes, formatClock, formatTimestamp } from "../format";
import {
  clearPluginLogs,
  copyText,
  discardPluginPreview,
  inspectPluginBytes,
  inspectPluginFile,
  installPluginPending,
  installedPlugins,
  installRequest,
  loadPluginLogs,
  openExternal,
  refreshPlugins,
  togglePlugin,
  uninstallPluginAction,
} from "../store";
import type { InstallPreview, LogEntry, PluginMeta } from "../types";
import { PageTop } from "../components/PageTop";
import { Badge, Banner, EmptyState, ErrorState, ProgressBar, Spinner, Surface } from "../ui/Feedback";
import { Button } from "../ui/Button";
import { Switch } from "../ui/Switch";
import { Dialog, confirmAction } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { cx, FOCUS_RING, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { toast } from "../ui/Toast";
import { isCompact, isPhone, isTouch, pick, safeBottom } from "../ui/responsive";

const SPEC_URL = "https://github.com/tiramission/vitrine/blob/main/docs/plugin-spec.md";
const STORAGE_QUOTA = "16 MiB";
/** 与宿主 `MAX_PLUGIN_FILE` 一致：移动端选择器不读取更大的文件。 */
const MAX_PLUGIN_BYTES = 32 * 1024 * 1024;

let handledInstallRequest = 0;

function contentWidth(): number {
  if (isCompact()) return Math.max(260, windowSize().width - (isPhone() ? 32 : 40));
  return Math.max(560, Math.min(1120, windowSize().width - 48));
}

function cardWidth(): number {
  if (isCompact()) return contentWidth();
  return Math.floor((contentWidth() - 14) / 2);
}

/** 安装进行中的真实状态反馈：宿主校验并写入时展示转圈与不确定进度条，不额外等待。 */
function InstallProgressPanel(props: { name: string; version: string }) {
  return (
    <View class="gap-4 py-2" testID="install-progress">
      <View class="items-center gap-3 py-2">
        <View class="size-16 items-center justify-center rounded-full bg-primary/12">
          <Spinner size={28} tone="primary" />
        </View>
        <View class="items-center gap-1">
          <Text class="text-base font-bold text-foreground" testID="install-progress-label">
            正在安装插件…
          </Text>
          <Text class="text-[11px] text-muted-foreground">{`${props.name} v${props.version}`}</Text>
        </View>
      </View>
      <View class="gap-1.5">
        <ProgressBar value={null} tone="brass" testID="install-progress-bar" />
        <View class="flex-row items-center justify-between">
          <Text class="text-[11px] text-muted-foreground">正在写入插件并注册站点</Text>
          <Text class="text-[11px] text-muted-foreground">请稍候</Text>
        </View>
      </View>
    </View>
  );
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function enabledFeatureLabels(features: PluginMeta["features"]): string[] {
  const labels: string[] = [];
  if (features.search) labels.push("搜索");
  if (features.categories) labels.push("分类");
  if (features.password) labels.push("密码帖");
  if (features.downloads) labels.push("附加下载");
  return labels;
}

function PermissionChips(props: { features: PluginMeta["features"] }) {
  const labels = enabledFeatureLabels(props.features);
  return (
    <View class="flex-row items-center gap-1.5 flex-wrap">
      <If when={labels.length > 0}>
        <Each of={labels} key={(label) => label}>
          {(label) => <Badge tone="primary" icon="check" label={label()} />}
        </Each>
      </If>
      <If when={labels.length === 0}>
        <Text class="text-xs text-muted-foreground">仅基础浏览能力</Text>
      </If>
    </View>
  );
}

function PermissionDetails(props: {
  fetchHosts: string[];
  mediaHosts: string[];
  mediaReferer?: string | null;
  tickIntervalMs?: number | null;
}) {
  const lineHeight = isTouch() ? 20 : 19;
  return (
    <View class="gap-3">
      <View class="gap-1">
        <Text class="text-[11px] font-bold text-muted-foreground">{`数据请求域名（${props.fetchHosts.length}）`}</Text>
        <Text class={cx("text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight }}>
          {props.fetchHosts.length > 0 ? props.fetchHosts.join("、") : "不请求网络（仅使用内置或本地数据）"}
        </Text>
      </View>
      <View class="gap-1">
        <Text class="text-[11px] font-bold text-muted-foreground">{`媒体域名（${props.mediaHosts.length}）`}</Text>
        <Text class={cx("text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight }}>
          {props.mediaHosts.length > 0 ? props.mediaHosts.join("、") : "不加载外部媒体"}
        </Text>
      </View>
      <If when={props.mediaReferer}>
        <View class="gap-1">
          <Text class="text-[11px] font-bold text-muted-foreground">媒体 Referer</Text>
          <Text class={cx("text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight }}>
            {props.mediaReferer ?? ""}
          </Text>
        </View>
      </If>
      <View class="flex-row items-center justify-between gap-3">
        <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))}>定时刷新</Text>
        <Text class={cx("font-medium text-foreground", pick("text-xs", "text-[13px]"))}>
          {props.tickIntervalMs ? `每 ${Math.round((props.tickIntervalMs ?? 0) / 1000)} 秒` : "不启用"}
        </Text>
      </View>
      <View class="flex-row items-center justify-between gap-3">
        <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))}>本地存储配额</Text>
        <Text class={cx("font-medium text-foreground", pick("text-xs", "text-[13px]"))}>{`${STORAGE_QUOTA}（每插件）`}</Text>
      </View>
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
    <View class="gap-3">
      <View class="gap-1.5">
        <Text class="text-[11px] font-bold text-muted-foreground">已请求功能</Text>
        <PermissionChips features={props.features} />
      </View>
      <PermissionDetails
        fetchHosts={props.fetchHosts}
        mediaHosts={props.mediaHosts}
        mediaReferer={props.mediaReferer}
        tickIntervalMs={props.tickIntervalMs}
      />
    </View>
  );
}

function permissionSummary(meta: PluginMeta): string {
  const data = meta.fetchHosts.length > 0 ? `数据 ${meta.fetchHosts.length} 个域名` : "不请求网络";
  const media = meta.mediaHosts.length > 0 ? `媒体 ${meta.mediaHosts.length} 个域名` : "不加载媒体";
  return `${data} · ${media} · 存储 ${STORAGE_QUOTA}`;
}

/** 蓝橙渐变的「接入新来源」卡：点击选择 .wasm 插件文件。 */
function AddSourceCard(props: { busy: boolean; onPress: () => void }) {
  return (
    <View
      class={cx("relative overflow-hidden p-4 justify-between min-h-44", FOCUS_RING, motionClass("fast", "transform"), "active:scale-[0.995]")}
      style={{
        width: cardWidth(),
        borderRadius: 24,
        backgroundImage: `linear-gradient(120deg, ${token("primary")} 0%, ${token("primary")} 46%, ${token("highlight")} 100%)`,
      }}
      role="button"
      focusable
      accessibilityLabel="接入新来源：选择 .wasm 插件文件"
      testID="add-source-card"
      onPress={props.onPress}
    >
      <View class="absolute -top-8 -right-8 size-32 rounded-full bg-plate/10" />
      <View class="absolute top-16 right-12 size-10 rounded-full bg-plate/20" />
      <View class="gap-2 pr-10">
        <View class="self-start flex-row items-center gap-1.5 h-7 px-2.5 rounded-full bg-plate/90">
          <Icon name="plus" size={12} tone="plateFg" />
          <Text class="text-[11px] font-bold text-plate-foreground">接入新来源</Text>
        </View>
        <Text class="text-[21px] font-bold text-on-media tracking-tight" style={{ lineHeight: 26 }}>
          添加一个站点插件
        </Text>
        <Text class="text-[13px] text-on-media/90" style={{ lineHeight: 19 }}>
          选择 .wasm 文件，确认权限摘要后安装。插件只能访问清单声明的域名。
        </Text>
      </View>
      <View class="flex-row items-center justify-between gap-3 pt-3">
        <View class="flex-row items-center gap-2 h-9 px-3.5 rounded-full bg-plate">
          {() => (props.busy ? <Spinner size={15} tone="plateFg" /> : <Icon name="package" size={15} tone="plateFg" />)}
          <Text class="text-[13px] font-bold text-plate-foreground">{props.busy ? "正在检查插件…" : "选择 .wasm 文件"}</Text>
        </View>
        <Icon name="arrow-right" size={18} tone="onMedia" />
      </View>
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
  const detailsOpen = signal(false);
  return (
    <Surface class="p-4 gap-3" style={{ width: cardWidth() }} testID={`plugin-${m().id}`}>
      <View class="flex-row items-start gap-2.5">
        <View class={cx("items-center justify-center bg-primary/12 shrink-0", isTouch() ? "size-11" : "size-10", RADIUS.control)}>
          <Icon name="puzzle" size={isTouch() ? 20 : 18} tone="primary" />
        </View>
        <View class="flex-1 gap-1">
          <View class="flex-row items-center gap-2 flex-wrap">
            <Text class={cx("font-bold text-foreground tracking-tight", pick("text-[17px]", "text-[18px]"))} style={{ numberOfLines: 1 }}>
              {m().name}
            </Text>
            <Badge tone="primary" label={`v${m().version}`} />
          </View>
          <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ numberOfLines: 1 }}>
            {m().id}
            {m().author ? ` · ${m().author}` : ""}
          </Text>
        </View>
        <View class="items-center gap-1 shrink-0">
          <Switch
            checked={m().enabled}
            disabled={props.busy}
            label={m().enabled ? `停用 ${m().name}` : `启用 ${m().name}`}
            onChange={(v) => props.onToggle(v)}
            testID={`plugin-switch-${m().id}`}
          />
          <Text class={cx("text-[11px] font-bold", m().enabled ? "text-success" : "text-muted-foreground")}>
            {() => (m().enabled ? "已启用" : "已停用")}
          </Text>
        </View>
      </View>

      <If when={!!m().description}>
        <Text class={cx("text-muted-foreground", pick("text-[13px]", "text-[13px]"))} style={{ lineHeight: isTouch() ? 21 : 19 }}>
          {m().description}
        </Text>
      </If>

      <View class="gap-1.5">
        <PermissionChips features={m().features} />
        <View
          class={cx(
            "flex-row items-center justify-between gap-2 rounded-xl px-3 -mx-1 bg-muted/60",
            pick("h-9", "h-11"),
            FOCUS_RING,
            motionClass("instant", "colors"),
            "hover:bg-secondary active:bg-secondary",
          )}
          role="button"
          focusable
          accessibilityLabel={detailsOpen() ? `收起 ${m().name} 的权限详情` : `查看 ${m().name} 的权限详情`}
          accessibilityState={{ expanded: detailsOpen() }}
          testID={`plugin-permissions-toggle-${m().id}`}
          onPress={() => detailsOpen.set(!detailsOpen())}
        >
          <Text class="flex-1 text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {permissionSummary(m())}
          </Text>
          <View class="flex-row items-center gap-1 shrink-0 pr-2">
            <Text class="text-xs font-bold text-foreground">
              {detailsOpen() ? "收起权限" : "权限详情"}
            </Text>
            <Icon name={detailsOpen() ? "chevron-up" : "chevron-down"} size={14} tone="primary" />
          </View>
        </View>
        <If when={detailsOpen()}>
          <View
            class="gap-2 px-3.5 py-3 rounded-2xl bg-muted/60 border border-border/70"
            testID={`plugin-permissions-${m().id}`}
          >
            <PermissionDetails
              fetchHosts={m().fetchHosts}
              mediaHosts={m().mediaHosts}
              mediaReferer={m().mediaReferer}
              tickIntervalMs={m().tickIntervalMs}
            />
          </View>
        </If>
      </View>

      <View class={isCompact() ? "gap-2 pt-2.5 border-t border-border/70" : "flex-row items-center justify-between gap-2 pt-2.5 border-t border-border/70"}>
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
  const busyPlugins = signal<Record<string, boolean>>({});
  let logsToken = 0;
  const setPluginBusy = (id: string, busy: boolean) => {
    busyPlugins.update((m) => {
      if (busy) return { ...m, [id]: true };
      const next = { ...m };
      delete next[id];
      return next;
    });
  };

  function cancelPreview() {
    if (installBusy()) return;
    const pv = preview();
    preview.set(null);
    installError.set(null);
    if (pv?.token) void discardPluginPreview(pv.token);
  }

  const logsFor = signal<PluginMeta | null>(null);
  const logEntries = signal<LogEntry[]>([]);
  const logText = signal("");
  const logsBusy = signal(false);
  const logsError = signal<string | null>(null);

  async function pickPluginFile() {
    if (inspectBusy()) return;
    inspectError.set(null);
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
    try {
      const meta = await installPluginPending(pv.token);
      preview.set(null);
      toast.success(`${pv.existingVersion ? "已更新" : "已安装"}「${meta.name}」v${meta.version}`);
    } catch (e) {
      installError.set(errorText(parseError(e)));
    } finally {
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
    if (!ok || busyPlugins()[meta.id]) return;
    setPluginBusy(meta.id, true);
    try {
      await uninstallPluginAction(meta);
    } finally {
      setPluginBusy(meta.id, false);
    }
  }

  async function onToggle(meta: PluginMeta, enabled: boolean) {
    if (busyPlugins()[meta.id]) return;
    setPluginBusy(meta.id, true);
    try {
      await togglePlugin(meta, enabled);
    } finally {
      setPluginBusy(meta.id, false);
    }
  }

  async function openLogs(meta: PluginMeta) {
    const token = ++logsToken;
    logsFor.set(meta);
    logEntries.set([]);
    logText.set("");
    logsError.set(null);
    logsBusy.set(true);
    try {
      const res = await loadPluginLogs(meta.id);
      if (token !== logsToken || logsFor()?.id !== meta.id) return;
      logEntries.set(res.entries);
      logText.set(res.text);
    } catch (e) {
      if (token !== logsToken || logsFor()?.id !== meta.id) return;
      logsError.set(errorText(parseError(e)));
    } finally {
      if (token === logsToken) logsBusy.set(false);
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

  // 来自空画廊 / 顶栏的“安装插件”：打开文件选择器。先让出微任务，避免在 effect 运行期内同步写信号。
  effect(() => {
    const req = installRequest();
    if (req > handledInstallRequest) {
      handledInstallRequest = req;
      void Promise.resolve().then(() => pickPluginFile());
    }
  });

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="plugins-page">
      <PageTop title="来源" subtitle="用 .wasm 插件添加画廊来源">
        <If when={isPhone()}>
          <Button
            label="安装"
            icon="package"
            size="sm"
            loading={inspectBusy()}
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
          class="w-full items-center"
          style={{
            paddingLeft: isCompact() ? (isPhone() ? 16 : 20) : 24,
            paddingRight: isCompact() ? (isPhone() ? 16 : 20) : 24,
            paddingTop: isCompact() ? 2 : 0,
            paddingBottom: isCompact() ? 92 + safeBottom() : 28,
          }}
        >
          {() => {
            const list = installedPlugins();
            if (list.length === 0) {
              return (
                <View class="w-full max-w-[720px] pt-2">
                  <EmptyState
                    icon="puzzle"
                    title="还没有安装插件"
                    description="点击「安装插件…」选择一个 .wasm 插件文件。安装前会先检查组件并展示它申请的域名与功能权限。"
                  >
                    <Button label="安装插件…" icon="package" onPress={() => void pickPluginFile()} loading={inspectBusy()} />
                    <Button label="查看插件规范" variant="outline" icon="file-text" onPress={() => void openExternal(SPEC_URL)} />
                  </EmptyState>
                </View>
              );
            }
            return (
              <View class="w-full items-center gap-3" style={{ maxWidth: 1120 }}>
                <View class="w-full flex-row flex-wrap gap-3.5 items-stretch">
                  <Each of={list} key={(p) => p.id}>
                    {(p) => (
                      <PluginCard
                        meta={p()}
                        busy={!!busyPlugins()[p().id]}
                        onToggle={(v) => void onToggle(p(), v)}
                        onLogs={() => void openLogs(p())}
                        onUninstall={() => void askUninstall(p())}
                      />
                    )}
                  </Each>
                  <AddSourceCard busy={inspectBusy()} onPress={() => void pickPluginFile()} />
                </View>
                <Button label="查看插件规范" variant="ghost" size="sm" icon="file-text" onPress={() => void openExternal(SPEC_URL)} />
              </View>
            );
          }}
        </View>
      </Scroll>

      {/* 安装 / 更新确认 */}
      <Dialog
        open={!!preview()}
        onOpenChange={(open) => {
          if (!open) cancelPreview();
        }}
        title={
          preview()?.existingVersion
            ? `更新插件：${preview()?.name ?? ""}`
            : `安装插件：${preview()?.name ?? ""}`
        }
        description={
          installBusy()
            ? "正在安装插件，请稍候。"
            : "请确认插件来源与它申请的权限。插件只能访问下列域名与本地存储配额。"
        }
        widthClass="w-[560px]"
        testID="install-dialog"
        footer={
          <>
            <If when={!installBusy()}>
              <Button label="取消" variant="outline" onPress={() => cancelPreview()} />
            </If>
            <Button
              label={
                installBusy()
                  ? "正在安装…"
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
          </>
        }
      >
        {() => {
          const pv = preview();
          if (!pv) return null;
          if (installBusy()) {
            return <InstallProgressPanel name={pv.name} version={pv.version} />;
          }
          return (
            <View class="gap-3.5">
              <View class="gap-1.5 px-4 py-3.5 rounded-2xl bg-muted/60 border border-border/70">
                <View class="flex-row items-center gap-2 flex-wrap">
                  <Text class={cx("font-bold text-foreground", pick("text-[15px]", "text-[17px]"))}>{pv.name}</Text>
                  <Badge tone="primary" label={`v${pv.version}`} />
                  <Badge tone="neutral" label={`插件 API v${pv.apiVersion}`} />
                </View>
                <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))}>
                  {[pv.id, pv.author ? `作者 ${pv.author}` : null, `文件 ${baseName(pv.path)}`, formatBytes(pv.sizeBytes)].filter(Boolean).join(" · ")}
                </Text>
                <If when={!!pv.description}>
                  <Text class={cx("text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 19 }}>{pv.description}</Text>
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
                  <Text class="text-xs font-bold text-foreground">版本变化</Text>
                  <Each of={pv.changes} key={(c, i) => `${i}-${c}`}>
                    {(c) => (
                      <Text class="text-xs text-muted-foreground" style={{ lineHeight: 19 }}>
                        · {c()}
                      </Text>
                    )}
                  </Each>
                </View>
              </If>

              <View class="gap-2">
                <Text class="text-xs font-bold text-foreground">权限与限制</Text>
                <View class="gap-2 px-4 py-3.5 rounded-2xl bg-muted/60 border border-border/70">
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
          if (!open) {
            logsToken++;
            logsBusy.set(false);
            logsFor.set(null);
          }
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
            <Button label="关闭" variant="outline" size="sm" onPress={() => { logsToken++; logsBusy.set(false); logsFor.set(null); }} />
          </>
        }
      >
        {() => {
          if (logsBusy()) {
            return (
              <View class="items-center justify-center gap-2 py-8">
                <Spinner size={18} tone="primary" />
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
              class="rounded-2xl border border-border/70 bg-muted/50"
              testID="logs-scroll"
            >
              <View class="p-3 gap-2">
                <Each of={logEntries()} key={(e, i) => `${i}-${e.tsMs}`}>
                  {(entry) => (
                    <View class="flex-row items-start gap-2">
                      <Text class="text-[11px] font-medium text-muted-foreground w-16 shrink-0" style={{ fontVariant: ["tabular-nums"] }}>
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
