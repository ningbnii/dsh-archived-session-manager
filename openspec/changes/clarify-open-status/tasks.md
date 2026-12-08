# Tasks

## 1. 状态列收窄

- [x] 1.1 `client.js` 状态徽标改为两态（运行中 / 可删除），移除 `statusOpen` 文案，验证结构测试断言其不存在
- [x] 1.2 会话单元格为 open 会话追加一行次要提示「仍在一个界面中打开」，hover 显示后果，验证 `.dshpa-cell-hint` 存在

## 2. 文案与样式

- [x] 2.1 新增中英文案 `openHint` 与 `openHintTitle`，验证语言切换后文案正确
- [x] 2.2 新增 `.dshpa-cell-hint` 样式（11px、次要色、单行省略），验证长文本不撑破列宽
- [x] 2.3 确认框的「仍在一个标签页中打开」警告保持不变，验证其仍在渲染

## 3. 测试与文档

- [x] 3.1 `test/client-css.test.mjs` 断言：无 `statusOpen`、有 `dshpa-cell-hint`、徽标依据 `running`
- [x] 3.2 README 与 DETAIL 更新状态列说明与"仍被界面保留"的展示方式

## 4. 发布

- [x] 4.1 版本提升到 0.6.0，提交并推送 `main`
- [x] 4.2 打 tag `v0.6.0` 并创建 GitHub release
- [ ] 4.3 本地重组合后刷新页面，确认归档会话状态列显示「可删除」且行内出现保留提示
