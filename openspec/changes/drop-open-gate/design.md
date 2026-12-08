# Design

## Context

见 `proposal.md`。已核对的事实：

- `ArchivedSessionGate` 通过 `agent/pre-step` 返回 `reject` 冻结归档会话，归档会话无法开启新 turn（`dsh-api-session-controller/src/archived-session-gate.ts`）。
- 归档流程只 `cancel({ kind: 'user' })` 正在运行的 turn，不注销 Agent（`dsh-agent/src/archive-admission.ts`）。
- Agent 随创建它的 fiber 释放而 dispose（`dsh-agent-loop/src/index.ts:361`），即由界面保留决定，插件无法控制。
- 因此"存在 Agent"既不代表有工作在进行，也不代表用户此刻在看它，用它做删除门槛没有安全收益。

## Goals / Non-Goals

**Goals:**

- 归档即可删：不再要求用户为"打开"状态做额外确认。
- 保留对真正运行中会话的拦截，以及删除前停驻 Agent 的保护。
- 界面仍如实展示 Open，但不阻断操作。

**Non-Goals:**

- 不关闭浏览器标签页，不做"关闭并删除"。
- 不追踪界面保留的来源（哪个标签页），插件拿不到该信息。
- 不改变 v0.2.1 的样式与语言跟随。

## Decisions

### D19 打开状态降级为信息，不再是门槛

- 选择：`purge` 只按 `running` 与 `current-session` 拒绝；`open` 仅进入报告与提示。
- 备选：保留勾选但默认勾上——仍然多一步且文案仍是"强制"，与"归档即可删"的预期不符。
- 代价：删除正在某个标签页显示的会话后，该标签页可能报错（日志已不存在）。确认框提示一句，不再阻塞。

### D20 停驻改为无条件执行（对打开的会话）

- 选择：只要 `open` 为真，删除前调用 `agent.cancel({ kind: 'disposed' })`，不再与 `force` 绑定。
- 理由：停驻成本极低，能降低旧标签页在删除后唤醒会话、把日志写回的概率；原先只在强制路径执行是因为假设非强制路径不会碰打开的会话，现在这个假设不成立了。

### D21 移除 force 参数

- 选择：Host 不再接受 `force`；Client 不再发送。
- 理由：唯一用途是越过 open。保留一个永远无对象的参数会误导后续维护者。
- 兼容：Host 忽略未知字段，旧版 Client 发的 `force` 不会报错。

## Risks / Trade-offs

- [删除用户正在看的会话，标签页随后报错] → 确认框明示；插件不触碰标签页；被删会话已归档，本就无法继续对话。
- [旧标签页在删除后写入，重建空日志] → `cancel('disposed')` 停驻降低概率；即便发生，也只是一份空记录，不会恢复内容。
- [用户误删仍打开的会话] → 两步确认（勾选 + 输入 DELETE）保留；只有"打开"这一层门槛被去掉。
- [行为变化与 v0.2 文档不一致] → README、DETAIL、release notes 同步改为"归档即可删"。

## Migration Plan

1. 升级到 0.3.0，重新组合后刷新页面。
2. 被 v0.2.x 拦住的归档会话可直接选择并删除。
3. 回滚：`git checkout v0.2.1` 后重装。

## Open Questions

（无。）
