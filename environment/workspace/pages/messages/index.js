// 消息通知中心页（骨架，待实现）。对外契约见 instruction.md。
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

    // 困难档扩展字段
    groups: [],
    expandedKeys: [],
    prefs: { dnd: false, quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' },
    muted: false,
    badge: 0,
    pollFailures: 0,
    pollInterval: 15000,
    fromCache: false
  },

  onShow() {},

  onHide() {},

  onUnload() {},

  onTabTap(e) {},

  onReachBottom() {},

  onPullDownRefresh() {},

  onItemTap(e) {},

  markAllRead() {},

  // 困难档扩展方法
  onToggleGroup(e) {},

  onRetry() {},

  onToggleDnd() {}
});
