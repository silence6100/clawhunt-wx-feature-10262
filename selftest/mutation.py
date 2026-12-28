# -*- coding: utf-8 -*-
"""自测：空提交 / 参考解 / 逐项回退变异 / 第二实现，输出 reward 对照表。"""
import json, os, shutil, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.join(ROOT, "environment", "workspace")
SOLVE = os.path.join(ROOT, "solution", "solve.sh")
TEST = os.path.join(ROOT, "tests", "test.sh")
TMP = tempfile.mkdtemp(prefix="wxhard_")

def run_suite(workspace):
    rf = os.path.join(TMP, "reward.txt")
    if os.path.exists(rf):
        os.remove(rf)
    env = dict(os.environ, WORKSPACE=workspace, REWARD_FILE=rf)
    t0 = time.time()
    p = subprocess.run(["bash", TEST], env=env, capture_output=True, text=True)
    dt = round(time.time() - t0, 1)
    reward = int(open(rf).read().strip()) if os.path.exists(rf) else None
    out = p.stdout + p.stderr
    m = {}
    for l in out.splitlines():
        ls = l.strip()
        if ls.startswith("ℹ tests"): m["tests"] = int(ls.split()[-1])
        if ls.startswith("ℹ pass"): m["pass"] = int(ls.split()[-1])
        if ls.startswith("ℹ fail"): m["fail"] = int(ls.split()[-1])
    return reward, dt, m, out

def fresh_copy(name):
    d = os.path.join(TMP, name)
    shutil.copytree(WS, d)
    return d

def apply_solution(d):
    subprocess.run(["bash", SOLVE], env=dict(os.environ, WORKSPACE=d), check=True, capture_output=True)

M = "pages/messages/index.js"
MUTANTS = [
    # ---------- 基础能力（通知中心骨架） ----------
    ("M1 去掉乱序响应保护", M,
     "        if (seq !== this.__seq) return; // 过期响应直接丢弃\n", ""),
    ("M2 切换 tab 不重新加载", M,
     "    this.setData({ activeTab: key, items: [], page: 1, total: 0, finished: false, error: '', expandedKeys: [], fromCache: false });\n    this.rebuildGroups();\n    this.loadPage(1);",
     "    this.setData({ activeTab: key, items: [], page: 1, total: 0, finished: false, error: '', expandedKeys: [], fromCache: false });"),
    ("M3 触底不检查 finished", M,
     "    if (this.data.loading || this.data.finished) return;\n    this.loadPage(this.data.page + 1);",
     "    if (this.data.loading) return;\n    this.loadPage(this.data.page + 1);"),
    ("M4 点击未读不置已读不调接口", M, "    if (!item.read) {", "    if (false) {"),
    ("M5 点击条目不跳转", M,
     "    if (build) wx.navigateTo({ url: build(item.refId) });", ""),
    ("M6 全部已读固定传 all", M, "        markAllRead(type)", "        markAllRead('all')"),
    ("M7 生命周期不清理定时器", M,
     "  onHide() {\n    this.stopPolling();\n  },\n\n  onUnload() {\n    this.stopPolling();\n  },",
     "  onHide() {},\n\n  onUnload() {},"),
    ("M8 失败不写 error 文案", M,
     "        this.setData({ loading: false, error: message, fromCache: false });",
     "        this.setData({ loading: false, fromCache: false });"),
    ("M9 下拉刷新不调用 stopPullDownRefresh", M,
     "    this.loadPage(1).then(() => {\n      wx.stopPullDownRefresh();\n    });", "    this.loadPage(1);"),
    ("M10 点击未读未减未读数", M,
     "unread: Math.max(0, this.data.unread - 1)", "unread: this.data.unread"),
    ("M11 触底翻页退化为重载第 1 页", M,
     "    this.loadPage(this.data.page + 1);", "    this.loadPage(1);"),
    ("M12 价格类跳转映射缺失", M,
     "  price: (refId) => '/pages/detail/index?id=' + refId\n", ""),
    ("M13 互动类跳转错页", M,
     "  chat: (refId) => '/pages/chat/index?id=' + refId,",
     "  chat: (refId) => '/pages/detail/index?id=' + refId,"),
    ("M14 空结果不标记 finished", M,
     "finished: merged.length >= total || incoming.length < PAGE_SIZE",
     "finished: merged.length >= total && total > 0"),
    # ---------- 困难档扩展能力 ----------
    ("M15 聚合退化为每条一组", M,
     "      const key = it.type + ':' + it.refId;", "      const key = it.id;"),
    ("M16 组内未读统计恒为 0", M,
     "      if (!it.read) g.unreadCount += 1;", ""),
    ("M17 展开/折叠切换无效", M,
     "    this.setData({ expandedKeys: next });\n    this.rebuildGroups();",
     "    this.rebuildGroups();"),
    ("M18 切 tab 不清空展开态", M,
     "error: '', expandedKeys: [], fromCache: false });", "error: '', fromCache: false });"),
    ("M19 免打扰不抑制红点", M,
     "    const badge = muted ? 0 : unread;", "    const badge = unread;"),
    ("M20 静音时段被忽略（只看 dnd）", M,
     "    const muted = prefsUtil.isMuted(prefs);", "    const muted = !!prefs.dnd;"),
    ("M21 onShow 不重新读取偏好（不跨页）", M,
     "    this.__prefs = prefsUtil.loadPrefs();",
     "    this.__prefs = this.__prefs || prefsUtil.loadPrefs();"),
    ("M22 轮询失败不退避", M,
     "        this.setData({ pollFailures: this.__pollFailures });\n        this.schedulePoll(next);",
     "        this.setData({ pollFailures: this.__pollFailures });"),
    ("M23 退避无上限封顶", M,
     "        const next = Math.min(BASE_POLL_MS * Math.pow(2, this.__pollFailures), MAX_POLL_MS);",
     "        const next = BASE_POLL_MS * Math.pow(2, this.__pollFailures);"),
    ("M24 轮询成功后不恢复基础间隔", M,
     "        if (this.data.pollInterval !== BASE_POLL_MS) this.schedulePoll(BASE_POLL_MS);", ""),
    ("M25 列表失败不使用离线缓存兜底", M,
     "          if (cache && cache.type === type && Array.isArray(cache.items) && cache.items.length > 0) {",
     "          if (false) {"),
    ("M26 onRetry 不执行重试", M,
     "  onRetry() {\n    if (this.data.loading) return;\n    this.setData({ error: '' });\n    this.refreshUnread();\n    return this.loadPage(1);\n  },",
     "  onRetry() {},"),
    ("M27 缓存兜底不校验分类", M,
     "          if (cache && cache.type === type && Array.isArray(cache.items) && cache.items.length > 0) {",
     "          if (cache && Array.isArray(cache.items) && cache.items.length > 0) {"),
    ("M28 全部已读后不更新红点", M,
     "            this.rebuildGroups();\n            this.applyBadge();\n          })\n          .catch((err) => {",
     "            this.rebuildGroups();\n          })\n          .catch((err) => {"),
    ("M29 成功加载不写入离线缓存", M,
     "        if (page === 1) {\n          try {\n            wx.setStorageSync(CACHE_KEY, { type, items: incoming, total, unread, cachedAt: Date.now() });\n          } catch (e) { /* ignore */ }\n        }\n",
     ""),
    ("M30 红点不调用 setTabBarBadge", M,
     "      wx.setTabBarBadge({ index: BADGE_INDEX, text: String(badge) });", ""),
]

def main():
    rows = []
    d = fresh_copy("empty"); r = run_suite(d)
    rows.append(("E0 空提交（未实现骨架）", r[0], "0", r[1], r[2]))
    d = fresh_copy("oracle"); apply_solution(d); r = run_suite(d)
    rows.append(("ORACLE 参考解", r[0], "1", r[1], r[2]))
    for i, (name, rel, old, new) in enumerate(MUTANTS, 1):
        d = fresh_copy("mut%d" % i); apply_solution(d)
        fp = os.path.join(d, rel)
        s = open(fp, encoding="utf-8").read()
        if old not in s:
            print("!! mutant pattern not found:", name); continue
        open(fp, "w", encoding="utf-8").write(s.replace(old, new, 1))
        r = run_suite(d)
        rows.append((name, r[0], "0", r[1], r[2]))
    alt = os.path.join(ROOT, "alternate")
    d = fresh_copy("alt")
    for fn in ("services/notifications.js", "pages/messages/index.js", "pages/notify-settings/index.js"):
        shutil.copyfile(os.path.join(alt, fn), os.path.join(d, fn))
    r = run_suite(d)
    rows.append(("ALT 第二实现（独立写法）", r[0], "1", r[1], r[2]))

    print("\n=== SELFTEST SUMMARY ===")
    ok = True
    for name, rw, exp, dt, m in rows:
        good = str(rw) == exp
        ok = ok and good
        print("%-40s reward=%-4s %s  %5ss  %s" % (name, rw, "PASS" if good else "MISMATCH", dt, m))
    json.dump([{"name": n, "reward": rw, "expect": e, "seconds": dt, "counts": m} for n, rw, e, dt, m in rows],
              open(os.path.join(HERE, "selftest_result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("ALL_OK=" + str(ok), "TMP=" + TMP)
    return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
