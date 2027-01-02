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
| NSH | **0.12.0**（`nsh --version`） | 构建、类型检查、无头测试与打包 |
| Rust | stable（含 `rustfmt`、`clippy`） | `ext/vitrine-native` 宿主扩展 |
| Python 3 | 3.10+ | 重新生成 fixture 插件与示例站点时使用 |

平台说明：

- **Windows**：主力开发与 CI 平台，`nsh test` / `nsh package --target windows` 可直接运行。
- **Android 打包**：需要 `nsh component add android android-link-kit`、JDK 17、Android SDK（`platform-tools`、`platforms;android-36`、`build-tools;36.0.0`、`ndk;27.2.12479018`）与 `rustup target add aarch64-linux-android`；完整命令见 `README.md`「开发」章节与 `.github/workflows/release.yml`。
- 测试不会修改真实用户数据目录；截图或手工验收时请用 `VITRINE_DATA_DIR` 指向临时目录。

```powershell
# 在仓库根目录
nsh check                         # cargo check + TSX 类型检查
nsh build                         # 打包 App.tsx 与资源到 .nsh/out
nsh test                          # cargo test（39 单测 + 3 e2e）+ TSX 无头测试（当前 76 项）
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
  ui/                       设计令牌、响应式与控件层（Button / Input / Feedback / ...）
  components/               导航、筛选、远程图片、视频播放器、解锁与更新面板
  pages/                    浏览、查看器（作品详情抽屉 / 对话框）、下载、来源、设置、组件总览
theme/vitrine.json          浅色 / 深色主题令牌（唯一颜色来源）
wit/site-plugin.wit         站点插件 WIT 契约（仓库根副本，供规范与外部工具读取）
ext/vitrine-native/wit/site-plugin.wit  Rust 宿主 bindgen 使用的契约副本（须与仓库根一致）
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

`wit/site-plugin.wit` 是宿主与插件之间的唯一协议契约。应用不再提供独立的 WIT 协议阅读页（原 WIT 页面与同步脚本已在 Issue #39 移除），协议文档仍随仓库维护：

1. 同时修改仓库根的 `wit/site-plugin.wit` 与 `ext/vitrine-native/wit/site-plugin.wit`，两份文件必须逐字节一致；CI 的 `Check WIT contract copies` 步骤会校验。
2. 同步更新 Rust 侧宿主接口（`ext/vitrine-native/src/wasm_host.rs`、`model.rs` 等）与 `src/types.ts`、`src/api.ts`。
3. 运行 `nsh check` 生成 / 更新 `.nsh/types/` 声明。
4. 更新 `docs/plugin-spec.md` 与 `examples/fixture-plugin`，重新构建 `examples/dist` 示例插件，确保 fixture 插件与 Rust e2e 仍然通过。
5. 在 `App.test.tsx` 中补充或更新协议相关行为断言；不要恢复独立的 WIT 页面或生成源码文件。

兼容性原则：

- 新增字段优先使用 `option<T>` 或带默认语义的方式，避免破坏 v1 已发布插件；
- 删除或改变字段语义必须提升协议版本并在 `CHANGELOG.md` 与 `docs/plugin-spec.md` 中记录迁移方式；如需不兼容重构，须在同一 PR 说明迁移方案并同步全部示例插件。
- WIT 契约文件保持 UTF-8、LF 换行；本地改动后可用 `(Get-FileHash wit/site-plugin.wit).Hash` 与 `(Get-FileHash ext/vitrine-native/wit/site-plugin.wit).Hash` 对比两份副本。

---

## 5. 界面与设计系统贡献

界面实现以 [`DESIGN.md`](DESIGN.md) 为准，核心约定：

- **先令牌，后控件**：颜色只写在 `theme/vitrine.json` 的语义令牌里，页面与组件使用语义类名或 `token()`；禁止在组件里散落 raw hex。
- **只用 `src/ui/` 控件与布局原语**，图标只用 `src/ui/Icon`（Lucide SVG）；不要在页面里手写 SVG 图标或原生弹窗。
- **响应式集中在 `src/ui/responsive.ts`**：`isCompact()`、`isPhone()`、`isWideDesktop()`、`viewportWidth()`（已扣除桌面 68px 导轨宽度）、`safeInsets()`；不要在各页面自行拼断点。
- **流光 Luma 视觉语言**：界面退到边缘，作品为主角；冷白画布 + 石墨前景 + 电光蓝 `highlight` 只用于强调 / 选中 / 链接；桌面使用 68px 图标导轨 + 58px 顶栏，移动端与窄窗使用 4 栏底部 Dock（浏览 / 来源 / 下载 / 设置）；浏览页为全出血瀑布流，作品卡直达全屏查看器（无独立详情长页），桌面信息抽屉默认收起、宽 328px，移动端底部极简信息条 + 作品详情对话框。
- **设置页原则**：680px 单列安静行式，所有设置直接可见、不藏进「高级设置」弹窗；不保留只读伪设置行；代理地址仅在自定义模式展开；外链压成可换行的轻量链接组。
- **不要恢复已淘汰的噪音**：胶囊标签（`RADIUS.pill` 已移除）、Bento 统计磁贴、渐变装饰、嵌套白卡、重复边框与无意义的阴影、查看器里的大号亮色按钮、WIT 协议页。
- **动效**：复用 `src/ui/motion.ts` 的持续时间 / 缓动令牌与 `motionClass()` / `createMotion()`，必须尊重系统「减少动态效果」；新增关键动效请同步写入 `DESIGN.md` 的动效清单。
- **可访问性**：可交互的自定义视图需要 `role="button"` / `focusable` / `accessibilityLabel`，保留既有 `testID`；触控目标 44–52dp；不要只依赖颜色表达状态。
- **改主题或布局后必须真的运行应用验收**：用真实后端 + `examples/fixture-site` 插件在浅 / 深色、桌面 1360×900 与紧凑 390×844 下截图逐组检查；仅靠无头测试不足以发现字体发虚、遮挡、溢出或滚动异常。

新增 / 调整交互时，请同时：

1. 在 `App.test.tsx` 增加覆盖桌面与移动端（390×844 + 安全区）的行为断言，并复用 `tests/mock-host.ts`；
2. 保持既有 `testID` 与测试约定，如确需重命名请同步修改测试与文档；
3. 若有新截图，放到 `screenshots/` 对应验收目录（当前正式版本为 `screenshots/luma/`，同时同步到官网 `website/assets/screenshots/luma/`），删除已移除页面 / 旧界面的截图，并在 `DESIGN.md` 验证记录中列出。

---

## 6. 代码风格

- **TypeScript / TSX**：2 空格缩进、双引号、分号；组件函数只执行一次，使用 `signal` / 派生函数表达响应式，不要用 React hooks 思维写条件分支；每个 `View` / 组件标签必须正确闭合；注释使用中文并说明「为什么」而不只是复述代码。
- **Rust**：`cargo fmt` 与 `cargo clippy -D warnings` 必须通过；遵循 `ext/vitrine-native/src` 现有模块划分，不在宿主里绕过插件权限模型。
- **提交信息**：使用简明祈使句，推荐 `feat:` / `fix:` / `docs:` / `refactor:` / `chore:` 前缀，例如 `fix(viewer): polish details drawer actions and copy (#39)`；一次提交聚焦一个主题。
- **不要提交生成物与临时文件**：`.nsh/`、`target/`、`dist/`、临时截图脚本或无头调试日志不应进入提交；`nsh.json`、`nsh.lock`、`wit/site-plugin.wit` 与 `ext/vitrine-native/wit/site-plugin.wit` 属于受版本控制的文件，按流程更新。

---

## 7. Issue、分支与 Pull Request

所有改动（包括缺陷修复、视觉还原、文档与 CI 调整）都必须走 **Issue 跟踪 → 独立分支 → Pull Request → CI 通过 → 审阅合并 → 发布** 的闭环；不要直接向 `main` 推送，也不要把多个无关目标塞进同一个 Issue / PR。

### 7.1 先建 Issue（或认领已有 Issue）

每个 Issue 只描述一个可验证的目标，正文至少包含：

- **背景 / 问题**：现象、复现步骤、实际结果 vs 期望结果；视觉问题请附原型位置或截图路径（如 `vitrine-redesign-directions.html` 对应区域 / 现有 `screenshots/`）。
- **范围**：涉及的页面、路由、协议、平台（Windows / Android / 紧凑布局 / Rust / 文档）与明确**不做**的部分。
- **验收清单**：用可勾选的 `- [ ]` 列出可验证项（交互、视觉结构、testID、测试、截图、文档）。
- **验证方式**：需要运行哪些命令、是否需要真实宿主截图或安装包验收。

关联关系遵循 GitHub 约定：实现 Issue 用 `Closes #N` 在 PR 合并时自动关闭；阻塞 / 依赖用 `Depends on #N` / `Blocked by #N`；发现的新问题另开 Issue，不把范围悄悄扩进当前 PR。

### 7.2 分支开发

从最新 `main` 切出短生命周期分支，分支名包含 Issue 编号：

```powershell
git switch main
git pull --ff-only
git switch -c fix/34-luma-design-fidelity   # 或 feat/35-xxx、docs/36-xxx、chore/37-xxx
```

- 分支上小步提交，提交信息说明「为什么」并引用 Issue（如 `fix(viewer): align Luma drawer and thumbs (#34)`）。
- 开发期间保持与 `main` 同步（`git fetch origin` 后 rebase 或 merge，按仓库习惯；不要在未同步的旧基线上直接开 PR）。
- 推送前必须本地通过质量门禁：`nsh check`、`nsh build`、`nsh test`；涉及 Rust 时追加 `cargo fmt --check` 与 `cargo clippy --all-targets -- -D warnings`；修改 WIT 时确认两份契约副本哈希一致。
- 临时截图 / 调试脚本与本地数据目录（如 `shoot-luma.test.tsx`、`.nsh/`）在提交前清理，不进入版本库；`nsh.json` 等临时改动要还原。

### 7.3 提 Pull Request

PR 标题建议 `fix(viewer): 对齐 Luma 原型… (#34)`，正文使用以下结构，未验证的项必须如实写明：

```markdown
## 关联 Issue
Closes #N

## 变更说明
- 动机与用户可见影响
- 关键实现与取舍（为什么这样对齐原型 / 为什么不做某项）

## 验证
- [ ] `nsh check`
- [ ] `nsh build`
- [ ] `nsh test`（总数 / 新增或更新项）
- [ ] 涉及 Rust：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`
- [ ] 真实宿主截图验收（桌面浅 / 深、紧凑；如无法验证 Android 真机请注明）
- [ ] 涉及 WIT：两份契约副本一致，`docs/plugin-spec.md` 与示例插件已同步
- [ ] 文档与官网同步（README / DESIGN / CHANGELOG / website）

## 截图 / 证据
（列出 `screenshots/luma/` 关键文件或原型对照说明）
```

### 7.4 审阅、合并与关闭

- 至少一位维护者审阅通过，且 `CI`（`check` + `test`）全绿后才可合并；审阅意见未解决前不要合并。
- 审阅时优先核对：是否真正满足 Issue 验收清单、是否违反 `DESIGN.md` 的令牌 / 组件约束、是否保留既有 testID 与行为、是否引入 raw hex / 临时调试入口 / 未跟踪产物、文档版本号与真实状态是否一致。
- 默认使用 **Squash and merge** 保持 `main` 线性历史；合并后删除远端分支，确认 Issue 被 `Closes #N` 自动关闭；如 PR 只完成 Issue 的一部分，保留 Issue 并继续在后续 PR 关闭，不虚报完成。
- 发布版本时再按第 8 节从 `main` 打**新**标签；不在 PR 中顺手改旧标签或提前发布。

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
   - `release`：从 `CHANGELOG.md` 提取当前 tag 章节，运行 `scripts/build-update-manifest.mjs` 生成并签名含 `variants`（portable / setup / msix）的 `latest.json` / `latest.json.sig`，发布 GitHub Release 与 `Vitrine-msix-sign.cer`。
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

