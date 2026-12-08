# Proposal

## Why

v0.2.x 把"服务端仍有 Agent 对象"当作删除门槛，要求用户先勾"仍要删除已打开的会话"。但归档并不能释放 Agent：`archive-admission` 只取消正在跑的 turn，`ArchivedSessionGate` 用 `agent/pre-step` 拒绝来冻结会话，Agent 的生命周期挂在界面 fiber 上（`dsh-agent-loop/src/index.ts:361`）。

结果是：会话一旦归档，用户在界面上看到「已打开」，删除被拦，而"打开"对归档会话没有任何操作意义——它本来就跑不了新 turn。去掉这个门槛，删除才符合用户的心智模型：归档了就能删。

## What Changes

- 删除资格只保留两个拒绝理由：运行中（status === 'running'）与当前会话；"已打开"不再是拒绝理由。
- 打开的空闲归档会话直接可删；删除前仍然 `cancel({ kind: 'disposed' })` 停驻 Agent，避免旧标签页把它唤醒写回。
- `purge` 移除 `force` 参数；确认框移除强制勾选框，改为一行提示"该会话仍在一个标签页中打开，删除后该标签页可能报错"。
- 徽标保留 Running / Open / Ready 三态，Open 仅作信息展示。
- 版本发布为 v0.3.0。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 删除资格规则调整——打开状态不再阻止删除，运行中与当前会话仍被拒绝。

## Impact

- 代码：`lib/purge.js`（去掉 open 门槛与 force）、`lib/route.js`（不再传 force，始终传 settle）、`client.js`（勾选框与文案）。
- 测试：purge/route 中 open 相关用例改为"直接删除"，删除 force 用例；CSS 结构测试移除复选框断言。
- 行为：v0.2.x 中被 Open 拦住的归档会话，升级后可直接删除。
- 发布：v0.3.0。
