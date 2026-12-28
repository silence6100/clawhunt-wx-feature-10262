# 实现校园二手小程序「消息通知中心」页面（困难档）

## 背景

`/workspace` 是校园二手交易小程序工程（原生小程序写法，Node 20 可运行页面逻辑），已有列表页、详情页、发布页三个既有页面。
`pages/messages/index.js`（消息通知中心）与 `pages/notify-settings/index.js`（通知设置）目前只有空骨架（`data` 字段与事件函数名已定，函数体为空），`services/notifications.js` 也还是空占位。
后端已经提供通知接口（`mocks/server.js` 内置实现，45 条合成通知），需要你完成消息通知中心的全部功能（含困难档五项扩展能力），并保持既有列表页、详情页、发布页行为不变。

## 运行方式

```bash
node mocks/server.js     # 本地 mock 后端，默认 127.0.0.1:3000
```

页面是标准 CommonJS 模块，由全局 `Page({...})` 注册；自测时在 Node 中注入 `wx` 桩（`request` 直接打到 mock 服务、`showToast`/`showModal`/`navigateTo`/`stopPullDownRefresh`/`setTabBarBadge`/`removeTabBarBadge`/`getStorageSync`/`setStorageSync` 记录调用）并捕获 `Page` 定义即可。

### 接口约定（已实现于 `mocks/server.js`）

| 方法 | 路径 | 返回 |
| --- | --- | --- |
| GET | `/api/notifications?page=&pageSize=&type=all\|order\|chat\|price\|system` | `{ code:0, data:{ items, total, unread, page, pageSize } }`，`items` 按时间倒序，含 `id/type/title/body/refId/read/createdAt` |
| GET | `/api/notifications/unread-count` | `{ code:0, data:{ unread } }` |
| POST | `/api/notifications/:id/read` | `{ code:0, data:{ id, read:true, unread } }`（幂等） |
| POST | `/api/notifications/read-all` | body `{ type }`，`{ code:0, data:{ unread, updated } }`；`type` 为 `all` 或具体分类 |

种子数据：45 条通知（`order` 12 条、`chat` 20 条、`price` 5 条、`system` 8 条），未读 15 条（`i % 3 === 0` 的为未读；其中 `order` 4 条、`chat` 6 条、`price` 2 条、`system` 3 条）。
其中部分通知共享同一 `refId`（用于聚合折叠）：`chat` 的 `n_028/n_029/n_030` 同属会话 `c_28`，`n_020/n_021` 同属会话 `c_20`；`price` 的 `n_033/n_034/n_035` 同属商品 `p_33`，`n_036/n_037` 同属商品 `p_36`；其余 `refId` 唯一。

`mocks/server.js` 另有四个测试控制项（仅本地自测用，不要改动该文件）：`state.listDelays` 为接下来 N 次列表请求注入延迟（毫秒队列）、`state.failNextList` 让接下来 N 次列表请求返回 500、`state.emptyNextList` 让接下来 N 次列表请求返回空列表（`items: [], total: 0`）、`state.failNextUnread` 让接下来 N 次未读计数请求返回 500。

### 已提供的工具与页面配置

- `utils/notify-prefs.js`：通知偏好本地持久化工具（可直接复用，也可自行实现等价逻辑）：存储键 `notify_prefs`，值 `{ dnd, quietEnabled, quietStart, quietEnd }`（默认 `false/false/'22:00'/'08:00'`）；静音判定 `isMuted(prefs, now)`：`dnd` 为真，或 `quietEnabled` 为真且当前本地时间落在 `[quietStart, quietEnd)` 内（跨零点 `quietStart > quietEnd` 时覆盖 `[quietStart, 24:00) ∪ [00:00, quietEnd)`；`quietStart === quietEnd` 视为空窗口）。
- `app.json` 的 `tabBar` 有 3 个 tab：首页(0)、发布(1)、消息(2)，**消息页对应的 tab 下标为 2**。

## 需要实现的行为

### A. 通知中心基础能力

1. **首屏（onShow）**：以 `activeTab` 对应的类型请求第 1 页（`page=1`、`pageSize=10`、`type=<activeTab>`），展示 10 条，`total` 取接口值，`unread` 取接口返回的未读总数（也可另外调用 `unread-count`）；`loading` 在请求结束后复位为 `false`。
2. **tab 切换（onTabTap）**：页面共 5 个 tab：全部(`all`)/订单(`order`)/互动(`chat`)/价格(`price`)/系统(`system`)；`e.currentTarget.dataset.key` 为目标类型；切换后重置分页（`page=1`、清空旧列表、`finished=false`、`error=''`、清空 `expandedKeys`、`fromCache=false`）并请求该类型第 1 页。**旧请求的响应如果晚于新请求返回，必须丢弃，不得覆盖当前 tab 的列表与 total。**
3. **触底分页（onReachBottom）**：`loading` 或 `finished` 时忽略；否则请求下一页并**按 id 去重后追加**；当已加载数量达到 `total`（或返回条数不足 `pageSize`）时置 `finished=true`；`finished=true` 后触底不得再发请求。
4. **下拉刷新（onPullDownRefresh）**：重新请求第 1 页（并刷新未读数），完成后必须调用 `wx.stopPullDownRefresh()`。
5. **点击条目（onItemTap）**：`e.currentTarget.dataset` 含 `id` 与 `index`。
   - 若该条未读：立即把该条 `read` 置为 `true`、`unread` 减 1，并调用 `POST /api/notifications/:id/read`；接口失败则回滚为未读、`unread` 加 1 并提示。
   - 若该条已读：不要调用标记已读接口。
   - 无论是否未读，都要按类型跳转（四类映射）：
     - `order` → `wx.navigateTo('/pages/order-detail/index?id=' + refId)`
     - `chat` → `wx.navigateTo('/pages/chat/index?id=' + refId)`
     - `price` → `wx.navigateTo('/pages/detail/index?id=' + refId)`
     - `system` → `wx.navigateTo('/pages/notice/index?id=' + refId)`
6. **全部已读（markAllRead）**：先用 `wx.showModal` 二次确认（用户取消则什么都不做）；确认后调用 `POST /api/notifications/read-all`，body 为 `{ type: activeTab }`；成功后当前列表所有条目的 `read` 置为 `true`，`unread` 使用接口返回的全局未读数（`type` 不是 `all` 时只清当前分类，未读数按服务端返回更新）。
7. **空结果**：接口返回 `total` 为 0 时（例如 `mocks/server.js` 的 `state.emptyNextList` 模拟该分类暂无通知）`items=[]`、`finished=true`、`error=''`、`loading=false`。
8. **失败与重试**：列表请求失败时 `loading=false`、`error` 为非空文案（保留已加载数据；第 1 页失败且无可用缓存时见行为 13）；下拉刷新或再次 `onShow` 成功后清空 `error` 并正常展示。

### B. 困难档扩展能力（五项）

9. **轮询与退避（轮询定时器必须使用全局 `setInterval` / `clearInterval`）**
   - `onShow` 创建**有且仅有 1 个**未读数轮询定时器，基础间隔 `15000ms`，并把 `pollFailures` 置 0、`pollInterval` 置 15000；`onHide` 与 `onUnload` 必须清理；再次 `onShow` 不能叠加多个定时器。
   - 每次 tick 调用 `GET /api/notifications/unread-count`：
     - 成功：`pollFailures=0`，用返回的 `unread` 更新数据并刷新红点；若当前间隔不是 15000ms，则重建定时器恢复为 `15000ms`（`pollInterval=15000`）。
     - 失败：`pollFailures` 加 1，下一次间隔 = `min(15000 × 2^pollFailures, 120000)`（即连续失败 1/2/3/4… 次后依次为 30000、60000、120000、120000…），重建定时器并同步 `pollInterval`；失败期间不得改动 `unread`。
   - 退避计数只统计轮询 tick 的失败；`onShow`、下拉刷新里的未读刷新失败不计入。
10. **聚合折叠与展开**
    - 对当前已加载的 `items` 按 `key = type + ':' + refId` 聚合为 `groups`：组的顺序按该组第一条在 `items` 中首次出现的位置；组对象字段：`key`、`type`、`refId`、`latest`（组内第一条）、`count`（组内条数）、`unreadCount`（组内未读条数）、`expanded`（是否展开）、`items`（组内条目，保持列表顺序）。
    - `expandedKeys` 为已展开组的 key 数组，默认 `[]`；`onToggleGroup(e)`（`dataset.key`）切换该组展开/折叠，并同步更新 `groups[*].expanded`；展开/折叠不改变 `items`。
    - 列表数据变化（加载、分页、切 tab、点击已读、全部已读、缓存兜底）后 `groups` 必须同步重建；切 tab 清空 `expandedKeys`；单条组同样出现在 `groups` 中（`count=1`）。
11. **TabBar 未读红点汇总与清零**
    - 维护 `muted`（当前是否静音：`isMuted(prefs)`）与 `badge`（`muted ? 0 : unread`）。
    - 每次 `unread`/偏好变化后刷新红点：`badge > 0` 时调用 `wx.setTabBarBadge({ index: 2, text: String(badge) })`；`badge === 0` 时调用 `wx.removeTabBarBadge({ index: 2 })`（**不得**用 `setTabBarBadge` 写入 `'0'`）。
    - 触发时机至少包括：`onShow` 的未读刷新与首屏加载完成、点击未读、全部已读、轮询 tick 成功、偏好变化、缓存兜底完成。
12. **免打扰开关与静音时段（本地持久化、跨页生效）**
    - 偏好持久化在本地存储键 `notify_prefs`（结构见「已提供的工具」）。消息页 `data.prefs` 保存当前偏好、`data.muted` 保存静音状态。
    - 消息页 `onShow` **必须重新读取** `notify_prefs`（用户在设置页修改后返回消息页要立即生效），并按最新偏好刷新红点；消息页提供 `onToggleDnd()`：翻转 `dnd`、写回 `notify_prefs`、立即刷新 `muted`/红点。
    - 静音期间（`muted=true`）：`badge=0` 且不显示红点（调用 `removeTabBarBadge`），轮询 tick 仍正常请求并更新 `unread` 数据，但不得再 `setTabBarBadge`。
13. **离线缓存兜底与手动重试**
    - 列表第 1 页请求成功时，把快照写入本地存储键 `notify_cache`：`{ type, items, total, unread, cachedAt }`（`items` 为该次响应的第 1 页条目，`type` 为当前 `activeTab`）。
    - 第 1 页请求失败时：若 `notify_cache` 存在、其 `type` 与当前 `activeTab` 一致且 `items` 非空，则用缓存兜底：`items/total/unread` 取缓存值、`page=1`、`fromCache=true`、`error` 设为非空离线提示文案、`loading=false`、`finished` 按缓存计算（`items.length >= total || items.length < 10`），并重建 `groups` 与红点；否则走错误态（`fromCache=false`、`error` 非空）。
    - `onRetry()`：`loading` 为真时忽略；否则清空 `error`、刷新未读并重新请求第 1 页（成功后可清除 `fromCache` 与 `error`，并更新缓存）。列表失败且无缓存时也通过 `onRetry` 手动重试。
14. **不得回归**：列表页（分页、触底、下拉刷新）、详情页（按 id 加载、价格展示、缺 id 错误态）与发布页（标题/价格校验、价格元转分后 `POST /api/goods`、成功后返回上一页）保持原行为。

## 通知设置页（`pages/notify-settings/index.js`）

- `data` 字段：`dnd`、`quietEnabled`、`quietStart`、`quietEnd`（默认 `false/false/'22:00'/'08:00'`）。
- `onLoad()`：从 `notify_prefs` 读取偏好并写入 `data`。
- `onToggleDnd()`：翻转 `dnd` 并持久化；`onToggleQuiet()`：翻转 `quietEnabled` 并持久化；两者都要同步更新 `data`。
- `onTimeChange(e)`：`e.currentTarget.dataset.field` 为 `quietStart` 或 `quietEnd`，`e.detail.value` 为 `'HH:MM'`；合法则持久化并更新 `data`，非法（不匹配 `^([01]\d|2[0-3]):[0-5]\d$`）则 `wx.showToast` 提示且**不得写入存储**。
- 保存后立即生效：消息页再次 `onShow` 时按新偏好计算 `muted`/红点（跨页生效）。

## 对外契约（评测脚本会按此驱动页面，请不要改名）

- 页面路径：`pages/messages/index.js`、`pages/notify-settings/index.js`（可自行新增/修改 `services/`、`utils/` 下文件）。
- 消息页 `data` 字段：`tabs`、`activeTab`、`items`、`page`、`total`、`unread`、`loading`、`finished`、`error`、`groups`、`expandedKeys`、`prefs`、`muted`、`badge`、`pollFailures`、`pollInterval`、`fromCache`。
- 消息页事件/方法名：`onShow`、`onHide`、`onUnload`、`onTabTap(e)`（`dataset.key`）、`onReachBottom`、`onPullDownRefresh`、`onItemTap(e)`（`dataset.id` / `dataset.index`）、`markAllRead`、`onToggleGroup(e)`（`dataset.key`）、`onRetry()`、`onToggleDnd()`。
- 设置页 `data` 字段与事件名见上一节。
- 列表数据通过 `utils/request.js` 发出真实 HTTP 请求（不要写死数据、不要绕过请求层）。
- 轮询定时器必须使用全局 `setInterval` / `clearInterval`；本地存储使用 `wx.getStorageSync` / `wx.setStorageSync`（键名 `notify_prefs`、`notify_cache`）。

## 约束

- Node 20（容器 `node:20-alpine`），**零第三方 npm 依赖**，不访问外网；不得修改 `mocks/server.js`，不得修改既有列表页、详情页、发布页的行为。
- 允许使用 `setData` 的点路径或数组下标路径（如 `'items[1].read'`）写法，亦可整数组更新。

## 交付要求

- 完成的 `pages/messages/index.js`、`pages/notify-settings/index.js` 与 `services/notifications.js`（其余可改动文件一并交付）。
- 简短说明：实现了哪些功能、如何自测。

## 评分

- 全部行为用例通过记 1 分，任一失败记 0 分（黑盒断言：页面 `data`、`wx.*` 桩调用、本地存储、mock 服务状态；不检查内部函数名与代码写法）。
