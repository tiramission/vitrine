# Vitrine 设计系统（DESIGN）

> 适用版本：v0.4.2 · 目标平台：Windows 桌面（键盘 + 鼠标，窗口 1240×780，最小 960×600）与 Android 移动端
> 主题令牌：[`theme/vitrine.json`](theme/vitrine.json) · TS 侧令牌：[`src/ui/tokens.ts`](src/ui/tokens.ts) / [`src/ui/motion.ts`](src/ui/motion.ts)

## 1. 设计主张

- **暖白画廊 + 中性暗房**：浅色模式用偏暖的纸色底（`#f6f3ec`）与近白卡片，让封面图成为主角；深色模式（`#12110f`）像暗房，界面退到内容后面。
- **一点铜色**：唯一的强调色 `brass`（浅 `#9c6b34` / 深 `#d2a56a`）只给“下载图集”“解压密码”“进度条”“选中态”等关键动作，其余全是中性色。
- **空壳的克制**：没有插件时是一扇干净的空橱窗——空状态一句话说清“Vitrine 本身不内置任何站点”，只留“安装插件…”与“查看插件规范”。
- **中文界面**：界面文案全部 zh-CN，动词开头、说清后果（如“卸载后插件数据与缓存会被清理”），不用感叹号与拟人化营销语。
- **原生感**：所有控件来自 `src/ui/`（包装 `nsh/base` 的行为），不用字符或 emoji 当图标，图标全部是 Lucide SVG。

## 2. 主题令牌（颜色）

所有颜色只在 `theme/vitrine.json` 定义；页面与控件只使用语义 token（`bg-background`、`text-muted-foreground`、`border-border`、`text-brass`…），不写裸色值。

| 角色 | 浅色 | 深色 | 用途 |
| --- | --- | --- | --- |
| `background` | `#f6f3ec` | `#12110f` | 窗口与主区底色 |
| `foreground` | `#1e1b17` | `#efeae0` | 正文与标题 |
| `card` / `popover` | `#fffdf9` | `#1b1916` / `#211e1a` | 卡片、对话框、toast、气泡 |
| `primary` / `primary-foreground` | `#1e1b17` / `#faf6ee` | `#efe9dd` / `#1a1713` | 主按钮（反色墨块） |
| `secondary` / `muted` / `accent` | `#ece6da` / `#ece7dd` / `#e6dfd1` | `#26231e` / `#23201c` / `#2c2822` | 次按钮、占位、悬停水洗 |
| `muted-foreground` | `#6b6357` | `#a59d90` | 次要文字、说明、时间戳 |
| `border` / `input` | `#ddd6c8` / `#cfc7b7` | `#322d27` / `#3d372f` | 描边、输入框描边 |
| `ring` | `#9c6b34` | `#d2a56a` | 键盘焦点环 |
| `brass` / `brass-foreground` | `#9c6b34` / `#fff8ec` | `#d2a56a` / `#231a0f` | 铜色强调：主下载动作、密码、进度、选中 |
| `success` / `warning` / `destructive` | `#2f7a4f` / `#8a5a00` / `#b3362a` | `#62bd8a` / `#e0b25a` / `#e4675c` | 已完成 / 密码帖角标 / 错误与危险操作 |
| `sidebar` 系列 | `#f1ede4` | `#161412` | 左侧栏（含 `sidebar-accent` `#e6dfd1` / `#2a2621` 选中底） |
| `scrim` | `#0c0a08` | `#070605` | 灯箱与视频播放器底（**不透明**，灯箱下不露底页） |
| `on-media` | `#f8f5ee` | `#f8f5ee` | 媒体上的文字与图标 |

## 3. 形状、字体与密度

| 令牌 | 值 | 说明 |
| --- | --- | --- |
| `radius` | 10px | 控件、输入框、小按钮 |
| `radius-card` | 14px | 卡片、对话框、toast、灯箱面板 |
| `radius-pill` | 999px | 角标、分段控件轨道 |
| `font-sans` | Segoe UI Variable Text → Microsoft YaHei UI → PingFang SC → system-ui | 正文与标题 |
| `font-mono` | Cascadia Mono → JetBrains Mono → Consolas | 路径、URL、日志 |
| `SIDEBAR_WIDTH` | 264pt | 左侧栏固定宽度 |
| `COVER_ASPECT` | 1.6 | 帖子卡片封面比例（统一裁切） |
| 焦点环 | `focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background` | 所有可交互元素统一 |

文字层级：页面标题 20px semibold（`PageTop`）→ 区块标题 `SectionTitle`（14px medium + 右侧 12px 说明）→ 正文 14px（行高 22–24px）→ 辅助说明 12px `muted-foreground` → 角标/时间 11px。数字（时长、进度、大小）用 `tabular-nums`。

间距节奏：页面左右留白 28px（`px-7`），卡片内边距 12–16px，卡片间距 12–16px，控件高度 32 / 36 / 40px（sm / md / lg）。

## 4. `src/ui/` 控件层

页面只从 `src/ui/` 组合，不直接给 `nsh/base` 控件写样式；新的外观先加变体。

| 控件 | 包装的 `nsh/base` | 变体与行为 |
| --- | --- | --- |
| `Button` / `IconButton` | `Button` + `Tooltip` | `primary / secondary / outline / ghost / danger / brass`；`sm / md / lg`；`icon`、`loading`（旋转的 `loader-circle`）、`selected`、`tooltip`；按压 `active:scale-[0.98]`（图标按钮 `0.95`） |
| `Input` | `Input` | 带图标/后缀（清空、复制）、错误态与 `accessibilityLabel` |
| `Segmented` | `ToggleGroup` / `Toggle` | 主题三选一、代理模式、缓存上限等分段选择 |
| `Select` | `Select` | 并发数、缓存上限下拉 |
| `Switch` | `Switch` | 插件启用开关；轨道 `transition-colors`、滑块 `transition-transform checked:translate-x-4` |
| `Slider` | `Slider` + `Progress` | 查看器缩放/视频进度与音量；进度指示 `transition-all duration-300 ease-out`，滑块 `hover:scale-110` |
| `Dialog` / `AlertDialog` | `Dialog` / `AlertDialog` | 解锁密码、安装确认、卸载确认、插件日志；底座自带焦点圈定、Esc 关闭、遮罩过渡 |
| `Toast` | `Toast` | 右下角堆叠，最多保留 4 条；`present → ending` 200ms 内 `opacity-100 translate-y-0 → opacity-0 translate-y-2`；`role="status"`、可带操作按钮（复制密码/打开所在文件夹） |
| `Feedback` | — | `Spinner`（`createMotion` 原生 `spin`）、`Skeleton`（`createMotion` 原生 `glow`）、`ProgressBar`（`value` 0–1 填充宽度过渡；`null` 为脉冲不确定态；`tone` neutral/brass/success）、`EmptyState`、`ErrorState`（错误 + 重试）、`Banner`（可带 `testID`） |
| `AppTitleBar` | `nsh/base` 的 `TitleBar` | v0.3.0 桌面自绘标题栏：高 40pt，拖拽移动 / 双击最大化 / 自动为系统窗口按钮留白；左起应用图标、`Vitrine`、分隔线、路由上下文（浏览 / 浏览 · 站点名 / 图集详情 / 下载中心 / 插件管理 / 设置 / 组件总览），右侧「本地画廊 · v0.4.0」。仅在 `titleBar.style = "hidden"` 且桌面平台渲染，覆盖层（抽屉/灯箱/对话框/toast）位于标题栏之下，不遮挡窗口控制区 |
| `Icon` | SVG 资源 | 单一图标族 Lucide（`assets/icons/lucide/*.svg`），按 `tone` 取语义色；不使用字符/emoji |

## 5. 动效令牌

`src/ui/motion.ts`：

| 令牌 | 时长 | 用途 |
| --- | --- | --- |
| `instant` | 120ms | 悬停水洗、颜色变化、焦点环 |
| `fast` | 180ms | 按压反馈、toast 出现/离开、控件状态 |
| `base` | 240ms | 就位（分段选择、图标切换） |
| `slow` | 360ms | 浮层与对话框进入 |
| `slower` | 500ms | 列表成批进入 |

- `motionClass(speed, kind)` 统一产出 `transition-{all|colors|transform|opacity} duration-[Nms] ease-out`；**`reduceMotion()` 为真时返回 `transition-none`**，所有过渡瞬时完成。
- 底座动效：`Dialog`、`AlertDialog`、`Toast`、`Tooltip` 的进入/离开由 `nsh/base` 的原生过渡完成，尊重系统“减少动态效果”；`Toast` 离开时由 `transitionStatus="ending"` + 自身过渡叠一层位移淡出。
- `createMotion`（NSH 0.12）：抽屉滑入、安装完成徽标、加载旋转（`spin`）、骨架与不确定进度脉冲（`glow`）采用 `createMotion` 声明式关键帧；自动尊重系统“减少动态效果”（为真时直接落到终点）。NSH 不提供 Tailwind 式 `animate-spin` / `animate-pulse` 关键帧，连续加载动效一律使用原生 motion。
- 不加装饰性环境动画；只有帮助理解状态变化的动效。

## 6. 动效清单（按屏幕）

> 每行写清：变化 → 工具与令牌 → 减少动态效果时的行为 → 验证方式。
> 验证记号：**[截图]** = 真机 1860×1172 截图逐屏核对（`screenshots/01`–`15`、`00`，v0.2.0/v0.3.1 拍摄）；**[测试]** = `nsh test` 无头用例覆盖（29 条 TSX + 37 条 Rust 单测 + 3 条 e2e）；**[类]** = 由 `src/ui/` 统一类名/底座动效提供；**[走查]** = v0.3.1 代码与设计走查。

### 6.1 全局壳层（App / Sidebar / Toast 宿主）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 侧栏导航项悬停 / 按压 | 悬停水洗 `hover:bg-accent`，`instant` 颜色过渡；按压活性由底座按钮；`active:bg-accent` | 瞬时换色 | [截图] 01/08/10 |
| 侧栏当前页高亮 | 高亮底 `bg-sidebar-accent` 立即切换（无滑动指示条；导航是整页切换，不加多余位移） | 不变 | [截图] 08/10/12 |
| 下载中心角标计数变化 | 纯文本更新，无动画（数值每秒可能变，不做跳动） | 不变 | [测试] 下载闭环 |
| Toast 出现 | `nsh/base` Toast 进入过渡 + `fast`（180ms）自下 8pt 淡入（`translate-y-2 → 0`）；最多堆叠 4 条 | 瞬时出现 | [截图] 06/11；[测试] |
| Toast 离开 | `transitionStatus="ending"`，`fast` 180ms `opacity-0 translate-y-2`，200ms 后出队 | 瞬时消失 | [类] |
| 桌面自绘标题栏（v0.3.0） | `nsh/base` `TitleBar` 原生拖拽与双击最大化；路由上下文切换为文字即时替换，无动画 | 不变 | [测试] 桌面端自绘标题栏；[截图] 00/01-v031 真机 |
| 移动端侧栏抽屉（v0.3.0） | `createMotion`：scrim 淡入 `fadeIn` 180ms；面板 `translateX [-(drawerWidth+24), 0]` 260ms `easeOut`；关闭直接收起（不排队退场） | 直接显示/收起（到终点） | [测试] 移动端抽屉与返回键；[走查] |
| 侧栏新版本提示（v0.3.0） | `sidebar-update` pill 在待安装更新出现时直接显示，点击关闭抽屉并跳到设置页；无脉冲/闪烁 | 不变 | [测试] 应用内更新流程 |

### 6.2 空画廊与浏览页（BrowsePage）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 空画廊引导按钮 / 安装插件按钮 | 悬停 `hover:bg-primary/90`，`instant` 颜色过渡；按压 `active:scale-[0.98]` | 瞬时 | [截图] 00 |
| 侧栏站点展开/收起分类树 | 无高度动画：子项直接出现/移除（列表短且要立刻可点） | 不变 | [截图] 01/12；[测试] |
| 分类/标签选中 | 选中项 `bg-accent` 立即切换（整页列表刷新） | 不变 | [截图] 01 |
| 搜索输入 | 300ms 防抖后请求；结果整页替换，无逐项入场（避免每键重排闪烁） | 不变 | [测试] 搜索 |
| 帖子卡片悬停 / 按压 | 悬停描边转铜色并上浮 2pt（`hover:border-brass/60 hover:-translate-y-0.5`），`fast`（180ms，`motionClass("fast","all")`）；按压 `active:scale-[0.99]`；封面不缩放 | 瞬时 | [类]；[截图] 01/12 |
| 封面加载中 / 失败 | `Skeleton` 用 `createMotion({enter:"glow"})` 呼吸脉冲；失败显示占位图标与“重试” | 骨架屏保留静态占位 | [类] |
| 分页加载更多 | 底部 `Spinner`（`createMotion({enter:"spin"})` 持续旋转）；新行直接出现，不逐项延迟 | 旋转保留 | [测试] 分页去重 |
| 刷新按钮 | 按压 `active:scale-[0.95]`，图标不换；刷新中禁用 | 瞬时 | [类] |
| 主题切换（浏览页整体换肤） | 无整页淡入动画：token 切换即时生效，避免闪屏 | 不变 | [截图] 01 vs 12 |

### 6.3 帖子详情页（DetailPage）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 详情页打开 / 返回 | 覆盖层直接出现/关闭（保留浏览页滚动位置，不做推入/淡入，避免与灯箱叠加） | 不变 | [截图] 02/13；[测试] |
| 媒体图片按压 | 无悬停动效；按压 `active:opacity-95` 即时变暗；右上“查看大图”角标常显 | 不变 | [类]；[截图] 02 |
| “下载图集 (ZIP)”按钮 | `brass` 变体：悬停 `hover:bg-brass/90`，按压 `active:scale-[0.98]` | 瞬时 | [截图] 02/13 |
| 下载项解压密码复制 | 点击后 toast “解压密码已复制”；无图标翻转动画（仅文本状态） | 不变 | [测试] |
| 媒体下载完成 / 失败 | 右下 toast 淡入（同 6.1）；详情页不弹窗打断 | 瞬时 | [截图] 06；[测试] |
| 视频播放 / 暂停图标切换 | `Icon` 按 `playing()` 换 `play` ↔ `pause`；无额外交叉动画（由底座按钮按压反馈覆盖） | 不变 | [截图] 04；[测试] |

### 6.4 视频播放器（VideoPlayer）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 播放/暂停、静音按钮按压 | `active:scale-[0.95]`，`instant` 颜色 | 瞬时 | [截图] 04；[测试] |
| 播放进度与时间 | 进度条指示 `Slider`：`transition-all duration-300 ease-out`；时间文本 `tabular-nums` 每 200ms 更新，无过渡（高频数值） | 进度条即时 | [截图] 04（0:01 / 0:02） |
| 音量滑块 | 轨道填充即时跟手；滑块 `group-hover:scale-110 transition-transform` | 瞬时 | [截图] 04 |
| 缓存中角标 | `Spinner`（`createMotion({enter:"spin"})` 持续旋转）+ 半透明 scrim 药丸 | 旋转保留 | [类] |
| 播放失败 | 整块错误层替换画面，带“重试”；无过渡 | 不变 | [测试] 错误态 |

### 6.5 图片灯箱查看器（ViewerOverlay）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 灯箱打开 | 全屏 `scrim`（不透明）直接覆盖；无缩放放大动画（保证原图加载前不露底页） | 不变 | [截图] 03 |
| 缩放（按钮 / Ctrl+滚轮） | 图片 `transform: scale()` 即时跟手；无补间（缩放需要直接反馈） | 不变 | [测试] 缩放切换 |
| 适应 / 1:1 切换 | 即时跳转，无补间 | 不变 | [测试] |
| 上一张 / 下一张、索引“1 / 4” | 立即切换，索引文本更新，无滑动动画（避免连续翻页排队） | 不变 | [测试] 键盘导航 |
| 顶部/底部工具条按钮 | `IconButton` 悬停水洗、按压 `active:scale-[0.95]` | 瞬时 | [截图] 03；[类] |
| 原图加载中 / 失败 | 先把已缓存的缩略/占位作为底图，加载失败显示“重试” | 不变 | [测试] |

### 6.6 解锁密码对话框（UnlockDialog）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 对话框出现 / Esc 取消 | `nsh/base` Dialog 原生过渡（居中缩放淡入）；焦点圈定在输入框 | 瞬时 | [截图] 05；[测试] |
| 错误密码提示 | 输入框描边变 `destructive` + 下方错误文案（`instant` 颜色过渡）；保留已输入内容 | 瞬时 | [测试] 错误密码 |
| 提交中 | 主按钮 `loading` 显示 `Spinner`（原生 `spin` 旋转）并禁用 | 旋转保留 | [测试] |

### 6.7 下载中心（DownloadsPage）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 任务进度条 | `Slider` 指示 `transition-all duration-300 ease-out`；百分比/大小/速度 `tabular-nums` 直接更新 | 进度即时 | [截图] 07/14；[测试] |
| 进行中数量变化 | 侧栏角标与标题副文案即时更新（不做数字滚动） | 不变 | [测试] |
| 取消 / 重试 / 打开所在文件夹 | `Button` 悬停水洗 + 按压 `active:scale-[0.98]`；点击后 toast 反馈 | 瞬时 | [测试] 取消/重试 |
| 空态 → 列表 | 直接切换（列表整页刷新），不逐项入场 | 不变 | [截图] 空态见 00 同一布局；[测试] 空态 |

### 6.8 插件管理（PluginsPage）与日志/安装/卸载对话框

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 启用开关切换 | `Switch` 轨道 `transition-colors`、滑块 `transition-transform`（`checked:translate-x-4`） | 瞬时 | [截图] 08/15；[测试] 停用/启用 |
| 安装 / 更新确认对话框 | `Dialog` 原生过渡；更新时列出权限与能力变化，降级以 `warning` 色提示 | 瞬时 | [测试] 安装/更新 |
| 卸载确认（`AlertDialog`） | 原生过渡；确认按钮 `danger` | 瞬时 | [测试] 取消卸载 |
| 日志对话框 | `Dialog` 原生过渡；新日志直接追加（高频文本不加动画） | 瞬时 | [截图] 09；[测试] |
| 安装插件按钮 | 悬停水洗，按压 `active:scale-[0.98]` | 瞬时 | [截图] 08；[类] |
| 插件安装进度（v0.4.2 精简） | 确认后对话框内容区替换为 `InstallProgressPanel`：`Spinner`（原生 `spin` 循环）+「正在安装插件…」/「正在写入插件并注册站点」+ 不确定态 `ProgressBar`（原生 `glow` 脉冲），确认按钮同步显示 loading 并禁用；宿主返回后立即关闭对话框、刷新画廊并弹 toast，不再有分阶段人为延时与完成态停留；出错保留对话框原错误 Banner | 旋转/脉冲落到终态，无延时直接显示结果 | [测试] 空画廊首次安装（挂起宿主断言「正在安装插件…」/「正在写入插件并注册站点」/「正在安装…」，释放后立即关闭）、取消确认释放缓存 |

### 6.9 设置页（SettingsPage）与组件总览（GalleryPage）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 主题三选一 | `Segmented` 选中项原生 `Toggle` 状态切换（`instant` 颜色）；整个界面一帧内换 token | 瞬时 | [截图] 10 ↔ 11/12/13 |
| 代理模式分段选择 | 同一 `Segmented` 行为；模式变化时下方地址输入框显隐硬切（表单字段随之出现/禁用，焦点留在当前段） | 瞬时 | [测试] 代理校验 |
| 并发数 / 缓存上限 `Select` | 底座下拉菜单原生过渡 | 瞬时 | [测试] |
| 保存代理地址 / 清理缓存 | 按钮 `loading` 显示 `Spinner`（原生 `spin` 旋转）→ 成功/失败 toast | 旋转保留 | [测试] |
| 设置保存失败 | 错误 toast（`danger` 色标），表单保留用户输入与旧值提示 | 瞬时 | [测试] 保存失败 |
| 组件总览入口 | 整页覆盖层即时打开/返回 | 不变 | [测试] 组件总览 |

### 6.10 设置页「关于与更新」（v0.3.0）

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 更新状态徽章 | `idle / checking / available / downloading / ready / latest / installing / error` 状态直接切换徽章文字与色调，无跳动 | 不变 | [测试] 更新全流程与失败重试 |
| 检查中 / 下载中 | 检查按钮显示 `Spinner`（原生 `spin` 旋转）替代静态 `refresh-cw`；`update-downloading` 显示 `ProgressBar`（`value = received / total`，总量未知用原生 `glow` 脉冲不确定态）与字节数/百分比 `tabular-nums` | 旋转保留；进度条即时 | [测试] 下载进度（42/100 → 100/100） |
| 下载完成 | 进入 `update-ready`，显示 `update-ready-banner` / `update-notice`；桌面提供「立即安装并重启」与「退出时安装」，移动端仅「安装更新」；无额外弹窗打断 | 不变 | [测试] 桌面与移动端更新流程 |
| 安装程序已打开 | 安装后回到 `ready` 并在 `update-notice` Banner 显示「安装程序已打开，请按系统提示完成更新。」 | 不变 | [测试] 桌面与移动端更新流程 |
| 失败与重试 | `update-error` Banner（`destructive` 色调）+ 中文原因映射 + `update-retry` 按钮；重试直接进入 `checking` | 不变 | [测试] 失败重试 |
| 详情页下载区（v0.3.0） | 静态布局调整：下载区前移到标题/摘要之后，直接呈现，不做展开/折叠动画 | 不变 | [测试] 节点顺序断言 |

### 6.11 v0.4.0：移动端手势与下载任务反馈

| 变化 | 动效 | 减少动态效果 | 验证 |
| --- | --- | --- | --- |
| 灯箱双指缩放（Android） | `Box` 原生 `pinch={{ scale: pinchScale }}` 把双指比例连续写入 `createAnimatedValue`，画面 transform 每帧跟手；释放时 `onPinchEnd` 才提交目标缩放并复位基准，无松手回弹 | 系统禁止缩放动画时仍按实时手势值跟手，仅释放提交瞬时完成 | [走查] `ViewerOverlay.tsx`；[测试] 移动端灯箱缩放条与切换；真机复验待做 |
| 灯箱切图 | 命中 `dimsCache`/沿用上一张尺寸时直接以正确比例渲染，`loaded` 过渡 `opacity` `fast`（180ms）；不重放整页入场 | 瞬时出现 | [测试] 移动端灯箱切换；[类] |
| 灯箱双击缩放 | 触屏双击按触点放大到 fit × 2.2 或还原，缩放与平移由 transform 直接更新（无布局动画） | 瞬时切到目标缩放 | [走查] `ViewerOverlay.tsx`；[类] |
| 下载任务状态变化 | 暂停 / 继续 / 删除 / 清理后列表与汇总即时重排；toast 反馈沿用全局规则 | 瞬时 | [测试] 下载中心管理用例 |
| 移动端按钮与分段点击 | 触控尺寸 44–52dp，`active:scale-[0.98]` 按压反馈，`transition-transform` `fast` | 瞬时 | [测试] 移动端布局与控件；[走查] `src/ui/` |
## 7. 可访问性

- **键盘**：Tab 可达全部按钮/输入/开关/分段/滑块；聚焦显示 2px `ring` 焦点环（`FOCUS_RING`）；Esc 关闭灯箱、对话框、toast 焦点所在浮层；灯箱 `←` / `→` 切换、`Ctrl + 滚轮` 缩放、`Shift + 滚轮` 横移；对话框焦点圈定并由底座归还焦点。
- **名称与角色**：每个 `IconButton` 有 `label`（同时作为 tooltip 与 `accessibilityLabel`）；灯箱、播放器进度/音量、下载按钮都有中文可访问名称；toast `role="status"`。
- **不只靠颜色**：密码帖带锁图标+“密码”文字；成功/错误状态同时有图标与文字；选中项有底色+文字加粗。
- **减少动态效果**：`motionClass` 在 `reduceMotion()` 下返回 `transition-none`；底座组件原生跟随系统设置。
- **对比度**：正文 `foreground` 对 `background` ≥ 12:1；`muted-foreground` 对各自底色 ≥ 4.5:1；`on-media` 只用于 `scrim` 或暗色遮罩上。

## 8. 收尾检查（Finishing checklist）

| 组 | 结果 |
| --- | --- |
| 圆角 | 通过：控件统一 `--radius`(10px)，卡片/对话框/toast/灯箱面板 `--radius-card`(14px)，角标/分段轨道 `--radius-pill` |
| 字体层级 | 通过：页面标题 20px semibold / 区块 14px medium + 12px 说明 / 正文 14px（行高 22–24）/ 辅助 12px / 角标 11px；路径、URL 用等宽 |
| 间距对齐 | 通过：主区左右 28px、卡片内 12–16px、网格间距 16px、侧栏 264px；修复过灯箱工具条与底部提示的居中/内边距 |
| 颜色 | 通过：无裸色值；浅/深两套 token 全部成对定义（含 `sidebar-*`、`brass`、`success/warning`） |
| 悬停/按压 | 通过：按钮 `hover:*` 水洗 + `active:scale`；卡片封面轻缩放；图标按钮 tooltip |
| 四态 | 通过：浏览/详情/下载/插件/设置都有 加载中（Spinner/Skeleton）/ 空 / 错误可重试 / 成功；无白屏 |
| 动效 | 通过：本文件 §6 清单逐屏列出；`reduceMotion` 全量退化；无装饰性环境动画 |
| 本轮真机修复 | ① 灯箱 `scrim` 由 97% 半透明改为不透明 `#0c0a08`/`#070605`，消除底页透出（重拍 03）；② 视频事件单位为秒，`VideoPlayer` 统一换算为毫秒，真机时长从 `0:00 / 0:00` 修复为 `0:02`（重拍 04） |
| 截图验收 | 通过：`screenshots/00`–`15` 共 16 张浅/深色真机截图（1860×1170）逐张核对（v0.2.0 拍摄） |
| v0.3.0 产品化打磨 | 通过：自绘标题栏（`AppTitleBar` + `TitleBar` 避让系统按钮）；图集下载区前移至详情首屏（铜色强调与解压密码芯片不变）；插件安装分阶段进度与完成徽标；抽屉滑入动效；设置页「关于与更新」信息层级（版本徽章 → 构建信息 → 更新面板 → 链接按钮）；安装/更新/下载错误都有中文原因与可操作按钮 |
| v0.3.0 真机验收 | 通过：用 CI 产出的 v0.3.0 Windows 打包版在 Windows 真机运行，截取空画廊与 fixture 浏览页：自绘标题栏（图标 / Vitrine / 路由上下文 / 右侧版本标识）与系统窗口按钮避让正确，无原生标题栏，浅色布局与比例无回归 |
| v0.3.1 体验修补 | 通过：`Spinner` / `Skeleton` / 不确定态 `ProgressBar` / 更新检查图标改用 NSH 原生 `createMotion`（`spin` / `glow`），按钮 loading 复用 `Spinner`；真机截图裁掉窗口抓取带出的左/右/下各 11px 黑边（1882×1183 → 1860×1172），同步更新官网副本与文档尺寸 |
| v0.4.0 移动端打磨 | 通过：抽屉面板修正到左侧并避让安全区；`src/ui/` 触控高度（Button sm 44 / md 48 / lg 52，IconButton 44/48，Segmented 44，Input/Select 48 与 16px 字号）；浏览页单列卡片（phone 24px 留白）、详情页下载按钮全宽且媒体按比例定高、密码行独立底板、ZIP 横幅与相关链接加大、插件页/设置页/下载中心/更新面板重新排版；桌面布局无回归 |
| v0.4.0 下载中心管理 | 通过：筛选（全部/进行中/已完成/未完成）、汇总、暂停/继续、取消、重试、删除文件（确认框）、移除记录、复制路径/密码、批量清理已结束记录（保留文件），无头测试覆盖 |
| v0.4.0 视频与灯箱 | 通过：Android 本地路径转 `file://` URI、错误文案中文化（纯函数测试）；灯箱连续 pinch、锚点缩放、双击、尺寸缓存与邻图预热（代码走查 + 无头灯箱测试） |
| v0.4.0 真机待复验 | 当前环境无 Android 真机：APK 安装后的视频播放、触控 pinch 跟手度与各页面视觉需真机复验；Windows 打包版待重新截图 || v0.3.0 待重拍 | 其余 14 张截图仍为 v0.2.0：尚未包含详情页下载区前移与「关于与更新」面板；后续版本重拍并替换 |

## 9. 移动端与紧凑布局（v0.2.0，Android）\n\n> v0.4.0 起触控尺寸、页面间距与灯箱手势按 §12 执行，覆盖本节旧数值。

- **断点**：窗口宽度 < 760 进入紧凑布局（`isCompact()`）；桌面 / 触控能力用 `platform.desktop` 判断（`isDesktop()` / `isTouch()`），窄窗桌面进入紧凑布局但保留桌面动作。布局判定放在 `src/ui/responsive.ts`，其余组件只消费布尔判定。
- **壳层**：紧凑布局隐藏常驻侧栏，各页顶栏最左出现菜单按钮（图标 Lucide `menu`，触控 `size="lg"` 48dp），打开左侧抽屉：宽度 `min(300, 84% 屏宽)`，全屏 scrim `bg-scrim/60` 点击收起，面板 `bg-background shadow-lg`，导航后自动收起。抽屉内行高放大（分类 40dp、站点行 44dp、导航项 48dp）。
- **安全区**：`safeInsets()` 在触控平台取 `safeArea()`；顶栏 `paddingTop = 12 + top`、`paddingLeft/Right = 16 + max(left,right)`；底部列表内边距加 `safeBottom()`；抽屉 `paddingTop/Bottom` 用上下安全区；灯箱 `chrome()` 顶部 `52 + top`、底部含 `safeBottom()`；toast 容器 `bottom: 12 + safeBottom()`。
- **密度**：主区左右边距 16px（桌面 28px）、卡片网格间距 12px（桌面 16px）；卡片封面高 144（桌面由列宽决定）；标题 18px（桌面 20px）；详情正文标题 20px；对话框边距 16px、宽度 `屏宽 − 24`、内容可滚动、按钮换行。
- **触控目标**：`Button` 触控高度 sm 40 / md 44 / lg 48；`IconButton` 36 / 40 / 48；输入框与下拉 44；分段控件 36；Switch 轨道 48 宽；所有列表可点击行 ≥ 40；密码/链接行 ≥ 40；灯箱操作按钮 ≥ 44。
- **灯箱触控手势**：提示文案「双指缩放 · 双击放大 · 左右滑动切换 · 返回键关闭」/视频「点按视频播放 · 左右滑动切换 · 返回键关闭」；左右箭头隐藏、缩放控件移到底部缩放条（`viewer-zoom-bar`：缩小、百分比、放大、适应、1:1，高 48 + 安全区）；双指捏合围绕中心缩放（1×–4×），双击放大到 fit × 2.2，放大后单指拖动；未放大时横滑超过 60dp 且横向占优则切换上一张/下一张。
- **平台动作差异**：触控端设置页用「复制目录路径 / 复制数据目录路径」（toast 确认）替代“更改/打开下载目录、打开数据目录”；下载中心隐藏“打开所在文件夹 / 打开下载目录”；插件安装走系统文档选择器（`Picker.pickFiles`，无 `FileDialog`）。
- **返回键**：`BackHandler.on("press")` 仅非桌面平台注册，顺序：灯箱 → 解锁框 → 抽屉 → 详情 → 组件总览（回设置）→ 其他页（回浏览）→ `false`（交系统退出）。
- **可访问性延续**：菜单按钮与关闭侧栏按钮均有 `accessibilityLabel`；抽屉 scrim 可点击并有名称；所有触控目标保留焦点环与对比度要求；`reduceMotion` 不因平台变化。

## 10. v0.3.0：产品化与桌面自绘标题栏

### 10.1 桌面窗口与自绘标题栏

- **窗口配置**：`nsh.json` 的 `window.titleBar = { style: "hidden", height: 40 }`，系统原生标题栏不再显示，窗口拖拽、双击最大化、缩放与系统窗口按钮（最小化/最大化/关闭）仍由 NSH 宿主与 `nsh/base` 的 `TitleBar` 提供；`TitleBar` 在控件与系统按钮重叠时自动留出左右内边距，标题栏内容不与系统按钮打架。
- **壳层结构**：`App.tsx` 根节点为纵向布局 `flex-col`；桌面端先渲染 40pt 的 `AppTitleBar`，其下是 `app-body`（`flex-1 relative flex-row overflow-hidden`）。侧栏、主区与所有覆盖层（抽屉、灯箱、解锁框、toast）都在 `app-body` 内，因此不会遮住标题栏与窗口按钮。
- **内容层级**：左侧应用图标 + 「Vitrine」/ 分隔线 / 当前路由上下文（随导航即时更新：浏览、浏览 · 站点名、图集详情、下载中心、插件管理、设置、组件总览）；右侧弱化显示「本地画廊 · v0.4.0」。标题栏高度 40pt，介于 `sm` 控件 32pt 与常规 44pt 触控目标之间，桌面鼠标场景下保持紧凑。
- **移动端**：Android 不使用自绘标题栏，沿用系统状态栏与各页安全区顶栏（v0.2.0 规则不变）。

### 10.2 详情页下载区前移

- **顺序**：标题与元信息（作者、时间、分类、标签）→ 摘要 → **「图集下载（N）」区** → 来源/原帖按钮 → 正文 → 媒体区 → 相关链接。
- **信息密度**：下载区标题后带数量角标，说明文案为「原帖提供的下载链接，可直接下载或跳转解析；附带解压密码」；每条下载项保留直链/非直链徽标、文件名或链接、解压密码（等宽字体）与一键复制按钮。铜色只用于主下载动作、密码与进度，不扩展到整块底色。

### 10.3 设置页「关于与更新」信息层级

1. 应用图标 + 应用名 + 版本徽章（`v0.4.0`）；
2. 构建与运行环境：`build 5`、`NSH 0.12.0`（异步读取 `shellInfo()`，读取中显示占位）；
3. `UpdatePanel`：更新状态徽章 → 更新说明 → 操作按钮 / 进度条 / 错误 Banner；
4. 外链按钮：产品官网（`globe` 图标）、GitHub 仓库、插件规范、隐私政策。

### 10.4 产品化材质与状态清单（v0.3.0）

| 项目 | 处理 |
| --- | --- |
| 自绘标题栏 | `AppTitleBar`（`TitleBar` + 路由上下文 + 版本标识），无原生标题栏 |
| 更新状态 | 单一状态机 + 状态徽章 + 进度条 + 动作按钮 + 错误/重试；侧栏 `sidebar-update` 提示 |
| 安装过渡 | `InstallProgressPanel` 三段文案与百分比 + `InstallDoneBadge` 弹入 + 完成态页脚 |
| 抽屉动效 | scrim `fadeIn` 180ms；panel `translateX` 260ms `easeOut`；`createMotion` |
| 错误文案 | 权限不足 / 尚未下载 / 平台不支持 / 网络失败均有中文解释与下一步动作 |
| 隐私 | 无账号、无遥测；`PRIVACY.md` 说明本地数据、网络范围、权限与删除方式 |
| 官网 | `website/index.html` 单文件 + 本地截图资源，暖白画廊视觉延续应用设计系统 |

## 11. v0.3.1：加载动效与截图修正

- **原生加载动效**：新增 `src/ui/Spinner.tsx`（`createMotion({ enter: "spin" })` 绑定在图标容器 `style`，`testID="spinner"`），`Button` 的 `loading` 直接渲染 `Spinner`；`Skeleton` 与不确定态 `ProgressBar` 使用 `createMotion({ enter: "glow" })`；`UpdatePanel` 检查中渲染 `Spinner`，完成后回到静态 `refresh-cw`。减少动态效果时由 NSH motion 落到终点，不再依赖 NSH 中不存在的 `animate-spin` / `animate-pulse` 关键帧。
- **截图黑边**：真机窗口抓取包含左/右/下各 11px 纯黑边；按有效客户区裁切后两张 v0.3.1 截图（`screenshots/00-empty-light-v031.png`、`01-browse-light-v031.png`）与官网副本均为 1860×1172，同时覆盖旧 v030 文件，文档与官网尺寸同步为 1860×1172。
- **验证**：`nsh check`、`nsh test`、`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过；全仓无 `animate-spin` / `animate-pulse` 引用。

## 12. v0.4.0：移动端体验、下载管理与自签名 MSIX

### 12.1 移动端视觉与密度

- **抽屉层级**：修复 `App.tsx` 中遮罩在左、面板在右的层级错误，面板固定左侧并加左右安全区内边距；无头测试断言 `drawer-panel.x === 0`。
- **触控度量**：`Button` sm 44 / md 48 / lg 52dp，`IconButton` sm 44 / md·lg 48（图标 18–22），`Segmented` 44dp 且等分撑满，输入与下拉 48dp 且文本 16px（避免系统自动放大），对话框标题 18px / 描述 13px，`PageTop` 顶部 12 + 安全区。
- **页面节奏**：手机左右留白 24px（窄桌面紧凑 32px）、卡片间距 10px；帖子卡片单列封面高为宽度的 0.72，标题 14px/行高 20；详情标题 21px/行高 29，正文 15px/行高 26，媒体按原始宽高比定高（clamp 200–420）；下载项按钮在手机端移到下方全宽，解压密码行带独立底板与复制按钮；设置页并发数下拉占满整行，路径框 13px 可换行。
- **桌面不变**：所有 >760 且非触控的布局、尺寸与交互保持 v0.3.1 行为。

### 12.2 灯箱手势与切图

- **连续缩放**：Android 原生 `Box` 的 `pinch` 手势只通过 `transformGesture` 更新原生绑定，不逐帧派发 `onPinch`；灯箱改为 `pinch={{ scale: pinchScale }}` 绑定 `createAnimatedValue(1)`，由原生层每帧驱动 `transform: translateX / translateY / scale`，`onPinchEnd` 提交缩放结果并复位基准。
- **定位缩放**：滚轮 `Ctrl` 与触控板 pinch 按指针位置锚定（`zoomAt`），缩放后平移范围随 `panBounds` 钳制；触屏双击按触点放大至 fit × 2.2 或还原，pinch 结束 180ms 内忽略误触。
- **切图不白屏**：模块级 `dimsCache`（key 为 `pluginId + url`，上限 240）缓存已加载图片尺寸；切图时优先沿用缓存或上一张尺寸，`RemoteImage` 不再先显示占位再跳变；相邻图片 ±1 且非视频时提前 `ensureMedia` 预热。
- **紧凑灯箱底栏**：仅图片显示 56dp `viewer-zoom-bar`（缩小 / 百分比 / 放大 / 适应 / 1:1），顶栏 52 + 安全区并隐藏多余的返回类按钮，关闭按钮保留；视频分支控制条 56dp、按钮 48/44dp，隐藏桌面音量滑块仅保留静音。

### 12.3 下载中心任务管理

- **后端能力**（`ext/vitrine-native/src/downloads.rs`）：`pause(id)` 将排队任务直接置为已暂停，运行中任务置暂停标记并取消底层请求，结束后记录 `status = "paused"`、保留已下载字节与进度、速度归零；`remove(id, delete_file)` 拒绝活动任务，已完成任务可删除本地文件（顺带清理空父目录）并移除记录，其他状态仅移除记录；`clearFinished()` 清理全部非活动记录并保留本地文件。
- **界面**（`DownloadsPage`）：顶部 `Segmented` 筛选「全部 / 进行中 / 已完成 / 未完成」，汇总「进行中 N 个 · 已完成 N 个 · 共 N 个任务」；排序 running → queued → paused → failed/cancelled → done，同组按创建时间倒序；每行按状态显示暂停/取消、继续/删除、重试/删除、复制路径、复制密码与桌面的打开所在文件夹；删除已完成文件与清理记录均二次确认；手机顶栏为复制下载目录路径图标按钮。
- **语义说明**：继续（retry）会重新开始任务，当前版本不支持断点续传；批量清理只删记录不删文件，单任务删除文件才删除磁盘文件。

### 12.4 视频播放修复（Android）

- **根因**：Android 宿主 `VideoBox` 使用 `Uri.parse` + `MediaPlayer.setDataSource(String)`，宿主缓存返回的无 scheme 绝对路径被当作普通字符串解析失败，抛 `media error -2147483648`。
- **修复**：`src/media-path.ts` 的 `mediaFileUri(path, os)` 仅在 Android 且路径无 scheme 时转为 `file://` URI（逐段 `encodeURIComponent`，保留前导斜杠）；`playableMediaSrc` 统一调用；`videoErrorText` 将常见底层错误映射为中文（解码失败 / 网络或文件不可读 / 格式不支持），未知错误保留原文；错误覆盖层使用中文说明与 48dp 重试按钮。

### 12.5 自签名 MSIX

- 证书：Subject `CN=Vitrine`，RSA 3072，SHA-256，有效期 5 年；公开证书 `keys/vitrine-msix-sign.cer`，私钥材料仅保存在本地 `vitrine-keys/`（gitignored）与 GitHub Secrets。
- CI：`release.yml` 解码 `WINDOWS_CERT_PFX_BASE64` / `WINDOWS_CERT_PASSWORD`，缺失即失败；`nsh package --format msix --sign` 签名后用 PowerShell 校验签名主体包含 `CN=Vitrine`；打包 job 将资产统一改名为 `Vitrine-<版本>-windows-x86_64.msix` 等版本化名称，Release 附带 `Vitrine-msix-sign.cer`。
- 用户安装：先运行 `scripts/install-msix-cert.ps1` 或手动将证书导入「受信任的根证书颁发机构」与「受信任的人」，再安装 `Vitrine.msix`。

### 12.6 验证与未决

- 自动化：`nsh check`、`nsh test`（66 项）通过；MSIX 签名打包与签名校验在 GitHub Actions 验证（PR #10 手动 dispatch run 成功）。
- 未决/待复验：Android 真机上的视频播放与 pinch 跟手度只能安装 APK 后复验；Windows 新界面截图待重拍（既有 02–15 仍为 v0.2.0）。

## 13. v0.4.2：插件管理与标签精简、安装提速

### 13.1 插件管理页信息层级

- **默认精简卡片**：每张插件卡只保留头像、名称、版本、ID · 作者、启停开关与状态文字、简介、已启用功能徽章、权限摘要行与底部安装信息（安装时间 · 大小 · sha256 前缀）；日志与卸载动作保持原有测试 ID 与二次确认。
- **权限摘要与折叠详情**：权限摘要行显示「数据 N 个域名 · 媒体 N 个域名 · 存储 16 MiB」，点击该行展开/收起详情（`plugin-permissions-toggle-<id>` / `plugin-permissions-<id>`），并带 `accessibilityState.expanded`；详情按整行分段展示「数据请求域名（N）」「媒体域名（N）」「媒体 Referer」「定时刷新」「本地存储配额」，域名列表使用整行宽度以顿号连接，窄屏不再挤在右侧窄列里换行十几行。功能徽章只列已启用能力；安装确认对话框仍完整展示「已请求功能」与全部权限。
- **顶栏与安装入口**：手机 `PageTop` 副标题改为「用 .wasm 插件添加画廊来源」（可完整显示）；手机安装入口改为带「安装」文字与包图标的 `Button`（检查文件期间显示 loading），不再是无文字方块。

### 13.2 侧栏标签选择

- **紧凑行高**：`CategoryLeaf` 触控高度 48dp → 44dp（`h-11`，保留 ≥44dp 触控目标），字号 14px（桌面 28pt 高 / 13px），图标同步缩小。
- **默认收起与展开**：标签组超过预览数（手机 5 项 / 桌面 8 项）时默认只显示前几项，组标题右侧显示「N 个」，下方全宽切换行显示「展开其余 N 个」/「收起标签」（`tags-toggle-<siteId>`，带 `expanded` 可访问状态与 chevron 图标）；收起时若当前选中的标签位于预览之外则追加保留，保证已选标签始终可见。

### 13.3 插件安装提速

- **宿主待安装缓存**：`inspect_plugin` / `inspect_plugin_bytes` 读取后只做一次大小检查、组件探针、清单校验与 SHA-256，生成带一次性 `token` 的预览并把已校验清单与原始字节存入 `HostCore.pending_install`；新增 `Plugins.inspectBytes` 将移动端字节所有权直接交给宿主，避免重复拷贝。
- **一次写入与释放**：前端确认安装调用 `Plugins.installPending(token)`，宿主取出匹配的缓存直接写入插件目录并注册站点，token 成功即消费；写入失败且槽位为空时恢复缓存以支持同 token 重试；取消或关闭确认对话框调用 `Plugins.discard(token)` 释放缓存；过期或无效 token 返回明确中文错误。旧 `install` / `installBytes` 命令保留兼容。
- **真实状态反馈**：移除 160ms / 420ms 人为延时、`InstallStage` 阶段状态机、`InstallDoneBadge` 与完成态停留；安装成功后立即关闭对话框并弹 toast。移动端安装全程只向宿主传输一次字节。

### 13.4 验证与未决

- 自动化：`nsh check`、`nsh test`（69 项：37 项 Rust 单测 + 3 项 Rust e2e + 29 条 TSX 无头测试）、`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 通过；新增 Rust e2e 覆盖预览消费一次、写入失败重试与丢弃后失效，新增 TSX 用例覆盖权限摘要折叠/展开、取消确认释放缓存、长标签组收起/展开与保留已选标签。
- 未决：Android 真机安装体感与窄屏排版无法在本机真机验证，需安装 v0.4.2 APK 后复验；既有截图仍为旧版界面。
