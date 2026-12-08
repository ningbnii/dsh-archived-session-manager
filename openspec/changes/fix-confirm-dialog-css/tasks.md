# Tasks

## 1. 样式收窄

- [x] 1.1 删除 `.dshpa-dialog input` 宽泛规则，改为 `.dshpa-input`（文本框）与 `.dshpa-check`（复选框）两个类，验证 `test/client-css.test.mjs` 通过
- [x] 1.2 `.dshpa-check` 固定 14px、`flex:0 0 auto`、独立 margin，验证长警告文案下不再挤压
- [x] 1.3 警告段落复用 `.dshpa-alert`，勾选标签拆成短句，验证确认框结构为「标题 → 说明 → 警告 → 勾选 → 输入 → 按钮」

## 2. 语言跟随

- [x] 2.1 `client.js` 改为 `inject: ['slots', 'locale']`，用 `useSyncExternalStore(locale.subscribe, locale.getSnapshot)` 读取活动语言，验证切换语言后面板文案更新
- [x] 2.2 侧栏 `label` thunk 改为按 `getSnapshot().active` 取标题
- [x] 2.3 语言服务缺失或 `useSyncExternalStore` 不可用时回退 `navigator.language`，验证面板仍可渲染

## 3. 回归测试

- [x] 3.1 新增 `test/client-css.test.mjs`：断言不存在 `.dshpa-dialog input{`，且 `.dshpa-input`、`.dshpa-check` 均存在
- [x] 3.2 `node --test 'test/*.test.mjs'` 全部通过

## 4. 发布

- [x] 4.1 版本提升到 0.2.1，提交并推送 `main`
- [x] 4.2 打 tag `v0.2.1` 并创建 GitHub release，附截图问题说明
- [ ] 4.3 本地重组合后刷新页面，用真实归档会话确认对话框布局正常、语言随 DSH 切换
