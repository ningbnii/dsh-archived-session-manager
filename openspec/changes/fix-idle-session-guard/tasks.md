# Tasks

## 1. Host 生命周期判定

- [x] 1.1 `lib/route.js` 增加 `lifecycle(id) -> { open, running }`，用 `agent.status === 'running'` 判定运行，验证 route 测试中 running 与 idle 两种假 Agent 得到不同结果
- [x] 1.2 `preview` 行字段改为 `open` / `running`，移除 `live`，验证 route 测试断言的字段与假 Agent 状态一致
- [x] 1.3 新增 `settle(id)`（`agent.cancel({ kind: 'disposed' })`）并接入 `purge`，验证强制删除时 settle 在删除目录之前被调用

## 2. 删除算法

- [x] 2.1 `lib/purge.js` 以 `lifecycle` 取代 `isLive`，新增跳过原因 `open`，验证 purge 测试对 running 与 open 分别返回不同原因
- [x] 2.2 新增 `force` 参数：只越过 open，不越过 running，验证 `force` 下 running 仍被拒
- [x] 2.3 未打开的空闲会话在无 `force` 时照常删除，验证既有用例仍通过

## 3. Client 三态与强制开关

- [x] 3.1 徽标改为 Running / Open / Ready 三态，只有 running 禁用勾选
- [x] 3.2 确认框在含 open 会话时显示提示与「强制删除」勾选框，未勾选不发送 `force`
- [x] 3.3 结果面板补充 `open` 原因文案

## 4. 测试

- [x] 4.1 purge 测试覆盖：open 被拒、force 越过 open、force 不越过 running、settle 先于删除
- [x] 4.2 route 测试覆盖：preview 三态字段、强制删除打开的会话、cancel 调用
- [x] 4.3 `node --test 'test/*.test.mjs'` 全部通过

## 5. 发布

- [x] 5.1 版本号提升到 0.2.0，提交并推送 `main`
- [x] 5.2 打 tag `v0.2.0` 并创建 GitHub release，写明判定语义的变化与强制删除的代价
- [ ] 5.3 本地 profile 重新加载后，用真实归档会话验证 Open 会话可被强制删除
