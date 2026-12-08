# Proposal

## Why

v0.1.0 把"内存里有 Agent 对象"当成"正在运行"：`lib/route.js` 的 `isLive` 用 `agents.get(id) !== undefined` 判定，而 DSH 自己的活跃判定是 `agent.status === 'running'`（`dsh-agent/src/archive-admission.ts`）。后果有两个：

1. 归档会话只要在界面里被打开过，Agent 就会保留成 idle，面板永远显示 `Running` 并禁用勾选，用户删不掉本该可删的空闲会话；
2. 徽标文案把"打开"说成"运行"，把一个可操作的拒绝原因包装成不可操作的状态。

实测样本：`session-58bfc521…` 的日志只有 18 条事件，尾部为 `turn/end` + `session/end-seed`，即空闲；面板仍显示 `Running` 并拒绝删除。

## What Changes

- Host 生命周期判定改为返回 `{ open, running }` 两态：`running = agent?.status === 'running'`，`open = agent !== undefined`。
- `preview` 行字段由 `live` 改为 `open` 与 `running`；`purge` 的跳过原因新增 `open`，与 `running` 分开。
- `purge` 新增 `force`：只允许越过 `open`，永远不越过 `running`；强制删除前对空闲 Agent 调用 `cancel({ kind: 'disposed' })`，防止旧标签页把会话写回。
- Client 徽标三态（`Running` / `Open` / `Ready`），只有 `running` 禁用勾选；确认框在含 `open` 会话时显示提示与「强制删除」勾选框。
- 规格、设计、测试同步更新；版本发布为 v0.2.0。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 删除资格从"Agent 存在即拒绝"改为区分打开与运行；运行中的会话不可删除且强制开关不得绕过，打开的会话需显式强制并提示关闭标签页。

## Impact

- 代码：`lib/route.js`、`lib/purge.js`、`client.js`，对应测试 `test/purge.test.mjs`、`test/route.test.mjs`。
- 行为：v0.1.0 中被判为 `live` 而拒绝的空闲会话，升级后可删除。
- 兼容：`preview` 响应字段变化（`live` → `open` + `running`），Client 与 Host 同包发布，无外部消费者。
- 发布：v0.2.0，tag 与 GitHub release。
