// 设置页的「应用更新」面板：检查更新、展示更新说明、下载进度与安装操作。
// 更新流程与状态在 src/update.ts；这里只负责呈现与交互。
import { Text, View } from "nsh";
import { TextView } from "nsh/base";
import { formatBytes } from "../format";
import { openExternal, appRepoUrlLabel } from "../store";
import {
  checkUpdate,
  dismissUpdate,
  downloadUpdatePackage,
  installInfo,
  installUpdateNow,
  installUpdateOnQuit,
  retryUpdate,
  updateState,
} from "../update";
import { Banner, ProgressBar, Spinner } from "../ui/Feedback";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { cx } from "../ui/tokens";
import { isDesktop, isTouch, pick } from "../ui/responsive";

function subtitle(phase: string, hasUpdate: boolean): string {
  switch (phase) {
    case "checking":
      return "正在向 GitHub Releases 查询最新版本…";
    case "downloading":
      return "正在下载更新包，下载完成后会自动校验完整性。";
    case "ready":
      return "更新包已下载并通过校验，可以安装。";
    case "installing":
      return "正在准备安装…";
    case "latest":
      return "当前已是最新版本。";
    case "available":
      return "发现新版本，可查看更新说明后下载。";
    case "error":
      return hasUpdate ? "更新未完成，可重试。" : "检查更新失败，可重试。";
    default:
      return "从 GitHub Releases 获取签名更新，并自动校验。";
  }
}

function statusTextClass(phase: string): string {
  if (phase === "latest") return "text-success";
  if (phase === "error") return "text-destructive";
  if (phase === "checking" || phase === "installing") return "text-warning";
  if (phase === "available" || phase === "downloading" || phase === "ready") return "text-foreground";
  return "text-muted-foreground";
}

function statusLabel(phase: string, hasUpdate: boolean): string {
  switch (phase) {
    case "checking":
      return "检查中";
    case "downloading":
      return "下载中";
    case "ready":
      return "待安装";
    case "installing":
      return "安装中";
    case "latest":
      return "已是最新";
    case "available":
      return "有新版本";
    case "error":
      return hasUpdate ? "更新失败" : "检查失败";
    default:
      return "自动校验";
  }
}

/** 更新说明卡片：以 Markdown 渲染发布说明（标题、列表、强调、链接、代码块），空说明给出默认文案。 */
export function UpdateNotes(props: { notes?: string | null }) {
  const raw = () => (props.notes ?? "").trim();
  return (
    <View class="gap-1.5 pt-2.5 border-t border-border" testID="update-notes">
      <Text class={cx("font-medium text-muted-foreground", pick("text-[11px]", "text-xs"))}>更新说明</Text>
      {() => {
        const md = raw();
        if (!md) {
          return (
            <Text class={cx("text-foreground", pick("text-xs", "text-[13px]"))} style={{ lineHeight: isTouch() ? 21 : 19 }}>
              包含体验改进、问题修复与稳定性提升。
            </Text>
          );
        }
        return (
          <TextView
            markdown={md}
            links="open"
            selectable
            classes={{
              root: "text-foreground",
              paragraph: "text-[13px]",
              heading1: "text-[18px] font-semibold",
              heading2: "text-[16px] font-semibold",
              heading3: "text-[14px] font-semibold",
              heading4: "text-[13px] font-semibold",
              heading5: "text-[13px] font-semibold",
              heading6: "text-[13px] font-semibold",
              list: "gap-0.5",
              listItem: "gap-1",
              strong: "font-semibold",
              code: "text-xs",
              codeBlock: "rounded-[8px] border border-border bg-muted",
              codeBlockCode: "text-xs",
              link: "text-primary underline",
              blockquote: "text-muted-foreground",
            }}
            styles={{ paragraph: { lineHeight: 21 } }}
          />
        );
      }}
    </View>
  );
}

export function UpdatePanel() {
  const st = () => updateState();
  const info = () => installInfo();
  const phase = () => st().phase;
  const update = () => st().update;
  const busy = () => phase() === "checking" || phase() === "downloading" || phase() === "installing";
  const showTopCheck = () => phase() === "idle" || phase() === "latest" || (phase() === "error" && !update());

  const checkLabel = () => {
    if (phase() === "checking") return "检查中…";
    if (phase() === "latest") return "重新检查";
    return "检查更新";
  };

  return (
    <View class="gap-2.5 pt-2.5 border-t border-border" testID="update-panel">
      <View class="flex-row items-center gap-3">
        <View class="flex-1 gap-1">
          <View class="flex-row items-center gap-2 flex-wrap">
            <Text class="text-sm font-semibold text-foreground">应用更新</Text>
            <Text class={cx("text-xs font-medium", statusTextClass(phase()))}>
              {statusLabel(phase(), !!update())}
            </Text>
          </View>
          <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ lineHeight: isTouch() ? 18 : 16 }}>
            {subtitle(phase(), !!update())}
          </Text>
        </View>
        <If when={showTopCheck()}>
          <Button
            label={checkLabel()}
            variant="ghost"
            size="sm"
            icon="refresh-cw"
            loading={phase() === "checking"}
            disabled={busy()}
            onPress={() => void checkUpdate(true)}
            testID="update-check"
          />
        </If>
      </View>

      <View class="gap-1" testID="update-install-mode">
        <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ lineHeight: isTouch() ? 18 : 16 }}>
          {`当前安装方式：${info().modeLabel} · ${info().strategy}`}
        </Text>
        <If when={!!info().manualOnlyReason}>
          <Text class={cx("text-warning", pick("text-[11px]", "text-xs"))} style={{ lineHeight: isTouch() ? 18 : 16 }}>
            {info().manualOnlyReason ?? ""}
          </Text>
        </If>
      </View>

      {() => {
        const s = st();
        const u = s.update;
        // ---- 空闲 ----
        if (s.phase === "idle") {
          return (
            <View class="flex-row items-center gap-2">
              <Text class={cx("flex-1 text-muted-foreground", pick("text-[11px]", "text-xs"))} style={{ lineHeight: isTouch() ? 19 : 17 }}>
                更新包由 GitHub Releases 提供，并用内置公钥验证清单与安装包。
              </Text>
            </View>
          );
        }
        // ---- 检查中 ----
        if (s.phase === "checking") {
          return (
            <View class="flex-row items-center gap-2 py-1" testID="update-checking">
              <Spinner size={14} tone="primary" />
              <Text class={cx("text-muted-foreground", pick("text-xs", "text-[13px]"))}>正在检查最新版本…</Text>
            </View>
          );
        }
        // ---- 已是最新 ----
        if (s.phase === "latest") {
          return (
            <Banner
              tone="success"
              icon="circle-check"
              message="当前已是最新版本，无需更新。"
              testID="update-latest"
            />
          );
        }
        // ---- 发现新版本 ----
        if (s.phase === "available" && u) {
          return (
            <View class="gap-3" testID="update-available">
              <View class="flex-row items-center gap-2 flex-wrap">
                <Text class="text-sm font-semibold text-foreground">{`发现新版本 v${u.version}`}</Text>
                <View class="flex-row items-center gap-1">
                  <Icon name="shield-check" size={12} tone="muted" />
                  <Text class="text-[11px] text-muted-foreground">已签名</Text>
                </View>
              </View>
              <UpdateNotes notes={u.notes} />
              <View class="flex-row items-center gap-2 flex-wrap">
                <If when={u.canInstall}>
                  <Button
                    label="下载并安装"
                    size="sm"
                    icon="download"
                    onPress={() => void downloadUpdatePackage()}
                    testID="update-download"
                  />
                </If>
                <If when={!u.canInstall}>
                  <Button
                    label="前往发布页下载"
                    size="sm"
                    icon="external-link"
                    onPress={() => void openExternal(u.url || `${appRepoUrlLabel()}/releases/latest`)}
                    testID="update-open-url"
                  />
                </If>
                <Button label="稍后" size="sm" variant="ghost" onPress={() => dismissUpdate()} testID="update-dismiss" />
              </View>
            </View>
          );
        }
        // ---- 下载中 ----
        if (s.phase === "downloading" && u) {
          const pct = s.progress == null ? null : Math.round(s.progress * 100);
          const detail = () => {
            const got = formatBytes(s.received);
            if (s.total != null) {
              const part = pct == null ? "" : `${pct}% · `;
              return `正在下载 v${u.version}… ${part}${got} / ${formatBytes(s.total)}`;
            }
            return `正在下载 v${u.version}… 已下载 ${got}`;
          };
          return (
            <View class="gap-2.5 py-1" testID="update-downloading">
              <View class="flex-row items-center gap-2">
                <Spinner size={15} tone="primary" />
                <Text class={cx("flex-1 text-foreground", pick("text-xs", "text-[13px]"))} style={{ fontVariant: ["tabular-nums"] }}>
                  {detail()}
                </Text>
              </View>
              <ProgressBar value={s.progress} testID="update-progress" />
              <Text class={cx("text-muted-foreground", pick("text-[11px]", "text-xs"))}>下载完成后会自动校验安装包。</Text>
            </View>
          );
        }
        // ---- 已下载，待安装 ----
        if (s.phase === "ready" && u) {
          return (
            <View class="gap-3" testID="update-ready">
              <If when={!!s.notice}>
                <Banner tone="success" icon="circle-check" message={s.notice ?? ""} testID="update-notice" />
              </If>
              <If when={!s.notice}>
                <Banner
                  tone="success"
                  icon="circle-check"
                  message={`v${u.version} 已下载并通过完整性校验。`}
                  testID="update-ready-banner"
                />
              </If>
              <View class="flex-row items-center gap-2 flex-wrap">
                <Button
                  label={isDesktop() ? "立即安装并重启" : "安装更新"}
                  size="sm"
                  icon={isDesktop() ? "power" : "download"}
                  onPress={() => void installUpdateNow()}
                  testID="update-install"
                />
                <If when={isDesktop() && info().supportsInstallOnQuit}>
                  <Button
                    label="退出时安装"
                    size="sm"
                    variant="outline"
                    icon="power"
                    onPress={() => void installUpdateOnQuit()}
                    testID="update-on-quit"
                  />
                </If>
                <Button label="稍后" size="sm" variant="ghost" onPress={() => dismissUpdate()} testID="update-dismiss" />
              </View>
            </View>
          );
        }
        // ---- 安装中 ----
        if (s.phase === "installing" && u) {
          return (
            <View class="flex-row items-center gap-2 py-1" testID="update-installing">
              <Spinner size={15} tone="primary" />
              <Text class="flex-1 text-xs text-muted-foreground" style={{ lineHeight: 18 }}>
                {info().customBackend
                  ? `正在运行 ${
                      info().mode === "msix" ? "MSIX 部署" : "安装程序"
                    } 安装 v${u.version}，应用即将重启…`
                  : isDesktop()
                    ? `正在安装 v${u.version}，应用即将重启…`
                    : `正在准备安装 v${u.version}…`}
              </Text>
            </View>
          );
        }
        // ---- 失败 ----
        if (s.phase === "error") {
          return (
            <View class="gap-2.5" testID="update-error">
              <Banner tone="danger" icon="circle-alert" message={s.error ?? "更新失败，请重试。"} />
              <View class="flex-row items-center gap-2 flex-wrap">
                <Button label="重试" size="sm" variant="outline" icon="rotate-ccw" onPress={() => retryUpdate()} testID="update-retry" />
                <Button
                  label="前往发布页"
                  size="sm"
                  variant="ghost"
                  icon="external-link"
                  onPress={() => void openExternal(`${appRepoUrlLabel()}/releases/latest`)}
                  testID="update-open-release"
                />
                <If when={!!u}>
                  <Button label="稍后" size="sm" variant="ghost" onPress={() => dismissUpdate()} testID="update-dismiss" />
                </If>
              </View>
            </View>
          );
        }
        return null;
      }}
    </View>
  );
}
