# Proposal

## Why

清单里的工作目录是一段等宽文本，看不出它可操作。用户想核对"这条会话的日志到底存在哪"时，只能手动复制路径再去终端拼。

DSH 的 Host 侧已经有 `desktopFiles` 服务（`open({ path, action: 'reveal' })`），会在宿主文件管理器里定位该路径。插件只需要把目录变成可点击，并处理"宿主没有桌面"的情况。

## What Changes

- 工作目录列改为可点击：点击在宿主文件管理器中打开该会话的日志目录。
- Host 新增 `action: 'reveal'`，目录由会话标识解析，拒绝客户端自带的路径。
- 宿主桌面不可用或打开失败时，回退为复制路径并在提示中说明，不影响删除/还原。
- 提示模型从"还原数量"泛化为多种结果（已还原、已打开、已复制、复制失败）。
- 版本发布为 v0.9.0。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `archived-session-purge`: 目录列可点击定位到宿主文件管理器，并提供复制回退。

## Impact

- 代码：`lib/route.js`（reveal 动作 + 5 秒超时）、`client.js`（目录按钮、剪贴板回退、提示模型）、`test/route.test.mjs`。
- 安全：只接受会话标识，目录由 Host 从已归档集合与磁盘扫描推导；不执行任意路径。
- 发布：v0.9.0。
