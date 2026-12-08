# Proposal

## Why

删除不可逆，而归档会话往往还留着以后可能要看的内容。DSH 已经有一条 Host 路由 `GET /api/session.export?sessionId=…&includeDescendants=true`，流式返回一个 ZIP：会话日志 + 子会话日志 + 被引用的附件（附件内容寻址，不重复打包），冷会话直接读存储、不唤醒 Agent。插件只需要在面板里接上它，用户就能"先存一份，再决定删"。

## What Changes

- 每行操作区新增「导出」，点击下载该会话的 ZIP（含子会话与引用附件）。
- 导出在浏览器侧完成：面板读取响应、触发下载、把成功或失败显示出来。
- 面板不新增任何删除前置门槛，也不在确认框里追加警告：导出是可选动作，是否导出由用户决定。
- 版本发布为 v0.10.0。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 归档清单支持导出单个会话的完整档案（日志、子会话、引用附件）。

## Impact

- 代码：`client.js`（行内导出、下载、失败提示、文案与样式）、`test/client-css.test.mjs` 结构断言；Host 路由不变。
- 依赖：复用 `session-log-export` 插件注册的 `/api/session.export`，该路由在本部署已存在（未登录探测返回 401 而非 404）。
- 数据：导出只读；不修改会话日志、归档集合或缓存。
- 发布：v0.10.0。
