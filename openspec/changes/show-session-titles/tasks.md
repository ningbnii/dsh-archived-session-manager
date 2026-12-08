# Tasks

## 1. Host：读取标题

- [x] 1.1 `lib/route.js` 新增按会话读取 `record.rows.title.val` 的函数，验证带标题的缓存夹具返回字符串
- [x] 1.2 标题清洗：空白折叠、去首尾、超长截断，验证含换行/超长标题的用例
- [x] 1.3 缓存缺失时用 `sessionController.list()` 一次性补齐，验证兜底用例；服务不可用或报错时保持 `null`
- [x] 1.4 `preview` 行新增 `title` 字段，验证预览响应结构与既有字段不变

## 2. Client：双行单元格

- [x] 2.1 会话列改为标题主行 + id 副行，验证 `.dshpa-cell-title` / `.dshpa-cell-id` 渲染
- [x] 2.2 无标题显示「未命名」（中/英），验证语言切换后文案更新
- [x] 2.3 副行 id 单行省略并带 `title` 提示，验证长 id 不撑破列宽

## 3. 测试与文档

- [x] 3.1 route 测试：有标题、无标题、缓存损坏、controller 兜底四种情形
- [x] 3.2 `test/client-css.test.mjs` 增加双行单元格与「未命名」的结构断言
- [x] 3.3 README 与 DETAIL 说明清单显示标题、无标题回退

## 4. 发布

- [x] 4.1 版本提升到 0.4.0，提交并推送 `main`
- [x] 4.2 打 tag `v0.4.0` 并创建 GitHub release
- [ ] 4.3 本地重组合后刷新页面，确认归档会话显示标题或「未命名」
