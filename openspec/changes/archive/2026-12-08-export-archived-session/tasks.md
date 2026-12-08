# Tasks

## 1. 客户端导出

- [x] 1.1 行内新增「导出」链接，导出期间禁用该行按钮
- [x] 1.2 fetch 导出路由（`includeDescendants=true`），把响应读成 blob 并触发下载，文件名取自 `Content-Disposition`
- [x] 1.3 成功提示（文件名 + 大小）；失败按 401 / 404 / 其他分类提示
- [x] 1.4 文案中英齐备；操作列宽度足够容纳「导出 · 还原」

## 2. 测试

- [x] 2.1 结构测试：导出 URL 含 `includeDescendants=true`、失败分支存在、确认框无新增警告
- [ ] 2.2 手动：真实导出一次，核对 ZIP 文件名与内容（日志 + 子会话 + media/files）

## 3. 文档与发布

- [x] 3.1 README 与 DETAIL 说明导出与"不替代回收站"
- [x] 3.2 版本提升到 0.10.0，提交并推送 `main`
- [x] 3.3 打 tag `v0.10.0` 并创建 GitHub release
- [ ] 3.4 本地重组合后刷新页面验证
