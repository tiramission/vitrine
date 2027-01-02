# Vitrine 设计系统（DESIGN）

> 方案 **流光 Luma**（v0.6.0 起，v0.6.2 按原型收敛设置页与直达查看器，替代 v0.5.x「纸墨 Atelier」）。本文件是界面实现的唯一设计依据：主题令牌、控件层约定、导航与信息架构、各页规范、动效清单与验收记录都在这里；更早版本（Atelier、Prism、暖白画廊）的设计记录见 Git 历史与 `CHANGELOG.md`。

## 1. 设计主张

- **作品为主角，界面退到边缘**：冷白中性画布（浅色）与近黑石墨画布（深色），chrome 极简；艺术与媒体内容全出血呈现，不做白卡边框、阴影或装饰性渐变。
- **电光蓝只做强调**：`highlight` / `brass` 为电光蓝（浅色 `#2f6bff` / 深色 `#6b93ff`），只用于选中态、链接、主强调按钮与关键提示；普通正文与结构保持中性。
- **两种节奏**：浅色界面是安静的作品索引（瀑布流与干净列表），进入查看器后是近黑暗房；WIT 页在浅色页面里嵌入近黑代码窗，形成清晰的技术阅读面。
- **结构清晰**：桌面宽窗为「68px 左侧图标导轨 + 58px 顶栏 + 主内容区」；桌面窄窗退化为 40px 空白拖拽条；移动端为 edge-to-edge 内容 + 底部 64px 5 栏 Dock。
- **协议优先**：页面只消费 `PluginMeta` / `InstallPreview` / `Features` / `PostSummary` / `PostDetail` / `MediaItem` / `DownloadOption` / `PostLink` / `Category` / `Page` 字段；`features.*` 真实控制入口显隐；不引入协议外元数据。WIT 页展示的 `wit/site-plugin.wit` 是唯一契约原文。

## 2. 主题令牌（颜色）

颜色只存在于 `theme/vitrine.json`（sh.json` 的 `theme`），页面与组件不得出现 raw hex。TS 侧 `src/ui/tokens.ts` 只保存尺寸、圆角与语义类名。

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
| `viewer-panel` / `-foreground` / `-muted` / `-border` | `#131316` / `#f4f4f6` / `#9696a0` / `#28282f` | 同左 | 查看器暗色信息抽屉、移动信息 sheet、缩略图与分隔线 |
| `code-bg` / `code-bar` / `code-border` | `#111113` / `#17171a` / `#29292f` | 同左 | WIT 页近黑代码窗、头尾栏与描边 |
| `code-fg` / `code-line` / `code-comment` | `#e6e6eb` / `#5b5b65` / `#73737e` | 同左 | 代码正文、行号、注释 |
| `code-keyword` / `code-string` / `code-number` | `#7ea6ff` / `#b8d68c` / `#e6b26b` | 同左 | WIT 语法高亮 |

## 3. 形状、字体与密度

- **圆角**：控件与输入框 `10px`（`--radius`）；内容卡片 / 代码窗 `14px`（`--radius-card`）；底部弹层 / 对话框 `16px`（`--radius-sheet`）；标签与徽章 `4px`（`RADIUS.tag`，无 `RADIUS.pill`）；图标/导航盒 11–13px；查看器缩略图 6px，移动端缩放条 10px。
- **字体**：无衬线栈 `Manrope → Noto Sans SC → Source Han Sans SC → Microsoft YaHei UI → Microsoft YaHei → PingFang SC → Segoe UI Variable → system-ui`；等宽 `JetBrains Mono → Cascadia Mono → Consolas`。标题粗体并收紧字距（tracking-tight），数字 `tabular-nums`。
- **字号**：桌面二级页标题 23px / 750；紧凑 21px；正文 13–14px；元信息 11–12px；WIT 代码 12px（移动端 11px）、行高 19px，行号 11px；查看器抽屉标题 21px、kicker 10px 等宽。
- **尺寸令牌（`src/ui/tokens.ts`）**：`RAIL_WIDTH = 68`、`TOP_NAV_HEIGHT = 58`、`DOCK_HEIGHT = 64`、`COVER_ASPECT = 1.4`；查看器桌面抽屉 `INFO_PANEL_WIDTH = 312`、舞台底部缩略图行 `THUMB_STRIP_HEIGHT = 58`（44×34 缩略图）、紧凑底部常驻信息 sheet 估算高度 178。
- **间距**：二级页（来源 / 下载 / 设置 / 详情）统一 680px 居中单列（`maxWidth 728` 含 24px 内边距，`PageTop` 同宽）；浏览页桌面 gutter 28；WIT 页最大宽度 1320（左索引 214 + 右侧代码区）；移动端页面左右 24px（浏览 gutter 另有约定）。
- **断点**：`COMPACT_BREAKPOINT = 760`；`< 480` 为手机收紧（`isPhone`）；`isWideDesktop()` 仅在非紧凑且宽 ≥ 960 时启用桌面导轨；`viewportWidth()` 返回主内容可用宽度（宽桌面扣除 `RAIL_WIDTH`）；触控与安全区按 `isTouch()` / `safeInsets()` 区分。

## 4. `src/ui/` 控件层

所有页面只能组合 `src/ui/` 控件与布局原语；图标只用 `src/ui/Icon`（Lucide SVG）；颜色只用语义类名或 `token()`。

- **Button / IconButton / ButtonRow**：10px 圆角，无阴影；变体 `primary`（石墨 / 深色米白）、`plate`（暗房中白底黑字主按钮）、`secondary`、`outline`、`ghost`、`brass`、`danger`；尺寸 `sm`（h-8）/ `md` / `lg`，触控自动放大到 44–52dp；IconButton 圆角方钮 + tooltip。
- **Input / SearchInput / Field**：10px 圆角、无阴影；`SearchInput` 支持 `filled`（浅灰填充、无描边，用于顶栏 252×34 搜索）；聚焦为 `ring` 电光蓝环；Field 提供标签、说明与错误文案。
- **Segmented / Select / Switch / Slider**：分段选择小圆角分段，选中态清晰；Select 弹层 10px 圆角；Switch 高对比轨道；`Progress` 支持 `thin`（3px 细进度条）；Slider 支持 `media` 模式。
- **Feedback**：`ProgressBar`（确定 / 不确定脉冲，支持 `brass | success | undefined`）、`Spinner`、`Skeleton`（glow 脉冲）、`Badge`（4px 扁平标签、弱底色）、`Surface`（14px 卡片、无阴影；二级页不再使用卡片外壳）、`EmptyState` / `ErrorState`（支持 `plain` 无白底无圆角空态）、`Banner`。
- **Dialog**：包装 sh/base Dialog`，16px 圆角、`bg-popover`、紧凑自适配、内部可滚动；`confirmAction` 走系统 `AlertDialog`。
- **Toast**：底部紧凑圆角卡片，`bg-popover`，支持动作按钮；紧凑布局让位 Dock（`bottom 68 + safe`）。

## 5. 导航与信息架构

- **桌面宽窗（`isWideDesktop`）**：左侧 68px `DesktopRail`（`bg-card/75` 半透明 + 细右边框，padding 16/0/14）：顶部 36px 应用 logo（圆角 11、下边距 28），五个 46×46 圆角 13 图标导航（av-browse` / av-plugins` / av-downloads` 计数 / av-wit` / av-settings`，图标下 9px/600 文字，间距 8）；选中项为白底 `bg-background` + 轻阴影；底部 40×40 深色圆角 12 加号 `rail-install`。
- **桌面顶栏 `TopNav`**：单个 58px sh/base TitleBar`（`app-title-bar`，半透明 `bg-card/80` + 底边框）：左侧来源切换 `top-source`（状态圆点 + 来源名 + chevron；点击若不在浏览页先回浏览再打开筛选/来源弹层），右侧 252×34 `SearchInput filled`（placeholder「搜索作品、艺术家…」，`browse-search`）、更新提示 `sidebar-update`、34px 下载 `top-download` 与设置 `top-settings` 图标；**不再放 Vitrine 品牌、路由上下文或黑色添加来源按钮**，品牌只在 rail 出现一次。
- **桌面窄窗（非紧凑但 width < 960）**：隐藏左侧导轨与 `top-nav`，仅保留 40px 空白 `app-title-bar` 承担拖拽与系统窗口按钮避让，不出现两层顶栏或顶栏文案。
- **移动端（`isCompact`）**：桌面宿主仅保留 40px 空白拖拽条；`CompactHeader` 为 22px 文字品牌 + 搜索框 + 刷新等动作；底部 `MobileDock`（高 64 + 安全区，`bg-card/86` 半透明 + blur、顶部细边框）为 5 栏导航：浏览 / 来源 / 下载 / WIT / 设置，保留计数与既有 testID。
- **路由**：`browse / downloads / plugins / settings / gallery / wit`（**v0.6.2 移除 `detail`**）；浏览页常驻底层，其余页面为全屏覆盖层。打开筛选弹层、查看器时隐藏紧凑 Dock。系统返回键顺序：`查看器 → 解锁框 → 打开图集提示（post-open）→ 筛选弹层 → 组件总览 → 其他页面（含 WIT） → 浏览页`。
- **空画廊**：无已启用来源时，浏览页显示中性空态（安装插件 / 查看插件规范）；停用最后一个来源立即回到该状态。

## 6. 页面规范

### 6.1 浏览页（BrowsePage）
- **全出血瀑布流**：无 Bento、无统计磁贴、无焦点图集、无继续浏览卡。桌面 `BrowseHead` 以大标题展示「全部作品」/ 当前分类 / 搜索词；工具条透明极简，首屏直接进入作品流。
- **工具条**：`browse-toolbar`（高度 ≤60，首卡紧接工具条）：`browse-source` 来源切换、`browse-filter` 筛选（有筛选时电光蓝 `bg-highlight` 填充并带数量）、当前摘要 `当前：${site} · 全部图集` 或激活筛选 chip（`browse-active-filters`、`browse-clear-all`）、结果汇总 `browse-results-summary` 与刷新 `browse-refresh`。
- **筛选弹层 `FilterOverlay`**：`filter-sheet`、`filter-sheet-scrim`、`filter-sheet-close`；桌面居中 `max-w-[660px]`、内部 `Scroll` 使用 `maxHeight` 自适应，底部「清除筛选」+「查看结果」，点选不自动收起；紧凑为底部圆角弹层，选中自动收起。`BrowseFilters` 选中态统一为电光蓝高亮（`bg-highlight/border-highlight`、`text-highlight-foreground`）。标签桌面预览 8 项 / 触控 5 项，超出提供展开 / 收起。
- **来源弹层 `SourceOverlay`**：`source-sheet`、`source-sheet-scrim`、`source-sheet-close`、`source-sheet-scroll`；列表由启用插件生成（`site-${id}`），高度随数量收缩，超过上限才滚动。
- **瀑布流卡片 `PostCard`**：去掉白卡边框与阴影，改为圆角 12px 图片块（`post-${id}` / `post-cover-${id}`），图片下方为标题、日期与数量 / 类型元信息（不再用 Badge 标签）；使用 `MASONRY_RATIOS` 与 `coverHeight(width, index)` 形成错落列高，`masonryColumns(items, cols)` 将卡片分配到桌面 5 / 紧凑 2–4 列；保留 35ms 错峰淡入；`SkeletonGrid` 为瀑布流骨架。
- **分页与搜索**：320ms 搜索防抖、滚动复位、错误重试；滚动加载更多仅在 `e.offset.y > 24 && remain < 320` 时触发；空态区分「空画廊」「这个站点还没有内容」「没有匹配的图集」；从详情返回保留滚动位置、已加载页与筛选。

### 6.2 来源页（PluginsPage，v0.6.1 无卡片行式列表）
- `PageTop` 680px 列：标题「来源」23px + 副标题「安装、启停与管理站点插件；插件只能访问清单声明的域名。」；页头不再放安装按钮。
- 非空列表为分隔线行式 `PluginRow`（`plugin-${id}`，无 `Surface` 白卡 / 徽章 / 嵌套框）：42×42 灰底首字母图标；标题 + 等宽版本号；等宽 meta `id · author · wasm32-wasi`；描述；功能纯文字行（`搜索 · 分类 · 密码帖 · 附加下载`）；权限摘要文字 + 行内「权限详情」展开（`plugin-permissions-toggle-${id}` / `plugin-permissions-${id}`）；安装信息行 + 右侧 `日志` / `卸载` ghost（`plugin-logs-*` / `plugin-uninstall-*`）；最右侧 `Switch`（`plugin-switch-${id}`）+ 状态圆点 / `已启用|已停用`。紧凑宽度操作行自动右对齐。
- 非空流程：行列表 → 48px 虚线「添加来源」行（`install-plugin`）→ 居中「查看插件规范」ghost。空态使用 `EmptyState plain`（无白卡外壳）并保留安装入口 `install-plugin`。
- 保留安装预览（`install-dialog`）、确认与真实进度、检查失败、日志复制 / 清空与空态引导；所有宽度计算使用 `viewportWidth()` 避免桌面导轨导致溢出。

### 6.3 图集直达查看器与打开提示（v0.6.2 移除详情页）
- **架构变更**：独立 `DetailPage` 与 `detail` 路由已删除；作品卡点击（`post-${id}`）直接拉取帖子详情并在有媒体时打开全屏查看器，密码帖在 `UnlockDialog` 解锁成功后同样直达查看器；取消解锁留在浏览页。
- **`PostOpenNotice`**：拉取详情 / 锁定时显示轻量浮层 `post-open-loading`（`bg-background/75` + spinner「正在打开图集…」）；无媒体或加载失败显示 `post-open-dialog`，空媒体标题「没有可展示的媒体」并显示「该帖子没有可展示的媒体。」，加载失败标题「详情加载失败」并显示错误原因；可重试 `post-open-retry`（非空媒体错误）或 `post-open-close` 返回列表。
- **正文与下载项归属**：完整正文、附加下载项（直链 / 网盘解析 `download-option-${i}` 与解压密码复制 `download-option-password-${i}`）、整帖 ZIP 汇总 `download-album`、复制来源链接与相关链接 `viewer-link-${i}` 统一收进查看器「更多」对话框；当前媒体下载保留为查看器主按钮 `viewer-download-info`。

### 6.4 查看器（ViewerOverlay / VideoPlayer，v0.6.2 常驻信息面板 + 更多对话框）
- **暗房根**：`bg-viewer` 全窗口，顶栏 desktop 54px / compact 48px（避让状态栏）：左侧 `viewer-close` + `viewer-counter`；桌面右侧 `viewer-download`（下载当前）、`viewer-open-top`（原帖，有原帖时）、`viewer-more`（更多）；紧凑右侧仅 `viewer-more`。`MediaButton` 为透明隐形式图标按钮，无边框，**无信息开关 `viewer-info-toggle`**。
- **桌面常驻信息面板**：宽 **312px**、`bg-viewer-panel`（`#131316`）+ 左细边框，padding 22，`Scroll` 可滚：等宽 kicker（类型 · 日期）、21px 粗体标题（lineHeight 27）、来源 · 序号、摘要（优先帖子 summary.excerpt，回落当前媒体 caption）+ 可选正文（最多 8 行）、分类标签 chips、分隔线元信息行（类型 / 像素或时长 / 来源）；底部固定操作区为白底黑字主按钮 `plate`「下载原图 / 下载视频」（`viewer-download-info`）+ ghost「打开原帖」（`viewer-open-source`）。`chrome().side` 固定为 `104 + 312`。
- **更多对话框 `viewer-more-dialog`**：`viewer-more-close` 关闭；承载完整正文、`viewer-more-download-current`、`download-album`（图集 >1 时）、`viewer-copy-source`、图集下载列表（`viewer-downloads`，每项 `download-option-${i}` 与解压密码复制 `download-option-password-${i}`）与相关链接 `viewer-link-${i}`；正文 `selectable`，下载项沿用分隔线行。
- **桌面舞台内缩略图与缩放**：舞台下方 58px 行（`viewer-thumbs`），44×34 圆角 6 缩略图居中排布（`viewer-thumb-${i}`，非当前项 opacity 0.45，当前项 2px 白边），点击 `viewerJump(index)` 跳转并预热邻图；右侧同行为无量底缩放控件（`viewer-zoom-out` / `viewer-zoom-label` / `viewer-zoom-in` / `viewer-fit` / `viewer-actual`，仅图片显示）。
- **移动端底部常驻信息 sheet**：始终显示，`bg-viewer-panel` 顶边框，左右 16 + 安全区，padding 13/12 + 底部安全区：19px 标题、`来源 · 日期 · 序号` 元信息、摘要 2 行截断、操作行 = `plate`「下载当前媒体」`flex-1` + 有原帖时的 ghost「原帖」；正文全文与全部下载项通过顶部 `viewer-more` 打开。`testID` 同为 `viewer-info`。
- **移动端缩放条**：图片时悬浮在舞台底部 8px（`viewer-zoom-bar`，高 36、`bg-viewer-panel/85`、10px 圆角、细边框），提供缩小 / 百分比 / 放大 / 适应 / 1:1，功能与 `testID` 不变，视觉融入暗房。
- **图片舞台 `ViewerImageStage`**：`<Image>` 只在有效路径分支中创建一次，加载尺寸与缩放 / 平移仅更新样式绑定（`fadeDuration={0}`），避免大图闪烁；支持双指捏合 1–4×、双击放大、放大后拖动、左右滑动切图；`fitZoom()` 基于 `chrome()`（桌面 top 54 / bottom 24+58 / side 104+312）与 inset 36 计算，紧凑 inset 16。保留 `viewer-image` / `viewer-prev` / `viewer-next` / `viewer-zoom-*` / `viewer-fit` / `viewer-actual`。
- **视频 `VideoPlayer`**：
  - 暗色舞台 + 准备 / 播放提示 / 缓冲 / 错误浮层；暗色播放条、方形圆角次按钮、主播放圆钮、等宽时间与进度 / 音量滑块；保留 15 秒无进度超时兜底与 `${testID}-*` testID（查看器内为 `viewer-video-play/seek/mute/volume`）；视频模式隐藏图片缩放控件。
  - **播放策略**：`prefersRemotePlayback(os, url)` 仅在 Android 的 `http(s)` 视频上优先远端直连（`sourceMode="remote"`，交给 NSH 原生 `<Video>` 处理重定向 / HLS），失败自动切 `content`，再失败 Android 回退 `file`；其他平台保持本地缓存优先。错误层提供重试与浏览器打开；HLS / DASH 额外提示；`videoErrorText` 映射可读错误原因。

### 6.5 下载中心（DownloadsPage，v0.6.1 无卡片任务行）
- PageTop 680px 列：标题「下载」+ 副标题「下载任务会保存在设置中的下载目录」；右侧桌面为 ghost「打开下载目录」，紧凑按既有规则显示 / 复制路径；状态筛选 `Segmented`（`downloads-filter-*`）+ 汇总文本「共 n 个任务」。
- 任务行 `task-${id}` 为分隔线行（无外卡片 / 无嵌套底色）：52×40 灰底缩略块、13px 标题 + 右上状态文字、11px 元信息、3px 细进度条（`Progress thin`）+ 字节 / 百分比；解压密码、错误、暂停说明、文件路径均为无底色行；操作集中为紧凑 ghost 按钮（`h-7 px-2`）。保留暂停 / 继续 / 取消 / 重试 / 删除文件 / 打开文件夹 / 复制路径 / 移除记录 / 清理已结束记录与 `testID`。
- 空态 / 筛选空态使用 `EmptyState plain`（无白底白卡外壳）；**滚动稳定性**：`downloads-scroll` 只在空态 / 列表态切换时挂载，内容在 `Scroll` 内响应式更新，500ms 轮询不重建 `Scroll`；紧凑底部预留 76 + 安全区。

### 6.6 设置页（SettingsPage，v0.6.2 极简三组 + 高级设置对话框）
- **桌面（>760px）**：`PageTop` 标题「设置」+ 副标题精确为「所有更改立即生效，并保存到本地数据目录。」，内容列 `maxWidth 680`，仅三组无卡片表单：
  - **外观**：主题 `Segmented`（`settings-theme` → `settings-theme-light/dark/system`，说明「跟随系统，或固定浅色 / 深色」）；图片圆角只读值 `14 px`（说明「浏览页作品缩略图的圆润程度」）。
  - **下载与存储**：保存位置整行点击选择目录（`settings-choose-dir`，说明「原图、ZIP 与缓存都放在这里」）；缓存上限整行打开选择对话框（`settings-cache-limit` → `cache-limit-dialog` / `settings-cache-limit-${bytes}`，说明「超出后自动清理最早查看的图集」）。
  - **关于**：Vitrine 行（说明「本地优先的 WASM 插件画廊」+ `settings-version` 单行 `v0.6.2 · NSH 0.12.0`）；下方克制的 ghost「检查更新」按钮 `settings-check-update`（发现待安装更新时显示状态文案并打开更新对话框）。
  - 页面底部仅保留单个 ghost「高级设置」按钮 `settings-advanced`，主页面不再出现代理 / 并发 / 缓存清理 / 诊断 / 协议外链噪音。
- **移动端（紧凑）**：四行极简列表 `settings-mobile-list`——外观（`settings-theme-row` 打开 `theme-dialog`，选项 `settings-theme-option-*`，subtitle「浅色、深色或跟随系统」+ 当前值）、下载位置（触控 `settings-copy-dir` 复制路径 / 非触控 `settings-choose-dir` 更改，显示路径）、缓存（外行 `settings-clear-cache`，subtitle `settings-cache-usage`「已用 X / 上限」，右「清理」）、关于 Vitrine（`settings-check-update`，subtitle `settings-version`，右「检查更新」）；底部同样只有 ghost「高级设置」。
- **高级设置对话框 `settings-advanced-dialog`**：`Scroll testID="settings-advanced-scroll"`、`settings-advanced-close`；收纳下载并发 `settings-concurrency`（1–4）、桌面媒体缓存统计 `settings-cache-usage` 与 `settings-clear-cache`、代理模式 `settings-proxy-mode-*` / 地址校验 `settings-proxy-url` / `settings-proxy-save` / 当前生效提示、数据目录 `settings-open-data` / `settings-copy-data` / `settings-open-dir`（触控隐藏桌面打开动作）、诊断文本与刷新、以及产品官网 / GitHub 仓库 / 插件规范 / WIT 协议 / 隐私说明外链（`settings-website/repo/spec/wit/privacy`）。
- **更新对话框 `update-dialog`**：`Scroll testID="update-dialog-scroll"` 包 `UpdatePanel`，`update-dialog-close`；进入设置页时若 `hasPendingUpdate()` 为真则初始即打开；手动点击 `settings-check-update` 触发 `checkUpdate(true)` 并打开。更新说明继续用 `nsh/base TextView` 渲染 Markdown；`UpdatePanel` 内部 testID 与下载 / 安装 / 退出时安装 / 错误重试行为保持。
- 代理校验、并发、缓存上限与清理、诊断刷新、外链复制与 toast 行为保持；`theme-dialog` / `cache-limit-dialog` 选项成功后关闭。

### 6.7 WIT 协议页（WitPage，v0.6.0 新增，v0.6.1 收敛为单一复制入口）
- 路由 `wit`，标题「WIT 协议」，副标题「站点插件接口定义 · vitrine:site@1.0.0 · 宿主与插件共享的唯一契约」；内容来自 `src/wit-source.ts`（由 `scripts/sync-wit.mjs` 从 `wit/site-plugin.wit` 生成，340 行 / 14 records / 6 enums / 17 函数）。
- **复制入口**：仅保留 `PageTop` 右上角 `wit-copy-top`（手机文案「复制协议」，桌面「复制完整协议」），调用 `copyText(WIT_SOURCE, "完整 WIT 协议已复制")` 复制完整原文；**代码窗底部不再有 50px 栏与电光蓝 `wit-copy` 按钮**（移动端首屏仍由 `wit-copy-top` 提供入口）。移动端代码窗高度随窗口自适应 `max(180, min(360, height - TOP_NAV_HEIGHT - 520))`，不再为底部按钮多留 50px。
- **桌面**：左侧 214px 接口索引（`wit-toc-package` 行 1 / `types` 行 4 / `host` 行 274 / `site-api` 行 304 / `world` 行 337），显示源文件路径与权限说明；右侧近黑代码窗（`bg-code-bg`、`border-code-border`，圆角 14px）。代码窗头部 44px 显示 `wit/site-plugin.wit` 与统计 `340 LINES · 14 RECORDS · 6 ENUMS · 17 FUNCS`；点击索引调用 `codeRef.scrollTo` 按节跳转并高亮当前节。
- **移动端**：顶部 4 个紧凑统计块（`340 LINES / 14 RECORDS / 6 ENUMS / 17 FUNCS`）+ 换行目录（`wit-toc-*`）；代码窗自适应高度（390×844 约 276px，上限 360 / 下限 180），行号 `001`–`340` 逐行渲染并语法着色（关键字蓝、字符串绿、数字橙、注释灰）；为避免长行截断，移动端代码内容使用固定宽度并支持横向滚动，行高固定保证目录跳转精准。

### 6.8 组件总览（GalleryPage）
- 路由 `gallery`，保留开发用组件总览（Luma 色板、按钮变体、Badge、Spinner、Dialog 与圆角规范，`gallery-page` / `gallery-back` / `gallery-dialog`）；v0.6.1 起已从设置页移除入口，不作为产品导航项。
## 7. 动效令牌与按屏动效清单

**令牌**（`src/ui/motion.ts`）：`instant 120ms` / `fast 180ms` / `base 240ms` / `slow 360ms` / `slower 500ms`；进入 `ease-out`，以颜色与透明度过渡为主。`motionClass()` 在 `reduceMotion()` 为真时返回 `transition-none`；Skeleton / 不确定进度条使用 `createMotion({ enter: "glow" })` 原生脉冲；Dialog 使用 sh/base` 原生 `animation="fade"`。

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
- [x] 桌面宽窗有 68px 导轨 + 58px 顶栏（来源 + 搜索 + 下载 / 设置图标，品牌仅 rail 一次）；桌面窄窗不出现 `top-nav`；移动端 64px 5 栏 Dock 且筛选 / 详情隐藏 Dock。
- [x] 来源 / 下载 / 设置 / 详情无卡片外壳与胶囊，统一 680px 单列分隔线行式布局；设置页无「界面预览」调试入口；详情紧凑下载按钮在行右侧。
- [x] 查看器桌面 312px 暗色信息抽屉 + 舞台内 44×34 缩略图行 + 白底 `plate` 主按钮；移动端底部常驻暗色信息 sheet 与舞台内轻量缩放条；原有缩放 / 切图 / 视频 / 返回键交互不回归。
- [x] WIT 页仅保留顶部 `wit-copy-top` 复制入口（桌面 / 移动均首屏可达）；代码窗底部无突兀按钮；复制内容严格等于 `WIT_SOURCE`；移动端代码可横向滚动查看长行。
- [x] 空 / 加载 / 错误 / 空结果 / 加载更多失败 / 加载到底状态齐备；`features.*` 控制对应 UI 显隐。
- [x] 紧凑布局筛选弹层不被 Dock 遮挡；图集点击直达查看器；设置页三组 / 四行不溢出且高级设置对话框可滚；下载中心滚动位置稳定。
- [ ] Android 真机 / 模拟器实机验证（当前不可用，见 §10）。

## 10. 验证记录与未决

- **自动化**：`nsh check` 通过；`nsh build` 通过；`node scripts/sync-wit.mjs --check` 通过（340 行）；`nsh test` 全量通过（**75 项**：39 项 Rust 单测 + 3 项 Rust e2e + 33 条 TSX 测试）。v0.6.2 新增 / 更新覆盖：设置页极简三组与高级设置对话框（`settings-choose-dir` / `settings-theme-*` / `settings-cache-limit` / `settings-advanced-*` / `settings-cache-usage` / `settings-clear-cache` / 外链）、桌面与移动端主题与缓存上限对话框、图集直达查看器（无 `detail-page` / `media-open` / `viewer-info-toggle`）、密码帖解锁后直达、视频帖直达、无媒体与加载失败 `post-open-dialog`、查看器「更多」正文 / 下载 / 解压密码 / 链接、移动端四行设置与窄窗动作差异；版本 `v0.6.2` / `build 14` 断言；既有浏览 / 下载 / 插件 / 更新 / WIT / 移动端测试保持通过。
- **截图验收**：`screenshots/luma/` 与 `website/assets/screenshots/luma/` 共 20 张真实截图（真实 Windows 宿主渲染 + 真实 `vitrine-native` 后端 + 真实 `fixture-site` 插件，本地 HTTP 站点）：桌面 1360×900 逻辑窗口（物理 2040×1350 @1.5× DPI）浅 / 深色 13 张——浏览浅 / 深、WIT 浅 / 深、查看器、查看器更多、来源、筛选 / 来源弹层、设置浅 / 深与高级设置、下载中心；紧凑 390×844 逻辑窗口（物理 585×1266 @1.5× DPI）浅色 7 张——浏览、筛选、查看器（常驻底部信息 sheet）、WIT（仅顶部复制）、来源、下载、设置（四行极简）。已逐组人工检查并对照原型：设置页极简三组（含图片圆角 14 px）与移动四行、设置页无详情残留、查看器暗房 312 常驻信息面板与舞台缩略图、更多对话框正文 / 下载 / 解压密码 / 链接、移动常驻信息 sheet；已删除详情页与设置下半旧截图；紧凑布局采集时临时调整 `nsh.json` 窗口尺寸并已还原。
- **未决 / 限制**：本机无 Android 设备或模拟器，Android 紧凑布局与视频播放链路仅通过 Windows 宿主紧凑渲染、纯函数单测与宿主实现检查验证；「Android HTTP(S) 远端直连优先」会绕过宿主代理与部分 Referer，仅在失败时回退宿主缓存，真实机型兼容性待安装 APK 后复验。`ubuntu-latest` Android 打包 workflow 需在推送后由 GitHub Actions 实测。

## 11. 版本记录

- **v0.6.2 设置页极简与图集直达查看器（Issue #36）**：按已确认 Luma 原型收敛设置页并取消独立详情页——桌面设置页三组（外观：主题 / 图片圆角；下载与存储：保存位置 / 缓存上限；关于：Vitrine 版本行 + 检查更新 + 高级设置入口），移动端四行列表；代理 / 并发 / 缓存清理 / 诊断 / 数据 / 协议外链收进「高级设置」对话框；点击图集或解锁成功后直接打开查看器，无媒体/加载失败用 `PostOpenNotice` 轻量对话框；查看器桌面 312px 常驻信息面板（移除开关）与移动底部信息 sheet 保留，完整正文 / 图集 ZIP / 附加下载项 / 解压密码 / 相关链接收进「更多」对话框；升版本至 v0.6.2 / build 14（75 项测试，20 张真实截图重采）。
- **v0.6.1 对齐流光 Luma 原型（Issue #34）**：以已确认的 Luma 原型为准复核并重做除浏览 / WIT 主体外的全部页面与壳层 —— 桌面 68px 导轨 + 58px 顶栏（来源 + 搜索 + 下载 / 设置图标，移除重复品牌与黑色添加来源）；来源 / 下载 / 设置 / 详情统一 680px 单列分隔线行式布局、零卡片外壳；设置移除界面预览调试行；详情改编辑式单列并可携带 meta 打开查看器；查看器改 312px 暗色抽屉 + 舞台内 44×34 缩略图 + 白底 `plate` 按钮 + 移动底部常驻信息 sheet；WIT 删除代码窗底部突兀的电光蓝复制按钮，仅保留顶部入口；升版本至 v0.6.1 / build 13（75 项测试，23 张真实截图重采）。
- **v0.6.0 流光 Luma（Issue #32）**：整体替换 v0.5.1 纸墨 Atelier —— 冷白 / 石墨 / 电光蓝主题令牌并新增 `code-*` 与 `viewer-panel-*` 令牌；桌面 68px 图标导轨 + 48px 顶栏、移动端 5 栏 Dock；浏览页全出血瀑布流与 28px 标题；查看器暗房 + 底部缩略图条 + 桌面 / 移动暗色信息抽屉；来源、下载、设置（单列）、详情、组件总览同步 Luma 文案与宽度令牌（`viewportWidth()` 扣导轨）；新增 WIT 协议页（桌面索引 + 近黑代码窗 / 移动 4 统计 + 换行目录 + 横向滚动代码 + 自适应高度保证顶部与底部复制入口首屏可见）与 `scripts/sync-wit.mjs` 同步校验、CI 检查；补齐 `CONTRIBUTING.md` 并升版本至 v0.6.0 / build 12（测试 75 项；23 张 Luma 真实截图与官网同步）。
- **v0.5.1 去胶囊化与顶栏融合（Issue #30）**：移除 `RADIUS.pill`，新增 `RADIUS.tag`；设置页紧凑扁平分组、版本单行、次要操作 ghost；更新面板去嵌套卡片；删除独立 `AppTitleBar`，以单个 48px sh/base TitleBar` 融合顶栏。
- **纸墨 Atelier（v0.5.0，Issue #22–#28）**：全量替换 Prism 设计系统与页面布局；浏览页去 Dashboard 化；详情文章式阅读；查看器移除白色信息卡；来源 / 下载 / 设置 / 组件总览中性化；`VideoPlayer` 重写并增加 Android 远端直连优先；Android CI 迁至 `ubuntu-latest`。
- **整体体验优化（v0.4.4，Issue #20 / PR #21）**：设置页更新说明 Markdown；修复下载中心移动端滚动重建与并发竞态；统一收紧密度。
- **Prism（v0.4.3，Issue #16）**：雾白 + 钴蓝 + 橘红、Bento 首屏与胶囊控件，已于 v0.5.0 被纸墨 Atelier 替代；更早设计见 Git 历史。


