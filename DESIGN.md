# Vitrine 设计系统（DESIGN）

> 方案 **流光 Luma**（v0.6.0 起，替代 v0.5.x「纸墨 Atelier」）。本文件是界面实现的唯一设计依据：主题令牌、控件层约定、导航与信息架构、各页规范、动效清单与验收记录都在这里；更早版本（Atelier、Prism、暖白画廊）的设计记录见 Git 历史与 `CHANGELOG.md`。

## 1. 设计主张

- **作品为主角，界面退到边缘**：冷白中性画布（浅色）与近黑石墨画布（深色），chrome 极简；艺术与媒体内容全出血呈现，不做白卡边框、阴影或装饰性渐变。
- **电光蓝只做强调**：`highlight` / `brass` 为电光蓝（浅色 `#2f6bff` / 深色 `#6b93ff`），只用于选中态、链接、主强调按钮与关键提示；普通正文与结构保持中性。
- **两种节奏**：浅色界面是安静的作品索引（瀑布流与干净列表），进入查看器后是近黑暗房；WIT 页在浅色页面里嵌入近黑代码窗，形成清晰的技术阅读面。
- **结构清晰**：桌面宽窗为「68px 左侧图标导轨 + 48px 顶栏 + 主内容区」；桌面窄窗退化为单顶栏；移动端为 edge-to-edge 内容 + 底部 5 栏 Dock。
- **协议优先**：页面只消费 `PluginMeta` / `InstallPreview` / `Features` / `PostSummary` / `PostDetail` / `MediaItem` / `DownloadOption` / `PostLink` / `Category` / `Page` 字段；`features.*` 真实控制入口显隐；不引入协议外元数据。WIT 页展示的 `wit/site-plugin.wit` 是唯一契约原文。

## 2. 主题令牌（颜色）

颜色只存在于 `theme/vitrine.json`（`nsh.json` 的 `theme`），页面与组件不得出现 raw hex。TS 侧 `src/ui/tokens.ts` 只保存尺寸、圆角与语义类名。

| 角色 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `background` | `#f4f4f6` 冷白 | `#0e0e10` | 应用画布、页面底色 |
| `foreground` | `#111113` 石墨 | `#f4f4f6` | 标题、正文 |
| `card` / `popover` | `#ffffff` | `#17171a` | 卡片、弹层、对话框、Toast |
| `primary` / `primary-foreground` | `#111113` / `#f6f6f8` | `#f4f4f6` / `#111113` | 主按钮、高对比操作 |
| `secondary` / `muted` / `accent` | `#e9e9ed` / `#eeeef1` / `#e8e8ec` | 对应深色中性阶 | 次级填充、悬停洗色 |
| `muted-foreground` | `#85858e` | 深色 muted | 副标题、说明、元信息 |
| `border` / `input` / `ring` | `#e2e2e6` / `#d5d5db` / `#2f6bff` | `#2a2a30` / 深色 input / `#6b93ff` | 描边、输入框边、焦点环 |
| `sidebar` | `#ededf0` | 深色 sidebar | 桌面导轨底色与导航容器 |
| `highlight`（=`brass`） / `highlight-foreground` | `#2f6bff` / `#ffffff` | `#6b93ff` / `#111113` | 电光蓝：选中筛选、强调按钮、链接与关键动作 |
| `success` / `warning` / `destructive` | `#22a565` / `#c9832a` / `#dc3d43` | 相应深色亮度阶 | 状态、警告、错误 |
| `viewer` / `scrim` / `on-media` | `#0a0a0c` / `#050506` / `#f4f4f6` | 同左 | 查看器暗房、遮罩、媒体上文字 |
| `viewer-panel` / `-foreground` / `-muted` / `-border` | `#141418` / `#f4f4f6` / `#9696a0` / `#28282f` | 同左 | 查看器暗色信息抽屉、缩略图条与分隔线 |
| `code-bg` / `code-bar` / `code-border` | `#111113` / `#17171a` / `#29292f` | 同左 | WIT 页近黑代码窗、头尾栏与描边 |
| `code-fg` / `code-line` / `code-comment` | `#e6e6eb` / `#5b5b65` / `#73737e` | 同左 | 代码正文、行号、注释 |
| `code-keyword` / `code-string` / `code-number` | `#7ea6ff` / `#b8d68c` / `#e6b26b` | 同左 | WIT 语法高亮 |

## 3. 形状、字体与密度

- **圆角**：控件与输入框 `10px`（`--radius`）；内容卡片 / 代码窗 `14px`（`--radius-card`）；底部弹层 / 对话框 `16px`（`--radius-sheet`）；标签与徽章 `4px`（`RADIUS.tag`，无 `RADIUS.pill`）；图片容器与查看器面板按场景 10–14px。
- **字体**：无衬线栈 `Manrope → Noto Sans SC → Source Han Sans SC → Microsoft YaHei UI → Microsoft YaHei → PingFang SC → Segoe UI Variable → system-ui`；等宽 `JetBrains Mono → Cascadia Mono → Consolas`。标题半粗（semibold）并收紧字距（tracking-tight），数字 `tabular-nums`。
- **字号**：桌面页面标题 28px、区块标题 14–16px、正文 13–14px、元信息 11–12px；紧凑页面标题 24px；触控输入框 16px；WIT 代码 12px（移动端 11px）、行高 19px，行号 11px。
- **尺寸令牌（`src/ui/tokens.ts`）**：`RAIL_WIDTH = 68`（桌面宽窗左侧导轨）、`TOP_NAV_HEIGHT = 48`（顶栏，同时是 `nsh.json window.titleBar.height`）、`DOCK_HEIGHT = 62`（移动端底部 Dock，另加安全区）、`COVER_ASPECT = 1.4`（封面基准比例）；`VIEWER` 信息抽屉宽 300、缩略图条高 72。
- **间距**：PageTop 桌面左右 32 / 上 28，紧凑左右 16–20；浏览页桌面 gutter 28；设置页单列最大宽度 820；来源页最大宽度 880；详情约 880；WIT 页最大宽度 1320（左索引 214 + 右侧代码区）。
- **断点**：`COMPACT_BREAKPOINT = 760`；`< 480` 为手机收紧（`isPhone`）；`isWideDesktop()` 仅在非紧凑且宽 ≥ 960 时启用桌面导轨；`viewportWidth()` 返回主内容可用宽度（宽桌面扣除 `RAIL_WIDTH`）；触控与安全区按 `isTouch()` / `safeInsets()` 区分。

## 4. `src/ui/` 控件层

所有页面只能组合 `src/ui/` 控件与布局原语；图标只用 `src/ui/Icon`（Lucide SVG）；颜色只用语义类名或 `token()`。

- **Button / IconButton / ButtonRow**：10px 圆角，无阴影；变体 `primary`（石墨 / 深色米白）、`secondary`、`outline`、`ghost`、`brass`（电光蓝强调）、`danger`；尺寸 `sm`（h-8）/ `md` / `lg`，触控自动放大到 44–52dp；IconButton 圆角方钮 + tooltip。
- **Input / SearchInput / Field**：10px 圆角、无阴影；聚焦为 `ring` 电光蓝环；Field 提供标签、说明与错误文案。
- **Segmented / Select / Switch / Slider**：分段选择小圆角分段，选中态清晰；Select 弹层 10px 圆角；Switch 高对比轨道；Slider 支持 `media` 模式与进度条（电光蓝）。
- **Feedback**：`ProgressBar`（确定 / 不确定脉冲，支持 `brass | success | undefined`）、`Spinner`、`Skeleton`（glow 脉冲）、`Badge`（4px 扁平标签、弱底色）、`Surface`（14px 卡片、无阴影）、`EmptyState` / `ErrorState`、`Banner`。
- **Dialog**：包装 `nsh/base Dialog`，16px 圆角、`bg-popover`、紧凑自适配、内部可滚动；`confirmAction` 走系统 `AlertDialog`。
- **Toast**：底部紧凑圆角卡片，`bg-popover`，支持动作按钮；紧凑布局让位 Dock（`bottom 68 + safe`）。

## 5. 导航与信息架构

- **桌面宽窗（`isWideDesktop`）**：左侧 `DesktopRail`（宽 68，`bg-sidebar`，细右边框）承载五个图标导航：`nav-browse`（浏览）、`nav-plugins`（来源）、`nav-downloads`（下载，带任务计数）、`nav-wit`（WIT 协议）、`nav-settings`（设置），底部 `rail-install` 或状态区；右侧为单行 `TopNav`（`nsh/base TitleBar` 48px，`app-title-bar`，含 `top-nav` 标识）：品牌块（`Vitrine` + `titlebar-context` 显示当前路由上下文，如「浏览 · 示例站点」「图集详情」「WIT 协议」）、搜索框 `browse-search`、更新提示 `sidebar-update` 与添加来源动作 `nav-install`。
- **桌面窄窗（非紧凑但 width < 960）**：隐藏左侧导轨与 `top-nav` 标识，保留单个 48px 融合 `app-title-bar` 承担窗口拖拽与品牌 / 上下文，主内容保持可用；不出现两层顶栏。
- **移动端（`isCompact`）**：不显示桌面标题栏；`CompactHeader` 为 22px 文字品牌 + 搜索框 + 刷新等动作；底部 `MobileDock`（高 62 + 安全区，`bg-card/95`、顶部细边框）为 5 栏导航：浏览 / 来源 / 下载 / WIT / 设置，保留计数与既有 testID。
- **路由**：`browse / detail / downloads / plugins / settings / gallery / wit`；浏览页常驻底层，其余页面为全屏覆盖层。打开筛选弹层、查看器、详情时隐藏紧凑 Dock。系统返回键顺序：`查看器 → 解锁框 → 筛选弹层 → 详情 → 组件总览 → 其他页面（含 WIT） → 浏览页`。
- **空画廊**：无已启用来源时，浏览页显示中性空态（安装插件 / 查看插件规范）；停用最后一个来源立即回到该状态。

## 6. 页面规范

### 6.1 浏览页（BrowsePage）
- **全出血瀑布流**：无 Bento、无统计磁贴、无焦点图集、无继续浏览卡。桌面 `BrowseHead` 以 28px 大标题展示「全部作品」/ 当前分类 / 搜索词；工具条透明极简，首屏直接进入作品流。
- **工具条**：`browse-toolbar`（高度 ≤60，首卡紧接工具条）：`browse-source` 来源切换、`browse-filter` 筛选（有筛选时电光蓝 `bg-highlight` 填充并带数量）、当前摘要 `当前：${site} · 全部图集` 或激活筛选 chip（`browse-active-filters`、`browse-clear-all`）、结果汇总 `browse-results-summary` 与刷新 `browse-refresh`。
- **筛选弹层 `FilterOverlay`**：`filter-sheet`、`filter-sheet-scrim`、`filter-sheet-close`；桌面居中 `max-w-[660px]`、内部 `Scroll` 使用 `maxHeight` 自适应，底部「清除筛选」+「查看结果」，点选不自动收起；紧凑为底部圆角弹层，选中自动收起。`BrowseFilters` 选中态统一为电光蓝高亮（`bg-highlight/border-highlight`、`text-highlight-foreground`）。标签桌面预览 8 项 / 触控 5 项，超出提供展开 / 收起。
- **来源弹层 `SourceOverlay`**：`source-sheet`、`source-sheet-scrim`、`source-sheet-close`、`source-sheet-scroll`；列表由启用插件生成（`site-${id}`），高度随数量收缩，超过上限才滚动。
- **瀑布流卡片 `PostCard`**：去掉白卡边框与阴影，改为圆角 12px 图片块（`post-${id}` / `post-cover-${id}`），图片下方为标题、日期与数量 / 类型元信息（不再用 Badge 标签）；使用 `MASONRY_RATIOS` 与 `coverHeight(width, index)` 形成错落列高，`masonryColumns(items, cols)` 将卡片分配到桌面 5 / 紧凑 2–4 列；保留 35ms 错峰淡入；`SkeletonGrid` 为瀑布流骨架。
- **分页与搜索**：320ms 搜索防抖、滚动复位、错误重试；滚动加载更多仅在 `e.offset.y > 24 && remain < 320` 时触发；空态区分「空画廊」「这个站点还没有内容」「没有匹配的图集」；从详情返回保留滚动位置、已加载页与筛选。

### 6.2 来源页（PluginsPage）
- 标题「来源」，副标题「用 .wasm 插件添加画廊来源」；桌面右上 / 手机顶栏安装按钮（`install-plugin`），检查文件时显示 loading。
- 单列 `max-w-[880px]` 列表；顶部虚线「添加来源」入口（`add-source-card`），下方为插件卡（`plugin-${id}`）。
- 插件卡保留：中性图标块、名称、版本、id · 作者、开关（`plugin-switch-${id}`）、简介、功能徽章、权限摘要（`plugin-permissions-toggle-${id}` / `plugin-permissions-${id}`）、安装信息、日志（`plugin-logs-${id}`）与卸载（`plugin-uninstall-${id}`）。
- 保留安装预览（`install-dialog`）、确认与真实进度、检查失败、日志复制 / 清空与空态引导；所有宽度计算使用 `viewportWidth()` 避免桌面导轨导致溢出。

### 6.3 详情页（DetailPage）
- 顶部 48px 栏：返回（桌面 Button / 手机 IconButton，`detail-back`）与打开原帖（`detail-open-source`）。
- 文章式阅读：overline「图集详情 · 日期」+ 密码 Badge（如有）→ 标题 24/30 semibold → 分类 / 标签小圆角 chip（`detail-cat-${id}`）→ 摘要 → 下载区前置（`detail-downloads`）→ 打开原帖 / 复制来源链接 → 正文 → 媒体区（`download-album` 主按钮）→ 相关链接（`detail-link-${i}`）。
- 下载项 `DownloadRow`：图标块 + 文件名 / 体积 / 地址、解压密码行可复制、单个下载按钮（桌面右侧、手机全宽；`download-option-${i}`）。
- 媒体块：图片桌面 16:9 / 手机 contain（`media-${i}`、`media-open-${i}`、`media-download-${i}`）；视频使用 `VideoPlayer`（`video-${i}`）；密码帖未解锁显示解锁卡（`detail-unlock`）；加载 Skeleton、失败 `ErrorState`。

### 6.4 查看器（ViewerOverlay / VideoPlayer）
- **暗房根**：`bg-viewer` 全窗口；顶部暗色透明头部显示 `viewer-counter`、标题与手机 caption，右侧为缩放 / 适应 / 1:1 / 信息开关 `viewer-info-toggle` / 下载 `viewer-download` / 关闭 `viewer-close`；`MediaButton` 为透明圆角按钮。
- **桌面信息抽屉**：默认展开右侧宽度 300 的暗色抽屉（`viewer-info`，`bg-viewer-panel` + `border-l`），显示当前作品、序号 / 类型 / 原始尺寸、说明、电光蓝「下载当前媒体」（`viewer-download-info`）与快捷键提示；点信息开关可收起 / 展开；舞台 `chrome()` 的 side 边距随抽屉宽度变化（104 / 404），bottom 为 32 + 缩略图条 72。
- **桌面缩略图条**：舞台下方 72px 高暗色条 `viewer-thumbs`，44×44 缩略图（`viewer-thumb-${i}`，当前项电光蓝 `border-highlight`），点击 `viewerJump(index)` 直接跳转并预热邻图。
- **移动端信息抽屉**：默认收起；点击信息开关后在底部展开圆角暗色面板（`viewer-info`，位于缩放条上方并避让安全区），展示标题、序号 / 类型、说明与全宽「下载当前媒体」按钮。
- **图片舞台 `ViewerImageStage`**：`<Image>` 只在有效路径分支中创建一次，加载尺寸与缩放 / 平移仅更新样式绑定（`fadeDuration={0}`），避免大图闪烁；支持双指捏合 1–4×、双击放大、放大后拖动、左右滑动切图；保留 `viewer-image` / `viewer-prev` / `viewer-next` / `viewer-zoom-*` / `viewer-fit` / `viewer-actual`。
- **视频 `VideoPlayer`**：
  - 暗色舞台 + 准备 / 播放提示 / 缓冲 / 错误浮层；暗色播放条、方形圆角次按钮、主播放圆钮、等宽时间与进度 / 音量滑块；保留 15 秒无进度超时兜底与 `video-*` testID。
  - **播放策略**：`prefersRemotePlayback(os, url)` 仅在 Android 的 `http(s)` 视频上优先远端直连（`sourceMode="remote"`，交给 NSH 原生 `<Video>` 处理重定向 / HLS），失败自动切 `content`，再失败 Android 回退 `file`；其他平台保持本地缓存优先。错误层提供重试与浏览器打开；HLS / DASH 额外提示；`videoErrorText` 映射可读错误原因。

### 6.5 下载中心（DownloadsPage）
- PageTop 标题 + 右侧打开目录 / 复制路径；状态筛选 `Segmented`（`downloads-filter`，桌面 360px）+ 汇总文本。
- 任务卡 `task-${id}`：中性图标块、标题 semibold、状态文案、进度条、速度 / 文件信息、解压密码与错误 / 路径块统一中性底；暂停 / 继续 / 取消 / 重试 / 删除文件 / 打开文件夹 / 复制路径 / 移除记录 / 清理已结束记录保留。
- **滚动稳定性**：`downloads-scroll` 只在空态 / 列表态切换时挂载，内容在 `Scroll` 内响应式更新，500ms 轮询不重建 `Scroll`；紧凑底部预留 76 + 安全区。

### 6.6 设置页（SettingsPage）
- **单列安静分组**：最大宽度 820（`viewportWidth()` 扣导轨与边距），自上而下为下载、网络、外观、媒体缓存、数据与诊断、关于与更新；紧凑底部预留 82 + 安全区。
- 每节 `Section` 为无底中性图标 + semibold 标题 + 分隔线；`PathBox` 为 10px 圆角中性底；主题 Segmented（`settings-theme-*`）立即应用；`settings-version` 保持单行 `v0.6.0 · build 12 · NSH 0.12.0`；外链增加「WIT 协议」入口（`settings-wit`）直达 WIT 页。
- 代理校验、并发 1–4、缓存上限与清理、诊断刷新、外链与 toast 保持原行为；`UpdateNotes` 使用 `nsh/base TextView` 渲染 Markdown。

### 6.7 WIT 协议页（WitPage，v0.6.0 新增）
- 路由 `wit`，标题「WIT 协议」，副标题「站点插件接口定义 · vitrine:site@1.0.0 · 宿主与插件共享的唯一契约」；内容来自 `src/wit-source.ts`（由 `scripts/sync-wit.mjs` 从 `wit/site-plugin.wit` 生成，340 行 / 14 records / 6 enums / 17 函数）。
- **复制入口（两端必须有）**：PageTop 右上角 `wit-copy-top`（手机文案「复制协议」，桌面「复制完整协议」）+ 代码窗底部 50px 栏 `wit-copy`（电光蓝主按钮「复制完整协议」）；两者都调用 `copyText(WIT_SOURCE, "完整 WIT 协议已复制")`，复制完整原文。移动端代码窗高度随窗口自适应（`max(180, min(360, height - TOP_NAV_HEIGHT - 520))`），390×844 下两个复制入口都在首屏可见，不依赖滚动。
- **桌面**：左侧 214px 接口索引（`wit-toc-package` 行 1 / `types` 行 4 / `host` 行 274 / `site-api` 行 304 / `world` 行 337），显示源文件路径与权限说明；右侧近黑代码窗（`bg-code-bg`、`border-code-border`，圆角 14px）。代码窗头部 44px 显示 `wit/site-plugin.wit` 与统计 `340 LINES · 14 RECORDS · 6 ENUMS · 17 FUNCS`；底部栏显示包名与字符数 + 电光蓝复制按钮。点击索引调用 `codeRef.scrollTo` 按节跳转并高亮当前节。
- **移动端**：顶部 4 个紧凑统计块（`340 LINES / 14 RECORDS / 6 ENUMS / 17 FUNCS`）+ 换行目录（`wit-toc-*`）；代码窗自适应高度（390×844 约 276px，上限 360 / 下限 180），行号 `001`–`340` 逐行渲染并语法着色（关键字蓝、字符串绿、数字橙、注释灰）；为避免长行截断，移动端代码内容使用固定宽度并支持横向滚动，行高固定保证目录跳转精准。

### 6.8 组件总览（GalleryPage）
- 路由 `gallery`，标题「界面组件总览」；展示流光 Luma 色板（冷白 / 石墨 / 电光蓝、code 与 viewer-panel 令牌）、按钮各变体、Badge、Spinner、Dialog 示例与圆角规范；保留 `gallery-page` / `gallery-back` / `gallery-dialog`。

## 7. 动效令牌与按屏动效清单

**令牌**（`src/ui/motion.ts`）：`instant 120ms` / `fast 180ms` / `base 240ms` / `slow 360ms` / `slower 500ms`；进入 `ease-out`，以颜色与透明度过渡为主。`motionClass()` 在 `reduceMotion()` 为真时返回 `transition-none`；Skeleton / 不确定进度条使用 `createMotion({ enter: "glow" })` 原生脉冲；Dialog 使用 `nsh/base` 原生 `animation="fade"`。

| 屏幕 | 状态变化 | 动效实现 | 减少动态效果 |
|---|---|---|---|
| 全局壳层 / 导轨 / 顶栏 / Dock | 导航项悬停 / 选中、按钮按压 | 颜色 `instant`；选中项电光蓝高亮；按压 `scale 0.97` / IconButton `0.94` | 无过渡 |
| 全局壳层 | Toast 出现 / 消失、Dialog 开关 | Toast 颜色与透明度 `fast`；Dialog 原生 `fade` | 由原生层即时显示 |
| 浏览页 | 作品卡错峰出现、悬停、筛选 / 来源弹层 | 卡片 35ms 错峰淡入；悬停仅轻微透明度 / 图片缩放；弹层即时挂载 / 卸载 | 错峰淡入取消，即时显示 |
| 浏览页 | 搜索防抖、加载更多、Skeleton | 搜索 320ms 防抖；Skeleton 与不确定进度 glow 脉冲；确定进度宽度 `base` | 脉冲由原生层控制 |
| 来源 / 设置 / 下载 | 列表、开关、筛选、进度 | 颜色 `instant`；Switch 颜色过渡；进度宽度 `base` | 无过渡 |
| 详情 / 查看器 | 返回、下载、媒体按钮、切图、抽屉与缩略图 | 颜色 `instant`、按压反馈；查看器即时切换，图片 `fadeDuration=0`，缩放 / 平移只更新样式绑定；信息抽屉即时显隐 | 手势缩放保留 |
| WIT 页 | 目录跳转、复制反馈 | `Scroll.scrollTo({ animated: true })` 平滑滚动；Toast 复制成功反馈；代码窗口即时渲染 | 由 Scroll / 原生层即时跳转 |
| 视频播放器 | 准备 / 播放提示 / 缓冲 / 失败浮层 | 浮层即时显隐；主按钮颜色 `instant`、按压反馈；滑块即时跟手 | 无过渡 |
| 解锁对话框 | 打开 / 校验失败 / 解锁成功 | 同全局 Dialog `fade`；错误文案即时更新 | 同上 |

## 8. 可访问性

- 所有可点 `View` 具备 `role="button"`、`focusable` 与 `accessibilityLabel`；开关、筛选 chip、缩略图提供 `accessibilityState`（`selected` / `expanded` 等）；IconButton 必有 `label` 并生成桌面 tooltip。
- 键盘焦点环统一 `FOCUS_RING`（2px `ring` 电光蓝 + 偏移）；桌面保留 Esc / ←→ / Ctrl+滚轮 / 0 / 1 等快捷键。
- 触控目标：按钮最小 44dp，IconButton 44–48dp，筛选 chip 44dp，Dock 单项 48px 高；输入框 16px 防系统缩放。
- 对比度：浅色石墨主按钮 / 深色米白主按钮使用对应 `primary-foreground`；电光蓝强调使用 `highlight-foreground` 配对；暗房文字使用 `on-media` / `viewer-panel-foreground`；代码高亮色在 `code-bg` 上保持可读。
- 状态不依赖颜色单独表达：密码帖有锁图标 + 文案，下载状态有文字标签，错误有标题 + 说明 + 重试，选中导航带文字 / 图标与高亮双重提示。

## 9. 收尾检查（Finishing checklist）

- [x] 页面与组件无 raw hex；颜色全部引用 `theme/vitrine.json` 语义令牌或 `token()`。
- [x] 页面只组合 `src/ui/` 与布局原语；图标全部来自 `ui/Icon`。
- [x] 浅色 / 深色两套主题在桌面与紧凑布局下逐页检查：浏览、来源、详情、查看器、筛选 / 来源弹层、下载中心、设置、WIT 页。
- [x] 浏览页全出血瀑布流无白卡边框；工具条高度 ≤60、首卡紧接工具条；筛选选中态为电光蓝。
- [x] 桌面宽窗有 68px 导轨 + 48px 顶栏；桌面窄窗不出现 `top-nav` 双层顶块；移动端 5 栏 Dock 且筛选 / 详情隐藏 Dock。
- [x] 查看器桌面默认暗色信息抽屉 + 底部缩略图条，移动端可展开底部暗色抽屉；原有缩放 / 切图 / 视频 / 返回键交互不回归。
- [x] WIT 页桌面与移动端均有复制完整协议入口（顶部 + 代码窗底部）；复制内容严格等于 `WIT_SOURCE`；移动端代码可横向滚动查看长行。
- [x] 空 / 加载 / 错误 / 空结果 / 加载更多失败 / 加载到底状态齐备；`features.*` 控制对应 UI 显隐。
- [x] 紧凑布局筛选弹层不被 Dock 遮挡；详情下载按钮全宽；设置页单列不溢出；下载中心滚动位置稳定。
- [ ] Android 真机 / 模拟器实机验证（当前不可用，见 §10）。

## 10. 验证记录与未决

- **自动化**：`nsh check` 通过；`nsh build` 通过；`node scripts/sync-wit.mjs --check` 通过（340 行）；`nsh test` 全量通过（**75 项**：39 项 Rust 单测 + 3 项 Rust e2e + 33 条 TSX 测试）。新增 / 更新覆盖：桌面导轨 + 顶栏布局与导航、移动 5 栏 Dock 与返回键、流光 Luma 查看器信息抽屉开关 / 缩略图条、WIT 页桌面与移动端（移动端首屏同时显示顶部复制与 Dock 上方的底部复制按钮，无需滚动；断言剪贴板等于完整 `WIT_SOURCE`）、版本 `v0.6.0` / `build 12` 断言、既有浏览 / 详情 / 下载 / 插件 / 设置 / 更新 / 移动端测试全部保持通过。
- **截图验收**：`screenshots/luma/` 与 `website/assets/screenshots/luma/` 共 23 张真实截图（真实 Windows 宿主渲染 + 真实 `vitrine-native` 后端 + 真实 `fixture-site` 插件，本地 HTTP 站点）：桌面 1360×900 逻辑窗口（物理 2040×1350 @1.5× DPI）浅 / 深色 13 张——浏览浅 / 深、WIT 浅 / 深、查看器、详情、来源、筛选 / 来源弹层、设置浅 / 深与下半、下载中心；紧凑 390×844 逻辑窗口（物理 585×1266 @1.5× DPI）浅色 10 张——浏览、筛选、详情、查看器与信息抽屉、WIT、来源、下载、设置与下半。已逐组人工检查：Luma 冷白 / 石墨 / 电光蓝、无胶囊 / 无嵌套卡片、桌面导轨 + 顶栏、移动端 5 栏 Dock、查看器暗色抽屉与缩略图条、移动端 WIT 顶部「复制协议」与代码窗底部电光蓝「复制完整协议」首屏同时可见（据此将移动端代码窗从固定 498px 改为 180–360px 自适应）。紧凑布局采集时临时调整 `nsh.json` 窗口尺寸并已还原；README 截图表与官网 `website/index.html`（v0.6.0 Luma 文案、WIT 特性卡、`assets/screenshots/luma/*`）已同步。
- **未决 / 限制**：本机无 Android 设备或模拟器，Android 紧凑布局与视频播放链路仅通过 Windows 宿主紧凑渲染、纯函数单测与宿主实现检查验证；「Android HTTP(S) 远端直连优先」会绕过宿主代理与部分 Referer，仅在失败时回退宿主缓存，真实机型兼容性待安装 APK 后复验。`ubuntu-latest` Android 打包 workflow 需在推送后由 GitHub Actions 实测。

## 11. 版本记录

- **v0.6.0 流光 Luma（Issue #32）**：整体替换 v0.5.1 纸墨 Atelier —— 冷白 / 石墨 / 电光蓝主题令牌并新增 `code-*` 与 `viewer-panel-*` 令牌；桌面 68px 图标导轨 + 48px 顶栏、移动端 5 栏 Dock；浏览页全出血瀑布流与 28px 标题；查看器暗房 + 底部缩略图条 + 桌面 / 移动暗色信息抽屉；来源、下载、设置（单列）、详情、组件总览同步 Luma 文案与宽度令牌（`viewportWidth()` 扣导轨）；新增 WIT 协议页（桌面索引 + 近黑代码窗 / 移动 4 统计 + 换行目录 + 横向滚动代码 + 自适应高度保证顶部与底部复制入口首屏可见）与 `scripts/sync-wit.mjs` 同步校验、CI 检查；补齐 `CONTRIBUTING.md` 并升版本至 v0.6.0 / build 12（测试 75 项；23 张 Luma 真实截图与官网同步）。
- **v0.5.1 去胶囊化与顶栏融合（Issue #30）**：移除 `RADIUS.pill`，新增 `RADIUS.tag`；设置页紧凑扁平分组、版本单行、次要操作 ghost；更新面板去嵌套卡片；删除独立 `AppTitleBar`，以单个 48px `nsh/base TitleBar` 融合顶栏。
- **纸墨 Atelier（v0.5.0，Issue #22–#28）**：全量替换 Prism 设计系统与页面布局；浏览页去 Dashboard 化；详情文章式阅读；查看器移除白色信息卡；来源 / 下载 / 设置 / 组件总览中性化；`VideoPlayer` 重写并增加 Android 远端直连优先；Android CI 迁至 `ubuntu-latest`。
- **整体体验优化（v0.4.4，Issue #20 / PR #21）**：设置页更新说明 Markdown；修复下载中心移动端滚动重建与并发竞态；统一收紧密度。
- **Prism（v0.4.3，Issue #16）**：雾白 + 钴蓝 + 橘红、Bento 首屏与胶囊控件，已于 v0.5.0 被纸墨 Atelier 替代；更早设计见 Git 历史。
