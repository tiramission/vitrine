# 更新日志

本项目的所有重要变更都记录在此文件。格式参照 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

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
