# Proposal

## Why

v0.2.0 的确认对话框在含"打开中会话"时布局崩坏：强制删除提示被挤成一行一个词、竖向溢出到对话框外，对话框被撑到近 1200px 高（截图可见）。原因是 `.dshpa-dialog input{width:100%;padding:8px 11px;...}` 同时命中了 checkbox，`.dshpa-force input` 只设了 `flex` 没设宽度，同特异度下后定义的 `width:100%` 获胜。

同一次反馈还暴露一个体验问题：面板文案按 `navigator.language` 判断，浏览器是英文时中文用户看到全英文界面，与 DSH 的界面语言不一致。

## What Changes

- 对话框控件按类名而不是元素类型着色：文本框用 `.dshpa-input`，复选框用 `.dshpa-check`，删除宽泛的 `.dshpa-dialog input` 规则。
- 强制删除提示拆成两段：独立的警告段落（复用 `.dshpa-alert`）+ 短勾选标签，不再拼成一句长文案。
- 面板文案改为跟随 DSH 的活动界面语言：通过 Client `locale` 服务的 `getSnapshot` / `subscribe` 订阅，语言切换时即时更新，不再读 `navigator.language`。
- 新增一个回归测试，锁定"对话框不得存在按元素类型命中的输入框样式"，防止同类误伤复发。
- 版本发布为 v0.2.1。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 确认对话框的排版约束（控件尺寸不得互相继承）与界面语言跟随 DSH 的要求。

## Impact

- 代码：`client.js`（CSS、对话框结构、文案选择）、新增 `test/client-css.test.mjs`。
- 行为：布局修复；界面语言从"浏览器语言"变为"DSH 界面语言"，非中英文语言回退英文。
- 发布：v0.2.1，tag 与 GitHub release。
