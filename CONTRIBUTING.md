# 参与贡献 Vitrine

感谢你愿意改进 Vitrine！这是一个本地优先的 WASM 插件画廊：应用本身不内置任何站点，所有内容能力都由 `*.wasm` 站点插件通过 `vitrine:site@1.0.0` 协议提供。

在开始之前，请先阅读：

- [`README.md`](README.md)：产品能力、架构、构建与验收说明；
- [`DESIGN.md`](DESIGN.md)：流光 Luma 设计系统、页面规范、动效与验收清单；
- [`wit/site-plugin.wit`](wit/site-plugin.wit)：宿主与站点插件共享的 WIT 契约；
- [`PRIVACY.md`](PRIVACY.md)：本地数据与隐私边界。

---

## 1. 行为约定

- 尊重每一位贡献者，讨论聚焦技术问题与用户价值，不进行人身攻击或骚扰。
- 不提交任何密钥、令牌、签名私钥、真实用户数据或带上游鉴权信息的抓包。
- 不把插件协议之外的数据结构硬编码进界面；界面只消费 `src/types.ts` 与 WIT 中已有的字段。
- 涉及安全边界（插件沙箱、域名白名单、路径清理、外链与剪贴板）的改动，必须在 PR 中说明威胁模型与测试覆盖。

---

## 2. 环境准备

必需工具：

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| [NSH](https://github.com/native-shell/nsh) | **0.12.0**（`nsh --version`） | 构建、类型检查、无头测试与打包 |
| Rust | stable（含 `rustfmt`、`clippy`） | `ext/vitrine-native` 宿主扩展 |
| Node.js | 18+ | `scripts/sync-wit.mjs` 同步 WIT；仅用到内置模块 |
| Python 3 | 3.10+ | 重新生成 fixture 插件与示例站点时使用 |

平台说明：

- **Windows**：主力开发与 CI 平台，`nsh test` / `nsh package --target windows` 可直接运行。
- **Android 打包**：需要 `nsh component add android android-link-kit`、JDK 17、Android SDK（`platform-tools`、`platforms;android-36`、`build-tools;36.0.0`、`ndk;27.2.12479018`）与 `rustup target add aarch64-linux-android`；完整命令见 `README.md`「开发」章节与 `.github/workflows/release.yml`。
- 测试不会修改真实用户数据目录；截图或手工验收时请用 `VITRINE_DATA_DIR` 指向临时目录。

```powershell
# 在仓库根目录
nsh check                         # cargo check + TSX 类型检查
nsh build                         # 打包 App.tsx 与资源到 .nsh/out
nsh test                          # cargo test（39 单测 + 3 e2e）+ 33 条 TSX 无头测试 = 75 项
nsh test --filter WIT             # 只跑 WIT 相关用例
nsh run                           # 在 Windows 原生宿主中运行
nsh package --target windows      # 产出 .nsh/out/Vitrine/ 与安装包（耗时较长）
```

Rust 检查（与 CI 的 `check` job 一致）：

```powershell
cargo fmt --manifest-path ext/vitrine-native/Cargo.toml --all -- --check
cargo clippy --manifest-path ext/vitrine-native/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path ext/vitrine-native/Cargo.toml
```

> 注意：Rust e2e 测试会在进程内占用 `127.0.0.1:8123` 提供 `examples/fixture-site`；运行 `nsh test` 时不要同时手动启动 `python -m http.server 8123`。

---

## 3. 仓库结构

```text
App.tsx / App.test.tsx      TSX 入口与无头界面测试（nsh/test）
src/
  api.ts store.ts types.ts  宿主 API 适配、会话状态与协议类型
  update.ts format.ts       应用内更新状态机与格式化
  wit-source.ts             由 wit/site-plugin.wit 自动生成的 WIT 原文与统计（勿手改）
  ui/                       设计令牌、响应式与控件层（Button / Input / Feedback / ...）
  components/               导航、筛选、远程图片、视频播放器、解锁与更新面板
  pages/                    浏览、详情、查看器、下载、来源、设置、WIT、组件总览
theme/vitrine.json          浅色 / 深色主题令牌（唯一颜色来源）
wit/site-plugin.wit         站点插件 WIT 契约（唯一协议来源）
scripts/sync-wit.mjs        将 wit/site-plugin.wit 同步为 src/wit-source.ts
scripts/build_fixtures.py   构建 examples/dist/*.wasm 示例插件与坏插件
scripts/gen_fixture_site.py 生成 examples/fixture-site 示例站点
ext/vitrine-native/         Rust nshm：插件宿主、HTTP、缓存、下载、KV、设置
tests/mock-host.ts          无头测试用内存宿主
docs/plugin-spec.md         插件开发规范
DESIGN.md / README.md / CHANGELOG.md / PRIVACY.md
website/                    产品官网（GitHub Pages）
screenshots/                真机浅 / 深色验收截图
.github/workflows/          CI、Release、Pages
```

---

## 4. 协议（WIT）变更流程

`wit/site-plugin.wit` 是宿主与插件之间的唯一契约。任何协议改动都必须遵循：

1. 直接修改 `wit/site-plugin.wit`；不要手动改 `src/wit-source.ts`。
2. 运行同步脚本，重新生成 TS 侧内嵌原文与行数：
   ```powershell
   node scripts/sync-wit.mjs
   node scripts/sync-wit.mjs --check   # CI 会运行，必须输出 wit source ok
   ```
3. 同步更新 Rust 侧宿主接口（`ext/vitrine-native/src/wasm_host.rs` 等）与 `src/types.ts`、`src/api.ts`。
4. 运行 `nsh check` 生成 / 更新 `.nsh/types/` 声明。
5. 更新 `docs/plugin-spec.md` 与 `examples/fixture-plugin`，确保 fixture 插件与 Rust e2e 仍然通过。
6. 在 `App.test.tsx` 中补充或更新 WIT 页面与复制协议的测试；WIT 页、`wit-source.ts` 统计与源码必须保持一致。

兼容性原则：

- 新增字段优先使用 `option<T>` 或带默认语义的方式，避免破坏 v1 已发布插件；
- 删除或改变字段语义必须提升协议版本并在 `CHANGELOG.md` 与 `docs/plugin-spec.md` 中记录迁移方式；
- WIT 源文件保持 UTF-8、LF 换行；WIT 页行号依赖源码实际行数（当前 340 行）。

---

## 5. 界面与设计系统贡献

界面实现以 [`DESIGN.md`](DESIGN.md) 为准，核心约定：

- **先令牌，后控件**：颜色只写在 `theme/vitrine.json` 的语义令牌里，页面与组件使用语义类名或 `token()`；禁止在组件里散落 raw hex。
- **只用 `src/ui/` 控件与布局原语**，图标只用 `src/ui/Icon`（Lucide SVG）；不要在页面里手写 SVG 图标或原生弹窗。
- **响应式集中在 `src/ui/responsive.ts`**：`isCompact()`、`isPhone()`、`isWideDesktop()`、`viewportWidth()`（已扣除桌面 68px 导轨宽度）、`safeInsets()`；不要在各页面自行拼断点。
- **流光 Luma 视觉语言**：界面退到边缘，作品为主角；冷白画布 + 石墨前景 + 电光蓝 `highlight` 只用于强调 / 选中 / 链接；桌面使用 68px 图标导轨 + 48px 顶栏，移动端使用 5 栏底部 Dock；浏览页为全出血瀑布流，详情保持文章式阅读，查看器是暗房 + 底部缩略图条 + 可收起暗色信息抽屉。
- **不要恢复已淘汰的噪音**：胶囊标签（`RADIUS.pill` 已移除）、Bento 统计磁贴、渐变装饰、嵌套白卡、重复边框与无意义的阴影。
- **动效**：复用 `src/ui/motion.ts` 的持续时间 / 缓动令牌与 `motionClass()` / `createMotion()`，必须尊重系统「减少动态效果」；新增关键动效请同步写入 `DESIGN.md` 的动效清单。
- **可访问性**：可交互的自定义视图需要 `role="button"` / `focusable` / `accessibilityLabel`，保留既有 `testID`；触控目标 44–52dp；不要只依赖颜色表达状态。
- **改主题或布局后必须真的运行应用验收**：用真实后端 + `examples/fixture-site` 插件在浅 / 深色、桌面 1360×900 与紧凑 390×844 下截图逐组检查；仅靠无头测试不足以发现字体发虚、遮挡、溢出或滚动异常。

新增 / 调整交互时，请同时：

1. 在 `App.test.tsx` 增加覆盖桌面与移动端（390×844 + 安全区）的行为断言，并复用 `tests/mock-host.ts`；
2. 保持既有 `testID` 与测试约定，如确需重命名请同步修改测试与文档；
3. 若有新截图，放到 `screenshots/luma/` 并在 `DESIGN.md` 验证记录中列出（官网使用的截图同步到 `website/assets/screenshots/luma/`）。

---

## 6. 代码风格

- **TypeScript / TSX**：2 空格缩进、双引号、分号；组件函数只执行一次，使用 `signal` / 派生函数表达响应式，不要用 React hooks 思维写条件分支；每个 `View` / 组件标签必须正确闭合；注释使用中文并说明「为什么」而不只是复述代码。
- **Rust**：`cargo fmt` 与 `cargo clippy -D warnings` 必须通过；遵循 `ext/vitrine-native/src` 现有模块划分，不在宿主里绕过插件权限模型。
- **提交信息**：使用简明祈使句，推荐 `feat:` / `fix:` / `docs:` / `refactor:` / `chore:` 前缀，例如 `feat: add WIT protocol page with desktop and mobile copy actions`；一次提交聚焦一个主题。
- **不要提交生成物与临时文件**：`.nsh/`、`target/`、`dist/`、临时截图脚本或无头调试日志不应进入提交；`nsh.json`、`nsh.lock`、`src/wit-source.ts` 属于受版本控制的文件，按流程更新。

---

## 7. Issue、分支与 Pull Request

1. **先开 Issue（或认领已有 Issue）**：说明问题、复现步骤、期望行为以及涉及的页面 / 协议 / 平台。
2. **从最新 `main` 切出分支**：
   ```powershell
   git switch main
   git pull --ff-only
   git switch -c feat/short-topic
   ```
3. **本地自测通过后再提 PR**，并在 PR 描述中写清：
   - 变更动机与影响范围（桌面 / 移动 / Rust / WIT / 文档）；
   - 关键实现说明与取舍；
   - 已运行的命令与结果（至少 `nsh check`、`nsh build`、`nsh test`、`node scripts/sync-wit.mjs --check`；涉及 Rust 时附 `cargo fmt --check` 与 `cargo clippy`）；
   - 截图验收记录（浅 / 深色，桌面 / 紧凑；若受环境限制无法验证 Android 真机请注明）；
   - 关联的 `Closes #N`。
4. PR 需通过 `CI`（`check` + `test`）并至少经过一位维护者审阅；保持提交历史干净，合并方式默认 squash 或按维护者约定。

---

## 8. 版本、标签与发布

版本号遵循语义化版本，并在 `nsh.json`（`version` / `build`）与 `ext/vitrine-native/Cargo.toml` 保持一致（`cargo check` 会更新 `Cargo.lock` 与 `nsh.lock`）。

一个正式版本的通常流程：

1. 汇总 `CHANGELOG.md` 当前版本章节（Keep a Changelog 风格），更新 `README.md`、`DESIGN.md`、`website/` 中过期的版本号与功能说明。
2. 同步需要硬编码版本号的测试与 mock（`App.test.tsx`、`tests/mock-host.ts`），确认 `nsh test` 全绿。
3. 合并经审阅的发布 PR 到 `main` 后，由维护者创建并推送**新的**版本标签（例如 `v0.6.0`）；**不得移动或改写既有标签**。
4. `.github/workflows/release.yml` 由 `v*` 标签触发（也支持 `workflow_dispatch` 仅打包验证）：
   - `package-windows`：构建 Windows 便携包、安装器、更新归档与自签名 MSIX；
   - `package-android`：在 `ubuntu-latest` 上构建 arm64 APK；
   - `release`：从 `CHANGELOG.md` 提取当前 tag 章节，生成并签名 `latest.json` / `latest.json.sig`，发布 GitHub Release 与 `Vitrine-msix-sign.cer`。
5. 发布后核对 Release 资产命名 `Vitrine-<版本>-<平台>-<架构>...`、更新清单签名、应用内「检查更新」与公开证书下载。

发布密钥与 Secrets：

- 更新签名私钥由 `nsh keygen keys/update` 生成，私钥永不入库（已 gitignore）；仓库仅保存公钥 `keys/update.pub` 与 `nsh.json` 中的 `updater.publicKey`。
- GitHub Secrets 仅由维护者配置：`UPDATE_SECRET`、`ANDROID_KEYSTORE_BASE64` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS`（推荐）、`WINDOWS_CERT_PFX_BASE64` / `WINDOWS_CERT_PASSWORD`（Windows MSIX 打包必需）。
- 任何签名证书、密钥内容、解密后的临时文件都不得出现在 Issue、PR、日志或提交历史中。

---

## 9. 文档与网站

- 用户文档与设计文档以**中文优先**；面向协议 / API 的标识符保留英文原样。
- 改动用户可见行为时同步更新：`README.md`（能力与验收）、`DESIGN.md`（布局 / 动效 / 验证记录）、`CHANGELOG.md`（Unreleased 或当前版本章节）、`website/index.html`（官网文案与截图）。
- 文档中的版本号、测试数量、截图路径必须与当前仓库真实状态一致，不写未经运行验证的结论。

---

## 10. 有问题？

先在 `README.md`、`DESIGN.md`、`docs/plugin-spec.md` 与 `CHANGELOG.md` 中查找；仍无法解决时，带着复现步骤、平台 / 版本信息、日志或截图提交 Issue。欢迎提交小步、可验证的改进！
