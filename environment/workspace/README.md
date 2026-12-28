# 校园二手交易小程序（评测样例工程，合成数据）

原生小程序写法（Node 20 可直接运行页面逻辑），零第三方依赖。

## 目录

```
app.js / app.json / config.js / sitemap.json
utils/request.js          Promise 化请求封装（统一 baseUrl 与业务码校验）
utils/format.js           价格分/元换算
utils/validators.js       表单校验
utils/notify-prefs.js     通知偏好本地持久化（notify_prefs：免打扰/静音时段）
services/goods.js         商品接口封装（既有）
services/notifications.js 通知接口封装（占位，待实现）
pages/list               商品列表页（既有：分页/触底/下拉刷新）
pages/detail             商品详情页（既有）
pages/publish            商品发布页（既有：校验/提交/返回）
pages/messages           消息通知中心页（骨架，待实现；含困难档五项扩展）
pages/notify-settings    通知设置页（骨架，待实现：免打扰/静音时段）
mocks/server.js          本地 mock 后端
```

## 本地运行

```bash
node mocks/server.js                 # 监听 127.0.0.1:3000
node -e "require('./mocks/server.js')"  # 仅查看种子数据
```

`mocks/server.js` 种子数据：12 条合成商品、45 条合成通知（order 12 / chat 20 / price 5 / system 8，未读 15），其中 `chat` 的 `n_028~n_030` 共用会话 `c_28`、`n_020~n_021` 共用 `c_20`，`price` 的 `n_033~n_035` 共用商品 `p_33`、`n_036~n_037` 共用商品 `p_36`，用于聚合折叠。

测试控制项（仅自测用，评测时不要依赖工作区这份文件的改动）：`state.listDelays`、`state.failNextList`、`state.emptyNextList`、`state.failNextUnread`。

## 页面契约

见仓库根目录 `instruction.md`。消息页 `pages/messages/index.js` 与设置页 `pages/notify-settings/index.js` 的 `data` 字段、事件函数名已固定，请勿改名。

## 说明

本工程为 ClawHunt 任务 `#10262` 的原创合成题面，数据全部程序合成，不含真实用户消息、订单、AppID 或个人信息；MIT 许可。
