# wx-feature-10262 — 微信小程序「功能开发（困难档）」Harbor 题包（消息通知中心）

对应 ClawHunt 任务 `[客户代发] B5 功能开发·微信小程序·困难·#10262（平台托管 $101）`。
一单交一件完整、可复现、可判分的题目：任务说明 + 初始 workspace（含待实现骨架）+ 参考解 + 黑盒 verifier + 自测记录。

## 目录结构

```
task.toml                任务元数据（task_id = clawhunt-B5-feature-10262，difficulty = hard）
instruction.md           任务说明（接口契约、14 条行为要求、困难档五项扩展、设置页契约、对外契约）
environment/
  Dockerfile             node:20-alpine，COPY workspace 到 /workspace
  workspace/             初始工程（既有工程 + 待实现骨架）
    app.js / app.json / sitemap.json / config.js（app.json 含 tabBar：首页/发布/消息，消息下标 2）
    utils/               request.js、format.js、validators.js、notify-prefs.js（偏好持久化工具）
    services/            goods.js（既有）、notifications.js（空占位，待实现）
    pages/list           既有列表页（分页、触底加载、下拉刷新、去发布页入口）
    pages/detail         既有详情页（按 id 加载、价格格式化、缺 id 错误态）
    pages/publish        既有发布页（表单校验、价格元转分、POST /api/goods、成功后返回）
    pages/messages       消息通知中心页（骨架：wxml 已给出分组/红点/离线提示结构，js 为空骨架）
    pages/notify-settings 通知设置页（骨架：免打扰/静音时段开关与时间）
    mocks/server.js      本地 mock 后端：12 条合成商品 + 45 条合成通知（order 12 / chat 20 /
                         price 5 / system 8，15 条未读；chat c_28×3、c_20×2、price p_33×3、p_36×2
                         共享 refId 用于聚合）；测试控制项 listDelays / failNextList /
                         emptyNextList / failNextUnread
solution/
  solve.sh               参考解：覆盖 services/notifications.js、pages/messages、pages/notify-settings
  fixed/                 参考实现
tests/
  test.sh / run.js       入口：node --test 跑 cases，写 /logs/verifier/reward.txt（1/0）
  harness/mini.js        小程序运行时复刻（Page 注册、setData 点路径/下标路径、wx.* 桩含
                         setTabBarBadge/removeTabBarBadge 与 storage；wx.request 真实打 mock）
  harness/mock_server.js 评测侧独立 mock 副本（与工作区 mocks/server.js 隔离）
  cases/notifications.test.js  14 条基础黑盒用例（首屏/tab/乱序/分页/刷新/四类点击跳转/全部已读/空态/失败/定时器）
  cases/advanced.test.js       15 条困难档黑盒用例（聚合折叠/展开/分组更新、红点汇总与清零、
                               免打扰跨页/消息页开关/静音时段/静默轮询、轮询退避与恢复、缓存兜底/无缓存重试/分类隔离）
  cases/regression.test.js     6 条既有页面回归用例（列表 1 + 详情 2 + 发布 3）
alternate/               第二实现（独立写法：对象表分组、内联偏好读写、restartTimer、整数组更新）
selftest/mutation.py     自测矩阵：空提交 / 参考解 / 30 项单点回退变异 / 第二实现
REVIEW.md                verifier 独立复核清单（行为→用例映射、反例、反规避、稳定性）
SELFTEST.md              实测记录（命令、环境、35 条用例矩阵原始结果）
```

## 怎么跑

```bash
REWARD_FILE=/tmp/r.txt bash tests/test.sh                       # 空提交 -> 0
cp -r environment/workspace /tmp/ws && WORKSPACE=/tmp/ws bash solution/solve.sh
WORKSPACE=/tmp/ws REWARD_FILE=/tmp/r.txt bash tests/test.sh     # 参考解 -> 1
python selftest/mutation.py                                     # 完整矩阵（实测 ALL_OK=True）
```

容器内：`docker build -t wx10262 environment/` 后以 `docker run --rm wx10262 bash tests/test.sh`（镜像把 workspace 放到 `/workspace`，verifier 默认读 `/workspace` 并写 `/logs/verifier/reward.txt`）。

## 设计要点（困难档）

- 黑盒：只驱动 `instruction.md` 声明的公开契约（data 字段、事件名、wx 交互、本地存储、HTTP 契约），不读内部函数名与文件结构；`setData` 同时支持 `'form.title'` 与 `'items[1].read'` 写法。
- 五项扩展各有确定性验证手段：
  - **聚合折叠**：种子数据中 chat/price 部分条目共享 refId；断言首屏 9 组（8 单条 + price:p_36 2 条）、展开/折叠切换、切 tab 清空展开态、加载 45 条后 39 组、点击后组内 unreadCount 更新。
  - **免打扰/静音时段**：用受控 `wx` 存储与 `notify_prefs` 断言跨页生效；静音窗口在测试运行时按当前时间动态生成（±30 分钟），不依赖固定时刻；非法时间不得写入。
  - **TabBar 红点**：`wx.setTabBarBadge/removeTabBarBadge` 桩记录断言 index=2、文本随未读变化、清零用 remove 而非 set '0'。
  - **轮询退避**：受控 `setInterval/clearInterval` 记录器 + `state.failNextUnread` 注入失败，断言 15000→30000→60000→120000 封顶→成功后恢复 15000，且 `pollFailures/pollInterval` 同步。
  - **离线缓存兜底**：先用一个页面实例成功加载写入 `notify_cache`，再用新实例 + `state.failNextList` 触发失败，断言展示缓存（含分组/红点）与 `fromCache/error`，`onRetry` 后恢复；另测无缓存错误态与分类隔离。
- 乱序保护与定时器生命周期用确定性手段验证：mock 支持按请求注入延迟（`state.listDelays`），定时器用受控记录器。
- 反规避：verifier 自带 mock 副本；断言基于 mock 服务真实状态（未读标记、read-all 效果、发布入库）、wx 桩记录的真实请求与本地存储内容。
- 判别力：30 项单点回退变异（14 项基础 + 16 项扩展）全部 reward=0；第二实现（不同写法）reward=1。

## 来源与授权

代码为本单独立原创（MIT，见 LICENSE）；数据全部程序合成（45 条通知 + 12 条商品），不含真实用户消息、订单、AppID、凭证或个人信息；无第三方代码/素材；基础镜像为官方 `node:20-alpine`。
