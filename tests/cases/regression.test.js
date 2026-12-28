'use strict';
// 回归用例：列表页分页/下拉刷新、详情页加载、发布页表单提交必须保持原有行为。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => { env.app.reset(); env.wx.__reset(); });

function gets() {
  return env.wx.__rec.requests.filter((r) => r.method === 'GET');
}

test('列表页：首屏 10 条、触底加载剩余 2 条、到底后不再请求、下拉刷新回到第一页', async () => {
  const page = mini.loadPage(WS, 'pages/list/index.js');
  page.onLoad();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏加载 10 条' });
  assert.equal(page.data.total, 12);
  assert.equal(page.data.finished, false);

  page.onReachBottom();
  await mini.waitFor(() => page.data.items.length === 12, { label: '加载剩余 2 条' });
  assert.equal(page.data.finished, true);
  assert.equal(page.data.page, 2);
  const requestsAfterSecondPage = gets().length;
  page.onReachBottom();
  await mini.sleep(50);
  assert.equal(gets().length, requestsAfterSecondPage, '已到底不应再发请求');

  page.onPullDownRefresh();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.page === 1, { label: '下拉刷新回到第一页' });
  await mini.waitFor(() => page.data.loading === false, { label: 'loading 复位' });
});

test('详情页：按 id 加载并格式化价格', async () => {
  const page = mini.loadPage(WS, 'pages/detail/index.js');
  page.onLoad({ id: 'g_001' });
  await mini.waitFor(() => page.data.goods !== null, { label: '详情加载' });
  assert.equal(page.data.loading, false);
  assert.equal(page.data.goods.title, '示例商品 1');
  assert.equal(page.data.goods.priceYuan, '15.37');
  assert.equal(page.data.goods.id, 'g_001');
});

test('详情页：缺少 id 时给出错误态且不发请求', async () => {
  const page = mini.loadPage(WS, 'pages/detail/index.js');
  page.onLoad({});
  assert.ok(page.data.error);
  assert.equal(page.data.loading, false);
  assert.equal(gets().length, 0);
});

function posts() {
  return env.wx.__rec.requests.filter((r) => r.method === 'POST');
}

test('发布页：标题为空时不提交并提示', async () => {
  const page = mini.loadPage(WS, 'pages/publish/index.js');
  page.onInput(mini.inputEvent('priceYuan', '9.9'));
  page.submit();
  await mini.sleep(60);
  assert.equal(page.data.errors, '请填写商品标题');
  assert.equal(page.data.submitting, false);
  assert.equal(posts().length, 0, '校验不通过不得提交');
  assert.ok(env.wx.__rec.toasts.length >= 1, '应给出提示');
});

test('发布页：价格非法时不提交并提示', async () => {
  const page = mini.loadPage(WS, 'pages/publish/index.js');
  page.onInput(mini.inputEvent('title', '二手高数教材'));
  page.onInput(mini.inputEvent('priceYuan', 'abc'));
  page.submit();
  await mini.sleep(60);
  assert.equal(page.data.errors, '请输入正确的价格');
  assert.equal(posts().length, 0, '校验不通过不得提交');
});

test('发布页：合法表单提交后 POST /api/goods（价格转分），成功后返回上一页', async () => {
  const page = mini.loadPage(WS, 'pages/publish/index.js');
  page.onInput(mini.inputEvent('title', '九成新高数教材'));
  page.onInput(mini.inputEvent('description', '图书馆面交'));
  page.onInput(mini.inputEvent('priceYuan', '12.5'));
  page.onCategoryTap(mini.datasetEvent({ key: 'book' }));
  const before = env.app.state.goods.length;
  page.submit();
  await mini.waitFor(() => env.app.state.goods.length === before + 1, { label: '新商品入库' });
  const post = posts().find((r) => r.path === '/api/goods');
  assert.ok(post, '应发出 POST /api/goods');
  assert.equal(post.body.title, '九成新高数教材');
  assert.equal(post.body.priceCents, 1250, '12.5 元应转为 1250 分');
  assert.equal(post.body.category, 'book');
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });
  assert.equal(page.data.errors, '');
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateBack'), '发布成功应返回上一页');
});
