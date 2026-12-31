# Vitrine 站点插件规范（v1.0）

- 契约文件（规范性正文）：[`wit/site-plugin.wit`](../wit/site-plugin.wit)
- 包名：`vitrine:site@1.0.0` · World：`site-plugin` · 状态：v0.1 设计基线（2026-12-31）

## 1. 概述

Vitrine 是一扇“橱窗”：一个**不内置任何站点**的桌面画廊。每个站点由用户安装的插件提供，
插件是一个 **WebAssembly 组件（Component Model）**，宿主提供网络、限速、存储、时钟与日志，
插件只负责把一个站点的内容翻译成宿主认识的数据。

```text
┌──────────────────────────── Vitrine 宿主（NSH: TSX UI + Rust nshm）────────────────────────────┐
│  UI（TSX）  ·  插件管理  ·  浏览/详情/查看器  ·  下载中心  ·  设置                              │
│  宿主服务（Rust）wasmtime Component · 网络/TLS 指纹 · 限速 · 媒体缓存 · 下载/ZIP · KV            │
└───────────────────────────────────────▲───────────────────────────────────────────────────────┘
                                        │  只经 WIT 契约调用
                       import: vitrine:site/host@1.0.0
                       export: vitrine:site/site-api@1.0.0
                                        ▼
                              [ 站点插件 a.wasm ]   [ 站点插件 b.wasm ]   …
```

设计目标：

1. **最小能力面**：插件不能直接访问文件系统、网络、进程或环境变量，只能调用宿主暴露的 `host` 接口。
2. **二进制安全**：HTTP 请求/响应体、KV 值都是字节数组 `list<u8>`，图片、视频、压缩包不会被当成文本。
3. **结构化错误**：错误带 `code`，宿主可以据此决定界面行为（重试、输入密码、提示不支持等）。
4. **游标分页**：不依赖页码，适配会插楼、删帖、乱序的真实站点。
5. **统一媒体模型**：图片与视频同构，携带宽高、时长、大小等可选元数据。
6. **可声明的权限**：`manifest` 里写明可访问的主机、媒体主机、后台频率；安装时向用户展示。
7. **可版本化**：WIT 包 SemVer + `manifest.api-version`，宿主拒绝不兼容的插件。

## 2. 旧规范（`post-browser:site@1.0.0`）的问题与 v1 对策

v1 是对旧契约的**不兼容重做**（包名、部分字段与类型都变了），下表是逐项改进；旧插件不能直接加载。

| # | 旧设计的问题 | 旧规范 | v1 设计 |
| --- | --- | --- | --- |
| 1 | 错误不可编程：宿主只能把字符串原样展示，无法区分“要输密码”与“要重试” | `result<T, string>` | `result<T, site-error>`；`site-error { code, message, retry-after-ms }`，`code` 为 `error-code` 枚举 |
| 2 | 非文本数据无法通过 HTTP 传输（WIT `string` 必须是合法 UTF-8） | `http-response.body: string`、`http-request.body: option<string>` | 请求体/响应体均为 `list<u8>` |
| 3 | 页码分页在动态站点上会重复或漏帖 | `list-options { page: u32, … }`、`post-page.has-more` | `page-request { cursor, limit, query, category }`、`page { items, next-cursor, total }`，游标对宿主不透明 |
| 4 | 媒体模型割裂：图片是裸 URL、视频是单独记录；`post-summary.media-url` 与详情重复 | `photos: list<string>` + `videos: list<post-video>`；`post-summary.media-url` | 统一 `media-item { kind, url, thumb, width, height, duration-ms, size, caption }`；列表只给 `media-kind` / `media-count` / `duration-ms` |
| 5 | 分类模型带站点私货：`group` 写死 `"main"｜"series"｜"cosplayer"`，`section` 只是上级标题字符串 | `tag { id, name, count, group, section }` | 通用 `category { id, name, kind, parent, count }`，`kind ∈ section/category/tag`，宿主按 `parent` 建树，可筛选的是 `category`/`tag` |
| 6 | 密码流程缺失：详情里的 `password` 字段语义不明（是帖子密码还是要求输入的密码？） | `post-detail.password: option<string>` | 摘要带 `locked`；`detail` 返回 `password-required`；新增导出 `unlock(id, password)` |
| 7 | 下载模型含糊：字段可选性不一致，类型用自由字符串 | `downloads: option<list<post-download>>`、`kind: string`、`download-info` 无文件名 | `downloads: list<download-option>`（空列表代替空值）、`download-kind` 枚举、`download-info { url, filename, size }` |
| 8 | 清单信息不足、功能开关含糊 | 无作者/主页；`features.live` 无定义 | `author` / `homepage`；`features { search, categories, password, downloads }` |
| 9 | 没有资源与安全边界：只有一句“宿主负责代理、超时、白名单” | — | 第 6 节完整定义：白名单匹配规则、HTTP 限制、KV 配额、调用超时/隔离、文件名清洗、信任模型 |
| 10 | 没有安装 / 更新 / 卸载模型 | — | 第 7 节：`.wasm` 安装校验流程、权限扩大需重新确认、卸载清理数据 |
| 11 | 命名易误读：`tag` 实际同时承担分类、侧栏分组、标签三种角色 | `tag` | 统一叫 `category`，用 `kind` 区分角色 |
| 12 | `post-summary.tags` 内嵌完整 `tag` 记录，与 `categories()` 重复 | `tags: list<tag>` | `category-ids: list<string>`，宿主用 `categories()` 的 id 映射名称 |

**保留的旧设计**（经过验证、继续沿用）：World 名 `site-plugin`；`manifest()`；
`list-posts` / `detail` / `categories` / `resolve-download` / `tick` / `on-enable` / `on-disable`；
`host` 的 `fetch` / `gate` / `kv-get` / `kv-set` / `kv-delete` / `kv-keys` / `now-ms` / `log`；
`manifest` 的 `fetch-hosts` / `media-hosts` / `media-referer` / `tick-interval-ms`。

## 3. 组件模型与 ABI

- 插件产物是 **WebAssembly Component**（Component Model，不是裸 core module）。
- 导入（宿主 → 插件提供）：`vitrine:site/host@1.0.0`（其中用到的类型来自 `vitrine:site/types@1.0.0`）。
- 导出（插件 → 宿主调用）：`vitrine:site/site-api@1.0.0`。
- **唯一允许的 import 是 `host` 接口**。带有其他 import（例如 `wasi:*`）的组件在安装时被拒绝——插件没有 WASI 文件系统、网络、环境变量或时钟。
  - 说明：`wit-component` 打包时会把 `host` 引用到的类型移到独立的 `vitrine:site/types@1.0.0` 实例，并在组件导入段里额外列出这一项。宿主因此允许**仅有** `vitrine:site/host@1.0.0` 与（可选的）`vitrine:site/types@1.0.0` 两个导入；`types` 只是类型实例、不提供任何能力，出现任何其他实例（如 `wasi:*`）仍会被拒绝。
- 所有调用都是同步阻塞的。宿主保证**同一插件同一时刻只有一个调用在执行**（串行），插件内部不需要加锁，也不应假设会被并发调用。
- 推荐工具链：Rust（`cargo-component` / `wit-bindgen`）、JS/TS（`jco componentize`）、Python（`componentize-py`）、Go（`wit-bindgen-go` + TinyGo）等，任何能产出 Component Model 组件的语言都可以。

## 4. 插件导出接口 `site-api`

| 函数 | 作用 | 可能的关键错误码 |
| --- | --- | --- |
| `manifest() -> site-manifest` | 返回插件清单；安装与加载时调用。**不得访问网络**，应快速返回。 | —（不返回错误） |
| `list-posts(req: page-request) -> result<page, site-error>` | 列出 / 搜索帖子。 | `network` `rate-limited` `parse` `unsupported` |
| `categories() -> result<list<category>, site-error>` | 列出全部分类 / 标签（扁平列表，宿主建树）。 | `network` `parse` `unsupported` |
| `detail(id) -> result<post-detail, site-error>` | 获取帖子详情。密码帖返回 `password-required`。 | `not-found` `password-required` `auth-required` `parse` |
| `unlock(id, password) -> result<post-detail, site-error>` | 用密码解锁并返回详情。密码错误返回 `password-required` 或 `forbidden`。 | `password-required` `forbidden` `not-found` |
| `resolve-download(url) -> result<download-info, site-error>` | 把下载项 / 外链的 URL 解析成可直接下载的地址。宿主不缓存结果。 | `not-found` `forbidden` `unsupported` `parse` |
| `tick(now-ms) -> result<option<u32>, site-error>` | 后台任务。返回下一次建议间隔（毫秒）；`none` 表示停止后台任务。 | `network` `internal` |
| `on-enable() -> result<_, site-error>` | 插件被启用时调用，可预热缓存。 | 任意 |
| `on-disable() -> result<_, site-error>` | 插件被停用时调用，做收尾、落盘状态。 | 任意 |

### 4.1 `site-manifest` 清单

宿主安装时读取并校验，字段约束：

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | `string` | 必填。`^[a-z][a-z0-9-]{1,31}$`（2–32 字符，小写字母开头）。全局唯一，更新插件时 id 不变 |
| `name` | `string` | 必填。显示名，1–64 字符 |
| `version` | `string` | 必填。SemVer（`MAJOR.MINOR.PATCH`，可带 `-prerelease`） |
| `api-version` | `u32` | 必填。必须等于 `1`（本契约） |
| `description` | `string` | 必填。一句话说明，建议 ≤ 200 字符 |
| `author` | `option<string>` | 可选 |
| `homepage` | `option<string>` | 可选，http(s) URL |
| `features` | `features` | 必填。见下 |
| `fetch-hosts` | `list<string>` | 必填，可为空。`host.fetch` 白名单（格式见 §6.2） |
| `media-hosts` | `list<string>` | 必填，可为空。宿主直接加载的媒体 / 下载主机白名单（格式见 §6.2） |
| `media-referer` | `option<string>` | 可选。媒体与下载请求附带的 `Referer` |
| `tick-interval-ms` | `option<u32>` | 可选。后台 tick 的建议间隔（毫秒），宿主钳制在 `1_000..=86_400_000`；省略表示不需要后台任务 |

`features` 的四个开关表示“宿主可以显示相应界面、可以调用相应能力”，**必须如实声明**：

| 字段 | 含义 |
| --- | --- |
| `search` | 支持 `page-request.query` 搜索；为 `false` 时宿主隐藏搜索框 |
| `categories` | `categories()` 返回非空分类树；为 `false` 时宿主不请求分类 |
| `password` | 存在密码保护帖子，且正确实现了 `unlock` |
| `downloads` | `detail` 可能返回 `downloads`，或正确实现了 `resolve-download` |

### 4.2 列表与游标约定（`list-posts`）

- 无 `query`、无 `category`：按站点默认顺序（通常最新在前）浏览全部。
- `query` 与 `category` 可同时给出（在分类内搜索）；`features.search == false` 时宿主不会传 `query`，插件若收到可返回 `unsupported`。
- `limit`：宿主将请求条数钳制在 `1..=100`；`page.items` 长度**不得超过** `limit`（宿主会截断超出部分并记日志）。
- `cursor` 是不透明字符串：省略表示第一页；否则原样回传上一页的 `next-cursor`。游标只在同一 `(query, category)` 下有效，宿主不会跨条件复用。
- `next-cursor` 为 `none` 表示没有更多；不得返回与本次相同的游标；空页且 `next-cursor` 非空时必须保证下一页能推进，否则宿主中止加载并报 `internal`。
- 列表项只需摘要：不要为了填 `thumb` 去下载大图；`thumb` 缺失时宿主显示占位块。

### 4.3 分类（`categories`）

- 返回扁平列表，`parent` 引用另一个 `category.id`；不得成环，未知父节点视为顶级。
- `kind == section` 是侧栏分组标题（通常不可点击）；`category` / `tag` 可点击，其 `id` 作为 `list-posts` 的 `category` 参数。
- `count` 是可选的数量提示（帖子数或命中数），仅供参考。
- `features.categories == false` 时返回空列表。

### 4.4 详情与密码（`detail` / `unlock`）

- `detail(id)` 成功时返回 `post-detail`：`summary`、`content`（纯文本，空行分段，宿主不执行 HTML）、按展示顺序排列的 `media`、`downloads`、`links`。
- 帖子需要密码时，`detail` 返回 `site-error { code: password-required, … }`；宿主弹出密码输入并调用 `unlock(id, password)`。
- `unlock` 成功时直接返回 `post-detail`；密码错误返回 `password-required`（提示“密码不对”）或 `forbidden`。
- 列表摘要上的 `locked: true` 与 `detail` 的 `password-required` 应保持一致。
- 帖子被删除、或 id 不存在：`not-found`。

### 4.5 下载解析（`resolve-download`）

- 输入来自 `detail` 的 `downloads[].url` 或 `links[].url`；返回可直接 GET 的 `download-info { url, filename, size, password }`。
- `download-option.password` 与 `download-info.password` 是归档的**解压密码**（图集站常见的“网盘/打包下载 + 提取码/解压码”场景）：静态固定的密码写在 `download-option.password`；需要随解析动态获取（或会变化）的密码放在 `download-info.password`，它会覆盖前者。密码是纯展示文本，宿主原样展示、支持复制，不参与文件名清洗，也不写入下载文件内容。
- 宿主不缓存解析结果，每次发起下载前按需调用。不需要额外解析的插件可以直接把 `download-option.url` 写成直链；若宿主发现 URL 已在 `media-hosts` 内可直接下载，可不调用 `resolve-download`（宿主实现可自行优化，此时沿用 `download-option.password`）。
- 返回的 `url` 主机必须属于 `media-hosts`，否则宿主拒绝下载。

### 4.6 后台任务（`tick`）与生命周期

- 宿主按 `manifest.tick-interval-ms` 调度 `tick(now-ms)`，与其它调用串行；返回 `some(ms)` 覆盖下一次间隔（宿主钳制在 `1_000..=86_400_000`）；返回 `none` 表示本次启用期间不再自动调用（禁用再启用或宿主重启后恢复）。
- `tick` 的定位是缓存维护、预热首页等轻量工作；**宿主不会因为 tick 自动刷新界面**。`tick` 失败时宿主记录日志并按指数退避重试（最长 1 小时）。
- `on-enable`：安装完成并首次启用、或从停用切回启用时调用。建议只做轻量准备；它返回错误时宿主记录日志，不阻断启用。
- `on-disable`：停用或卸载前调用（卸载时尽力而为）；宿主无论其是否成功都会继续停用。

## 5. 宿主导入接口 `host`

### 5.1 `fetch(req) -> result<http-response, site-error>`

宿主负责代理、TLS、超时、重定向与白名单校验。**传输失败**才返回错误；HTTP 非 2xx 是正常响应（`status` 字段），由插件自己解释并转换成 `site-error`（例如 404 → `not-found`，429 → `rate-limited` 并带 `retry-after-ms`，403 → `forbidden` / `auth-required`）。

- `url`：必须是绝对 `http(s)` URL；不得包含 userinfo（`user:pass@`）；主机必须在 `fetch-hosts` 内（§6.2）。
- `method`：大写 HTTP 方法（`GET`、`POST`、`HEAD`、…）。
- `headers`：最多 64 个；显式给出的头覆盖 profile 默认头（`Host`、`Content-Length` 等由宿主管理）。
- `body`：请求体字节，≤ 1 MiB；`GET`/`HEAD` 应省略。
- `profile`：
  - `default`：宿主默认 HTTP 客户端（默认 UA、系统代理）；
  - `browser`：浏览器指纹——浏览器 TLS / HTTP2 指纹与请求头，用于反爬严格的站点；
  - `raw`：最小化请求，只发送显式给出的头与 `Host`。
- `timeout-ms`：钳制在 `1_000..=60_000`；传 `0` 使用宿主默认 `15_000`。
- 重定向：自动跟随，最多 10 跳；**每一跳都重新校验** `http(s)` 与 `fetch-hosts`，否则 `forbidden`。
- 响应：`status`、`headers`（名字小写；`set-cookie` 等重复头按多条目保留）、`body` 字节（≤ 8 MiB，超出返回 `too-large`）。
- Cookie：宿主**不维护**共享 Cookie 罐；`Set-Cookie` 在响应头里返回，插件自行存入 KV，并在后续请求里通过 `Cookie` 头带回。

### 5.2 `gate(name, min-interval-ms) -> result<_, site-error>`

- 命名限速门（插件内命名空间）：同一个 `gate` 上两次**成功返回**之间至少间隔 `min-interval-ms`。
- 宿主串行化并阻塞调用方直到允许通过（FIFO）；`min-interval-ms` 被钳制在 `0..=60_000`；累计等待超过 120 秒返回 `timeout`。
- 典型用法：对站点 API 的每次请求前调用 `gate("api", 800)`，避免触发风控。

### 5.3 键值存储（`kv-*`）

- 每个插件独立命名空间，持久化、原子写入、跨重启保留；卸载插件时随确认一起清除。
- `key`：1–256 字节的 UTF-8 字符串；`value`：≤ 1 MiB；**每插件总配额 16 MiB**（宿主配置可调）。
- 超限：单值超限 `too-large`；总量超限 `storage-full`。
- `kv-get` 不存在返回 `none`；`kv-delete` 不存在也视为成功；`kv-keys(prefix)` 返回字典序键名，单次最多 1000 个。
- 适合存：分页缓存、播放/浏览进度、Cookie、少量偏好；**不要**把媒体文件塞进 KV。

### 5.4 `now-ms()` 与 `log(level, message)`

- `now-ms`：当前 Unix 时间（毫秒，UTC），插件用它判断缓存新鲜度。
- `log`：写入插件日志。宿主保留每插件环形缓冲（默认最近 500 条），在“诊断”页可见；单条消息截断到 4 KiB。日志级别：`debug` / `info` / `warn` / `error`。

## 6. 沙箱、限制与安全模型

### 6.1 限制与默认值

| 项目 | 默认值 | 违反时 |
| --- | --- | --- |
| 单次导出调用墙钟超时 | 30 s（宿主可配置 5–120 s） | 中止实例，宿主得到 `timeout` |
| 插件实例内存上限 | 256 MiB | trap，宿主得到 `internal` |
| 执行预算 | 宿主以 epoch 中断执行超时，并可辅以 fuel 指令预算 | 同上 |
| HTTP 请求体 | 1 MiB | `too-large` |
| HTTP 响应体 | 8 MiB | `too-large` |
| HTTP 超时 | 钳制 1–60 s | `timeout` |
| HTTP 重定向 | 最多 10 跳 | `forbidden` |
| KV 单值 / 单键 | 1 MiB / 256 B | `too-large` |
| KV 每插件总量 | 16 MiB | `storage-full` |
| `kv-keys` 单次返回 | ≤ 1000 个（字典序） | 超出截断 |
| `page-request.limit` | 钳制 1–100 | 超出截断 |
| `tick` 间隔 | 钳制 1 s–24 h | — |

字符串建议上限（不硬性拒绝，超出宿主可截断）：`title` ≤ 512 字符、`content` ≤ 64 KiB、任意 URL ≤ 2048 字节。

### 6.2 主机白名单匹配规则

`fetch-hosts` 与 `media-hosts` 的每一项是一个主机模式：

- 格式：`host` 或 `host:port`，可带子域通配前缀 `*.`；**不含** scheme、路径、查询串；大小写不敏感。
- 不带端口：匹配该主机的任意端口；带端口：精确匹配端口。
- `*.example.com` 匹配 `example.com` 的任意深度子域（`a.example.com`、`b.a.example.com`），不匹配 `example.com.evil.com`。
- IP 字面量（如 `127.0.0.1`）只能精确匹配，不支持通配；`:port` 可写为 `127.0.0.1:8123`（本地 fixture 测试用）。
- 宿主把 IDN 规范化为 punycode 后再匹配。

### 6.3 隔离与故障恢复

- 每个插件一个独立 wasm 实例；插件之间互不可见（KV、gate、日志均按插件隔离）。
- 同一插件的所有调用串行执行（含 `tick`）。
- 插件 trap（panic、越界、内存超限）或超时：宿主销毁该实例，向界面返回错误（可重试）；下一次调用重新实例化（内存状态清空，**KV 保留**）。不影响其它插件与宿主。
- 宿主校验所有返回数据的基本形状（例如 `next-cursor` 不得重复、分类父引用不得成环）；畸形数据以 `internal` / `parse` 错误呈现给 UI，不崩溃。

### 6.4 安全边界

- **文件系统**：插件无任何直接文件访问。下载文件名只是建议，宿主做合法性清洗（去除 `<>:"/\|?*` 与控制字符、Windows 保留名 `CON/PRN/AUX/NUL/COM1–9/LPT1–9`、结尾点与空格、长度上限），并确保最终路径位于下载目录之内。
- **网络**：只经 `host.fetch`（`fetch-hosts`）或宿主媒体 / 下载引擎（`media-hosts`），两者都做 scheme 与主机校验；重定向逐跳校验；禁止 `file:`、`data:`、`javascript:` 等其它 scheme。
- **媒体请求**：宿主按插件的 `media-referer` 附带 `Referer`，并附加宿主自己的浏览器化请求头；插件无法为媒体请求注入任意头。
- **内容**：`content` 按纯文本渲染，不解析执行 HTML/脚本；外链一律交给系统默认浏览器打开。
- **信任模型**：v1 不做插件签名与在线市场；安装插件 = 信任该 `.wasm` 的来源。WASM 沙箱把风险限制在“白名单网络 + 16 MiB 存储 + 无本地文件”的范围内。安装确认页必须展示来源文件名、清单信息与权限摘要。

## 7. 安装、更新与卸载

### 7.1 插件文件

单个 `.wasm`（WebAssembly Component 二进制）。文件名自由，推荐 `vitrine-plugin-<id>-<version>.wasm`。

### 7.2 安装流程（宿主）

1. 用户选择 `.wasm` 文件；
2. 宿主解析并实例化组件（仅链接 `vitrine:site/host@1.0.0`）；不是合法组件、缺少 `site-api` 导出、或带其它 import → 拒绝并说明原因；
3. 调用 `manifest()`；校验 id 正则、SemVer、`api-version == 1`、`features`、主机模式合法性、`tick-interval-ms`；
4. 展示安装确认：名称、版本、作者、描述、来源文件、权限摘要（可访问主机、媒体主机、后台频率、存储配额）；
5. 用户确认 → 写入 `plugins/<id>/plugin.wasm` 与 `meta.json` → 标记启用 → 调用 `on-enable`。

已存在同 id 插件时进入**更新流程**：比较 SemVer；若 `fetch-hosts` / `media-hosts` / `features` / `tick-interval-ms` 发生扩大或变化 → 展示差异并重新确认；KV 与缓存保留；降级需用户确认。

### 7.3 卸载

二次确认 → 调用 `on-disable` → 删除 `plugin.wasm`、`meta.json`、该插件的 KV 与缓存 → 若该插件有未完成的下载任务，取消并提示用户。

### 7.4 宿主数据目录（参考布局）

```text
<app-data>/
  plugins/<plugin-id>/plugin.wasm
  plugins/<plugin-id>/meta.json        # 启用状态、安装时间、来源文件、清单快照
  plugins/<plugin-id>/kv/              # 插件键值存储
  cache/                               # HTTP 与媒体缓存
  logs/                                # 插件日志
```

## 8. 版本策略

- 契约版本的权威表示是 WIT 包版本 `vitrine:site@1.0.0` 与 `manifest.api-version`（主版本号）。
- **v1 冻结在 `@1.0.0`**：本文档的澄清、勘误不改变 WIT；任何增删函数、字段、枚举值或改变语义的改动都是破坏性的，必须升级为 `vitrine:site@2.0.0` 并把 `api-version` 升为 `2`。
- 宿主只加载自己支持的契约主版本；`api-version` 不等于 1 的插件在安装时被拒绝，并提示“需要更新到新版本 Vitrine”。
- 插件自身的 `version`（SemVer）独立演进，用于更新判断与展示。

## 9. 示例（示意值，不是传输编码）

`manifest()`（虚构站点 `fixture-gallery`）：

```json
{
  "id": "fixture-gallery",
  "name": "Fixture 画廊",
  "version": "0.1.0",
  "api-version": 1,
  "description": "本地静态测试站点，用于开发与验收",
  "author": "Vitrine",
  "homepage": null,
  "features": { "search": true, "categories": true, "password": true, "downloads": true },
  "fetch-hosts": ["127.0.0.1:8123"],
  "media-hosts": ["127.0.0.1:8123"],
  "media-referer": null,
  "tick-interval-ms": null
}
```

`list-posts({ cursor: none, limit: 40, query: null, category: "cosplay" })`：

```json
{
  "items": [
    {
      "id": "post-1024",
      "title": "夏日海边的午后",
      "source-url": "http://127.0.0.1:8123/posts/1024",
      "date": "2026-12-20",
      "thumb": "http://127.0.0.1:8123/media/1024/cover.jpg",
      "excerpt": "海边写真 24 张",
      "category-ids": ["cosplay", "summer"],
      "media-kind": "image",
      "media-count": 24,
      "duration-ms": null,
      "locked": false
    }
  ],
  "next-cursor": "eyJwYWdlIjoyfQ==",
  "total": 128
}
```

`detail("post-1024")`：

```json
{
  "summary": { "id": "post-1024", "title": "夏日海边的午后", "locked": false, "…": "…" },
  "content": "海边拍摄的一组写真……",
  "media": [
    { "kind": "image", "url": "http://127.0.0.1:8123/media/1024/01.jpg", "thumb": "http://127.0.0.1:8123/media/1024/01.thumb.jpg", "width": 4000, "height": 6000, "duration-ms": null, "size": 5242880, "caption": null },
    { "kind": "video", "url": "http://127.0.0.1:8123/media/1024/clip.mp4", "thumb": "http://127.0.0.1:8123/media/1024/clip.poster.jpg", "width": 1920, "height": 1080, "duration-ms": 183000, "size": 104857600, "caption": "花絮" }
  ],
  "downloads": [
    { "label": "下载图集 (ZIP)", "url": "http://127.0.0.1:8123/posts/1024/album.zip", "kind": "archive", "filename": "夏日海边的午后.zip", "size": 188743680, "password": "vitrine" }
  ],
  "links": [
    { "label": "原帖", "url": "http://127.0.0.1:8123/posts/1024" }
  ]
}
```

一次浏览的调用时序：

```text
宿主(安装时) ──▶ A.manifest()                         校验并缓存清单
用户点站点 A ──▶ A.categories()                        画侧栏分类树
用户滚到底   ──▶ A.list-posts({cursor: prev, limit: 40})
                    A ─▶ host.gate("api", 800)
                    A ─▶ host.fetch(GET https://…/api/posts?cursor=prev)   （fetch-hosts 校验）
                    A ─▶ host.kv-set("cursor:…", …)                        （可选缓存）
                  ◀── page { items, next-cursor }
用户点卡片   ──▶ A.detail("post-1024") ──▶ post-detail
点“下载图集” ──▶ A.resolve-download("…/album.zip") ──▶ download-info ─▶ 宿主下载并落盘
```

## 10. 未来扩展（v2+ 候选，不在 v1）

- 账号 / 登录与插件设置 schema（让用户在宿主里填账号、偏好，而不是改插件源码）。
- 事件推送（插件发现新内容时通知宿主）。
- 插件签名、校验与插件市场 / 在线更新源。
- 排序与更多筛选参数（`sort`、`year` 等）。
- 多语言清单与本地化文案。
- 直播（旧 `features.live` 的正式替代）。
- 增量同步状态与离线只读缓存协议。
