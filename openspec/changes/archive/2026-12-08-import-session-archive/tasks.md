# Tasks

## 1. ZIP 读取

- [x] 1.1 `lib/zip.js`：定位 EOCD、读中央目录、支持 stored 与 deflate，拒绝加密与 zip64
- [x] 1.2 条目名归一化校验：绝对路径、`..`、反斜杠逃逸一律拒绝
- [x] 1.3 解压字节上限与条目数上限，防压缩炸弹
- [x] 1.4 单测：自造 stored/deflate 包、损坏数据、越界条目

## 2. 校验与建会话

- [x] 2.1 解析根日志 header 与事件，事件上限 20 万条，损坏给行号
- [x] 2.2 版本由 `sessionData.create` 判定；id 已存在则以 `sessionPersistence.stat` 判定并拒绝
- [x] 2.3 `sessionData.create` → `agents.createFromData` → `dispose` → `attachSession`
- [x] 2.4 附件：`saveImage` 写回并比对返回 id；文件类附件不支持时记警告
- [x] 2.5 子会话：只统计数量并在结果中报告
- [x] 2.6 单测：调用顺序、版本拒绝、id 冲突、附件不符、事件损坏、attach 失败

## 3. 路由与面板

- [x] 3.1 新增独立流式路由 `POST /api/purge-archived/import`，上限 512 MiB，一次一个
- [x] 3.2 面板「导入」入口：文件选择、上传中禁用、结果与警告展示、成功后刷新清单
- [x] 3.3 文案中英齐备

## 4. 验证与发布

- [x] 4.1 用真实导出的 ZIP 在本机导入，侧栏立即出现（用户确认）
- [x] 4.2 README 与 DETAIL 说明导入的边界（版本一致、不导子会话、不覆盖）
- [x] 4.3 版本 0.12.0、提交、tag、release、重组合
