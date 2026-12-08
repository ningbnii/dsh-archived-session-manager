# Proposal

## Why

DSH 只提供"归档"，没有删除会话的原语：`SessionPersistence` 只有 `create / open / flush / stat / list`，`workspaceRegistry` 只有 `archive / unarchive / archiveAllSessions / pin`，归档只是往 `workspace.json` 的 `archivedSessionIds` 写一个 id，会话日志仍原样占着磁盘（本机 149 MB，其中归档会话 9 个约 1.5 MB）。

手工删除需要同时处理三层（会话目录、`workspace.json` 的全局标记与工作区成员表、`session_projcache` 缓存），现有的一次性脚本已经漏掉工作区成员指针——实测残留 5 条指向已消失文件的悬空 id。用户需要一个可重复、可审计、一键完成的清理入口。

## What Changes

- 新增 Host 服务 `purgeArchived`（`TypertRemoteService` + `@Remote`），提供只读 `preview` 与破坏性 `purge`。
- 新增 Web 侧栏面板：归档会话清单（标题、目录、体积、运行状态）+ 二次确认 + 一键清除 + 结果报告。
- 新增会话右键菜单项"彻底删除"（单个会话，仅对已归档会话显示）。
- 删除范围固定为**已归档会话**；未归档会话必须先归档，不提供直接删除未归档会话的入口。
- 删除时同步清理派生指针：`archivedSessionIds`、`pinnedSessionIds`、`tables.workspaces[*].sessionIds`、`session_projcache/sessions/<id>.json`，并识别/清理已存在的悬空 id。
- 默认不触碰 `~/.dsh/attachments`（内容寻址、跨会话共享）。
- **BREAKING**: 无。插件为新增 bundle，不改动 DSH 现有行为。

## Capabilities

### New Capabilities

- `archived-session-purge`: 归档会话的清单预览、彻底删除、派生指针清理、运行中会话与当前会话的拒绝规则、部分失败报告。

### Modified Capabilities

（无。不改动 DSH 既有能力的行为契约。）

## Impact

- 新增本地 bundle 包（例如 `@local/dsh-purge-archived`），安装进 `web` profile；卸载后不留运行时副作用。
- 读写路径：`~/.dsh/sessions/<cwd>/session-<id>/`、`~/.dsh/storages/workspace.json`、`~/.dsh/storages/session_projcache/sessions/`。
- 依赖 DSH 0.2.3-alpha.4 的公开面：`@deepseek-ai/dsh-typert-protocol`（`TypertRemoteService` / `Remote` / `RemoteError`）、`@deepseek-ai/dsh-atomic-write`（`withFileLock` / `writeFileAtomic`）、Client 侧 `ctx.contextMenus` 与 `sidebar.panellist` / `main` 槽位。
- 需要 `engines.dsh` 声明以锁定兼容范围；DSH 升级时随 `upgrade-guide` 复核。
- 磁盘风险：真值层删除不可逆，插件必须以二次确认与逐条报告为前提。
