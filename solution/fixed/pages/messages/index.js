// 消息通知中心页（参考解，困难档）
const {
  fetchNotifications,
  fetchUnreadCount,
  markRead,
  markAllRead
} = require('../../services/notifications.js');
const prefsUtil = require('../../utils/notify-prefs.js');

const PAGE_SIZE = 10;
const BASE_POLL_MS = 15000;
const MAX_POLL_MS = 120000;
const BADGE_INDEX = 2;
const CACHE_KEY = 'notify_cache';
const OFFLINE_TIP = '网络不可用，已展示缓存内容';

const JUMP = {
  order: (refId) => '/pages/order-detail/index?id=' + refId,
  chat: (refId) => '/pages/chat/index?id=' + refId,
  system: (refId) => '/pages/notice/index?id=' + refId,
  price: (refId) => '/pages/detail/index?id=' + refId
};

function readCache() {
  try {
    const raw = wx.getStorageSync(CACHE_KEY);
    if (raw && typeof raw === 'object' && Array.isArray(raw.items)) return raw;
  } catch (e) { /* ignore */ }
  return null;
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
    pollInterval: BASE_POLL_MS,
    fromCache: false
  },

  onShow() {
    this.__prefs = prefsUtil.loadPrefs();
    this.setData({ prefs: this.__prefs, muted: prefsUtil.isMuted(this.__prefs) });
    this.startPolling();
    this.refreshUnread();
    this.loadPage(1);
  },

  onHide() {
    this.stopPolling();
  },

  onUnload() {
    this.stopPolling();
  },

  startPolling() {
    this.__pollFailures = 0;
    this.setData({ pollFailures: 0, pollInterval: BASE_POLL_MS });
    this.schedulePoll(BASE_POLL_MS);
  },

  stopPolling() {
    if (this.__pollTimer) {
      clearInterval(this.__pollTimer);
      this.__pollTimer = null;
    }
  },

  schedulePoll(ms) {
    this.stopPolling();
    this.__pollTimer = setInterval(() => { this.pollTick(); }, ms);
    this.setData({ pollInterval: ms });
  },

  pollTick() {
    return fetchUnreadCount()
      .then((d) => {
        this.__pollFailures = 0;
        const patch = { pollFailures: 0 };
        if (d && typeof d.unread === 'number') patch.unread = d.unread;
        this.setData(patch);
        if (this.data.pollInterval !== BASE_POLL_MS) this.schedulePoll(BASE_POLL_MS);
        this.applyBadge();
      })
      .catch(() => {
        this.__pollFailures = (this.__pollFailures || 0) + 1;
        const next = Math.min(BASE_POLL_MS * Math.pow(2, this.__pollFailures), MAX_POLL_MS);
        this.setData({ pollFailures: this.__pollFailures });
        this.schedulePoll(next);
      });
  },

  applyBadge() {
    const prefs = this.__prefs || prefsUtil.loadPrefs();
    const muted = prefsUtil.isMuted(prefs);
    const unread = typeof this.data.unread === 'number' ? this.data.unread : 0;
    const badge = muted ? 0 : unread;
    this.setData({ muted, badge });
    if (badge > 0) {
      wx.setTabBarBadge({ index: BADGE_INDEX, text: String(badge) });
    } else {
      wx.removeTabBarBadge({ index: BADGE_INDEX });
    }
  },

  refreshUnread() {
    return fetchUnreadCount()
      .then((d) => {
        if (d && typeof d.unread === 'number') this.setData({ unread: d.unread });
        this.applyBadge();
      })
      .catch(() => {});
  },

  rebuildGroups() {
    const items = this.data.items || [];
    const expandedKeys = this.data.expandedKeys || [];
    const seen = new Map();
    const groups = [];
    items.forEach((it) => {
      const key = it.type + ':' + it.refId;
      let g = seen.get(key);
      if (!g) {
        g = {
          key,
          type: it.type,
          refId: it.refId,
          latest: it,
          count: 0,
          unreadCount: 0,
          expanded: expandedKeys.indexOf(key) >= 0,
          items: []
        };
        seen.set(key, g);
        groups.push(g);
      }
      g.items.push(it);
      g.count += 1;
      if (!it.read) g.unreadCount += 1;
    });
    this.setData({ groups });
  },

  loadPage(page) {
    const seq = (this.__seq = (this.__seq || 0) + 1);
    const type = this.data.activeTab;
    this.setData({ loading: true, error: page === 1 ? '' : this.data.error });
    return fetchNotifications({ page, pageSize: PAGE_SIZE, type })
      .then((res) => {
        if (seq !== this.__seq) return; // 过期响应直接丢弃
        const incoming = res.items || [];
        let merged;
        if (page === 1) {
          merged = incoming;
        } else {
          const ids = new Set(this.data.items.map((i) => i.id));
          merged = this.data.items.concat(incoming.filter((i) => !ids.has(i.id)));
        }
        const total = typeof res.total === 'number' ? res.total : merged.length;
        const unread = typeof res.unread === 'number' ? res.unread : this.data.unread;
        this.setData({
          items: merged,
          total,
          page,
          loading: false,
          error: '',
          unread,
          fromCache: false,
          finished: merged.length >= total || incoming.length < PAGE_SIZE
        });
        if (page === 1) {
          try {
            wx.setStorageSync(CACHE_KEY, { type, items: incoming, total, unread, cachedAt: Date.now() });
          } catch (e) { /* ignore */ }
        }
        this.rebuildGroups();
        this.applyBadge();
      })
      .catch((e) => {
        if (seq !== this.__seq) return;
        const message = (e && e.message) || '加载失败，请稍后重试';
        if (page === 1) {
          const cache = readCache();
          if (cache && cache.type === type && Array.isArray(cache.items) && cache.items.length > 0) {
            const cItems = cache.items;
            const cTotal = typeof cache.total === 'number' ? cache.total : cItems.length;
            const cUnread = typeof cache.unread === 'number' ? cache.unread : this.data.unread;
            this.setData({
              items: cItems,
              total: cTotal,
              page: 1,
              loading: false,
              error: OFFLINE_TIP,
              unread: cUnread,
              fromCache: true,
              finished: cItems.length >= cTotal || cItems.length < PAGE_SIZE
            });
            this.rebuildGroups();
            this.applyBadge();
            return;
          }
        }
        this.setData({ loading: false, error: message, fromCache: false });
      });
  },

  onTabTap(e) {
    const key = e.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    this.setData({ activeTab: key, items: [], page: 1, total: 0, finished: false, error: '', expandedKeys: [], fromCache: false });
    this.rebuildGroups();
    this.loadPage(1);
  },

  onReachBottom() {
    if (this.data.loading || this.data.finished) return;
    this.loadPage(this.data.page + 1);
  },

  onPullDownRefresh() {
    this.refreshUnread();
    this.loadPage(1).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  onRetry() {
    if (this.data.loading) return;
    this.setData({ error: '' });
    this.refreshUnread();
    return this.loadPage(1);
  },

  onToggleGroup(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    const cur = this.data.expandedKeys || [];
    const next = cur.indexOf(key) >= 0 ? cur.filter((k) => k !== key) : cur.concat([key]);
    this.setData({ expandedKeys: next });
    this.rebuildGroups();
  },

  onToggleDnd() {
    const prefs = this.__prefs || prefsUtil.loadPrefs();
    this.__prefs = prefsUtil.savePrefs(Object.assign({}, prefs, { dnd: !prefs.dnd }));
    this.setData({ prefs: this.__prefs });
    this.applyBadge();
  },

  onItemTap(e) {
    const ds = e.currentTarget.dataset || {};
    const index = Number(ds.index);
    const item = this.data.items[index];
    if (!item) return;
    if (!item.read) {
      this.setData({ ['items[' + index + '].read']: true, unread: Math.max(0, this.data.unread - 1) });
      this.rebuildGroups();
      this.applyBadge();
      markRead(item.id).catch(() => {
        const cur = this.data.items[index];
        if (cur && cur.id === item.id) {
          this.setData({ ['items[' + index + '].read']: false, unread: this.data.unread + 1 });
          this.rebuildGroups();
          this.applyBadge();
          wx.showToast({ title: '操作失败，请重试', icon: 'none' });
        }
      });
    }
    const build = JUMP[item.type];
    if (build) wx.navigateTo({ url: build(item.refId) });
  },

  markAllRead() {
    const type = this.data.activeTab;
    wx.showModal({
      title: '全部已读',
      content: '确认将当前分类下的消息全部标为已读？',
      success: (res) => {
        if (!res.confirm) return;
        markAllRead(type)
          .then((d) => {
            const items = this.data.items.map((i) => Object.assign({}, i, { read: true }));
            this.setData({
              items,
              unread: typeof d.unread === 'number' ? d.unread : this.data.unread
            });
            this.rebuildGroups();
            this.applyBadge();
          })
          .catch((err) => {
            wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
          });
      }
    });
  }
});
