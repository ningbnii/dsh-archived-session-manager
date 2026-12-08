# Proposal

## Why

面板现在只能删，不能反悔。归档只是 `workspace.json` 里一个 id，Host 侧已经有 `workspaceRegistry.unarchiveSession(sessionId)`：不做存在性检查、幂等、按原位置恢复。但 DSH 的还原入口在侧栏右键菜单里，逐条操作；在清理面板里发现"这条其实还想留"时，得关掉面板、回侧栏找到它、再右键。

在同一个清单里提供逐行还原与批量还原，能把"确认要删"和"其实要留"放在同一屏完成。

## What Changes

- Host：路由新增 `action: 'unarchive'`，按 id 调 `workspaceRegistry.unarchiveSession`；返回 `{ restored, skipped }`，跳过原因 `not-archived`（幂等）、`missing`（无日志，留给删除流程）、`registry-error`。
- Client：每行一个「还原」链接 + 工具栏「还原所选」；还原不做二次确认（非破坏性），成功后提示数量并刷新清单。
- 新增中英文案：还原、还原所选、已还原 N 个、以及两个跳过原因。
- 测试：还原后归档集合不再含该 id；重复还原幂等；无日志被跳过；不动日志与投影缓存。
- 版本发布为 v0.5.0。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 归档清单需要支持逐个与批量还原，并保持幂等与"不触碰日志"的约束。

## Impact

- 代码：`lib/route.js`（unarchive 动作）、`client.js`（行内链接、工具栏、提示、文案）、`test/route.test.mjs`。
- 行为：新增只改归档标记的还原路径，不删除文件、不唤醒 Agent、不需要备份。
- 已知限制：归档会丢弃 pin，还原不恢复 pin（与 DSH 自身一致），文档中说明。
- 发布：v0.5.0。
