# 更新日志

本项目的所有重要变更都记录在此文件。格式参照 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [v0.8.0] - 2027-01-02

**桌面自绘窗口控制与视频播放回退、移动端设置密度修正、自绘确认框 / Toast，以及按安装方式分流的应用内自更新**（Issue #38 / #43 / #45 / #46 / #47）。v0.7.0 发布后集中修复用户实机反馈的窗口控制重叠、桌面视频缓存报错、Android 设置页状态栏遮挡与控件过大、卸载插件原生确认弹窗与通知噪音，并完成按安装方式自更新闭环。

### 新增

- **按安装方式的应用内自更新（Issue #38）**：更新面板显示当前安装形态与升级策略（安装程序版 / 便携版 / MSIX / Android APK / 开发环境）。便携版与 Android 继续使用 NSH Updater（`platforms` 保持原 schema：Android 下载 APK 拉起系统安装器，便携版支持立即安装或退出时安装）；Windows 安装程序版与 MSIX 改由 `vitrine-native` 的 `Updater` 后端读取同一份签名 `latest.json` / `latest.json.sig`，按发行版新增的 `variants.windows-x86_64.{setup,msix}` 选择安装包并校验大小与 SHA-256：安装程序版通过 UTF-8 BOM PowerShell 隐藏脚本等待旧进程退出后静默运行 `setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /DIR=<安装目录>` 并写结果、成功后重启；MSIX 通过 Windows `PackageManager.AddPackageByUriAsync` + `ForceTargetAppShutdown` + `RegisterApplicationRestart` 完成部署与重启。下载支持进度轮询、取消与 `.partial` 恢复；安装形态探测覆盖 Android、MSIX 包身份、`portable.flag`、Inno uninstaller / 注册表安装位置、`nsh/app.json` 与开发环境。`scripts/build-update-manifest.mjs` 统一生成并 Ed25519 签名含 `variants` 的 superset 清单，发布流水线改为直接调用该脚本并校验恰好 4 个资产；`UpdatePanel` 对安装版 / MSIX 隐藏「退出时安装」，错误态提供前往发布页入口，Android 安装未知应用权限错误给出中文设置指引。新增 Rust updater 单测与 TSX 安装方式 / 回退 / 权限错误测试。

### 修复

- **移动端设置页状态栏避让与控件密度（Issue #46）**：`SettingsPage` 内容列顶部内边距叠加 `safeInsets().top`，左右叠加 `safeInsets().left/right`，Android 状态栏不再压住「设置」标题；紧凑端标题收紧为 21px / 26 行高；`SettingRow` 紧凑端由上下堆叠改回左标题说明 + 右控件的水平行（仅「关于」等宽内容用 `stackOnCompact` 堆叠），分段控件不再 `w-full` 铺满整行；缓存上限 `Select` 在紧凑端固定 `w-24`。`Button` / `IconButton` / `Segmented` / `Select` / `Input` / `SearchInput` 触控高度与字号整体收敛（按钮 36–44dp、输入与下拉 40dp、分段 36dp / 13px、输入 15px），`Select` 只在调用方未传 `class` 时使用默认 `min-w-36`。`App.test.tsx` 新增 Android 390×844 + 安全区 32/24 设置页用例，断言标题位于安全区下方、控件高度与宽度收敛且交互正常。
- **桌面窗口控制按钮全局自绘（Issue #43）**：`nsh.json` 开启 `window.titleBar.controls = "app"`，新增 `src/components/WindowControls.tsx`（Lucide `minus` / `square` / `x` + `desktop={{ windowControl }}`，含 hover、关闭悬停红色反馈与 `accessibilityLabel`），挂载到桌面宽窗 / 窄窗 `TopNav` 与查看器顶栏（`viewer-window-*`，暗房 `tone="media"`，紧凑 30×30）；移除查看器 `headerPadRight = 100` 原生 caption 避让 hack，查看器顶栏增加 `windowDrag` 可拖动 / 双击最大化。修复暗色查看器右上自绘图标与系统最小化 / 最大化 / 关闭重叠、窄窗缺少窗口按钮的问题。`App.test.tsx` 新增桌面顶栏、查看器、窄窗控件断言与 Android 不渲染断言。
- **桌面视频播放与回退策略（Issue #45）**：`src/media-path.ts` 新增 `initialPlaybackMode` / `nextPlaybackFallback` 纯函数，播放器记录 `attemptedModes` 防止循环。HLS / DASH（`.m3u8` / `.mpd`）在所有平台都直接远端播放，不再把流媒体清单交给宿主缓存而必现「不支持该操作」错误；桌面普通 HTTP(S) 视频优先本地缓存，缓存失败或本地文件播放失败时自动回退远端直连一次；Android 普通 HTTP(S) 保持 `remote → content → file`，本地路径保持 `content → file`；流媒体远端失败直接进入错误层并提供重试 / 浏览器打开。`VideoPlayer` 新增缓存错误自动回退 effect，更新 HLS / DASH 错误说明。`App.test.tsx` 新增播放源策略纯函数断言与流媒体不缓存、桌面缓存失败自动回退远端的界面测试。
- **自绘确认框替换原生 AlertDialog 与 Toast 通知重做（Issue #47）**：`src/ui/Dialog.tsx` 移除系统原生 `AlertDialog`，新增全局 `ConfirmHost` 与 `confirmAction` 自绘 `alertdialog`（`bg-scrim/45` 遮罩、语义图标徽标 + 说明正文、取消 outline / 危险操作 danger 主按钮、Esc 与遮罩取消、请求队列、Promise<boolean> 语义不变），并在 `App.tsx` 挂载；来源页卸载插件、下载中心删除文件 / 清理已结束记录 / 移除暂停任务全部改为自绘确认框。`src/ui/Toast.tsx` 重做通知卡：28px 语义色图标徽标、13px 正文与独立操作行、关闭按钮、桌面 380px 宽卡片、紧凑端让位 Dock（`bottom 76 + safeBottom`）、进入 / 离场 `fast` 过渡、错误通知 `role="alert"`。`App.test.tsx` 移除对原生 `app.onDialog` 的依赖，新增自绘卸载确认（Esc / 取消按钮）、下载删除 / 清理 / 移除确认与 Toast 手动关闭断言。

### 质量门禁

- `cargo fmt --manifest-path ext/vitrine-native/Cargo.toml --all -- --check`、`cargo clippy --manifest-path ext/vitrine-native/Cargo.toml --all-targets -- -D warnings`、`nsh check`、`nsh build` 全部通过；全量 `nsh test` **94/94** 通过（54 项 Rust 测试含 e2e + 40 条 TSX）；两份 WIT 契约副本哈希一致；`scripts/build-update-manifest.mjs` 已用临时 probe 密钥生成清单并由 Rust `parse_signed_manifest` 验证。
- 版本升至 **v0.8.0** / **build 16**（`nsh.json`、`ext/vitrine-native/Cargo.toml` / `Cargo.lock`、`nsh.lock`、`src/store.ts`、`tests/mock-host.ts` 与 `App.test.tsx` 版本断言）；正式截图更新受本版影响的桌面浏览 / 查看器窗口控制、移动设置顶部 / 中部（含深色顶部）、自绘卸载确认框与 Toast 截图，其余沿用 v0.7.0 真实宿主截图；Android 真机、真实安装程序静默升级与真实 MSIX 部署仍待实机复验。

## [v0.7.0] - 2027-01-02

**全界面按流光 Luma 原型与插件协议重做，移除 WIT 页并完善查看器手势与视频全屏**（Issue #39）。v0.6.2 仍存在工具条 / 筛选 chip 噪音、来源行堆叠低频信息、查看器常驻文章式面板与全宽白按钮、设置藏进高级设置弹窗等问题；本版在用户确认实机截图后彻底重做页面结构，不改插件协议与数据层。

### 变更

- **浏览页**：删除桌面 / 移动 `BrowseToolbar`、`CompactToolbar`、`FilterChip / ClearAllChips / ActiveFilterChips`；`BrowseHead` 改为左侧大标题 + 数量副标题 + 右侧纯文字分类 tabs（`browse-categories` / `browse-category-all` / `browse-category-<catId>`，选中项墨色下划线）+ 筛选 / 刷新图标；卡片移除黑色播放 / 锁角标；移动端 `CompactHeader` 为 Vitrine 品牌 + 来源名 + 搜索切换（默认收起）+ 筛选 / 设置图标 + 横向分类 tabs。
- **来源页**：`PluginRow` 收敛为极简来源行（首字母块、名称 + 等宽版本、描述、`id / wasm32-wasi`、开关 + 状态、chevron）；权限 / 功能 / 域名 / Referer / 刷新 / 配额 / 安装信息 / SHA-256 与日志、卸载全部收进单一 `plugin-details-dialog`（`plugin-details-close`，内部保留 `plugin-permissions-*` / `plugin-logs-*` / `plugin-uninstall-*`）。
- **查看器与作品详情**：桌面右侧信息抽屉改为 `viewer-info-toggle` 默认收起、宽 `328px`；删除底部全宽白色大按钮与文章式常驻栏；抽屉与 `viewer-more-dialog`（作品详情对话框）共用同一套信息层级：标题 / 来源日期页码 → 暗色细描边快捷操作（下载原图 / 本地打包 / 原帖，不再使用亮色大按钮）→ 摘要与默认折叠 4 行、可「展开全文」的正文 → 规格与分类单行元信息 → 「附加下载」列表（含解压密码复制）→ 去重后的相关链接；移动端顶部移除重复的省略号按钮（信息按钮直接打开作品详情对话框），底部保留约 64px 极简信息条；`chrome()` / `fitZoom()` 按抽屉开合重算。
- **设置页**：重写为 680px 单列安静行式页面，六组（外观 / 下载与存储 / 网络 / 数据与诊断 / 关于 / 开源与协议）全部直接可见；删除 `settings-advanced-dialog`、`theme-dialog`、`cache-limit-dialog`；移除只读的「图片圆角」伪设置行与冗余标语，缓存上限与媒体缓存用量合并为单行并内联清理按钮，代理地址仅在自定义模式展开（切换自定义即显示输入框，无效地址禁用保存并内联报错），外链压成可换行的一行轻量链接（移除 WIT 协议入口），运行诊断简化为一行；移动端主题 / 并发分段全宽、间距收紧，页面从三屏收敛为约两屏；更新对话框保留。
- **移除 WIT 页面**：删除 `WitPage`、路由 `wit`、桌面导轨 / 移动 Dock 的 WIT 入口与设置页 WIT 协议链接；删除 `src/wit-source.ts`、`scripts/sync-wit.mjs` 与 CI 同步检查，桌面与移动导航均收敛为 4 项（浏览 / 来源 / 下载 / 设置）；`wit/site-plugin.wit` 与 `ext/vitrine-native/wit/site-plugin.wit` 契约副本继续保留，CI 改为校验两份契约文件哈希一致。
- **Switch**：滑块开启态改用 `bg-primary-foreground`、关闭态 `bg-foreground`，修复深色主题开启态白钮叠白轨不可见。
- **查看器手势与视频全屏（Issue #39 追加）**：`ViewerOverlay` 舞台改为三页滑动轨道，左右相邻媒体（图片本体 / 视频海报）随手指露出，滑动偏移改用原生 `AnimatedValue` 逐帧跟手，松手按 170ms 缓动滑出整页后再切换并复位，避免原先无邻图预览、瞬时跳变与 8px 起始死区；图片与视频共用横向手势（放大图片仍为平移），视频画面横滑切媒体而不抢进度条。`VideoPlayer` 控制条新增全屏按钮（`viewer-video-fullscreen`，图标 `maximize` / `minimize`），全屏时隐藏查看器顶栏、缩略图与移动信息条并让播放器铺满窗口，桌面 Esc / Android 系统返回键先退出全屏再关闭查看器（`viewerFullscreen` 状态收口到 `store.ts` 与 `App.tsx` BackHandler）；切换媒体或关闭查看器自动退出全屏。
- **文档、截图与版本**：`CONTRIBUTING.md` 移除 Node.js / `sync-wit.mjs` 流程，补充双 WIT 契约副本维护、CI 校验、4 栏导航与设置 / 查看器设计约束；`App.test.tsx` 更新为 34 条新界面断言（新增 WIT 页面移除、查看器邻图滑动动画等待与移动端视频全屏 / 视频横滑切换用例，更新设置页、查看器详情与代理交互断言）；`DESIGN.md`、`README.md` 与 `website/index.html` 同步 v0.7.0 页面规范与真实状态；版本号升至 **v0.7.0** / **build 15**（`nsh.json`、`ext/vitrine-native/Cargo.toml`、`src/store.ts`、`tests/mock-host.ts` 与 `App.test.tsx` 版本断言）；`screenshots/luma/` 与 `website/assets/screenshots/luma/` 同步 30 张已确认的真实宿主截图（桌面 1280×840 浅 / 深色 17 张、紧凑 390×844 11 张、窄窗 700×820 2 张），移除 WIT 页、高级设置与旧设置 / 旧查看器截图。

### 质量门禁

- `cargo fmt --manifest-path ext/vitrine-native/Cargo.toml --all -- --check`、`cargo clippy --manifest-path ext/vitrine-native/Cargo.toml --all-targets -- -D warnings`、`nsh check`、`nsh build` 全部通过；全量 `nsh test` **76/76** 通过（39 Rust 单测 + 3 Rust e2e + 34 TSX）；两份 WIT 契约副本哈希一致（`75B59E6A…`）；临时截图脚本、fixture HTTP 服务与 `nsh.json` 窗口最小尺寸临时改动均已清理 / 还原。
- 实机截图由真实 Windows 宿主 + 真实 `vitrine-native` 后端 + 示例插件 `fixture-site` 渲染；移动端截图为 Windows 宿主 390×844 紧凑窗口渲染，**Android 真机触控布局、全屏系统栏与视频解码行为尚未验证**。

## [v0.6.2] - 2027-01-02

**设置页按 Luma 原型精简，图集点击直达查看器（取消独立详情页）**（Issue #36）。v0.6.1 仍保留较多设置噪音与中转详情长页；本版以已确认原型为准：设置页收敛为三组（桌面）/ 四行（移动），高级能力收进「高级设置」对话框；点击作品卡直接打开全屏查看器，完整正文与全部下载项收进「更多」对话框。

### 变更

- **设置页（按原型极简重构）**：桌面主页面只保留外观（主题分段 + 图片圆角 14 px）、下载与存储（保存位置 + 缓存上限）、关于（Vitrine 版本行 + 克制的检查更新按钮）；移动端四行列表（外观 / 下载位置 / 缓存 / 关于 Vitrine，主题在移动端用选择对话框）；版本行改为 `v0.6.2 · NSH 0.12.0`，移除 `build` 展示与界面预览残留；底部仅保留单个 ghost「高级设置」入口。
- **高级设置对话框**：下载并发（1–4）、桌面媒体缓存统计与清理、代理模式 / 地址校验 / 当前生效提示、数据目录（打开 / 复制 / 打开下载目录）、运行诊断与刷新、产品官网 / GitHub 仓库 / 插件规范 / WIT 协议 / 隐私说明外链全部收进 `settings-advanced-dialog`（`Scroll testID="settings-advanced-scroll"`），支持触控隐藏桌面文件夹动作。
- **缓存上限与主题对话框**：桌面缓存上限整行点击打开 `cache-limit-dialog` 选择 512 MB–8 GB（当前项带「· 当前」），主题分段 `settings-theme-light/dark/system` 保留；`cache-limit-dialog` / `theme-dialog` 成功后自动关闭。
- **更新对话框**：关于区「检查更新」打开 `update-dialog`（内部 `Scroll maxHeight 540` 包 `UpdatePanel`），进入设置页时若已发现待安装更新则初始即打开；更新说明 Markdown、下载 / 立即安装 / 退出时安装 / 失败重试保持；修复自动打开更新对话框时在 effect 内写信号的警告。
- **移除详情页**：删除 `src/pages/DetailPage.tsx` 与 `detail` 路由；`store.ts` 用 `PostOpenState` 替换 `DetailState`，`openPost` 直接拉取详情并在有媒体时 `presentPostDetail` 打开查看器，密码帖解锁成功后同样直达查看器，取消解锁留在浏览页；`ViewerMeta` 增加完整 `detail`。
- **打开图集兜底**：新建 `src/components/PostOpenNotice.tsx`：加载时显示 `post-open-loading` 轻量浮层；无媒体显示 `post-open-dialog`「没有可展示的媒体」；加载失败显示「详情加载失败」与错误原因，可重试 `post-open-retry` 或返回列表 `post-open-close`。
- **查看器（常驻信息面板 + 更多对话框）**：删除 `viewer-info-toggle` 与信息抽屉展开状态；桌面常驻 312px 暗色 `viewer-info`（kicker、标题、来源 · 序号、摘要优先 summary.excerpt + 可选正文、分类 chips、类型 / 像素或时长 / 来源元信息，底部固定 `viewer-download-info` 主按钮 + `viewer-open-source` 原帖）；桌面顶部改为 `viewer-download` / `viewer-open-top` / `viewer-more`，移动端顶部仅关闭 / 计数 / 更多；移动端底部信息 sheet 展示标题、来源 / 日期 / 计数、2 行摘要、主按钮与原帖。
- **查看器「更多」**：新增 `viewer-more-dialog`（关闭 `viewer-more-close`），承载完整正文、`viewer-more-download-current`、`download-album`（图集 >1）、`viewer-copy-source`、图集下载列表（`download-option-${i}` 与解压密码复制 `download-option-password-${i}`）与相关链接 `viewer-link-${i}`；保留既有缩放 / 缩略图 / 滑动 / 键盘导航与视频播放器 `viewer-video-play/seek/mute/volume` 交互。
- **导航与返回键**：移动端 Dock 仅在 `isCompact() && viewerState() === null && !filterSheetOpen()` 时显示；Android 返回键顺序更新为 查看器 → 解锁框 → `post-open` 提示 → 筛选弹层 → 组件总览 → 其他页面（含 WIT） → 浏览页；`AppNav` 移除 `detail` 路由判断。
- **版本与文档**：版本号升至 `v0.6.2` / `build 14`（`nsh.json`、`ext/vitrine-native/Cargo.toml`、`src/store.ts`、测试 mock）；README / DESIGN / CHANGELOG / 官网同步；官网与 README 移除详情页截图卡片，展示新设置、查看器「更多」等截图。

### 质量门禁

- `nsh check`、`nsh build`、`node scripts/sync-wit.mjs --check` 全部通过；`nsh test` **75 项**全通过（39 Rust 单测 + 3 Rust e2e + 33 TSX 测试）。新增 / 更新断言：设置页极简三组（含图片圆角 14 px 与原型文案）、桌面下载目录 / 主题 / 缓存上限对话框、高级设置对话框（并发 / 缓存清理 / 代理校验 / 数据目录 / 诊断 / 外链）、更新对话框（启动自动打开与手动检查）、图集直达查看器无详情与信息开关、密码帖解锁直达、视频帖直达、空媒体与加载失败 `post-open-dialog`、查看器「更多」正文 / 下载 / 解压密码 / 链接、移动端四行设置与高级设置复制、窄窗动作差异、版本 `v0.6.2 · NSH 0.12.0`。
- 真实截图重采（真实 Windows 宿主 + 真实 `vitrine-native` 后端 + 示例插件 `fixture-site`）：`screenshots/luma/` 与 `website/assets/screenshots/luma/` 各 20 张（桌面 1360×900 浅 / 深色 13 张 + 紧凑 390×844 浅色 7 张）；重采设置浅 / 深、移动设置、查看器、移动查看器，新增查看器「更多」与桌面高级设置截图，删除详情页与设置下半旧截图；已人工检查并对照原型。
- 限制说明：本机无 Android 真机 / 模拟器；紧凑布局与查看器仍由 Windows 宿主 390×844 渲染与无头测试验证。

## [v0.6.1] - 2027-01-02

**对齐流光 Luma 原型：除浏览 / WIT 主体外的全部页面与壳层按已确认设计重做**（Issue #34）。v0.6.0 的 Luma 落地基本沿用旧 Atelier 结构仅替换配色；本版以 `vitrine-redesign-directions.html` 原型为唯一视觉基准，重做桌面导轨 / 顶栏、来源、下载、设置、详情、查看器，并移除 WIT 页突兀的底部复制按钮。

### 变更

- **桌面壳层（对齐 Luma 原型）**：`TOP_NAV_HEIGHT` 改为 58px、`DOCK_HEIGHT` 改为 64px；`DesktopRail` 重做为 68px 半透明导轨（36px logo 圆角 11、46×46 圆角 13 图标导航、白底轻阴影选中态、底部 40×40 深色加号）；`TopNav` 重做为单个 58px `TitleBar`——左侧 `top-source` 来源状态点 / 名称 / chevron，右侧 252×34 浅灰 `SearchInput filled`、更新提示、`top-download` 与 `top-settings` 图标；**移除顶栏重复的 Vitrine 品牌、路由上下文与黑色「添加来源」按钮**（品牌只在 rail 出现一次，点击来源若不在浏览页先回浏览再展开筛选）；桌面窄窗仅保留 40px 空白拖拽条；`PageTop` 改为居中 680px 列（maxWidth 728 含边距）、23/21px 粗体标题。
- **通用控件**：`SearchInput` 新增 `filled`；`EmptyState` 新增 `plain` 无白卡空态；`Progress` 新增 `thin` 3px 细进度条；查看器主按钮复用白底黑字 `Button variant="plate"`。
- **来源页**：移除页头安装按钮；`PluginCard` 重写为无 `Surface` / 徽章 / 嵌套卡片的 `PluginRow`（42×42 灰底首字母图标、标题 + 等宽版本、等宽 meta、描述、功能纯文字行、权限摘要 + 行内展开详情、安装信息 + 右对齐 ghost 日志 / 卸载、右侧 Switch 与状态），保留全部既有 `plugin-*` testID 与文案；空态 `EmptyState plain`；添加来源改为 48px 虚线行（`install-plugin`）并接居中「查看插件规范」ghost；页面 680px 单列。
- **下载中心**：任务卡改为无卡片分隔线行 `TaskRow`（52×40 缩略块、标题 + 状态、meta、3px 细进度条 + 字节 / 百分比；密码 / 错误 / 说明 / 路径无底色；ghost 操作按钮），保留全部 `task-*` 交互与滚动稳定 `downloads-scroll`；页面标题「下载」、桌面「打开下载目录」改 ghost、空态 `EmptyState plain`；680px 单列。
- **设置页**：移除所有卡片底与「界面预览（打开组件总览）」调试入口（`settings-open-gallery` 删除）；`Section` 改为图标 + 12px 小标题 + 底部分隔线分组；`PathBox` 改无边框无底色 mono 行；主题分段紧凑时纵向；网络提示改无框小字；680px 单列；保留下载 / 网络 / 外观 / 媒体缓存 / 数据诊断 / 关于与更新全部行为与 testID。
- **详情页**：整页重写为 680px 编辑式单列、零卡片零胶囊——去掉 48px 独立子顶栏，返回按钮（`detail-back`）与打开原帖进入内容顶部行；kicker 等宽标题区、纯文字分类、摘要、前置下载区（`DownloadRow` 分隔线行、ghost 下载按钮桌面与紧凑都在行右侧）、文本操作行、正文 `selectable`、媒体区（无外框 / 无 Badge，`download-album` ZIP 汇总行、`media-*` / `media-open-*` / `media-download-*`、`video-*`）、相关链接行；密码 / 错误态均为无卡片文本；`store.openViewer` 新增可选 `ViewerMeta`（`date` / `excerpt` / `content` / `sourceUrl`）供查看器信息面板使用。
- **查看器（暗房对齐 Luma）**：桌面抽屉宽 312px（`bg-viewer-panel #131316`、左细边框、padding 22）：等宽 kicker、21px 标题、来源 · 序号、正文 / 摘要、分隔线元信息行（类型 / 尺寸或时长 / 来源）、白底黑字 `plate`「下载当前媒体」、ghost「打开原帖」与快捷键提示；删除独立 72px 全宽缩略图条，改为舞台底部 58px 行内居中 44×34 圆角 6 缩略图（当前项 2px 白边、非当前 opacity 0.45）+ 右侧无底色缩放控件；顶部仅保留关闭 / 计数 / 信息 / 原帖 / 下载图标；移动端底部信息 sheet 改为**常驻**（19px 标题、元信息、2 行摘要、白底主按钮 + 原帖按钮，避让安全区），缩放条改为舞台内悬浮暗房小条；`fitZoom` / `chrome` 随 312 抽屉与新底栏同步。
- **WIT 页**：删除代码窗底部 50px 栏与突兀的电光蓝「复制完整协议」按钮（`wit-copy`），代码窗高度还原为 `codeHeight()+44`；仅保留 PageTop 顶部 `wit-copy-top`（桌面「复制完整协议」/ 移动「复制协议」），移动端首屏仍可直接复制完整 WIT 原文。
- **版本与文档**：版本号升至 `v0.6.1` / `build 13`；`README.md`、`DESIGN.md`、`CONTRIBUTING.md`、`website/index.html` 与 `CHANGELOG.md` 同步；`CONTRIBUTING.md` 补全 Issue 模板、分支命名、PR 模板、审阅清单与合并规则。

### 质量门禁

- `nsh check`、`nsh build`、`node scripts/sync-wit.mjs --check` 全部通过；`nsh test` **75 项**全通过（39 Rust 单测 + 3 Rust e2e + 33 TSX 测试）。更新并新增断言：Luma 58px 顶栏结构（品牌唯一、来源切换、搜索 / 下载 / 设置、来源点击回浏览并开筛选）、设置页无界面预览入口、查看器抽屉宽 312 与缩略图行高 ≤58、WIT 仅顶部复制入口且移动端首屏可达、`v0.6.1 · build 13` 版本行。
- 真实截图重采（真实 Windows 宿主 + 真实 `vitrine-native` 后端 + 示例插件 `fixture-site`）：`screenshots/luma/` 与 `website/assets/screenshots/luma/` 各 23 张（桌面 1360×900 浅 / 深色 13 张 + 紧凑 390×844 浅色 10 张）；删除旧 `mobile-viewer-info-light.png` 并以 `mobile-detail-lower-light.png` 替换计数，移动查看器为常驻信息 sheet。
- 限制说明：本机无 Android 真机 / 模拟器；紧凑布局与查看器仍由 Windows 宿主 390×844 渲染与无头测试验证。
## [v0.6.0] - 2027-01-02

**方案 A · 流光 Luma：彻底重做视觉与交互**（Issue #32），以冷白 / 石墨 / 电光蓝替代 v0.5.1「纸墨 Atelier」，新增完整 WIT 协议页并确保桌面 / 移动端都有复制入口，同时补齐 `CONTRIBUTING.md`。

### 变更

- **流光 Luma 主题令牌**：`theme/vitrine.json` 全量重写浅 / 深色语义色板——浅色冷白 `background #f4f4f6` / 石墨 `foreground #111113` / 电光蓝 `highlight` 与 `brass #2f6bff`，深色 `background #0e0e10` / `foreground #f4f4f6` / `highlight #6b93ff`；字体改为 `Manrope` 优先；圆角统一为控件 10px / 卡片 14px / 弹层 16px；新增 WIT 代码窗令牌（`code-bg #111113` / `code-bar` / `code-border` / `code-fg` / `code-line` / `code-comment` / `code-keyword` / `code-string` / `code-number`）与查看器暗色信息抽屉令牌（`viewer-panel*`）。
- **新导航壳层**：桌面宽窗为 68px 左侧极窄图标导轨 `DesktopRail`（浏览 / 来源 / 下载（带计数）/ WIT / 设置，底部状态与安装入口）+ 48px 单行 `TopNav`（单个 `nsh/base TitleBar`，品牌与路由上下文、搜索、更新提示、添加来源）；桌面窄窗仍只保留单顶栏且不出现 `top-nav`；移动端 `MobileDock` 改为 5 栏（浏览 / 来源 / 下载 / WIT / 设置，高 62，`bg-card/95`），保留原有 testID 与返回键顺序。
- **浏览页全出血瀑布流**：新增桌面大标题 `BrowseHead`（全部作品 / 当前分类 / 搜索）；工具条改为透明极简按钮，筛选激活态改用电光蓝 `bg-highlight`；`PostCard` 去掉白卡边框，改为圆角 12px 图片块 + 图片下方标题 / 日期 / 数量元信息，按 `MASONRY_RATIOS` 形成错落列高（桌面 5 列、紧凑 2–4 列）；`SkeletonGrid` 改为瀑布流骨架；`BrowseFilters` 选中态统一为电光蓝；`CompactHeader` 改为 22px 文字品牌。
- **查看器暗房升级**：桌面右侧新增 300px 暗色信息抽屉 `viewer-info`（默认展开，顶部信息按钮 `viewer-info-toggle` 可收起 / 展开，展示标题、序号 / 类型 / 尺寸、说明与电光蓝下载按钮），舞台下方新增 72px 暗色缩略图条 `viewer-thumbs`（`viewer-thumb-${i}`，当前项电光蓝边框，点击 `viewerJump` 跳转）；移动端默认收起，点信息按钮在底部展开圆角暗色抽屉；原有图片缩放、左右滑动、切图、视频与返回键行为保持不变。
- **WIT 协议页（新增）**：新增 `Route { name: "wit" }`、`WitPage` 与导航 / 设置入口 `settings-wit`；展示完整 `wit/site-plugin.wit`（340 行 / 14 records / 6 enums / 17 函数）：桌面为左侧接口索引 + 近黑代码窗（行号 `001`–`340`、语法高亮、目录 `scrollTo` 跳转、底部统计与包信息），移动端为 4 个统计块 + 换行目录 + **自适应高度代码窗（180–360px；390×844 下约 276px）**，固定宽度内容 + 横向滚动查看长行；**桌面与移动端均有两个复制入口**——PageTop 右上角 `wit-copy-top`（手机「复制协议」/ 桌面「复制完整协议」）与代码窗底部 `wit-copy`（电光蓝「复制完整协议」），均复制完整 WIT 原文并提示「完整 WIT 协议已复制」。移动端两个入口在首屏同时可见，修复此前移动端 WIT 页看不到复制入口的问题。新增 `scripts/sync-wit.mjs` 将 WIT 原文同步为 `src/wit-source.ts`（`WIT_SOURCE` / `WIT_LINE_COUNT`），CI `check` job 增加 `node scripts/sync-wit.mjs --check`。
- **其余页面同步 Luma**：设置页改为单列干净分组（最大宽度 820，`viewportWidth()` 扣除桌面导轨宽度），来源页 / 下载中心 / 详情页 / 组件总览 / `src/ui/` 控件与文案同步去 Atelier 化；`PageTop` 升级为 28px 大标题 + 更宽松留白；`src/ui/tokens.ts` 新增 `RAIL_WIDTH = 68`、`DOCK_HEIGHT = 62`，`src/ui/responsive.ts` 新增 `isWideDesktop()` 与 `viewportWidth()`。
- **贡献指南**：新增 `CONTRIBUTING.md`，覆盖环境准备、常用命令、仓库结构、WIT 协议变更流程与同步脚本、Luma 设计系统与验收要求、代码风格、Issue / 分支 / PR 流程、版本标签与发布密钥约束，并更新 `DESIGN.md` 为流光 Luma 设计规范。

### 质量门禁

- `nsh check`、`nsh build`、`node scripts/sync-wit.mjs --check` 全部通过；`nsh test` **75 项**全通过（39 项 Rust 单测 + 3 项 Rust e2e + 33 条 TSX 测试）。
- 新增覆盖：WIT 页桌面与移动端展示完整协议并复制（移动端首屏同时可见顶部与代码窗底部复制入口，断言底部按钮位于 Dock 上方、剪贴板等于 `WIT_SOURCE` 且返回键退回浏览页）；桌面查看器暗色信息抽屉、缩略图条与信息开关；原有 74 项测试（浏览瀑布流、查看器、下载、插件、设置、更新、移动端与窄窗）全部通过。
- 版本号升至 `v0.6.0` / `build 12`，`App.test.tsx` 与 `tests/mock-host.ts` 版本断言同步更新。
- 真实截图与文档：`screenshots/luma/` 与 `website/assets/screenshots/luma/` 共 23 张（真实 Windows 宿主渲染 + 真实 `vitrine-native` 后端 + 示例插件 `fixture-site`：桌面 1360×900 逻辑 / 2040×1350 物理 13 张浅深色，紧凑 390×844 逻辑 / 585×1266 物理 10 张浅色，含桌面 WIT 浅 / 深与移动 WIT 首屏双复制入口）；README、`DESIGN.md`、`CONTRIBUTING.md`、官网 `website/index.html` 与 `CHANGELOG.md` 同步至 v0.6.0 流光 Luma。
- 限制说明：本机无 Android 真机或模拟器，移动端仍由 Windows 宿主紧凑布局（390×844）与无头测试验证，真实机型待安装 APK 后复验。

## [v0.5.1] - 2027-01-02

**去胶囊化与桌面顶栏 / 标题栏融合**：按 v0.5.0 移动端真机反馈继续收敛界面噪音，让设置页与信息密集区更清爽，并把桌面两层顶栏合并为一行（Issue #30）。

### 变更

- **全局去胶囊化**：`src/ui/tokens.ts` 移除 `RADIUS.pill`，新增 `RADIUS.tag = rounded-[4px]`；`Badge` 从圆角胶囊改为 4px 小圆角扁平标签（无边框、弱底色、`font-medium`，中性 `bg-secondary text-muted-foreground`，状态色使用 `/10` 或 `/12` 弱底）；桌面顶栏、底部 Dock、浏览页计数徽标同步改为小圆角矩形；视频缓冲提示条（`VideoPlayer`）、查看器缩放浮条（`ViewerOverlay`）与媒体叠加说明（`GalleryPage`）改为小圆角矩形。仅保留开关轨道、滑块拇指 / 轨道、进度条、主播放圆钮与微小状态圆点等功能性圆形。
- **移动端设置页清爽化**：紧凑布局下 `Section` 从白色卡片改为扁平分组 + 底部分隔线（桌面仍为两栏卡片）；下载目录 / 复制路径 / 保存代理 / 打开组件总览 / 清理缓存 / 打开数据目录等次要操作统一改为无边框无底色的 ghost；运行诊断由两个状态胶囊改为纯文本 + 绿色圆形 check 图标；版本、build 与 NSH 从三枚胶囊合并为单行 muted 文本 `v0.5.1 · build 11 · NSH 0.12.0`（保留 `settings-version` 标识）；产品官网 / GitHub 仓库 / 插件规范文档 / 隐私说明四枚外链按钮改为 ghost 文字链接。
- **应用更新面板扁平化**：`UpdatePanel` 去掉外层灰底卡片与检查中 / 下载中 / 安装中 / 更新说明的多层嵌套卡片；阶段状态由 `Badge` 改为标题行内彩色文字（最新绿、错误红、检查 / 安装暖色、其余墨色）；「已签名」改为盾牌图标 + muted 文本；检查更新按钮改为 ghost；更新说明 Markdown 保留纯排版呈现。
- **桌面顶栏与标题栏融合**：删除独立 `src/components/AppTitleBar.tsx`，以 `nsh/base TitleBar` 作为唯一顶行（`app-title-bar`），内部单行包含应用图标、两行品牌块（`Vitrine` + 路由上下文 `titlebar-context`）、文字 Tab、搜索框、更新提示、下载 / 设置动作与「添加来源」按钮；`nsh.json` 的 `window.titleBar.height` 从 40 调到 48，`TOP_NAV_HEIGHT` 从 52 调到 48；桌面窄窗（紧凑布局）仅保留品牌与路由上下文，保证窗口可拖拽且不再出现两层标题栏。

### 质量门禁

- `nsh check`、`nsh build`、`nsh test` 全部通过：**74 项**（39 项 Rust 单测 + 3 项 Rust e2e + 32 条 TSX 测试）。
- 更新测试：桌面融合 TitleBar 与 `top-nav` 同行、高度 ≤50、品牌仅出现一次且随路由更新 `图集详情` / `浏览 · 示例站点`；桌面窄窗保留 `app-title-bar` 同时隐藏 `top-nav`；设置页版本单行 `v0.5.1 · build 11 · NSH 0.12.0` 断言。
- 真实后端 + `fixture-site` 插件重新采集 19 张验收截图至 `screenshots/atelier/` 与 `website/assets/screenshots/atelier/`（桌面 1360×900 浅 / 深色与紧凑 390×844 浅色，含新增 `mobile-settings-lower-light.png`）；README / DESIGN / CHANGELOG / 官网同步至 v0.5.1。
- 限制说明：Android 真机视频播放与移动端紧凑布局仍待安装 APK 复验；本轮移动端设置截图由 Windows 宿主紧凑布局（390×844）渲染，包含仅桌面宿主出现的自绘标题栏。

## [v0.5.0] - 2027-01-02

**纸墨 Atelier：从 Prism 收敛为内容优先的干净两端产品**，同时修复移动端视频播放链路、将 Android 打包迁移至 `ubuntu-latest`，并补齐文档、官网与验收截图（Issue #22–#28）。

### 变更

- **全新设计系统「纸墨 Atelier」（Issue #24）**：放弃 Prism 的雾白 + 钴蓝 + 橘红、Bento 磁贴与渐变装饰，改为暖中性纸面 + 单一墨色前景 + 低饱和铜色强调；`theme/vitrine.json` 全量重写浅 / 深色语义令牌（浅色 `background #f7f6f2` / `primary #1d1d1b` / `highlight #9a5b1b`，深色 `background #111110` / `primary #ece9e0` / `highlight #c98d58`），圆角收紧为控件 10px、卡片 14px、弹层 18px（胶囊仅用于状态标签与计数）；`src/ui/` 控件层（Button / Input / Feedback / Segmented / Select / Dialog / Slider / Switch / Toast）同步去除阴影、渐变与胶囊化。
- **导航与浏览页去 Dashboard 化（Issue #25）**：桌面顶栏收紧为 52px，Tab 改为无底文字 + 下划线激活；紧凑布局使用贴底全宽四项导航（浏览 / 来源 / 下载 / 设置），筛选入口移入浏览页工具条。浏览页移除 Bento 首屏、焦点图集、统计磁贴、继续浏览卡与渐变装饰，首屏直接进入工具栏 + 作品网格；工具条保留来源切换、筛选（激活时墨色填充带计数）、筛选摘要、结果数与刷新；网格为无阴影白卡（封面 1.4 比例、细边框、中性状态徽章）桌面 5 列、紧凑按宽 2–4 列；滚动加载更多仅在 `offsetY > 24` 且接近底部时触发，避免首屏自动续载。
- **详情、查看器与视频播放器重构（Issue #26）**：详情页改为文章式阅读（紧凑 48px 返回栏、overline + 日期 + 标题 + 分类标签 + 摘要、下载区前置、中性提示条内嵌 ZIP 下载按钮），媒体卡保留 16:9 与手机 contain 展示；查看器移除白色信息卡，改为暗色透明头部与半透明缩放浮条，保留防闪烁的 `ViewerImageStage` 与既有交互；`VideoPlayer` 重写为克制的暗色播放条、方形圆角次按钮与墨色 / 米白主播放圆钮。
- **来源、下载、设置与组件总览产品化（Issue #27）**：来源页改为单列最大 880 的安静列表与虚线「添加来源」入口，插件卡图标块中性化；下载中心移除三段彩色统计磁贴，桌面固定宽 Segmented + 右侧汇总文本「进行中 X · 已完成 Y · 共 Z」，任务卡进度 / 密码 / 路径块统一中性底；设置页去除彩色图标块，改为无底图标 + 半粗标题 + 分隔线，PathBox 与更新面板中性化，保留更新说明 Markdown 渲染；组件总览色板与文案同步 Atelier。

### 修复

- **移动端视频播放链路（Issue #23）**：`src/media-path.ts` 新增 `isRemoteHttpUrl` / `isStreamingVideoUrl` / `prefersRemotePlayback`，Android 的 HTTP(S) 视频默认以远端直连模式交给 NSH 原生 `<Video>`（支持重定向与 HLS），失败自动退回宿主 `content://` 缓存再退回 `file://`；远端模式不再先把整段视频下载到本地。播放器错误层新增「重试播放」与「在浏览器中打开」，HLS / DASH 额外提示桌面播放器可能不支持，`-1010` 文案补充可重试 / 浏览器 / 其他播放器建议。
- **宿主媒体处理加固**：Rust 侧扩展 `media_extension`（mkv / avi / ts / 3gp / mp3 / m4a / aac / ogg / wav 等）；新增 `is_streaming_manifest_url` 与 `sniff_media_extension`（按 PNG / JPEG / GIF / WEBP / WAVE / MP4 / MOV / WebM / FLV / OGG / MP3 / PDF / ZIP 魔数识别），`cache_media` 遇到 HLS / DASH 清单直接返回不支持而非当作普通文件缓存，下载结果扩展名为 `bin` 时按文件头（16 字节）嗅探真实扩展名，降低 Android ContentProvider MIME 判错概率。
- **筛选弹层高度自适应**：桌面筛选弹层内部滚动区由固定高度改为 `maxHeight`，条件较少时不再出现大段空白。

### 构建与 CI

- **Android 打包迁移至 `ubuntu-latest`（Issue #22）**：`.github/workflows/release.yml` 的 `package-android` 从 `windows-latest` 改为 `ubuntu-latest`；NDK 路径暴露、keystore 打包命令改为 `bash`（`$ANDROID_HOME/ndk/$ANDROID_NDK_VERSION`、`$ANDROID_KEYSTORE_FILE` / `$ANDROID_KEY_ALIAS`）；Cargo 与 NSH rustc 缓存键分别增加 `android-arm64-linux-x64` 与 `nsh-rustc-android-linux-x64-` 前缀，避免与旧 Windows 缓存混用。

### 质量门禁

- `nsh check`、`nsh build`、`nsh test` 全部通过：**74 项**（39 项 Rust 单测 + 3 项 Rust e2e + 32 条 TSX 测试，含版本 `v0.5.0` / `build 10` 断言与纸墨浏览页测试）。
- 新增 / 更新测试：浏览页无 Bento 统计 / 装饰磁贴 / 继续浏览卡且工具条高度 ≤60、首卡紧接工具条；视频 URL / Android 远端优先策略纯函数测试；Rust `streaming_manifests`、`media_sniffing` 单测。
- 真实后端 + `fixture-site` 插件重新采集 18 张验收截图至 `screenshots/atelier/`（桌面 1360×900 浅 / 深色与紧凑 390×844 浅色）；README / DESIGN / CHANGELOG / 官网同步至 v0.5.0。
- 限制说明：本机无 Android 真机或模拟器，移动端视频修复经过纯函数单测、宿主代码验证与桌面构建验证，真实机型播放待安装 APK 后复验；`ubuntu-latest` Android workflow 需在分支推送后由 GitHub Actions 实际运行验证。

## [v0.4.4] - 2027-01-01

**整体体验优化（v0.4.3 后续反馈）**：设置页更新说明改用 Markdown 渲染，修复移动端下载中心滚动异常与若干并发竞态，并统一收紧桌面 / 紧凑布局密度。本版同时聚合 v0.4.3 之后 Issue #18 的浏览筛选、图集大图与视频播放修复。

### 变更

- **设置页更新说明 Markdown 渲染**：`UpdatePanel` 的更新说明改用 `nsh/base` 的 `TextView` 渲染 GitHub Release Notes，支持标题、列表、强调、引用、行内代码、代码块与可点击外链；不再截断为纯文本，空说明保留默认文案。
- **全端布局更紧凑**：桌面顶栏 `68→56`、自绘标题栏 `40→36`、紧凑 Dock `64→56`；`PageTop`、按钮 / 输入框 / 分段控件高度与内边距整体收紧；浏览页 Bento 首屏 `380→300`、封面比例 `1.36→1.47` 且宽屏桌面网格升级为 5 列；详情页、下载中心、来源页、设置页、组件总览与 Dialog 的页边距、卡片内边距、字号与底部留白同步收紧；来源与设置最大内容宽度 `1180→1120`，底部 Dock 预留 `104→92`。

### 修复

- **移动端下载中心滚动异常**：`DownloadsPage` 原先在任务列表响应式块内创建 `Scroll`，每 500ms 轮询写入新任务快照都会重建 `Scroll` 并把滚动位置重置回顶部；现改为仅空态 / 列表态切换时挂载 `Scroll`，列表内容与统计仅在 `Scroll` 内部响应式更新；同时将进入页面时的 `pollDownloads(true)` 包在 `untracked` 中，消除轮询写入信号导致 effect 反复重入的循环。
- **解锁对话框竞态**：`submitUnlock` 在请求返回后校验对话框仍打开且仍为同一帖子，避免用户取消 / 关闭对话框后过期结果仍改写详情页；解锁中禁用取消按钮与重复提交。
- **插件管理并发与日志竞态**：插件启停 / 卸载的忙碌状态改为按插件 ID 记录，多个插件并发操作互不清除；插件日志加载增加令牌校验，切换或关闭日志对话框后过期响应不再覆盖当前内容。

### 质量门禁

- `nsh check`、`nsh test`（72 项：37 项 Rust 单测 + 3 项 Rust e2e + 32 条 TSX 测试）、`nsh build` 全部通过
- 新增 / 更新测试：更新说明 Markdown 渲染（原始标记不显示）、移动端下载中心在多轮轮询刷新后滚动位置保持稳定
- 真实后端渲染验收截图见 `screenshots/compact/`（桌面 1360×900 浏览 / 详情与 Markdown 预览，紧凑 390×844 浏览 / 详情 / 下载中心滚动位置）

**v0.4.3 反馈修复（Issue #18）**：修复来源 / 分类很多时筛选淹没画廊、图集大图闪烁、移动端视频播放失败与视频播放组件粗糙的问题，不改动插件协议。

### 修复

- **主视图筛选精简**：移除浏览页常驻的来源 / 分类 / 标签胶囊，桌面只在网格上方保留一条 `BrowseToolbar`（来源切换、钴蓝筛选与数量徽标、当前筛选胶囊或摘要、结果数、刷新）；紧凑布局无筛选时不再渲染任何筛选块，有筛选时仅显示一条可清除的胶囊行。
- **来源与分类按需展开**：桌面新增居中 `SourceOverlay`（来源切换，列表高度随来源数量收缩、超过上限纵向滚动）与 `FilterOverlay`（`max-w-[780px]` 圆角 28px，来源 / 分类 / 标签在固定高度 Scroll 内滚动，底部「清除筛选 / 查看结果」，点选不自动关闭以便连续组合）；紧凑布局筛选保持底部圆角弹层、选中自动收起，并统一去除 `showTestIds={false}` 以保留测试与可访问定位。
- **修复图集大图持续闪烁**：新增独立 `ViewerImageStage`，`<Image>` 只创建一次，加载尺寸写入与缩放 / 平移仅更新样式绑定（`fadeDuration={0}`），消除 `onLoad → 写入尺寸 → 响应式重建 → 再次 onLoad` 的循环；`onLoad` 仅在仍为当前图片且尺寸变化时写入。
- **修复 Android 视频读取失败**：`mediaFileUri` 在 Android 端优先使用 FilesProvider `content://<包名>.files/<编码路径>` 访问本地缓存（由 `appInfo().id` 推导包名），`VideoPlayer` 播放失败时自动回退一次 `file://`；`videoErrorText` 解析 `media error <what> (<extra>)` 格式并映射 -1004 读取 / 网络、-1007 损坏 / 封装、-1010 编码不支持、-110 超时等可读原因。
- **优化视频播放组件**：详情页视频卡按内容宽度自适应 16:9（桌面 `round(contentW × 9 / 16)`，200–480 高度限制），修复宽卡片大片黑色；播放器重做为暗色舞台，居中显示「正在准备视频…」/ 钴蓝圆形播放提示 / 「缓冲中…」/ 错误覆盖层与「重试播放」；控制条加深与分隔线、钴蓝主播放圆钮、等宽时间、`Slider tone="media"` 半透明轨道与白底蓝边滑块；新增 15 秒无进度超时兜底，播放失败可重建重试。

### 质量门禁

- `nsh check`、`nsh test`（71 项：37 项 Rust 单测 + 3 项 Rust e2e + 31 条 TSX 测试）、`nsh build` 全部通过
- 更新并新增 TSX 覆盖：大量来源 / 分类时主视图只保留一条工具条、来源切换弹层按需列出、筛选弹层桌面 / 紧凑交互、视频 16:9 比例、Android `content://` URI / `file://` 回退 / `media error <what> (<extra>)` 映射
- 真实后端 + `fixture-site` 插件渲染 10 张验收截图至 `screenshots/fixes/`（桌面 1360×900 浅 / 深色浏览、来源弹层、筛选弹层、视频详情、查看器；紧凑 390×844 浏览、筛选弹层、视频详情）；Android 真机仍不可用，移动端视频修复待安装 APK 后复验，详见 `DESIGN.md` §10

## [v0.4.3] - 2027-01-01

**方案 C · 棱镜 Prism 整体重设计（Issue #16）**：以雾白纸面、墨黑文字、电光钴蓝与橘红强调重做 Vitrine 的视觉、设计系统、导航与全部页面，并保持对现有插件协议的完整适配。

### 变更

- **设计系统重写**：`theme/vitrine.json` 全量替换为 Prism 语义色（浅色雾白 / 深色墨夜、钴蓝 `#2447ff` / `#3d5cff`、橘红 `#ff6a3d` / `#ff7a4f`、固定白板 `plate*` 与查看器暗房 `viewer*`），新增 `radius-sheet=28px`、`radius-card=24px`、`radius-pill=999px` 与中文字体栈；`src/ui/` 控件层全部重写为胶囊按钮、16px 圆角输入框、钴蓝 Switch、28px 圆角 Dialog 与紧凑 Toast；`DESIGN.md` 按 Prism 重写，包含语义令牌表、页面规范、逐屏动效清单、收尾检查与截图验收记录
- **导航重构**：桌面移除常驻左侧栏与抽屉，改为 `AppTitleBar` + `TopNav`（品牌、胶囊 Tab 浏览 / 来源、居中搜索胶囊、更新提示、下载角标、设置、钴蓝「安装插件」）；紧凑布局移除抽屉与菜单按钮，改为 `CompactHeader` + 白色浮动胶囊 `MobileDock`（浏览 / 来源 / 橘红筛选 / 下载 / 设置）；系统返回键顺序为查看器 → 解锁框 → 筛选弹层 → 详情 → 组件总览 → 其他页面 → 浏览页；删除 `src/pages/Sidebar.tsx` 与 `src/components/MenuButton.tsx`
- **浏览页**：桌面 7/5 Bento 首屏（焦点图集 + 钴蓝馆藏总数 / 橘红分类标签磁贴 + 继续浏览卡），紧凑布局为圆角 Hero + 蓝橙统计小卡；来源与分类改为可换行胶囊（section 仅作分组标题，标签默认桌面 8 / 触控 5 个预览并支持展开收起与保留选中项）；作品网格 1–4 列圆角白卡，前 12 张错峰淡入；紧凑筛选改为 28px 顶部圆角底部弹层，打开时自动收起 Dock
- **来源页**：白色圆角插件卡两列等宽排布，末尾为蓝→橘渐变「接入新来源」卡；权限摘要折叠 / 详情、启停、日志、卸载与安装预览 / 进度 / 检查失败对话框保留原逻辑与全部协议字段（文件名、apiVersion、sha256、tick、更新 / 降级与 `changes[]`）
- **详情 / 查看器**：详情页下载区前置为白色圆角卡 + 钴蓝 ZIP 条带 + 橘红解压密码 chip；媒体卡与「查看大图」白胶囊、密码帖锁卡、错误态同步换肤；查看器改为暗房底 + 固定白色圆角信息卡，紧凑头部与底部缩放条重排并修复窄屏信息卡遮挡按钮
- **下载中心 / 设置 / 组件总览**：下载中心新增钴蓝 / 白 / 橘红汇总磁贴与白色任务卡；设置页改为白色 `Surface` 卡片 + 钴蓝图标块的两列 Bento（紧凑单列、为 Dock 留白）；组件总览新增 Prism 当前主题色板与橘红 / 白板按钮变体
- **协议适配**：统计数只取 `page.total` 与 `category.count`，缺失时降级文案；`features.search / categories / password / downloads` 继续真实控制对应 UI；来源选择器完全由已启用插件动态生成，停用后立即消失；不引入任何协议外元数据

### 修复

- 修复紧凑布局下来源页插件卡在 390px 宽度下横向溢出（卡片补齐与内容等宽的明确宽度）
- 修复紧凑布局筛选底部弹层被浮动 Dock 遮挡、且 Scroll 在自适应高度弹层内塌陷为 0 的问题（打开弹层时隐藏 Dock，弹层列表使用明确高度）
- 修复紧凑布局查看器顶部信息卡在窄屏被下载 / 关闭按钮遮挡的问题（`min-w-0` 弹性收缩）

### 质量门禁

- `nsh check`、`nsh test`（70 项：37 项 Rust 单测 + 3 项 Rust e2e + 30 条 TSX 测试）、`nsh build` 全部通过
- TSX 测试更新为新导航断言，并新增「棱镜浏览：Bento 首屏统计、焦点图集与继续浏览」、筛选弹层收起 Dock 等覆盖
- 真实后端 + `fixture-site` 插件渲染 15 张验收截图至 `screenshots/prism/`（桌面 1360×900 浅 / 深色与紧凑 390×844 浅色）；Android 真机不可用，未做真机验证，详见 `DESIGN.md` §10

## [v0.4.2] - 2027-01-01

**插件管理与标签精简，插件安装提速**：降低移动端插件管理页与侧栏的信息密度，消除插件安装时重复读取、校验与传输。

### 变更

- **插件管理页精简**：插件卡默认只展示头像、名称、版本、ID · 作者、启停开关与状态、简介、已启用功能徽章、权限摘要行与安装信息；点击摘要行按需展开/收起权限详情，详情按整行分层展示数据请求域名（N）、媒体域名（N）、媒体 Referer、定时刷新与本地存储配额，长媒体域名列表不再在窄列中异常换行；安装确认对话框保留完整权限与「已请求功能」展示
- **手机插件页顶栏与安装入口**：`PageTop` 副标题改为「用 .wasm 插件添加画廊来源」，完整可读；安装入口改为带「安装」文字与图标的按钮，检查文件期间显示 loading
- **侧栏长标签选择优化**：标签行改用 44dp 触控高度（桌面 28pt / 13px），标签组默认仅显示前 5 项（桌面 8 项），超出时提供「展开其余 N 个」/「收起标签」全宽切换行并带 `expanded` 可访问状态；已选中的标签即使位于预览之外也保持可见
- **插件安装提速（宿主缓存 + 一次性 token）**：
  - `vitrine-native` 检查插件时只做一次大小检查、组件探针、清单校验与 SHA-256，把已校验清单、原始字节与一次性 `token` 缓存在 `HostCore.pending_install`；新增 `Plugins.installPending(token)`、`Plugins.discard(token)` 与 `Plugins.inspectBytes`（移动端字节直接移交宿主，避免重复拷贝）
  - 确认安装直接使用缓存写入并注册站点，不重复读取、校验、哈希；token 成功即消费，写入失败可同 token 重试，取消/关闭确认对话框立即释放缓存，失效 token 返回明确错误；旧 `install` / `installBytes` 命令保留兼容
  - 移除 160ms + 420ms 人为延时、分阶段状态机与完成态停留；安装中显示 `Spinner`、不确定进度条与 loading 按钮，完成立即关闭对话框并弹 toast，失败保留原错误提示

### 质量门禁

- `nsh check`、`nsh test`（69 项：37 项 Rust 单测 + 3 项 Rust e2e + 29 条 TSX 无头测试）通过；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过
- 新增 Rust e2e 覆盖待安装预览消费一次、源文件删除后仍可安装、写入失败同 token 重试与丢弃后失效；新增/更新 TSX 测试覆盖权限摘要折叠/展开、取消确认释放缓存、移动端只传一次字节并凭 token 安装、长标签组收起/展开与保留已选标签
- `README.md`、`DESIGN.md`、`PRIVACY.md`、`website/index.html` 同步至 v0.4.2
- 说明：Android 真机界面与安装体感无法在本机复验，需安装 v0.4.2 APK 后验证

## [v0.4.1] - 2027-01-01

**文档精简与 Release 资产规范**：移除 PRD 文档，统一发布资产命名并消除重复产物。

### 变更

- **移除 PRD 文档**：删除 `docs/PRD.md`，清理 README、官网与测试注释中的引用；插件规范保留在 `docs/plugin-spec.md`，验收对照保留在 README
- **Release 资产统一命名**：所有平台产物统一为 `Vitrine-<版本>-<平台>-<架构>[-角色].<扩展名>`：
  - `Vitrine-<版本>-windows-x86_64.zip`：便携包，同时作为 Windows 应用内更新归档（不再重复上传 `Vitrine.zip`）
  - `Vitrine-<版本>-windows-x86_64-setup.exe`：Windows 安装器
  - `Vitrine-<版本>-windows-x86_64.msix`：自签名 MSIX 安装包
  - `Vitrine-<版本>-android-aarch64.apk`：Android arm64 安装包，同时作为 Android 应用内更新归档（不再重复上传 `Vitrine.apk`）
  - `Vitrine-<版本>-bundle.map`：单一 JS source map（原 Windows/Android 两份内容相同的 map 合并）
  - `Vitrine-msix-sign.cer`、`latest.json`、`latest.json.sig` 保持稳定文件名
- **官网下载适配**：下载按钮默认指向 Releases 页，页面加载时通过 GitHub Releases API 解析最新版本的版本化资产地址；API 不可用时回退到 Releases 页
- **打包流水线**：`release.yml` 在 Windows 打包后校验并重命名安装器、MSIX 与 source map，Android 打包只上传带版本号的 APK，更新清单继续用带版本号的 zip / apk 生成并签名

### 质量门禁

- `nsh check`、`nsh test`（66 项）通过；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过
- `README.md`、`DESIGN.md`、`PRIVACY.md`、`website/index.html` 同步至 v0.4.1；仓库不再包含 `docs/PRD.md`
- 发布 v0.4.1 验证新资产命名、`latest.json` 归档地址与官网下载解析

## [v0.4.0] - 2027-01-01

**移动端体验与交付打磨**：Android 视频播放修复、灯箱原生级跟手缩放、下载中心任务管理、移动端全面重设计，以及自签名 MSIX 交付。

### 新增

- **MSIX 自签名证书签名**：生成 Subject 为 `CN=Vitrine` 的自签名代码签名证书并配置到 `WINDOWS_CERT_PFX_BASE64` / `WINDOWS_CERT_PASSWORD` Secrets；Windows 发布流水线强制用该证书签名 `Vitrine.msix` 并校验签名主体，缺失证书时直接失败，不再产出未签名 MSIX。仓库与 Release 附带公开证书 `keys/vitrine-msix-sign.cer` / `Vitrine-msix-sign.cer`，新增 `scripts/install-msix-cert.ps1` 与 README/官网信任安装说明
- **下载中心任务管理**：`vitrine-native` 新增 `pause` / `remove` / `clearFinished` 命令；界面支持「全部 / 进行中 / 已完成 / 未完成」筛选、汇总计数、暂停与继续、取消、重试、复制路径与解压密码、移除记录、删除已完成文件（二次确认）与批量清理已结束记录（保留本地文件）；进行中任务优先排序

### 修复

- **Android 视频播放失败 `media error -2147483648`**：根因是 Android 宿主 `VideoBox` 对无 scheme 的本地缓存绝对路径调用 `MediaPlayer.setDataSource(String)` 解析失败；新增 `src/media-path.ts`，Android 端把非 scheme 的本地路径逐段编码并转为 `file://` URI 后再交给播放器，桌面端保持路径不变。播放错误覆盖层改为中文友好提示（区分解码失败、网络/文件不可读、格式不支持），并提供更大的触控重试按钮
- **灯箱切图卡顿与缩放不跟手**：Android 两指手势改为原生 `pinch` 属性绑定 `createAnimatedValue` 的连续缩放值直接驱动画面，释放时才提交目标缩放；滚轮/触控板缩放按指针位置锚定，双击触屏按触点放大/还原；切换图片时沿用尺寸缓存与上一张尺寸避免布局跳变与白屏，并预热相邻图片；紧凑布局底栏只保留缩放条，隐藏非必要返回按钮并让出安全区

### 变更

- **移动端体验全面打磨**：抽屉面板修正到左侧且避让安全区；触控控件统一加大到 44–52dp、输入框 16px 防系统放大；浏览页、详情页、插件页、设置页、下载中心、更新面板重新排版——单列卡片、下载按钮全宽、详情页图集下载区保持前置、密码行独立底板、标题与正文层级更清晰；桌面端保持原有紧凑布局不变

### 质量门禁

- `nsh check`、`nsh test`（66 项：37 项 Rust 单测 + 2 项 Rust e2e + 27 条 TSX 无头测试）全部通过；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过
- `docs/PRD.md` 新增 §19，`README.md`、`DESIGN.md`、`PRIVACY.md`、产品官网同步至 v0.4.0
- 说明：Android 真机不可用，视频 `file://` 路径转换、下载管理状态机由单测与无头测试覆盖；Android 真机触控缩放与视频播放需在真机安装 APK 后复验

## [v0.3.1] - 2027-01-01

**发布体验修补**：修复加载动画静止与真机截图黑边，Release Notes 与更新清单只输出当前版本说明，并拆分、加速 CI。

### 修复

- **加载动画静止**：`Spinner`、`Skeleton`、不确定态 `ProgressBar` 与更新检查图标改用 NSH 原生 `createMotion`（`spin` 无限旋转、`glow` 呼吸脉冲），由 NSH 运行时驱动并自动尊重系统“减少动态效果”；`Button` 的 `loading` 状态直接复用 `Spinner`，插件安装「安装插件…」、更新检查与加载占位都有持续动效。移除 NSH 中不生效的 `animate-spin` / `animate-pulse` 类
- **真机截图左右/底部黑边**：裁剪 v0.3.0 Windows 打包版窗口抓取带出的左、右、下各 11px 纯黑边（1882×1183 → 1860×1172 有效客户区），同步替换 `screenshots/` 与 `website/assets/screenshots/` 中的副本并修正文档尺寸说明
- **Release Notes 只含当前版本**：发布流水线用 `actions/github-script@v9` 从 `CHANGELOG.md` 只提取当前 tag 对应版本章节写入 `release-notes.md`；GitHub Release 正文与 `latest.json` 的 `notes` 共用该文件，找不到当前版本章节时直接失败

### 变更

- **CI 合理拆分**：`.github/workflows/ci.yml` 只保留 `check` 与 `test`（PR / main，文档、官网、截图改动不触发）；新增 `.github/workflows/release.yml` 承担 tag 的 `package-windows` / `package-android` / `release`，并支持 `workflow_dispatch` 手动触发打包验证
- **CI 提速与 Action 更新**：
  - `nsh test` 与打包 job 用 `actions/cache@v6` 缓存 NSH 0.12 真正的 rustc 内容寻址缓存 `~/.nsh/cache/rustc`（替换此前无效的 `target/runner`、`.nsh/rust/.built` 路径），测试、Windows 打包、Android 打包各自独立键并保留 restore key，发布打包可复用自身缓存
  - Windows 打包一次 `nsh package --target windows --format msix` 同时产出便携 zip、安装器、带版本号更新归档与 MSIX
  - Android SDK 改用 `android-actions/setup-android@v4`，证书/keystore 解码改用 `timheuer/base64-to-file@v2`，Release 发布改用 `softprops/action-gh-release@v3`，发布说明提取使用 `actions/github-script@v9`；全部 action 保持最新主版本，移除手写长脚本

### 质量门禁

- `nsh check`、`nsh test`（63 项：36 项 Rust 单测 + 2 项 Rust e2e + 25 条 TSX 无头测试）全部通过；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过
- `docs/PRD.md` 新增 §18，`README.md`、`DESIGN.md`、`PRIVACY.md`、产品官网同步至 v0.3.1
- CI 拆分与缓存优化在 v0.3.1 tag 发布 run 中验证：Release 正文与 `latest.json` 的 `notes` 仅含 v0.3.1 章节

## [v0.3.0] - 2027-01-01

**产品化版本**：修复 Android 分类加载崩溃，补齐桌面自绘标题栏、图集下载区前移、安装过渡动画、应用内自更新、MSIX 打包、产品官网与签名发布流水线。

### 修复

- **Android 启动分类加载 panic**：根因是 `reqwest` 默认的 `rustls-platform-verifier` 在 Android 上需要 JNI/Dalvik 初始化，而 NSH Android 宿主未提供该初始化，导致请求线程 panic（界面显示「后台任务失败：task 6 panicked with message "event loop thread panicked"」）。`ext/vitrine-native` 新增 `webpki-roots` 直接依赖，`HttpEngine` 改为显式预配置 rustls client：内置 Mozilla 根证书、固定 ring 加密提供者、设置 `h2` / `http/1.1` ALPN，不再依赖平台证书校验器；User-Agent 改为 `Vitrine/<version> (+https://github.com/tiramission/vitrine)`。新增单测校验三种 TLS profile 的 client 构建与 ALPN 配置
- **桌面端不再使用系统原生标题栏**：`nsh.json` 设置 `window.titleBar.style = "hidden"`（高 40）；新增 `AppTitleBar`，基于 NSH `TitleBar` 实现拖拽、双击最大化与系统按钮避让，显示应用图标、当前路由上下文（浏览/站点名/图集详情/下载中心/插件管理/设置/组件总览）与版本徽标
- **图集帖自带下载链接前移**：详情页在标题、元信息与摘要之后立即展示「图集下载（N）」区块（直链/非直链、解压密码与一键复制），正文、媒体与相关链接排在其后

### 新增

- **应用内自更新**
  - `nsh.json` 配置 `updater.github = tiramission/vitrine` 与 Ed25519 公钥（`keys/update.pub`）；私钥不入库，保存为 GitHub Secret `UPDATE_SECRET`
  - `src/update.ts` 单一状态机：`idle → checking → available → downloading → ready → installing / latest / error`；启动静默检查一次（失败不打扰），支持手动检查、带进度与字节数的下载、桌面「立即安装并重启」/「退出时安装」、Android 下载 APK 后拉起系统安装器并提示、失败重试与中文错误映射
  - 设置页「关于与更新」面板：版本/build/NSH 版本信息、更新状态徽章、更新说明、进度条、操作按钮；侧栏底部在发现新版本时出现 `sidebar-update` 提示；官网、仓库、插件规范与隐私政策入口
  - CI 发布流水线在 tag 构建后运行 `nsh update-manifest` 生成并签名 `latest.json` / `latest.json.sig`，连同各平台带版本号归档与安装包一起上传 GitHub Release
- **Android 发布签名与自更新**：CI 通过 GitHub Secrets `ANDROID_KEYSTORE_BASE64` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS` 使用固定发布密钥签名 APK（未配置时回退 debug key 并提示），保证应用内自更新可覆盖安装；本仓库的 v0.3.0 起使用项目发布密钥
- **MSIX 打包**：Windows 打包额外执行 `nsh package --target windows --format msix` 产出 `Vitrine.msix`；配置 `WINDOWS_CERT_PFX_BASE64` / `WINDOWS_CERT_PASSWORD` 时自动签名，未配置时产出未签名 MSIX 供 Microsoft Store 提交或后续签名
- **产品官网与 Pages**：新增 `website/` 单页官网（产品定位、特性、16 张界面截图与筛选/放大、Windows/Android 下载、插件开发规范示例、自更新与隐私、响应式导航）与 `.github/workflows/pages.yml`（`actions/configure-pages@v6`、`upload-pages-artifact@v5`、`deploy-pages@v5`），部署到 GitHub Pages
- **产品化文档**：新增 [`PRIVACY.md`](PRIVACY.md)、更新 `DESIGN.md` 动效清单与 `docs/PRD.md` v0.3.0 产品化章节、README 与更新日志
- **交互细节打磨**：移动端侧栏抽屉滑入/淡入动效；插件安装对话框「校验 → 写入 → 完成」分阶段进度面板、完成徽标弹入与完成态页脚；设置页关于区重排；下载区在详情页前移

### 质量门禁

- `nsh check`、`nsh test`（63 项：36 项 Rust 单测 + 2 项 Rust 端到端验收 + 25 条 TSX 无头测试，含桌面标题栏、更新全流程、移动端更新与安装过渡态用例）全部通过
- Rust：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 全部通过
- Android TLS 修复与发布签名由 CI `package-android` 在 `v*` 标签构建验证；Windows 安装包、MSIX、Android APK、签名更新清单由 `release` job 汇总发布
- **真机验收**：用 CI 产出的 v0.3.0 Windows 打包版在 Windows 真机运行（1882×1183），截取带自绘标题栏的空画廊与 fixture 浏览页（`screenshots/00-empty-light-v030.png`、`screenshots/01-browse-light-v030.png`），确认隐藏原生标题栏后拖拽区、路由上下文（浏览 · 示例画廊（Fixture））、右侧版本标识与系统窗口按钮避让均正常

## [v0.2.0] - 2027-01-01

**移动端适配（先支持 Android）+ CI 提速**。桌面界面与交互保持原样，同一套 TSX 代码在手机上获得完整的看图、看视频、下载图集体验。

### 新增

- **移动端 / 紧凑布局（Android）**
  - `src/ui/responsive.ts`：`isDesktop()/isTouch()/isCompact()`（断点 760）、`isPhone()`、`safeInsets()/safeTop()/safeBottom()`、`pick()`；桌面 / 窄窗 / 触控能力区分处理
  - 壳层：紧凑布局侧栏收进左侧抽屉（宽 `min(300, 84% 屏宽)`、scrim 点击收起、导航自动收起），各页顶栏出现菜单按钮（新增 Lucide `menu` 图标与 `MenuButton`，覆盖页用 `page-menu-button` 与常驻浏览页区分）
  - Android 系统返回键（`BackHandler`）：灯箱 → 解锁框 → 抽屉 → 详情 → 组件总览 → 其他页面 → 交还系统
  - 安全区避让：顶栏、列表底部、抽屉、灯箱工具条与缩放条、toast 均按 `safeArea()` 内边距布局
  - 触控控件：`Button`/`IconButton`/输入框/下拉/分段/Switch/列表行/对话框/Toast 的触控尺寸与紧凑布局；对话框自适应宽度并限高滚动、按钮可换行
  - 灯箱触控手势：双指捏合缩放（1×–4×）、双击放大到 fit × 2.2、放大后拖动平移、左右滑动切换；隐藏左右箭头，缩放控件移到底部缩放条（`viewer-zoom-bar`）；触控提示文案
  - 插件安装：移动端走系统文档选择器 `Picker.pickFiles`（`multiple: false`、`maxSize: 32 MiB`、仅 `.wasm`），读取字节后经 `Plugins.inspectBytes(name, bytes)` → `Plugins.installBytes(name, bytes)` 检查并安装；超过上限不读入内存；取消无副作用。Rust nshm 新增 `inspect_plugin_bytes` / `install_plugin_bytes`（桌面路径复用同一实现）
  - 下载与设置：触控端以“复制下载目录 / 复制数据目录”替代打开文件夹动作（下载中心隐藏“打开所在文件夹 / 打开下载目录”）；Android 上 `open_folder` 返回明确错误，默认下载目录为 `<数据目录>/downloads`
  - `nsh.json` 增加 `android` 配置：`minSdk: 26`、`targetSdk: 36`、`usesCleartextTraffic: true`；版本号升至 `0.2.0`（build 2）
- **CI 优化（`.github/workflows/ci.yml`）**
  - 单 job 串行改为 `check`（fmt/clippy/`nsh check`/`nsh build`）、`test`（`nsh test`，删除重复的独立 `cargo test`）、`package-windows`、`package-android` 四个并行 job；`release` 汇总两端产物（Windows + Android APK / 符号表）
  - `CARGO_PROFILE_RUNNER_LTO=thin`、`CARGO_PROFILE_RUNNER_CODEGEN_UNITS=16` 覆盖 nsh runner 的 fat LTO 单 codegen 单元配置，显著缩短发布 runner 编译
  - `actions/cache` 以 Rust 输入为键缓存 `target/runner` 与 `.nsh/rust/.built`（TSX 变更不失效）；`Swatinem/rust-cache` 缓存 `vitrine-native`
  - 新增 `package-android` job：`native-shell/setup-nsh@v1` 安装 NSH 与 `android, android-link-kit` 组件，Temurin JDK 17、`windows-latest` 预装 Android SDK + `sdkmanager` 安装 `platforms;android-36`、`build-tools;36.0.0`、`ndk;27.2.12479018`、Rust `aarch64-linux-android`，产出 `Vitrine.apk`
  - 全部 action 升级到最新主版本：`actions/checkout@v7`、`actions/cache@v6`、`actions/upload-artifact@v7`、`actions/download-artifact@v8`、`actions/setup-java@v6`、`native-shell/setup-nsh@v1`（Windows 并用 `dtolnay/rust-toolchain@stable`、`Swatinem/rust-cache@v2`）

### 修复

- 无头测试默认平台改为显式 `platform: "windows"`：NSH 0.12 无头默认平台是 `ios`，会让现有桌面用例误入触控分支
- 移动端插件安装测试改用测试引擎的 `onPick` 回答 `Picker.pickFiles`，不再伪造 `nsh` 运行时模块；`Plugins.inspectBytes/installBytes` 测试替身兼容跨 QuickJS 边界按 JSON 传递的字节参数
- 覆盖页（详情/设置/下载等）与底层常驻浏览页各自渲染的菜单按钮使用不同 `testID`，避免无头测试选择器歧义

### 质量门禁

- `nsh check`、`nsh build`、`nsh test`（58 项：35 项 Rust 单测 + 2 项 Rust 端到端验收 + 21 条 TSX 无头测试，其中 5 条为移动端/窄窗用例）全部通过
- Rust：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test` 全部通过
- Android APK 由 CI `package-android` 构建并在 `v*` 标签随 Release 发布（本机未安装 Android SDK/NDK，未做本地真机验证）

## [v0.1.0] - 2026-12-31

首个公开版本：**Vitrine（橱窗）**——不内置任何站点的 WASM 插件画廊。装一个 `.wasm` 插件，就多一个站点；看图、看视频、下载图集。

### 新增

- **插件规范 v1**（`vitrine:site/site-plugin@1.0.0`，world `site-plugin`）：[`wit/site-plugin.wit`](wit/site-plugin.wit) + [`docs/plugin-spec.md`](docs/plugin-spec.md)
  - 导出：`manifest` / `categories` / `list-posts` / `detail` / `unlock` / `resolve-download` / `tick` / `on-enable` / `on-disable`
  - 宿主导入：`fetch`（白名单 + 逐跳校验）、`gate`、`kv-*`（16 MiB 配额）、`now-ms`、`log`
  - 图集帖可携带 `downloads`：直链或需 `resolve-download` 解析的非直链，以及**解压密码**（`password`，解析结果可覆盖）；密码在详情页、下载中心、完成 toast 中展示并可一键复制
- **Rust 宿主内核** [`ext/vitrine-native`](ext/vitrine-native)（nshm，Wasmtime Component Model）
  - 插件安装/清单校验/启停/更新（权限差异确认、降级确认）/卸载（清理插件目录、KV、缓存、未完成任务）/日志（最近 500 条）
  - 串行调用队列、`tick` 调度与指数退避、30 s 墙钟超时、256 MiB 内存上限；trap/死循环隔离，下次调用重建实例
  - `default` / `browser` / `raw` TLS profile、系统/直连/自定义代理、超时与大小限制、`media-referer`
  - 媒体缓存（磁盘 LRU + 内存）与上限淘汰；下载队列（并发 1–4）、失败自动重试（指数退避）、ZIP 流式打包、文件名清洗与重名 ` (2)` 追加、任务状态落盘可恢复
  - KV 与设置原子写；`VITRINE_DATA_DIR` 可覆盖数据目录（便携运行、测试种子、截图验收）
- **TSX 界面**（NSH 0.12.0，TSX 优先）
  - 空画廊引导、侧栏站点与分类树、帖子卡片网格（游标分页去重、搜索防抖与竞态保护、滚动位置保持）
  - 帖子详情：正文、媒体区、下载项（直链/解析、解压密码展示与复制）、相关链接、来源外链
  - 图片灯箱（适应/1:1/缩放、上一张下一张、键盘与 Esc）、视频播放器（播放/暂停、进度、时长、音量）、密码帖解锁对话框
  - 下载中心（进度、速度、取消/重试/打开所在文件夹）、插件管理（权限摘要、启用开关、日志、卸载确认）、设置（下载目录、并发数、代理、缓存上限与清理、主题、诊断、关于）与组件总览
  - 遵循 NSH Design Guides：`theme/vitrine.json` 语义主题令牌、`src/ui/` 控件层、Lucide 图标、浅/深色主题、动效令牌与减少动态效果支持，见 [`DESIGN.md`](DESIGN.md)
- **示例 fixture 插件与站点**：`examples/fixture-plugin`（Rust + WIT 实现，构建产物在 `examples/dist/*.wasm`）与 `examples/fixture-site`（14 帖、6 分类、密码帖、视频、直链/非直链下载与解压密码），以及 8 个用于校验拒绝/隔离的坏插件样例
- **Windows 打包**：`nsh package --target windows` 产出 `.nsh/out/Vitrine/` 便携目录、`Vitrine.zip` 便携包与 `Vitrine-setup.exe` 安装包（均未签名），随 `Vitrine-windows.map` 发布于 GitHub Release v0.1.0
- **CI**：`.github/workflows/ci.yml`（Windows：Rust fmt/clippy/test、`nsh check`/`build`/`test`、打包并上传产物；打 `v*` 标签自动创建 Release）

### 修复（本版本内打磨）

- 灯箱遮罩由半透明改为不透明 `scrim`（浅 `#0c0a08` / 深 `#070605`），消除底页透出
- 视频时长与进度：NSH `Video` 的 `onLoad`/`onProgress` 以秒为单位，`VideoPlayer` 统一换算为毫秒；原生尚未报告时长时回退插件清单的 `durationMs`，真机显示由 `0:00 / 0:00` 修复为 `0:02`
- 补齐 `src/ui/` 控件的 `If` 守卫与 `testID` 透传，消除 NSH 无头测试的 "child is not an element" 与信号写入告警
- `AppInfo`（版本、仓库地址、数据目录）改为信号读取，修复设置页/侧栏在测试与启动竞态下显示 `[object Promise]` 的问题
- 下载完成 toast 文本包含解压密码并提供“复制密码”操作；设置保存失败提示错误并保留旧值

### 质量门禁

- `nsh check`、`nsh build`、`nsh test`（53 项：35 项 Rust 单测 + 2 项 Rust 端到端验收 + 16 条 TSX 无头测试）全部通过
- Rust：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test` 全部通过
- 真机验收（Windows 宿主 1860×1170）：浅/深色截图 16 张（`screenshots/`）；真实下载校验——图集 ZIP（3 图 + 1 视频，逐项 SHA-256 与源文件一致）、单图、解析后的 `额外图集.zip`（7 张图，CRC 校验通过）与解压密码展示

