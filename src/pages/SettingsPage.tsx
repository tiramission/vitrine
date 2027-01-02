// 设置页（流光 Luma）：严格对齐原型 —— 桌面 3 组极简表单（外观 / 下载与存储 / 关于），移动端 4 行列表。
// 并发数、代理、数据目录、运行诊断与协议外链收进「高级设置」对话框；缓存上限、主题、检查更新分别用轻量对话框承载。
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
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Field, Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Segmented } from "../ui/Segmented";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { cx, FOCUS_RING, RADIUS } from "../ui/tokens";
import { motionClass } from "../ui/motion";
import { isCompact, isPhone, isTouch, pick, safeBottom } from "../ui/responsive";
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
const PROXY_MODE_LABEL: Record<string, string> = { system: "跟随系统代理", direct: "不使用代理", custom: "自定义代理" };
const SECTION_LABEL = "text-[12px] font-semibold text-muted-foreground";
const VALUE_LABEL = "text-[12.5px] text-muted-foreground";
const ROW_TITLE = "text-[13px] font-medium text-foreground";

function isValidProxyUrl(value: string): boolean {
  return /^(https?|socks5h?):\/\/[^\s/]+:\d{1,5}\/?$/i.test(value.trim());
}

function limitLabel(bytes: number): string {
  if (bytes >= GB) return `${Math.round(bytes / GB)} GB`;
  return `${Math.max(1, Math.round(bytes / MB))} MB`;
}

function SettingsSection(props: { title: string; children?: JSX.Element; last?: boolean }) {
  return (
    <View class={cx("pb-4", !props.last && "border-b border-border")} style={{ paddingTop: 10 }}>
      <Text class={SECTION_LABEL} style={{ letterSpacing: 0.7 }}>
        {props.title}
      </Text>
      <View class="pt-1">{props.children}</View>
    </View>
  );
}

/** 桌面设置行：左侧标题（可带说明），右侧当前值或控件；可点击行以整行作为触发区。 */
function SettingRow(props: {
  title: string;
  description?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  const body = (
    <View class="flex-row items-center justify-between gap-6 py-3">
      <View class="flex-1 gap-0.5 min-w-0">
        <Text class={ROW_TITLE}>{props.title}</Text>
        <If when={!!props.description}>
          <Text class="text-[11.5px] text-muted-foreground" style={{ lineHeight: 17 }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
      <If when={props.children}>
        <View class="flex-row items-center gap-2 shrink-0" style={{ maxWidth: 360 }}>
          {props.children}
        </View>
      </If>
    </View>
  );
  if (!props.onPress) return <View testID={props.testID}>{body}</View>;
  return (
    <View
      class={cx("rounded-(--radius)", FOCUS_RING, motionClass("instant", "colors"), "hover:bg-accent/60 active:bg-accent")}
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

/** 移动端列表行：左侧标题 + 当前值说明，右侧动作文字；整行可点。 */
function MobileRow(props: {
  title: string;
  subtitle?: string;
  action: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  subtitleTestID?: string;
}) {
  return (
    <View
      class={cx(
        "flex-row items-center gap-3 py-3.5 border-t border-border",
        FOCUS_RING,
        motionClass("instant", "colors"),
        "active:bg-accent/60",
      )}
      role="button"
      focusable
      accessibilityLabel={props.accessibilityLabel ?? `${props.title}：${props.action}`}
      onPress={props.onPress}
      testID={props.testID}
    >
      <View class="flex-1 gap-0.5 min-w-0">
        <Text class="text-[13px] font-semibold text-foreground">{props.title}</Text>
        <If when={!!props.subtitle}>
          <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }} testID={props.subtitleTestID}>
            {props.subtitle ?? ""}
          </Text>
        </If>
      </View>
      <View class="flex-row items-center gap-1 shrink-0">
        <Text class={VALUE_LABEL} style={{ numberOfLines: 1 }}>
          {props.action}
        </Text>
        <Icon name="chevron-right" size={12} tone="muted" />
      </View>
    </View>
  );
}

export function SettingsPage() {
  const stats = signal<CacheStats | null>(null);
  const diagnostics = signal<Diagnostics | null>(null);
  const statsError = signal<string | null>(null);
  const urlDraft = signal<string | null>(null);
  const shell = signal<ShellInfo | null>(null);
  const advancedOpen = signal(false);
  const themeOpen = signal(false);
  const limitOpen = signal(false);
  // 进入设置页时若已发现待安装更新，直接打开更新对话框（避免在设置页堆长文）。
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
    const ok = await patch({ theme: mode }, `主题已切换为「${THEME_LABEL[mode] ?? mode}」`);
    if (ok) themeOpen.set(false);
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
  const concurrencyItems = [1, 2, 3, 4].map((n) => ({ value: String(n), title: `${n} 个` }));

  const cacheUsageText = () => {
    const st = stats();
    if (!st) return statsError() ? "统计读取失败" : "正在统计…";
    return `已用 ${formatBytes(st.totalBytes)} / ${limitLabel(st.limitBytes)}`;
  };

  return (
    <View class="absolute inset-0 z-20 flex flex-col bg-background" testID="settings-page">
      <PageTop title="设置" subtitle={isCompact() ? undefined : "所有更改立即生效，并保存到本地数据目录。"} />
      <Scroll class="flex-1" contentClass="items-center" testID="settings-scroll">
        <View
          class="flex-col w-full"
          style={{
            maxWidth: isCompact() ? undefined : 680,
            alignSelf: "center",
            paddingLeft: isCompact() ? (isPhone() ? 18 : 20) : 24,
            paddingRight: isCompact() ? (isPhone() ? 18 : 20) : 24,
            paddingTop: isCompact() ? 2 : 4,
            paddingBottom: isCompact() ? 84 + safeBottom() : 32,
          }}
        >
          <If when={isCompact()}>
            <View class="flex-col" testID="settings-mobile-list">
              <MobileRow
                title="外观"
                subtitle="浅色、深色或跟随系统"
                action={THEME_LABEL[settings().theme] ?? settings().theme}
                onPress={() => themeOpen.set(true)}
                accessibilityLabel="更改外观主题"
                testID="settings-theme-row"
              />
              <MobileRow
                title="下载位置"
                subtitle={settings().downloadDir || "（尚未设置）"}
                action={isTouch() ? "复制" : "更改"}
                onPress={onDownloadLocation}
                accessibilityLabel={isTouch() ? "复制下载目录路径" : "更改下载保存位置"}
                testID={isTouch() ? "settings-copy-dir" : "settings-choose-dir"}
              />
              <MobileRow
                title="缓存"
                subtitle={cacheUsageText()}
                subtitleTestID="settings-cache-usage"
                action="清理"
                onPress={clearCache}
                accessibilityLabel="清理媒体缓存"
                testID="settings-clear-cache"
              />
              <MobileRow
                title="关于 Vitrine"
                subtitle={updateVersionText()}
                subtitleTestID="settings-version"
                action="检查更新"
                onPress={() => openUpdateDialog(true)}
                accessibilityLabel="检查更新"
                testID="settings-check-update"
              />
              <View class="border-t border-border" />
              <View class="flex-row items-center pt-4">
                <Button
                  label="高级设置"
                  variant="ghost"
                  size="sm"
                  icon="sliders-horizontal"
                  onPress={() => advancedOpen.set(true)}
                  testID="settings-advanced"
                />
              </View>
            </View>
          </If>

          <If when={!isCompact()}>
            <View class="flex-col">
              <SettingsSection title="外观">
                <SettingRow title="主题" description="跟随系统，或固定浅色 / 深色">
                  <Segmented
                    value={settings().theme}
                    options={THEME_OPTIONS}
                    onChange={(v) => void onTheme(v)}
                    accessibilityLabel="主题"
                    testID="settings-theme"
                  />
                </SettingRow>
                <SettingRow title="图片圆角" description="浏览页作品缩略图的圆润程度">
                  <Text class={cx(VALUE_LABEL, "font-mono")} style={{ fontVariant: ["tabular-nums"] }}>
                    14 px
                  </Text>
                </SettingRow>
              </SettingsSection>

              <SettingsSection title="下载与存储">
                <SettingRow
                  title="保存位置"
                  description="原图、ZIP 与缓存都放在这里"
                  onPress={onDownloadLocation}
                  accessibilityLabel="更改下载保存位置"
                  testID="settings-choose-dir"
                >
                  <Text class={cx(VALUE_LABEL, "font-mono")} style={{ numberOfLines: 1 }}>
                    {settings().downloadDir || "（尚未设置）"}
                  </Text>
                </SettingRow>
                <SettingRow
                  title="缓存上限"
                  description="超出后自动清理最早查看的图集"
                  onPress={() => limitOpen.set(true)}
                  accessibilityLabel="修改缓存上限"
                  testID="settings-cache-limit"
                >
                  <Text class={cx(VALUE_LABEL, "font-mono")} style={{ fontVariant: ["tabular-nums"] }}>
                    {limitLabel(settings().cacheLimitBytes)}
                  </Text>
                </SettingRow>
              </SettingsSection>

              <SettingsSection title="关于" last>
                <SettingRow title="Vitrine" description="本地优先的 WASM 插件画廊">
                  <Text class={cx(VALUE_LABEL, "font-mono")} style={{ numberOfLines: 1 }} testID="settings-version">
                    {updateVersionText()}
                  </Text>
                </SettingRow>
              </SettingsSection>
              <View class="flex-row items-center -mt-2 mb-3">
                <Button
                  label={updateActionLabel()}
                  variant="ghost"
                  size="sm"
                  onPress={() => openUpdateDialog(true)}
                  testID="settings-check-update"
                />
              </View>
            </View>
            <View class="flex-row items-center pt-4">
              <Button
                label="高级设置"
                variant="ghost"
                size="sm"
                icon="sliders-horizontal"
                onPress={() => advancedOpen.set(true)}
                testID="settings-advanced"
              />
            </View>
          </If>
        </View>
      </Scroll>

      <If when={themeOpen()}>
        <Dialog
          open={themeOpen()}
          onOpenChange={(open) => themeOpen.set(open)}
          title="外观"
          description="主题更改立即生效，并保存到本地数据目录。"
          testID="theme-dialog"
        >
          <View class="gap-1">
            <Each of={THEME_OPTIONS} key={(o) => o.value}>
              {(opt) => (
                <Button
                  label={opt().label}
                  variant={settings().theme === opt().value ? "secondary" : "ghost"}
                  class="w-full"
                  onPress={() => void onTheme(opt().value)}
                  testID={`settings-theme-option-${opt().value}`}
                />
              )}
            </Each>
          </View>
        </Dialog>
      </If>

      <If when={limitOpen()}>
        <Dialog
          open={limitOpen()}
          onOpenChange={(open) => limitOpen.set(open)}
          title="缓存上限"
          description="超过上限时，宿主自动淘汰最久未使用的媒体缓存。"
          testID="cache-limit-dialog"
        >
          <View class="gap-1">
            <Each of={cacheLimitItems} key={(it) => it.value}>
              {(it) => (
                <Button
                  label={settings().cacheLimitBytes === Number(it().value) ? `${it().title} · 当前` : it().title}
                  variant={settings().cacheLimitBytes === Number(it().value) ? "secondary" : "ghost"}
                  class="w-full"
                  onPress={() => {
                    void patch({ cacheLimitBytes: Number(it().value) }, "缓存上限已更新").then((ok) => {
                      if (ok) limitOpen.set(false);
                    });
                  }}
                  testID={`settings-cache-limit-${it().value}`}
                />
              )}
            </Each>
          </View>
        </Dialog>
      </If>

      <If when={updateOpen()}>
        <Dialog
          open={updateOpen()}
          onOpenChange={(open) => updateOpen.set(open)}
          title="应用更新"
          description="从 GitHub Releases 获取签名更新，并自动校验。"
          widthClass="w-[520px]"
          testID="update-dialog"
          footer={
            <Button label="关闭" variant="outline" size="sm" onPress={() => updateOpen.set(false)} testID="update-dialog-close" />
          }
        >
          <Scroll style={{ maxHeight: 540 }} testID="update-dialog-scroll">
            <UpdatePanel />
          </Scroll>
        </Dialog>
      </If>

      <If when={advancedOpen()}>
        <Dialog
          open={advancedOpen()}
          onOpenChange={(open) => advancedOpen.set(open)}
          title="高级设置"
          description="下载并发、网络代理、数据目录、运行诊断与协议文档。"
          widthClass="w-[540px]"
          testID="settings-advanced-dialog"
          footer={
            <Button
              label="完成"
              variant="outline"
              size="sm"
              onPress={() => advancedOpen.set(false)}
              testID="settings-advanced-close"
            />
          }
        >
          <Scroll style={{ maxHeight: 540 }} testID="settings-advanced-scroll">
          <View class="gap-4 pt-1">
            <View class="gap-2">
              <Text class={SECTION_LABEL} style={{ letterSpacing: 0.4 }}>
                下载
              </Text>
              <View class="flex-row items-center justify-between gap-3">
                <View class="flex-1 gap-0.5">
                  <Text class={ROW_TITLE}>同时下载数</Text>
                  <Text class="text-[11.5px] text-muted-foreground">1–4 个任务并行下载，修改后对新任务生效。</Text>
                </View>
                <Select
                  value={String(settings().downloadConcurrency)}
                  items={concurrencyItems}
                  onChange={(v) => {
                    if (v) void patch({ downloadConcurrency: Number(v) }, `同时下载数已设为 ${v}`);
                  }}
                  accessibilityLabel="同时下载数"
                  class={isCompact() ? "w-36" : "w-28"}
                  testID="settings-concurrency"
                />
              </View>
              <If when={!isCompact()}>
                <View class="flex-row items-center justify-between gap-3 py-1">
                  <View class="flex-1 gap-0.5">
                    <Text class={ROW_TITLE}>媒体缓存</Text>
                    <Text class="text-[11.5px] text-muted-foreground" testID="settings-cache-usage">
                      {cacheUsageText()}
                    </Text>
                  </View>
                  <Button label="清理" variant="outline" size="sm" onPress={clearCache} testID="settings-clear-cache" />
                </View>
              </If>
              <If when={isCompact()}>
                <View class="flex-row items-center justify-between gap-3">
                  <View class="flex-1 gap-0.5">
                    <Text class={ROW_TITLE}>缓存上限</Text>
                    <Text class="text-[11.5px] text-muted-foreground">{cacheUsageText()}</Text>
                  </View>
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
                </View>
              </If>
            </View>

            <View class="gap-2 pt-3 border-t border-border">
              <Text class={SECTION_LABEL} style={{ letterSpacing: 0.4 }}>
                网络
              </Text>
              <View class="gap-1.5">
                <Text class={ROW_TITLE}>代理模式</Text>
                <Segmented
                  value={settings().proxyMode}
                  options={[
                    { value: "system", label: "跟随系统" },
                    { value: "direct", label: "不使用" },
                    { value: "custom", label: "自定义" },
                  ]}
                  onChange={onProxyMode}
                  accessibilityLabel="代理模式"
                  class={isCompact() ? "w-full" : undefined}
                  testID="settings-proxy-mode"
                />
              </View>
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
              <Text class="text-[11.5px] text-muted-foreground" style={{ lineHeight: 17 }}>
                插件请求只会发往其清单声明的域名；代理不会绕过域名白名单。
              </Text>
            </View>

            <View class="gap-2 pt-3 border-t border-border">
              <Text class={SECTION_LABEL} style={{ letterSpacing: 0.4 }}>
                数据与诊断
              </Text>
              <View class="gap-0.5">
                <Text class={ROW_TITLE}>数据目录</Text>
                <View selectable>
                  <Text class="text-[11.5px] text-muted-foreground" style={{ numberOfLines: 2, lineHeight: 17 }}>
                    {dataDirectory()}
                  </Text>
                </View>
              </View>
              <View class="flex-row items-center gap-2 flex-wrap">
                <If when={!isTouch()}>
                  <Button
                    label="打开数据目录"
                    variant="ghost"
                    size="sm"
                    icon="folder-open"
                    onPress={() => void openAppDataFolder()}
                    testID="settings-open-data"
                  />
                </If>
                <Button
                  label={isTouch() ? "复制数据目录路径" : "复制数据目录"}
                  variant="ghost"
                  size="sm"
                  icon="copy"
                  onPress={() => void copyText(dataDirectory(), "数据目录已复制")}
                  testID="settings-copy-data"
                />
                <If when={!isTouch()}>
                  <Button
                    label="打开下载目录"
                    variant="ghost"
                    size="sm"
                    icon="folder"
                    onPress={() => void openDownloadFolder()}
                    testID="settings-open-dir"
                  />
                </If>
              </View>
              {() => {
                const d = diagnostics();
                return (
                  <View class="gap-1 pt-1">
                    <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))}>
                      {d ? `运行中的插件实例：${d.instances} · 宿主状态正常` : "正在读取诊断信息…"}
                    </Text>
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
            </View>

            <View class="gap-2 pt-3 border-t border-border">
              <Text class={SECTION_LABEL} style={{ letterSpacing: 0.4 }}>
                开源与协议
              </Text>
              <View class="flex-row items-center gap-1 flex-wrap">
                <Button
                  label="产品官网"
                  variant="ghost"
                  size="sm"
                  icon="globe"
                  onPress={() => void openExternal(WEBSITE_URL)}
                  testID="settings-website"
                />
                <Button
                  label="GitHub 仓库"
                  variant="ghost"
                  size="sm"
                  icon="external-link"
                  onPress={() => void openExternal(appRepoUrlLabel())}
                  testID="settings-repo"
                />
                <Button
                  label="插件规范文档"
                  variant="ghost"
                  size="sm"
                  icon="file-text"
                  onPress={() => void openExternal(SPEC_URL)}
                  testID="settings-spec"
                />
                <Button
                  label="WIT 协议"
                  variant="ghost"
                  size="sm"
                  icon="code"
                  onPress={() => navigate({ name: "wit" })}
                  testID="settings-wit"
                />
                <Button
                  label="隐私说明"
                  variant="ghost"
                  size="sm"
                  icon="shield-check"
                  onPress={() => void openExternal(PRIVACY_URL)}
                  testID="settings-privacy"
                />
              </View>
            </View>
          </View>
          </Scroll>
        </Dialog>
      </If>
    </View>
  );
}
