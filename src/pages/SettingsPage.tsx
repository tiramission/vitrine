// 设置页（流光 Luma）：680px 单列、安静行式、全部设置直接可见。
// 不把任何设置藏进「高级设置」弹窗；取消静态/只读的伪设置行，缓存用量与上限合并，
// 代理地址仅在自定义模式下出现，外链压成一行可换行的轻量链接。
import type { JSX } from "nsh";
import { effect, Scroll, signal, Text, View } from "nsh";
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
  openAppDataFolder,
  openDownloadFolder,
  openExternal,
  saveSettings,
  settingsState,
} from "../store";
import type { CacheStats, Diagnostics, Settings } from "../types";
import { UpdatePanel } from "../components/UpdatePanel";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Segmented } from "../ui/Segmented";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { cx, FOCUS_RING } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isPhone, isTouch, safeBottom, safeInsets } from "../ui/responsive";
import { checkUpdate, getShellInfo, hasPendingUpdate, updateState } from "../update";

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

const THEME_OPTIONS = [
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
  { value: "system", label: "跟随系统" },
];

const THEME_LABEL: Record<string, string> = { system: "跟随系统", light: "浅色", dark: "深色" };
const SECTION_LABEL = "text-[11px] font-medium text-muted-foreground";
const ROW_TITLE = "text-[13px] font-medium text-foreground";
const ROW_DESC = "text-[11.5px] text-muted-foreground";

function isValidProxyUrl(value: string): boolean {
  return /^(https?|socks5h?):\/\/[^\s/]+:\d{1,5}\/?$/i.test(value.trim());
}

function limitLabel(bytes: number): string {
  if (bytes >= GB) return `${Math.round(bytes / GB)} GB`;
  return `${Math.max(1, Math.round(bytes / MB))} MB`;
}

/** 设置分组：浅灰分组标题 + 顶部细分隔线，不画卡片、不铺底色。 */
function SettingsGroup(props: { title: string; children?: JSX.Element; testID?: string }) {
  return (
    <View class="w-full gap-1.5" testID={props.testID}>
      <Text class={SECTION_LABEL}>{props.title}</Text>
      <View class="w-full border-t border-border">{props.children}</View>
    </View>
  );
}

/** 行式设置项：左侧标题和说明，右侧当前值或控件；紧凑端保持左右排布，仅特别宽的行纵向堆叠。 */
function SettingRow(props: {
  title: string;
  description?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
  /** 紧凑布局下改为上下排布（例如右侧内容较宽、需要整行展示的设置项）。 */
  stackOnCompact?: boolean;
  children?: JSX.Element;
}) {
  const stacked = () => isCompact() && props.stackOnCompact;
  const body = (
    <View
      class={cx(
        "flex-row items-center justify-between border-b border-border",
        isCompact() ? "gap-3 py-2.5" : "gap-4 py-3",
        stacked() && "flex-col items-stretch gap-2",
      )}
      style={{ minHeight: isTouch() ? 48 : 44 }}
    >
      <View class="flex-1 min-w-0 gap-0.5">
        <Text class={ROW_TITLE}>{props.title}</Text>
        <If when={!!props.description}>
          <Text class={ROW_DESC} style={{ lineHeight: 17 }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
      <If when={props.children}>
        <View
          class={cx("flex-row items-center gap-2", stacked() ? "w-full" : "shrink-0 justify-end")}
          style={stacked() ? undefined : { maxWidth: isCompact() ? undefined : 390 }}
        >
          {props.children}
        </View>
      </If>
    </View>
  );
  if (!props.onPress) return <View testID={props.testID}>{body}</View>;
  return (
    <View
      class={cx("rounded-(--radius)", FOCUS_RING, motionClass("instant", "colors"), "hover:bg-accent/50 active:bg-accent/70")}
      role="button"
      focusable
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      onPress={props.onPress}
      testID={props.testID}
    >
      {body}
    </View>
  );
}

/** 轻量外链：文字 + 外链图标，无整行分隔线与箭头，多个链接自动换行。 */
function LinkItem(props: { label: string; onPress: () => void; testID?: string }) {
  return (
    <View
      class={cx(
        "flex-row items-center gap-1 py-2 rounded-(--radius)",
        FOCUS_RING,
        motionClass("instant", "colors"),
        "hover:bg-accent/50 active:bg-accent/70",
      )}
      role="button"
      focusable
      accessibilityLabel={props.label}
      testID={props.testID}
      onPress={props.onPress}
    >
      <Text class="text-[12.5px] font-medium text-foreground">{props.label}</Text>
      <Icon name="external-link" size={12} tone="muted" />
    </View>
  );
}

export function SettingsPage() {
  const stats = signal<CacheStats | null>(null);
  const diagnostics = signal<Diagnostics | null>(null);
  const statsError = signal<string | null>(null);
  const urlDraft = signal<string | null>(null);
  const shell = signal<ShellInfo | null>(null);
  const updateOpen = signal(hasPendingUpdate());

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

  function onDownloadLocation() {
    if (isTouch()) {
      void copyText(settings().downloadDir, "下载目录已复制");
    } else {
      void chooseDownloadDir();
    }
  }

  function onProxyMode(mode: string) {
    const s = settings();
    const url = proxyUrlText().trim();
    // 切到「自定义」时即使地址还没填也先展示地址输入框，避免把入口藏在无法打开的弹窗
    // 或永远不可编辑的状态后面；保存按钮仍要求有效地址。
    if (mode === "custom") {
      void patch({ proxyMode: "custom", proxyUrl: isValidProxyUrl(url) ? url : s.proxyUrl }).then((ok) => {
        if (ok) urlDraft.set(isValidProxyUrl(url) ? null : url);
      });
      return;
    }
    void patch(
      { proxyMode: mode, proxyUrl: s.proxyUrl },
      mode === "direct" ? "已切换为不使用代理" : "已切换为跟随系统代理",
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

  function openUpdateDialog(manual: boolean) {
    const s = updateState();
    if (manual && (s.phase === "idle" || s.phase === "latest" || (s.phase === "error" && !s.update))) {
      void checkUpdate(true);
    }
    updateOpen.set(true);
  }

  function updateActionLabel(): string {
    const s = updateState();
    if (s.phase === "checking") return "检查中…";
    if (s.phase === "downloading") return "下载中…";
    if (s.phase === "installing") return "安装中…";
    if (s.phase === "ready") return "待安装";
    if (s.phase === "available" && s.update) return `发现 v${s.update.version}`;
    if (s.phase === "latest") return "已是最新";
    if (s.phase === "error") return "检查失败";
    return "检查更新";
  }

  function updateVersionText(): string {
    const sh = shell();
    return `v${appVersionLabel()} · NSH ${sh?.nshVersion ?? "0.12.0"}`;
  }

  function clearCache() {
    void clearCacheAction().then(() => {
      void loadStats(false);
    });
  }

  const cacheLimitItems = [
    { value: String(256 * MB), title: "256 MB" },
    { value: String(512 * MB), title: "512 MB" },
    { value: String(GB), title: "1 GB" },
    { value: String(2 * GB), title: "2 GB" },
    { value: String(4 * GB), title: "4 GB" },
    { value: String(8 * GB), title: "8 GB" },
  ];
  const concurrencyOptions = [1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n}` }));

  const cacheUsageText = () => {
    const st = stats();
    if (!st) return statsError() ? "统计读取失败" : "正在统计…";
    return `已用 ${formatBytes(st.totalBytes)} / ${limitLabel(st.limitBytes)}`;
  };

  const gutter = () => (isCompact() ? (isPhone() ? 18 : 20) : 24);
  const insets = () => safeInsets();

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="settings-page">
      <Scroll class="flex-1" contentClass="items-center" testID="settings-scroll">
        <View
          class="flex-col w-full"
          style={{
            maxWidth: isCompact() ? undefined : 680,
            alignSelf: "center",
            paddingLeft: gutter() + insets().left,
            paddingRight: gutter() + insets().right,
            paddingTop: insets().top + (isCompact() ? 10 : 26),
            paddingBottom: isCompact() ? 88 + safeBottom() : 40,
            gap: isCompact() ? 16 : 24,
          }}
        >
          <View class="gap-1 pb-1">
            <Text
              class={cx(
                "font-bold text-foreground tracking-tight",
                isCompact() ? "text-[21px]" : "text-[24px]",
              )}
              style={{ letterSpacing: -0.5, lineHeight: isCompact() ? 26 : 30 }}
              testID="settings-title"
            >
              设置
            </Text>
            <Text class={ROW_DESC}>所有更改立即生效，并保存到本地数据目录。</Text>
          </View>

          <SettingsGroup title="外观" testID="settings-group-appearance">
            <SettingRow title="主题" testID="settings-theme-row">
              <Segmented
                value={settings().theme}
                options={THEME_OPTIONS}
                onChange={(v) => void onTheme(v)}
                accessibilityLabel="主题"
                testID="settings-theme"
              />
            </SettingRow>
          </SettingsGroup>

          <SettingsGroup title="下载与存储" testID="settings-group-downloads">
            <View
              class={cx("py-3 border-b border-border gap-1 rounded-(--radius)", FOCUS_RING, motionClass("instant", "colors"), "hover:bg-accent/50 active:bg-accent/70")}
              role="button"
              focusable
              accessibilityLabel={isTouch() ? "复制下载目录路径" : "更改下载保存位置"}
              testID={isTouch() ? "settings-copy-dir" : "settings-choose-dir"}
              onPress={onDownloadLocation}
            >
              <View class="flex-row items-center justify-between gap-4">
                <Text class={ROW_TITLE}>保存位置</Text>
                <View class="flex-row items-center gap-1 shrink-0">
                  <Text class={ROW_DESC}>{isTouch() ? "复制路径" : "更改"}</Text>
                  <Icon name="chevron-right" size={13} tone="muted" />
                </View>
              </View>
              <Text class={ROW_DESC}>原图、ZIP 与缓存都放在这里</Text>
              <Text class={cx("text-[11px] text-muted-foreground font-mono")} style={{ numberOfLines: 1 }}>
                {settings().downloadDir || "（尚未设置）"}
              </Text>
            </View>
            <SettingRow title="同时下载数" description="1–4 个任务并行下载，修改后对新任务生效" testID="settings-concurrency-row">
              <Segmented
                value={String(settings().downloadConcurrency)}
                options={concurrencyOptions}
                onChange={(v) => {
                  if (v) void patch({ downloadConcurrency: Number(v) }, `同时下载数已设为 ${v}`);
                }}
                accessibilityLabel="同时下载数"
                testID="settings-concurrency"
              />
            </SettingRow>
            <SettingRow
              title="缓存上限"
              description={`${cacheUsageText()} · 超出后自动清理最早查看的图集`}
              testID="settings-cache-row"
            >
              <Select
                value={String(settings().cacheLimitBytes)}
                items={cacheLimitItems}
                onChange={(v) => {
                  if (v) void patch({ cacheLimitBytes: Number(v) }, "缓存上限已更新");
                }}
                accessibilityLabel="缓存上限"
                class={isCompact() ? "w-24" : "w-28"}
                testID="settings-cache-limit"
              />
              <Button label="清理" variant="ghost" size="sm" onPress={clearCache} testID="settings-clear-cache" />
            </SettingRow>
          </SettingsGroup>

          <SettingsGroup title="网络" testID="settings-group-network">
            <SettingRow title="代理模式" testID="settings-proxy-row">
              <Segmented
                value={settings().proxyMode}
                options={[
                  { value: "system", label: "跟随系统" },
                  { value: "direct", label: "不使用" },
                  { value: "custom", label: "自定义" },
                ]}
                onChange={onProxyMode}
                accessibilityLabel="代理模式"
                testID="settings-proxy-mode"
              />
            </SettingRow>
            <If when={settings().proxyMode === "custom"}>
              <View class="py-3 border-b border-border gap-2">
                <Text class={ROW_TITLE}>代理地址</Text>
                <View class="flex-row items-center gap-2">
                  <View class="flex-1 min-w-0">
                    <Input
                      value={proxyUrlText()}
                      onChange={(v) => urlDraft.set(v)}
                      onSubmit={() => void saveProxyUrl()}
                      placeholder="http://127.0.0.1:7890"
                      accessibilityLabel="代理地址"
                      invalid={!!proxyError()}
                      testID="settings-proxy-url"
                    />
                  </View>
                  <Button
                    label="保存"
                    size="sm"
                    variant="outline"
                    disabled={!proxyDirty() || !!proxyError() || proxyUrlText().trim().length === 0}
                    onPress={() => void saveProxyUrl()}
                    testID="settings-proxy-save"
                  />
                  <If when={proxyDirty()}>
                    <Button label="还原" size="sm" variant="ghost" onPress={() => urlDraft.set(null)} />
                  </If>
                </View>
                <If when={!!proxyError()}>
                  <Text class="text-[11px] text-destructive" style={{ lineHeight: 16 }}>
                    {proxyError() ?? ""}
                  </Text>
                </If>
                <Text class="text-[11px] text-muted-foreground" style={{ lineHeight: 16 }}>
                  {proxyUrlText().trim().length === 0
                    ? "填写有效地址后保存，例如 http://127.0.0.1:7890 或 socks5://127.0.0.1:1080。"
                    : "插件请求只会发往其清单声明的域名；代理不会绕过域名白名单。"}
                </Text>
              </View>
            </If>
          </SettingsGroup>

          <SettingsGroup title="数据与诊断" testID="settings-group-data">
            <View class="py-3 border-b border-border gap-2">
              <Text class={ROW_TITLE}>数据目录</Text>
              <View selectable>
                <Text class={cx(ROW_DESC, "font-mono")} style={{ numberOfLines: 2, lineHeight: 17 }}>
                  {dataDirectory()}
                </Text>
              </View>
              <View class="flex-row items-center gap-1 flex-wrap -ml-2">
                <If when={!isTouch()}>
                  <Button label="打开数据目录" variant="ghost" size="sm" icon="folder-open" onPress={() => void openAppDataFolder()} testID="settings-open-data" />
                </If>
                <Button
                  label="复制路径"
                  variant="ghost"
                  size="sm"
                  icon="copy"
                  onPress={() => void copyText(dataDirectory(), "数据目录已复制")}
                  testID="settings-copy-data"
                />
                <If when={!isTouch()}>
                  <Button label="打开下载目录" variant="ghost" size="sm" icon="folder" onPress={() => void openDownloadFolder()} testID="settings-open-dir" />
                </If>
              </View>
            </View>
            <SettingRow
              title="运行诊断"
              description={(() => {
                const d = diagnostics();
                return d ? `插件实例：${d.instances} · 宿主状态正常` : "正在读取诊断信息…";
              })()}
              testID="settings-diagnostics"
            >
              <Button
                label="刷新"
                variant="ghost"
                size="sm"
                icon="refresh-cw"
                onPress={() => {
                  void loadDiag(true).then(() => toast.info("诊断信息已刷新"));
                }}
                testID="settings-refresh-diag"
              />
            </SettingRow>
          </SettingsGroup>

          <SettingsGroup title="关于" testID="settings-group-about">
            <SettingRow title="Vitrine" description="本地优先的 WASM 插件画廊" testID="settings-about-row" stackOnCompact>
              <View class="flex-row items-center gap-2">
                <Text class={cx("text-[12px] text-muted-foreground font-mono")} style={{ numberOfLines: 1 }} testID="settings-version">
                  {updateVersionText()}
                </Text>
                <Button label={updateActionLabel()} variant="outline" size="sm" onPress={() => openUpdateDialog(true)} testID="settings-check-update" />
              </View>
            </SettingRow>
          </SettingsGroup>

          <SettingsGroup title="开源与协议" testID="settings-group-links">
            <View class="flex-row flex-wrap items-center gap-x-5 gap-y-0.5 py-1">
              <LinkItem label="产品官网" onPress={() => void openExternal(WEBSITE_URL)} testID="settings-website" />
              <LinkItem label="GitHub 仓库" onPress={() => void openExternal(appRepoUrlLabel())} testID="settings-repo" />
              <LinkItem label="插件规范" onPress={() => void openExternal(SPEC_URL)} testID="settings-spec" />
              <LinkItem label="隐私说明" onPress={() => void openExternal(PRIVACY_URL)} testID="settings-privacy" />
            </View>
          </SettingsGroup>
        </View>
      </Scroll>

      <If when={updateOpen()}>
        <Dialog
          open={updateOpen()}
          onOpenChange={(open) => updateOpen.set(open)}
          title="应用更新"
          description="从 GitHub Releases 获取签名更新，并自动校验。"
          widthClass="w-[520px]"
          testID="update-dialog"
          footer={<Button label="关闭" variant="outline" size="sm" onPress={() => updateOpen.set(false)} testID="update-dialog-close" />}
        >
          <Scroll style={{ maxHeight: 540 }} testID="update-dialog-scroll">
            <UpdatePanel />
          </Scroll>
        </Dialog>
      </If>
    </View>
  );
}
