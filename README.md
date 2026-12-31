# Vitrine

> 不内置任何站点的自定义站点画廊：装一个 WASM 插件，就多一个站点。看图、看视频、下载图集。

Vitrine（橱窗）是一个基于 [NSH（Native Shell）](https://nsh.dev) 的桌面画廊应用，TSX 优先。
应用本体是空的——所有站点能力都来自用户安装的 WebAssembly Component 插件。

## 状态

**M0 设计基线**（2026-12-31）

- [x] 插件规范 v1：[`docs/plugin-spec.md`](docs/plugin-spec.md) + [`wit/site-plugin.wit`](wit/site-plugin.wit)（已通过 `wit-parser` 校验）
- [x] 产品需求文档：[`docs/PRD.md`](docs/PRD.md)
- [x] NSH 0.12.0 TSX 脚手架（`nsh check` / `nsh test` 通过）
- [ ] M1 宿主内核（`ext/vitrine-native` + fixture 插件）

## 文档

| 文档 | 内容 |
| --- | --- |
| [`docs/PRD.md`](docs/PRD.md) | 产品定位、功能需求、技术架构、里程碑与验收标准 |
| [`docs/plugin-spec.md`](docs/plugin-spec.md) | 站点插件规范说明（概念、约定、安全模型、安装流程） |
| [`wit/site-plugin.wit`](wit/site-plugin.wit) | 插件契约（`vitrine:site@1.0.0`，world `site-plugin`） |

## 开发

需要 NSH 0.12.0（`nsh --version`）。

```sh
nsh check   # 类型检查
nsh test    # 无头测试
nsh run     # 在 Windows 原生宿主中运行
```

## 许可

[MIT](LICENSE)
