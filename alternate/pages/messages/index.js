// 第二实现：消息通知中心页（独立写法：对象表分组、内联偏好读写、restartTimer、整数组更新）。
const api = require('../../services/notifications.js');

const TAB_KEYS = ['all', 'order', 'chat', 'price', 'system'];
const PAGE_SIZE = 10;
const TICK_BASE = 15000;
const TICK_CAP = 120000;
const BADGE_TAB = 2;
const CACHE_STORE = 'notify_cache';
const PREFS_STORE = 'notify_prefs';
const TARGETS = {
  order: 'order-detail',
  chat: 'chat',
  system: 'notice',
  price: 'detail'
};

function parseHm(s) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(s || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function readPrefs() {
  let raw;
  try { raw = wx.getStorageSync(PREFS_STORE); } catch (e) { raw = null; }
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    dnd: !!p.dnd,
    quietEnabled: !!p.quietEnabled,
    quietStart: parseHm(p.quietStart) === null ? '22:00' : p.quietStart,
    quietEnd: parseHm(p.quietEnd) === null ? '08:00' : p.quietEnd
  };
}

function writePrefs(p) {
  const next = Object.assign({}, p);
  try { wx.setStorageSync(PREFS_STORE, next); } catch (e) { /* ignore */ }
  return next;
}

function mutedNow(p) {
  if (p.dnd) return true;
  if (!p.quietEnabled) return false;
  const s = parseHm(p.quietStart);
  const e = parseHm(p.quietEnd);
  if (s === null || e === null || s === e) return false;
  const d = new Date();
  const cur = d.getHours() * 60 + d.getMinutes();
  return s < e ? (cur >= s && cur < e) : (cur >= s || cur < e);
}

function loadCache() {
  try {
    const raw = wx.getStorageSync(CACHE_STORE);
    if (raw && typeof raw === 'object' && Array.isArray(raw.items)) return raw;
  } catch (e) { /* ignore */ }
  return null;
}

function saveCache(entry) {
  try { wx.setStorageSync(CACHE_STORE, entry); } catch (e) { /* ignore */ }
}

Page({
  data: {
    tabs: [
      { key: 'all', label: '全部' },
      { key: 'order', label: '订单' },
      { key: 'chat', label: '互动' },
      { key: 'price', label: '价格' },
      { key: 'system', label: '系统' }
    ],
    activeTab: 'all',
    items: [],
    page: 1,
    total: 0,
    unread: 0,
    loading: false,
    finished: false,
    error: '',

    groups: [],
    expandedKeys: [],
    prefs: { dnd: false, quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' },
    muted: false,
    badge: 0,
    pollFailures: 0,
    pollInterval: TICK_BASE,
    fromCache: false
  },

  onShow() {
    const p = readPrefs();
    this._prefs = p;
    this.setData({ prefs: p, muted: mutedNow(p) });
    this.restartTimer(TICK_BASE, true);
    this.syncUnread();
    this.fetchPage(1);
  },

  onHide() {
    this.killTimer();
  },

  onUnload() {
    this.killTimer();
  },

  killTimer() {
    if (this._timer !== null && this._timer !== undefined) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  restartTimer(ms, resetFailures) {
    this.killTimer();
    if (resetFailures) {
      this._fails = 0;
      this.setData({ pollFailures: 0 });
    }
    this._timer = setInterval(() => { this.tick(); }, ms);
    this.setData({ pollInterval: ms });
  },

  tick() {
    return api.fetchUnreadCount().then((r) => {
      this._fails = 0;
      const patch = { pollFailures: 0 };
      if (r && typeof r.unread === 'number') patch.unread = r.unread;
      this.setData(patch);
      if (this.data.pollInterval !== TICK_BASE) this.restartTimer(TICK_BASE, false);
      this.refreshBadge();
    }).catch(() => {
      this._fails = (this._fails || 0) + 1;
      const wait = Math.min(TICK_BASE * Math.pow(2, this._fails), TICK_CAP);
      this.setData({ pollFailures: this._fails });
      this.restartTimer(wait, false);
    });
  },

  refreshBadge() {
    const p = this._prefs || readPrefs();
    const muted = mutedNow(p);
    const badge = muted ? 0 : (Number(this.data.unread) || 0);
    this.setData({ muted, badge });
    if (badge > 0) wx.setTabBarBadge({ index: BADGE_TAB, text: String(badge) });
    else wx.removeTabBarBadge({ index: BADGE_TAB });
  },

  syncUnread() {
    return api.fetchUnreadCount().then((r) => {
      if (r && typeof r.unread === 'number') this.setData({ unread: r.unread });
      this.refreshBadge();
    }).catch(() => {});
  },

  regroup() {
    const expanded = this.data.expandedKeys || [];
    const table = {};
    const order = [];
    (this.data.items || []).forEach((it) => {
      const key = it.type + ':' + it.refId;
      if (!table[key]) {
        table[key] = {
          key,
          type: it.type,
          refId: it.refId,
          latest: it,
          count: 0,
          unreadCount: 0,
          expanded: expanded.indexOf(key) >= 0,
          items: []
        };
        order.push(key);
      }
      table[key].items.push(it);
      table[key].count += 1;
      if (!it.read) table[key].unreadCount += 1;
    });
    this.setData({ groups: order.map((k) => table[k]) });
  },

  fetchPage(pageNo) {
    const token = (this._token || 0) + 1;
    this._token = token;
    const type = TAB_KEYS.indexOf(this.data.activeTab) >= 0 ? this.data.activeTab : 'all';
    this.setData({ loading: true, error: pageNo === 1 ? '' : this.data.error });
    return api.fetchNotifications({ page: pageNo, pageSize: PAGE_SIZE, type }).then((res) => {
      if (token !== this._token) return;
      const incoming = res.items || [];
      const byId = new Map();
      if (pageNo > 1) this.data.items.forEach((it) => byId.set(it.id, it));
      incoming.forEach((it) => { if (!byId.has(it.id)) byId.set(it.id, it); });
      const items = Array.from(byId.values());
      const total = typeof res.total === 'number' ? res.total : items.length;
      const unread = typeof res.unread === 'number' ? res.unread : this.data.unread;
      this.setData({
        items,
        total,
        page: pageNo,
        loading: false,
        error: '',
        unread,
        fromCache: false,
        finished: items.length >= total || incoming.length < PAGE_SIZE
      });
      if (pageNo === 1) saveCache({ type, items: incoming, total, unread, cachedAt: Date.now() });
      this.regroup();
      this.refreshBadge();
    }).catch((err) => {
      if (token !== this._token) return;
      if (pageNo === 1) {
        const cache = loadCache();
        if (cache && cache.type === type && cache.items.length > 0) {
          const cTotal = typeof cache.total === 'number' ? cache.total : cache.items.length;
          this.setData({
            items: cache.items,
            total: cTotal,
            page: 1,
            loading: false,
            error: '网络不可用，已展示缓存内容',
            unread: typeof cache.unread === 'number' ? cache.unread : this.data.unread,
            fromCache: true,
            finished: cache.items.length >= cTotal || cache.items.length < PAGE_SIZE
          });
          this.regroup();
          this.refreshBadge();
          return;
        }
      }
      this.setData({ loading: false, error: (err && err.message) || '加载失败，请稍后重试', fromCache: false });
    });
  },

  onTabTap(e) {
    const key = e.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    this.setData({ activeTab: key, items: [], page: 1, total: 0, finished: false, error: '', expandedKeys: [], fromCache: false });
    this.regroup();
    this.fetchPage(1);
  },

  onReachBottom() {
    if (this.data.loading || this.data.finished) return;
    this.fetchPage(this.data.page + 1);
  },

  onPullDownRefresh() {
    this.syncUnread();
    this.fetchPage(1).then(() => { wx.stopPullDownRefresh(); });
  },

  onRetry() {
    if (this.data.loading) return;
    this.setData({ error: '' });
    this.syncUnread();
    return this.fetchPage(1);
  },

  onToggleGroup(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    const cur = this.data.expandedKeys || [];
    this.setData({ expandedKeys: cur.indexOf(key) >= 0 ? cur.filter((k) => k !== key) : cur.concat([key]) });
    this.regroup();
  },

  onToggleDnd() {
    const cur = this._prefs || readPrefs();
    this._prefs = writePrefs(Object.assign({}, cur, { dnd: !cur.dnd }));
    this.setData({ prefs: this._prefs });
    this.refreshBadge();
  },

  onItemTap(e) {
    const ds = e.currentTarget.dataset || {};
    const idx = Number(ds.index);
    const target = this.data.items[idx];
    if (!target) return;
    if (!target.read) {
      const next = this.data.items.map((it, i) => (i === idx ? Object.assign({}, it, { read: true }) : it));
      this.setData({ items: next, unread: this.data.unread > 0 ? this.data.unread - 1 : 0 });
      this.regroup();
      this.refreshBadge();
      api.markRead(target.id).catch(() => {
        const cur = this.data.items[idx];
        if (cur && cur.id === target.id) {
          const rollback = this.data.items.map((it, i) => (i === idx ? Object.assign({}, it, { read: false }) : it));
          this.setData({ items: rollback, unread: this.data.unread + 1 });
          this.regroup();
          this.refreshBadge();
          wx.showToast({ title: '操作失败，请重试', icon: 'none' });
        }
      });
    }
    const pageName = TARGETS[target.type];
    if (pageName) wx.navigateTo({ url: '/pages/' + pageName + '/index?id=' + target.refId });
  },

  markAllRead() {
    const type = this.data.activeTab;
    wx.showModal({
      title: '全部已读',
      content: '确认将当前分类下的消息全部标为已读？',
      success: (res) => {
        if (!res || !res.confirm) return;
        api.markAllRead(type).then((r) => {
          const next = this.data.items.map((it) => Object.assign({}, it, { read: true }));
          this.setData({ items: next, unread: typeof r.unread === 'number' ? r.unread : this.data.unread });
          this.regroup();
          this.refreshBadge();
        }).catch((err) => {
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
        });
      }
    });
  }
});
