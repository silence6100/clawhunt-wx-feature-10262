# Verifier 独立复核清单（REVIEW.md）

复核对象：`tests/cases/notifications.test.js`（14 条）、`tests/cases/advanced.test.js`（15 条）、`tests/cases/regression.test.js`（6 条），共 **35 条黑盒用例**。
复核方式：不引用 `solution/fixed` 任何代码，仅按 `instruction.md` 的 14 条行为与设置页契约逐条对照。

## 1. 行为 → 用例映射

| instruction 行为 | 对应用例 |
| --- | --- |
| 1 首屏加载与状态 | 通知 1「onShow 首屏」 |
| 2 tab 切换、重置分页、乱序保护 | 通知 2「切换 tab（order/price/system）」、通知 3「乱序响应保护」、扩展 3「切 tab 清空展开态」 |
| 3 触底分页/去重/到底停止 | 通知 4「触底分页」、扩展 3「加载 45 条后 39 组」 |
| 4 下拉刷新 | 通知 5「下拉刷新」 |
| 5 点击条目（未读/已读/四类跳转/回滚） | 通知 6「系统类」、通知 7「订单类」、通知 8「互动类」、通知 9「价格类」、扩展 4「组内未读更新」 |
| 6 全部已读（确认、按分类） | 通知 10「全部已读（全部）」、通知 11「全部已读（订单）」、扩展 6「订单 tab 红点 11」 |
| 7 空结果 | 通知 12「空结果」 |
| 8 失败与重试 | 通知 13「列表请求失败」、扩展 14「无缓存错误态 + onRetry」 |
| 9 轮询与退避（15s、指数退避、封顶、恢复、onHide 清理） | 通知 14「轮询定时器」、扩展 11「退避 30/60/120→恢复 15s」、扩展 12「onHide 停止 + 重进重置」 |
| 10 聚合折叠与展开 | 扩展 1「首屏 9 组与组字段」、扩展 2「展开/折叠切换」、扩展 3「分类与分页更新、39 组」、扩展 4「组内未读同步」 |
| 11 TabBar 红点汇总与清零 | 扩展 5「15→14→remove 清零」、扩展 6「订单 tab 红点 11」、扩展 4「点击后红点 14」 |
| 12 免打扰与静音时段（持久化、跨页生效） | 扩展 7「设置页开启→消息页 onShow 不显示红点→关闭恢复」、扩展 8「消息页 onToggleDnd 与设置页共享」、扩展 9「静音时段生效/非法时间/窗口外恢复」、扩展 10「静音期轮询静默」 |
| 13 离线缓存兜底与 onRetry | 扩展 13「缓存写入/失败兜底/onRetry 恢复」、扩展 14「无缓存错误态 + onRetry」、扩展 15「缓存按分类隔离」 |
| 14 既有页面不回归 | 回归 1（列表）、回归 2~3（详情）、回归 4~6（发布） |

## 2. 反例与判别力（每项能力至少一项回退变异）

- 首屏：断言 `page=1&pageSize=10&type=all`、时间倒序（`n_045,n_044,n_043`）、`total=45`、`unread=15`、`loading=false`。乱序：给首个列表请求注入 350ms 延迟后立即切到 `chat`，等慢响应落地后断言列表仍全是 `chat` 且 `total=20`——去掉序号保护的实现（M1）reward=0。
- 切 tab：断言重置 `page=1`、`total` 对应新分类（order 12 / price 5 / system 8）、请求参数 `type` 正确、不足一页置 `finished=true`；不重新加载（M2）失败。
- 分页：循环触底直到 45 条，断言 45 个不重复 id、`finished=true`、此后触底不再发请求；不检查 `finished`（M3）或翻页退化为重载第 1 页（M11）均失败。
- 点击：未读点击断言「本地 read=true、unread-1、仅 1 次 POST、服务端已标记、跳转 URL 正确」；已读点击断言「不再 POST、仍跳转」。四类映射各有独立用例：`order→/pages/order-detail/index?id=o_1012`、`chat→/pages/chat/index?id=c_28`、`price→/pages/detail/index?id=p_36`、`system→/pages/notice/index?id=s_39`。不调接口（M4）、不跳转（M5）、不减未读（M10）、缺 price 映射（M12）、chat 跳错页（M13）均失败。
- 全部已读：全部 tab 断言 `type=all`、未读 0、列表全已读、有 modal；订单 tab 断言 `type=order`、未读数=11（只清掉订单类 4 条未读，15-4=11）、其它分类未读保留（`n_015` 仍 false）。固定传 `all`（M6）失败；全部已读后不更新红点（M28）失败。
- 空结果：注入 `state.emptyNextList=1` 让下一次列表请求返回 `items=[], total=0`，断言 `items=[]、total=0、finished=true、error=''`；不置 `finished`（M14）失败。
- 失败：注入列表 500，断言 `error` 非空且 `loading=false`，随后下拉刷新成功并清空 `error`；不写 `error`（M8）失败。
- 定时器：受控记录器断言 onShow 后恰好 1 个且间隔 15000ms、onHide 后 0 个、再次 onShow 仍 1 个、onUnload 后 0 个；不清理（M7）失败。
- 聚合折叠：首屏断言 9 组、`price:p_36` 组 `count=2/unreadCount=1/latest=n_037/items=[n_037,n_036]/expanded=false`、首组 `system:s_45`；展开/折叠切换断言 `expandedKeys` 与 `expanded`；切 tab 断言清空 `expandedKeys`；加载 45 条断言 39 组及 `chat:c_28`（3 条）、`chat:c_20`（2 条）、`price:p_33`（3 条）；点击 `n_036` 后组 `unreadCount=0`。退化每组一条（M15）、组内未读恒 0（M16）、切换无效（M17）、切 tab 不清展开态（M18）均失败。
- 红点：首屏断言 `badge=15` 且最后一次红点操作为 `{op:'set',index:2,text:'15'}`；点击 `n_039` 后 `badge=14` 与 `set '14'`；全部已读后 `badge=0`、最后一次为 `remove`、且从未 `set '0'`；订单 tab 全部已读后 `badge=11`。免打扰不抑制（M19）、不调用 setTabBarBadge（M30）、全部已读不刷新红点（M28）均失败。
- 免打扰/静音：设置页 `onToggleDnd` 后断言 `notify_prefs.dnd=true`；消息页 `onHide`+`onShow` 后断言 `muted=true、badge=0、unread 仍为 15`、期间无 `set` 红点且有 `remove`；关闭后恢复 `badge=15`。消息页 `onToggleDnd` 与设置页双向共享同一存储。静音时段测试运行时按当前时间动态构造窗口（±30 分钟，跨零点由 `isQuietNow` 处理），断言 `muted=true/badge=0`；非法 `25:99` 触发 toast 且存储不变；窗口移开后恢复 `badge=15`。不跨页重读（M21）、只看 dnd 忽略静音时段（M20）、静音仍 set 红点（M19）均失败；静音期 tick 仍请求 `unread-count` 且不 set 红点（扩展 10）。
- 轮询退避：tick 由测试直接调用受控定时器回调；`state.failNextUnread=1` 注入失败，依次断言活跃定时器 30000→60000→120000，第 4 次失败仍 120000（封顶），成功一次恢复 15000 且 `pollFailures=0`；同时断言 `pollFailures/pollInterval`。不退避（M22）、无封顶（M23）、成功后不恢复（M24）均失败。`onHide` 后 0 个定时器，重进 `onShow` 重置 15000/0（扩展 12）。
- 离线缓存：页面 1 成功加载后断言 `notify_cache = {type:'all', items:10, total:45, unread:15}`；页面 2 在 `failNextList=1` 下 `onShow`，断言 `fromCache=true、error 非空、loading=false、items=10（n_045 开头）、total=45、unread=15、finished=false、groups=9、badge=15`；`onRetry()` 后断言 `fromCache=false、error=''` 且数据恢复。无缓存时断言 `fromCache=false、items=0` 且 `onRetry` 可成功。缓存分类隔离：先缓存 price（5 条），新实例 `all` 失败时断言不误用缓存（`fromCache=false、items=0`）。不兜底（M25）、`onRetry` 空实现（M26）、不校验分类（M27）、不写缓存（M29）均失败。
- 回归：列表首屏 10 条→12 条、到底停止、下拉刷新；详情 `g_001` 价格 `15.37`、缺 id 错误态且不发请求；发布页缺标题/非法价格不提交并提示，合法表单 `priceCents=1250`（12.5 元）提交入库并返回上一页。

## 3. 为什么不绑实现

- 只驱动 `instruction.md` 列出的公开契约（data 字段、事件名、wx 交互、存储键、HTTP 契约）。
- 不检查函数名、变量名、文件划分；不要求特定的 setData 写法（点路径、数组下标路径、整数组更新均可，harness 全部支持）；不要求使用 `utils/notify-prefs.js`（第二实现直接读写 `notify_prefs` 同样通过）。
- 未读点击后允许「本地先改 + 接口失败回滚」的任何写法；提示只要求存在（toast/modal 不限定文案），跳转只断言 URL；离线提示只断言 `error` 非空。
- 静音时段窗口由测试运行时动态生成，不假设实现使用特定取时方式；跨零点与空窗口规则已在 `instruction.md` 与 `utils/notify-prefs.js` 写明。
- 实证：`alternate/` 用对象表分组、内联偏好读写（不用工具模块）、`restartTimer` 管理定时器、整数组更新、`TARGETS` 表拼跳转，与参考解写法完全不同，reward=1（35/35）。

## 4. 反规避

- verifier 自带 `tests/harness/mock_server.js`（与工作区隔离）与 `wx` 桩（含存储与红点记录）；改工作区 `mocks/server.js` 不影响判分。
- 断言基于 mock 服务真实状态（未读标记、read-all 效果、发布入库）、wx 桩记录的真实 HTTP 请求次数/参数/请求体、受控定时器记录与本地存储内容，写死数据或绕过请求层无法通过。
- 断言 `setInterval` 调用与 `clearInterval` 清理，绕过轮询或泄漏定时器会被发现；断言 `setTabBarBadge` 的 index/text 与 `removeTabBarBadge`，伪造红点状态无效。
- 缓存测试用「新页面实例 + 真实 500」驱动，必须真实写入 `notify_cache` 才能通过。
- 回归用例覆盖既有列表/详情/发布三页，改坏既有页面会被发现。

## 5. 稳定性

- 用例串行运行、每个用例前重置 mock、wx 记录与本地存储；`afterEach` 等待 80ms 让在途 HTTP 落地，避免用例间状态串扰。
- mock 服务监听 `127.0.0.1:0` 随机端口，无固定端口冲突；时间相关用例（乱序 350ms/480ms 裕量；静音窗口 ±30 分钟）裕量充足，实测稳定。
- 全套 35 条用例参考解耗时约 3 秒，空提交约 47 秒（失败用例各自等待 3 秒超时），均远低于 verifier 240 秒超时。
