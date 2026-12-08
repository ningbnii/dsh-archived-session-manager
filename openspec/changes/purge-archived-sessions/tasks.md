# Tasks

## 1. Bundle 骨架与清单

- [x] 1.1 建立包骨架（`package.json` 声明 `dsh.bundle.patch`、`dsh.client`、`exports`、`files`、`engines.dsh`），验证 `node --check` 对 Host 与 Client 入口均通过
- [x] 1.2 编写 `cordis.patch.yml` 插入一行 Host 服务，验证 `dsh --profile web --dump-config` 出现 `- id: purge-archived`
- [x] 1.3 补齐展示资源：`locale/en.json` 与 `locale/zh.json` 的 `meta.title`/`meta.description`、`docs/DETAIL.md`、`icon.svg`

## 2. 存储层

- [x] 2.1 实现 `workspace.json` 只读读取器（容错缺失表、拒绝损坏文件），由 `test/store.test.mjs` 覆盖
- [x] 2.2 归档/置顶/成员变更改走 `unarchiveSession`、`unpinSession`、实体 `detachSession`，由 `test/route.test.mjs` 的 purge 用例断言三处调用与成员清空
- [x] 2.3 实现删除前的 `workspace.json` 一次性备份，由 route 测试断言备份文件存在且内容为改动前状态

## 3. 目标解析与只读预览

- [x] 3.1 实现按标识全盘扫描 `sessions/*/session-<id>`，由 `test/scan.test.mjs` 覆盖跨 slug 命中与目录外文件
- [x] 3.2 实现目录体积统计与存活判定（活动 Agent），由 scan 与 route 测试覆盖
- [x] 3.3 实现 `preview`，返回归档清单、悬空标识与总字节数，由 route 测试断言字段与不改动 store
- [x] 3.4 预览用例覆盖空归档、悬空混合、损坏 store 三种情形

## 4. 删除服务与护栏

- [x] 4.1 实现单会话删除（先删日志目录，再清成员/归档/置顶），由 purge 测试断言调用顺序
- [x] 4.2 实现投影缓存清理（单会话文件与共享表项），由 route 测试断言文件与表项均消失
- [x] 4.3 实现拒绝规则：未归档、运行中、当前会话，逐条返回原因码且不改动磁盘
- [x] 4.4 实现批处理幂等，第二次执行返回空 `removed` 且不报错
- [x] 4.5 实现悬空标识清理与独立计数
- [x] 4.6 实现单条失败隔离：`fs-error` 跳过其余目标继续
- [x] 4.7 断言附件目录在删除前后内容一致

## 5. Web 面板

- [x] 5.1 注册 `sidebar.panellist` 入口与 `main` 面板页，由 Client `Slots.listSubTree` 观察到 `purge-archived` 处于 active
- [ ] 5.2 面板展示归档清单（标识、目录、大小、状态）与合计占用，并核对与 `preview` 返回值一致
- [ ] 5.3 二次确认弹窗（数量 + 释放空间 + 输入 DELETE），验证取消后结果不变
- [ ] 5.4 执行与结果反馈（已删除数量、释放字节、跳过原因、告警）
- [ ] 5.5 执行后列表刷新，验证被删会话从面板与侧栏同时消失

## 6. 安装与端到端验收

- [x] 6.1 通过 `plugin_manager` 安装 bundle 到 `web` profile，返回 `application: applied`、无 warnings
- [ ] 6.2 端到端：造 3 个归档会话 → 预览 3 条 → 一键清除 → 目录、归档标识、成员、缓存四处无残留
- [ ] 6.3 端到端反例：运行中、未归档、当前会话分别被拒且磁盘未变
- [ ] 6.4 重启 `dsh web` 后归档区为空、无悬空 id、`workspace.json` 合法
- [ ] 6.5 卸载 bundle 验证恢复安装前行为
