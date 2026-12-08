# Design

## Context

见 `proposal.md`。已核实的契约（全部来自本机安装的 DSH 0.2.3-alpha.4 源码）：

- `ctx.get('sessionData')`：`create(header, { seed, signal })` 返回 `SessionData`；服务接口在 `dsh-session-data`，实现在 `dsh-session-data-persisted`。
- `ctx.agents.createFromData(data, { mode: 'create', signal })`：注册表方法（`dsh-agent/src/index.ts:250`）。
- `workspace.attachSession(id)`：工作区实体上的成员挂载，内置导入器与 session-controller 都在用。
- `ctx.get('attachments')`：`saveImages([...])` 与 `saveImage({ bytes, mediaType, name })`，内容寻址；`saveFile` 默认在无能力后端上拒绝。
- `SESSION_FORMAT_VERSION = 4`；导出 ZIP 里的日志是规范化 JSONL（header 一行 + 事件一行一个），未压缩。
- 导出 ZIP 条目：`session[.vN].jsonl`、`subagents/<id>/session[.vN].jsonl`、`media/<attachmentId>.<ext>`、`files/<prefix>/<digest>/<name>`。

## Approaches

| | A. 走建会话 API | B. 直接写日志文件 | C. 只解包到磁盘 |
|---|---|---|---|
| 侧栏可见 | 建完即出现 | 可能要重启（派生索引刷新未知） | 否 |
| 依赖 | sessionData / agents / attachSession | 复刻 projectKey、zstd、索引 | 无 |
| 出错面 | 契约用错会被 Host 拒绝，早失败 | 一份格式不对就可能让加载报错 | 不解决目标 |
| 成本 | 中 | 高 | 低 |

**选择 A**。理由：它复用了 DSH 自己的建会话路径（含缓存与索引写入），把格式风险交给 Host；B 的索引刷新是未验证的赌注，C 不满足"搬走后能用"。

## Goals / Non-Goals

**Goals:**

- 把本插件导出的 ZIP 还原成一个可继续使用的会话，出现在侧栏对应工作区。
- 附件按内容寻址写回，日志里的引用继续有效。
- 每个失败都能说清原因，且不破坏已有数据。

**Non-Goals（v1）:**

- 不导入子会话（`subagents/`）：v1 只识别并如实报告数量，不建子会话。
- 不支持来自其他工具/其他 DSH 版本的包：header 版本必须等于当前 `SESSION_FORMAT_VERSION`。
- 不做批量导入（一次一个 ZIP）。
- 不覆盖已存在的会话 id。
- 不做"导入成归档"：导入即可用的会话。

**Anti-goals:**

- 不允许路径穿越写入（`../`、绝对路径、符号链接）。
- 不因导入失败而删除任何现有数据。
- 不在日志未通过校验前调用 `create`。

## Decisions

### D48 只接受本插件导出的形状

- 选择：白名单条目名（`session*.jsonl`、`subagents/<id>/session*.jsonl`、`media/*`、`files/*`），其余条目忽略并计数。
- 理由：包内容将成为可信会话数据；白名单把"任意 ZIP 解压"变成"受控解析"。
- 备选：接受任意 ZIP——不可接受。

### D49 先全量校验，再动存储

- 顺序：解析 ZIP → 校验条目路径 → 解析 header → 校验版本与 id 唯一 → 逐行解析事件（上限 20 万条）→ 才调用 `sessionData.create`。
- 理由：`create` 一旦成功就留下会话；把失败挡在前面，避免半成品。
- 代价：内存里同时持有事件数组（受体积上限约束）。

### D50 沿用原始会话 id

- 选择：用包内 header 的 `id`，不生成新 id；id 已存在于存储（目录或会话列表）则拒绝。
- 理由：搬移后 id 不变，日志内部的引用（父会话、附件）继续成立；生成新 id 需要重写所有引用。
- 备选：新建 id——引用重写量太大，且会与包内的 `parentSession` 失配。

### D51 附件用 attachments 服务写回

- 选择：`media/<id>.<ext>` 逐张 `saveImage({ bytes, mediaType })`，比较返回的 id 与条目名；不一致即报告（内容被改动或命名不符）。
- 理由：服务负责规范化与去重，写回后 id 天然一致（内容寻址）。
- 文件类附件：`saveFile` 在当前 provider 上可能拒绝；拒绝时不失败整个导入，记入警告并说明该附件缺失。

### D52 子会话在 v1 明确不导入

- 选择：统计 `subagents/` 条目数，在结果里显示"N 个子会话未导入"。
- 理由：子会话是独立会话，需要 `parentSession`/`origin` 与子代理运行时语义；在没验证过的情况下建出来，可能让父会话的子代理块指向半成品。宁可少导，不做错导。
- 后续：v2 单独设计，包含父子关系与 `delegationDepth`。

### D53 独立流式上传路由，落临时文件再解析

- 选择：新增 `POST /api/purge-archived/import`，注册时 `requestBody: 'streaming'`，把请求体直接写进 `~/.dsh/cache/purge-archived/import-<ts>.zip`，解析完成或失败后删除；上限 512 MiB，导入期间只允许一个任务。
- 理由：ZIP 的中央目录在文件末尾，必须能随机访问，落盘是唯一既省内存又正确的做法；DSH 自带的 `dsh-deepseek-chat-import` 用的就是 `requestBody: 'streaming'` + 单任务占位，这是被验证过的模式。
- 备选：主路由 buffered 上传——大包会整份进内存，且主路由还承担预览/删除，不该被上传拖住。
- 代价：多一个路由与一份临时文件；崩溃残留由下次导入前清理。

### D54 目标工作区按 cwd 匹配，匹配不到就落到第一个工作区并告警

- 选择：先找 `path` 与 header 的 `cwd` 相同的已注册工作区；找不到则取第一个工作区挂载，并在结果里给出警告。
- 理由：`attachSession` 只接受一个工作区实体；搬移后 cwd 常常在新机器上不存在，硬失败会让导入完全不可用，而挂到第一个工作区至少能让会话可用、用户可自行移动。
- 备选：cwd 不存在就拒绝——对"跨机器搬移"这个主要场景太苛刻。

### D55 把 header 的 cwd 改写为目标工作区路径（已与用户确认）

- 选择：导入时把 `header.cwd` 设成目标工作区的路径，而不是沿用包内原值。
- 理由：`Workspace.attachSession` 硬性要求会话 header 的 cwd 与工作区路径 realpath 相等（`dsh-workspace/src/entity.ts`），跨机器搬移时原 cwd 根本不存在；DSH 自带的外部导入也是这么做的——它新建会话时直接写 `cwd = workspace.path`。
- 代价：会话记录里"当初在哪个目录"变成目标目录。这是搬移的语义代价，写进文档。
- 备选：保留原 cwd 且不挂工作区（落进 Ungrouped）——用户要的是"能用"，不是"精确考古"。

### D56 分叉会话（`isSeeded: true`）在 v1 明确拒绝（已与用户确认）

- 选择：header 带 `isSeeded: true` 时返回 `forked-unsupported`，不尝试重建。
- 理由：`sessionData.create` 对 seeded header 要求同时给出继承事件数（`dsh-session/src/validation.ts`），而从包内推导这个切点需要解析 `session/end-seed` 标记并重算，属于单独一件事。
- 后续：v2 处理，与子会话一起设计。

### D57 交接失败时回滚刚写入的会话

- 选择：`sessionData.create` 成功但 `agents.createFromData` 失败时，删除刚创建的会话目录与投影缓存条目，返回 `rolled-back`。
- 理由：id 在本机原本不存在（前面已拒绝冲突），这份日志一定是本次写的；留着只会得到一个打不开的会话。
- 注意：这是唯一会删除数据的路径，且删除对象是本进程刚刚创建、尚未被任何人引用的记录。

### D58 不硬编码格式版本，改为翻译服务拒绝

- 选择：不预置 `SESSION_FORMAT_VERSION`；把包内版本原样交给 `sessionData.create`，若被拒绝则映射为 `format-mismatch` 并在结果里给出包内版本号。
- 理由：常量无法通过 `ctx` 取到、也不能 import；硬编码 4 会在下次格式升级后拒绝所有正常包。
- 代价：版本不符时错误来自服务层，文案需要识别其错误信息，测试要覆盖这条映射。

### D59 导入前清掉同名归档标记

- 选择：若包内 id 仍在 `archivedSessionIds` 里（归档标记残留、日志已被清），先 `unarchiveSession(id)` 再创建。
- 理由：否则导入出来的会话会被侧栏隐藏并被 `ArchivedSessionGate` 拒绝，与"导入后可用"直接矛盾。
- 备选：直接拒绝——用户会遇到"这条明明没在列表里，却导不进来"的怪状态。

### D60 只写回根日志实际引用的附件

- 选择：扫描根日志事件里出现的附件标识，只写回这些；`subagents/` 独有引用的附件跳过并计入"未使用附件"。
- 理由：v1 不导入子会话，写回它们引用的附件只是占地方；同时避免一个超大子会话图片把干净导入变成警告。
- 代价：需要从事件里收集附件引用（结构已知：图片/文件引用带内容标识）。

### D61 解析与建会话期间让出事件循环

- 选择：每解析 2000 条事件 `await new Promise((resolve) => setImmediate(resolve))` 一次；上传上限 512 MiB，事件上限 20 万。
- 理由：Host 与所有 Agent 共用一个事件循环，一次性同步解析 20 万条 JSON 会让整个应用卡住数十秒。
- 备选：worker 线程或 job+poll 路由——v1 不值得，先让出即可。

## 失败矩阵

| 情况 | 结果 |
|---|---|
| 不是 ZIP / 缺少 EOCD | `not-a-zip` |
| 条目路径越界或为绝对路径 | `unsafe-entry`，整包拒绝 |
| 找不到根日志 | `missing-log` |
| header 版本 ≠ 当前 | `format-mismatch`（说明包来自别的版本） |
| id 已存在 | `already-exists` |
| 事件 JSON 损坏 | `corrupt-log`（给行号） |
| 超过条数/体积上限 | `too-large`（上传阶段即拒绝） |
| 附件 id 不匹配 | 警告，继续 |
| 文件附件写入不支持 | 警告，继续 |
| 无匹配工作区 | 挂到第一个工作区并警告 |
| `attachSession` 失败 | 会话已建但不入工作区：`created-unattached`，提示手工处理 |
| 交接（建 Agent）失败 | 回滚刚写入的会话：`rolled-back` |
| 分叉包（isSeeded） | `forked-unsupported` |
| 同名归档标记残留 | 先清标记再导入 |
| 子会话存在 | 警告：N 个未导入 |

## 安全

- ZIP 条目名先归一化再校验，拒绝 `..`、绝对路径、反斜杠逃逸；解压后写入的位置永远由 Host 决定（本次不落盘解压，全部在内存解析）。
- 总解压字节上限（256 MiB）与单条目上限，防压缩炸弹。
- 不接受加密条目与 zip64。

## 测试计划

- `lib/zip.js`：自造 stored 与 deflate 条目（`zlib.deflateRawSync` 手工拼头），验证中央目录解析、EOCD 定位、路径拒绝、损坏数据。
- `lib/import.js`：用假 `sessionData`/`agents`/`attachments`/workspace 断言调用顺序、版本拒绝、id 冲突、附件 id 不符、事件损坏。
- `lib/route.js`：`action: 'import'` 的体积上限与结果形状。
- 真实：用户导出的 ZIP 拿到后真机导入，确认侧栏出现、标题正确、能继续对话。

## Migration Plan

1. 升级到 0.12.0，重组合后刷新页面。
2. 无数据迁移；导入是新增路径。
3. 回滚：`git checkout v0.11.0` 后重装。

## Open Questions

（无。流式请求体已由 `dsh-deepseek-chat-import` 在 `requestBody: 'streaming'` 上验证可用。）
