# Vitrine（橱窗）产品需求文档（PRD）

| 项 | 内容 |
| --- | --- |
| 产品名 | **Vitrine**（中文：橱窗） |
| 一句话 | 不内置任何站点的桌面画廊：装上 WASM 插件，就能浏览、观看并下载那个站点的图集与视频。 |
| 应用 ID | `io.github.tiramission.vitrine` |
| 仓库 | <https://github.com/tiramission/vitrine> |
| 文档版本 | v0.1（设计基线）· 2026-12-31 |
| 状态 | v0.1.0 已实现并发布（2026-12-31）：M1–M4 完成，验收见 README“验收对照”与 `screenshots/` |
| 技术栈 | NSH 0.12.0 桌面应用，**TSX 优先**；WASM 插件宿主、网络、下载等系统能力用 Rust nshm（`ext/vitrine-native`） |
| 关联文档 | [`docs/plugin-spec.md`](plugin-spec.md)（插件规范）、[`wit/site-plugin.wit`](../wit/site-plugin.wit)（契约正文） |

## 1. 背景与定位

### 1.1 要解决的问题

- 图集、写真、视频帖分散在许多“自定义站点”上，每个站的页面结构、分页方式和反爬策略都不一样，页面广告多、体验差。
- 通用下载器只能一个个文件下，无法按“帖子 / 图集”组织，更不会打包 ZIP、解析网盘直链。
- 现有画廊类应用要么内置固定站点（站点一改版就失效），要么要求用户写脚本；把站点适配逻辑放进主程序，更新频繁、风险也大。

### 1.2 产品定位

**Vitrine 是一个空壳画廊宿主：主程序不内置任何站点，站点能力完全由用户安装的 WASM 插件提供。**

- 插件即站点：装一个插件，侧栏就多一个站点；不装插件，就是一扇干净的空橱窗。
- 插件只描述“这个站点有什么内容”，网络、缓存、查看器、下载器、权限边界都由宿主统一提供。
- 站点改版 → 更新那个插件即可；主程序保持稳定。

### 1.3 目标（v0.1.0）

打通 **安装插件 → 浏览 → 查看图片/视频 → 下载图集** 的完整闭环，达到可发布质量：

1. 用户能把一个 `.wasm` 插件装进 Vitrine，看清它的权限后再启用；
2. 能按站点分类/标签浏览、搜索帖子，以游标分页持续加载；
3. 能在应用内看图（缩放/切换）和看视频，能解锁密码帖；
4. 能把单张媒体、整帖图集（ZIP）或插件提供的下载项下载到本地，并有下载队列管理；
5. 插件崩溃/超时被隔离，不影响主程序与其他插件。

### 1.4 非目标（v0.1 明确不做）

- 不内置任何站点、爬虫规则或内容源；
- 不做在线插件市场、插件签名校验（先本地 `.wasm` 安装，v2 再议）；
- 不支持需要登录的站点（契约预留 `auth-required`，UI 只做提示）；
- 不做手机 / Web 端（Windows 桌面优先；NSH 其它目标后续评估）；
- 不做云同步、账号体系；v0.1 界面仅中文（zh-CN）。

## 2. 用户与典型场景

| 用户 | 诉求 | 关键场景 |
| --- | --- | --- |
| 图集收藏者（主用户） | 固定逛几个站点，想把它们收进一个干净的应用里；喜欢的内容要能整包存下来 | 装插件；按分类/搜索找帖；看图看视频；把图集整包下载到本地 |
| 插件作者（技术型用户） | 为自己常看的站点写适配，不想碰 UI 和下载逻辑 | 按 `wit/site-plugin.wit` 实现插件 → 本地 `.wasm` 安装 → 立即在画廊里看到内容 |
| 普通用户（首次使用） | 打开应用是空的，需要知道怎么开始 | 空状态引导 → 选择插件文件 → 看权限 → 确认安装 → 开始浏览 |

核心场景走查：

1. **首次使用**：启动 → 空画廊（无内置站点）→ 点“安装插件…”→ 选 `*.wasm` → 看到清单（名称、版本、作者、权限）→ 确认 → 侧栏出现站点。
2. **日常浏览**：打开站点 → 展开分类树 / 搜索 → 帖子卡片网格 → 滚到底自动加载下一页。
3. **看内容**：点卡片进详情 → 图片灯箱（缩放、上一张/下一张、Esc 关闭）或视频播放 → 看完返回，列表位置不丢。
4. **下载**：详情页“下载图集 (ZIP)”或单个媒体下载 → 下载中心看进度 → 完成后打开所在文件夹。
5. **密码帖**：卡片带锁标识 → 详情提示输入密码 → 输入 → 正确则展示内容，错误有提示。
6. **插件出问题**：插件超时/崩溃 → 界面给出错误与重试，不卡死；可停用/卸载/看日志。

## 3. 设计原则

1. **空壳原则**：主程序不感知任何站点逻辑、域名或页面结构；一切站点行为来自插件。
2. **插件即权限边界**：安装时展示权限摘要；同 id 更新时，权限扩大必须重新确认；卸载清理插件数据。
3. **本地优先**：插件、KV、缓存、下载都在本机；无遥测；除插件在清单里声明的主机与用户主动操作外，不发任何网络请求。
4. **TSX 优先**：界面、路由、交互状态在 TSX；WASM 运行时、网络、下载/打包、存储等“重活”在 Rust nshm（`ext/vitrine-native`），按 NSH 混合模式（`nsh add --path`）接入。
5. **原生体验，遵循 NSH Design Guides**：语义化主题 tokens、`src/ui/` 控件层、浅/深色、动效清单、键盘可操作、可访问名称齐全；不用字符/emoji 当图标。
6. **状态完备**：每个列表/详情/下载区域都有 加载中 / 空 / 错误（可重试）/ 成功 四态，不允许“白屏卡住”。
7. **可诊断**：插件日志、错误码、可复制错误信息、可打开数据目录。

## 4. 版本与功能范围

| 模块 | 能力 | 优先级 | 计划版本 |
| --- | --- | --- | --- |
| 插件管理 | 安装 `.wasm`、清单/权限确认、启用/停用、更新、卸载、日志 | P0 | v0.1.0 |
| 浏览 | 站点侧栏、分类树、帖子网格、游标分页、搜索 | P0 | v0.1.0 |
| 详情与媒体 | 帖子详情、图片查看器、视频播放、密码解锁、外链 | P0 | v0.1.0 |
| 下载 | 单媒体、图集 ZIP、附加下载项、下载中心队列 | P0 | v0.1.0 |
| 宿主能力 | fetch / gate / KV / tick / log / TLS profile / 白名单 / 限额 / 隔离 | P0 | v0.1.0 |
| 设置 | 下载目录、并发数、代理、媒体缓存、主题、关于 | P0（基础）/ P1 | v0.1.0 / v0.2 |
| 收藏与历史 | 本地收藏、浏览历史 | P1 | v0.2 |
| 下载增强 | 断点续传（Range）、暂停/恢复、下载完成打开目录开关 | P1 | v0.2 |
| 订阅提醒 | 基于 `tick` 的新内容提醒 | P2 | v0.3+ |
| 跨站聚合搜索 | 多插件并行搜索汇总 | P2 | v0.3+ |
| 插件签名 / 市场 | 签名校验、在线安装与更新源 | P2 | 未来 |

## 5. 功能需求

> 编号约定：`FR-<模块>-<序号>`。P0 = v0.1.0 必须；P1 = v0.2；P2 = 以后。所有界面文案中文。

### 5.1 插件管理

- **FR-PLUGIN-01 安装插件（P0）**
  - 入口：插件管理页“安装插件…”按钮；空画廊引导按钮。文件选择器过滤 `.wasm`。
  - 流程：解析组件 → 只允许 import `vitrine:site/host@1.0.0` → 调用 `manifest()` → 校验 id / SemVer / `api-version == 1` / 权限列表格式 → 弹出确认页（名称、版本、作者、描述、来源文件名、权限摘要：可访问主机、媒体主机、后台频率、存储配额 16 MiB）→ 用户确认 → 写入插件目录并启用（调用 `on-enable`）。
  - 失败要给出具体原因：不是合法组件 / 缺少导出 / 契约版本不支持 / 清单字段非法。失败不得改动已有插件。
- **FR-PLUGIN-02 管理页（P0）**：列出所有插件：名称、版本、作者、描述、启用状态、安装时间、权限摘要；操作：启用开关、查看日志、卸载。
- **FR-PLUGIN-03 启用 / 停用（P0）**：开关即时生效。停用：调用 `on-disable`、停止 `tick`、站点从侧栏消失；启用：调用 `on-enable`、恢复站点与 `tick`。错误提示但不崩溃。
- **FR-PLUGIN-04 更新（P0）**：再次安装同 id 的 `.wasm` 进入更新流程（比较 SemVer）；`fetch-hosts` / `media-hosts` / `features` / `tick-interval-ms` 变化时展示差异并要求确认；KV 与缓存保留；降级需用户确认。
- **FR-PLUGIN-05 卸载（P0）**：二次确认 → `on-disable` → 删除 `plugin.wasm`、`meta.json`、该插件 KV 与缓存 → 取消其未完成下载任务并提示。
- **FR-PLUGIN-06 故障隔离（P0）**：插件 trap / 超时 → 当前操作显示错误与“重试”，下次调用重新实例化；不影响其他插件和宿主。
- **FR-PLUGIN-07 诊断日志（P0）**：每个插件展示最近 500 条 `host.log` 日志；可清空、可复制。

### 5.2 浏览

- **FR-BROWSE-01 空状态（P0）**：没有已启用插件时，主区展示空画廊引导（说明 + “安装插件…”按钮 + 插件规范链接），侧栏不显示任何站点。
- **FR-BROWSE-02 站点与分类（P0）**：
  - 左侧栏列出已启用站点（名称 + 展开箭头）；展开后显示分类树：`section` 作分组标题不可点，`category` / `tag` 可点击筛选，可选显示 `count`；选中态明确。
  - 分类加载中显示占位；失败显示错误与重试；`features.categories == false` 不请求分类。
- **FR-BROWSE-03 帖子列表（P0）**：
  - 卡片网格（自适应列数，窄窗口单列）：封面（统一比例，缺失/失败显示占位）、标题（≤ 2 行省略）、日期、角标（媒体数量 / 视频时长 / 锁标识）。
  - 滚动接近底部自动用 `next-cursor` 加载下一页；底部状态：加载中 / 没有更多 / 加载失败-重试。
  - 首屏有“刷新”；空结果有专门空态文案。
- **FR-BROWSE-04 搜索（P0）**：`features.search == true` 时显示搜索框；回车或 300 ms 防抖触发；清空恢复默认列表；搜索中不重复请求旧结果（竞态保护）。
- **FR-BROWSE-05 状态保持（P0）**：从详情返回列表时保留滚动位置、已加载页、搜索词与分类；切换站点再切回保留会话内状态。
- **FR-BROWSE-06 错误呈现（P0）**：直接展示 `site-error.message`；`rate-limited` 显示建议等待时间（`retry-after-ms`）；`unsupported` / `parse` 等给出对应文案。

### 5.3 详情与媒体

- **FR-VIEW-01 详情页（P0）**：返回按钮；标题、日期、分类标签（可点回列表筛选）、来源链接；正文 `content`；媒体区（按 `media` 顺序）；下载区；`links` 列表。
- **FR-VIEW-02 图片查看器（P0）**：点击图片打开灯箱：序号/总数、适应窗口、1:1、放大/缩小（按钮与 Ctrl+滚轮）、上一张/下一张（按钮与 ←/→）、Esc 关闭；原图加载中显示缩略/占位，失败可重试。
- **FR-VIEW-03 视频播放（P0）**：内嵌播放器：播放/暂停、进度条、时长、音量、全屏；`thumb` 作封面；无法播放时给出提示与重试。
- **FR-VIEW-04 密码帖（P0）**：`locked` 卡片带锁；进入详情收到 `password-required` → 弹出密码输入（密文输入、可回车提交）；密码错误提示且保留输入框；成功渲染详情；取消返回列表。
- **FR-VIEW-05 外链（P0）**：`source-url` 与 `links` 用系统默认浏览器打开。
- **FR-VIEW-06 异常态（P0）**：`detail` 失败显示错误 + 重试；媒体为空显示“该帖子没有可展示的媒体”；`not-found` 提示帖子不存在并可返回。

### 5.4 下载

- **FR-DL-01 单媒体下载（P0）**：查看器/详情中的每个媒体可下载；文件名规则 `<清洗后的标题>_<序号>.<扩展名>`，扩展名由 URL 或 Content-Type 推断。
- **FR-DL-02 图集下载（ZIP）（P0）**：详情页“下载图集”按钮 → 任务下载该帖全部媒体并打包为一个 ZIP（按序号命名）；单个媒体失败自动重试 2 次（指数退避），仍失败则任务记为失败、可在下载中心重试。
- **FR-DL-03 附加下载项（P0）**：`detail.downloads` 渲染为按钮（显示 label 与可选 size）；归档类下载项若带 `password`（解压密码），在按钮旁直接展示并可一键复制。点击 → 必要时 `resolve-download`（解析结果可覆盖 `url` / `filename` / `password`）→ 进入下载队列；解析出的 URL 主机必须在 `media-hosts` 内，否则拒绝并提示。下载完成后在任务行与 toast 中继续展示解压密码并可复制。
- **FR-DL-04 下载中心（P0）**：侧栏入口带进行中数量角标。任务列表：名称、来源站点、类型、状态、进度（大小/速度/百分比）、操作（取消 / 重试 / 打开所在文件夹）。并发 1–4，默认 3（设置可调）。
- **FR-DL-05 目录与命名（P0）**：默认下载目录 `<系统下载目录>/Vitrine`（可改）；目录结构 `<下载目录>/<插件名>/<帖子标题>/`；文件名清洗（见插件规范 §6.4），重名自动追加 ` (2)`、` (3)`，不覆盖已有文件。
- **FR-DL-06 健壮性（P0）**：重启后保留未完成/失败任务列表并可重试（v0.1 不做自动断点续传）；磁盘满、无权限、网络失败给出明确原因。下载不阻塞界面。
- **FR-DL-07 完成反馈（P0）**：任务完成/失败弹应用内 toast（完成可“打开所在文件夹”）。

### 5.5 设置与诊断

- **FR-SET-01 设置页（P0）**：下载目录（选择/打开）、并发数 1–4、代理（跟随系统 / 直连 / 自定义 URL）、媒体缓存上限（默认 2 GiB，可一键清空）、主题（跟随系统 / 浅色 / 深色）、关于（版本、仓库链接）。
- **FR-SET-02 诊断（P0）**：打开应用数据目录；查看/清空缓存与日志。
- **FR-SET-03 代理（P0）**：设置对所有宿主网络请求生效（插件 `fetch`、媒体加载、下载）。

### 5.6 宿主能力（平台需求）

- **FR-HOST-01 插件宿主（P0）**：按 [`docs/plugin-spec.md`](plugin-spec.md) 实现 WASM Component 宿主：清单校验、白名单、KV 配额、`gate`、`log`、`tick` 调度、实例隔离与超时恢复。
- **FR-HOST-02 网络（P0）**：`default` / `browser` / `raw` 三种 TLS profile；代理；超时与大小限制；媒体/下载请求自动附带 `media-referer`。
- **FR-HOST-03 媒体加载与缓存（P0）**：宿主下载媒体并缓存后交给界面显示（解决 Referer / 防盗链 / 跨域问题）；磁盘 LRU + 内存缓存；缓存上限可配置、可清理。
- **FR-HOST-04 后台调度（P0）**：按 `manifest.tick-interval-ms` 与 `tick` 返回值调度；与前台调用串行；失败指数退避（最长 1 小时）；停用即停。
- **FR-HOST-05 调用桥（P0）**：TSX 通过类型化 nshm API 异步调用宿主能力（列表、详情、下载等）；长任务不阻塞 UI。

## 6. 非功能需求

| 类别 | 要求 |
| --- | --- |
| 性能 | 冷启动到可交互 ≤ 2.5 s（Windows）；切换站点（有缓存）≤ 300 ms；列表/详情滚动流畅（60 fps 目标）；下载不阻塞界面线程；常见内存占用 ≤ 200 MB（不含下载缓冲） |
| 可靠性 | 插件崩溃/超时隔离；KV 与设置原子写；下载任务状态持久化；异常退出后可恢复任务列表 |
| 安全 | 严格落实插件规范 §6：无文件系统/进程权限、网络白名单、逐跳重定向校验、16 MiB KV 配额、文件名清洗、外链走系统浏览器、`content` 纯文本渲染 |
| 隐私 | 无遥测、无账号、无内置网络请求；插件权限安装前可见 |
| 可访问性 | 全部操作可键盘完成（Tab 焦点可见、Esc 关闭浮层、←/→ 切换图片）；控件有可访问名称；尊重“减少动态效果” |
| 兼容 | Windows 10 1809+ x64（NSH 0.12.0 Win32 宿主）；仅 64 位 |
| 可维护性 | TSX 类型检查 `nsh check`、构建 `nsh build`、无头测试 `nsh test`；Rust 侧 `cargo fmt` / `cargo clippy` / `cargo test` 全绿 |

## 7. 技术架构

### 7.1 选型

- **应用框架**：NSH 0.12.0。初始为 `--template ts` 的 TSX 工程；进入宿主开发后按混合模式加入自家 nshm  crate `ext/vitrine-native`（`nsh add --path ext/vitrine-native`），TSX 通过类型化 import 调用。
- **插件运行时**：Wasmtime（Component Model 完整支持；Rust 侧用 `wasmtime` + `wasmtime::component::bindgen!`）。备选：精简 features 的 Wasmtime 构建。
- **网络**：Rust HTTP 客户端；`browser` profile 使用浏览器 TLS/HTTP2 指纹实现（实现期选型，如 rquest / wreq 类库）；支持系统代理与自定义代理。
- **ZIP 打包 / 存储**：Rust `zip` 流式写；KV 与元数据按插件分文件或 SQLite（实现期定，接口不变）。

### 7.2 分层

```text
┌──────────────────────────── TSX（QuickJS，热更新）────────────────────────────┐
│ App.tsx · src/ui/（tokens + 控件层）· src/pages/（浏览 / 详情 / 下载 / 插件 / 设置） │
│ src/stores/（会话状态：当前站点、分类、搜索词、选中帖…）                          │
└───────────────▲──────────────────────────────────────────────▲───────────────┘
                │ import { Plugins, Site, Downloads, Settings } from "vitrine-native"
┌───────────────┴──────────────── Rust nshm：ext/vitrine-native ────────────────┐
│ PluginManager（安装/校验/启停/更新/卸载/日志）  Scheduler（串行调用队列·tick·gate） │
│ SiteService（categories/list/detail/unlock/resolve-download）                    │
│ HttpEngine（profile·代理·白名单·限额）  MediaCache（磁盘 LRU）                    │
│ DownloadManager（队列·并发·ZIP·命名清洗）  KvStore（配额）  SettingsStore          │
└───────────────────────────────▲──────────────────────────────────────────────┘
                                │ vitrine:site/site-plugin@1.0.0（WIT）
                        [ <id>.wasm 站点插件 ] × N
```

边界原则（参照 NSH mixed 指南“一个状态只有一个所有者”）：

- Rust 拥有：插件实例、KV、缓存、下载任务、设置、调度状态等需要跨页面/跨热更新存活的状态；
- TSX 拥有：页面级 UI 状态（当前选中、弹窗、滚动位置、草稿输入等），通过 nshm 的 Signal / 异步调用读取宿主状态。

### 7.3 关键设计

- **插件调用模型**：每个插件一个 wasm 实例；所有调用（含 `tick`）进同一串行队列；单次调用墙钟超时 30 s、内存 256 MiB 上限；trap/超时销毁实例，下次调用重建（KV 保留）。
- **媒体链路**：TSX 不直接请求外站 URL。宿主 `MediaCache` 校验 `media-hosts` → 带 `media-referer` 下载 → 落盘缓存 → 通过本地可读路径/资源给 `<Image>` / 视频组件。
- **下载链路**：`DownloadManager` 负责排队、并发、重试、命名清洗、ZIP 流式打包；任务状态落盘，重启可恢复列表。
- **数据目录**（`<app-data>/`）：`plugins/<id>/{plugin.wasm, meta.json, kv/}`、`cache/`、`logs/`、`settings.json`。下载文件写入用户下载目录，不放在数据目录。

## 8. 宿主数据模型（摘要）

| 记录 | 关键字段 |
| --- | --- |
| `PluginRecord` | `id`、`name`、`version`、`manifest` 快照、`enabled`、`installedAt`、`sourceFile` |
| `DownloadTask` | `id`、`pluginId`、`postId`（可选）、`title`、`kind`（single / album / external）、`status`（queued / running / done / failed / cancelled）、`progress`（0–100）、`bytesDone`、`bytesTotal`、`filePath`、`error`、`password`（外部归档的解压密码，可选） |
| `Settings` | `downloadDir`、`concurrency`（1–4）、`proxyMode`（system / direct / custom）、`proxyUrl`、`cacheLimitMb`、`theme`（system / light / dark） |

## 9. 界面与体验

- **窗口**：默认 1240 × 780，最小 960 × 600；左侧导航栏 + 主内容区。
- **左侧栏**：顶部产品标识；中部已启用站点列表（可展开分类树）；底部入口：下载中心（带角标）、插件管理、设置。
- **页面**：浏览（站点/分类/搜索结果网格）、帖子详情、下载中心、插件管理、设置；浮层：图片查看器（全屏灯箱）、密码输入对话框、安装确认对话框。
- **视觉**：按 NSH Design Guides 先建立本应用的设计系统（`DESIGN.md` 的 tokens 与动效清单、`src/ui/` 控件层），浅/深色跟随系统；中性偏暖的画廊底色，让封面图成为主角；图标用同一套 SVG 图标库。
- **动效**：页面切换、灯箱打开/关闭、卡片 hover、下载进度条等都有明确动效 token；尊重“减少动态效果”。

## 10. 里程碑

| 阶段 | 内容 | 出口标准 |
| --- | --- | --- |
| **M0 设计基线（本次）** | 插件规范 v1（WIT 校验通过）+ PRD + 仓库初始化 | 文档入库，GitHub 远程同步 |
| **M1 宿主内核** | `ext/vitrine-native`：WASM 宿主、清单校验、fetch/gate/KV/log/tick、调度队列；`examples/fixture-plugin` 测试插件（本地静态站点，含分页/分类/搜索/密码/视频/下载 ZIP） | Rust 单测覆盖宿主接口；fixture 插件可被加载并返回数据 |
| **M2 浏览闭环** | 空状态、插件安装/确认、侧栏与分类树、帖子网格与游标分页、搜索、详情页、图片查看器、视频播放、密码解锁 | fixture 站点上闭环可演示；`nsh check` / `nsh test` 通过 |
| **M3 下载闭环** | 单媒体下载、图集 ZIP、附加下载项与 `resolve-download`、下载中心、命名与目录、设置中的下载项 | fixture 图集成功落盘为 ZIP，文件完整；失败可重试 |
| **M4 打磨发布** | 插件管理完善（更新/卸载/日志）、设置页、错误态与动效统一、真机截图验收、README/CHANGELOG、打包 | 验收清单全过；发布 v0.1.0（GitHub Release + Windows 安装包） |

## 11. 验收标准（v0.1.0）

1. 全新安装启动后无任何内置站点，主区为空画廊引导。
2. 安装 fixture `.wasm` 插件成功；确认页正确展示名称、版本、作者、权限摘要；非法文件（非组件/缺导出/坏清单/`api-version != 1`）被拒绝并说明原因。
3. 浏览：fixture 站点分类树正确显示（section 分组不可点、category/tag 可筛选）；帖子网格通过游标加载全部页且无重复卡片；搜索有结果与空结果均正确。
4. 详情：图片查看器可缩放（适应窗口/1:1）、可切换上一张/下一张、Esc 关闭；视频可播放/暂停/拖动进度；密码帖错误密码有提示、正确密码解锁成功。
5. 下载：单张图片下载成功；整帖图集下载完成并生成可正常解压的 ZIP（文件数量、文件名、内容正确）；`downloads` 中的 ZIP 链接经 `resolve-download` 下载成功；取消/重试/打开所在文件夹可用；重名不覆盖。
6. 隔离：注入一个会 trap / 死循环的测试插件，界面显示错误且应用仍可操作，其他插件不受影响。
7. 停用/卸载：停用后站点与后台任务消失；卸载后插件目录、KV、缓存被清理。
8. 设置：修改下载目录/并发数/代理/主题立即生效并持久化。
9. 质量门禁：`nsh check`、`nsh build`、`nsh test` 通过；Rust 侧 `cargo fmt --check`、`cargo clippy`、`cargo test` 通过；浅/深色真机截图各页验收。

## 12. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 目标站点改版频繁 | 插件失效 | 插件独立发版；`parse` 错误码直达 UI；仓库内 fixture 插件做契约回归 |
| 反爬 / TLS 指纹 / IP 风控 | 插件拿不到数据 | `browser` profile、`gate` 限速、代理设置、`rate-limited` + `retry-after-ms` 提示 |
| Wasmtime 编译时间与包体 | 构建慢、安装包变大 | 精简 features、release LTO；M1 先量测再定是否裁剪；必要时换兼容实现 |
| NSH 混合工程在 Windows 上构建（命令行过长等） | 构建失败 | 保持仓库路径短（必要时镜像到 `C:\dev\vitrine`）；按 NSH 指南拆分 crate 验证 |
| 大文件下载 / 磁盘占满 | 任务失败、磁盘风险 | 流式写盘、取消/重试、磁盘空间与权限错误明确提示 |
| 恶意插件 | 安全风险 | WASM 沙箱 + 主机白名单 + KV 配额 + 安装权限确认 + 无文件/进程权限；签名与市场后置 |
| 版权与合规 | 争议 | 应用只提供工具，不内置站点与内容；由用户自行选择插件来源并承担使用责任 |
| 范围蔓延 | 交付延期 | 按 §1.4 非目标锁定 v0.1.0 范围；P1/P2 放入后续版本 |

## 13. 开放问题（实现期决策）

- 插件市场/签名（v2）：v0.1.0 不做，仅支持本地 `.wasm` 安装；是否内置官方校验公钥、是否支持在线更新源留待 v2。
- 登录站点支持方式：v0.1.0 不支持需要登录的站点（契约预留 `auth-required`，UI 仅提示）；后续在“插件设置 schema”与“独立会话窗口”间评估。
- 是否提供“示例插件”随安装包分发：v0.1.0 决策为**不分发**——示例插件与示例站点仅放仓库 `examples/` 供验收，应用本体不内置任何站点。
- KV 与元数据存储实现：v0.1.0 决策为**按插件分文件**（`plugins/<id>/kv/` 原子写 JSON 文件，16 MiB 配额），未引入 SQLite；设置、下载任务列表同样以原子写 JSON 落盘。
- 图集帖的下载链接与解压密码（实现补充）：已纳入 v1 契约——`download-option.password` 与 `download-info.password` 可静态给出或由 `resolve-download` 覆盖，宿主在下载项、下载中心与完成提示中展示并可复制。

## 14. 术语表

| 术语 | 含义 |
| --- | --- |
| 宿主 Host | Vitrine 应用本体（TSX UI + Rust nshm 服务） |
| 插件 Plugin | 实现 `vitrine:site/site-plugin@1.0.0` 的 WASM Component（`.wasm` 文件） |
| 站点 Site | 一个已启用插件对应的内容源（侧栏里的一项） |
| 帖子 Post | 一个图集或视频帖，含摘要（列表）与详情（媒体、下载项、链接） |
| 媒体 Media | 帖子内的一张图片或一个视频（`media-item`） |
| 宿主导入 `host` | 插件可调用的宿主能力：`fetch` / `gate` / `kv-*` / `now-ms` / `log` |
| 导出 `site-api` | 宿主可调用的插件能力：`manifest` / `list-posts` / `categories` / `detail` / `unlock` / `resolve-download` / `tick` / `on-enable` / `on-disable` |

## 15. v0.2.0：Android 移动端适配（先把手机端做扎实）

> v0.1.0 的非目标“不做手机端”自 v0.2.0 起解除：先支持 **Android**（NSH 0.12.0 Android 宿主，minSdk 26 / targetSdk 36，arm64-v8a APK），iOS 留待后续。

### 15.1 目标与非目标

- 目标：同一套 TSX 代码在手机上可用——紧凑布局、侧栏抽屉、安全区避让、系统返回键、系统文件选择器安装插件、触控友好的灯箱（双指缩放、双击放大、左右滑动切换、底部缩放条）、可点击区域 ≥ 44dp。
- 非目标：不单独写 Android 原生界面；不引入 JS 端的新依赖；不改变 Windows 桌面布局与现有操作习惯；v0.2.0 不做 release 签名发布（默认 debug key 签名 APK）。

### 15.2 响应式断点与设备判定（`src/ui/responsive.ts`）

| 判定 | 规则 | 用途 |
| --- | --- | --- |
| 桌面 / 触控 | `isDesktop()`（`platform.desktop`）、`isTouch()`（取反） | 决定用桌面文件夹动作还是复制路径、灯箱是否显示键盘/箭头提示、文件选择器走 `FileDialog` 还是 `Picker` |
| 紧凑布局 | `isCompact()`：`windowSize().width < 760` | 侧栏收进抽屉、网格降列、内边距收紧、灯箱缩放移到缩放条 |
| 手机 | `isPhone()`：宽度 < 480 | 预留（更小屏的进一步降级） |
| 安全区 | `safeInsets()`（桌面恒 0，否则取 `safeArea()` 的 top/bottom/left/right） | 顶栏/底栏/抽屉/浮层/toolbar 避让刘海与手势条 |

### 15.3 功能需求

1. **壳层**：紧凑布局下侧栏常驻隐藏，各页顶栏最左出现菜单按钮（`menu-button`；覆盖页为 `page-menu-button`，避免与底层常驻的浏览页冲突）打开左侧抽屉（宽度 `min(300, 84% 屏宽)`，半透明 scrim 点击关闭）；`navigate()` 自动收起抽屉。桌面窄窗进入紧凑布局但仍保留桌面动作（按 `isTouch()` 而非 `isCompact()` 区分）。
2. **浏览页**：紧凑布局采用 16px 边距、12px 网格间距、封面高 144；网格列数按可用宽度 720/560/300 阈值取 4/3/2/1 列；搜索框在标题行下方独占一行；刷新与菜单按钮在标题行两侧。
3. **详情页**：媒体高度按屏宽自适应（图片 224、视频 ≤ 384 且 16:9）；下载项、解压密码与 ZIP 提示条纵向堆叠；密码行可换行；顶栏与底部避让安全区；链接行触摸高度 ≥ 40。
4. **灯箱（查看器）**：`isTouch()` 时提示文案改为触控说明；隐藏左右箭头，改由左右滑动切换（|dx| > 60 且 |dx| > |dy| × 1.2）；双指捏合缩放（1×–4×）、双击放大到适应尺寸 ×2.2、放大后可单指拖动；缩放控制移到底部缩放条（`viewer-zoom-bar`，高 48 + 底部安全区），包含缩小/百分比/放大/适应/1:1。
5. **下载与设置**：触控端不提供“打开所在文件夹/下载目录/数据目录”（Android 上系统文件夹无 GUI 入口），改为复制路径按钮（`settings-copy-dir` / `settings-copy-data`，toast 提示“下载目录已复制/数据目录已复制”）；Rust 侧 `downloads::open_folder` 在 `target_os = "android"` 返回明确错误；`default_download_dir` 在 Android 使用 `<数据目录>/downloads`。
6. **插件安装（Android）**：`isTouch()` 走 `Picker.pickFiles({ multiple: false, maxSize: 32 MiB, filters: wasm })` 读取字节，经 `Plugins.inspectBytes(name, bytes)` → `Plugins.installBytes(name, bytes)` 完成检查与安装（nshm 侧新增 `inspect_plugin_bytes` / `install_plugin_bytes`，桌面路径的 `inspect`/`install` 复用同一内部实现）；超过 32 MiB 或 `status === "tooLarge"` 时不读入内存并给出原因；取消选择无任何副作用。
7. **系统返回键**（`BackHandler.on("press")`，仅非桌面平台注册）：优先级依次为 灯箱 → 解锁对话框 → 抽屉 → 详情页 → 组件总览（回设置）→ 其他非浏览页（回浏览）→ 返回 `false` 交系统处理。
8. **触控控件尺寸**：`Button` 触控 sm/md/lg 高 40/44/48；`IconButton` 最小 36（sm）–48（lg）；`Input/SearchInput/Select` 高 44；列表行高 40–48；`Switch` 轨道加宽、拇指放大；`Toast` 紧凑布局横向撑满并避让底部安全区；`Dialog` 紧凑布局自适应宽度（屏宽 − 24）并限制最大高度、内容可滚动、底部按钮可换行。
9. **Android 清单配置**（`nsh.json` → `android`）：`minSdk: 26`、`targetSdk: 36`、`usesCleartextTraffic: true`（插件可声明 `http://` 主机，与桌面行为一致）；`nsh package --target android --abi arm64-v8a` 产出 `Vitrine.apk`。

### 15.4 验收（v0.2.0）

- TSX 无头测试新增 5 条（`PHONE = { platform: "android", width: 390, height: 844, safeArea: { top: 32, bottom: 24 } }`）：
  1. 侧栏收进抽屉，菜单按钮让出安全区，scrim 关闭、进入页面自动收起；系统返回键依次关抽屉 → 设置退回浏览 → 详情退回浏览。
  2. 灯箱紧凑布局：左右箭头隐藏、底部缩放条显示、放大/适应可用、左滑下一张、右滑上一张、返回键关闭灯箱并留在详情页。
  3. 安装插件走 `onPick` 回答的系统文件选择器：`multiple=false`、`maxSize=32 MiB`、按字节 `inspectBytes`/`installBytes`（桌面 `inspect`/`install` 不被调用）；取消无副作用；33 MiB 触发上限错误；非法组件显示宿主给出的原因。
  4. 设置页以复制路径替代文件夹动作（剪贴板与 toast 校验）、下载中心不出现桌面文件夹按钮。
  5. 桌面窄窗（720 宽，`platform: windows`）同样紧凑布局但保留桌面动作。
- 既有 53 条 TSX 用例与 Rust 单测/e2e 全部保持通过（`openApp` 默认 `platform: "windows"`，因为 NSH 无头默认平台是 `ios`）。
- 本地质量门禁：`nsh check`、`nsh build`、`nsh test`（58 项全过）、`cargo fmt --check`、`cargo clippy -D warnings`。
- Android APK 由 CI `package-android` job 构建（本地无 Android 工具链，以 CI 产物为准）。

## 16. v0.2.0：CI 优化

旧流水线单 job 串行（checkout → NSH/Rust → fmt/clippy/cargo test → `nsh check` → `nsh build` → `nsh test` → `nsh package` → upload），主分支一次约 34 分钟，其中 `nsh package` 约 21.5 分钟（release runner 使用 fat LTO + 单 codegen 单元）。

- **并行拆分**：`check`（fmt/clippy/`nsh check`/`nsh build`）、`test`（`nsh test`，已内含 `cargo test`，删除重复的 `cargo test` 步骤）、`package-windows`、`package-android` 四个 job 并行；`release`（仅 `v*` 标签）等两个打包 job 完成后汇总发布。
- **发布 runner 编译加速**：用 Cargo 环境变量覆盖 nsh 生成的 runner profile —— `CARGO_PROFILE_RUNNER_LTO=thin`、`CARGO_PROFILE_RUNNER_CODEGEN_UNITS=16`（不改 `.nsh/rust/Cargo.toml`）。
- **缓存**：`Swatinem/rust-cache` 缓存 `vitrine-native` Cargo；`actions/cache` 以 Rust 输入（`nsh.json`、`nsh.lock`、`ext/vitrine-native/Cargo.toml`、`Cargo.lock`、`src/**`）为键缓存 `target/runner` 与 `.nsh/rust/.built`（Windows/Android 分开键），TSX 改动不命中失效。
- **Android 打包 job**：`native-shell/setup-nsh@v1`（`components: android, android-link-kit`，连同 NSH 安装一起缓存）、Temurin JDK 17、使用 `windows-latest` 预装 Android SDK 并以 `sdkmanager` 安装（`platform-tools`、`platforms;android-36`、`build-tools;36.0.0`、`ndk;27.2.12479018`）、Rust `aarch64-linux-android` 目标；产物 `Vitrine.apk` 与 `Vitrine-android.map` 上传并随 Release 发布。
- **Action 版本**：统一使用各官方 action 的最新主版本（`actions/checkout@v7`、`actions/cache@v6`、`actions/upload-artifact@v7`、`actions/download-artifact@v8`、`actions/setup-java@v6`、`Swatinem/rust-cache@v2`、`dtolnay/rust-toolchain@stable`、`native-shell/setup-nsh@v1`），不再手写 `install.ps1` 安装 NSH。
- **Release**：附加 Windows（`Vitrine.zip`、`Vitrine-setup.exe`、`Vitrine-windows.map`）与 Android（`Vitrine.apk`、`Vitrine-android.map`）产物；`gh release upload --clobber` 支持更新既有 Release。

## 17. v0.3.0：产品化与质量修复

### 17.1 目标

把 v0.1/v0.2 的原型能力收口为可分发、可升级、可解释的产品：修复 Android 真实阻断问题，补齐桌面窗口与安装/更新体验，建立官网、MSIX 分发与签名发布流水线。

### 17.2 问题修复

| # | 问题 | 方案 | 验收 |
| --- | --- | --- | --- |
| 1 | Android 启动分类加载失败：`task 6 panicked with message "event loop thread panicked"` | 根因是 `reqwest` 的默认 `rustls-platform-verifier` 在 Android 依赖宿主 JNI 初始化。`HttpEngine` 改为预配置 rustls：`webpki-roots` 内置根证书、ring 加密提供者、显式 `h2` / `http/1.1` ALPN；UA 带应用版本 | Rust 单测构建 direct/custom/system 三种 client 并校验 ALPN；`nsh test` 全过；CI 产出 v0.3.0 APK |
| 2 | 安装插件缺少过渡动画 | 确认安装后进入 `preparing → installing → done` 分阶段进度面板，成功徽标弹入并停留后收起 | TSX 测试挂起宿主返回，逐阶段断言文案与 68% |
| 3 | 桌面端不要原生标题栏 | `window.titleBar.style = "hidden"`，自绘 `AppTitleBar`（`nsh/base` `TitleBar`）承载拖拽/双击最大化/系统按钮避让与路由上下文 | TSX 测试标题栏、上下文随路由更新与移动端不渲染 |
| 4 | 图集自带的下载链接应放在前面 | 详情页将 `downloads` 区移到标题/摘要之后、正文与媒体之前 | TSX 测试断言「图集下载（2）」< 正文 < 媒体（4） |

### 17.3 产品化功能需求

| 模块 | 需求 |
| --- | --- |
| 应用内自更新 | `nsh.json` 配置 `updater.github` 与 Ed25519 公钥；启动静默检查一次；设置页手动检查、更新说明、带进度下载、桌面立即安装并重启 / 退出时安装、Android 系统安装器、失败重试；侧栏待安装提示；开发运行不请求更新 |
| 更新发布流水线 | tag 构建后运行 `nsh update-manifest` 生成 `latest.json` 与 `latest.json.sig`，与带版本号归档一起上传 Release；`UPDATE_SECRET` 仅存于 GitHub Secrets |
| Android 发布签名 | 固定 release keystore（Secrets `ANDROID_KEYSTORE_BASE64` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS`），每次发布同一密钥，保证应用内自更新可覆盖安装；未配置时回退 debug key |
| MSIX | `nsh package --target windows --format msix` 产出 `Vitrine.msix`；可选证书（`WINDOWS_CERT_PFX_BASE64` / `WINDOWS_CERT_PASSWORD`）签名；未签名包用于 Store 提交或后续签名 |
| 产品官网 | `website/` 单页站点：产品定位、特性、界面截图筛选与灯箱、Windows/Android 下载、插件规范示例、自更新与隐私；`pages.yml` 部署 GitHub Pages |
| 文档 | 新增 `PRIVACY.md`；更新 `CHANGELOG.md`、`README.md`、`DESIGN.md` 动效与收尾清单 |

### 17.4 验收（v0.3.0）

- `nsh check`、`nsh build`、`nsh test`（63 项：36 项 Rust 单测 + 2 项 e2e + 25 条 TSX）全部通过；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过。
- Windows 打包产出 `Vitrine.zip`、`Vitrine-setup.exe`、`Vitrine-windows.map`、`Vitrine.msix` 与带版本号更新归档 `Vitrine-0.3.0-windows-x86_64.zip`。
- Android 打包产出 `Vitrine.apk`（release keystore 签名）与 `Vitrine-0.3.0-android-aarch64.apk`。
- v0.3.0 Release 附带 `latest.json`、`latest.json.sig`；线上 `https://github.com/tiramission/vitrine/releases/latest/download/latest.json` 可被应用读取并通过验签。
- 产品官网部署至 `https://tiramission.github.io/vitrine/`。
- 安全：`keys/update.secret`、`vitrine-keys/` 不入库；仓库只提交 `keys/update.pub`。

## 18. v0.3.1：发布体验与 CI 优化

### 18.1 目标

修复 v0.3.0 用户反馈的四个体验/工程问题，并把仓库变更流程切换为 Issue + PR 管理：

1. 插件安装按钮的加载图标在真机上静止不动；
2. v0.3.0 真机截图左右与底部存在黑边；
3. GitHub Release notes 与 `latest.json` 的 `notes` 被写入整份 `CHANGELOG.md`；
4. CI 结构臃肿（PR / main 也执行 Android/Windows 打包）、缓存路径错误、部分步骤仍在跑自写脚本，需要拆分提速并统一使用公开流行 Action 的最新主版本。

### 18.2 问题与方案

| # | 问题 | 方案 | 验收 |
| --- | --- | --- | --- |
| 1 | 加载图标静止：`Spinner` / `Skeleton` / 不确定进度使用 `animate-spin` / `animate-pulse`，NSH 运行时没有对应 CSS 关键帧 | 新增 `src/ui/Spinner.tsx`：`createMotion({ enter: "spin" })` 绑定到图标容器 `style`；`Button` loading 直接渲染 `Spinner`；`Skeleton` 与不确定态 `ProgressBar` 用 `createMotion({ enter: "glow" })`；`UpdatePanel` 检查中使用 `Spinner` | 全仓无 `animate-spin` / `animate-pulse`；`nsh check` / `nsh test` 通过；DESIGN 动效清单更新 |
| 2 | 真机截图黑边：窗口抓取（`PrintWindow`）得到 1882×1183，其中左/右/下各 11px 为纯黑，有效客户区 1860×1172 | 按有效客户区裁掉黑边，输出 1860×1172 截图并替换 `screenshots/` 与 `website/assets/screenshots/` 副本；文档与官网尺寸说明同步 | 像素扫描四边无黑边；README / DESIGN / 官网标注一致 |
| 3 | Release notes 含全部版本 changelog | `release.yml` 的 `release` job 用 `actions/github-script@v9` 从 `CHANGELOG.md` 只提取当前 tag 的 `## [vX.Y.Z]` 章节写入 `release-notes.md`，同时供 `nsh update-manifest --notes` 与 `softprops/action-gh-release@v3` 的 `body_path` 使用；缺少当前版本章节时失败 | `v0.3.1` Release 正文与 `latest.json` 的 `notes` 仅含 v0.3.1 章节，不含 v0.3.0/0.2.0/0.1.0 |
| 4 | CI 慢且拆分不合理 | 拆为 `.github/workflows/ci.yml`（PR/main：`check` + `test`，文档/官网/截图改动不触发）与 `.github/workflows/release.yml`（tag：`package-windows` + `package-android` 并行 → `release`；支持手动 dispatch 仅打包）；缓存 NSH 真实的 `~/.nsh/cache/rustc`（替换无效的 `target/runner`、`.nsh/rust/.built`）；Windows 一次 `nsh package --target windows --format msix` 产出全部 Windows 产物；Android SDK 用 `android-actions/setup-android@v4`、证书/keystore 用 `timheuer/base64-to-file@v2`、发布用 `softprops/action-gh-release@v3`、说明提取用 `actions/github-script@v9` | PR CI 只跑检查与测试；tag run 打包并行且发布成功；缓存命中后 `nsh test` 与打包 job 编译耗时下降 |

### 18.3 流程与版本

- 从本版本起，仓库变更通过 GitHub Issue 跟踪、PR 评审合并；本轮对应 Issue #1，分支 `fix/v0.3.1-release-polish`。
- 版本号 `0.3.1`、build `4`（`nsh.json`、`ext/vitrine-native/Cargo.toml`、`Cargo.lock`、`nsh.lock` 同步）。
- 文档：`CHANGELOG.md` 新增 v0.3.1 章节；`README.md`、`DESIGN.md`、`PRIVACY.md`、`website/index.html` 更新版本、截图与 CI 说明。

### 18.4 验收（v0.3.1）

- `nsh check`、`nsh test`（63 项）通过；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过。
- 全仓不再使用无效的 `animate-spin` / `animate-pulse` 类；安装插件按钮、更新检查、加载占位与不确定进度使用 NSH 原生 `createMotion`。
- 两张 v0.3.0+ 真机截图尺寸为 1860×1172，左右/上下无黑边，文档与官网引用同步。
- PR CI 只运行 `check` / `test`；tag `v0.3.1` 的 Release 正文与 `latest.json` 的 `notes` 仅含 v0.3.1 章节；Windows / Android 产物与签名清单齐全。

## 19. v0.4.0：移动端体验、下载中心管理与自签名 MSIX

### 19.1 目标

在 v0.3.1 基础上完成用户反馈的五项问题，并交付带自签名证书的 Windows MSIX：

1. MSIX 必须使用自签名证书签名；
2. 移动端体验全面设计打磨；
3. 下载中心支持任务管理；
4. 修复移动端视频打开失败 `media error -2147483648`；
5. 灯箱切图与缩放顺滑。

### 19.2 问题与方案

| # | 问题 | 根因与方案 | 验收 |
| --- | --- | --- | --- |
| 1 | MSIX 未签名 | 用 OpenSSL 生成 `CN=Vitrine` 自签名代码签名证书（RSA 3072 / SHA-256 / 5 年），GitHub Secrets 保存 PFX Base64 与口令；`release.yml` 解码证书、强制 `nsh package --format msix --sign` 并校验签名 Subject，缺少证书直接失败；Release 附带公开证书 `Vitrine-msix-sign.cer` 与安装脚本 `scripts/install-msix-cert.ps1` | 发布流水线产出已签名 `Vitrine.msix` 且签名校验通过；Release 附带公开证书；README/官网提供信任安装步骤 |
| 2 | 移动端体验不佳 | `App.tsx` 修正抽屉层级为面板在左、遮罩在右并避让安全区；`src/ui/` 统一触控尺寸（按钮 44–52dp、输入框 16px 高 48、段落控件增高）；浏览页单列卡片、详情页下载区按钮全宽且图片按比例定高、插件页与设置页、下载中心、更新面板逐页重排；桌面端布局保持不变 | 无头测试覆盖移动端抽屉位置、下载按钮与文件动作差异；设计规范见 `DESIGN.md` §12 |
| 3 | 下载中心不能管理 | `ext/vitrine-native/src/downloads.rs` 新增 `pause`（排队/运行任务暂停并保留进度）、`remove`（活动任务拒绝；已完成可删文件并删记录；其他移除记录）、`clearFinished`（清理所有非活动记录并保留文件）；`DownloadsPage` 增加状态筛选、汇总、暂停/继续/取消/重试/删除/复制路径与密码/批量清理 | Rust 生命周期单测与 TSX 下载管理用例通过，确认框二次确认删除文件与清理记录 |
| 4 | Android 视频 `media error -2147483648` | Android 宿主 `VideoBox` 对无 scheme 的本地绝对路径 `Uri.parse` + `MediaPlayer.setDataSource` 解析失败；`src/media-path.ts` 的 `mediaFileUri` 在 Android 上把本地路径逐段编码为 `file://` URI，桌面保持原样；`videoErrorText` 将播放器错误码映射为中文提示；`VideoPlayer` 错误层与重试按钮优化触控尺寸 | 纯函数测试覆盖 Android 空格/中文路径、已编码 URI、content URI 与桌面路径；无头测试覆盖视频详情；真机需安装 APK 复验 |
| 5 | 灯箱切图缩放不顺滑 | Android 原生 `Box` 的 `pinch` 属性通过 `transformGesture` 连续更新状态但不逐帧派发 `onPinch`；改为 `pinch={{ scale: pinchScale }}` 绑定 `createAnimatedValue(1)` 直接驱动画面 transform，`onPinchEnd` 才提交缩放并复位；滚轮/触控板按触点锚定缩放，双击触屏切换；`dimsCache` 与沿用上一张尺寸避免切图白屏、预热相邻图片；紧凑底栏只保留缩放条 | 无头测试覆盖缩放/切图/键盘导航；真机触控跟手度需安装 APK 复验 |

### 19.3 流程与版本

- 本轮通过 GitHub Issue #5（MSIX 自签）、#6（移动端打磨）、#7（下载中心管理）、#8（Android 视频）、#9（灯箱顺滑）跟踪，PR #10 合并 MSIX，后续集成分支合并 v0.4.0。
- 版本号 `0.4.0`、build `5`（`nsh.json`、`ext/vitrine-native/Cargo.toml`、`Cargo.lock`、`nsh.lock` 同步）。
- 文档：`CHANGELOG.md` 新增 v0.4.0 章节；`README.md`、`DESIGN.md`、`PRIVACY.md`、`website/index.html` 同步版本与说明。

### 19.4 验收（v0.4.0）

- `nsh check`、`nsh test`（66 项：37 项 Rust 单测 + 2 项 Rust e2e + 27 条 TSX 无头测试）通过；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过。
- 发布流水线产出带 `CN=Vitrine` 自签名证书的 `Vitrine.msix`，签名校验通过，Release 附带公开证书。
- Android 本地视频路径转换与错误文案由纯函数测试覆盖；下载中心筛选、暂停/继续、删除文件、清理记录与移除任务由无头测试覆盖。
- 受限于当前环境无 Android 真机：Android 真机上的视频播放、触控灯箱缩放跟手度与各页面视觉需在真机安装 v0.4.0 APK 后复验。
