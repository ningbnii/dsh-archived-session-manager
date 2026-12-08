# Tasks

## 1. 移除展示

- [x] 1.1 `client.js` 删除 `openHint` / `openHintTitle` / `openWarning` 文案与行内提示，验证结构测试断言三者均不存在
- [x] 1.2 删除确认框里的保留警告与 `openCount` / `confirmingRows` 计算，验证确认框只含体积与确认输入
- [x] 1.3 保留 `preview.open` 字段与 `settle` 路径，验证 route 测试仍然通过

## 2. 测试与文档

- [x] 2.1 `test/client-css.test.mjs` 断言：无 `dshpa-cell-hint`、无 `openHint`、无 `openWarning`
- [x] 2.2 README 与 DETAIL 删除提示描述，并在限制章节保留"删除仍被界面显示的会话可能使该界面报错"

## 3. 发布

- [x] 3.1 版本提升到 0.7.0，提交并推送 `main`
- [x] 3.2 打 tag `v0.7.0` 并创建 GitHub release
- [ ] 3.3 本地重组合后刷新页面，确认行内提示与确认框警告均已消失
