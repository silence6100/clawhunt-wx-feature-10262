// 通知设置页（参考解）：免打扰开关、静音时段开关与起止时间，写入本地存储 notify_prefs。
const prefsUtil = require('../../utils/notify-prefs.js');

Page({
  data: {
    dnd: false,
    quietEnabled: false,
    quietStart: '22:00',
    quietEnd: '08:00'
  },

  onLoad() {
    this.syncFromStorage();
  },

  syncFromStorage() {
    const p = prefsUtil.loadPrefs();
    this.setData({ dnd: p.dnd, quietEnabled: p.quietEnabled, quietStart: p.quietStart, quietEnd: p.quietEnd });
    return p;
  },

  currentPrefs() {
    const d = this.data;
    return { dnd: !!d.dnd, quietEnabled: !!d.quietEnabled, quietStart: d.quietStart, quietEnd: d.quietEnd };
  },

  persist(next) {
    const saved = prefsUtil.savePrefs(next);
    this.setData({ dnd: saved.dnd, quietEnabled: saved.quietEnabled, quietStart: saved.quietStart, quietEnd: saved.quietEnd });
    return saved;
  },

  onToggleDnd() {
    const cur = this.currentPrefs();
    return this.persist(Object.assign({}, cur, { dnd: !cur.dnd }));
  },

  onToggleQuiet() {
    const cur = this.currentPrefs();
    return this.persist(Object.assign({}, cur, { quietEnabled: !cur.quietEnabled }));
  },

  onTimeChange(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const field = ds.field;
    const value = e && e.detail && e.detail.value;
    if (field !== 'quietStart' && field !== 'quietEnd') return;
    if (!prefsUtil.isValidTime(value)) {
      wx.showToast({ title: '时间格式应为 HH:MM', icon: 'none' });
      return;
    }
    const cur = this.currentPrefs();
    cur[field] = value;
    this.persist(cur);
  }
});
