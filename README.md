# Vitrine

![CI](https://github.com/tiramission/vitrine/actions/workflows/ci.yml/badge.svg)

> 不内置任何站点的自定义站点画廊：装一个 WASM 插件，就多一个站点。看图、看视频、下载图集。

**Vitrine（橱窗）** 是一个基于 [NSH（Native Shell）](https://nsh.dev) 0.12.0 的 Windows 桌面 / Android 画廊应用，**TSX 优先**；WASM 插件宿主、网络、下载、存储等系统能力在 Rust nshm（`ext/vitrine-native`）里。应用本体是空的——所有站点能力都来自用户安装的 WebAssembly Component 插件（`.wasm`）。

- 仓库：<https://github.com/tiramission/vitrine>
- 最新版本：v0.2.0（见 [Releases](https://github.com/tiramission/vitrine/releases/tag/v0.2.0)）
- 文档：[PRD](docs/PRD.md) · [插件规范](docs/plugin-spec.md) · [插件契约 WIT](wit/site-plugin.wit) · [设计系统](DESIGN.md) · [更新日志](CHANGELOG.md)

## 特性

- **空壳画廊**：首次启动只有一扇干净的空橱窗，没有任何内置站点、爬虫规则或内容源。
- **插件即站点**：从本地选择 `.wasm`，先看清单（名称、版本、作者、权限：可访问主机、媒体主机、后台频率、16 MiB 存储配额、特性）再确认安装；同 id 更新走更新流程（权限扩大/降级需确认），停用即时生效，卸载清理插件目录、KV、缓存与未完成任务。
- **浏览**：侧栏站点与分类树（section 分组不可点、category/tag 可筛选），帖子卡片网格，游标分页自动加载并去重，300ms 防抖搜索与竞态保护；从详情返回保留滚动位置、已加载页与筛选。
- **详情与媒体**：正文、媒体区、下载项、相关链接；图片灯箱（适应窗口 / 1:1 / 放大缩小 / 上一张下一张 / Esc / Ctrl+滚轮）；内嵌视频播放器（播放暂停、进度拖拽、时长、音量）；密码帖（密文输入、错误保留输入、回车提交）。
- **下载**：单张媒体（`<标题>_<序号>.<扩展名>`）、整帖图集（ZIP，失败项自动重试 2 次）、附加下载项（直链或 `resolve-download` 解析的非直链）；**图集帖的解压密码**在下载项旁、下载中心任务行与完成 toast 中展示并可一键复制；下载中心支持取消/重试/打开所在文件夹；目录 `<下载目录>/<插件名>/<帖子标题>/`，重名自动追加 ` (2)`；并发 1–4 可调。
- **隔离与诊断**：插件调用串行队列 + 墙钟超时 + 内存上限，trap/死循环销毁重建，不影响主程序与其他插件；每个插件保留最近 500 条日志，可复制/清空。
- **设置**：下载目录、并发数、代理（跟随系统/直连/自定义 HTTP·SOCKS5，对插件请求、媒体与下载全部生效）、媒体缓存上限（默认 2 GiB）与清理、主题（跟随系统/浅色/深色）、诊断、关于。
- **移动端（Android，v0.2.0）**：同一套 TSX 代码在手机上使用紧凑布局——侧栏收进左侧抽屉（宽度 84% 且 ≤ 300dp、scrim 点击收起），各页顶栏菜单按钮，安全区避让，触控控件 ≥ 40–48dp；系统返回键依次关灯箱/解锁框/抽屉、退页面；灯箱支持双指捏合缩放（1–4×）、双击放大、放大后拖动、左右滑动切换，缩放控件移到底部缩放条；插件安装走系统文档选择器（`Picker.pickFiles`，32 MiB 上限）并直接提交字节给宿主检查/安装；设置与下载中心以“复制目录路径”替代桌面文件夹动作。
- **设计**：暖白画廊 + 中性暗房两套语义主题令牌，`src/ui/` 控件层，Lucide SVG 图标，浅/深色跟随系统，完整动效清单并尊重“减少动态效果”；响应式判定集中在 `src/ui/responsive.ts`（断点 760）。

## 截图（真机 1860×1170）

| 场景 | 浅色 | 深色 |
| --- | --- | --- |
| 空画廊（全新安装） | ![空画廊](screenshots/00-empty-light.png) | — |
| 浏览（分类树 + 帖子网格） | ![浏览-浅色](screenshots/01-browse-light.png) | ![浏览-深色](screenshots/12-browse-dark.png) |
| 帖子详情 | ![详情-浅色](screenshots/02-detail-light.png) | ![详情-深色](screenshots/13-detail-dark.png) |
| 图片灯箱 | ![灯箱](screenshots/03-viewer-light.png) | — |
| 视频播放 | ![视频](screenshots/04-video-detail-light.png) | — |
| 密码帖解锁 | ![解锁](screenshots/05-unlock-light.png) | — |
| 下载项与入队提示（含解压密码） | ![下载项](screenshots/06-detail-queued-light.png) | — |
| 下载中心 | ![下载中心-浅色](screenshots/07-downloads-light.png) | ![下载中心-深色](screenshots/14-downloads-dark.png) |
| 插件管理 | ![插件-浅色](screenshots/08-plugins-light.png) | ![插件-深色](screenshots/15-plugins-dark.png) |
| 插件日志 | ![日志](screenshots/09-plugin-logs-light.png) | — |
| 设置 | ![设置-浅色](screenshots/10-settings-light.png) | ![设置-深色](screenshots/11-settings-dark.png) |

## 快速开始（Windows x64）

1. 从 [Releases v0.2.0](https://github.com/tiramission/vitrine/releases/tag/v0.2.0) 下载安装包 `Vitrine-setup.exe` 安装，或下载 `Vitrine.zip` 解压后运行 `Vitrine/Vitrine.exe`。
   - 安装包与便携包均未签名：首次运行若出现 SmartScreen 提示，选择“更多信息 → 仍要运行”。
   - 运行需要 Windows 10 1809+ x64。
2. 首次启动是空画廊。在 **插件管理 → 安装插件…**（或空画廊引导按钮）选择 `.wasm` 文件，核对清单与权限后确认安装。
3. 试用示例：下载仓库里的 [`examples/dist/fixture.wasm`](examples/dist/fixture.wasm)，并启动随仓库提供的示例站点（需要 Python 3）：

   ```sh
   python -m http.server 8123 --bind 127.0.0.1 --directory examples/fixture-site
   ```

   安装 `fixture.wasm` 后侧栏出现“示例画廊（Fixture）”：14 篇帖子、6 个分类、搜索、密码帖（`p-003` 密码 `vitrine`、`p-014` 密码 `winter-pass`）、视频帖、直链/网盘解析下载与解压密码（`vitrine`）。

### Android（v0.2.0）

1. 从 [Releases v0.2.0](https://github.com/tiramission/vitrine/releases/tag/v0.2.0) 下载 `Vitrine.apk`（arm64-v8a，minSdk 26 / Android 8.0+，targetSdk 36）。APK 使用 NSH 默认 debug key 签名，安装时需允许“安装未知来源应用”。
2. 首次启动同样是空画廊：点菜单按钮 → 插件管理（或空画廊引导按钮）→ 安装插件…，由系统文档选择器选择 `.wasm` 文件，核对清单与权限后安装。
3. 手机端交互：左右滑动切换灯箱图片，双指捏合或双击放大，底部缩放条提供缩小/百分比/放大/适应/1:1；系统返回键依次关闭灯箱、解锁框、抽屉或退回上一页；设置页可复制下载目录路径（默认在应用数据目录的 `downloads/` 下，可用系统文件管理器查看）。

## 插件规范（v1）

插件是一个实现 `vitrine:site/site-plugin@1.0.0`（world `site-plugin`）的 WASM Component；完整说明见 [`docs/plugin-spec.md`](docs/plugin-spec.md)，契约正文见 [`wit/site-plugin.wit`](wit/site-plugin.wit)。

- **导出 `site-api`**：`manifest`、`categories`、`list-posts`（游标分页）、`detail`、`unlock`、`resolve-download`、`tick`、`on-enable`、`on-disable`。
- **导入 `host`**：`fetch`（仅清单声明的 `fetch-hosts`，逐跳校验重定向）、`gate`（限速）、`kv-get/kv-set/kv-delete/kv-list`（16 MiB 配额）、`now-ms`、`log`。
- **安全边界**：插件无文件系统与进程权限；网络白名单；超时 30 s、内存 256 MiB；`content` 作为纯文本渲染；外链只交给系统浏览器；文件名清洗后落盘。
- **下载项与解压密码**：`post-detail.downloads[]` 可给直链或待解析地址（`resolve: true`），并可直接给出 `password`（归档解压密码）；`resolve-download` 返回的 `download-info` 可覆盖 `url` / `filename` / `password`，其主机必须在 `media-hosts` 内，否则被宿主拒绝。界面在下载项旁、下载中心任务行和完成 toast 中展示密码并可一键复制。

## 架构

```text
┌──────────────────── TSX（QuickJS，热更新）────────────────────┐
│ App.tsx · src/ui/（tokens + 控件层）· src/pages/（浏览/详情/下载/插件/设置）│
│ src/store.ts（会话状态：站点、分类、搜索词、路由、查看器…）        │
└──────────────▲──────────────────────────────▲───────────────┘
               │ import { Plugins, Site, Downloads, Settings } from "vitrine-native"
┌──────────────┴────────── Rust nshm：ext/vitrine-native ──────┐
│ PluginManager · Scheduler（串行队列 / tick / gate）              │
│ SiteService · HttpEngine · MediaCache · DownloadManager         │
│ KvStore · SettingsStore · AppInfo / runtime                     │
└──────────────▲──────────────────────────────────────────────┘
               │ vitrine:site/site-plugin@1.0.0（WIT）
       [ <id>.wasm 站点插件 ] × N
```

- **数据目录**：`plugins/<id>/{plugin.wasm, meta.json, kv/}`、`cache/`、`downloads.json`、`settings.json`；下载文件写入用户下载目录（默认 `<系统下载目录>/Vitrine`），不进数据目录。设置环境变量 `VITRINE_DATA_DIR` 可覆盖数据目录（便携运行、测试与截图验收）。
- **目录结构**：

  ```text
  App.tsx / App.test.tsx      TSX 入口与 21 条无头界面测试（16 条桌面 + 5 条移动端/窄窗）
  src/                        TSX 界面层（api / store / types / format / ui / components / pages）；src/ui/responsive.ts 负责响应式与安全区判定
  theme/vitrine.json          主题令牌（浅/深两套）
  assets/                     应用图标与 Lucide SVG 图标（assets/icons/lucide）
  ext/vitrine-native/         Rust nshm：WASM 插件宿主、网络、缓存、下载、KV、设置
  wit/site-plugin.wit         插件契约（v1.0.0）
  examples/fixture-plugin/    示例插件源码（Rust + WIT）
  examples/fixture-site/      示例静态站点（posts.json 与媒体文件）
  examples/dist/*.wasm        示例插件与坏插件样例（非组件/缺导出/坏清单/坏 import/坏 api-version/spin/trap）
  scripts/                    fixture 插件与站点生成脚本
  screenshots/                真机浅/深色验收截图
  docs/                       PRD、插件规范
  ```

## 开发

工具链：**NSH 0.12.0**（`nsh --version`）、Rust（stable，workspace 在 `ext/vitrine-native`）、Python 3（重新生成 fixture 时使用）。Windows 上不写 `capabilities`，无需额外权限声明。

```sh
nsh check       # Rust cargo check + TSX 类型检查
nsh build       # 打包 TSX 与资源到 .nsh/out
nsh test        # cargo test（35 单测 + 2 e2e）+ 21 条 TSX 无头测试（含 5 条移动端/窄窗）
nsh test --filter 移动端      # 只跑移动端用例（Android 390×844 + 安全区）
nsh run         # 在 Windows 原生宿主中运行
nsh test App.tsx --target windows --headless   # 真机宿主无头脚本模式（见下）

cargo fmt --manifest-path ext/vitrine-native/Cargo.toml --all -- --check
cargo clippy --manifest-path ext/vitrine-native/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path ext/vitrine-native/Cargo.toml

nsh package --target windows   # 产出 .nsh/out/Vitrine/ 与 .nsh/out/Vitrine.zip
nsh package --target android --abi arm64-v8a   # 产出 .nsh/out/Vitrine.apk（需 Android SDK/NDK/JDK 与 Rust aarch64-linux-android 目标）
```

Android 打包前置（本机或 CI）：NSH `nsh component add android android-link-kit`、JDK 17、Android SDK（`platform-tools`、`platforms;android-36`、`build-tools;36.0.0`、`ndk;27.2.12479018`，`ANDROID_NDK_HOME` 指向 NDK）、`rustup target add aarch64-linux-android`。

> CI（`.github/workflows/ci.yml`）拆为并行 job：`check`（fmt / clippy / `nsh check` / `nsh build`）、`test`（`nsh test`）、`package-windows`、`package-android`；`v*` 标签由 `release` 汇总发布 Windows 与 Android 产物。NSH 安装用 `native-shell/setup-nsh@v1`（Android job 附带 `android, android-link-kit` 组件并缓存），其余 action 使用最新主版本；打包 job 用 `CARGO_PROFILE_RUNNER_LTO=thin`、`CARGO_PROFILE_RUNNER_CODEGEN_UNITS=16` 覆盖 runner 的 fat LTO 配置，并缓存 `target/runner` 与 `.nsh/rust/.built`（键仅含 Rust 输入）。

重新生成 fixture 插件（需要 `wasm32-wasip2` 目标）与示例站点：

```sh
python scripts/build_fixtures.py    # 构建 examples/dist/*.wasm（fixture + 坏插件样例）
python scripts/gen_fixture_site.py  # 生成 examples/fixture-site/posts.json 与媒体
```

> 注意：Rust e2e 测试（`ext/vitrine-native/tests/fixture_e2e.rs`）会在进程内占用 `127.0.0.1:8123` 提供 `examples/fixture-site`；同时手动运行 `python -m http.server 8123` 会导致 e2e 端口冲突。

## 验收对照（PRD §11）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | 全新安装无内置站点，空画廊引导 | `screenshots/00-empty-light.png`（全新数据目录真机截图）；TSX 测试“空画廊与插件安装流程” |
| 2 | 安装 fixture 插件成功并展示清单/权限；非法插件被拒绝 | Rust 单测（清单校验、坏 wasm 拒绝）+ e2e `full_acceptance_flow`；TSX 测试安装确认流程 |
| 3 | 分类树、游标分页去重、搜索有结果与空结果 | TSX 测试“浏览：分类树、分页去重、搜索与空结果”；真机 `screenshots/01/12` |
| 4 | 灯箱缩放/切换/Esc；视频播放暂停/进度；密码帖 | TSX 测试“详情与灯箱”“密码帖”“视频详情”；真机 `screenshots/03/04/05` |
| 5 | 单图、图集 ZIP、`downloads` 解析下载、取消/重试/打开文件夹、重名不覆盖 | Rust `downloads` 单测 + e2e；真机 `screenshots/06/07/14`；真机落盘 ZIP 经 `zipfile` 校验：图集 4 项逐项 SHA-256 与源一致、解析包 7 项 CRC 通过 |
| 6 | trap / 死循环插件被隔离，应用与其他插件可用 | Rust e2e `trapped_plugin_recovers_and_spinning_plugin_times_out` + `examples/dist/{trap,spin}.wasm` |
| 7 | 停用后站点消失；卸载清理插件目录、KV、缓存 | Rust 单测 + e2e + TSX 测试“插件管理：停用/启用、日志与卸载确认” |
| 8 | 设置修改立即生效并持久化 | TSX 测试“设置：下载目录、并发、代理校验、主题、缓存清理、诊断与外链”“保存失败”；`settings.json` 原子写单测 |
| 9 | 质量门禁与浅/深色真机截图验收 | `nsh check` / `nsh build` / `nsh test`、`cargo fmt --check` / `clippy -D warnings` / `cargo test` 全通过；16 张真机截图；CI 每次提交重复执行 |

## 许可

[MIT](LICENSE)
