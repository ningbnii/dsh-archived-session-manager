# Design

## Context

v0.1.0 的判定与 DSH 自己的活跃语义不一致，见 `proposal.md`。以下补充决定实现形态的细节，均已核对 0.2.3-alpha.4 源码：

- `AgentStatus` 只有 `'idle' | 'running'`（`dsh-agent/src/runtime-types.ts`）。
- DSH 归档时用 `lookup(sessionId)?.status === 'running'` 判定活跃，并用 `agent.cancel({ kind: 'user' })` 停止正在跑的 turn（`dsh-agent/src/archive-admission.ts`）。
- 归档不会注销 Agent：界面保留（retained）的会话在归档后仍是 idle Agent，因此 `agents.get(id)` 存在不等于在运行。
- `Agent.cancel` 接受 `AgentCancelCause`，`'disposed'` 会让 Agent 停驻，后续输入不再唤醒（`dsh-agent-loop/src/agent.ts`）。

## Goals / Non-Goals

**Goals:**

- 空闲但保留的归档会话可被删除，且用户能看懂当前状态。
- 运行中的会话在任何路径下都删不掉。
- 强制删除打开的会话时，尽量让它不再被旧标签页写回。

**Non-Goals:**

- 不关闭用户的浏览器标签页（插件没有该能力，也不应越权）。
- 不改变 DSH 的归档语义或 Agent 生命周期。
- 不为"运行中"提供停止后删除的自动化（先停止是用户动作）。

## Decisions

### D11 三态生命周期，而不是布尔 live

- 选择：`lifecycle(id) -> { open, running }`；`open` 表示 Agent 存在（界面保留），`running` 表示 `status === 'running'`。
- 备选：保留布尔 `live` 但改成 `status === 'running'` 后直接放行——简单，但面板无法解释"为什么这个会话看起来还占着内存"，也无法在删除后提醒用户关标签页。
- 代价：`preview` 响应字段变化，需要同步 Client。

### D12 只能强制越过 open，永远不能越过 running

- 选择：`purge({ force })` 中 `force` 仅对 `open && !running` 生效；`running` 依旧返回 `running`。
- 理由：运行中的会话正在写日志，删除会与写入竞争；这也与 DSH 归档时"先停后写"的顺序一致。用户要删，先停止生成。
- 备选：强制可越过 running——否决，后果是删掉的日志被下一次 flush 重建。

### D13 强制删除 open 会话前 cancel('disposed')

- 选择：`force` 且 `open` 时，先 `agent.cancel({ kind: 'disposed' })`，再删目录。
- 理由：`disposed` 会把 Agent 停驻，`dsh-agent-loop` 里 `cause?.kind !== 'disposed'` 的分支不再唤醒 driver，降低"删完又被旧标签页写回"的概率。
- 局限：cancel 不等于注销 Agent；旧标签页仍可能报错。这属于删除"正在看的东西"的固有代价，文案里说明。
- 备选：不 cancel，直接删——风险更高且无成本收益。

### D14 文案与勾选跟随三态

- `running`：徽标 `Running`，禁用勾选，原因是"会话正在运行，请先停止"。
- `open`：徽标 `Open`，可勾选；确认框提示"会话仍打开，建议先关闭其标签页"，并提供强制勾选框。
- 其余：`Ready`。
- 理由：删除资格是用户的决定，插件的职责是把代价说清，而不是替用户拒绝。

## Risks / Trade-offs

- [强制删除后旧标签页报错或会话复活] → `cancel('disposed')` 降低概率；文档与确认框说明；不自动关闭标签页。
- [字段改名破坏外部消费者] → Client 与 Host 同包发布；`live` 字段在 v0.1.0 仅被本包使用。
- [idle Agent 在删除后仍持有旧 Session 对象] → 只影响该标签页，不影响其他会话与磁盘状态。
- [用户把"Open"误读为"运行中"] → 两枚徽标文案与 tooltip 区分，拒绝原因码分开。

## Migration Plan

1. 升级包到 0.2.0（link 安装的本地目录，profile 重组合即生效）。
2. 无需数据迁移；已删除会话不可恢复的语义不变。
3. 回滚：`git checkout v0.1.0` 后重装；或直接安装 0.1.0 的 tag。

## Open Questions

（无。`force` 的边界与文案已定，未定项不影响 spec 与任务拆分。）
