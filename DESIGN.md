# Vitrine 设计系统（DESIGN）

> 方案 **纸墨 Atelier**（自 v0.5.0 / Issue #24–#27 起替代 Prism）。本文件是界面实现的唯一设计依据：语义令牌、组件层约定、各页信息结构、动效清单与验收检查都在这里；更早版本（Prism、暖白画廊）的设计记录见 Git 历史与 CHANGELOG。

## 1. 设计主张

- **气质**：暖中性纸面、单一墨色作主前景、低饱和铜色只用于警告 / 小强调；无渐变装饰、无大面积彩色磁贴、无胶囊叠层，偏编辑与阅读的安静感。
- **结构**：桌面为「48px 融合 TitleBar（品牌与路由上下文 + 文字 Tab + 搜索 + 动作）」；紧凑布局为「紧凑品牌头 + 贴底全宽四项导航」（桌面窄窗保留仅品牌与上下文的 TitleBar 以便拖拽窗口）。
- **内容优先**：浏览页首屏直接是工具栏与作品网格，不做 Bento / 统计 / 焦点 / 继续浏览等 Dashboard 装饰；详情页先给标题、摘要与下载，再给正文与媒体。
- **克制交互**：圆角收紧（控件 10 / 卡片 14 / 弹层 18），阴影去除，边线表达层级；状态用文字 + 中性徽章表达，危险 / 成功 / 警告才着色。
- **协议优先**：页面只消费 `PluginMeta` / `InstallPreview` / `Features` / `PostSummary` / `PostDetail` / `MediaItem` / `DownloadOption` / `PostLink` / `Category` / `Page` 字段；`page.total`、`category.count` 缺失时降级展示；`features.*` 真实控制入口显隐；不引入协议外元数据。

## 2. 主题令牌（颜色）

颜色只存在于 `theme/vitrine.json`（`nsh.json` 的 `theme`），页面与组件不得出现 raw hex。TS 侧 `src/ui/tokens.ts` 只保存尺寸、圆角与语义类名。

| 角色 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `background` | `#f7f6f2` 暖纸白 | `#111110` | 应用画布、页面底色 |
| `foreground` | `#191918` | `#f1efe9` | 标题、正文 |
| `card` / `popover` | `#ffffff` | `#181816` / `#1d1c1a` | 卡片、弹层、对话框、Toast |
| `primary` | `#1d1d1b` 墨色 | `#ece9e0` 米白 | 主按钮、选中筛选、激活下划线、开关轨道 |
| `primary-foreground` | `#fbfaf7` | `#171715` | 主色上的文字与图标 |
| `secondary` / `muted` / `accent` | `#ecebe6` / `#f0efea` / `#e9e7e1` | `#24231f` / `#1e1d1a` / `#292822` | 标签 chip、次级填充、悬停洗色 |
| `muted-foreground` | `#6e6d67` | `#a29f96` | 副标题、说明、元信息 |
| `border` / `input` / `ring` | `#e4e2db` / `#d5d2ca` / `#8a877d` | `#2d2c27` / `#3b3933` / `#8c877a` | 描边、输入框边、焦点环 |
| `success` / `warning`（=`highlight`=`brass`） / `destructive` | `#2f6b4f` / `#9a5b1b` 铜色 / `#b42318` | `#63b28e` / `#c98d58` / `#f0766a` | 状态、警告、错误 |
| `plate` / `plate-foreground` / `plate-muted` | `#ffffff` / `#191918` / `#62615c` | `#f4f2ec` / `#191918` / `#62615c` | 媒体提示块等固定底板 |
| `viewer` / `scrim` / `on-media` | `#0c0c0b` / `#0a0a09` / `#f4f2ec` | `#090908` / `#050504` / `#f4f2ec` | 查看器暗房、遮罩、媒体上文字 |
| `sidebar-*` | 与画布同值 | 与画布同值 | 仅为兼容 `nsh` 语义保留的别名，界面无常驻侧栏 |

## 3. 形状、字体与密度

- **圆角**：控件与输入框 `10px`（`--radius`）；卡片 / 面板 `14px`（`--radius-card`）；弹层 / 对话框 / 底部弹层 `18px`（`--radius-sheet`）；`999px` 仅用于状态标签、计数徽标与查看器浮条。
- **字体**：无衬线栈 `Noto Sans SC → Source Han Sans SC → Microsoft YaHei UI → Microsoft YaHei → PingFang SC → Segoe UI Variable Display / Text → system-ui`；等宽 `JetBrains Mono → Cascadia Mono → Consolas`。标题半粗（semibold），数字 `tabular-nums`。
- **字号**：桌面页面标题 24–30px、区块标题 14–16px、正文 13–14px、元信息 11–12px；紧凑页面标题 22–24px、正文 13–15px、元信息 11–12px；触控输入框 16px。
- **尺寸**：融合标题栏（`nsh/base TitleBar`）与桌面顶栏共用 `TOP_NAV_HEIGHT = 48`（同时是 `nsh.json window.titleBar.height`）；紧凑底部导航 `DOCK_HEIGHT = 56`（另加安全区）；封面宽高比 `COVER_ASPECT = 1.4`；来源页内容最大宽度 880、设置页 1040、详情正文约 880；桌面宽屏网格 5 列，紧凑 / 窄窗按宽度 2–4 列。圆角：控件 10px、卡片 14px、弹层 18px、标签 / 徽章 / 计数 4px（`RADIUS.tag`，不再有 `RADIUS.pill`）。
- **间距**：桌面页面左右边距 24–44，紧凑 14–16；卡片内边距收紧；紧凑页面底部为 Dock 预留 `76 + safeBottom`（来源 / 设置）。
- **断点**：`COMPACT_BREAKPOINT = 760`；`< 480` 进入手机收紧（`isPhone`）；触控尺寸、安全区与无 hover 提示按 `isTouch()` 区分。

## 4. `src/ui/` 控件层

所有页面只能组合 `src/ui/` 控件与布局原语；图标只用 `src/ui/Icon`（Lucide SVG）；颜色只用语义类名或 `token()`。

- **Button / IconButton / ButtonRow**：`10px` 圆角（非胶囊），无阴影；变体 `primary`（墨色）、`secondary`、`outline`、`ghost`、`danger`；尺寸 `sm`（h-8）/ `md` / `lg`，触控平台自动放大到 44–52dp；IconButton 圆角方钮 + tooltip（触控隐藏）。
- **Input / SearchInput / Field**：`10px` 圆角，搜索框去胶囊与阴影，聚焦为墨色边框 / 焦点环；Field 提供标签、说明与错误文案。
- **Segmented / Select / Switch / Slider**：分段选择为小圆角分段并无阴影；Select 选项圆角 7px；Switch 为 track 中性边框 + 滑块；Slider 支持 `media` 模式（白轨道 / 白拇指、无阴影）。
- **Feedback**：`ProgressBar`（确定 / 不确定脉冲，允许 `brass | success | undefined`）、`Spinner`、`Skeleton`（glow 脉冲）、`Badge`（4px 小圆角扁平标签：无边框、弱背景、`font-medium`，中性 `bg-secondary text-muted-foreground`，状态色用 `/10` 或 `/12` 弱底）、`Surface`（卡片 14px 圆角、无阴影）、`EmptyState` / `ErrorState`（中性图标块 + 边框）、`Banner`。功能性圆形（开关轨道、滑块拇指、进度条、主播放圆钮）保持圆角；信息标签、状态、版本与计数一律不再用胶囊。
- **Dialog**：包装 `nsh/base Dialog`，18px 圆角、`bg-popover`、紧凑自适配、内部可滚动；`confirmAction` 走系统 `AlertDialog`。
- **Toast**：底部紧凑圆角卡片，`bg-popover`，支持动作按钮；紧凑布局让位底部导航（`bottom 68 + safe`）。

## 5. 导航与信息架构

- **桌面（`isDesktop`）**：单个融合 `TitleBar`（`app-title-bar`，48px，同时负责窗口拖拽与系统按钮留白）：应用图标 + 两行品牌块（`Vitrine` 与路由上下文 `titlebar-context`）+ 带下划线的文字 Tab「浏览 / 来源」+ 居中搜索框 max 380 + 更新提示 + 下载 / 设置图标动作带计数徽标 + 分隔线 + 墨色「添加来源」主按钮；非紧凑布局时内部行带 `top-nav` 标识，桌面窄窗仅保留品牌与上下文。
- **紧凑布局（`isCompact`）**：`CompactHeader`（品牌行 + 更新提示 + 刷新）+ 可选搜索框 + `CompactToolbar`（来源、筛选、结果数）+ 激活筛选摘要；`MobileDock` 为贴底全宽四项导航（浏览 / 来源 / 下载 / 设置），顶部细边框、无浮动胶囊，筛选入口移入浏览页工具条。系统返回键顺序：`查看器 → 解锁框 → 筛选弹层 → 详情 → 组件总览 → 其他页面 → 浏览页`。
- **路由**：`browse / detail / downloads / plugins / settings / gallery`；浏览页常驻底层，其余页面为全屏覆盖层；打开筛选弹层、查看器与详情时隐藏紧凑 Dock。
- **空画廊**：无已启用来源时，浏览页显示中性空态（安装插件 / 查看插件规范）；停用最后一个来源立即回到该状态。

## 6. 页面规范

### 6.1 浏览页（BrowsePage）
- **首屏即画廊**：无 Bento、无焦点图集、无统计磁贴、无继续浏览卡与渐变。桌面首屏为 `BrowseToolbar`（`browse-toolbar`，高度 ≤60）+ 作品网格，首卡紧接工具条。
- **工具条**：`browse-source` 打开来源切换弹层；`browse-filter` 打开筛选弹层（有筛选时墨色填充并带数量）；中部为当前来源 / 分类摘要或激活筛选 chip（`browse-active-filters`、`browse-clear-all`）；右侧 `browse-results-summary` 与 `browse-refresh`。
- **筛选弹层 `FilterOverlay`**：`filter-sheet`、遮罩 `filter-sheet-scrim`、关闭 `filter-sheet-close`；桌面居中 `max-w-[660px]`、内部 `Scroll` 使用 `maxHeight` 自适应（条件少时无大段空白），底部「清除筛选」`filter-sheet-clear` +「查看结果」`filter-sheet-done`，点选不自动关闭以连续组合；紧凑为底部圆角弹层，选中自动收起。`SitePills` 与 `CategoryPills` 保留：section 只做分组标题，category/tag 为可点 chip（`cat-${siteId}-${id}`，含 `category.count`），标签桌面预览 8 个 / 触控 5 个，超出 `tags-toggle-${id}`，已选项始终可见。
- **来源弹层 `SourceOverlay`**：`source-sheet`、`source-sheet-scrim`、`source-sheet-close`、`source-sheet-scroll`；列表由已启用插件动态生成（`site-${id}`），高度随来源数量收缩、超过上限才纵向滚动，来源再多也不淹没画廊。
- **网格卡片 `PostCard`**：干净白卡（`post-${id}`，封面 `post-cover-${id}`），封面 1.4 比例、细边框、hover 边框加深、无阴影；标题 13/14px medium，一行日期 + 中性 Badge（视频 / 图数 / 密码）。桌面 5 列，紧凑 / 窄窗 2–4 列。
- **分页与搜索**：320ms 搜索防抖、滚动复位、错误重试；滚动加载更多仅在 `e.offset.y > 24 && remain < 320` 时触发，避免首屏自动加载第二页；空态区分「空画廊」「这个站点还没有内容」「没有匹配的图集」；到底显示「已经到底了 · 共 N 篇」；从详情返回保留滚动位置、已加载页与筛选。

### 6.2 来源页（PluginsPage）
- 标题「来源」，副标题「用 .wasm 插件添加画廊来源」；桌面右上 / 手机顶栏安装按钮（`install-plugin`），检查文件时显示 loading。
- 有插件时：单列 `max-w-[880px]` 列表。顶部为虚线边框的安静一行「添加来源」（`add-source-card`，含标题、说明、busy 状态与 chevron），下方为插件卡（`plugin-${id}`）。
- 插件卡：中性图标块（`bg-muted` + 细边框 + muted 图标）、名称、版本 neutral Badge、id · 作者、开关（`plugin-switch-${id}`）、简介、已请求功能徽章、权限摘要行（`plugin-permissions-toggle-${id}` 展开 `plugin-permissions-${id}`）、安装信息（时间 / 体积 / sha256 前缀）、日志（`plugin-logs-${id}`）/ 卸载（`plugin-uninstall-${id}`）。
- 对话框与逻辑保留：安装预览（`install-dialog`，文件名、版本变化、降级警告、apiVersion、sha256、权限、tick、无签名信任提示）、安装确认（`install-confirm`，后台真实进度）、检查失败、日志（复制 / 清空）；空态展示安装引导，不显示添加卡。

### 6.3 详情页（DetailPage）
- 顶部 48px 栏：返回（桌面 `Button` / 手机 `IconButton`，`detail-back`）与打开原帖（`detail-open-source`）。
- 文章式阅读结构：overline「图集详情 · 日期」+ 密码 Badge（如有）→ 大标题 24/30 semibold → 分类 / 标签（中性 `bg-secondary` 小圆角 chip，`detail-cat-${id}`）→ 摘要 → 下载区前置（`detail-downloads`）→ 文本操作行（打开原帖 / 复制来源链接）→ 正文 `Surface` → 媒体区（标题 + 中性提示条 + 内嵌主按钮「下载图集 (ZIP)」`download-album`）→ 相关链接（`detail-link-${i}`）。
- 下载项 `DownloadRow`：中性图标块 + 边框卡，文件名 / 体积 / 地址，解压密码行中性底 + 复制，单个下载按钮（桌面右侧 `Button`，手机全宽；`download-option-${i}`）。
- 媒体块：图片桌面 16:9 区域 / 手机 contain（`media-${i}`、`media-open-${i}`、`media-download-${i}`）；视频 16:9 自适应高度并使用 `VideoPlayer`（`video-${i}`）；密码帖未解锁显示解锁卡（`detail-unlock`），输入错误保留输入；加载 Skeleton、失败 `ErrorState`。

### 6.4 查看器（ViewerOverlay / VideoPlayer）
- 查看器根 `bg-viewer` 全窗口暗房；顶部暗色透明头部显示 `viewer-counter`（`1 / 4`）、标题与手机 caption，右侧为缩放 / 适应 / 1:1 / 下载 / 关闭；移除 Prism 白色信息卡。`MediaButton` 为透明 hover 风格圆角按钮；桌面 / 手机底部缩放浮条为 `bg-on-media/10 border-on-media/15 rounded-full`。
- **图片舞台 `ViewerImageStage`**：`<Image>` 只在 `path()` 有值分支中创建一次，加载尺寸写入与缩放 / 平移仅更新样式绑定（`fadeDuration={0}`），避免大图持续闪烁；`onLoad` 仅在仍为当前图片且尺寸变化时写入。支持双指捏合 1–4×、双击放大、放大后拖动、左右滑动切图；保留 `viewer-close` / `viewer-prev` / `viewer-next` / `viewer-zoom-*` / `viewer-fit` / `viewer-actual`。
- **视频 `VideoPlayer`**：
  - 暗色舞台 + 居中准备 / 播放提示 / 缓冲 / 错误浮层；播放条暗色克制风格、方形圆角次按钮、墨色 / 米白圆形主播放按钮、等宽时间、进度与音量滑块；保留 15 秒无进度超时兜底与 `video-*` 测试 ID。
  - **播放策略**：`prefersRemotePlayback(os, url)` 仅在 Android 的 `http(s)` 视频上优先远端直连（`sourceMode="remote"`，交给 NSH 原生 `<Video>` 处理重定向 / HLS），不先下载整段视频；远端失败自动切 `content`（必要时调用宿主 `ensureMedia` 缓存整段），再失败 Android 回退 `file`。其他平台保持本地缓存优先：Android `content://` 优先、`file://` 回退。
  - 错误层提供「重试播放」与「在浏览器中打开」（`openExternal`）；HLS / DASH（`isStreamingVideoUrl`）额外提示桌面播放器可能不支持；缓存错误层同样可直接在浏览器打开；`videoErrorText` 解析 `media error <what> (<extra>)` 并给出可读原因。

### 6.5 下载中心（DownloadsPage）
- 顶部标题 + 右侧「打开下载目录」/ 复制路径；移除彩色统计磁贴。状态筛选 Segmented（`downloads-filter`，桌面固定宽 360px）+ 相应状态下的汇总文本「进行中 X · 已完成 Y · 共 Z」。
- 任务卡 `task-${id}`：中性图标块、标题 semibold、状态 tone（完成 success / 失败 danger / 排队 warning / 其他 neutral）、进度条、速度 / 文件信息、解压密码与错误 / 路径块统一 `rounded-[10px] bg-muted`，动作（暂停 / 继续 / 取消 / 重试 / 删除已完成文件 / 打开文件夹 / 复制路径 / 移除记录）与「清理已结束记录」保留。
- **滚动稳定性**：`downloads-scroll` 只在空态 / 列表态切换时挂载，列表内容在 `Scroll` 内部响应式更新，500ms 轮询不重建 `Scroll`；进入页面主动刷新使用 `untracked`；底部为紧凑 Dock 预留 `76 + safeBottom`。

### 6.6 设置页（SettingsPage）
- 桌面两列 `max-w-[1040px]`（左：下载 / 网络 / 外观 / 媒体缓存；右：数据与诊断 / 关于与更新），紧凑单列，底部预留 `76 + safeBottom`。
- 每节为无底中性图标 + `font-semibold` 标题 + 底部分隔线，不再使用彩色图标磁贴；`PathBox` 为 `rounded-[10px] bg-muted border`；主题 Segmented（`settings-theme-*`）立即应用；版本徽章 neutral。
- 代理校验、并发 1–4、缓存上限与清理、诊断刷新、外链、toast 保持原行为；更新说明 `UpdateNotes` 使用 `nsh/base TextView` 渲染 Markdown（标题、列表、强调、引用、代码与链接），空说明显示默认文案。

### 6.7 组件总览（GalleryPage）
- 路由 `gallery`，标题「界面组件总览」；展示当前 Atelier 主题色板、按钮各变体、Badge、Spinner、Dialog 示例与圆角规范；保留 `gallery-page` / `gallery-back` / `gallery-dialog`。

## 7. 动效令牌与按屏动效清单

**令牌**（`src/ui/motion.ts`）：`instant 120ms` / `fast 180ms` / `base 240ms` / `slow 360ms` / `slower 500ms`；进入 `ease-out`，颜色与透明度过渡为主。`motionClass()` 在 `reduceMotion()` 为真时返回 `transition-none`；Skeleton / 不确定进度条使用 `createMotion({ enter: "glow" })` 原生脉冲；Dialog 使用 `nsh/base` 原生 `animation="fade"`。

| 屏幕 | 状态变化 | 动效实现 | 减少动态效果 |
|---|---|---|---|
| 全局壳层 / 顶栏 / Dock | 按钮、Tab、图标动作悬停 / 按压 / 选中 | 颜色 `instant`；Button 按压 `scale 0.97`、IconButton `0.94`；Tab 用下划线激活，无胶囊底 | 无过渡 |
| 全局壳层 | Toast 出现 / 消失、Dialog 开关 | Toast 颜色与透明度 `fast`；Dialog 原生 `fade` | 由原生层即时显示 |
| 浏览页 | 作品卡出现、卡片悬停、工具条按钮 | 卡片保持干净即时呈现；悬停仅边框加深；按压缩放 `0.97` | 无过渡 |
| 浏览页 | 来源 / 筛选弹层打开 / 关闭 | 即时挂载 / 卸载（无位移入场）；紧凑弹层选中自动收起 | 即时 |
| 浏览页 | 搜索防抖、加载更多、Skeleton | 搜索 320ms 防抖；Skeleton 与不确定进度 glow 脉冲；确定进度宽度 `base` | 脉冲由原生层控制 |
| 来源 / 设置 / 下载 | 卡片列表、开关、筛选、进度 | 颜色 `instant`；Switch 轨道与滑块颜色过渡；进度宽度 `base`；无 hover 位移阴影 | 无过渡 |
| 详情 / 查看器 | 返回、下载、媒体按钮、切图 | 颜色 `instant`、按压缩放；查看器即时切换，图片 `fadeDuration=0`，缩放 / 平移只更新样式绑定 | 手势缩放保留 |
| 视频播放器 | 准备 / 播放提示 / 缓冲 / 失败浮层 | 浮层即时显隐；主按钮颜色 `instant`、按压 `scale 0.97`；进度滑块即时跟手 | 无过渡 |
| 解锁对话框 | 打开 / 校验失败 / 解锁成功 | 同全局 Dialog `fade`；错误文案即时更新 | 同上 |

## 8. 可访问性

- 所有可点 `View` 具备 `role="button"`、`focusable` 与 `accessibilityLabel`；开关、筛选 chip 提供 `accessibilityState`（`selected` / `expanded` 等）；IconButton 必有 `label` 并生成桌面 tooltip。
- 键盘焦点环统一 `FOCUS_RING`（2px `ring` + 偏移）；桌面保留 Esc / ←→ / Ctrl+滚轮 / 0 / 1 等快捷键。
- 触控目标：按钮最小 44dp（`h-11`），IconButton 44–48dp，筛选 chip 44dp，Dock 单项 48px 高；输入框 16px 防系统缩放。
- 对比度：浅色墨色 / 深色米白主按钮使用对应 `primary-foreground`；铜色强调仅用于文字 / 小面积状态且使用 `highlight-foreground` 配对；媒体上文字使用 `on-media`。
- 状态不依赖动画或颜色单独表达：密码帖有锁图标 + 「密码」文字徽章，下载状态有文字标签，错误有标题 + 说明 + 重试。

## 9. 收尾检查（Finishing checklist）

- [x] 页面与组件无 raw hex；颜色全部引用 `theme/vitrine.json` 语义令牌或 `token()`。
- [x] 页面只组合 `src/ui/` 与布局原语；图标全部来自 `ui/Icon`。
- [x] 浅色 / 深色两套主题在桌面与紧凑布局下逐页检查：浏览、来源、详情、查看器、筛选 / 来源弹层、下载中心、设置。
- [x] 浏览页无 Bento / 统计磁贴 / 焦点图集 / 继续浏览卡；主视图仅一条工具栏，筛选与来源在弹层中滚动。
- [x] 空 / 加载 / 错误 / 空结果 / 加载更多失败 / 加载到底状态齐备。
- [x] `features.search` / `features.categories` / `features.password` / `features.downloads` 控制对应 UI 显隐；协议无可选字段时不伪造数据。
- [x] 紧凑布局筛选弹层不被 Dock 遮挡；详情下载按钮全宽；来源页插件卡 390px 下不溢出；下载中心滚动位置稳定。
- [ ] Android 真机 / 模拟器实机验证（当前不可用，见 §10）。

## 10. 验证记录与未决

- **自动化**：`nsh check` 通过；`nsh build` 通过；`nsh test` 全量通过（**74 项**：39 项 Rust 单测 + 3 项 Rust e2e + 32 条 TSX 测试）。新增 / 更新覆盖：融合 TitleBar 与 `top-nav` 同行且品牌仅出现一次（v0.5.1）；纸墨浏览首屏无 Bento 装饰且工具条 ≤60、首卡紧接工具条；版本 `v0.5.1` / `build 11` 断言；`isRemoteHttpUrl` / `isStreamingVideoUrl` / `prefersRemotePlayback`（Android 远端优先 / Windows 本地优先 / 非 HTTP 本地）；Rust `streaming_manifests`（HLS / DASH 识别）与 `media_sniffing`（PNG / JPEG / GIF / WebP / WAVE / MP4 / MOV / WebM / FLV / OGG / MP3 / PDF / ZIP 魔数）。
- **截图验收**：`screenshots/atelier/` 共 19 张，均由真实 Windows 宿主 + 真实 `vitrine-native` 后端 + 真实 `fixture-site` 插件渲染（v0.5.1 重新采集）：
  - 桌面 1360×900（物理 2040×1350 @1.5× Windows DPI）：`desktop-browse-light/dark`、`desktop-filter-light`、`desktop-source-light`、`desktop-viewer-light`、`desktop-detail-light`、`desktop-video-light`、`desktop-plugins-light`、`desktop-downloads-light`、`desktop-settings-light`、`desktop-settings-lower-light`、`desktop-settings-dark`。
  - 紧凑 390×844（物理 585×1266；Windows 宿主渲染，包含仅桌面宿主出现的自绘标题栏；临时放宽 `nsh.json` 窗口最小宽度后采集，已完成还原）：`mobile-browse-light`、`mobile-filter-light`、`mobile-detail-light`、`mobile-plugins-light`、`mobile-downloads-light`、`mobile-settings-light`、`mobile-settings-lower-light`。
- **未决 / 限制**：本机无 Android 设备或模拟器，Android 紧凑布局与视频播放链路仅通过 Windows 宿主紧凑渲染、纯函数单测与宿主实现检查验证；「Android HTTP(S) 远端直连优先」会绕过宿主代理与部分 Referer，仅在失败时回退宿主缓存（带 Referer / 代理），真实机型兼容性待安装 APK 后复验。`ubuntu-latest` Android 打包 workflow 需在推送后由 GitHub Actions 实测。

## 11. 版本记录

- **v0.5.1 去胶囊化与顶栏融合（Issue #30）**：移除 `RADIUS.pill`，新增 `RADIUS.tag = rounded-[4px]`；`Badge`、导航 / Dock 计数、视频缓冲提示、查看器缩放浮条、媒体叠加说明全部改为小圆角矩形，仅保留开关 / 滑块 / 进度条 / 主播放圆钮等功能性圆形。设置页紧凑布局改为扁平分组 + 底部分隔线（桌面保持两栏卡片），次要操作与设置内外链统一为 ghost；运行诊断改为纯文本 + 绿色圆形 check 图标，版本 / build / NSH 合并为单行 muted 文本；「应用更新」面板去掉嵌套卡片，状态改为行内彩色文字，「已签名」改为图标 + 文本。删除独立 `AppTitleBar`，以 `nsh/base TitleBar` 作为唯一顶行，与 TopNav 融合为 48px（`window.titleBar.height = 48`、`TOP_NAV_HEIGHT = 48`）。
- **纸墨 Atelier（v0.5.0，Issue #22–#28）**：全量替换 Prism 设计系统与页面布局；浏览页去 Dashboard 化并移除 Bento / 统计 / 焦点 / 继续浏览；导航改为桌面文字 Tab + 紧凑四项贴底导航；详情改为文章式阅读；查看器移除白色信息卡；来源 / 下载 / 设置 / 组件总览中性化产品化；`VideoPlayer` 重写并增加 Android 远端直连优先与回退链路；Rust 侧拒绝缓存 HLS/DASH 并增加魔数嗅探；Android CI 迁至 `ubuntu-latest`。
- **整体体验优化（v0.4.4，Issue #20 / PR #21）**：设置页更新说明改用 `TextView` 渲染 Markdown；修复下载中心移动端 `Scroll` 被轮询重建导致滚动位置重置与 effect 重入；修复解锁、插件日志与插件并发操作竞态；统一收紧桌面 / 紧凑密度。
- **v0.4.3 反馈修复（v0.4.4，Issue #18 / PR #19）**：浏览页移除常驻筛选胶囊；`ViewerImageStage` 隔离图片节点修复闪烁；`VideoPlayer` 重做舞台浮层与超时兜底。
- **Prism（v0.4.3，Issue #16）**：曾以雾白 + 钴蓝 + 橘红、Bento 首屏与胶囊控件重做界面，已于 v0.5.0 被纸墨 Atelier 替代；更早设计见 Git 历史。
