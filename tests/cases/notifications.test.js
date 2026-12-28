'use strict';
// 消息通知中心黑盒用例：只通过公开事件（onShow/onHide/onUnload/onTabTap/onReachBottom/
// onPullDownRefresh/onItemTap/markAllRead）与页面 data、wx.* 桩调用、mock 服务状态断言。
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
  // 等测试收尾时可能仍在途的 HTTP 请求落地，避免污染下一用例的 mock 服务状态
  await mini.sleep(80);
  global.setInterval = realSetInterval;
  global.clearInterval = realClearInterval;
});

const PAGE = 'pages/messages/index.js';

function open() {
  return mini.loadPage(WS, PAGE);
}
function listReqs() {
  return env.wx.__rec.requests.filter((r) => r.method === 'GET' && r.path.startsWith('/api/notifications?'));
}
function postReqs() {
  return env.wx.__rec.requests.filter((r) => r.method === 'POST' && r.path.startsWith('/api/notifications'));
}
function parsePath(p) {
  const u = new URL('http://x' + p);
  return { pathname: u.pathname, q: u.searchParams };
}
function navs() {
  return env.wx.__rec.navigations.filter((n) => n.type === 'navigateTo');
}

test('onShow 首屏：加载第 1 页 10 条（时间倒序）、total=45、未读数=15', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏 10 条' });
  await mini.waitFor(() => page.data.unread === 15, { label: '未读数 15' });

  assert.equal(page.data.activeTab, 'all');
  assert.equal(page.data.total, 45);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.finished, false);
  assert.deepEqual(page.data.items.map((i) => i.id).slice(0, 3), ['n_045', 'n_044', 'n_043'], '应按时间倒序');

  const reqs = listReqs();
  assert.ok(reqs.length >= 1, '应发出通知列表请求');
  const { pathname, q } = parsePath(reqs[0].path);
  assert.equal(pathname, '/api/notifications');
  assert.equal(q.get('page'), '1');
  assert.equal(q.get('pageSize'), '10');
  assert.equal(q.get('type'), 'all');
});

test('切换 tab：重置分页并只请求该类型，items 与 total 对应新分类（含 price 5 条、system 8 条）', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏' });

  page.onTabTap(mini.datasetEvent({ key: 'order' }));
  await mini.waitFor(
    () => page.data.activeTab === 'order' && page.data.items.length === 10 && page.data.items.every((i) => i.type === 'order'),
    { label: 'order tab 加载' }
  );
  assert.equal(page.data.page, 1);
  assert.equal(page.data.total, 12);
  assert.equal(page.data.finished, false);
  const last = parsePath(listReqs()[listReqs().length - 1].path);
  assert.equal(last.q.get('type'), 'order');
  assert.equal(last.q.get('page'), '1');

  page.onTabTap(mini.datasetEvent({ key: 'price' }));
  await mini.waitFor(
    () => page.data.activeTab === 'price' && page.data.items.length === 5 && page.data.items.every((i) => i.type === 'price'),
    { label: 'price tab 加载' }
  );
  assert.equal(page.data.total, 5, 'price 分类应有 5 条');
  assert.equal(page.data.finished, true, '5 条不足一页应标记 finished');

  page.onTabTap(mini.datasetEvent({ key: 'system' }));
  await mini.waitFor(
    () => page.data.activeTab === 'system' && page.data.items.length === 8 && page.data.items.every((i) => i.type === 'system'),
    { label: 'system tab 加载' }
  );
  assert.equal(page.data.total, 8);
  assert.equal(page.data.finished, true, '8 条已全部返回应标记 finished');
});

test('乱序响应保护：慢的旧分类响应不得覆盖新分类列表', async () => {
  env.app.state.listDelays = [350]; // 首个列表请求（all）被延迟
  const page = open();
  page.onShow();
  await mini.sleep(30);
  page.onTabTap(mini.datasetEvent({ key: 'chat' }));
  await mini.waitFor(() => page.data.items.length > 0 && page.data.items.every((i) => i.type === 'chat'), { label: 'chat 结果' });
  await mini.sleep(480); // 等慢响应返回
  assert.equal(page.data.activeTab, 'chat');
  assert.ok(page.data.items.length > 0, '列表不应被清空');
  assert.ok(page.data.items.every((i) => i.type === 'chat'), '慢响应（all）不得覆盖 chat 列表');
  assert.equal(page.data.total, 20);
});

test('触底分页：继续加载至 45 条、id 不重复、到底后不再请求', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏' });

  for (let i = 0; i < 6 && page.data.finished !== true; i++) {
    const prev = page.data.items.length;
    page.onReachBottom();
    await mini.waitFor(() => page.data.items.length > prev || page.data.finished === true, { label: '下一页' });
  }
  assert.equal(page.data.items.length, 45);
  assert.equal(page.data.finished, true);
  assert.equal(new Set(page.data.items.map((i) => i.id)).size, 45, '分页合并不得重复');
  assert.equal(page.data.loading, false);

  const before = listReqs().length;
  page.onReachBottom();
  await mini.sleep(80);
  assert.equal(listReqs().length, before, 'finished 后再触底不应发请求');
});

test('下拉刷新：回到第 1 页、并调用 stopPullDownRefresh', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏' });
  page.onReachBottom();
  await mini.waitFor(() => page.data.items.length === 20, { label: '第 2 页' });

  page.onPullDownRefresh();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.page === 1, { label: '刷新回第 1 页' });
  await mini.waitFor(() => env.wx.__rec.navigations.some((n) => n.type === 'stopPullDownRefresh'), { label: 'stopPullDownRefresh' });
  assert.equal(page.data.loading, false);
  assert.equal(page.data.unread, 15);
});

test('点击未读（系统类）：本地先置已读、未读数减一、只调一次标记接口、跳系统公告页；已读条目不再调接口', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.unread === 15, { label: '首屏' });

  // n_039 是系统类型未读
  const idx = page.data.items.findIndex((i) => i.id === 'n_039');
  assert.ok(idx >= 0);
  page.onItemTap(mini.datasetEvent({ id: 'n_039', index: idx }));
  await mini.waitFor(() => postReqs().some((r) => r.path === '/api/notifications/n_039/read'), { label: '标记已读请求' });
  await mini.waitFor(() => env.app.state.notifications.find((n) => n.id === 'n_039').read === true, { label: '服务端已标记已读' });

  assert.equal(page.data.items[idx].read, true, '本地应立即显示已读');
  assert.equal(page.data.unread, 14, '未读数应减一');
  assert.equal(env.app.state.notifications.find((n) => n.id === 'n_039').read, true, '服务端应已标记已读');
  assert.equal(postReqs().filter((r) => r.path === '/api/notifications/n_039/read').length, 1);
  const nav = navs()[navs().length - 1];
  assert.equal(nav.url, '/pages/notice/index?id=s_39', '系统类型应跳系统公告页');

  // 已读条目：n_040 已读，点击不应再调标记接口，但仍跳转
  const readIdx = page.data.items.findIndex((i) => i.id === 'n_040');
  assert.ok(readIdx >= 0);
  const beforePosts = postReqs().length;
  page.onItemTap(mini.datasetEvent({ id: 'n_040', index: readIdx }));
  await mini.sleep(80);
  assert.equal(postReqs().length, beforePosts, '已读条目不应再调用标记已读');
  const nav2 = navs()[navs().length - 1];
  assert.equal(nav2.url, '/pages/notice/index?id=s_40');
});

test('点击未读（订单类）：跳转订单详情地址', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏' });
  page.onTabTap(mini.datasetEvent({ key: 'order' }));
  await mini.waitFor(() => page.data.activeTab === 'order' && page.data.items.length === 10, { label: 'order' });
  const idx = page.data.items.findIndex((i) => i.id === 'n_012');
  assert.ok(idx >= 0, 'order 首页应包含 n_012');
  page.onItemTap(mini.datasetEvent({ id: 'n_012', index: idx }));
  await mini.waitFor(() => postReqs().some((r) => r.path === '/api/notifications/n_012/read'), { label: '标记已读' });
  const nav = navs()[navs().length - 1];
  assert.equal(nav.url, '/pages/order-detail/index?id=o_1012');
});

test('点击未读（互动类）：置已读、未读数减一、跳互动会话页', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.unread === 15, { label: '首屏' });
  page.onTabTap(mini.datasetEvent({ key: 'chat' }));
  await mini.waitFor(() => page.data.activeTab === 'chat' && page.data.items.length === 10, { label: 'chat' });
  const idx = page.data.items.findIndex((i) => i.id === 'n_030');
  assert.ok(idx >= 0, 'chat 首页应包含 n_030');
  page.onItemTap(mini.datasetEvent({ id: 'n_030', index: idx }));
  await mini.waitFor(() => postReqs().some((r) => r.path === '/api/notifications/n_030/read'), { label: '标记已读' });
  await mini.waitFor(() => env.app.state.notifications.find((n) => n.id === 'n_030').read === true, { label: '服务端已标记已读' });
  assert.equal(page.data.items[idx].read, true, '本地应立即显示已读');
  assert.equal(page.data.unread, 14, '未读数应减一');
  const nav = navs()[navs().length - 1];
  assert.equal(nav.url, '/pages/chat/index?id=c_28', '互动类型应跳会话页');
});

test('点击未读（价格类）：置已读、未读数减一、跳商品详情页', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.unread === 15, { label: '首屏' });
  const idx = page.data.items.findIndex((i) => i.id === 'n_036');
  assert.ok(idx >= 0, '首屏应包含价格类未读 n_036');
  page.onItemTap(mini.datasetEvent({ id: 'n_036', index: idx }));
  await mini.waitFor(() => postReqs().some((r) => r.path === '/api/notifications/n_036/read'), { label: '标记已读' });
  await mini.waitFor(() => env.app.state.notifications.find((n) => n.id === 'n_036').read === true, { label: '服务端已标记已读' });
  assert.equal(page.data.items[idx].read, true, '本地应立即显示已读');
  assert.equal(page.data.unread, 14, '未读数应减一');
  const nav = navs()[navs().length - 1];
  assert.equal(nav.url, '/pages/detail/index?id=p_36', '价格类型应跳商品详情页');
});

test('全部已读（全部 tab）：弹确认后调用 read-all(type=all)、未读清零、列表全已读', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.unread === 15, { label: '首屏' });

  page.markAllRead();
  await mini.waitFor(() => postReqs().some((r) => r.path === '/api/notifications/read-all'), { label: 'read-all 请求' });
  const req = postReqs().find((r) => r.path === '/api/notifications/read-all');
  assert.equal((req.body || {}).type, 'all');
  await mini.waitFor(() => page.data.unread === 0, { label: '未读清零' });
  assert.ok(page.data.items.every((i) => i.read === true));
  assert.ok(env.wx.__rec.modals.length >= 1, '应弹出二次确认');
});

test('全部已读（订单 tab）：只把订单类标为已读，未读数按服务端剩余值更新', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏' });
  page.onTabTap(mini.datasetEvent({ key: 'order' }));
  await mini.waitFor(() => page.data.activeTab === 'order' && page.data.items.length === 10, { label: 'order 加载' });

  page.markAllRead();
  await mini.waitFor(() => postReqs().some((r) => r.path === '/api/notifications/read-all'), { label: 'read-all 请求' });
  const req = postReqs().find((r) => r.path === '/api/notifications/read-all');
  assert.equal((req.body || {}).type, 'order');
  await mini.waitFor(() => page.data.unread === 11, { label: '仅订单未读被清（剩余 11）' });
  assert.ok(page.data.items.every((i) => i.read === true), '当前列表应全部已读');
  assert.equal(env.app.state.notifications.find((n) => n.id === 'n_015').read, false, '其它分类未读不受影响');
});

test('空结果：接口返回 total=0 时列表为空、finished=true、无错误', async () => {
  env.app.state.emptyNextList = 1; // 下一次列表请求返回 items=[], total=0
  const page = open();
  page.onShow();
  await mini.waitFor(() => listReqs().length >= 1, { label: '发出列表请求' });
  await mini.waitFor(() => page.data.loading === false && page.data.finished === true, { label: '空态完成' });
  await mini.sleep(40);
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.total, 0);
  assert.equal(page.data.finished, true);
  assert.equal(page.data.error, '');
});

test('列表请求失败：进入错误态并复位 loading，下拉刷新可重试成功', async () => {
  env.app.state.failNextList = 1;
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.error && page.data.error.length > 0, { label: '错误态' });
  assert.equal(page.data.loading, false);
  assert.equal(page.data.items.length, 0);

  page.onPullDownRefresh();
  await mini.waitFor(() => page.data.items.length === 10, { label: '重试成功' });
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
});

test('轮询定时器：onShow 创建且仅 1 个（基础间隔 15s），onHide/onUnload 清理', async () => {
  const page = open();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏' });
  assert.equal(timers.live.size, 1, 'onShow 后应有且仅有 1 个定时器');
  const entry = Array.from(timers.live.values())[0];
  assert.equal(entry.ms, 15000, '前台轮询基础间隔应为 15000ms，实际 ' + entry.ms);

  page.onHide();
  assert.equal(timers.live.size, 0, 'onHide 应清理定时器');

  page.onShow();
  await mini.sleep(40);
  assert.equal(timers.live.size, 1, '再次 onShow 后仍只保留 1 个定时器');

  page.onUnload();
  assert.equal(timers.live.size, 0, 'onUnload 应清理定时器');
});
