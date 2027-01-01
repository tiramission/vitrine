# Vitrine

![CI](https://github.com/tiramission/vitrine/actions/workflows/ci.yml/badge.svg)

> 不内置任何站点的自定义站点画廊：装一个 WASM 插件，就多一个站点。看图、看视频、下载图集。

**Vitrine（橱窗）** 是一个基于 [NSH（Native Shell）](https://nsh.dev) 0.12.0 的 Windows 桌面 / Android 画廊应用，**TSX 优先**；WASM 插件宿主、网络、下载、存储等系统能力在 Rust nshm（`ext/vitrine-native`）里。应用本体是空的——所有站点能力都来自用户安装的 WebAssembly Component 插件（`.wasm`）。

- 仓库：<https://github.com/tiramission/vitrine>
- 产品官网：<https://tiramission.github.io/vitrine/>
- 最新版本：v0.4.4（见 [Releases](https://github.com/tiramission/vitrine/releases/tag/v0.4.4)）
- 本版亮点：**整体体验优化**——设置页更新说明 Markdown 渲染、移动端下载中心滚动修复、全端布局更紧凑与并发竞态修复（Issue #20 / PR #21），聚合 v0.4.3 后的浏览 / 视频修复（Issue #18 / PR #19），详见 [CHANGELOG](CHANGELOG.md) 与 [DESIGN.md](DESIGN.md)
- 文档：[插件规范](docs/plugin-spec.md) · [插件契约 WIT](wit/site-plugin.wit) · [设计系统](DESIGN.md) · [隐私政策](PRIVACY.md) · [更新日志](CHANGELOG.md)

## 特性

- **空壳画廊**：首次启动只有一扇干净的空橱窗，没有任何内置站点、爬虫规则或内容源。
- **插件即站点**：从本地选择 `.wasm`，先看清单（名称、版本、作者、权限：可访问主机、媒体主机、后台频率、16 MiB 存储配额、特性）再确认安装；同 id 更新走更新流程（权限扩大/降级需确认），停用即时生效，卸载清理插件目录、KV、缓存与未完成任务。**v0.4.2** 安装确认后直接复用检查阶段缓存的字节与清单（一次性 token 写入），取消确认即释放缓存，安装完成立即收起对话框并提示；**v0.4.3 · 棱镜 Prism** 来源页改为两列白色圆角卡片 + 末尾蓝橙渐变「接入新来源」卡，默认展示权限摘要，点击展开详情，启停 / 日志 / 卸载保持可用。
- **浏览**：桌面顶部导航 + 7/5 Bento 首屏（焦点图集、钴蓝馆藏总数、橘红分类标签、继续浏览卡）；主视图只保留一条紧凑筛选工具条（`browse-toolbar`）：来源切换按钮打开居中来源弹层（来源再多只在弹层内滚动，不再铺满画廊），筛选按钮打开居中筛选弹层（来源 / 分类 / 标签在可滚动区域，支持连续组合、清除筛选与「查看结果」）；紧凑布局无筛选时不渲染筛选块，筛选为底部圆角弹层、选中自动收起；section 仅作分组标题、category/tag 可筛选，标签默认折叠为前若干项（桌面 8 / 触控 5）并支持「展开其余 N 个 / 收起标签」（已选标签始终可见）；圆角作品网格宽屏桌面 5 列、窄窗与紧凑 1–4 列，游标分页自动加载并去重，320ms 防抖搜索与竞态保护；从详情返回保留滚动位置、已加载页与筛选。
- **详情与媒体**：正文、媒体区、相关链接；**图集帖自带的下载区（直链/非直链解析与解压密码）放在标题与摘要之后、正文与媒体之前**；图片灯箱（适应窗口 / 1:1 / 放大缩小 / 上一张下一张 / Esc / Ctrl+滚轮，图片节点只更新样式绑定不重建，浏览大图不再闪烁）；内嵌视频播放器按 16:9 适配卡片宽度，暗色舞台提供居中准备 / 播放 / 缓冲 / 失败浮层与超时兜底，控制条含钴蓝主播放圆钮、等宽时间、半透明进度与音量滑块，失败可重试；密码帖（密文输入、错误保留输入、回车提交）。
- **下载**：单张媒体（`<标题>_<序号>.<扩展名>`）、整帖图集（ZIP，失败项自动重试 2 次）、附加下载项（直链或 `resolve-download` 解析的非直链）；**图集帖的解压密码**在下载项旁、下载中心任务行与完成 toast 中展示并可一键复制；下载中心支持按状态筛选（全部/进行中/已完成/未完成）、暂停/继续、取消、重试、删除已完成文件、移除记录、批量清理已结束记录（保留本地文件）、复制路径与解压密码，桌面端可打开所在文件夹（v0.4.0）；任务滚动位置在 500ms 轮询刷新后保持稳定（v0.4.4）；目录 `<下载目录>/<插件名>/<帖子标题>/`，重名自动追加 ` (2)`；并发 1–4 可调。
- **隔离与诊断**：插件调用串行队列 + 墙钟超时 + 内存上限，trap/死循环销毁重建，不影响主程序与其他插件；每个插件保留最近 500 条日志，可复制/清空。
- **设置**：下载目录、并发数、代理（跟随系统/直连/自定义 HTTP·SOCKS5，对插件请求、媒体与下载全部生效）、媒体缓存上限（默认 2 GiB）与清理、主题（跟随系统/浅色/深色）、诊断、**关于与更新**：更新说明使用 Markdown 渲染（标题、列表、强调、引用、代码与链接）。
- **桌面自绘标题栏（v0.3.0）**：隐藏系统原生标题栏，改由应用绘制 36pt 高的标题栏（拖拽移动、双击最大化、为系统窗口按钮留白），显示应用图标、当前路由上下文（浏览/站点名/图集详情/下载中心/插件管理/设置/组件总览）与版本徽标。
- **应用内自更新（v0.3.0）**：`nsh.json` 配置 GitHub 更新源与 Ed25519 公钥；启动后静默检查一次新版本，设置页「关于与更新」支持手动检查、查看更新说明、带进度下载、桌面「立即安装并重启」/「退出时安装」、Android 拉起系统安装器、失败重试与中文错误提示；发现新版本时顶栏 / 紧凑头部出现更新提示。更新清单 `latest.json` 由发布流水线私钥签名，客户端校验公钥。
- **移动端（Android，v0.2.0 起）**：同一套 TSX 代码在手机上使用紧凑布局——品牌头 + 搜索胶囊 + 白色浮动胶囊 Dock（浏览 / 来源 / 橘红筛选 / 下载 / 设置），筛选为 28px 顶部圆角底部弹层；安全区避让，触控控件 ≥ 44–52dp；系统返回键依次关闭查看器 / 解锁框 / 筛选弹层、退回详情 / 其他页面 / 浏览页；灯箱支持原生连续双指缩放（1–4×，由 `pinch` 属性驱动逐帧跟手）、双击放大、放大后拖动、左右滑动切换，缩放控件移到底部白色圆角缩放条，切图沿用尺寸缓存与邻图预热避免白屏；Android 本地视频优先使用 FilesProvider `content://<包名>.files/<编码路径>` 访问缓存，播放失败自动回退 `file://`，并将 `media error <what> (<extra>)` 映射为可读原因与重试入口（v0.4.0 起修复 `media error -2147483648`，v0.4.4 补强为 `content:// → file://` 自动回退 + 15 秒无进度超时兜底）；插件安装走系统文档选择器（`Picker.pickFiles`，32 MiB 上限），检查阶段将字节暂存在宿主，确认安装凭一次性 token 写入，移动端只传一次字节；设置与下载中心以“复制目录路径”替代桌面文件夹动作。**v0.3.0 修复 Android 上请求线程 TLS 初始化 panic（改用内置 webpki-roots + 预配置 rustls），分类加载恢复正常。**
- **设计（Prism，v0.4.3 起，v0.4.4 收紧密度）**：雾白纸面 / 墨黑夜幕两套语义主题令牌 + 电光钴蓝 / 橘红强调，`src/ui/` 胶囊控件层，Lucide SVG 图标，浅/深色跟随系统，统一动效 tokens 并尊重“减少动态效果”（前 12 张作品卡错峰淡入）；响应式判定集中在 `src/ui/responsive.ts`（断点 760）；v0.4.4 收紧桌面顶栏 / Dock / 按钮 / 输入框 / 页面边距 / Bento 首屏与卡片密度，完整设计规范见 [DESIGN.md](DESIGN.md)。

## 截图（方案 C · 棱镜 Prism，`screenshots/prism/` 与收紧布局后的 `screenshots/compact/`）

> 以下截图均由真实应用后端 + 真实示例插件 `fixture-site` 渲染：桌面 1360×900（Windows 自绘标题栏）；紧凑布局为 390×844 的 Windows 宿主渲染（临时放宽最小窗口宽度），已裁掉仅桌面宿主出现的窗口标题栏，**Android 真机尚未验证**。旧版（v0.3.1 及更早）截图仍保留在 `screenshots/` 目录。

| 场景 | 桌面浅色 | 桌面深色 | 紧凑布局（浅色） |
| --- | --- | --- | --- |
| 浏览（Bento 首屏 + 统计 + 继续浏览） | ![浏览-浅色](screenshots/prism/desktop-browse-light.png) | ![浏览-深色](screenshots/prism/desktop-browse-dark.png) | ![紧凑浏览](screenshots/prism/mobile-browse-light.png) |
| 来源（插件卡 + 渐变接入卡） | ![来源-浅色](screenshots/prism/desktop-plugins-light.png) | ![来源-深色](screenshots/prism/desktop-plugins-dark.png) | ![紧凑来源](screenshots/prism/mobile-plugins-light.png) |
| 图集详情（下载区前置） | ![详情-浅色](screenshots/prism/desktop-detail-light.png) | ![详情-深色](screenshots/prism/desktop-detail-dark.png) | ![紧凑详情](screenshots/prism/mobile-detail-light.png) |
| 查看器 / 筛选弹层 / 下载中心 / 设置 | ![查看器](screenshots/prism/desktop-viewer-light.png) · ![下载中心](screenshots/prism/desktop-downloads-light.png) | ![设置-深色](screenshots/prism/desktop-settings-dark.png) | ![紧凑筛选](screenshots/prism/mobile-filter-light.png) |
| 设置 | ![设置-浅色](screenshots/prism/desktop-settings-light.png) | — | — |

## 快速开始（Windows x64）

1. 从 [Releases v0.4.4](https://github.com/tiramission/vitrine/releases/tag/v0.4.4) 下载。发布资产统一命名为 `Vitrine-<版本>-<平台>-<架构>[-角色].<扩展名>`：
   - `Vitrine-0.4.4-windows-x86_64-setup.exe` 安装包，或 `Vitrine-0.4.4-windows-x86_64.zip` 便携包解压后运行 `Vitrine/Vitrine.exe`（该 zip 同时是应用内更新归档，不另发重复的便携包）；
   - `Vitrine-0.4.4-windows-x86_64.msix`：自签名 MSIX 包，适合 Windows 侧载安装或企业内分发。首次安装前需信任随 Release 提供的公开证书 `Vitrine-msix-sign.cer`（管理员 PowerShell 运行 `scripts/install-msix-cert.ps1`，或双击证书安装到“本地计算机 → 受信任人”），再双击 MSIX 安装；
   - `Vitrine-0.4.4-bundle.map` 是 JS source map；`latest.json` / `latest.json.sig` 是带签名的应用内更新清单；公开证书固定叫 `Vitrine-msix-sign.cer`（跨版本通用）。
   - 安装包与便携版未做商业代码签名，首次运行若出现 SmartScreen 提示，选择“更多信息 → 仍要运行”；MSIX 使用项目自签名证书签名，签名主体为 `CN=Vitrine`。
   - 运行需要 Windows 10 1809+ x64。安装版与便携版均支持应用内自更新（设置 → 关于与更新）。
2. 首次启动是空画廊。在 **来源 → 安装插件**（或空画廊引导按钮）选择 `.wasm` 文件，核对清单与权限后确认安装（检查阶段缓存待安装内容，确认后直接写入并显示真实安装进度，完成即关闭并提示）。
3. 试用示例：下载仓库里的 [`examples/dist/fixture.wasm`](examples/dist/fixture.wasm)，并启动随仓库提供的示例站点（需要 Python 3）：

   ```sh
   python -m http.server 8123 --bind 127.0.0.1 --directory examples/fixture-site
   ```

   安装 `fixture.wasm` 后来源页出现“示例画廊（Fixture）”卡片，浏览页的焦点 Bento 与工具栏随即加载（点击工具栏来源按钮可切换来源）：14 篇帖子、6 个分类、搜索、密码帖（`p-003` 密码 `vitrine`、`p-014` 密码 `winter-pass`）、视频帖、直链/网盘解析下载与解压密码（`vitrine`）。

### Android（v0.4.4）

1. 从 [Releases v0.4.4](https://github.com/tiramission/vitrine/releases/tag/v0.4.4) 下载 `Vitrine-0.4.4-android-aarch64.apk`（arm64-v8a，minSdk 26 / Android 8.0+，targetSdk 36；同一文件也是应用内更新归档）。CI 使用项目固定的 Android 发布密钥（Secrets `ANDROID_KEYSTORE_*`）签名，可覆盖升级并通过应用内自更新下载新 APK；首次安装需允许“安装未知来源应用”。
2. 首次启动同样是空画廊：点底部 Dock 的 **来源**（或空画廊引导按钮）→ 安装，由系统文档选择器选择 `.wasm` 文件，核对清单与权限后安装；检查阶段暂存的字节在确认后凭一次性 token 直接写入，不再重复传输、读取、校验与计算哈希。v0.3.0 修复了 Android 请求线程的 TLS 初始化 panic，插件网络请求改用内置根证书，分类与列表可正常加载。
3. 手机端交互：底部浮动胶囊 Dock 提供浏览 / 来源 / 筛选 / 下载 / 设置五个入口，筛选为底部圆角弹层；左右滑动切换灯箱图片，双指捏合或双击放大，底部白色缩放条提供缩小/百分比/放大/适应/1:1；系统返回键依次关闭查看器、解锁框、筛选弹层，再退回详情或其他页面；设置页可复制下载目录路径（默认在应用数据目录的 `downloads/` 下，可用系统文件管理器查看）；下载中心可筛选、暂停/继续、删除已完成文件与清理记录；「关于与更新」中下载 APK 后按系统提示完成安装。**v0.4.0 修复 Android 视频播放失败 `media error -2147483648`（本地路径转 `file://` URI）、重做移动端布局与触控尺寸、灯箱缩放改为原生连续驱动。**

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
  App.tsx / App.test.tsx      TSX 入口与 32 条无头界面测试（含桌面标题栏、更新流程、移动端/窄窗）
  src/                        TSX 界面层（api / store / types / update / format / ui / components / pages）；src/ui/responsive.ts 负责响应式与安全区判定
  theme/vitrine.json          主题令牌（浅/深两套）
  assets/                     应用图标与 Lucide SVG 图标（assets/icons/lucide）
  ext/vitrine-native/         Rust nshm：WASM 插件宿主、网络、缓存、下载、KV、设置
  wit/site-plugin.wit         插件契约（v1.0.0）
  examples/fixture-plugin/    示例插件源码（Rust + WIT）
  examples/fixture-site/      示例静态站点（posts.json 与媒体文件）
  examples/dist/*.wasm        示例插件与坏插件样例（非组件/缺导出/坏清单/坏 import/坏 api-version/spin/trap）
  website/                    产品官网静态站（GitHub Pages，单文件 index.html + 截图资源）
  scripts/                    fixture 插件与站点生成脚本
  screenshots/                真机浅/深色验收截图
  keys/update.pub             应用内更新验签公钥（私钥 keys/update.secret 已 gitignore）
  docs/                       插件规范
  PRIVACY.md                  隐私政策
  ```

## 开发

工具链：**NSH 0.12.0**（`nsh --version`）、Rust（stable，workspace 在 `ext/vitrine-native`）、Python 3（重新生成 fixture 时使用）。Windows 上不写 `capabilities`，无需额外权限声明。

```sh
nsh check       # Rust cargo check + TSX 类型检查
nsh build       # 打包 TSX 与资源到 .nsh/out
nsh test        # cargo test（37 单测 + 3 e2e）+ 32 条 TSX 无头测试（共 72 项）（含移动端与更新流程）
nsh test --filter 移动端      # 只跑移动端用例（Android 390×844 + 安全区）
nsh run         # 在 Windows 原生宿主中运行
nsh test App.tsx --target windows --headless   # 真机宿主无头脚本模式（见下）

cargo fmt --manifest-path ext/vitrine-native/Cargo.toml --all -- --check
cargo clippy --manifest-path ext/vitrine-native/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path ext/vitrine-native/Cargo.toml

nsh package --target windows   # 产出 .nsh/out/Vitrine/、Vitrine.zip、Vitrine-setup.exe 与带版本号的更新归档
nsh package --target windows --format msix --sign cert.pfx   # 产出并签名 .nsh/out/Vitrine.msix（密码在 NSH_WINDOWS_CERT_PASSWORD；证书 Subject 需为 CN=Vitrine）
nsh package --target android --abi arm64-v8a   # 产出 .nsh/out/Vitrine.apk（需 Android SDK/NDK/JDK 与 Rust aarch64-linux-android 目标）
nsh update-manifest .nsh/out/Vitrine-*-windows-*.zip .nsh/out/Vitrine-*-android-*.apk \
  --notes CHANGELOG.md --key keys/update.secret \
  --base-url https://github.com/tiramission/vitrine/releases/download/v0.4.4 -o dist   # 生成 latest.json 与 latest.json.sig
```

Android 打包前置（本机或 CI）：NSH `nsh component add android android-link-kit`、JDK 17、Android SDK（`platform-tools`、`platforms;android-36`、`build-tools;36.0.0`、`ndk;27.2.12479018`，`ANDROID_NDK_HOME` 指向 NDK）、`rustup target add aarch64-linux-android`。

> CI 拆分为两条流水线：
>
> - `.github/workflows/ci.yml`（PR / main 质量门禁，文档、官网、截图变动不触发）：`check`（fmt / clippy / `nsh check` / `nsh build`）与 `test`（`nsh test`，含 Rust 单测/e2e 与 TSX 无头测试）并行；`test` 用 `actions/cache@v6` 缓存 NSH 0.12 的 `~/.nsh/cache/rustc`。
> - `.github/workflows/release.yml`（`v*` 标签，或 `workflow_dispatch` 手动仅打包验证）：`package-windows` 与 `package-android` 并行，再 `release` 汇总。Windows job 一次 `nsh package --target windows --format msix --sign` 产出便携包、安装器、带版本号更新归档与自签名 MSIX，并校验签名主体为 `CN=Vitrine`；Android job 用 `native-shell/setup-nsh@v1`（`components: android, android-link-kit`）、`actions/setup-java@v6`、`android-actions/setup-android@v4` 安装 SDK/NDK，用 `timheuer/base64-to-file@v2` 解码 keystore 后 `nsh package --target android --abi arm64-v8a`（配置 `ANDROID_KEYSTORE_*` 时用发布密钥签名）。
> - `release` job 用 `actions/github-script@v9` 从 `CHANGELOG.md` 只提取当前 tag 的版本章节写入 `release-notes.md`，`nsh update-manifest` 用带版本号的 `Vitrine-<版本>-windows-x86_64.zip` / `Vitrine-<版本>-android-aarch64.apk` 生成并签名 `latest.json` / `latest.json.sig`，再由 `softprops/action-gh-release@v3` 发布（Release 正文与更新说明都只含当前版本）。打包 job 会把安装器/MSIX/source map 统一改名为 `Vitrine-<版本>-windows-x86_64-setup.exe`、`Vitrine-<版本>-windows-x86_64.msix` 与单一 `Vitrine-<版本>-bundle.map`，不再重复上传无版本号的同名副本。
> - 缓存：`Swatinem/rust-cache@v2` 缓存 `vitrine-native` Cargo target，`actions/cache@v6` 缓存 `~/.nsh/cache/rustc`（测试、Windows 打包、Android 打包各自独立键，键含 NSH 版本与锁文件哈希）；打包 job 用 `CARGO_PROFILE_RUNNER_LTO=thin`、`CARGO_PROFILE_RUNNER_CODEGEN_UNITS=16` 覆盖 runner 的 fat LTO 配置，测试与检查关闭调试符号（`CARGO_PROFILE_DEV_DEBUG=0`）。所有 action 保持最新主版本。
>
> `.github/workflows/pages.yml` 在 `website/**` 变更时用 `actions/configure-pages@v6`、`upload-pages-artifact@v5`、`deploy-pages@v5` 部署产品官网到 GitHub Pages。
>
> **发布所需 GitHub Secrets**：
> - `UPDATE_SECRET`（必需）：`nsh keygen keys/update` 生成的更新私钥内容，与 `nsh.json` 的 `updater.publicKey` 配对；
> - `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`（推荐）：固定 Android 发布签名密钥（PKCS12/JKS 的 Base64），未配置时回退 debug key；
> - `WINDOWS_CERT_PFX_BASE64`、`WINDOWS_CERT_PASSWORD`（必需）：MSIX 自签名代码签名证书（Subject `CN=Vitrine`）的 PKCS#12 Base64 与密码；缺失时 Windows 打包 job 直接失败，不再产出未签名 MSIX。仓库仅提交公开证书 `keys/vitrine-msix-sign.cer`，Release 同时附带 `Vitrine-msix-sign.cer`。
>
> 本地密钥备份位于已忽略的 `vitrine-keys/` 目录；任何私钥文件都不要提交到仓库。

重新生成 fixture 插件（需要 `wasm32-wasip2` 目标）与示例站点：

```sh
python scripts/build_fixtures.py    # 构建 examples/dist/*.wasm（fixture + 坏插件样例）
python scripts/gen_fixture_site.py  # 生成 examples/fixture-site/posts.json 与媒体
```

> 注意：Rust e2e 测试（`ext/vitrine-native/tests/fixture_e2e.rs`）会在进程内占用 `127.0.0.1:8123` 提供 `examples/fixture-site`；同时手动运行 `python -m http.server 8123` 会导致 e2e 端口冲突。

## 验收对照（核心功能）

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

## 验收对照（v0.3.0 产品化）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | Android 分类加载不再 panic | Rust 单测 `http_engine::tests::build_client_uses_bundled_roots_without_platform_verifier`；客户端改用内置 webpki-roots + 预配置 rustls + ALPN，CI 构建 v0.3.0 APK |
| 2 | 插件安装过渡动画 | `PluginsPage` 分阶段进度面板（校验 → 写入 → 完成）、`ProgressBar`、完成徽标弹入；TSX 测试挂起宿主返回逐阶段断言文案与百分比 |
| 3 | 桌面端不用原生标题栏 | `nsh.json` `window.titleBar.style = "hidden"` + `AppTitleBar`；TSX 测试断言标题栏与路由上下文；`DESIGN.md` §10 |
| 4 | 图集下载链接前移 | `DetailPage` 下载区位于标题/摘要之后、正文与媒体之前；TSX 测试断言节点顺序 |
| 5 | 应用内自更新 | `src/update.ts` 状态机 + `UpdatePanel` + 侧栏提示；TSX 测试覆盖静默发现、下载进度、退出时安装、立即安装、已是最新、失败重试与移动端流程；CI 生成并签名 `latest.json` |
| 6 | MSIX 打包 | `package-windows` 产出并自签名的 `Vitrine.msix` 随 Release 发布（附公开证书 `Vitrine-msix-sign.cer`；配置 `WINDOWS_CERT_*` 后强制签名并校验） |
| 7 | 产品官网 | `website/index.html` 部署到 <https://tiramission.github.io/vitrine/>（Pages workflow） |
| 8 | 隐私与文档 | `PRIVACY.md`、`CHANGELOG.md` v0.3.0、`DESIGN.md` v0.3.0 动效清单、README |

## 验收对照（v0.3.1 体验修补与 CI）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | 安装插件按钮加载图标持续旋转 | `src/ui/Spinner.tsx` 使用 `createMotion({ enter: "spin" })`，`Button` loading 复用 `Spinner`；`Skeleton` / 不确定态 `ProgressBar` 用 `glow`；`UpdatePanel` 检查中用 `Spinner`；全仓无 `animate-spin` / `animate-pulse` |
| 2 | 真机截图无黑边 | `screenshots/00-empty-light-v031.png`、`01-browse-light-v031.png` 与官网副本为 1860×1172，裁掉左/右/下各 11px 黑边 |
| 3 | Release notes 只含当前版本 | `release.yml` 用 `actions/github-script@v9` 提取 `CHANGELOG.md` 当前 tag 章节；Release 正文与 `latest.json` 的 `notes` 共用 `release-notes.md` |
| 4 | CI 拆分、提速、流行 Action | `ci.yml`（check + test）与 `release.yml`（package-windows + package-android + release）分离；缓存 `~/.nsh/cache/rustc`；使用 `android-actions/setup-android@v4`、`timheuer/base64-to-file@v2`、`actions/github-script@v9`、`softprops/action-gh-release@v3` 等最新主版本 |
| 5 | 流程 | Issue #1 跟踪、PR 合并、tag `v0.3.1` 发布 |


## 验收对照（v0.4.0 移动端与交付）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | MSIX 使用自签证书签名 | OpenSSL 生成 `CN=Vitrine` RSA 3072/SHA-256/5 年证书；`release.yml` 强制解码 `WINDOWS_CERT_*`、`nsh package --format msix --sign` 并用 PowerShell 校验签名主体；Release 附带 `Vitrine-msix-sign.cer` 与 `scripts/install-msix-cert.ps1`；手动 dispatch run 已验证签名打包成功 |
| 2 | 移动端体验全面打磨 | `App.tsx` 抽屉面板置左并避让安全区；`src/ui/` 触控尺寸 44–52dp、输入 16px；浏览/详情/插件/设置/下载/更新逐页重排（单列卡片、下载按钮全宽、密码底板、媒体按比例定高）；`DESIGN.md` §12 |
| 3 | 下载中心任务管理 | Rust `pause/remove/clearFinished` + 生命周期单测；`DownloadsPage` 筛选、汇总、暂停/继续、删除文件确认、清理记录与复制密码；TSX 用例「下载中心：按状态筛选、暂停/继续、删除文件、清理记录与移除暂停任务」 |
| 4 | Android 视频播放失败 | `src/media-path.ts` 优先生成 FilesProvider `content://` URI 并保留 `file://` 回退；`videoErrorText` 映射 `media error <what> (<extra>)` / 超时；`VideoPlayer` 自动回退一次、15 秒无进度超时、错误层与重试按钮；纯函数测试覆盖 Android/桌面路径与错误码；真机播放待安装 APK 复验（v0.4.4，Issue #18 补强） |
| 5 | 灯箱切图与缩放顺滑 | `ViewerOverlay` 原生 `pinch` 绑定 `createAnimatedValue` 连续驱动 transform、释放提交；锚点缩放、双击、`dimsCache`、邻图预热；TSX 灯箱测试；真机触控跟手度待安装 APK 复验 |
| 6 | 流程与版本 | Issue #5–#9 跟踪、PR #10 合并 MSIX、v0.4.0 集成分支 PR、tag `v0.4.0` 发布；`nsh test` 66 项全通过（v0.4.1）；v0.4.2 由 Issue #14 / PR #15 完成（69 项）；v0.4.3 方案 C · 棱镜 Prism 由 Issue #16 / PR #17 完成（70 项）；v0.4.4 由 Issue #18 / PR #19 与 Issue #20 / PR #21 完成，`nsh test` 72 项全通过 |
## 许可

[MIT](LICENSE)
