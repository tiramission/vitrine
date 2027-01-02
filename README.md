# Vitrine

![CI](https://github.com/tiramission/vitrine/actions/workflows/ci.yml/badge.svg)

> 不内置任何站点的自定义站点画廊：装一个 WASM 插件，就多一个站点。看图、看视频、下载图集。

**Vitrine（橱窗）** 是一个基于 [NSH（Native Shell）](https://nsh.dev) 0.12.0 的 Windows 桌面 / Android 画廊应用，**TSX 优先**；WASM 插件宿主、网络、下载、存储等系统能力在 Rust nshm（`ext/vitrine-native`）里。应用本体是空的——所有站点能力都来自用户安装的 WebAssembly Component 插件（`.wasm`）。

- 仓库：<https://github.com/tiramission/vitrine>
- 产品官网：<https://tiramission.github.io/vitrine/>
- 最新版本：v0.6.2（见 [Releases](https://github.com/tiramission/vitrine/releases/tag/v0.6.2)）
- 本版亮点：**设置页按原型精简 + 图集直达查看器**（Issue #36）：桌面设置页收敛为外观 / 下载与存储 / 关于三组，移动端四行列表，代理、并发、缓存清理、诊断与协议外链收进「高级设置」对话框；点击图集直接进入查看器，移出独立详情页，正文全文 / 图集 ZIP / 直链与网盘下载项 / 解压密码 / 相关链接收进「更多」对话框；详见 [CHANGELOG](CHANGELOG.md) 与 [DESIGN.md](DESIGN.md)
- 文档：[插件规范](docs/plugin-spec.md) · [插件契约 WIT](wit/site-plugin.wit) · [设计系统](DESIGN.md) · [参与贡献](CONTRIBUTING.md) · [隐私政策](PRIVACY.md) · [更新日志](CHANGELOG.md)

## 特性

- **空壳画廊**：首次启动只有一扇干净的空橱窗，没有任何内置站点、爬虫规则或内容源。
- **插件即站点**：从本地选择 `.wasm`，先看清单（名称、版本、作者、权限：可访问主机、媒体主机、后台频率、16 MiB 存储配额、特性）再确认安装；同 id 更新走更新流程（权限扩大/降级需确认），停用即时生效，卸载清理插件目录、KV、缓存与未完成任务。**v0.4.2** 安装确认后直接复用检查阶段缓存的字节与清单（一次性 token 写入），取消确认即释放缓存，安装完成立即收起对话框并提示；**v0.5.0** 来源页收敛为单列安静列表与虚线「添加来源」入口，插件卡图标中性化，权限摘要默认折叠、启停 / 日志 / 卸载保持可用。
- **浏览（流光 Luma）**：桌面宽窗为 68px 半透明图标导轨（36px logo、46×46 圆角 13 导航：浏览 / 来源 / 下载（计数）/ WIT / 设置、底部 40×40 深色加号）+ 58px 单行顶栏（来源状态点与名称 `top-source`、右侧 252×34 浅灰填充搜索框、更新提示、下载 / 设置图标；品牌不再重复出现在顶栏），桌面窄窗仅保留 40px 空白拖拽条；紧凑布局为 22px 文字品牌头 + 搜索 + 全出血瀑布流 + 底部 64px 5 栏 Dock。浏览页首屏为大标题 + 极简透明工具条 + 全出血瀑布流，无 Bento / 统计磁贴 / 焦点图集 / 继续浏览卡；`browse-toolbar` 保留来源切换、筛选（激活电光蓝填充带数量）、摘要、结果数与刷新；来源与筛选都在弹层内滚动，筛选保留来源 / 分类 / 标签组合、清除与「查看结果」，紧凑底部弹层选中自动收起；作品卡为圆角 12px 错落图片块 + 图片下方标题 / 日期 / 数量元信息，桌面 5 列、紧凑 2–4 列，游标分页自动加载并去重，320ms 防抖搜索与竞态保护；从详情返回保留滚动位置、已加载页与筛选。
- **来源 / 下载 / 设置（680px 无卡片单列）**：来源页为分隔线行式插件列表（灰底首字母图标、标题 + 等宽版本、meta、描述、功能文字行、权限摘要与行内展开、安装信息 + ghost 日志 / 卸载、右侧开关与状态；`plugin-*` testID 全保留），空态为无白卡 `EmptyState plain`，添加来源为虚线行；下载页为分隔线任务行（52×40 缩略块、细进度条、密码 / 错误 / 路径无底色行、ghost 操作），保留暂停 / 继续 / 取消 / 重试 / 删除文件 / 清理记录与滚动稳定；**v0.6.2** 设置页按原型收敛：桌面三组（外观：主题 / 图片圆角；下载与存储：保存位置 / 缓存上限；关于：Vitrine 版本行 + 克制的检查更新与高级设置入口），移动端四行列表（外观 / 下载位置 / 缓存 / 关于 Vitrine），代理、并发、缓存清理、诊断与协议外链统一收进「高级设置」对话框；版本单行 `v0.6.2 · NSH 0.12.0`。
- **图集直达查看器与「更多」**：**v0.6.2** 移除独立图集详情页（`DetailPage`）；点击作品卡直接打开查看器，密码帖解锁成功后同样直达查看器；加载中显示轻量浮层，无媒体 / 加载失败用轻量对话框提示并可重试或返回。完整正文、附加下载项（直链 / 网盘解析）、解压密码复制与相关链接收进「更多」对话框，当前媒体下载保留为查看器主按钮；图集 ZIP 汇总下载仍在「更多」内。
- **查看器（暗房对齐 Luma）**：`#0a0a0c` 暗房 + 54px（紧凑 48px）顶栏（关闭 / 计数；桌面右侧下载当前 / 原帖 / 更多，移动端仅更多）；桌面常驻 312px 暗色信息面板（kicker、21px 标题、来源 · 序号、摘要 / 正文、分类标签、类型 / 像素或时长 / 来源元信息、白底黑字 `plate` 主按钮 + 原帖，无开关），缩略图收进舞台底部 58px 行内（44×34 圆角 6、当前项 2px 白边、非当前 45% 透明度）+ 右侧无底色缩放控件；移动端底部常驻暗色信息 sheet（标题、来源 / 日期 / 计数、2 行摘要、白底主按钮 + 原帖），图片时舞台内悬浮暗房缩放条；支持双指捏合 1–4×、双击放大、放大拖动、左右滑动切图、滚轮与快捷键；视频播放器与 Android 远端直连优先 / 回退链路保持；密码帖保留密文输入、错误保留输入与回车提交。
- **WIT 协议页**：展示完整 `wit/site-plugin.wit`（340 行 / 14 records / 6 enums / 17 函数）。唯一复制入口为 `PageTop` 右上角 `wit-copy-top`（桌面「复制完整协议」/ 移动「复制协议」，移动端首屏可达），代码窗底部不再有额外的电光蓝按钮；桌面为左侧接口索引 + 近黑代码窗（行号 `001`–`340`、语法高亮、目录点击滚动跳转、包信息与统计）；移动端为 4 个统计块 + 换行目录 + 自适应高度代码窗（固定宽度内容 + 横向滚动查看长行）；`scripts/sync-wit.mjs` 负责把 WIT 原文同步为 `src/wit-source.ts`，CI 校验同步。- **下载**：单张媒体（`<标题>_<序号>.<扩展名>`）、整帖图集（ZIP，失败项自动重试 2 次）、附加下载项（直链或 `resolve-download` 解析的非直链）；**图集帖的解压密码**在下载项旁、下载中心任务行与完成 toast 中展示并可一键复制；下载中心支持按状态筛选（全部/进行中/已完成/未完成）、暂停/继续、取消、重试、删除已完成文件、移除记录、批量清理已结束记录（保留本地文件）、复制路径与解压密码，桌面端可打开所在文件夹（v0.4.0）；**v0.5.0 移除彩色统计磁贴**，改为固定宽筛选分段 + 汇总文本「进行中 X · 已完成 Y · 共 Z」与中性任务卡；任务滚动位置在 500ms 轮询刷新后保持稳定（v0.4.4）；目录 `<下载目录>/<插件名>/<帖子标题>/`，重名自动追加 ` (2)`；并发 1–4 可调。
- **隔离与诊断**：插件调用串行队列 + 墙钟超时 + 内存上限，trap/死循环销毁重建，不影响主程序与其他插件；每个插件保留最近 500 条日志，可复制/清空。
- **设置（v0.6.2 极简三组 + 高级设置对话框）**：桌面主页面仅保留外观（主题分段 / 图片圆角 14 px）、下载与存储（保存位置 / 缓存上限）、关于（Vitrine 版本行 + 检查更新）；移动端四行列表（外观 / 下载位置 / 缓存清理 / 关于 Vitrine）；下载并发数、媒体缓存清理、代理（跟随系统/直连/自定义 HTTP·SOCKS5，对插件请求、媒体与下载全部生效）、数据目录、运行诊断、协议外链与 WIT 协议入口全部收进「高级设置」对话框；更新说明保留 Markdown 渲染；`settings-version` 单行 `v0.6.2 · NSH 0.12.0`，不再包含界面预览调试入口。
- **桌面标题栏与顶栏（v0.6.1 导轨 + 58px 顶栏）**：隐藏系统原生标题栏；桌面宽窗为 68px 图标导轨 + 右侧单个 58px `nsh/base TitleBar` 顶栏（来源切换、搜索、更新提示、下载 / 设置图标），由 TitleBar 承担窗口拖拽 / 双击最大化 / 系统按钮留白；桌面窄窗隐藏导轨与 `top-nav`，仅保留 40px 空白拖拽条；不再出现 48px 旧顶栏、重复品牌或黑色添加来源按钮。- **应用内自更新（v0.3.0）**：`nsh.json` 配置 GitHub 更新源与 Ed25519 公钥；启动后静默检查一次新版本，设置页「关于与更新」支持手动检查、查看更新说明、带进度下载、桌面「立即安装并重启」/「退出时安装」、Android 拉起系统安装器、失败重试与中文错误提示；发现新版本时顶栏 / 紧凑头部出现更新提示。更新清单 `latest.json` 由发布流水线私钥签名，客户端校验公钥。
- **移动端（Android，v0.2.0 起；v0.6.2 直达查看器）**：同一套 TSX 代码在手机上使用紧凑布局——22px 文字品牌头 + 搜索框 + 全出血瀑布流 + **底部 64px 5 栏 Dock**（浏览 / 来源 / 下载 / WIT / 设置），筛选为 16px 顶部圆角底部弹层；安全区避让，触控控件 ≥ 44–52dp；系统返回键依次关闭查看器 / 解锁框 / 筛选弹层，再退回其他页面（含 WIT） / 浏览页；图集点击直接进入查看器，正文与全部下载项在「更多」对话框；灯箱支持原生连续双指缩放（1–4×，由 `pinch` 属性驱动逐帧跟手）、双击放大、放大后拖动、左右滑动切换；底部常驻暗色信息 sheet 显示标题 / 元信息 / 摘要与白底主按钮，图片缩放条悬浮在舞台内；**v0.5.0 视频播放链路**：Android HTTP(S) 视频默认远端直连（`sourceMode="remote"`，交给 NSH 原生 MediaPlayer 处理重定向 / HLS，不先下载整段），失败自动切 `content://` 缓存、再回退 `file://`；宿主 Rust 侧拒绝把 HLS/DASH 清单当普通文件缓存，下载文件扩展名为 `bin` 时按文件头 16 字节魔数嗅探真实类型，并扩展常见音视频扩展名映射，降低 ContentProvider MIME 判错概率；错误层提供重试与浏览器打开。插件安装走系统文档选择器（`Picker.pickFiles`，32 MiB 上限），检查阶段将字节暂存在宿主，确认安装凭一次性 token 写入；设置与下载中心以“复制目录路径”替代桌面文件夹动作。
- **设计（流光 Luma，v0.6.0 起，v0.6.2 按原型收敛）**：冷白 / 石墨 / 电光蓝两套语义主题令牌；界面退到边缘、作品为主角；控件 10px / 卡片 14px / 弹层 16px / 标签徽章 4px 圆角，无胶囊标签、无 Bento、无渐变与装饰阴影；二级页统一 680px 单列零卡片，查看器暗房 312px 常驻信息面板与常驻移动信息 sheet，设置页按原型收敛并把高级能力收进对话框；Lucide SVG 图标，浅/深色跟随系统，统一动效 tokens 并尊重“减少动态效果”；响应式判定集中在 `src/ui/responsive.ts`（断点 760，`isWideDesktop()` 与 `viewportWidth()` 扣除 68px 导轨宽度），完整设计规范见 [DESIGN.md](DESIGN.md)。

## 截图（流光 Luma，`screenshots/luma/`）

> 以下截图均由真实 Windows 宿主渲染 + 真实 `vitrine-native` 后端 + 真实示例插件 `fixture-site` 加载本地 HTTP 站点：桌面 1360×900 逻辑窗口（物理 2040×1350 @1.5× DPI，浅 / 深色），紧凑布局 390×844 逻辑窗口（物理 585×1266 @1.5× DPI，浅色，Windows 宿主渲染，含仅桌面宿主出现的自绘标题栏，**Android 真机尚未验证**）。截图由真实窗口脚本采集（紧凑布局采集时临时调整 `nsh.json` 窗口尺寸并已还原，临时脚本已删除）。旧版（Atelier、Prism、compact 与更早）截图仍保留在 `screenshots/` 目录；v0.6.2 重采设置 / 查看器 / 更多 / 高级设置共 20 张真实截图，移除了已删除的详情页与设置下半截图。

| 场景 | 桌面浅色 | 桌面深色 | 紧凑布局（浅色） |
| --- | --- | --- | --- |
| 浏览（68px 图标导轨 + 58px 顶栏 + 全出血瀑布流） | ![浏览-浅色](screenshots/luma/desktop-browse-light.png) | ![浏览-深色](screenshots/luma/desktop-browse-dark.png) | ![紧凑浏览](screenshots/luma/mobile-browse-light.png) |
| WIT 协议（索引 + 近黑代码窗 / 紧凑统计 + 横向滚动 + 顶部唯一复制入口） | ![WIT-桌面](screenshots/luma/desktop-wit-light.png) | ![WIT-深色](screenshots/luma/desktop-wit-dark.png) | ![紧凑WIT](screenshots/luma/mobile-wit-light.png) |
| 来源（无卡片分隔线行列表 + 虚线添加入口） | ![来源-浅色](screenshots/luma/desktop-plugins-light.png) | — | ![紧凑来源](screenshots/luma/mobile-plugins-light.png) |
| 查看器（图集直达 · 暗房 + 312px 常驻信息面板 + 舞台内 44×34 缩略图 / 紧凑常驻底部信息 sheet） | ![查看器](screenshots/luma/desktop-viewer-light.png) | — | ![紧凑查看器](screenshots/luma/mobile-viewer-light.png) |
| 查看器「更多」（正文全文 / 图集 ZIP / 直链与网盘下载 / 解压密码 / 相关链接） | ![查看器更多](screenshots/luma/desktop-viewer-more-light.png) | — | — |
| 筛选与来源弹层 | ![筛选](screenshots/luma/desktop-filter-light.png) · ![来源弹层](screenshots/luma/desktop-source-light.png) | — | ![紧凑筛选](screenshots/luma/mobile-filter-light.png) |
| 下载中心 / 设置（无卡片任务行 + 极简三组 / 移动四行） | ![下载中心](screenshots/luma/desktop-downloads-light.png) · ![设置](screenshots/luma/desktop-settings-light.png) · ![高级设置](screenshots/luma/desktop-settings-advanced-light.png) | ![设置-深色](screenshots/luma/desktop-settings-dark.png) | ![紧凑下载](screenshots/luma/mobile-downloads-light.png) · ![紧凑设置](screenshots/luma/mobile-settings-light.png) |
## 快速开始（Windows x64）

1. 从 [Releases v0.6.2](https://github.com/tiramission/vitrine/releases/tag/v0.6.2) 下载。发布资产统一命名为 `Vitrine-<版本>-<平台>-<架构>[-角色].<扩展名>`：
   - `Vitrine-0.6.2-windows-x86_64-setup.exe` 安装包，或 `Vitrine-0.6.2-windows-x86_64.zip` 便携包解压后运行 `Vitrine/Vitrine.exe`（该 zip 同时是应用内更新归档，不另发重复的便携包）；
   - `Vitrine-0.6.2-windows-x86_64.msix`：自签名 MSIX 包，适合 Windows 侧载安装或企业内分发。首次安装前需信任随 Release 提供的公开证书 `Vitrine-msix-sign.cer`（管理员 PowerShell 运行 `scripts/install-msix-cert.ps1`，或双击证书安装到“本地计算机 → 受信任人”），再双击 MSIX 安装；
   - `Vitrine-0.6.2-bundle.map` 是 JS source map；`latest.json` / `latest.json.sig` 是带签名的应用内更新清单；公开证书固定叫 `Vitrine-msix-sign.cer`（跨版本通用）。
   - 安装包与便携版未做商业代码签名，首次运行若出现 SmartScreen 提示，选择“更多信息 → 仍要运行”；MSIX 使用项目自签名证书签名，签名主体为 `CN=Vitrine`。
   - 运行需要 Windows 10 1809+ x64。安装版与便携版均支持应用内自更新（设置 → 关于与更新）。
2. 首次启动是空画廊。在 **来源 → 安装插件**（或空画廊引导按钮）选择 `.wasm` 文件，核对清单与权限后确认安装（检查阶段缓存待安装内容，确认后直接写入并显示真实安装进度，完成即关闭并提示）。
3. 试用示例：下载仓库里的 [`examples/dist/fixture.wasm`](examples/dist/fixture.wasm)，并启动随仓库提供的示例站点（需要 Python 3）：

   ```sh
   python -m http.server 8123 --bind 127.0.0.1 --directory examples/fixture-site
   ```

   安装 `fixture.wasm` 后来源页出现“示例画廊（Fixture）”卡片，浏览页工具栏下方随即加载作品网格（点击工具栏来源 / 筛选按钮可切换来源与筛选）：14 篇帖子、6 个分类、搜索、密码帖（`p-003` 密码 `vitrine`、`p-014` 密码 `winter-pass`）、视频帖、直链/网盘解析下载与解压密码（`vitrine`）。

### Android（v0.6.2）

1. 从 [Releases v0.6.2](https://github.com/tiramission/vitrine/releases/tag/v0.6.2) 下载 `Vitrine-0.6.2-android-aarch64.apk`（arm64-v8a，minSdk 26 / Android 8.0+，targetSdk 36；同一文件也是应用内更新归档）。CI 使用项目固定的 Android 发布密钥（Secrets `ANDROID_KEYSTORE_*`）签名，可覆盖升级并通过应用内自更新下载新 APK；首次安装需允许“安装未知来源应用”。
2. 首次启动同样是空画廊：点底部 Dock 的 **来源**（或空画廊引导按钮）→ 安装，由系统文档选择器选择 `.wasm` 文件，核对清单与权限后安装；检查阶段暂存的字节在确认后凭一次性 token 直接写入，不再重复传输、读取、校验与计算哈希。v0.3.0 修复了 Android 请求线程的 TLS 初始化 panic，插件网络请求改用内置根证书，分类与列表可正常加载。
3. 手机端交互：底部 5 栏 Dock 提供浏览 / 来源 / 下载 / WIT / 设置入口，浏览页工具条提供来源与筛选（底部圆角弹层），WIT 页顶部提供唯一「复制协议」入口；左右滑动切换灯箱图片，双指捏合或双击放大，舞台内悬浮缩放条提供缩小 / 百分比 / 放大 / 适应 / 1:1，底部常驻暗色信息 sheet 展示标题、说明与下载按钮；系统返回键依次关闭查看器、解锁框、筛选弹层，再退回其他页面（含 WIT） / 浏览页；设置页可复制下载目录路径（默认在应用数据目录的 `downloads/` 下，可用系统文件管理器查看）；下载中心可筛选、暂停/继续、删除已完成文件与清理记录；「关于与更新」中下载 APK 后按系统提示完成安装。**v0.6.2 设置页极简重构、图集直达查看器并移除详情页；v0.6.1 对齐流光 Luma 原型重做二级页与查看器；v0.5.0 修复 Android 视频播放链路：HTTP(S) 视频默认远端直连（原生 MediaPlayer 处理重定向 / HLS），失败自动回退宿主 `content://` 缓存再回退 `file://`，不支持的流媒体会给出浏览器打开入口；v0.4.0 曾修复 `media error -2147483648`（本地路径转 `file://` URI）与灯箱原生连续缩放。**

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
  App.tsx / App.test.tsx      TSX 入口与 33 条无头界面测试（含桌面导轨 / 顶栏、更新流程、WIT 页、移动端/窄窗）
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
nsh test        # cargo test（39 单测 + 3 e2e）+ 33 条 TSX 无头测试（共 75 项）（含 WIT 页、移动端与更新流程）
node scripts/sync-wit.mjs --check   # 校验 src/wit-source.ts 与 wit/site-plugin.wit 同步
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
  --base-url https://github.com/tiramission/vitrine/releases/download/v0.6.2 -o dist   # 生成 latest.json 与 latest.json.sig
```

Android 打包前置（本机或 CI）：NSH `nsh component add android android-link-kit`、JDK 17、Android SDK（`platform-tools`、`platforms;android-36`、`build-tools;36.0.0`、`ndk;27.2.12479018`，`ANDROID_NDK_HOME` 指向 NDK）、`rustup target add aarch64-linux-android`。

> CI 拆分为两条流水线：
>
> - `.github/workflows/ci.yml`（PR / main 质量门禁，文档、官网、截图变动不触发）：`check`（fmt / clippy / `nsh check` / `nsh build`）与 `test`（`nsh test`，含 Rust 单测/e2e 与 TSX 无头测试）并行；`test` 用 `actions/cache@v6` 缓存 NSH 0.12 的 `~/.nsh/cache/rustc`。
> - `.github/workflows/release.yml`（`v*` 标签，或 `workflow_dispatch` 手动仅打包验证）：`package-windows` 与 `package-android` 并行，再 `release` 汇总。Windows job 一次 `nsh package --target windows --format msix --sign` 产出便携包、安装器、带版本号更新归档与自签名 MSIX，并校验签名主体为 `CN=Vitrine`；**Android job 自 v0.5.0 起运行在 `ubuntu-latest`**（更快的 Linux runner 与独立的 `linux-x64` Cargo / NSH rustc 缓存键），用 `native-shell/setup-nsh@v1`（`components: android, android-link-kit`）、`actions/setup-java@v6`、`android-actions/setup-android@v4` 安装 JDK 17 与 SDK / NDK，用 `bash` 暴露 `$ANDROID_HOME/ndk/27.2.12479018`，用 `timheuer/base64-to-file@v2` 解码 keystore 后 `nsh package --target android --abi arm64-v8a`（配置 `ANDROID_KEYSTORE_*` 时用发布密钥签名）。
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
| 3 | 桌面端不用原生标题栏 | `nsh.json` `window.titleBar.style = "hidden"`，由单个融合 `TitleBar` 承担拖拽与导航；TSX 测试断言标题栏与路由上下文；`DESIGN.md` §10 |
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
| 4 | Android 视频播放失败 | `src/media-path.ts` 提供 `content://` URI、`file://` 回退与 v0.5.0 的 Android HTTP(S) 远端直连优先 / 流媒体识别；`videoErrorText` 映射 `media error <what> (<extra>)` / 超时；`VideoPlayer` 自动回退链路、15 秒无进度超时、错误层重试与浏览器打开；Rust 侧拒绝缓存 HLS/DASH 并嗅探文件头魔数；纯函数单测覆盖路径 / 策略 / 错误码与魔数；真机播放待安装 APK 复验（v0.5.0，Issue #23） |
| 5 | 灯箱切图与缩放顺滑 | `ViewerOverlay` 原生 `pinch` 绑定 `createAnimatedValue` 连续驱动 transform、释放提交；锚点缩放、双击、`dimsCache`、邻图预热；TSX 灯箱测试；真机触控跟手度待安装 APK 复验 |
| 6 | 流程与版本 | Issue #5–#9 跟踪、PR #10 合并 MSIX、v0.4.0 集成分支 PR、tag `v0.4.0` 发布；`nsh test` 66 项全通过（v0.4.1）；v0.4.2 由 Issue #14 / PR #15 完成（69 项）；v0.4.3 方案 C · 棱镜 Prism 由 Issue #16 / PR #17 完成（70 项）；v0.4.4 由 Issue #18 / PR #19 与 Issue #20 / PR #21 完成（72 项）；v0.5.0 由 Issue #22–#28 跟踪，`nsh test` 74 项全通过；v0.5.1 由 Issue #30 跟踪，`nsh test` 74 项全通过 |

## 验收对照（v0.6.2 设置页极简与图集直达查看器）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | 设置页按原型极简 | 桌面仅外观（主题 / 图片圆角）/ 下载与存储（保存位置 / 缓存上限）/ 关于（Vitrine 版本行 + 检查更新）；移动端四行列表；代理、并发、缓存清理、诊断、数据与协议外链收进 `settings-advanced-dialog`；TSX 测试「设置：Luma 极简三组表单…」「移动端：Luma 四行设置…」覆盖 |
| 2 | 图集直达查看器、移除详情页 | 路由删除 `detail`，`DetailPage.tsx` 删除；卡片点击/解锁成功直接 `viewer`；无媒体/加载失败使用 `PostOpenNotice` 轻量对话框；TSX 测试覆盖直达、密码帖、视频、空媒体、失败重试与返回 |
| 3 | 查看器信息面板与「更多」 | 桌面 312px 常驻 `viewer-info`（无开关）+ 58px 缩略图条；移动端底部信息 sheet；`viewer-more-dialog` 承载正文全文、当前下载、图集 ZIP、直链/网盘下载项、解压密码复制与相关链接；TSX 测试图集直达查看器 / 下载闭环覆盖 |
| 4 | 截图与文档 | `screenshots/luma/` 与 `website/assets/screenshots/luma/` 同步 20 张真实后端截图（删除详情与设置下半，新增查看器更多 / 高级设置 / 新设置）；README / DESIGN / CHANGELOG / 官网同步 v0.6.2 / build 14 |
| 5 | 质量门禁 | `nsh check` / `nsh build` / `node scripts/sync-wit.mjs --check` / `nsh test` 全量通过；Issue #36 → 分支 `fix/36-luma-settings-viewer-first` → PR → CI → tag `v0.6.2` |

## 验收对照（v0.6.1 对齐流光 Luma 原型）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | 桌面壳层对齐原型 | `TOP_NAV_HEIGHT = 58`、`DOCK_HEIGHT = 64`；68px 半透明 rail（36 logo / 46×46 导航 / 深色加号）+ 58px 顶栏（来源状态点 `top-source`、252×34 填充搜索、`top-download` / `top-settings`），品牌只在 rail 出现一次；窄窗仅 40px 空白拖拽条；TSX 测试「Luma 58px 顶栏…」覆盖 |
| 2 | 二级页无卡片单列 | 来源 / 下载 / 设置 / 详情统一 680px 居中单列与分隔线行式布局，零 `Surface` 白卡、零 Badge 胶囊；设置页移除「界面预览」入口；详情紧凑下载按钮在行右侧；TSX 测试覆盖来源 / 下载 / 设置 / 详情全部既有交互与文案 |
| 3 | 查看器暗房对齐原型 | 桌面 312px 暗色信息抽屉（`#131316`）+ 58px 舞台缩略图行（44×34，active 白边 2px）+ 无底色缩放 + 白底黑字 `plate` 主按钮；移动端底部常驻暗色信息 sheet 与舞台内缩放条；TSX 测试断言抽屉宽 312、缩略图行高 ≤58 及既有缩放 / 切图 / 视频 / 返回键行为 |
| 4 | WIT 页收敛 | 删除代码窗底部 50px 栏与 `wit-copy` 电光蓝按钮；仅保留顶部 `wit-copy-top`（移动端首屏可达），复制内容等于 `WIT_SOURCE`；TSX 测试更新并通过 |
| 5 | 流程、版本与证据 | Issue #34 → 分支 `fix/34-luma-design-fidelity` → PR → CI → tag `v0.6.1` 发布闭环；`nsh check` / `nsh build` / `node scripts/sync-wit.mjs --check` / `nsh test` 75 项全通过；`screenshots/luma/` 与官网各 23 张真实后端截图重采；README / DESIGN / CONTRIBUTING / CHANGELOG / 官网同步 v0.6.1 / build 13 |
## 验收对照（v0.6.0 流光 Luma 与 WIT 协议页）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | 流光 Luma 设计系统 | `theme/vitrine.json` 冷白 / 石墨 / 电光蓝令牌 + `code-*` / `viewer-panel-*`；`DESIGN.md` §1–§4；`nsh check` / `nsh build` 通过 |
| 2 | 新导航与浏览 / 查看器 | 桌面 68px 导轨 + 48px 顶栏、桌面窄窗单顶栏、移动端 5 栏 Dock；浏览页全出血瀑布流；查看器暗房 + 桌面暗色信息抽屉与缩略图条 + 移动底部抽屉；TSX 测试覆盖查看器抽屉 / 缩略图 / 开关与既有灯箱交互 |
| 3 | WIT 协议页（两端复制） | `WitPage` + `src/wit-source.ts` + `scripts/sync-wit.mjs`；桌面索引 + 近黑代码窗（340 行高亮），移动统计 + 换行目录 + 自适应高度（180–360px）横向滚动代码窗；顶部 `wit-copy-top` 与底部 `wit-copy` 双入口，移动端 390×844 首屏两者同时可见；TSX 测试「WIT 协议：桌面与移动端均可查看完整协议并复制」断言剪贴板等于 `WIT_SOURCE` 且返回键退回浏览页；CI `check` job 校验同步 |
| 4 | 文档与流程 | `CONTRIBUTING.md`、`DESIGN.md`、`CHANGELOG.md`、`README.md` 与官网（v0.6.0 Luma 文案 / WIT 特性卡 / `assets/screenshots/luma/`）同步；版本 `v0.6.0` / `build 12`（`nsh.json` / `Cargo.toml` / `nsh.lock` / 测试断言） |
| 5 | 质量门禁与截图 | `nsh check` / `nsh build` / `node scripts/sync-wit.mjs --check` / `nsh test` 75 项全通过；`screenshots/luma/` 与 `website/assets/screenshots/luma/` 23 张真实后端截图（桌面浅 / 深色 13 张 + 紧凑浅色 10 张，含 WIT 桌面浅 / 深与移动双复制入口）；`nsh package --target windows` 重新打包成功；Android 真机待安装 APK 复验 |

## 验收对照（v0.5.1 去胶囊化与顶栏融合）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | 全局去胶囊化 | `RADIUS.pill` 移除、`RADIUS.tag = rounded-[4px]`；`Badge` 扁平小圆角；导航 / Dock 计数、视频缓冲条、查看器缩放浮条、媒体叠加说明均为小圆角矩形；仅功能性圆形保留 |
| 2 | 移动端设置页清爽化 | 紧凑布局 `Section` 为扁平分组 + 底部分隔线；运行诊断纯文本 + 绿色圆形 check；版本 / build / NSH 单行 `v0.5.1 · build 11 · NSH 0.12.0`；次要动作与外链统一 ghost；`UpdatePanel` 去嵌套卡片与状态胶囊 |
| 3 | 桌面顶栏与标题栏融合 | 删除 `AppTitleBar.tsx`；`nsh/base TitleBar` 为唯一 48px 顶行（`app-title-bar`），内部包含品牌 + 路由上下文 + Tab + 搜索 + 操作；`nsh.json window.titleBar.height = 48`、`TOP_NAV_HEIGHT = 48`；TSX 测试断言同行、高度与品牌仅一次 |
| 4 | 质量门禁与截图 | `nsh check` / `nsh build` / `nsh test` 74 项全通过；`screenshots/atelier/` 与 `website/assets/screenshots/atelier/` 19 张真实后端截图；README / DESIGN / CHANGELOG / 官网同步 v0.5.1 |

## 验收对照（v0.5.0 纸墨 Atelier 与移动端视频修复）

| # | 验收项 | 证据 |
| --- | --- | --- |
| 1 | 新设计系统「纸墨 Atelier」 | `theme/vitrine.json` 全量语义令牌（暖纸面 / 墨色主色 / 低饱和铜色强调）；`src/ui/` 控件层去阴影、去胶囊；`DESIGN.md` §2–§4 |
| 2 | 浏览页去 Dashboard 化 | 移除 Bento / 统计磁贴 / 焦点图集 / 继续浏览卡；桌面首屏仅 `browse-toolbar`（≤60）+ 作品网格；筛选与来源只存在于弹层；TSX 测试「纸墨浏览：首屏直接进入画廊，无 Bento 统计、装饰磁贴与继续浏览卡」 |
| 3 | 导航与各页产品化 | 桌面 52px 文字 Tab 顶栏 + 32px 标题栏；紧凑贴底四项导航；详情文章式阅读与下载区前置；来源单列安静列表；下载中心固定筛选 + 汇总文本 + 中性任务卡；设置无底图标安静分组；查看器暗色透明头部与半透明缩放浮条 |
| 4 | 移动端视频播放链路 | `isRemoteHttpUrl` / `isStreamingVideoUrl` / `prefersRemotePlayback`：Android HTTP(S) 远端直连优先并自动回退本地；宿主拒绝缓存 HLS/DASH、魔数嗅探扩展名；错误层重试 + 浏览器打开；纯函数与 Rust 单测覆盖；真机播放待安装 APK 复验 |
| 5 | Android CI 迁移 `ubuntu-latest` | `.github/workflows/release.yml` `package-android` 使用 `ubuntu-latest`、bash NDK / keystore 步骤与 `linux-x64` 缓存键；待推送后 GitHub Actions 实测 |
| 6 | 质量门禁与截图 | `nsh check` / `nsh build` / `nsh test` 74 项全通过；`screenshots/atelier/` 19 张真实后端截图（桌面浅 / 深色与紧凑浅色）；README / DESIGN / CHANGELOG / 官网同步 v0.5.0（截图与文档随 v0.5.1 更新） |
## 许可

[MIT](LICENSE)

