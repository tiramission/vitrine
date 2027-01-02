# Vitrine 设计系统（DESIGN）

> 方案 **流光 Luma**（v0.6.0 起，v0.7.0 完成全界面重做：按用户反馈彻底推翻旧页面结构，按 Luma 原型与插件协议重做全部界面，移除 WIT 页面，重写设置页与查看器信息层级，并新增查看器邻页滑动与视频全屏；v0.8.0 补齐全局自绘窗口控制、桌面视频回退、移动设置安全区与紧凑密度、自绘确认框 / Toast，并按安装方式分流应用内自更新）。本文件是界面实现的唯一设计依据：主题令牌、控件层约定、导航与信息架构、各页规范、动效清单与验收记录都在这里；更早版本（Atelier、Prism、暖白画廊）的设计记录见 Git 历史与 `CHANGELOG.md`。

## 1. 设计主张

- **作品为主角，界面退到边缘**：冷白中性画布（浅色）与近黑石墨画布（深色），chrome 极简；艺术与媒体内容全出血呈现，不做白卡边框、阴影或装饰性渐变。
- **电光蓝只做强调**：`highlight` / `brass` 为电光蓝（浅色 `#2f6bff` / 深色 `#6b93ff`），只用于选中态、链接、主强调按钮与关键提示；普通正文与结构保持中性。
- **两种节奏**：浅色界面是安静的作品索引（瀑布流与干净列表），进入查看器后是近黑暗房；信息与下载动作以细描边暗色控件融入暗房，不出现亮色大块。
- **结构清晰**：桌面宽窗为「68px 左侧图标导轨 + 58px 顶栏 + 主内容区」；桌面窄窗退化为 40px 空白拖拽条；移动端为 edge-to-edge 内容 + 底部 64px 4 栏 Dock（浏览 / 来源 / 下载 / 设置）。
- **协议优先**：页面只消费 `PluginMeta` / `InstallPreview` / `Features` / `PostSummary` / `PostDetail` / `MediaItem` / `DownloadOption` / `PostLink` / `Category` / `Page` 字段；`features.*` 真实控制入口显隐；不引入协议外元数据。`wit/site-plugin.wit` 与 `ext/vitrine-native/wit/site-plugin.wit` 是唯一协议契约的两份相同副本（应用内不再提供 WIT 阅读页）。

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
| `viewer-panel` / `-foreground` / `-muted` / `-border` | `#131316` / `#f4f4f6` / `#9696a0` / `#28282f` | 同左 | 查看器暗色信息抽屉、移动信息 sheet、缩略图与分隔线 |
| `code-bg` / `code-fg` / `code-keyword` 等 | 保留令牌 | 同左 | 历史 WIT 页代码窗使用；页面已移除，令牌暂留待清理 |

## 3. 形状、字体与密度

- **圆角**：控件与输入框 `10px`（`--radius`）；弹层 / 对话框 `16px`（`--radius-sheet`）；标签与徽章 `4px`（`RADIUS.tag`，无 `RADIUS.pill`）；图标/导航盒 11–13px；查看器缩略图 6px，移动端缩放条 10px。
- **字体**：无衬线栈 `Manrope → Noto Sans SC → Source Han Sans SC → Microsoft YaHei UI → Microsoft YaHei → PingFang SC → Segoe UI Variable → system-ui`；等宽 `JetBrains Mono → Cascadia Mono → Consolas`。标题粗体并收紧字距（tracking-tight），数字 `tabular-nums`。
- **字号**：桌面二级页标题 23px / 750；紧凑 21px；正文 13–14px；元信息 11–12px；查看器抽屉标题 21px、kicker 10px 等宽。
- **尺寸令牌（`src/ui/tokens.ts`）**：`RAIL_WIDTH = 68`、`TOP_NAV_HEIGHT = 58`、`DOCK_HEIGHT = 64`、`COVER_ASPECT = 1.4`；查看器桌面信息抽屉 `INFO_PANEL_WIDTH = 328`（默认收起）、舞台底部缩略图行 `THUMB_STRIP_HEIGHT = 58`（44×34 缩略图）；紧凑查看器底部极简信息条高度约 64（仅标题、来源 / 页码与下载 / 外链小图标）。桌面窗口控制按钮（最小化 / 最大化 / 关闭）全局由应用自绘（`titleBar.controls = "app"`，`WindowControls` 36×30、紧凑 30×30，关闭悬停使用 `bg-destructive/15` 或暗房 `bg-destructive/45`），不再为原生 caption 预留 100px。
- **间距**：二级页（来源 / 下载 / 设置）统一 680px 居中单列（`maxWidth 728` 含 24px 内边距，`PageTop` 同宽）；浏览页桌面 gutter 28；移动端页面左右 24px（浏览 gutter 另有约定）。
- **断点**：`COMPACT_BREAKPOINT = 760`；`< 480` 为手机收紧（`isPhone`）；`isWideDesktop()` 仅在非紧凑且宽 ≥ 960 时启用桌面导轨；`viewportWidth()` 返回主内容可用宽度（宽桌面扣除 `RAIL_WIDTH`）；触控与安全区按 `isTouch()` / `safeInsets()` 区分。

## 4. `src/ui/` 控件层

所有页面只能组合 `src/ui/` 控件与布局原语；图标只用 `src/ui/Icon`（Lucide SVG）；颜色只用语义类名或 `token()`。

- **Button / IconButton / ButtonRow**：10px 圆角，无阴影；变体 `primary`（石墨 / 深色米白）、`plate`（暗房中白底黑字主按钮）、`secondary`、`outline`、`ghost`、`brass`、`danger`；尺寸 `sm`（h-8）/ `md` / `lg`，触控平台使用紧凑高度（sm 36 / md 40 / lg 44dp，IconButton 36–44dp），避免工具栏与设置行被过大的按钮撑开。
- **Input / SearchInput / Field**：10px 圆角、无阴影；`SearchInput` 支持 `filled`（浅灰填充、无描边，用于顶栏 252×34 搜索）；触控端输入框高度 40dp、字号 15px；聚焦为 `ring` 电光蓝环；Field 提供标签、说明与错误文案。
- **Segmented / Select / Switch / Slider**：分段选择小圆角分段，触控端分段高 36dp、字号 13px；Select 弹层 10px 圆角，触控端触发器高 40dp、选项 `py-2.5 text-[14px]`，调用方应显式给出宽度（默认 `min-w-36` 仅在不传 `class` 时保留）；Switch 轨道 `bg-primary` / `bg-secondary`，滑块开启用 `bg-primary-foreground`、关闭用 `bg-foreground`，保证浅色与深色主题下开启 / 关闭两态都清晰可辨；`Progress` 支持 `thin`（3px 细进度条）；Slider 支持 `media` 模式。
- **Feedback**：`ProgressBar`（确定 / 不确定脉冲，支持 `brass | success | undefined`）、`Spinner`、`Skeleton`（glow 脉冲）、`Badge`（4px 扁平标签、弱底色）、`Surface`（14px 卡片、无阴影；二级页不再使用卡片外壳）、`EmptyState` / `ErrorState`（支持 `plain` 无白底无圆角空态）、`Banner`。
- **Dialog / ConfirmHost**：包装 `nsh/base Dialog`，16px 圆角、`bg-popover`、紧凑自适配、内部可滚动；`confirmAction(options)` 走应用内自绘 `alertdialog`（`ConfirmHost` 挂在根节点，`bg-scrim/45` 遮罩、语义图标徽标 + 说明正文、`destructive` 用危险按钮、`cancel` outline；支持 Esc / 遮罩取消、请求队列与 Promise<boolean> 返回值），不再调用系统原生 `AlertDialog`。系统文件 / 文件夹选择器（`FileDialog` / `Picker`）仍由平台提供，无法自绘。
- **Toast**：底部紧凑圆角卡片，`bg-popover` + `border` + `shadow-lg`；左侧 28px 语义色图标徽标（info = 电光蓝高亮 / success = 绿色 / danger = 红色），中间 13px 正文与可选操作按钮，右侧关闭 `IconButton`；桌面固定 380px 宽堆叠在右下角，紧凑布局左右 12px 留边并让位 Dock（`bottom 76 + safe`）；进入 / 离场用 `fast`（180ms）透明度 + 上移过渡，错误 toast `role="alert"`，持续 6.5s，其余 `role="status"` 4.2s / 带操作 7s，最多堆叠 4 条。

## 5. 导航与信息架构

- **桌面宽窗（`isWideDesktop`）**：左侧 68px `DesktopRail`（`bg-card/75` 半透明 + 细右边框，padding 16/0/14）：顶部 36px 应用 logo（圆角 11、下边距 28），五个 46×46 圆角 13 图标导航（av-browse` / av-plugins` / av-downloads` 计数 / av-wit` / av-settings`，图标下 9px/600 文字，间距 8）；选中项为白底 `bg-background` + 轻阴影；底部 40×40 深色圆角 12 加号 `rail-install`。
- **桌面顶栏 `TopNav`**：单个 58px `nsh/base TitleBar`（`app-title-bar`，半透明 `bg-card/80` + 底边框）：左侧来源切换 `top-source`（状态圆点 + 来源名 + chevron；点击若不在浏览页先回浏览再打开筛选/来源弹层），右侧 252×34 `SearchInput filled`（placeholder「搜索作品、艺术家…」，`browse-search`）、更新提示 `sidebar-update`、34px 下载 `top-download` 与设置 `top-settings` 图标，最右侧为自绘 `WindowControls`（`window-minimize` / `window-maximize` / `window-close`）；**不再放 Vitrine 品牌、路由上下文或黑色添加来源按钮**，品牌只在 rail 出现一次。
- **桌面窄窗（非紧凑但 width < 960）**：隐藏左侧导轨与 `top-nav`，仅保留 `app-title-bar` 拖拽条与最右侧紧凑自绘 `WindowControls`，不出现两层顶栏或顶栏文案。
- **移动端（`isCompact`）**：桌面宿主仅保留 40px 空白拖拽条；`CompactHeader` 为「Vitrine」品牌 + 来源名 + 搜索切换 / 筛选 / 设置图标（搜索默认收起，点 `browse-search-toggle` 展开 `browse-search`），其下为横向分类 tabs；底部 `MobileDock`（高 64 + 安全区，`bg-card/86` 半透明 + blur、顶部细边框）为 4 栏导航：浏览 / 来源 / 下载 / 设置，保留计数与既有 testID（WIT 入口已随页面移除）。
- **路由**：`browse / downloads / plugins / settings / gallery`（**Issue #39 移除 `wit`**；v0.6.2 已移除 `detail`）；浏览页常驻底层，其余页面为全屏覆盖层。打开筛选弹层、查看器时隐藏紧凑 Dock。系统返回键顺序：`视频全屏 → 查看器 → 解锁框 → 打开图集提示（post-open）→ 筛选弹层 → 组件总览 → 其他页面 → 浏览页`。
- **空画廊**：无已启用来源时，浏览页显示中性空态（安装插件 / 查看插件规范）；停用最后一个来源立即回到该状态。

## 6. 页面规范

### 6.1 浏览页（BrowsePage，Issue #39 重做：标题 + 纯文字分类 tabs + 无角标瀑布流）
- **全出血瀑布流**：无 Bento、无统计磁贴、无焦点图集、无继续浏览卡。桌面 `BrowseHead`（`browse-head`）左侧大号标题（「全部作品」/ 当前分类 / 搜索词）与数量副标题，右侧为纯文字 `CategoryTabs`（`browse-categories`，无边框无底色、选中项墨色下划线；`browse-category-all` 与 `browse-category-<catId>`，只取 `kind === "category"` 或非 section/tag 前 5 / 7 项），再右侧为安静的筛选 `browse-filter` 与刷新 `browse-refresh` 图标。
- **已删除的旧结构**：桌面 `BrowseToolbar`、移动 `CompactToolbar`、`FilterChip / ClearAllChips / ActiveFilterChips`、`browse-toolbar` / `browse-compact-toolbar` / `browse-clear-all` / `browse-active-filters` 全部移除；页面上不再出现摘要文字行、激活筛选 chip 行或独立工具条行。筛选弹层由 `browse-filter` 打开；顶栏来源入口 `top-source` 桌面同样打开 `filter-sheet`（不是独立的 `source-sheet`）。
- **筛选弹层 `FilterOverlay`**：`filter-sheet`、`filter-sheet-scrim`、`filter-sheet-close`；桌面居中 `max-w-[660px]`、内部 `Scroll` 使用 `maxHeight` 自适应，底部「清除筛选」+「查看结果」，点选不自动收起；紧凑为底部圆角弹层，选中自动收起。`BrowseFilters` 选中态统一为电光蓝高亮（`bg-highlight/border-highlight`、`text-highlight-foreground`）。标签桌面预览 8 项 / 触控 5 项，超出提供展开 / 收起。
- **紧凑头部与搜索**：`CompactHeader` 显示 Vitrine 品牌 + 来源名，搜索默认收起，`browse-search-toggle` 展开 `browse-search`；右侧筛选 / 设置图标与横向分类 tabs；保留 `UpdateHint compact`（`sidebar-update`）。筛选 / 查看器打开时隐藏 Dock。
- **瀑布流卡片 `PostCard`**：无白卡边框与阴影，圆角 12px 图片块（`post-${id}` / `post-cover-${id}`），**移除黑色播放 / 锁角标**；图片下方为标题、日期与数量 / 类型元信息；使用 `MASONRY_RATIOS` 与 `coverHeight(width, index)` 形成错落列高，`masonryColumns(items, cols)` 将卡片分配到桌面 5 / 紧凑 2–4 列；保留 35ms 错峰淡入；`SkeletonGrid` 为瀑布流骨架。
- **分页与搜索**：320ms 搜索防抖、滚动复位、错误重试；滚动加载更多仅在 `e.offset.y > 24 && remain < 320` 时触发；空态区分「空画廊」「这个站点还没有内容」「没有匹配的图集」；从查看器返回保留滚动位置、已加载页与筛选。

### 6.2 来源页（PluginsPage，Issue #39 重做：极简来源行 + 单任务详情对话框）
- `PageTop` 680px 列：标题「来源」23px + 副标题「安装、启停与管理站点插件；插件只能访问清单声明的域名。」；页头不放安装按钮。
- `PluginRow`（`plugin-${id}`）为极简来源行：首字母圆角块、名称 + 等宽版本、一句描述、等宽 meta（`id / wasm32-wasi`），右侧 `Switch`（`plugin-switch-${id}`）+ 状态文字与 chevron 详情按钮 `plugin-details-${id}`。行内不再堆叠权限摘要、功能列表、安装时间 / 大小 / SHA-256、日志 / 卸载小字。
- **详情对话框 `plugin-details-dialog`**：单一任务 `Dialog` 承载全部低频信息——权限声明 `plugin-permissions-${id}`、功能 / 域名 / Referer / 刷新 / 配额 / 安装时间 / 大小 / SHA-256 等安装信息，footer 提供 `plugin-logs-${id}`（打开日志对话框）与 `plugin-uninstall-${id}`（卸载确认）；保留原有 testID 与行为。
- 非空流程：行列表 → 48px 虚线「添加来源」行（`install-plugin`）→ 居中「查看插件规范」ghost。空态使用 `EmptyState plain` 并保留 `install-plugin`。
- 保留安装预览（`install-dialog`）、确认与真实进度、检查失败、日志复制 / 清空与空态引导；所有宽度计算使用 `viewportWidth()` 避免桌面导轨导致溢出。

### 6.3 图集直达查看器与打开提示（v0.6.2 移除详情页）
- **架构变更**：独立 `DetailPage` 与 `detail` 路由已删除；作品卡点击（`post-${id}`）直接拉取帖子详情并在有媒体时打开全屏查看器，密码帖在 `UnlockDialog` 解锁成功后同样直达查看器；取消解锁留在浏览页。
- **`PostOpenNotice`**：拉取详情 / 锁定时显示轻量浮层 `post-open-loading`（`bg-background/75` + spinner「正在打开图集…」）；无媒体或加载失败显示 `post-open-dialog`，空媒体标题「没有可展示的媒体」并显示「该帖子没有可展示的媒体。」，加载失败标题「详情加载失败」并显示错误原因；可重试 `post-open-retry`（非空媒体错误）或 `post-open-close` 返回列表。
- **正文与下载项归属**：查看器桌面信息抽屉与 `viewer-more-dialog`（作品详情对话框）共用 `ViewerDetails` 信息层级：快捷操作（下载原图 / 本地打包 / 原帖，暗色区域用 `MediaButton` 细描边按钮避免亮白块）、摘要、默认折叠 4 行且可「展开全文」的正文、合并规格 / 分类单行、附加下载项（直链 / 网盘解析 `download-option-${i}` 与解压密码复制 `download-option-password-${i}`）、去重后的相关链接；整帖 ZIP 汇总 `download-album` 与复制来源链接归入作品详情。

### 6.4 查看器（ViewerOverlay / VideoPlayer，Issue #39 重做：媒体全屏 + 可开合信息抽屉）
- **暗房根**：`bg-viewer` 全窗口，顶栏 desktop 54px / compact 48px（避让状态栏；桌面头部 `desktop={{ windowDrag: true }}` 可拖动 / 双击最大化）：左侧 `viewer-close` + `viewer-counter`；桌面右侧 `viewer-info-toggle`（开合信息抽屉）、`viewer-download`（下载当前）、`viewer-more`（作品详情），以及最右侧自绘 `WindowControls`（`viewer-window-minimize` / `viewer-window-maximize` / `viewer-window-close`，暗房 `tone="media"`，紧凑为 30×30）；紧凑右侧仅 `viewer-info-toggle`（打开同一个作品详情对话框，**不再重复放 ellipsis 按钮**）。`MediaButton` 为透明隐形式图标按钮，无边框。原生 caption 已隐藏，顶栏不再预留 `headerPadRight = 100`。
- **桌面信息抽屉（默认收起）**：宽 **328px**（`INFO_PANEL_WIDTH = 328`）、`bg-viewer-panel` + 左细边框，padding 22，`Scroll` 可滚，`viewer-info-close` 关闭；内部 `ViewerDetails`：标题 + 来源 · 日期 · 页码元信息、暗色细描边快捷操作（「下载原图 / 本地打包 / 原帖」）、摘要最多 2 行、正文默认折叠 4 行（`viewer-body-toggle` 展开全文，切媒体复位）、合并规格与分类 `viewer-spec`、「附加下载」列表（含解压密码复制）、去重后的相关链接（过滤与 `sourceUrl` 重复项）。**删除底部全宽白色 `plate` 大按钮与文章式常驻栏**，暗色面板不再使用 `Button variant="outline"`；`chrome().side` 随抽屉开合（`104` 或 `104 + 328`），图片 `fitZoom()` 同步。
- **作品详情对话框 `viewer-more-dialog`**：标题为帖子标题、description 为摘要，`viewer-more-close` 关闭；与抽屉共用 `ViewerDetails`，提供快捷操作行（`viewer-more-download-current`、`download-album`、`viewer-more-open-source`、`viewer-copy-source`）、完整正文、`附加下载（n）`（`viewer-downloads`，每项 `download-option-${i}` 与 `download-option-password-${i}`）与 `相关链接（n）`（`viewer-link-${i}`）；正文与下载项保持 `selectable` / 分隔线行。
- **桌面舞台内缩略图与缩放**：舞台下方 58px 行（`viewer-thumbs`），44×34 圆角 6 缩略图居中排布（`viewer-thumb-${i}`，非当前项 opacity 0.45，当前项 2px 白边），点击 `viewerJump(index)` 跳转并预热邻图；右侧为无量底缩放控件（`viewer-zoom-out` / `viewer-zoom-label` / `viewer-zoom-in` / `viewer-fit` / `viewer-actual`，仅图片显示）。
- **移动端底部极简信息条**：高度约 64（`viewer-info`），只保留标题、`来源 · 页码` 与下载（`viewer-download`）/ 外部链接小图标；不再展示摘要、正文、大按钮或双按钮行；顶部信息按钮打开作品详情对话框查看完整内容与附加下载。`testID` 保持不变。
- **移动端缩放条**：图片时悬浮在舞台底部 8px（`viewer-zoom-bar`，高 36、`bg-viewer-panel/85`、10px 圆角、细边框），提供缩小 / 百分比 / 放大 / 适应 / 1:1，功能与 `testID` 不变，视觉融入暗房。
- **图片舞台 `ViewerImageStage`**：`<Image>` 只在有效路径分支中创建一次，加载尺寸与缩放 / 平移仅更新样式绑定（`fadeDuration={0}`），避免大图闪烁；支持双指捏合 1–4×、双击放大、放大后拖动、左右滑动切图；`fitZoom()` 基于 `chrome()`（桌面 top 54 / bottom 24+58 / side 随信息抽屉）与 inset 36 计算，紧凑 inset 16。保留 `viewer-image` / `viewer-prev` / `viewer-next` / `viewer-zoom-*` / `viewer-fit` / `viewer-actual`。
- **滑动轨道与邻图预览（Issue #39 追加）**：舞台 `onLayout` 记录宽度 `stageW`，当前页与左右邻页（`viewer-swipe-prev` / `viewer-swipe-next`，图片显示原图缓存、视频只显示海报与播放图标）共用原生 `AnimatedValue` `swipeX` 平移；触摸按下由 `onTouchStartCapture` 记录起点，横向移动 > 3px 即接管（无 8px 死区），松手按 170ms 缓动滑出整页后 `viewerMove`，未达阈值 / 轻微滑动 150ms 回弹；预取相邻项按循环索引进行，视频只预取海报。图片与视频都支持左右滑动（视频画面上横滑切媒体，不拖进度条），放大后的图片仍优先平移。
- **视频全屏（Issue #39 追加）**：`VideoPlayer` 控制条新增 `${testID}-fullscreen` 按钮（查看器内 `viewer-video-fullscreen`，`maximize` / `minimize` 图标与「全屏 / 退出全屏」标签）；全屏时隐藏查看器顶栏、桌面缩略图 / 信息抽屉与移动底部信息条，播放器铺满窗口并保留底部安全区；桌面 Esc 与 Android 系统返回键先退出全屏，`store.ts` 的 `viewerFullscreen` 由 `App.tsx` BackHandler 优先处理，切换媒体或关闭查看器自动复位。
- **视频 `VideoPlayer`**：
  - 暗色舞台 + 准备 / 播放提示 / 缓冲 / 错误浮层；暗色播放条、方形圆角次按钮、主播放圆钮、等宽时间与进度 / 音量滑块、全屏按钮；保留 15 秒无进度超时兜底与 `${testID}-*` testID（查看器内为 `viewer-video-play/seek/mute/volume/fullscreen`）；视频模式隐藏图片缩放控件。
  - **播放策略**：`initialPlaybackMode` / `nextPlaybackFallback`（`src/media-path.ts`）统一管理播放源与有向回退，`attemptedModes` 防止循环。HLS / DASH（`.m3u8` / `.mpd`）在所有平台都直接远端播放，绝不请求宿主缓存（宿主 `cache_media` 明确拒绝把流媒体清单当普通文件）；Android 普通 HTTP(S) 视频优先远端直连（交给 NSH 原生 `<Video>` 处理重定向 / HLS），失败回退 `content://`，再回退 `file://`；桌面普通 HTTP(S) 视频优先本地缓存，缓存失败或本地文件播放失败时回退远端直连一次，远端也失败则停止并显示错误层；普通本地路径桌面只走缓存，Android 仍有 `content:// → file://` 回退。错误层提供重试与浏览器打开；HLS / DASH 额外提示取决于系统解码支持；`videoErrorText` 映射可读错误原因。

### 6.5 下载中心（DownloadsPage，v0.6.1 无卡片任务行）
- PageTop 680px 列：标题「下载」+ 副标题「下载任务会保存在设置中的下载目录」；右侧桌面为 ghost「打开下载目录」，紧凑按既有规则显示 / 复制路径；状态筛选 `Segmented`（`downloads-filter-*`）+ 汇总文本「共 n 个任务」。
- 任务行 `task-${id}` 为分隔线行（无外卡片 / 无嵌套底色）：52×40 灰底缩略块、13px 标题 + 右上状态文字、11px 元信息、3px 细进度条（`Progress thin`）+ 字节 / 百分比；解压密码、错误、暂停说明、文件路径均为无底色行；操作集中为紧凑 ghost 按钮（`h-7 px-2`）。保留暂停 / 继续 / 取消 / 重试 / 删除文件 / 打开文件夹 / 复制路径 / 移除记录 / 清理已结束记录与 `testID`。
- 空态 / 筛选空态使用 `EmptyState plain`（无白底白卡外壳）；**滚动稳定性**：`downloads-scroll` 只在空态 / 列表态切换时挂载，内容在 `Scroll` 内响应式更新，500ms 轮询不重建 `Scroll`；紧凑底部预留 76 + 安全区。

### 6.6 设置页（SettingsPage，Issue #39 重做：680px 单列安静行式，全部直接可见）
- **结构**：`settings-page` / `settings-scroll`，内容列 `maxWidth 680`，标题「设置」（`settings-title`，桌面 23/24px、紧凑 21px）+ 副标题「所有更改立即生效，并保存到本地数据目录。」；顶部与左右内边距显式叠加 `safeInsets()`（Android 状态栏不压标题）；**删除 `advancedOpen` / `themeOpen` / `limitOpen` 与对应弹窗**，原「高级设置」全部直接呈现为分组行，无卡片外壳与胶囊。分组顺序：**外观 / 下载与存储 / 网络 / 数据与诊断 / 关于 / 开源与协议**。紧凑端简单设置行保持左标题说明 + 右控件的水平排布（控件不再 `w-full` 铺满整行）；关于行内容较宽，紧凑端纵向堆叠。
- **外观**：主题内联 `Segmented`（`settings-theme-light/dark/system`，无冗余描述）；**不保留只读伪设置行（已删除图片圆角 14 px）**。
- **下载与存储**：保存位置改为自定义块（标题 + 更改 / 复制 + 说明 + 等宽路径单行截断），修复长路径与说明重叠；并发内联 `Segmented`（`settings-concurrency-1..4`，移动端 `w-full`）；缓存上限与媒体缓存合并为一行 `settings-cache-row`（标题 + 描述 `已用 X / 上限 · 超出后自动清理最早查看的图集`，右侧 `Select`（`settings-cache-limit`，512 MB–8 GB）+ ghost「清理」`settings-clear-cache`）。
- **网络**：代理模式内联 `Segmented`（`settings-proxy-mode-system/direct/custom`）；代理地址 `Input`（`settings-proxy-url`）+ `settings-proxy-save` 仅在自定义模式显示——切到自定义即先展开输入，有效地址自动保存并 toast，无效地址暂存草稿并内联报错、禁用保存，切回系统 / 直连隐藏并清草稿；无「当前生效」冗余文案。
- **数据与诊断**：数据目录复制 / 桌面打开（`settings-copy-data` / `settings-open-data`）、下载目录更改 / 复制 / 桌面打开（`settings-choose-dir` / `settings-copy-dir` / `settings-open-dir`，触控端隐藏打开目录动作只留复制路径），动作为 ghost 按钮；运行诊断单行「插件实例：N · 宿主状态正常」+ ghost 刷新。
- **关于**：Vitrine 版本行（`settings-version`）、检查更新 `settings-check-update`（单个应用更新对话框 `update-dialog` 保留，`UpdatePanel` Markdown 渲染与下载 / 重试行为不变）。**按安装方式自更新（Issue #38 / v0.8.0）**：`installInfo()` 诊断接口与更新面板 `update-install-mode` 展示当前安装形态（安装程序版 / 便携版 / MSIX / Android APK / 开发环境）与升级策略；便携版与 Android 走 NSH Updater（Android 拉起系统安装器，便携版保留「退出时安装」），Windows 安装程序版与 MSIX 走宿主 `vitrine-native` `Updater` 后端，读取签名 `latest.json` 的 `variants.windows-x86_64.{setup,msix}`，校验 SHA-256 后执行隐藏 PowerShell 静默 Inno 升级或 `PackageManager` MSIX 部署；安装版 / MSIX 隐藏「退出时安装」，错误态提供 `update-open-release` 前往发布页，Android 缺少安装未知应用权限时给出中文设置指引；手动检查 / 下载 / 安装状态机统一由 `src/update.ts` 管理。
- **开源与协议**：产品官网 / GitHub 仓库 / 插件规范 / 隐私说明压成一行可换行的 `LinkItem`（文字 + 外链图标，`settings-website/repo/spec/privacy`）；**删除 WIT 协议链接**。
- 代理校验、并发、缓存上限与清理、诊断刷新、外链复制与 toast 行为保持；更新对话框仍支持进入设置页时若 `hasPendingUpdate()` 为真则初始打开。移动端主题 / 并发 / 代理分段与缓存上限下拉保持内容宽度，不再全宽铺满。

### 6.7 已移除：WIT 协议页（Issue #39）
- 应用不再提供独立 WIT 页面：`WitPage`、路由 `wit`、桌面导轨 / 移动 Dock 的 WIT 入口、设置页 WIT 协议链接、`src/wit-source.ts` 与 `scripts/sync-wit.mjs` 均已删除；CI 不再运行同步脚本，改为校验 `wit/site-plugin.wit` 与 `ext/vitrine-native/wit/site-plugin.wit` 两份契约副本哈希一致。
- 协议规范仍通过仓库文档 [`docs/plugin-spec.md`](docs/plugin-spec.md) 与 WIT 原文件提供；**不要恢复 WIT 页面、生成源码或导航入口**。

### 6.8 组件总览（GalleryPage）
- 路由 `gallery`，保留开发用组件总览（Luma 色板、按钮变体、Badge、Spinner、Dialog 与圆角规范，`gallery-page` / `gallery-back` / `gallery-dialog`）；v0.6.1 起已从设置页移除入口，不作为产品导航项。
## 7. 动效令牌与按屏动效清单

**令牌**（`src/ui/motion.ts`）：`instant 120ms` / `fast 180ms` / `base 240ms` / `slow 360ms` / `slower 500ms`；进入 `ease-out`，以颜色与透明度过渡为主。`motionClass()` 在 `reduceMotion()` 为真时返回 `transition-none`；Skeleton / 不确定进度条使用 `createMotion({ enter: "glow" })` 原生脉冲；Dialog 使用 sh/base` 原生 `animation="fade"`。

| 屏幕 | 状态变化 | 动效实现 | 减少动态效果 |
|---|---|---|---|
| 全局壳层 / 导轨 / 顶栏 / Dock | 导航项悬停 / 选中、按钮按压 | 颜色 `instant`；选中项电光蓝高亮；按压 `scale 0.97` / IconButton `0.94` | 无过渡 |
| 全局壳层 | Toast 出现 / 消失、Dialog / Confirm 开关 | Toast 透明度 + `translate-y-2` `fast`；Dialog 原生 `fade`；Confirm 同 Dialog | `reduceMotion()` 时 Toast 退化为 `transition-none` |
| 浏览页 | 作品卡错峰出现、悬停、筛选 / 来源弹层 | 卡片 35ms 错峰淡入；悬停仅轻微透明度 / 图片缩放；弹层即时挂载 / 卸载 | 错峰淡入取消，即时显示 |
| 浏览页 | 搜索防抖、加载更多、Skeleton | 搜索 320ms 防抖；Skeleton 与不确定进度 glow 脉冲；确定进度宽度 `base` | 脉冲由原生层控制 |
| 来源 / 设置 / 下载 | 列表、开关、筛选、进度 | 颜色 `instant`；Switch 轨道与滑块颜色过渡；进度宽度 `base` | 无过渡 |
| 详情 / 查看器 | 返回、下载、媒体按钮、切图、抽屉与缩略图 | 颜色 `instant`、按压反馈；图片 `fadeDuration=0`，缩放 / 平移只更新样式绑定；切图轨道跟手，松手 170ms 缓出整页 / 150ms 回弹（原生 `AnimatedValue`）；信息抽屉与视频全屏即时显隐 | 手势缩放保留，切图取消滑出动画改为即时切换 |
| 视频播放器 | 准备 / 播放提示 / 缓冲 / 失败浮层 | 浮层即时显隐；主按钮颜色 `instant`、按压反馈；滑块即时跟手 | 无过渡 |
| 解锁对话框 | 打开 / 校验失败 / 解锁成功 | 同全局 Dialog `fade`；错误文案即时更新 | 同上 |

## 8. 可访问性

- 所有可点 `View` 具备 `role="button"`、`focusable` 与 `accessibilityLabel`；开关、筛选 chip、缩略图提供 `accessibilityState`（`selected` / `expanded` 等）；IconButton 必有 `label` 并生成桌面 tooltip。
- 键盘焦点环统一 `FOCUS_RING`（2px `ring` 电光蓝 + 偏移）；桌面保留 Esc / ←→ / Ctrl+滚轮 / 0 / 1 等快捷键。
- 触控目标：按钮最小 36dp（sm）/ 40dp（md）/ 44dp（lg），IconButton 36–44dp，输入框 / Select / 搜索框 40dp，分段选项 36dp，设置行最小高 48dp；筛选 chip 44dp，Dock 单项 48px 高。移动端控件高度与 13px 设置标题、11.5px 说明保持协调。
- 对比度：浅色石墨主按钮 / 深色米白主按钮使用对应 `primary-foreground`；电光蓝强调使用 `highlight-foreground` 配对；暗房文字使用 `on-media` / `viewer-panel-foreground`；代码高亮色在 `code-bg` 上保持可读。
- 状态不依赖颜色单独表达：密码帖有锁图标 + 文案，下载状态有文字标签，错误有标题 + 说明 + 重试，选中导航带文字 / 图标与高亮双重提示。

## 9. 收尾检查（Finishing checklist）

- [x] 页面与组件无 raw hex；颜色全部引用 `theme/vitrine.json` 语义令牌或 `token()`。
- [x] 页面只组合 `src/ui/` 与布局原语；图标全部来自 `ui/Icon`。
- [x] 浅色 / 深色两套主题在桌面宽窗 / 窄窗与移动端紧凑布局下逐页检查：浏览、来源与详情对话框、查看器（默认 / 信息抽屉 / 作品详情）、筛选弹层、下载中心、设置（顶部 / 底部）；WIT 页面与导航入口已移除。
- [x] 浏览页全出血瀑布流无白卡边框；桌面标题 + 右侧纯文字分类 tabs + 筛选 / 刷新图标，无旧工具条 / 筛选 chip 行；卡片无播放 / 锁角标；筛选选中态为电光蓝。
- [x] 桌面宽窗有 68px 导轨 + 58px 顶栏（来源 + 搜索 + 下载 / 设置图标，品牌仅 rail 一次）；桌面窄窗进入紧凑布局，不出现 `top-nav`；移动端 64px 4 栏 Dock（浏览 / 来源 / 下载 / 设置）且筛选 / 查看器隐藏 Dock；移动端搜索默认收起可切换。
- [x] 来源极简行 + 虚线添加来源；权限 / 安装信息 / 日志 / 卸载全部收进单一 `plugin-details-dialog`；无行内小字堆叠。
- [x] 设置页 680px 单列安静行式，外观 / 下载与存储 / 网络 / 数据与诊断 / 关于 / 开源与协议全部直接可见，无高级设置弹窗、无主题 / 缓存上限弹窗、无只读伪设置行；缓存上限与用量合并单行；代理地址仅自定义模式显示并可草稿内联报错；外链一行可换行且不含 WIT；深色 Switch 开启 / 关闭滑块均清晰。
- [x] 查看器桌面信息抽屉默认收起（`viewer-info-toggle` 开合，宽 328px），无名亮底大按钮 / 常驻文章栏；抽屉与作品详情对话框共用信息层级，暗色面板快捷操作使用细描边暗色按钮；紧凑布局只留信息按钮打开作品详情；移动端底部 64px 极简信息条只留标题、来源 / 页码与小图标；桌面窗口按钮全局自绘，查看器顶栏以 `viewer-window-*` 收尾且不再与系统 caption 重叠；原有缩放 / 切图 / 视频 / 返回键交互不回归；舞台邻图预览跟手滑出、视频控制条全屏按钮与全屏返回键退出已核验。
- [x] WIT 页面、`wit` 路由、导航项、`wit-source.ts`、`sync-wit.mjs` 与设置入口全部移除；两份 WIT 契约副本哈希一致。
- [x] 空 / 加载 / 错误 / 空结果 / 加载更多失败 / 加载到底状态齐备；`features.*` 控制对应 UI 显隐。
- [x] 紧凑布局筛选弹层不被 Dock 遮挡；图集点击直达查看器；设置页全部分组可滚且不溢出；下载中心滚动位置稳定。
- [ ] Android 真机 / 模拟器实机验证（当前不可用，见 §10）。

## 10. 验证记录与未决

- **v0.8.0 修复与自更新（Issue #38 / #43 / #45 / #46 / #47）**：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`nsh check`、`nsh build` 通过；全量 `nsh test` **94/94** 通过（51 Rust 单测 + 3 Rust e2e + 40 TSX）；两份 WIT 契约副本哈希一致。正式截图更新桌面浏览 / 查看器自绘窗口控制、紧凑设置顶部 / 中部（含深色顶部）、自绘卸载确认框与 Toast；其余沿用 v0.7.0 真实宿主截图。按安装方式自更新真实 `setup.exe` 静默升级、真实 MSIX 部署与 Android 真机安装尚未实机复验。
- **Issue #47 自绘确认框与 Toast 重做**：`Dialog.tsx` 移除 `AlertDialog`，新增全局 `ConfirmHost` + `confirmAction` 自绘 `alertdialog`（深色 / 浅色 scrim 遮罩、危险 / 普通图标徽标、队列与 Esc / 遮罩取消），来源页卸载插件与下载中心删除文件 / 清除记录 / 移除任务全部改为自绘确认框；`Toast.tsx` 重做语义图标徽标、13px 正文、独立操作行、关闭按钮、380px 桌面宽卡与紧凑端 Dock 上方留白、进入 / 离场过渡与错误 `role="alert"`；`App.tsx` 挂载 `ConfirmHost`。`App.test.tsx` 新增自绘卸载确认（Esc / 取消按钮）、删除 / 清理 / 移除确认与 Toast 手动关闭断言，已移除对原生 `app.onDialog` 的依赖。
- **Issue #39 / v0.7.0 全界面重做（已确认并发布）**：`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`nsh check`、`nsh build` 通过；全量 `nsh test` **76/76** 通过（39 Rust 单测 + 3 Rust e2e + 34 TSX，含 WIT 页面移除、设置单页与代理草稿 / 校验、查看器作品详情、邻图滑动动画与移动端视频全屏 / 视频横滑切换等断言）；两份 WIT 契约副本哈希一致（`75B59E6A…`）。`screenshots/luma/` 与 `website/assets/screenshots/luma/` 同步 30 张已确认的真实宿主截图（桌面 1280×840 浅 / 深色 17 张、紧凑 390×844 11 张、窄窗 700×820 2 张；**Windows 宿主渲染，非 Android 真机 / 模拟器**），覆盖浏览、筛选、查看器默认 / 信息抽屉 / 作品详情、紧凑查看器视频 / 视频全屏、来源、来源详情、下载、设置顶部 / 底部与窄窗；WIT 页面与旧版高级设置 / 旧设置 / 旧查看器截图已从正式目录移除。已修复问题：设置保存路径与说明重叠、toast 污染来源截图、查看器图标被原生最大化按钮压住、深色 Switch 开启态白钮叠白轨不可见（`Switch.tsx` 改为开启 `bg-primary-foreground` / 关闭 `bg-foreground`）、暗色抽屉 `Button variant="outline"` 变亮白块（改为 `MediaButton` 细描边）、移动查看器顶部重复 ellipsis（移除，仅留 info 打开作品详情）；WIT 页二次重做后按用户要求整体移除；查看器滑动改为邻页轨道 + 原生动画值并在视频画面上支持横滑切媒体，视频控制条新增全屏（退出全屏支持 Esc / Android 返回键）。
- **历史 v0.6.2 验收**：`nsh check` 通过；`nsh build` 通过；`node scripts/sync-wit.mjs --check` 通过（340 行）；`nsh test` 全量通过（**75 项**：39 项 Rust 单测 + 3 项 Rust e2e + 33 条 TSX 测试）；当版 `screenshots/luma/` 与官网 20 张截图已由 v0.7.0 的 30 张真实截图取代。
- **未决 / 限制**：本机无 Android 设备或模拟器，Android 紧凑布局、视频全屏系统栏与视频播放链路仅通过 Windows 宿主紧凑渲染、纯函数单测与宿主实现检查验证；移动截图为 Windows 宿主 390×844 窗口，顶部仍可见宿主原生 caption 按钮（已与查看器图标错开，真机 Android 无此按钮）；「Android HTTP(S) 远端直连优先」真实机型兼容性待安装 APK 后复验。Issue #38 按安装方式自更新已随 v0.8.0 发布准备：Rust `Updater` 单测、签名清单生成校验与 TSX 更新流程测试通过，但真实安装程序静默升级、真实 MSIX 部署与 Android 真机安装仍需在发布后实机复验。

## 11. 版本记录

- **v0.8.0 修复与自更新（Issue #38 / #43 / #45 / #46 / #47）**：全局自绘窗口控制（顶栏 / 窄窗 / 查看器，移除原生 caption 避让）；桌面 HLS / DASH 直连与普通视频缓存失败自动回退远端；Android 设置页安全区避让、水平行式紧凑布局与控件尺寸收敛；自绘 `ConfirmHost` / `confirmAction` 确认框替换原生 `AlertDialog`，Toast 通知卡重做；按安装方式分流的内置自更新（便携版 / Android 走 NSH Updater，Windows setup 静默 Inno 升级，MSIX 走 `PackageManager` 部署，`scripts/build-update-manifest.mjs` 生成含 `variants` 的签名清单）；版本升至 **v0.8.0 / build 16**。
- **v0.7.0 全界面重做（Issue #39）**：按用户「放弃现有页面结构、重新对接插件协议设计全部界面」的要求彻底重做——浏览页标题 + 纯文字分类 tabs + 筛选 / 刷新图标（删除桌面 / 移动工具条与筛选 chip 行、卡片播放 / 锁角标）；来源页极简行 + 单任务 `plugin-details-dialog`；查看器媒体全屏 + 默认收起 328px 信息抽屉（移除底部全宽白色大按钮与常驻文章栏）+ 作品详情对话框 + 移动端 64px 极简信息条 + 桌面 caption 避让；设置页 680px 单列全分组直接可见（移除高级设置 / 主题 / 缓存上限弹窗，缓存合并单行、代理仅自定义显示、外链精简）；移除 WIT 页面、`wit` 路由、导航入口、`wit-source.ts`、`sync-wit.mjs` 与 CI 同步检查，导航收敛为 4 栏；`Switch` 深色开启态对比修复；查看器舞台邻图预览 + 原生动画值跟手滑动、视频画面横滑切媒体、视频控制条全屏与返回键先退出全屏；`App.test.tsx` 同步 34 条断言；版本升至 **v0.7.0 / build 15**，正式截图同步至 `screenshots/luma/` 与官网（30 张真实宿主截图），发布说明由 `CHANGELOG.md` 当前章节生成。
- **v0.6.2 设置页极简与图集直达查看器（Issue #36）**：按已确认 Luma 原型收敛设置页并取消独立详情页——桌面设置页三组（外观：主题 / 图片圆角；下载与存储：保存位置 / 缓存上限；关于：Vitrine 版本行 + 检查更新 + 高级设置入口），移动端四行列表；代理 / 并发 / 缓存清理 / 诊断 / 数据 / 协议外链收进「高级设置」对话框；点击图集或解锁成功后直接打开查看器，无媒体/加载失败用 `PostOpenNotice` 轻量对话框；查看器桌面 312px 常驻信息面板（移除开关）与移动底部信息 sheet 保留，完整正文 / 图集 ZIP / 附加下载项 / 解压密码 / 相关链接收进「更多」对话框；升版本至 v0.6.2 / build 14（75 项测试，20 张真实截图重采）。
- **v0.6.1 对齐流光 Luma 原型（Issue #34）**：以已确认的 Luma 原型为准复核并重做除浏览 / WIT 主体外的全部页面与壳层 —— 桌面 68px 导轨 + 58px 顶栏（来源 + 搜索 + 下载 / 设置图标，移除重复品牌与黑色添加来源）；来源 / 下载 / 设置 / 详情统一 680px 单列分隔线行式布局、零卡片外壳；设置移除界面预览调试行；详情改编辑式单列并可携带 meta 打开查看器；查看器改 312px 暗色抽屉 + 舞台内 44×34 缩略图 + 白底 `plate` 按钮 + 移动底部常驻信息 sheet；WIT 删除代码窗底部突兀的电光蓝复制按钮，仅保留顶部入口；升版本至 v0.6.1 / build 13（75 项测试，23 张真实截图重采）。
- **v0.6.0 流光 Luma（Issue #32）**：整体替换 v0.5.1 纸墨 Atelier —— 冷白 / 石墨 / 电光蓝主题令牌并新增 `code-*` 与 `viewer-panel-*` 令牌；桌面 68px 图标导轨 + 48px 顶栏、移动端 5 栏 Dock；浏览页全出血瀑布流与 28px 标题；查看器暗房 + 底部缩略图条 + 桌面 / 移动暗色信息抽屉；来源、下载、设置（单列）、详情、组件总览同步 Luma 文案与宽度令牌（`viewportWidth()` 扣导轨）；新增 WIT 协议页（桌面索引 + 近黑代码窗 / 移动 4 统计 + 换行目录 + 横向滚动代码 + 自适应高度保证顶部与底部复制入口首屏可见）与 `scripts/sync-wit.mjs` 同步校验、CI 检查；补齐 `CONTRIBUTING.md` 并升版本至 v0.6.0 / build 12（测试 75 项；23 张 Luma 真实截图与官网同步）。
- **v0.5.1 去胶囊化与顶栏融合（Issue #30）**：移除 `RADIUS.pill`，新增 `RADIUS.tag`；设置页紧凑扁平分组、版本单行、次要操作 ghost；更新面板去嵌套卡片；删除独立 `AppTitleBar`，以单个 48px sh/base TitleBar` 融合顶栏。
- **纸墨 Atelier（v0.5.0，Issue #22–#28）**：全量替换 Prism 设计系统与页面布局；浏览页去 Dashboard 化；详情文章式阅读；查看器移除白色信息卡；来源 / 下载 / 设置 / 组件总览中性化；`VideoPlayer` 重写并增加 Android 远端直连优先；Android CI 迁至 `ubuntu-latest`。
- **整体体验优化（v0.4.4，Issue #20 / PR #21）**：设置页更新说明 Markdown；修复下载中心移动端滚动重建与并发竞态；统一收紧密度。
- **Prism（v0.4.3，Issue #16）**：雾白 + 钴蓝 + 橘红、Bento 首屏与胶囊控件，已于 v0.5.0 被纸墨 Atelier 替代；更早设计见 Git 历史。


