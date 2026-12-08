# Design

## Context

见 `proposal.md`。已核对：

- `dsh-session-title` 把标题写成 log-only 的 `session/title` 事件（最后一次生效），投影 `title: string | null`。
- 投影缓存按会话落盘：`storages/session_projcache/sessions/<id>.json`，`record.rows.title.val` 即标题字符串（实测本机样本：`开发dsh清除归档会话插件`）。
- 该字段可为 `null`：标题在首个可用 prompt 之后才生成，早期失败的会话可能没有（截图那条 `session-58bfc521…` 就是 `null`）。
- DSH 侧栏对空标题显示本地化「未命名」（`session.untitled`），插件应保持一致。

## Goals / Non-Goals

**Goals:**

- 归档清单按标题可读，且与 DSH 侧栏一致。
- 取标题失败绝不阻塞预览或删除。
- 保留 id 作为核对手段。

**Non-Goals:**

- 不做标题搜索/排序。
- 不触发标题生成（不调用 `sessionTitle.refresh`，那会唤醒已归档会话）。
- 不读取会话日志正文。

## Decisions

### D22 标题来自投影缓存，按会话读取

- 选择：读 `<projcacheDir>/<id>.json` → `record.rows.title.val`；非字符串或空白即视为 `null`。
- 理由：缓存就是 DSH 列表用的同一份数据，成本是一次小文件读；不需要 zstd 解压、不需要激活 Agent。
- 备选：解析会话日志里的 `session/title` 事件——最权威，但需要解压整份日志（大会话可达数百 MB），不划算。

### D23 缓存未命中时用 `sessionController.list()` 补一次

- 选择：收集标题为 `null` 的 id；若 `sessionController` 可用，调用一次 `list()`，用 `summary.projections.values.title` 填充。
- 理由：冷会话的 summary 同样读缓存，但 `list()` 覆盖缓存文件缺失而索引仍有的情况；一次调用覆盖全部缺失项，避免 N 次重试。
- 约束：`list()` 会扫全部会话；只在有缺失时调用，且失败时忽略（保持 `null`）。
- 备选：不做兜底——更简单，但缓存被清理后标题会莫名消失。

### D24 双行单元格：标题主、id 副

- 选择：主行标题（`未命名` 回退），副行 id（12px 等宽、`text-overflow:ellipsis`、`title` 属性给完整值）。
- 理由：删除不可逆，用户既要用名称辨认，也要能核对 id；两行比"标题 + hover 提示"更直接。
- 备选：只显示标题——更清爽，但 id 消失后无法与日志/其他工具对上。

## Risks / Trade-offs

- [缓存里的标题可能短暂过期] → 只在用户点预览时读取；过期即旧标题，不影响删除正确性。
- [`sessionController.list()` 在大仓库上偏慢] → 仅缓存缺失时调用一次；用户点击触发的预览可接受。
- [标题含换行或超长] → 单行省略号 + `title` 属性；渲染前把空白折叠为单空格并截断到 120 字符。
- [`未命名` 与侧栏文案不一致] → 使用同一语义的中/英文案，跟随 `ctx.locale`。

## Migration Plan

1. 升级到 0.4.0；重组合后刷新页面。
2. 无需数据迁移。
3. 回滚：`git checkout v0.3.0` 后重装。

## Open Questions

（无。）
