// 本地 mock 后端（仅用于评测/联调）：内存数据 + REST 接口，零第三方依赖。
// 商品接口：GET/POST /api/goods、GET/PUT /api/goods/:id（与列表/详情页配套）
// 通知接口：
//   GET  /api/notifications?page=&pageSize=&type=all|order|chat|system|price
//        -> { code:0, data:{ items,total,unread,page,pageSize } }
//   GET  /api/notifications/unread-count -> { code:0, data:{ unread } }
//   POST /api/notifications/:id/read     -> { code:0, data:{ id, read:true, unread } }
//   POST /api/notifications/read-all     -> body { type } -> { code:0, data:{ unread, updated } }
'use strict';
const http = require('http');

function seedGoods() {
  const cats = ['book', 'digital', 'sport', 'life'];
  const items = [];
  for (let i = 1; i <= 12; i++) {
    items.push({
      id: 'g_' + String(i).padStart(3, '0'),
      title: '示例商品 ' + i,
      description: '九成新，功能正常，凭学生证可当面交易。编号 ' + i,
      priceCents: 1000 + i * 537,
      images: ['https://cdn.local/goods/' + i + '-1.jpg'],
      category: cats[i % cats.length],
      createdAt: 1766900000000 + i * 1000
    });
  }
  return items;
}

// 45 条合成通知：order 12 条（1-12）、chat 20 条（13-32）、price 5 条（33-37）、system 8 条（38-45）；
// i % 3 === 0 的为未读（共 15 条：order 4、chat 6、price 2、system 3）。
const TYPE_CN = { order: '订单', chat: '互动', system: '系统', price: '价格' };
function seedNotifications() {
  const list = [];
  for (let i = 1; i <= 45; i++) {
    let type;
    if (i <= 12) type = 'order';
    else if (i <= 32) type = 'chat';
    else if (i <= 37) type = 'price';
    else type = 'system';
    // 同商品/同会话聚合（困难档）：chat 的 28-30 共用会话 c_28、20-21 共用会话 c_20；
    // price 的 33-35 共用商品 p_33、36-37 共用商品 p_36；其余 refId 唯一。
    let refId;
    if (type === 'order') refId = 'o_' + (1000 + i);
    else if (type === 'chat') refId = (i === 28 || i === 29 || i === 30) ? 'c_28' : (i === 20 || i === 21) ? 'c_20' : 'c_' + i;
    else if (type === 'price') refId = (i === 33 || i === 34 || i === 35) ? 'p_33' : (i === 36 || i === 37) ? 'p_36' : 'p_' + i;
    else refId = 's_' + i;
    list.push({
      id: 'n_' + String(i).padStart(3, '0'),
      type,
      title: '【' + TYPE_CN[type] + '】示例通知 ' + i,
      body: '这是一条合成的' + TYPE_CN[type] + '通知，用于评测页面行为。编号 ' + i,
      refId,
      read: i % 3 !== 0,
      createdAt: 1766900000000 + i * 60000
    });
  }
  return list;
}

function createServer() {
  const state = {
    goods: seedGoods(),
    nextGoodsId: 100,
    notifications: seedNotifications(),
    listDelays: [],        // 队列：下一次（或几次）通知列表请求的延迟毫秒数
    failNextList: 0,       // 接下来 N 次通知列表请求返回 500
    emptyNextList: 0,      // 接下来 N 次通知列表请求返回空列表（items=[], total=0），用于空态自测
    failNextUnread: 0,     // 接下来 N 次未读计数请求返回 500，用于轮询退避自测
    failNextReadAll: 0
  };

  function send(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
    res.end(text);
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { resolve({ __invalid: true, raw }); }
      });
    });
  }

  function unreadCount() {
    return state.notifications.filter((n) => !n.read).length;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    const method = req.method.toUpperCase();

    if (method === 'GET' && path === '/api/health') return send(res, 200, { code: 0, data: { ok: true } });

    // ---------- 商品 ----------
    if (method === 'GET' && path === '/api/goods') {
      const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
      const pageSize = Math.max(1, Math.min(50, parseInt(url.searchParams.get('pageSize') || '10', 10) || 10));
      const all = state.goods.slice().reverse();
      const start = (page - 1) * pageSize;
      return send(res, 200, { code: 0, data: { items: all.slice(start, start + pageSize), total: all.length, page, pageSize } });
    }
    let m = path.match(/^\/api\/goods\/([^/]+)$/);
    if (m && method === 'GET') {
      const g = state.goods.find((x) => x.id === decodeURIComponent(m[1]));
      if (!g) return send(res, 404, { code: 404, message: '商品不存在' });
      return send(res, 200, { code: 0, data: g });
    }
    if (method === 'POST' && path === '/api/goods') {
      const body = await readBody(req);
      const g = Object.assign({}, body, { id: 'g_' + (state.nextGoodsId++), createdAt: Date.now() });
      state.goods.push(g);
      return send(res, 200, { code: 0, data: { id: g.id } });
    }
    if (m && method === 'PUT') {
      const body = await readBody(req);
      const id = decodeURIComponent(m[1]);
      const idx = state.goods.findIndex((x) => x.id === id);
      if (idx < 0) return send(res, 404, { code: 404, message: '商品不存在' });
      state.goods[idx] = Object.assign({}, state.goods[idx], body);
      return send(res, 200, { code: 0, data: { id } });
    }

    // ---------- 通知 ----------
    if (method === 'GET' && path === '/api/notifications/unread-count') {
      if (state.failNextUnread > 0) {
        state.failNextUnread -= 1;
        return send(res, 500, { code: 500, message: '未读计数服务繁忙，请稍后重试' });
      }
      return send(res, 200, { code: 0, data: { unread: unreadCount() } });
    }

    if (method === 'GET' && path === '/api/notifications') {
      if (state.listDelays.length) {
        const ms = state.listDelays.shift();
        await new Promise((r) => setTimeout(r, ms));
      }
      if (state.failNextList > 0) {
        state.failNextList -= 1;
        return send(res, 500, { code: 500, message: '消息服务繁忙，请稍后重试' });
      }
      if (state.emptyNextList > 0) {
        state.emptyNextList -= 1;
        return send(res, 200, { code: 0, data: { items: [], total: 0, unread: unreadCount(), page: 1, pageSize: 10 } });
      }
      const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
      const pageSize = Math.max(1, Math.min(50, parseInt(url.searchParams.get('pageSize') || '10', 10) || 10));
      const type = url.searchParams.get('type') || 'all';
      const filtered = state.notifications
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt)
        .filter((n) => type === 'all' || n.type === type);
      const start = (page - 1) * pageSize;
      const items = filtered.slice(start, start + pageSize).map((n) => Object.assign({}, n));
      return send(res, 200, { code: 0, data: { items, total: filtered.length, unread: unreadCount(), page, pageSize } });
    }

    if (method === 'POST' && path === '/api/notifications/read-all') {
      const body = await readBody(req);
      const type = body.type || 'all';
      let updated = 0;
      for (const n of state.notifications) {
        if ((type === 'all' || n.type === type) && !n.read) { n.read = true; updated += 1; }
      }
      return send(res, 200, { code: 0, data: { unread: unreadCount(), updated } });
    }

    m = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
    if (m && method === 'POST') {
      const id = decodeURIComponent(m[1]);
      const n = state.notifications.find((x) => x.id === id);
      if (!n) return send(res, 404, { code: 404, message: '通知不存在' });
      n.read = true;
      return send(res, 200, { code: 0, data: { id, read: true, unread: unreadCount() } });
    }

    return send(res, 404, { code: 404, message: 'not found' });
  });

  return {
    server,
    state,
    start(port) {
      return new Promise((resolve) => server.listen(port || 0, '127.0.0.1', () => resolve(server.address().port)));
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
    reset() {
      state.goods = seedGoods();
      state.nextGoodsId = 100;
      state.notifications = seedNotifications();
      state.listDelays = [];
      state.failNextList = 0;
      state.emptyNextList = 0;
      state.failNextUnread = 0;
      state.failNextReadAll = 0;
    }
  };
}

module.exports = { createServer, seedGoods, seedNotifications };

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const app = createServer();
  app.start(port).then((p) => {
    console.log('mock server listening on http://127.0.0.1:' + p);
  });
}
