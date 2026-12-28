'use strict';
// 困难档扩展能力黑盒用例（15 条）：聚合折叠/展开、TabBar 红点汇总与清零、
// 免打扰与静音时段（跨页生效）、轮询退避、离线缓存兜底与手动重试。
// 只通过公开事件与页面 data、wx.* 桩调用、mock 服务状态、本地存储断言。
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;
let timers;
let realSetInterval;
let realClearInterval;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });

beforeEach(() => {
  env.app.reset();
  env.wx.__reset();
  realSetInterval = global.setInterval;
  realClearInterval = global.clearInterval;
  timers = { live: new Map(), seq: 1 };
  global.setInterval = (fn, ms) => { const id = timers.seq++; timers.live.set(id, { fn, ms }); return id; };
  global.clearInterval = (id) => { timers.live.delete(id); };
});
afterEach(async () => {
  await mini.sleep(80);
  global.setInterval = realSetInterval;
  global.clearInterval = realClearInterval;
});

const PAGE = 'pages/messages/index.js';
const SETTINGS = 'pages/notify-settings/index.js';

function open() { return mini.loadPage(WS, PAGE); }
function openSettings() { return mini.loadPage(WS, SETTINGS); }
function listReqs() {
  return env.wx.__rec.requests.filter((r) => r.method === 'GET' && r.path.startsWith('/api/notifications?'));
}
function unreadReqs() {
  return env.wx.__rec.requests.filter((r) => r.method === 'GET' && r.path === '/api/notifications/unread-count');
}
function postReqs() {
  return env.wx.__rec.requests.filter((r) => r.method === 'POST' && r.path.startsWith('/api/notifications'));
}
function badgeOps() { return env.wx.__rec.badges; }
function liveTimer() {
  const arr = Array.from(timers.live.values());
  return arr.length === 1 ? arr[0] : null;
}
function tick() {
  const t = liveTimer();
  assert.ok(t, '应有且仅有 1 个轮询定时器');
  t.fn();
}
function fmtTime(totalMin) {
  const m = ((totalMin % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

// ---------- 聚合折叠与展开 ----------

test('聚合折叠：首屏按 (type, refId) 分组为 9 组（8 个 system 单条 + 1 个 price 组 2 条），组字段正确', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.groups.length === 9, { label: '首屏 10 条 / 9 组' });

  const g = page.data.groups.find((x) => x.key === 'price:p_36');
  assert.ok(g, '应有 price:p_36 聚合组');
  assert.equal(g.type, 'price');
  assert.equal(g.refId, 'p_36');
  assert.equal(g.count, 2);
  assert.equal(g.unreadCount, 1, '组内仅 n_036 未读');
  assert.equal(g.expanded, false, '默认折叠');
  assert.equal(g.latest.id, 'n_037', '折叠行展示最新一条');
  assert.deepEqual(g.items.map((i) => i.id), ['n_037', 'n_036'], '组内按列表顺序（时间倒序）');

  assert.equal(page.data.groups[0].key, 'system:s_45');
  assert.equal(page.data.groups[0].count, 1);
  assert.equal(page.data.groups[0].unreadCount, 1, 'n_045 未读');
  assert.deepEqual(page.data.expandedKeys, []);
});

test('聚合展开/折叠：onToggleGroup 切换 expanded 与 expandedKeys，再次点击恢复折叠', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.groups.length === 9, { label: '首屏分组' });

  page.onToggleGroup(mini.datasetEvent({ key: 'price:p_36' }));
  assert.deepEqual(page.data.expandedKeys, ['price:p_36']);
  assert.equal(page.data.groups.find((x) => x.key === 'price:p_36').expanded, true);
  assert.equal(page.data.groups.find((x) => x.key === 'system:s_45').expanded, false, '其他组不受影响');

  page.onToggleGroup(mini.datasetEvent({ key: 'price:p_36' }));
  assert.deepEqual(page.data.expandedKeys, []);
  assert.equal(page.data.groups.find((x) => x.key === 'price:p_36').expanded, false);
});

test('分组随分类与分页更新：切 tab 清空展开态；加载全部 45 条后聚合为 39 组', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.groups.length === 9, { label: '首屏分组' });
  page.onToggleGroup(mini.datasetEvent({ key: 'price:p_36' }));

  page.onTabTap(mini.datasetEvent({ key: 'price' }));
  await mini.waitFor(
    () => page.data.activeTab === 'price' && page.data.items.length === 5 && page.data.groups.length === 2,
    { label: 'price 分组' }
  );
  assert.deepEqual(page.data.expandedKeys, [], '切 tab 应清空展开态');
  assert.equal(page.data.groups[0].key, 'price:p_36');
  assert.equal(page.data.groups[0].count, 2);
  assert.equal(page.data.groups[1].key, 'price:p_33');
  assert.equal(page.data.groups[1].count, 3);
  assert.equal(page.data.groups[1].unreadCount, 1);

  page.onTabTap(mini.datasetEvent({ key: 'all' }));
  await mini.waitFor(() => page.data.activeTab === 'all' && page.data.items.length === 10, { label: 'all 首页' });
  for (let i = 0; i < 6 && page.data.finished !== true; i++) {
    const prev = page.data.items.length;
    page.onReachBottom();
    await mini.waitFor(() => page.data.items.length > prev || page.data.finished === true, { label: '下一页' });
  }
  assert.equal(page.data.items.length, 45);
  assert.equal(page.data.groups.length, 39, '45 条按 (type, refId) 聚合应为 39 组');
  const chat28 = page.data.groups.find((x) => x.key === 'chat:c_28');
  assert.equal(chat28.count, 3);
  assert.deepEqual(chat28.items.map((i) => i.id), ['n_030', 'n_029', 'n_028']);
  assert.equal(chat28.unreadCount, 1);
  const chat20 = page.data.groups.find((x) => x.key === 'chat:c_20');
  assert.equal(chat20.count, 2);
  assert.deepEqual(chat20.items.map((i) => i.id), ['n_021', 'n_020']);
  assert.equal(chat20.unreadCount, 1);
  assert.equal(page.data.groups.find((x) => x.key === 'price:p_33').count, 3);
  assert.equal(page.data.groups.find((x) => x.key === 'price:p_36').count, 2);
});

test('点击未读后组内 unreadCount 与红点同步更新', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(
    () => page.data.items.length === 10 && page.data.groups.length === 9 && page.data.unread === 15,
    { label: '首屏' }
  );
  const idx = page.data.items.findIndex((i) => i.id === 'n_036');
  assert.equal(idx, 9);
  page.onItemTap(mini.datasetEvent({ id: 'n_036', index: idx }));
  await mini.waitFor(() => page.data.unread === 14 && page.data.badge === 14, { label: '未读减一 / 红点 14' });
  await mini.waitFor(() => postReqs().some((r) => r.path === '/api/notifications/n_036/read'), { label: '标记已读请求' });
  const g = page.data.groups.find((x) => x.key === 'price:p_36');
  assert.equal(g.unreadCount, 0, '组内两条均已读');
  assert.ok(g.items.every((i) => i.read === true));
});

// ---------- TabBar 红点 ----------

test('TabBar 红点汇总与清零：未读 15 → 点开 1 条变 14 → 全部已读后移除红点', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(
    () => page.data.items.length === 10 && page.data.unread === 15 && page.data.badge === 15,
    { label: '首屏红点 15' }
  );
  assert.equal(page.data.muted, false);
  let last = badgeOps()[badgeOps().length - 1];
  assert.deepEqual(last, { op: 'set', index: 2, text: '15' });

  const idx = page.data.items.findIndex((i) => i.id === 'n_039');
  page.onItemTap(mini.datasetEvent({ id: 'n_039', index: idx }));
  await mini.waitFor(() => page.data.unread === 14 && page.data.badge === 14, { label: '红点 14' });
  last = badgeOps()[badgeOps().length - 1];
  assert.deepEqual(last, { op: 'set', index: 2, text: '14' });

  page.markAllRead();
  await mini.waitFor(() => page.data.unread === 0 && page.data.badge === 0, { label: '红点清零' });
  await mini.sleep(40);
  last = badgeOps()[badgeOps().length - 1];
  assert.equal(last.op, 'remove', '清零后应移除红点');
  assert.equal(badgeOps().filter((b) => b.op === 'set' && b.text === '0').length, 0, '不得用 set 写入 0');
});

test('订单 tab 全部已读：红点更新为剩余未读 11', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.unread === 15, { label: '首屏' });
  page.onTabTap(mini.datasetEvent({ key: 'order' }));
  await mini.waitFor(() => page.data.activeTab === 'order' && page.data.items.length === 10, { label: 'order' });
  page.markAllRead();
  await mini.waitFor(() => page.data.unread === 11 && page.data.badge === 11, { label: '红点 11' });
  const last = badgeOps()[badgeOps().length - 1];
  assert.deepEqual(last, { op: 'set', index: 2, text: '11' });
});

// ---------- 免打扰与静音时段 ----------

test('免打扰跨页生效：设置页打开免打扰后消息页 onShow 不显示红点、unread 仍更新；关闭后恢复', async () => {
  const msg = open();
  msg.onShow();
  await mini.waitFor(() => msg.data.items.length === 10 && msg.data.unread === 15 && msg.data.badge === 15, { label: '首屏' });
  const setCountBefore = badgeOps().filter((b) => b.op === 'set').length;

  const settings = openSettings();
  settings.onLoad();
  assert.equal(settings.data.dnd, false);
  settings.onToggleDnd();
  assert.equal(settings.data.dnd, true);
  assert.equal(env.wx.getStorageSync('notify_prefs').dnd, true, '应写入本地存储 notify_prefs');

  msg.onHide();
  msg.onShow();
  await mini.waitFor(() => msg.data.muted === true && msg.data.badge === 0, { label: '免打扰生效' });
  await mini.sleep(80);
  assert.equal(msg.data.unread, 15, 'unread 数据仍正常更新');
  const opsAfter = badgeOps().slice(setCountBefore);
  assert.equal(opsAfter.filter((b) => b.op === 'set').length, 0, '免打扰期间不得再显示红点');
  assert.ok(opsAfter.some((b) => b.op === 'remove'), '应移除已显示的红点');

  settings.onToggleDnd();
  assert.equal(env.wx.getStorageSync('notify_prefs').dnd, false);
  msg.onHide();
  msg.onShow();
  await mini.waitFor(() => msg.data.muted === false && msg.data.badge === 15, { label: '关闭免打扰后恢复红点' });
});

test('消息页免打扰开关：onToggleDnd 即时生效并写存储，设置页可见', async () => {
  const msg = open();
  msg.onShow();
  await mini.waitFor(() => msg.data.badge === 15 && msg.data.muted === false, { label: '首屏' });
  msg.onToggleDnd();
  await mini.waitFor(() => msg.data.muted === true && msg.data.badge === 0, { label: '开关生效' });
  assert.equal(env.wx.getStorageSync('notify_prefs').dnd, true);
  const settings = openSettings();
  settings.onLoad();
  assert.equal(settings.data.dnd, true, '设置页应读到同一份偏好');
  msg.onToggleDnd();
  await mini.waitFor(() => msg.data.muted === false && msg.data.badge === 15, { label: '关闭恢复' });
  assert.equal(env.wx.getStorageSync('notify_prefs').dnd, false);
});

test('静音时段：覆盖当前时刻的窗口生效、非法时间不改存储、窗口外恢复红点', async () => {
  const msg = open();
  msg.onShow();
  await mini.waitFor(() => msg.data.items.length === 10 && msg.data.unread === 15, { label: '首屏' });
  const settings = openSettings();
  settings.onLoad();
  settings.onToggleQuiet();
  assert.equal(env.wx.getStorageSync('notify_prefs').quietEnabled, true);

  const d = new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();
  settings.onTimeChange(mini.changeEvent({ field: 'quietStart' }, fmtTime(nowMin - 30)));
  settings.onTimeChange(mini.changeEvent({ field: 'quietEnd' }, fmtTime(nowMin + 30)));
  const stored = env.wx.getStorageSync('notify_prefs');
  assert.equal(stored.quietStart, fmtTime(nowMin - 30));
  assert.equal(stored.quietEnd, fmtTime(nowMin + 30));

  msg.onHide();
  msg.onShow();
  await mini.waitFor(() => msg.data.muted === true && msg.data.badge === 0, { label: '静音时段生效' });

  const toastBefore = env.wx.__rec.toasts.length;
  settings.onTimeChange(mini.changeEvent({ field: 'quietStart' }, '25:99'));
  assert.ok(env.wx.__rec.toasts.length > toastBefore, '非法时间应提示');
  assert.equal(env.wx.getStorageSync('notify_prefs').quietStart, fmtTime(nowMin - 30), '非法时间不得写入');

  settings.onTimeChange(mini.changeEvent({ field: 'quietStart' }, fmtTime(nowMin + 120)));
  settings.onTimeChange(mini.changeEvent({ field: 'quietEnd' }, fmtTime(nowMin + 180)));
  msg.onHide();
  msg.onShow();
  await mini.waitFor(() => msg.data.muted === false && msg.data.badge === 15, { label: '窗口外恢复红点' });
});

test('免打扰期间轮询静默：tick 仍刷新 unread 数据但不更新红点', async () => {
  const msg = open();
  msg.onShow();
  await mini.waitFor(() => msg.data.items.length === 10 && msg.data.unread === 15, { label: '首屏' });
  msg.onToggleDnd();
  await mini.waitFor(() => msg.data.muted === true && msg.data.badge === 0, { label: '免打扰' });
  await mini.sleep(60);
  const beforeOps = badgeOps().length;
  const beforeUnread = unreadReqs().length;
  tick();
  await mini.waitFor(() => unreadReqs().length > beforeUnread, { label: 'tick 发出 unread-count 请求' });
  await mini.sleep(80);
  assert.equal(msg.data.unread, 15);
  assert.equal(msg.data.badge, 0, '免打扰时红点保持 0');
  assert.equal(badgeOps().slice(beforeOps).filter((b) => b.op === 'set').length, 0, '不得 set 红点');
});

// ---------- 轮询退避 ----------

test('轮询退避：基础 15s，连续失败 30s→60s→120s 封顶，成功后恢复 15s', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.unread === 15, { label: '首屏' });
  assert.equal(liveTimer().ms, 15000);
  assert.equal(page.data.pollFailures, 0);
  assert.equal(page.data.pollInterval, 15000);

  env.app.state.failNextUnread = 1;
  tick();
  await mini.waitFor(() => liveTimer() && liveTimer().ms === 30000, { label: '失败 1 次 → 30s' });
  assert.equal(page.data.pollFailures, 1);
  assert.equal(page.data.pollInterval, 30000);

  env.app.state.failNextUnread = 1;
  tick();
  await mini.waitFor(() => liveTimer() && liveTimer().ms === 60000, { label: '失败 2 次 → 60s' });
  assert.equal(page.data.pollFailures, 2);
  assert.equal(page.data.pollInterval, 60000);

  env.app.state.failNextUnread = 1;
  tick();
  await mini.waitFor(() => liveTimer() && liveTimer().ms === 120000, { label: '失败 3 次 → 120s' });
  assert.equal(page.data.pollFailures, 3);
  assert.equal(page.data.pollInterval, 120000);

  env.app.state.failNextUnread = 1;
  tick();
  await mini.waitFor(() => page.data.pollFailures === 4, { label: '失败 4 次' });
  await mini.sleep(40);
  assert.equal(liveTimer().ms, 120000, '退避上限 120s');
  assert.equal(page.data.pollInterval, 120000);

  tick();
  await mini.waitFor(() => liveTimer() && liveTimer().ms === 15000, { label: '成功后恢复 15s' });
  assert.equal(page.data.pollFailures, 0);
  assert.equal(page.data.pollInterval, 15000);
  assert.equal(page.data.unread, 15);
});

test('onHide 停止轮询；重新 onShow 重置为 15s 且失败计数归零', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.unread === 15, { label: '首屏' });
  env.app.state.failNextUnread = 1;
  tick();
  await mini.waitFor(() => liveTimer() && liveTimer().ms === 30000, { label: '退避到 30s' });
  assert.equal(page.data.pollFailures, 1);
  page.onHide();
  assert.equal(timers.live.size, 0, 'onHide 应清理定时器');
  page.onShow();
  await mini.waitFor(() => timers.live.size === 1 && liveTimer().ms === 15000, { label: '重进恢复 15s' });
  assert.equal(page.data.pollFailures, 0);
  assert.equal(page.data.pollInterval, 15000);
});

// ---------- 离线缓存兜底与手动重试 ----------

test('离线缓存兜底：成功加载写入缓存；下次列表失败时展示缓存并提示，onRetry 后恢复实时数据', async () => {
  const page1 = open();
  page1.onShow();
  await mini.waitFor(() => page1.data.items.length === 10 && page1.data.unread === 15, { label: '首次加载' });
  const cache = env.wx.getStorageSync('notify_cache');
  assert.ok(cache, '应写入缓存 notify_cache');
  assert.equal(cache.type, 'all');
  assert.equal(cache.items.length, 10);
  assert.equal(cache.total, 45);
  assert.equal(cache.unread, 15);
  page1.onHide();

  const page2 = open();
  env.app.state.failNextList = 1;
  page2.onShow();
  await mini.waitFor(
    () => page2.data.fromCache === true && page2.data.loading === false && page2.data.error.length > 0,
    { label: '缓存兜底' }
  );
  assert.equal(page2.data.items.length, 10);
  assert.equal(page2.data.items[0].id, 'n_045');
  assert.equal(page2.data.total, 45);
  assert.equal(page2.data.unread, 15);
  assert.equal(page2.data.finished, false);
  assert.equal(page2.data.groups.length, 9, '缓存数据同样要聚合分组');
  assert.equal(page2.data.badge, 15);

  page2.onRetry();
  await mini.waitFor(
    () => page2.data.fromCache === false && page2.data.error === '' && page2.data.items.length === 10 && page2.data.loading === false,
    { label: '重试成功' }
  );
  assert.equal(page2.data.items[0].id, 'n_045');
  assert.equal(page2.data.total, 45);
});

test('无缓存时列表失败进入错误态（不置 fromCache），onRetry 手动重试成功', async () => {
  env.app.state.failNextList = 1;
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.error.length > 0 && page.data.loading === false, { label: '错误态' });
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.fromCache, false);
  assert.equal(page.data.total, 0);

  page.onRetry();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.error === '', { label: '重试成功' });
  assert.equal(page.data.fromCache, false);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.groups.length, 9);
});

test('缓存按分类隔离：仅缓存最近一次成功的分类，其它分类失败时不误用缓存', async () => {
  const page1 = open();
  page1.onShow();
  await mini.waitFor(() => page1.data.items.length === 10, { label: 'all 首屏' });
  page1.onTabTap(mini.datasetEvent({ key: 'price' }));
  await mini.waitFor(() => page1.data.activeTab === 'price' && page1.data.items.length === 5, { label: 'price 加载' });
  const cache = env.wx.getStorageSync('notify_cache');
  assert.equal(cache.type, 'price');
  assert.equal(cache.items.length, 5);
  assert.equal(cache.total, 5);
  page1.onHide();

  const page2 = open();
  env.app.state.failNextList = 1;
  page2.onShow(); // activeTab=all，但缓存是 price
  await mini.waitFor(() => page2.data.error.length > 0 && page2.data.loading === false, { label: 'all 失败' });
  await mini.sleep(80);
  assert.equal(page2.data.fromCache, false, '分类不一致不得使用缓存');
  assert.equal(page2.data.items.length, 0);
  assert.equal(page2.data.total, 0);
  assert.ok(listReqs().length >= 1, '应发出过列表请求');
});
