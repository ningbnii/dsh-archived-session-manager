# Proposal

## Why

导出解决了"删之前留一份"，但没有回头路：DSH 没有导入路由，ZIP 只能当档案。用户真正需要的是**把会话搬到另一台机器/另一个 DSH 里继续用**——这要求导出的包能被重新建成为会话，出现在侧栏里。

DSH 自带 `dsh-deepseek-chat-import` 插件，它从外部数据建会话，走的是受支持的 API：

```js
const header = { version: 4, id, createdAt, cwd, isSeeded: false }
const data = await sessionData.create(header, { seed: events, signal })
const handle = await agents.createFromData(data, { mode: 'create', signal })
await handle.dispose()
await workspace.attachSession(id)
```

这条路让三个原本的硬点消失：不用复刻 `projectKey`、不用自己 zstd 压缩、不用操心派生索引——建会话由 Host 完成，投影缓存与索引由它自己写。

## What Changes

- Host 新增 `action: 'import'`：接收一份本插件导出的 ZIP，解析后重建会话并挂进工作区。
- 面板新增「导入」入口：选择文件、显示阶段进度、结果里如实报告导入的会话、附件与未导入的子会话。
- 导入的会话**不**自动归档：它是可用的会话，直接出现在侧栏。
- 版本发布为 v0.12.0。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 新增"导入导出包"的能力，与导出形成闭环。

## Impact

- 代码：`lib/zip.js`（最小 ZIP 读取）、`lib/import.js`（校验 + 建会话 + 附件）、`lib/route.js`（动作分发与体积上限）、`client.js`（入口与进度）、测试。
- 依赖：`ctx.get('sessionData')`、`ctx.agents.createFromData`、`workspace.attachSession`、`ctx.get('attachments')`——均已在当前 profile 组合中（`include:session-data-persisted`、`include:attachment-local`、`include:agent` 均 active）。
- 风险：向活跃存储写入新会话；导入失败可能留下半成品会话。
- 发布：v0.12.0。
