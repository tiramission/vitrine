// 设置页（纸墨 Atelier）：分组设置列表 —— 下载、网络代理、外观主题、媒体缓存、数据与诊断、关于。
import type { JSX } from "nsh";
import { effect, Scroll, signal, Text, View, windowSize } from "nsh";
import { FileDialog } from "nsh/desktop";
import type { ShellInfo } from "nsh/updater";
import { parseError } from "../api";
import { errorText, formatBytes } from "../format";
import {
  appRepoUrlLabel,
  appVersionLabel,
  clearCacheAction,
  copyText,
  dataDirectory,
  loadCacheStats,
  loadDiagnostics,
  navigate,
  openAppDataFolder,
  openDownloadFolder,
  openExternal,
  saveSettings,
  settingsState,
} from "../store";
import type { CacheStats, Diagnostics, Settings } from "../types";
import { PageTop } from "../components/PageTop";
import { UpdatePanel } from "../components/UpdatePanel";
import { Banner, Skeleton, Surface } from "../ui/Feedback";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Segmented } from "../ui/Segmented";
import { AppIcon, Icon, type IconName } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { cx } from "../ui/tokens";
import { isCompact, isPhone, isTouch, pick, safeBottom } from "../ui/responsive";
import { getShellInfo } from "../update";

const SPEC_URL = "https://github.com/tiramission/vitrine/blob/main/docs/plugin-spec.md";
const WEBSITE_URL = "https://tiramission.github.io/vitrine/";
const PRIVACY_URL = "https://github.com/tiramission/vitrine/blob/main/PRIVACY.md";
const MB = 1024 * 1024;
const GB = 1024 * MB;

const DEFAULT_SETTINGS: Settings = {
  downloadDir: "",
  downloadConcurrency: 2,
  proxyMode: "system",
  proxyUrl: "",
  cacheLimitBytes: GB,
  theme: "system",
};

const THEME_LABEL: Record<string, string> = { system: "跟随系统", light: "浅色", dark: "深色" };
const PROXY_MODE_LABEL: Record<string, string> = { system: "跟随系统代理", direct: "不使用代理", custom: "自定义代理" };

function isValidProxyUrl(value: string): boolean {
  return /^(https?|socks5h?):\/\/[^\s/]+:\d{1,5}\/?$/i.test(value.trim());
}

function Section(props: { icon: IconName; title: string; children?: JSX.Element }) {
  const header = (
    <View class="flex-row items-center gap-2">
      <Icon name={props.icon} size={isTouch() ? 16 : 14} tone="muted" />
      <Text class="text-[14px] font-semibold text-foreground tracking-tight">{props.title}</Text>
    </View>
  );
  if (isCompact()) {
    return (
      <View class="gap-2.5 pb-4 border-b border-border">
        {header}
        <View class="gap-3">{props.children}</View>
      </View>
    );
  }
  return (
    <Surface class="p-4 gap-3">
      <View class="border-b border-border pb-2.5">{header}</View>
      <View class="gap-3">{props.children}</View>
    </Surface>
  );
}

function Row(props: { title: string; description?: string; children?: JSX.Element }) {
  return (
    <View class={isCompact() ? "flex-col items-stretch gap-2" : "flex-row items-center justify-between gap-4"}>
      <View class={isCompact() ? "gap-1.5" : "flex-1 gap-1"}>
        <Text class={cx("font-medium text-foreground", pick("text-sm", "text-[15px]"))}>{props.title}</Text>
        <If when={props.description}>
          <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 18 }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
      <If when={props.children}>
        <View class={isCompact() ? "flex-row items-center gap-2 flex-wrap" : "shrink-0 flex-row items-center gap-2"}>{props.children}</View>
      </If>
    </View>
  );
}

function PathBox(props: { path: string }) {
  return (
    <View class="flex-row items-center gap-2 px-3 py-2 rounded-[10px] border border-border bg-muted">
      <Icon name="folder" size={isTouch() ? 16 : 14} tone="muted" />
      <Text class={cx("flex-1 text-foreground", pick("text-xs", "text-[13px]"))} style={{ numberOfLines: 2, lineHeight: isTouch() ? 20 : 18 }}>
        {props.path || "（尚未设置）"}
      </Text>
    </View>
  );
}

export function SettingsPage() {
  const stats = signal<CacheStats | null>(null);
  const diagnostics = signal<Diagnostics | null>(null);
  const statsError = signal<string | null>(null);
  const urlDraft = signal<string | null>(null);
  const shell = signal<ShellInfo | null>(null);

  const settings = (): Settings => settingsState() ?? DEFAULT_SETTINGS;
  const proxyUrlText = () => urlDraft() ?? settings().proxyUrl;
  const proxyDirty = () => urlDraft() !== null && (urlDraft() ?? "") !== settings().proxyUrl;
  const proxyError = () => {
    const v = proxyUrlText().trim();
    if (!v) return null;
    return isValidProxyUrl(v) ? null : "格式应为 http://host:port 或 socks5://host:port";
  };

  async function loadStats(announce: boolean) {
    try {
      const s = await loadCacheStats();
      stats.set(s);
      statsError.set(null);
    } catch (e) {
      statsError.set(errorText(parseError(e)));
      if (announce) toast.error("读取缓存统计失败：" + errorText(parseError(e)));
    }
  }

  async function loadDiag(announce: boolean) {
    try {
      diagnostics.set(await loadDiagnostics());
    } catch (e) {
      if (announce) toast.error("读取诊断信息失败：" + errorText(parseError(e)));
    }
  }

  effect(() => {
    void loadStats(false);
    void loadDiag(false);
    void getShellInfo().then((info) => shell.set(info));
  });

  async function patch(partial: Partial<Settings>, okMessage?: string): Promise<boolean> {
    const ok = await saveSettings({ ...settings(), ...partial });
    if (ok) {
      if (okMessage) toast.success(okMessage);
      void loadStats(false);
    }
    return ok;
  }

  async function chooseDownloadDir() {
    try {
      const dir = await FileDialog.openFolder({ title: "选择下载保存位置" });
      if (!dir) return;
      await patch({ downloadDir: dir }, "下载目录已更新");
    } catch (e) {
      toast.error("无法选择文件夹：" + errorText(parseError(e)));
    }
  }

  function onProxyMode(mode: string) {
    const s = settings();
    const url = proxyUrlText().trim();
    if (mode === "custom" && !isValidProxyUrl(url)) {
      toast.error("启用自定义代理前，请先填写有效的代理地址（http:// 或 socks5://）");
      return;
    }
    void patch(
      { proxyMode: mode, proxyUrl: mode === "custom" ? url : s.proxyUrl },
      mode === "custom" ? "已启用自定义代理" : mode === "direct" ? "已切换为不使用代理" : "已切换为跟随系统代理",
    ).then((ok) => {
      if (ok) urlDraft.set(null);
    });
  }

  async function saveProxyUrl() {
    const v = proxyUrlText().trim();
    if (!isValidProxyUrl(v)) {
      toast.error("代理地址格式无效，应为 http://host:port 或 socks5://host:port");
      return;
    }
    const ok = await patch({ proxyUrl: v }, "代理地址已保存");
    if (ok) urlDraft.set(null);
  }

  async function onTheme(mode: string) {
    await patch({ theme: mode }, `主题已切换为「${THEME_LABEL[mode] ?? mode}」`);
  }

  const cacheLimitItems = [
    { value: String(256 * MB), title: "256 MB" },
    { value: String(512 * MB), title: "512 MB" },
    { value: String(GB), title: "1 GB" },
    { value: String(2 * GB), title: "2 GB" },
    { value: String(4 * GB), title: "4 GB" },
    { value: String(8 * GB), title: "8 GB" },
  ];

  const concurrencyItems = [1, 2, 3, 4].map((n) => ({ value: String(n), title: `${n} 个` }));

  const pageWidth = () => (isCompact() ? Math.max(260, windowSize().width - (isPhone() ? 32 : 40)) : Math.max(720, Math.min(1040, windowSize().width - 48)));
  const colWidth = () => (isCompact() ? pageWidth() : Math.floor((pageWidth() - 14) / 2));

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="settings-page">
      <PageTop title="设置" subtitle="更改会立即生效并保存到本地数据目录。" />
      <Scroll class="flex-1" contentClass="items-center" testID="settings-scroll">
        <View
          class={isCompact() ? "flex-col items-stretch gap-3" : "flex-row items-start gap-3.5"}
          style={{ width: pageWidth(), paddingBottom: isCompact() ? 76 + safeBottom() : 28 }}
        >
          <View class="gap-3" style={{ width: colWidth() }}>
          {/* 下载 */}
          <Section icon="download" title="下载">
            <View class="gap-2">
              <Text class="text-sm font-medium text-foreground">下载目录</Text>
              <PathBox path={settings().downloadDir} />
              <View class="flex-row items-center gap-2 flex-wrap">
                <If when={!isTouch()}>
                  <Button label="选择文件夹…" variant="ghost" size="sm" icon="folder-open" onPress={() => void chooseDownloadDir()} testID="settings-choose-dir" />
                  <Button label="打开文件夹" variant="ghost" size="sm" icon="folder" onPress={() => void openDownloadFolder()} testID="settings-open-dir" />
                </If>
                <If when={isTouch()}>
                  <Button
                    label="复制目录路径"
                    variant="ghost"
                    size="sm"
                    icon="copy"
                    onPress={() => void copyText(settings().downloadDir, "下载目录已复制")}
                    testID="settings-copy-dir"
                  />
                </If>
              </View>
            </View>
            <Row title="同时下载数" description="1–4 个任务并行下载；修改后新任务按新数量调度。">
              <Select
                value={String(settings().downloadConcurrency)}
                items={concurrencyItems}
                onChange={(v) => {
                  if (v) void patch({ downloadConcurrency: Number(v) }, `同时下载数已设为 ${v}`);
                }}
                accessibilityLabel="同时下载数"
                class={isCompact() ? "w-40" : "w-28"}
                testID="settings-concurrency"
              />
            </Row>
          </Section>

          {/* 网络 */}
          <Section icon="sliders-horizontal" title="网络">
            <Row title="代理模式" description="系统代理、直连或自定义 HTTP / SOCKS5 代理；仅对站点的网络请求与媒体下载生效。">
              <Segmented
                value={settings().proxyMode}
                options={[
                  { value: "system", label: "跟随系统", icon: "monitor" },
                  { value: "direct", label: "不使用", icon: "power" },
                  { value: "custom", label: "自定义", icon: "sliders-horizontal" },
                ]}
                onChange={onProxyMode}
                accessibilityLabel="代理模式"
                class={isCompact() ? "w-full" : undefined}
                testID="settings-proxy-mode"
              />
            </Row>
            <View class="gap-2">
              <Field
                label="代理地址"
                description="仅在「自定义」模式下使用，例如 http://127.0.0.1:7890 或 socks5://127.0.0.1:1080。"
                error={proxyError()}
              >
                <Input
                  value={proxyUrlText()}
                  onChange={(v) => urlDraft.set(v)}
                  onSubmit={() => void saveProxyUrl()}
                  placeholder="http://127.0.0.1:7890"
                  accessibilityLabel="代理地址"
                  invalid={!!proxyError()}
                  testID="settings-proxy-url"
                />
              </Field>
              <View class="flex-row items-center gap-2 flex-wrap">
                <Button
                  label="保存代理地址"
                  size="sm"
                  variant="ghost"
                  icon="save"
                  disabled={!proxyDirty() || !!proxyError() || proxyUrlText().trim().length === 0}
                  onPress={() => void saveProxyUrl()}
                  testID="settings-proxy-save"
                />
                <If when={proxyDirty()}>
                  <Button label="还原" size="sm" variant="ghost" icon="undo-2" onPress={() => urlDraft.set(null)} />
                </If>
                <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))}>
                  {`当前生效：${PROXY_MODE_LABEL[settings().proxyMode] ?? settings().proxyMode}`}
                </Text>
              </View>
            </View>
            <Banner
              tone="info"
              icon="shield-check"
              message="插件的网络请求只会发往其清单声明的域名；代理设置不会绕过域名白名单。"
            />
          </Section>

          {/* 外观 */}
          <Section icon="sun" title="外观">
            <Row title="主题" description="跟随系统、固定浅色或固定深色；切换立即应用到整个界面。">
              <Segmented
                value={settings().theme}
                options={[
                  { value: "system", label: "跟随系统", icon: "monitor" },
                  { value: "light", label: "浅色", icon: "sun" },
                  { value: "dark", label: "深色", icon: "moon" },
                ]}
                onChange={(v) => void onTheme(v)}
                accessibilityLabel="主题"
                class={isCompact() ? "w-full" : undefined}
                testID="settings-theme"
              />
            </Row>
            <Row title="界面预览" description="查看设计系统里所有控件与状态（评审入口）。">
              <Button
                label="打开组件总览"
                variant="ghost"
                size="sm"
                icon="palette"
                onPress={() => navigate({ name: "gallery" })}
                testID="settings-open-gallery"
              />
            </Row>
          </Section>

          {/* 缓存 */}
          <Section icon="hard-drive" title="媒体缓存">
            {() => {
              if (statsError() && !stats()) {
                return <Banner tone="danger" message={`缓存统计读取失败：${statsError()}`} />;
              }
              const st = stats();
              if (!st) {
                return (
                  <View class="gap-2">
                    <Skeleton class="h-4 w-[60%]" />
                    <Skeleton class="h-4 w-[40%]" />
                  </View>
                );
              }
              const ratio = () => (st.limitBytes > 0 ? Math.min(100, Math.round((st.totalBytes / st.limitBytes) * 100)) : 0);
              return (
                <View class="gap-3">
                  <Row title="已用缓存" description={`${st.fileCount} 个文件 · 占总上限 ${ratio()}%`}>
                    <Text class="text-sm font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }} testID="settings-cache-usage">
                      {`${formatBytes(st.totalBytes)} / ${formatBytes(st.limitBytes)}`}
                    </Text>
                  </Row>
                  <Row title="缓存上限" description="超过上限时宿主自动淘汰最久未使用的媒体文件。">
                    <Select
                      value={String(settings().cacheLimitBytes)}
                      items={cacheLimitItems}
                      onChange={(v) => {
                        if (v) void patch({ cacheLimitBytes: Number(v) }, "缓存上限已更新");
                      }}
                      accessibilityLabel="缓存上限"
                      class="w-32"
                      testID="settings-cache-limit"
                    />
                  </Row>
                  <View class="flex-row items-center gap-2 flex-wrap">
                    <Button
                      label="清理缓存"
                      variant="ghost"
                      size="sm"
                      icon="trash-2"
                      onPress={() => {
                        void clearCacheAction().then(() => {
                          void loadStats(false);
                        });
                      }}
                      testID="settings-clear-cache"
                    />
                    <Button label="刷新统计" variant="ghost" size="sm" icon="refresh-cw" onPress={() => void loadStats(true)} />
                  </View>
                </View>
              );
            }}
          </Section>
          </View>

          <View class="gap-3" style={{ width: colWidth() }}>
          {/* 数据与诊断 */}
          <Section icon="cpu" title="数据与诊断">
            <View class="gap-2">
              <Text class="text-sm font-medium text-foreground">数据目录</Text>
              <PathBox path={dataDirectory()} />
              <View class="flex-row items-center gap-2 flex-wrap">
                <If when={!isTouch()}>
                  <Button label="打开数据目录" variant="ghost" size="sm" icon="folder-open" onPress={() => void openAppDataFolder()} testID="settings-open-data" />
                </If>
                <If when={isTouch()}>
                  <Button
                    label="复制数据目录路径"
                    variant="ghost"
                    size="sm"
                    icon="copy"
                    onPress={() => void copyText(dataDirectory(), "数据目录已复制")}
                    testID="settings-copy-data"
                  />
                </If>
              </View>
            </View>
            {() => {
              const d = diagnostics();
              return (
                <View class="gap-2">
                  <Text class="text-sm font-medium text-foreground">运行诊断</Text>
                  <If when={d}>
                    <View class="flex-row items-center gap-x-4 gap-y-1 flex-wrap">
                      <Text class="text-xs text-muted-foreground">{`运行中的插件实例：${d?.instances ?? 0}`}</Text>
                      <View class="flex-row items-center gap-1.5">
                        <Icon name="circle-check" size={isTouch() ? 14 : 13} tone="success" />
                        <Text class="text-xs text-success">宿主状态正常</Text>
                      </View>
                    </View>
                  </If>
                  <If when={d}>
                    <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ numberOfLines: 2 }}>
                      {`根目录：${d?.root ?? ""}`}
                    </Text>
                  </If>
                  <View class="flex-row items-center gap-2">
                    <Button
                      label="刷新诊断"
                      variant="ghost"
                      size="sm"
                      icon="refresh-cw"
                      onPress={() => {
                        void loadDiag(true).then(() => toast.info("诊断信息已刷新"));
                      }}
                    />
                  </View>
                </View>
              );
            }}
          </Section>

          {/* 关于与更新 */}
          <Section icon="info" title="关于与更新">
            <View class="flex-row items-center gap-3">
              <AppIcon size={40} />
              <View class="flex-1 gap-1">
                <Text class="text-[15px] font-semibold text-foreground">Vitrine</Text>
                {() => {
                  const sh = shell();
                  const parts = [`v${appVersionLabel()}`];
                  if (sh?.build != null) parts.push(`build ${sh.build}`);
                  if (sh) parts.push(`NSH ${sh.nshVersion}`);
                  return (
                    <Text class="text-xs text-muted-foreground" testID="settings-version">
                      {parts.join(" · ")}
                    </Text>
                  );
                }}
                <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 20 : 18 }}>
                  本地优先的 WASM 插件画廊：不内置站点，看图、看视频、下载图集。
                </Text>
              </View>
            </View>
            <UpdatePanel />
            <View class="flex-row items-center gap-1 flex-wrap">
              <Button label="产品官网" variant="ghost" size="sm" icon="globe" onPress={() => void openExternal(WEBSITE_URL)} testID="settings-website" />
              <Button label="GitHub 仓库" variant="ghost" size="sm" icon="external-link" onPress={() => void openExternal(appRepoUrlLabel())} testID="settings-repo" />
              <Button label="插件规范文档" variant="ghost" size="sm" icon="file-text" onPress={() => void openExternal(SPEC_URL)} testID="settings-spec" />
              <Button label="隐私说明" variant="ghost" size="sm" icon="shield-check" onPress={() => void openExternal(PRIVACY_URL)} testID="settings-privacy" />
            </View>
          </Section>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
