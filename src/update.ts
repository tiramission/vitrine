// 应用内更新状态机：检查签名清单 → 下载（可恢复）→ 安装并重启 / 退出时安装。
// 更新源与公钥由 nsh.json 的 updater 配置决定（GitHub Releases + 内置公钥校验）。
import { signal } from "nsh";
import { checkForUpdate, downloadUpdate, installAndRestart, installOnQuit, shellInfo, type AppUpdate, type ShellInfo } from "nsh/updater";
import { parseError } from "./api";
import { errorText } from "./format";

export type UpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "ready"
  | "latest"
  | "installing"
  | "error";

export type UpdateFailedAction = "check" | "download" | "install" | "onQuit";

export interface UpdateState {
  phase: UpdatePhase;
  update: AppUpdate | null;
  /** 0..1；仅在服务端给出总大小时可计算。 */
  progress: number | null;
  received: number;
  total: number | null;
  error: string | null;
  notice: string | null;
  failedAction: UpdateFailedAction | null;
}

const INITIAL: UpdateState = {
  phase: "idle",
  update: null,
  progress: null,
  received: 0,
  total: null,
  error: null,
  notice: null,
  failedAction: null,
};

const stateSig = signal<UpdateState>(INITIAL);

/** 当前更新状态（响应式）。 */
export const updateState = () => stateSig();

/** 当前是否有一个已发现（或正在处理）的更新，供侧栏提示使用。 */
export function hasPendingUpdate(): boolean {
  const s = stateSig();
  if (!s.update) return false;
  return s.phase === "available" || s.phase === "downloading" || s.phase === "ready" || s.phase === "installing" || s.phase === "error";
}

function patch(next: Partial<UpdateState>) {
  stateSig.update((s) => ({ ...s, ...next }));
}

function updateErrorText(error: unknown): string {
  const parsed = parseError(error);
  const raw = (parsed.message || "").trim();
  if (raw.includes("ERR_NSH_UPDATE_PERMISSION_REQUIRED")) {
    return "需要允许「安装未知应用」权限才能完成更新，请在系统设置中允许后重试。";
  }
  if (raw.includes("ERR_NSH_UPDATE_NOT_DOWNLOADED")) {
    return "更新包尚未下载完成，请先下载更新。";
  }
  if (raw.includes("ERR_FEATURE_UNAVAILABLE_ON_PLATFORM")) {
    return "当前运行方式不支持应用内安装（开发运行或商店版本），请前往发布页手动下载。";
  }
  return errorText(parsed);
}

let startupChecked = false;

/** 读取当前运行壳信息（打包版本、build 号、NSH 运行时版本）。开发运行或无 updater 时返回安全默认值。 */
export async function getShellInfo(): Promise<ShellInfo> {
  try {
    const info = await shellInfo();
    return {
      version: info?.version ?? null,
      build: info?.build ?? null,
      nshVersion: info?.nshVersion || "0.12.0",
      packages: !!info?.packages,
    };
  } catch {
    return { version: null, build: null, nshVersion: "0.12.0", packages: false };
  }
}

/** 启动后的静默检查：发现新版本会在侧栏提示；失败、无更新都不打扰用户。 */
export function startupUpdateCheck() {
  if (startupChecked) return;
  startupChecked = true;
  void checkUpdate(false);
}

/** 检查更新。manual 为 true 时把“已是最新”与错误都反馈给用户。 */
export async function checkUpdate(manual = true) {
  const cur = stateSig();
  if (cur.phase === "checking" || cur.phase === "downloading" || cur.phase === "installing") return;
  patch({ phase: "checking", error: null, notice: null, failedAction: null, progress: null, received: 0, total: null });
  try {
    const update = await checkForUpdate({ locale: "zh-CN" });
    if (update) {
      patch({ phase: "available", update, progress: null, error: null, notice: null, failedAction: null });
    } else {
      patch({
        phase: manual ? "latest" : "idle",
        update: null,
        progress: null,
        error: null,
        notice: null,
        failedAction: null,
      });
    }
  } catch (e) {
    if (manual) {
      patch({ phase: "error", error: updateErrorText(e), failedAction: "check", notice: null });
    } else {
      patch({ phase: "idle", error: null, notice: null, failedAction: null });
    }
  }
}

/** 下载更新包并等待宿主校验；进度写入响应式状态。 */
export async function downloadUpdatePackage() {
  const cur = stateSig();
  if (!cur.update || cur.phase === "downloading" || cur.phase === "installing") return;
  patch({
    phase: "downloading",
    error: null,
    notice: null,
    failedAction: null,
    progress: 0,
    received: 0,
    total: null,
  });
  try {
    await downloadUpdate(({ received, total }) => {
      const totalN = total != null && total > 0 ? total : null;
      const ratio = totalN ? Math.max(0, Math.min(1, received / totalN)) : null;
      patch({ received, total: totalN, progress: ratio });
    });
    patch({ phase: "ready", progress: 1, received: stateSig().total ?? stateSig().received, notice: null });
  } catch (e) {
    patch({ phase: "error", error: updateErrorText(e), failedAction: "download" });
  }
}

/** 立即安装并重启。桌面端应用会重启（仅在失败时返回）；Android 端会拉起系统安装器。 */
export async function installUpdateNow() {
  const cur = stateSig();
  if (!cur.update || cur.phase === "installing") return;
  patch({ phase: "installing", error: null, notice: null, failedAction: null });
  try {
    await installAndRestart();
    patch({ phase: "ready", notice: "安装程序已打开，请按系统提示完成更新。" });
  } catch (e) {
    patch({ phase: "error", error: updateErrorText(e), failedAction: "install" });
  }
}

/** 桌面端：退出应用时安装更新，下次启动即为新版本。 */
export async function installUpdateOnQuit() {
  const cur = stateSig();
  if (!cur.update || cur.phase === "installing") return;
  patch({ phase: "installing", error: null, notice: null, failedAction: null });
  try {
    await installOnQuit();
    patch({ phase: "ready", notice: "已安排在退出时安装更新，下次启动即为新版本。" });
  } catch (e) {
    patch({ phase: "error", error: updateErrorText(e), failedAction: "onQuit" });
  }
}

/** 按上次失败的动作重试。 */
export function retryUpdate() {
  const cur = stateSig();
  if (cur.failedAction === "download") {
    void downloadUpdatePackage();
  } else if (cur.failedAction === "install") {
    void installUpdateNow();
  } else if (cur.failedAction === "onQuit") {
    void installUpdateOnQuit();
  } else {
    void checkUpdate(true);
  }
}

/** 暂不更新：回到初始状态（不保留本次检查结果）。 */
export function dismissUpdate() {
  stateSig.set(INITIAL);
}
