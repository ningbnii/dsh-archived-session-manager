# Design

## Context

动机见 `proposal.md`；行为契约见 `specs/archived-session-purge/spec.md`。以下是决定实现形态的现状与约束，均已在本机 DSH 0.2.3-alpha.4 上核对：

- 真值只有一处：`~/.dsh/sessions/<cwd-slug>/session-<id>/session.v4.jsonl.zstd`（另有 `session.lock`）。
- 归档不是移动，而是 `~/.dsh/storages/workspace.json` 里的 `global.archivedSessionIds`；`global.pinnedSessionIds` 与 `tables.workspaces[*].sessionIds` 也持有会话标识。
- 平台没有删除原语：`SessionPersistence` 的抽象面只有 `create / open / flush / stat / list`，`workspaceRegistry` 只有 `archiveSession / unarchiveSession / archiveAllSessions / pinSession / unpinSession / create / delete(workspace) / list`。二者都在 dsh 安装内，插件不能扩展。
- 会话索引 `session-query-sqlite` 配置为 `path: ':memory:'`，每次启动从日志重建，没有需要迁移的持久索引。
- 附件是内容寻址的共享对象：`~/.dsh/attachments/v1/objects/<2位>/<sha256>`。
- 已有的手工删除残留了 5 条悬空工作区成员 id，证明"只删目录"不足以清干净。

## Goals / Non-Goals

**Goals:**

- 一个可安装的 bundle：Host 服务负责删除与记录清理，Web 面板负责"看一眼、确认、一键清"。
- 删除以"每会话目录 + 全部指针"为最小原子单位，结果逐条可报告。
- 拒绝规则在服务端强制，客户端只做展示，不承担安全判断。

**Non-Goals:**

- 不扩展 `SessionPersistence` / `workspaceRegistry` 的公共契约（不 fork dsh、不改安装目录）。
- 不做软删除、回收站、定时清理。
- 不删除附件对象，不做引用计数回收。
- 不接管未归档会话的删除。

## Decisions

### D1 形态：Host 服务 + Web 面板，而不是仅 agent 工具

一键清除的价值在"看得见删了什么"。只有 `preview` 工具时，用户仍要通过对话确认清单，等于把一屏表格塞进聊天记录。

- 选择：`TypertRemoteService` 子类挂在 `purgeArchived`，`@Remote preview()` / `@Remote purge()`；Web 侧 `sidebar.panellist` 放入口图标，`main` 放面板页。
- 备选：只做 Host 工具（成本 0.5 天，但不算一键）；只做脚本（不可安装、不可审计）。
- 结论：面板为主，M3 再把同一服务包一层 agent 工具与右键菜单。

### D2 删除实现：插件直接操作文件系统与 store

框架没有删除原语，扩展点也不允许替换 `SessionPersistence` 实现落在别的包。插件作为 Host 进程内的 Node 模块，直接删目录、改写 store 是唯一不与上游冲突的路径。

- 选择：`node:fs` 删除 + store 读改写。
- 备选：patch `session-persistence-jsonl` 行插入自定义实现（要求插件替换整个持久化服务，等于重写上游，升级必炸）。
- 代价：插件必须自己保证不变量，见 D4–D7。

### D3 目标解析：按 id 全盘扫描，不按 cwd 反推

归档会话可能属于任意 `cwd` slug 目录。

- 选择：遍历 `sessions/*/session-<id>` 精确匹配标识；命中的目录就是删除对象。
- 备选：从 `workspace.json` 的成员表反推 cwd 再拼路径（遇到未分组/已删除工作区会算错）。

### D4 store 变更走 registry，插件不自写文件

实现时核对了 `dsh-workspace`：registry 用 `storageDomain` 的写队列持有内存态并回写 `workspace.json`，实体还提供 `detachSession`。插件若自己 read-modify-write 该文件，会被 Host 后续写入覆盖，且绕过队列。

- 选择：归档集合用 `workspaceRegistry.unarchiveSession`，置顶用 `unpinSession`，工作区成员用每个实体（`registry.list()`）的 `detachSession`；插件只读 `workspace.json` 取归档清单用于预览与校验。
- 备选：`withFileLock` + `writeFileAtomic` 直接改写文件——已否决，理由如上（与 Host 内存态冲突）。
- 约束：只读文件可能落后于队列中尚未落盘的写入（毫秒级）；预览以文件为准，文档中说明"归档后立即预览可能短暂看不到"。

### D5 顺序：先删目录，再摘指针

两种顺序都有中间态，取舍在"哪一侧更容易恢复"。

- 选择：先删目录 → 成功后再从 store 摘指针。
  - 中途失败：目录已删、指针还在 → 表现为悬空 id，下次 `preview` 会标出来并可再次清理。
  - 反过来（先摘指针）失败：文件还在但无人引用 → 用户看不见、永远占空间，且没有入口再发现它。
- 每会话独立成事务，一条失败不影响其余目标。

### D6 拒绝规则在服务端

客户端只提交标识，服务端逐个判定：存在活动 Agent（`ctx.agents.get`）、等于调用方会话、未归档——任一命中即 skip 并给原因码。客户端展示原因，不做拦截。

`session.lock` 不作为存活信号：归档会话同样保留该文件，按文件存在判断会把可删会话误判为运行中。

### D7 附件不动

附件对象内容寻址、可被多会话共享，单会话删除无法判断引用计数；删除会静默破坏其他会话的历史。

- 选择：永不触碰 attachments，文档中明示"磁盘占用不会回收到附件层"。

### D8 刷新：由操作结果驱动，而不是轮询

删除完成后先让持锁的 store 写入产生一次变更（工作区记录被改写），再让面板重新拉取清单；侧栏列表依赖会话流，若会话流不因文件消失而触发，客户端在 `purge` 返回后主动重拉一次。

- 待实现时验证：会话流的触发点是否覆盖"文件消失"。覆盖则零额外成本，不覆盖则在返回值里带 `revision` 供客户端重拉。规格已要求"删除后列表刷新"，因此这是必须解决项，不是可选项。

### D9 幂等与串行

服务内部一个串行队列：同一时刻只允许一个 purge 在跑；对已删除 id 的重复请求返回空 `removed`。

### D10 悬空 id 默认清理

`preview` 把"store 里有、磁盘没有"的 id 单列为 `orphans`；`purge` 默认一并清理并单独计数。这类 id 是历史脚本的遗留，不清理会一直干扰统计。

## Architecture

```
+--------------------------- Browser ----------------------------+
|  sidebar.panellist  [归档清理]        main 页面                |
|      (图标 + 数量角标)           +--------------------------+  |
|                                  | 归档会话 N 个   X MB     |  |
|                                  | [x] 标题  目录  大小 状态|  |
|                                  | [ 彻底删除所选 ]         |  |
|                                  +------------+-------------+  |
|  contextMenus target:'session'  --> 右键"彻底删除"（M3）       |
+-----------------------------------------------|----------------+
                                                | ctx.remote.purgeArchived
                                                v
+------------------------------ Host ----------------------------+
|  class PurgeArchived extends TypertRemoteService              |
|    super(ctx, 'purgeArchived')                                 |
|    @Remote preview()       只读清单                            |
|    @Remote purge(input)    串行、幂等、逐条报告                |
|        |              |              |                         |
|        v              v              v                         |
|   sessions/     workspace.json    projcache/                   |
|   (fs remove)   (lock + atomic)   (cache remove)               |
+----------------------------------------------------------------+
```

## API sketch

```
preview() -> {
  archived: [{ id, title, cwd, updatedAt, sizeBytes, live, running }],
  orphans:  [id],
  totalBytes, orphanBytes
}

purge({ ids?, dryRun? }) -> {
  removed: [id],
  skipped: [{ id, reason }],   // live | running | current-session | not-archived | not-found | fs-error
  freedBytes, removedOrphans, warnings: []
}
```

配置项：`requireConfirm`（默认 true）、`maxPerRun`（默认 200）、`refreshAfterPurge`（默认 true）。

## Risks / Trade-offs

- [删除不可逆，误删无从恢复] → 面板强制二次确认并显示数量与体积；不提供"删除未归档会话"开关；不批量删除 `running`。
- [会话流不因文件消失而触发，列表钝化] → `purge` 返回后客户端重拉；必要时带 `revision`，实现阶段以实际流机制为准。
- [两个 dsh web 同时操作同一份 store] → 变更全部走 registry 的写队列，同一进程内安全；跨进程仍可能后写覆盖，文档中说明"请在一个实例上执行清理"。
- [store 结构随 DSH 升级变化] → 插件只读 `global.archivedSessionIds` 并调用 registry 公开方法；升级指南复核后才提升 `engines.dsh`。
- [悬空 id 与未分组会话混杂] → 预览分开展示，清理计数分列，不静默合并。
- [删除大目录耗时导致请求超时] → 服务端分页/分批处理，进度通过返回值与客户端轮询体现（M2 先同步返回，M3 视需要改为流）。

## Migration Plan

1. 在工作区构建 bundle 目录，`plugin_manager` 安装进 `web` profile；确认 Plugin Manager 中出现行与详情页。
2. 先 `preview` 只读核对，数量与体积与 `du` 对齐。
3. 选 1 个归档会话单条删除，重启验证"目录消失 + 列表为空 + 无悬空 id"。
4. 全量执行；核对 `workspace.json` 的 `archivedSessionIds`、`pinnedSessionIds`、各工作区 `sessionIds` 与 `session_projcache/sessions/`。
5. 回滚：卸载 bundle 即恢复原行为；已删除会话不可恢复（这是设计前提，不是缺陷），安装前应备份 `workspace.json`（插件在首次 purge 前自动备份一次）。

## Open Questions

- 面板是否同时挂到设置页（当前只在侧栏）——不影响服务契约，可后续追加。
- 是否需要 agent 工具入口——依赖服务已就绪，纯增量。
- 批次进度是否需要流式（M2 同步返回，实际体量下多数用户只有几十个会话）。
