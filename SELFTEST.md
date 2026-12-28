# SELFTEST — 自测、变异测试与可复现性记录

本文件由 `selftest/mutation.py` 真实运行生成（同 `selftest/selftest_result.json`），未修改断言或预期。

## 运行环境

- 本地：Windows，Node v22.23.4（代码按 Node 20 编写；容器基础镜像 `node:20-alpine`），Python 3.13（仅用于自测脚本）
- 第三方依赖：0（Node 内置 `http`/`fs`/`path`/`node:test`/`node:assert`）
- 网络：仅本机回环随机端口
- 命令：`python selftest/mutation.py`（内部按「复制 `environment/workspace` → 参考解/变异/第二实现 → `WORKSPACE=<tmp> REWARD_FILE=<tmp> bash tests/test.sh`」执行）

## 自测矩阵（实测，33 行）

| # | 场景 | reward | 预期 | tests/pass/fail | 耗时 | 结论 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | E0 空提交（未实现骨架） | 0 | 0 | 35/6/29 | 47.3s | PASS |
| 2 | ORACLE 参考解 | 1 | 1 | 35/35/0 | 3.2s | PASS |
| 3 | M1 去掉乱序响应保护 | 0 | 0 | 35/34/1 | 3.3s | PASS |
| 4 | M2 切换 tab 不重新加载 | 0 | 0 | 35/27/8 | 17.8s | PASS |
| 5 | M3 触底不检查 finished | 0 | 0 | 35/34/1 | 3.2s | PASS |
| 6 | M4 点击未读不置已读不调接口 | 0 | 0 | 35/29/6 | 15.3s | PASS |
| 7 | M5 点击条目不跳转 | 0 | 0 | 35/31/4 | 3.1s | PASS |
| 8 | M6 全部已读固定传 all | 0 | 0 | 35/33/2 | 6.1s | PASS |
| 9 | M7 生命周期不清理定时器 | 0 | 0 | 35/33/2 | 3.2s | PASS |
| 10 | M8 失败不写 error 文案 | 0 | 0 | 35/32/3 | 9.0s | PASS |
| 11 | M9 下拉刷新不调用 stopPullDownRefresh | 0 | 0 | 35/34/1 | 6.2s | PASS |
| 12 | M10 点击未读未减未读数 | 0 | 0 | 35/30/5 | 9.0s | PASS |
| 13 | M11 触底翻页退化为重载第 1 页 | 0 | 0 | 35/32/3 | 9.2s | PASS |
| 14 | M12 价格类跳转映射缺失 | 0 | 0 | 35/34/1 | 3.3s | PASS |
| 15 | M13 互动类跳转错页 | 0 | 0 | 35/34/1 | 3.2s | PASS |
| 16 | M14 空结果不标记 finished | 0 | 0 | 35/34/1 | 6.3s | PASS |
| 17 | M15 聚合退化为每条一组 | 0 | 0 | 35/29/6 | 15.1s | PASS |
| 18 | M16 组内未读统计恒为 0 | 0 | 0 | 35/33/2 | 3.3s | PASS |
| 19 | M17 展开/折叠切换无效 | 0 | 0 | 35/34/1 | 3.2s | PASS |
| 20 | M18 切 tab 不清空展开态 | 0 | 0 | 35/34/1 | 3.2s | PASS |
| 21 | M19 免打扰不抑制红点 | 0 | 0 | 35/31/4 | 14.9s | PASS |
| 22 | M20 静音时段被忽略（只看 dnd） | 0 | 0 | 35/34/1 | 6.1s | PASS |
| 23 | M21 onShow 不重新读取偏好（不跨页） | 0 | 0 | 35/33/2 | 8.9s | PASS |
| 24 | M22 轮询失败不退避 | 0 | 0 | 35/33/2 | 9.0s | PASS |
| 25 | M23 退避无上限封顶 | 0 | 0 | 35/34/1 | 3.4s | PASS |
| 26 | M24 轮询成功后不恢复基础间隔 | 0 | 0 | 35/34/1 | 6.1s | PASS |
| 27 | M25 列表失败不使用离线缓存兜底 | 0 | 0 | 35/34/1 | 6.0s | PASS |
| 28 | M26 onRetry 不执行重试 | 0 | 0 | 35/33/2 | 9.0s | PASS |
| 29 | M27 缓存兜底不校验分类 | 0 | 0 | 35/34/1 | 3.2s | PASS |
| 30 | M28 全部已读后不更新红点 | 0 | 0 | 35/33/2 | 9.3s | PASS |
| 31 | M29 成功加载不写入离线缓存 | 0 | 0 | 35/33/2 | 3.3s | PASS |
| 32 | M30 红点不调用 setTabBarBadge | 0 | 0 | 35/33/2 | 3.3s | PASS |
| 33 | ALT 第二实现（独立写法） | 1 | 1 | 35/35/0 | 3.2s | PASS |

`ALL_OK=True`。

说明：空提交场景 6 条通过的是既有页面回归用例（列表/详情/发布，未改动的既有代码本身可过）；其余 29 条（14 条基础通知 + 15 条扩展）因骨架函数为空失败，合计约 47 秒。其余场景 3~18 秒。最慢场景仍远低于 verifier 的 240 秒超时。

## 复现命令

```bash
cd wx-feature-10262
python selftest/mutation.py
# 单独跑参考解：
cp -r environment/workspace /tmp/ws && WORKSPACE=/tmp/ws bash solution/solve.sh
WORKSPACE=/tmp/ws REWARD_FILE=/tmp/r.txt bash tests/test.sh
```

## 变异测试说明

每个变异在参考解上只回退一处，预期 reward=0；30 项全部命中（失败用例数 1~8 条不等），说明验收行为均有独立用例覆盖。

| 变异 | 回退内容 | 实测 reward | 失败用例数 |
| --- | --- | --- | --- |
| M1 | 去掉乱序响应保护 | 0 | 1 |
| M2 | 切换 tab 不重新加载 | 0 | 8 |
| M3 | 触底不检查 finished | 0 | 1 |
| M4 | 点击未读不置已读不调接口 | 0 | 6 |
| M5 | 点击条目不跳转 | 0 | 4 |
| M6 | 全部已读固定传 all | 0 | 2 |
| M7 | 生命周期不清理定时器 | 0 | 2 |
| M8 | 失败不写 error 文案 | 0 | 3 |
| M9 | 下拉刷新不调用 stopPullDownRefresh | 0 | 1 |
| M10 | 点击未读未减未读数 | 0 | 5 |
| M11 | 触底翻页退化为重载第 1 页 | 0 | 3 |
| M12 | 价格类跳转映射缺失 | 0 | 1 |
| M13 | 互动类跳转错页 | 0 | 1 |
| M14 | 空结果不标记 finished | 0 | 1 |
| M15 | 聚合退化为每条一组 | 0 | 6 |
| M16 | 组内未读统计恒为 0 | 0 | 2 |
| M17 | 展开/折叠切换无效 | 0 | 1 |
| M18 | 切 tab 不清空展开态 | 0 | 1 |
| M19 | 免打扰不抑制红点 | 0 | 4 |
| M20 | 静音时段被忽略（只看 dnd） | 0 | 1 |
| M21 | onShow 不重新读取偏好（不跨页） | 0 | 2 |
| M22 | 轮询失败不退避 | 0 | 2 |
| M23 | 退避无上限封顶 | 0 | 1 |
| M24 | 轮询成功后不恢复基础间隔 | 0 | 1 |
| M25 | 列表失败不使用离线缓存兜底 | 0 | 1 |
| M26 | onRetry 不执行重试 | 0 | 2 |
| M27 | 缓存兜底不校验分类 | 0 | 1 |
| M28 | 全部已读后不更新红点 | 0 | 2 |
| M29 | 成功加载不写入离线缓存 | 0 | 2 |
| M30 | 红点不调用 setTabBarBadge | 0 | 2 |

## 第二实现

`alternate/` 使用对象表分组（`table[key]` + `order` 数组）、内联偏好读写（不依赖 `utils/notify-prefs.js`，设置页直接读写 `notify_prefs`）、`restartTimer(ms, resetFailures)` 管理退避定时器、`token` 序号校验、整数组更新代替下标路径、`TARGETS` 映射表拼跳转 URL——与参考解写法完全不同，实测 reward=1（35/35）。

## 本单定制说明（困难档 vs 基础档）

- 种子数据在 45 条（order 12 / chat 20 / price 5 / system 8，未读 15）基础上，让 `chat` 的 `n_028~n_030` 共享 `c_28`、`n_020~n_021` 共享 `c_20`，`price` 的 `n_033~n_035` 共享 `p_33`、`n_036~n_037` 共享 `p_36`，形成 4 个聚合组（45 条 → 39 组）。
- 新增 `pages/notify-settings` 设置页与 `utils/notify-prefs.js` 偏好工具、`app.json` tabBar（消息 tab 下标 2）、mock 控制项 `state.failNextUnread`。
- 新增 `tests/cases/advanced.test.js` 15 条黑盒用例；原有 14 条基础用例保留（仅将轮询间隔断言改为 15000ms、互动跳转 refId 改为 `c_28` 以对齐分组种子）。
- 新增 16 项困难档变异（M15–M30），合计 30 项；verifier 用例 35 条，满足「25 条以上用例、逐能力回退变异 12 项以上」。

## 限制

- 本机无 Docker，未执行 `docker build`；Dockerfile 仅 `FROM node:20-alpine` + `COPY workspace` + `CMD sleep`；容器内路径 `/workspace` 与 verifier 默认一致。
- 判分以 `REWARD_FILE`（默认 `/logs/verifier/reward.txt`）内容为准：全部通过为 `1`，否则 `0`。
