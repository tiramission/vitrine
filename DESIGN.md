# Vitrine 设计系统（DESIGN）

> 方案 **C · 棱镜 Prism**（自 v0.4.3 / Issue #16 起替代旧版「暖白画廊 + 侧栏」）。本文件是界面实现的唯一设计依据：语义令牌、组件层约定、各页信息结构、动效清单与验收检查都在这里；更早版本的设计记录见 Git 历史中的旧版 DESIGN.md 与 CHANGELOG。

## 1. 设计主张

- **气质**：雾白纸面 + 墨黑文字 + 电光钴蓝主色 + 橘红强调；粗重无衬线标题、大圆角卡片与 Bento 网格，偏当代文化杂志的编辑感。
- **结构**：桌面取消常驻侧栏，改为「自绘标题栏 + 顶部导航」；紧凑布局取消抽屉，改为「品牌头 + 搜索胶囊 + 底部白色浮动胶囊 Dock」。
- **内容优先**：首页先给代表性图集（焦点卡）、真实统计（馆藏总数 / 分类数）与继续浏览，再进入来源 / 分类胶囊与作品网格；不引入协议外元数据。
- **协议优先**：所有页面只消费 `PluginMeta` / `InstallPreview` / `Features` / `PostSummary` / `PostDetail` / `MediaItem` / `DownloadOption` / `PostLink` / `Category` / `Page` 字段；`page.total`、`category.count` 缺失时降级展示；`features.*` 真实控制入口显隐。

## 2. 主题令牌（颜色）

颜色只存在于 `theme/vitrine.json`（`nsh.json` 的 `theme`），页面与组件不得出现 raw hex。TS 侧 `src/ui/tokens.ts` 只保存尺寸、圆角与语义类名；`Tone` 角色包括 `foreground / muted / primary / primaryFg / highlight / highlightFg / plateFg / brass / danger / success / warning / onMedia`。

| 角色 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `background` | `#f5f4ef` 雾白 | `#0e0e11` | 应用画布、页面底色 |
| `foreground` | `#111114` 墨黑 | `#f5f4ef` | 标题、正文、焦点卡底 |
| `card` / `popover` | `#ffffff` | `#18181c` / `#1c1c21` | 卡片、对话框、Dock、Toast |
| `primary` | `#2447ff` 钴蓝 | `#3d5cff` | 主按钮、选中胶囊、统计磁贴、开关轨道、链接 |
| `primary-foreground` | `#ffffff` | `#ffffff` | 钴蓝上的文字与图标 |
| `highlight`（别名 `brass`） | `#ff6a3d` 橘红 | `#ff7a4f` | 强调统计磁贴、筛选入口、警告型提示、橘红按钮 |
| `highlight-foreground` / `brass-foreground` | `#1c0b05` | `#1c0b05` | 橘红上的文字与图标 |
| `secondary` / `muted` / `accent` | `#e8e7e2` / `#eceae4` / `#e4e2db` | `#26262b` / `#202024` / `#2a2a30` | 顶栏 Tab 槽、次级填充、悬停洗色 |
| `muted-foreground` | `#66666d` | `#a1a1aa` | 副标题、说明、元信息 |
| `border` / `input` / `ring` | `#dedcd5` / `#c9c7bf` / `#2447ff` | `#2c2c33` / `#3a3a42` / `#7c91ff` | 描边、输入框边、焦点环 |
| `success` / `warning` / `destructive` | `#0b7a4b` / `#a8500a` / `#d92d20` | `#3dd68c` / `#f5b84a` / `#ff6b5e` | 状态与错误 |
| `plate` / `plate-foreground` / `plate-muted` | `#ffffff` / `#111114` / `#5f5f66` | 同浅色（固定白板） | 查看器顶部白色信息卡、底部缩放条、蓝橙渐变卡上的白板按钮；不随主题反转 |
| `viewer` / `scrim` | `#0c0c10` / `#0b0b0f` | `#0c0c10` / `#060608` | 灯箱暗房底、遮罩 |
| `on-media` | `#f7f7f2` | `#f7f7f2` | 图片 / 渐变上的白色文字 |
| `sidebar-*` | 与画布同值 | 与画布同值 | 仅为兼容 `nsh` 语义保留的别名，界面已无常驻侧栏 |

## 3. 形状、字体与密度

- **圆角**：控件与输入框 `16px`（`--radius`）；卡片 / 面板 / 对话框容器 `24px`（`--radius-card`）；底部弹层与对话框 `28px`（`--radius-sheet`）；按钮、标签、筛选胶囊、Dock `999px`（`--radius-pill`）。
- **字体**：无衬线栈 `Noto Sans SC → Source Han Sans SC → Microsoft YaHei UI → Microsoft YaHei → PingFang SC → Segoe UI Variable → system-ui`；等宽 `JetBrains Mono → Cascadia Mono → Consolas`。标题字重 700，紧凑字距；数字使用 `tabular-nums`。
- **字号**：桌面页面标题 27–30px、区块标题 15–17px、正文 13–14px、元信息 11–12px；紧凑页面标题 23–24px、正文 13–15px、元信息 11–12px；触控输入框 16px。
- **尺寸**：桌面顶栏 `TOP_NAV_HEIGHT = 56`；紧凑 Dock `DOCK_HEIGHT = 56`（另加底部安全区）；内容最大宽度 `1280`（浏览） / `1120`（来源与设置）；封面宽高比 `COVER_ASPECT = 1.47`（卡面高度约为宽度的 0.68）；桌面宽屏作品网格 5 列（`≥1200`），紧凑 / 窄窗按宽度 1–4 列。
- **间距**：桌面页面左右 24；紧凑手机 16（浏览 14）、平板 18–20；Bento 间距 14（紧凑 12 / 手机 9）；卡片内边距 14–16（紧凑小卡 12–14）；紧凑页面底部为 Dock 预留 `92 + safeBottom`。
- **断点**：`COMPACT_BREAKPOINT = 760`；`< 480` 进入手机收紧（`isPhone`）。触控平台与桌面共用布局判定，但触控尺寸、安全区与无 hover 提示按 `isTouch()` 区分。

## 4. `src/ui/` 控件层

所有页面只能组合 `src/ui/` 控件与布局原语；图标只用 `src/ui/Icon`（Lucide SVG）；颜色只用语义类名或 `token()`。

- **Button / IconButton / ButtonRow**：全部胶囊；变体 `primary`（钴蓝）、`secondary`、`outline`、`ghost`、`danger`、`brass`（橘红）、`plate`（固定白底板，用于蓝橙渐变与媒体上）；尺寸 `sm / md / lg`，触控平台自动放大到 44–52dp；IconButton 全圆并带 tooltip（触控隐藏）。
- **Input / SearchInput / Field**：16px 圆角；SearchInput 为带搜索图标与清除按钮的胶囊，支持 `onSubmit`；Field 提供标签、说明与错误文案。
- **Segmented / Select / Switch / Slider**：分段选择与下拉为圆角胶囊 / 弹层；Switch 钴蓝轨道 + 白色滑块；Slider 钴蓝进度与白色圆钮。
- **Feedback**：`ProgressBar`（确定 / 不确定脉冲）、`Spinner`、`Skeleton`（glow 脉冲）、`Badge`（neutral / primary / highlight / brass / danger / success / warning / overlay）、`Surface`（白卡 24px 圆角，支持 `style`）、`EmptyState`、`ErrorState`、`Banner`。
- **Dialog**：包装 `nsh/base Dialog`，28px 圆角、`bg-popover`、紧凑自适配、内部可滚动；原生 `animation="fade"`；`confirmAction` 走系统 `AlertDialog`。
- **Toast**：底部紧凑卡片，`bg-popover` 28px 圆角，支持动作按钮；宿主为底部 Dock 让位。

## 5. 导航与信息架构

- **桌面（`isDesktop`）**：`AppTitleBar`（36px 自绘标题栏，显示品牌、路由上下文、本地画廊 / 版本号与窗口按钮）+ `TopNav`（56px：品牌 AppIcon + Vitrine；石色底胶囊 Tab「浏览 / 来源」，激活为墨黑底；居中搜索胶囊；更新提示；下载中心图标带角标；设置；钴蓝「安装插件」）。
- **紧凑布局（`isCompact`）**：`CompactHeader`（品牌 + 更新提示 + 搜索胶囊，避让顶部安全区）；`MobileDock`（白色浮动胶囊：浏览 / 来源 / 筛选〔橘红强调〕/ 下载带角标 / 设置）；系统返回键顺序 `查看器 → 解锁框 → 筛选弹层 → 详情 → 组件总览 → 其他页面 → 浏览页`。
- **路由**：`browse / detail / downloads / plugins / settings / gallery`。浏览页常驻底层，其余页面为全屏覆盖层；`detail` 与打开筛选弹层、查看器时隐藏 Dock。
- **空画廊**：无已启用来源时，浏览页显示带「安装插件…」「查看插件规范」的空态；停用最后一个来源立即回到该状态。

## 6. 页面规范

### 6.1 浏览页（BrowsePage）
- **桌面 Bento（7/5）**：左侧 `FeatureCard`（列表第一篇：封面 + 暗色渐变遮罩文案 + 标签 +「查看图集」白胶囊，`feature-post-${id}`）；右侧 2×2：钴蓝 `StatBlue`（`stat-total`，优先 `page.total`，缺失显示已载入篇数并注明「来源未给出总数」）、橘红 `StatOrange`（`stat-categories`，分类数来自 `categories`，特性关闭 / 失败显示「—」并注明「来源未提供分类」）、白色 `ContinueCard`（最近打开图集 `recent-post-${id}`，无记录时为探索引导）。
- **紧凑布局**：`CompactHeader` + 圆角 Hero + 蓝 / 橙统计小卡 + `ContinueCard`；网格 2 列（更宽平板 3–4 列）。
- **筛选工具条与弹层**：主视图不再内联来源 / 分类 / 标签胶囊，桌面只在作品网格上方保留一条 `BrowseToolbar`（`browse-toolbar`：来源切换按钮 `browse-source`、钴蓝筛选按钮 `browse-filter` 与已选数量、当前筛选胶囊或摘要、结果数、`browse-refresh`）；紧凑布局无筛选时不渲染筛选块，有筛选时仅显示一条可清除的 `CompactFilterBar`（`browse-active-filters`，胶囊 +「清除全部」）。来源切换打开居中的 `SourceOverlay`（`source-sheet`、`source-sheet-scrim`、`source-sheet-close`、`source-sheet-scroll`），列表由已启用插件生成（`site-${id}`），高度随来源数量收缩、超过上限才纵向滚动；筛选打开 `FilterOverlay`（`filter-sheet`）：桌面为 `max-w-[780px] rounded-[28px]` 居中弹层，底部「清除筛选」`filter-sheet-clear` +「查看结果」`filter-sheet-done`，点选不自动关闭以支持连续组合；紧凑为 28px 顶部圆角底部弹层，选中后自动收起。`SitePills` 与 `CategoryPills`（section 只做分组标题、category/tag 为可点胶囊 `cat-${siteId}-${id}`，含 `category.count`；标签桌面预览 8 个 / 触控 5 个，超出 `tags-toggle-${id}`，选中项超出预览也保持可见）都只在这些弹层内滚动。激活筛选用「分类：…」「搜索：…」chip +「清除全部」。
- **网格与状态**：1–4 列圆角白卡（`post-${id}`），视频 / 图数 / 密码 Badge；320ms 搜索防抖；首屏加载 Skeleton；空态区分「空画廊」「这个站点还没有内容」「没有匹配的图集」；错误态含等待建议 / 重试；加载更多失败可重试，到底显示「已经到底了 · 共 N 篇」。
- **紧凑筛选弹层**：`FilterOverlay`（`filter-sheet`、scrim、`filter-sheet-close`），28px 顶部圆角，来源 + 分类与标签 Scroll，选中自动收起；打开时 Dock 收起，避免遮挡弹层底部。

### 6.2 来源页（PluginsPage）
- 标题「来源」，副标题「用 .wasm 插件添加画廊来源」；桌面右上与手机顶栏共用安装按钮（`install-plugin`），检查文件时显示 loading。
- 有插件时：白色圆角插件卡（两列，桌面等宽 `(contentWidth-16)/2`，手机单列全宽）在前，末尾为蓝→橘渐变「接入新来源」卡（`add-source-card`，点击选择 `.wasm`）。
- 插件卡：钴蓝 puzzle 图标块、名称、版本 Badge、id · 作者、钴蓝启用开关（`plugin-switch-${id}`）、简介、已请求功能徽章、权限摘要行（`plugin-permissions-toggle-${id}` 按需展开 `plugin-permissions-${id}`）、安装信息、日志 / 卸载。
- 对话框：安装预览（`install-dialog`，展示文件名、版本变化、降级警告、apiVersion、sha256、域名与功能权限、tick 间隔与「无签名信任」提示）、安装进度（`install-progress`，真实进度条，完成即关闭并 toast）、检查失败、日志（`logs-dialog`，复制 / 清空）。
- 空态：无插件时展示引导卡片（安装插件 / 查看插件规范），不显示渐变卡。

### 6.3 详情页（DetailPage）
- 顶栏 56px：返回（桌面胶囊「返回列表」/ 手机圆形 IconButton）与打开原帖；正文上限约 1180，信息层级为：分类胶囊与日期 → 大标题 → 摘要 → 下载区 → 媒体 → 外链 / 复制链接 → 正文。
- **下载区前置**：`downloads[]` 逐项白卡（蓝色图标块、文件名 / 大小 / 地址、解压密码橘红警告 chip 与复制、单个下载按钮 `download-option-${i}`）；整帖 ZIP 下载为钴蓝条带 + 白色 `plate` 按钮（`download-album`）；受 `features.downloads` 控制。
- 媒体：图片 / 视频圆角卡，角标与「查看大图」白胶囊（`media-open-${i}`）、单张下载（`media-download-${i}` 受 `features.downloads` 控制）；视频按内容卡宽度自适应 16:9 比例（桌面高度 `round(contentW × 9 / 16)`，限制在 200–480；紧凑布局同宽计算），不再固定 384 高导致宽卡片大片黑边；密码帖且未解锁时显示钴蓝锁卡与 `detail-unlock`；加载中 Skeleton；失败 `ErrorState`。
- 保留 `detail-back`、`detail-open-source`、`detail-downloads`、`detail-cat-${id}`、`media-${i}`、`video-${i}`、`detail-link-${i}` 等标识。

### 6.4 查看器（ViewerOverlay / VideoPlayer）
- 根 `bg-viewer` 全窗口暗房；顶部白色圆角信息卡 `bg-plate`（钴蓝序号胶囊 `1/4`、标题、说明）；桌面另带缩放 / 适应 / 1:1 / 下载 / 关闭胶囊圆钮；左右切图圆钮；底部快捷键提示。
- 紧凑布局：信息卡弹性收缩（`min-w-0`）不遮挡下载 / 关闭；底部白色圆角缩放条（`viewer-zoom-bar`：缩小、百分比、放大、适应、1:1）；支持双指捏合 1–4×、双击放大、放大后拖动、左右滑动切图；`viewer-close` / `viewer-prev` / `viewer-next` 保留。
- **图片舞台 `ViewerImageStage`**：`<Image>` 只在 `path()` 有值分支中创建一次，加载尺寸写入与缩放 / 平移只更新样式绑定（`fadeDuration={0}`），避免 `onLoad → setNatural → 响应式重建 → 再次 onLoad` 的闪烁循环；`onLoad` 仅在仍是当前图片且尺寸变化时写入。
- **视频 `VideoPlayer`**：深色 `bg-viewer` 舞台；本地缓存未就绪显示居中「正在准备视频…」或缓存错误 + 重试；就绪未播放显示居中钴蓝圆形播放提示；加载 / 缓冲显示居中胶囊「缓冲中…」；失败显示错误覆盖层（标题「无法播放这个视频」+ 可读原因 +「重试播放」）。控制条桌面 `h-12` / 触控 `h-14`，深色半透明底 + 顶部分隔线；主播放为钴蓝圆形按钮，时间等宽数字，进度与音量使用 `Slider tone="media"`（半透明轨道 + 白底蓝边滑块）。Android 本地缓存优先使用 FilesProvider `content://<包名>.files/<编码路径>`，播放失败自动回退一次 `file://`；`videoErrorText` 解析 `media error <what> (<extra>)`（-1004 读取 / 网络、-1007 损坏 / 封装、-1010 编码不支持、-110 超时等）；播放 15 秒无进度时超时兜底并允许重建重试。

### 6.5 下载中心（DownloadsPage）
- 顶部三统计磁贴（进行中钴蓝、已完成白、全部橘红）；状态筛选 Segmented（`downloads-filter-*`）；任务白卡 `task-${id}`：进度条、状态、速度 / 文件信息、解压密码 warning chip 与复制、暂停 / 继续 / 取消 / 重试 / 打开文件夹 / 删除文件等动作；空态为圆角卡片。桌面可打开下载目录；手机以复制路径替代。
- **滚动稳定性**：`downloads-scroll` 只在「空态 / 有任务」切换时挂载，任务列表与统计在 `Scroll` 内部响应式更新，轮询写入新任务快照不会重建 `Scroll` 或重置滚动位置；进入页面主动刷新使用 `untracked`，避免 effect 因读取轮询结果而反复重入。

### 6.6 设置页（SettingsPage）
- 桌面两列 Bento（左：下载 / 网络 / 外观 / 媒体缓存；右：数据与诊断 / 关于与更新），紧凑单列，底部为 Dock 预留 `92 + safeBottom`。
- 每节为白色 `Surface` 卡片 + 钴蓝图标块 + 15px 粗体标题；`PathBox` 16px 圆角；主题 Segmented（跟随系统 / 浅色 / 深色，`settings-theme-*`）立即应用；代理、并发、缓存、诊断、更新、外链逻辑与 toast 保持原行为。
- **更新说明**：`UpdateNotes` 使用 `nsh/base` 的 `TextView` 渲染 Release Notes Markdown（标题、列表、强调、引用、代码与链接），空说明显示默认文案。

### 6.7 组件总览（GalleryPage）
- 路由 `gallery`，标题「界面组件总览」；展示当前主题的 Prism 色板（`token()` 取值）、按钮各变体（含橘红 / 白板）、Badge、Spinner、Dialog 示例与圆角规范；保留 `gallery-page` / `gallery-back` / `gallery-dialog`。

## 7. 动效令牌与按屏动效清单

**令牌**（`src/ui/motion.ts`）：`instant 120ms` / `fast 180ms` / `base 240ms` / `slow 360ms` / `slower 500ms`；进入 `ease-out`，颜色与透明度过渡为主。`motionClass()` 在 `reduceMotion()` 为真时返回 `transition-none`；列表波浪在减少动态效果下直接呈现；Skeleton / 不确定进度条使用 `createMotion({ enter: "glow" })` 原生脉冲；Dialog 使用 `nsh/base` 原生 `animation="fade"`。

| 屏幕 | 状态变化 | 动效实现 | 减少动态效果 |
|---|---|---|---|
| 全局壳层 / 顶栏 / Dock | 按钮与 Tab 悬停、按压、选中 | 颜色 `instant`；Button 按压 `scale 0.97`、IconButton `0.94` | 颜色无过渡；按压缩放为瞬时态 |
| 全局壳层 | 顶栏 / Dock 图标与标签切换 | 颜色 `instant`；无滑动指示条（每个目标独立胶囊底色） | 无过渡 |
| 全局壳层 | Toast 出现 / 消失、动作按钮 | 颜色与透明度 `fast`（原生渲染生命周期即时挂载） | 无过渡 |
| 全局壳层 | Dialog 打开 / 关闭 | `nsh/base` 原生 `animation="fade"` | 由原生层即时显示 |
| 浏览页 | 首屏 / 新结果作品卡出现 | 前 12 张按序号错峰淡入：opacity `360ms`，延迟 `40 + index×45ms`（封顶约 0.5s），之后的卡片直接呈现 | 直接呈现，`transition-none` |
| 浏览页 | 焦点卡 / Hero 按压、卡片悬停 | 按压 `scale 0.995 / 0.99`，`fast`；悬停上移 2px + 阴影 | 无过渡 |
| 浏览页 | 来源 / 分类 / 标签胶囊选中与展开收起 | 背景 / 文字颜色 `instant`；展开项即时出现，选中标签保持可见 | 无颜色过渡 |
| 浏览页 | 来源 / 筛选弹层打开 / 关闭 | 即时挂载 / 卸载（无位移入场）；关闭后 Dock 恢复 | 即时 |
| 浏览页 | 来源切换按钮 / 筛选徽标 | 颜色 `instant`、按压 `scale 0.97`；筛选数量徽标即时更新 | 无颜色过渡 |
| 浏览页 | 搜索防抖、加载更多、Skeleton、不确定进度 | 搜索 320ms 防抖；Skeleton 与不确定进度条原生 glow 脉冲；确定进度宽度 `base` | 脉冲由原生层控制；进度宽度无过渡 |
| 来源页 | 插件卡 / 渐变卡悬停按压、开关切换 | 颜色 `instant`、按压缩放；Switch 轨道与滑块颜色过渡 | 无过渡 |
| 来源页 | 安装预览 / 进度 / 日志对话框 | 同全局 Dialog `fade`；安装进度条宽度 `base` + 不确定脉冲 | 同上 |
| 详情页 | 返回 / 下载 / 媒体按钮、媒体卡片「查看大图」 | 颜色 `instant`、按压缩放 `0.97` / `0.94` | 无过渡 |
| 详情页 | 下载项出现、加载 Skeleton | 即时渲染；Skeleton glow 脉冲 | 脉冲由原生层控制 |
| 查看器 | 打开 / 关闭、切图 | 即时切换；图片加载不淡入（`fadeDuration=0`）；缩放 / 平移由手势与动画值直接驱动，只更新样式绑定不重建图片节点 | 手势缩放保留；图片即时显示 |
| 查看器 | 紧凑底部缩放条按钮 | 颜色 `instant`、按压缩放 | 无过渡 |
| 视频播放器 | 准备 / 播放提示 / 缓冲 / 失败浮层、播放 / 重试 | 浮层即时显隐；主播放按钮颜色 `instant`、按压 `scale 0.97`；进度滑块即时跟手 | 无过渡 |
| 解锁对话框 | 打开 / 校验失败 / 解锁成功 | 同全局 Dialog `fade`；错误文案即时更新 | 同上 |
| 下载中心 | 筛选切换、任务进度、暂停 / 继续 | 颜色 `instant`；进度宽度 `base`；不确定进度脉冲 | 无过渡；脉冲由原生层控制 |
| 设置页 | 主题 / 代理 / 缓存与按钮反馈 | 颜色 `instant`、按压缩放；主题切换立即应用整页令牌 | 无过渡 |
| 组件总览 | 控件演示与 Dialog 示例 | 与被演示控件一致；Dialog `fade` | 同上 |

> 说明：设计方向中的「标签选中滑块」未实现为跨控件滑动的共享指示条，改为每个胶囊独立的颜色过渡选中态（视觉清晰、无测量抖动）；其余按压回弹、弹层入场、列表波浪均已落地。本清单在真实窗口截图中逐屏检查了静态终态，动效本身未做逐帧录屏验证。

## 8. 可访问性

- 所有可点 `View` 具备 `role="button"`、`focusable` 与 `accessibilityLabel`；开关、筛选胶囊提供 `accessibilityState`（`selected` / `expanded` 等）；IconButton 必有 `label` 并生成桌面 tooltip。
- 键盘焦点环统一 `FOCUS_RING`（2px `ring` + 偏移）；桌面保留 Esc / ←→ / Ctrl+滚轮 / 0 / 1 等快捷键。
- 触控目标：按钮最小 44dp（`h-11`），IconButton 44–48dp，筛选胶囊 44dp，Dock 单项 48px 高；输入框 16px 防系统缩放。
- 对比度：正文与标题使用 `foreground` 对 `background/card`；钴蓝 / 橘红底上的文字使用对应 `*-foreground`；固定白板 `plate` 上使用 `plate-foreground / plate-muted`，深浅主题下一致可读。
- 状态不依赖动画或颜色单独表达：密码帖有锁图标 + 「密码」文字徽章，下载状态有文字标签，错误有标题 + 说明 + 重试。

## 9. 收尾检查（Finishing checklist）

- [x] 页面与组件无 raw hex；颜色全部引用 `theme/vitrine.json` 语义令牌或 `token()`。
- [x] 页面只组合 `src/ui/` 与布局原语；图标全部来自 `ui/Icon`。
- [x] 浅色 / 深色两套主题在桌面与紧凑布局下逐页检查：浏览、来源、详情、查看器、下载中心、设置、组件总览。
- [x] 空 / 加载 / 错误 / 空结果 / 加载更多失败 / 加载到底状态齐备。
- [x] `features.search` / `features.categories` / `features.password` / `features.downloads` 控制对应 UI 显隐；协议无可选字段时不伪造数据。
- [x] 旧侧栏、抽屉、菜单按钮已从代码与样式中移除；无残留 `menu-button` / `sidebar-drawer` 引用。
- [x] 紧凑布局筛选弹层不再被 Dock 遮挡；查看器信息卡与下载 / 关闭按钮不重叠；来源页插件卡在 390px 宽度下不溢出。
- [ ] Android 真机 / 模拟器实机验证（当前不可用，见 §10）。

## 10. 验证记录与未决

- **自动化**：`nsh check` 通过；`nsh test` 全量通过（72 项：37 项 Rust 单测 + 3 项 Rust e2e + 32 条 TSX 测试）；`nsh build` 通过。TSX 测试覆盖新导航（顶栏 / Dock / 筛选弹层收起 Dock）、Bento 首屏统计 / 焦点图集 / 继续浏览、长标签展开收起与保留选中、来源页安装流程与原有功能闭环；v0.4.3 反馈修复新增/更新覆盖：来源与分类很多时主视图只保留一条筛选工具条、来源切换弹层按需展开、桌面/紧凑筛选弹层交互、视频 16:9 比例、Android `content://` URI 生成与 `file://` 回退、`media error <what> (<extra>)` 与超时错误映射；整体体验优化新增覆盖：更新说明 Markdown 渲染（原始标记不显示）、移动端下载中心在多轮轮询刷新后滚动位置保持稳定。
- **截图验收**：`screenshots/prism/` 共 15 张与 `screenshots/fixes/` 10 张、`screenshots/compact/` 6 张，均由真实应用后端 + 真实 `fixture-site` 插件渲染（Markdown 卡片预览与下载列表截图使用同主题真实窗口渲染）：
  - `screenshots/prism/`：桌面 1360×900 浅 / 深色与紧凑 390×844 浅色各页截图（v0.4.3 重设计验收）。
  - `screenshots/fixes/`：桌面 1360×900 浅 / 深色浏览页、来源切换弹层、筛选弹层、视频详情、查看器；紧凑 390×844 浏览页、筛选弹层、视频详情。验证了主视图只保留一条工具条、来源弹层按来源数量收缩、筛选弹层可滚动、视频 16:9 展示与居中播放 / 控制条、查看器大图稳定显示。
  - `screenshots/compact/`：桌面 1360×900 紧凑布局浏览 / 详情、Markdown 更新说明预览；紧凑 390×844 浏览 / 详情 / 下载中心列表滚动后状态（列表在轮询刷新后仍停留在滚动位置）。
- **未决 / 限制**：本机无 Android 设备或模拟器，紧凑布局通过 Windows 宿主临时放宽窗口最小宽度到 390×844 渲染验收；Android 视频 `content:// → file://` 回退、错误文案与超时兜底仅经纯函数单测与构建验证，实际机型播放待安装 APK 后复核。桌面端用户反馈的长时间「缓冲中…」根因（源视频编码 / 封装 / 缓存文件）未能从截图复现确证，本次先补齐超时兜底、错误覆盖层与重试入口，并在 `screenshots/fixes/desktop-video-light.png` 验证了示例视频可正常显示首帧与控件。

## 11. 版本记录

- **整体体验优化（v0.4.4，Issue #20 / PR #21）**：设置页更新说明改用 `TextView` 渲染 Markdown；修复下载中心移动端 `Scroll` 被轮询重建导致滚动位置重置与 effect 重入；修复解锁、插件日志与插件并发操作竞态；桌面顶栏 / Dock / 按钮 / 输入框 / 页面边距 / Bento / 卡片密度统一收紧，浏览宽屏 5 列。
- **v0.4.3 反馈修复（v0.4.4，Issue #18 / PR #19）**：浏览页移除常驻筛选胶囊，改为桌面 `BrowseToolbar` + `SourceOverlay` + 居中 `FilterOverlay`、紧凑 `CompactFilterBar` + 底部 `FilterOverlay`；`ViewerImageStage` 隔离图片节点并关闭加载淡入修复大图闪烁；`VideoPlayer` 重做舞台浮层、16:9 视频卡与深色媒体控制条，新增 15 秒无进度超时兜底与自动 `content:// → file://` 回退；`mediaFileUri` 支持 Android FilesProvider `content://`，`videoErrorText` 支持 `media error <what> (<extra>)` 映射。
- **Prism（v0.4.3，Issue #16）**：全量替换旧版暖白画廊设计系统与侧栏 / 抽屉导航；新增 `AppNav`（TopNav / MobileDock / UpdateHint）与 `BrowseFilters`（SitePills / CategoryPills）；重写全部页面与 `src/ui/` 控件层。旧版设计文档（画廊主题、旧侧栏动效清单等）可通过 Git 历史查看，不再作为实现依据。
