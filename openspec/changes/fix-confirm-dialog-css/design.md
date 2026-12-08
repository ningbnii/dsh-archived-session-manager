# Design

## Context

见 `proposal.md`。相关事实：

- `client.js` 的样式以单个字符串注入，选择器全局生效；`.dshpa-dialog input`（`0,1,1`）与 `.dshpa-force input`（`0,1,1`）同特异度，后者先定义，因此 `width:100%` 覆盖了复选框。
- DSH Client `locale` 服务提供 `getSnapshot()`（uSES 安全、带 revision）与 `subscribe(fn)`，`snapshot.active` 是当前语言 id。
- 面板通过 `slots.register` 注册，组件可以接收 props；`apply(ctx)` 可 `inject: ['slots', 'locale']`。

## Goals / Non-Goals

**Goals:**

- 对话框布局在任意语言、任意文案长度下都保持列布局，不溢出、不挤压。
- 界面语言与 DSH 保持一致，切换语言立即生效。
- 用一条成本极低的测试锁住"输入框样式不得按元素类型命中"这个回归点。

**Non-Goals:**

- 不引入样式框架、不替换为 CSS Modules（客户端打包形态不支持）。
- 不为除中英文外的语言提供本地面典（回退英文，属 DSH 的通用行为）。
- 不改动 Host 路由、删除算法与既有三态判定。

## Decisions

### D15 选择器按控件类型收窄，并给每个控件一个类名

- 选择：`.dshpa-input`（文本框）、`.dshpa-check`（复选框）各自持有尺寸与外观；删除 `.dshpa-dialog input` 这条宽泛规则。
- 备选：只把选择器改成 `.dshpa-dialog input[type="text"]`——能修好，但下一个控件（select、textarea）仍会踩同一条规则。
- 理由：类名把"控件语义"和"元素类型"解耦，README 里也能指着类名说明样式归属。

### D16 文案跟随 DSH 活动语言，用 uSES 订阅

- 选择：`apply` 里取 `ctx.locale`，注册一个包装组件：
  ```js
  const snapshot = useSyncExternalStore(locale.subscribe, locale.getSnapshot)
  h(Panel, { active: snapshot.active })
  ```
  `Panel` 内部用它选字典；侧栏 `label` 是 thunk，每次投影时读一次 `getSnapshot()`。
- 备选：`locale.bind(ns)` + `register(ns, locale, dict)`——更"官方"，但要求注册时给出全部语言，且当前面板的字符串没有类型命名空间，收益低于改动面。
- 回退：`locale` 服务缺失（例如没有注入成功）时退回 `navigator.language`，保证面板仍可用。

### D17 提示与勾选拆开

- 选择：警告用 `.dshpa-alert` 段落，勾选标签只写一句短文案。
- 理由：长句塞进 label 会随宽度换行成"砖墙"，截图中那句英文有 20 多个词；拆开后警告可以自然换行，勾选标签只有一行。

### D18 用结构测试锁回归

- 选择：`test/client-css.test.mjs` 读 `client.js`，断言不存在 `.dshpa-dialog input{` 这一宽泛选择器，且 `.dshpa-input` / `.dshpa-check` 都出现。
- 备选：jsdom 快照测试——需要新增依赖，成本不成比例；这条断言直接对应本次故障根因。

## Risks / Trade-offs

- [结构测试绑定实现文本，重命名类名会让测试失败] → 断言写的是"不得出现宽泛选择器 + 两个类名存在"，改动类名时测试会明确提示同步更新，符合预期。
- [非中英文 DSH 语言下仍显示英文] → 与 DSH 自身的回退链一致；后续可按需加语言包。
- [`useSyncExternalStore` 在旧 React 不存在] → 浏览器模块由 DSH 提供 React 18+；缺失时组件会抛错，需在包装组件里做 `typeof React.useSyncExternalStore === 'function'` 判断并退回一次性快照。
- [语言切换导致重渲染丢失选中的会话] → 选中集合在 `Panel` 状态里，包装组件只传 `active`，组件身份不变，状态保留。

## Migration Plan

1. 升级到 0.2.1；link 安装的本地目录，重新组合后生效，页面刷新可见。
2. 无需数据迁移。
3. 回滚：`git checkout v0.2.0` 后重装。

## Open Questions

（无。）
