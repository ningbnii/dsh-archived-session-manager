# Tasks

## 1. Host：去掉 open 门槛

- [x] 1.1 `lib/purge.js` 删除 `force` 与 `open` 拒绝分支，验证「打开的会话直接删除」用例通过
- [x] 1.2 删除 `SKIP.OPEN` 常量与相关注释，验证无引用残留
- [x] 1.3 打开的会话在删除前无条件 `settle`，验证调用顺序为 backup → settle → remove → 指针
- [x] 1.4 `lib/route.js` 不再读取 `body.force`，仍向 `purgeTargets` 注入 `settle`，验证旧请求带 `force` 也不报错

## 2. Client：移除强制勾选

- [x] 2.1 删除 `forceOpen` 状态、勾选框与 `forceLabel` 文案，验证确认框只剩提示段落
- [x] 2.2 `openWarning` 改写为"仍在一个标签页中打开，删除后可能报错"的信息提示，验证文案准确
- [x] 2.3 移除 `.dshpa-force` / `.dshpa-check` 样式，验证结构测试同步更新后通过

## 3. 测试与文档

- [x] 3.1 purge 测试改为：打开的会话直接删除、running 仍被拒、settle 先于删除
- [x] 3.2 route 测试改为：open 会话可删且 cancel 被调用、无 force 参数
- [x] 3.3 `test/client-css.test.mjs` 去掉复选框断言，保留"不得出现宽泛 input 选择器"与 `.dshpa-input`
- [x] 3.4 README 与 DETAIL 改为"归档即可删；打开状态只是信息"

## 4. 发布

- [x] 4.1 版本提升到 0.3.0，提交并推送 `main`
- [x] 4.2 打 tag `v0.3.0` 并创建 GitHub release，说明判定变化与代价
- [ ] 4.3 本地重组合后刷新页面，用那条归档会话确认可直接删除
