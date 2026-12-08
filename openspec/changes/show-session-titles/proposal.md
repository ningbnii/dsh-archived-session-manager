# Proposal

## Why

归档清单目前只显示会话 id（`session-58bfc521-42c7-4bef-b603-f50b89aa8006`），而 DSH 侧栏显示的是标题。用户在删不可逆数据时无法用熟悉的名称核对目标，只能逐个对 id。

标题已经存在于投影缓存里：`session/title` 事件的投影 `title: string | null` 被存在 `storages/session_projcache/sessions/<id>.json` 的 `record.rows.title.val`。插件预览本来就在读同一目录下的文件（用于清理），读标题是顺手的事。

## What Changes

- Host：`preview` 每行新增 `title: string | null`，优先读投影缓存；缓存未命中时用 `sessionController.list()` 一次性补齐；仍取不到则为 `null`。
- Client：会话列改成两行——标题为主行（无标题显示本地化的「未命名」），id 为副行（等宽小字、超长省略）。
- 新增界面文案 `untitled`（中/英），随 DSH 语言切换。
- 测试：夹具写入带 title 的投影缓存，断言字段；补一条无缓存 → `null`。
- 版本发布为 v0.4.0。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 归档清单需要展示会话标题，并在标题缺失时回退为「未命名」，同时保留 id 供核对。

## Impact

- 代码：`lib/route.js`（读缓存 + 兜底）、`client.js`（双行单元格、文案、样式）、测试。
- 性能：每个归档会话多一次小文件读；仅在缓存缺失时才触发一次全量 `sessionController.list()`。
- 兼容：`preview` 新增字段，向后兼容；旧 Client 忽略该字段。
- 发布：v0.4.0。
