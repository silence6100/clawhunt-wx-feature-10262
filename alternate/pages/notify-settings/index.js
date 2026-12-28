// 第二实现：通知设置页（不依赖 utils/notify-prefs.js，直接读写本地存储 notify_prefs）。
const STORE = 'notify_prefs';
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function read() {
  let raw;
  try { raw = wx.getStorageSync(STORE); } catch (e) { raw = null; }
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    dnd: !!p.dnd,
    quietEnabled: !!p.quietEnabled,
    quietStart: TIME_RE.test(p.quietStart) ? p.quietStart : '22:00',
    quietEnd: TIME_RE.test(p.quietEnd) ? p.quietEnd : '08:00'
  };
}

Page({
  data: {
    dnd: false,
    quietEnabled: false,
    quietStart: '22:00',
    quietEnd: '08:00'
  },

  onLoad() {
    this.load();
  },

  load() {
    const p = read();
    this.setData(p);
    return p;
  },

  save(patch) {
    const next = Object.assign(read(), patch);
    try { wx.setStorageSync(STORE, next); } catch (e) { /* ignore */ }
    this.setData(next);
    return next;
  },

  onToggleDnd() {
    return this.save({ dnd: !this.data.dnd });
  },

  onToggleQuiet() {
    return this.save({ quietEnabled: !this.data.quietEnabled });
  },

  onTimeChange(e) {
    const field = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.field;
    const value = e && e.detail && e.detail.value;
    if (field !== 'quietStart' && field !== 'quietEnd') return;
    if (typeof value !== 'string' || !TIME_RE.test(value)) {
      wx.showToast({ title: '时间格式应为 HH:MM', icon: 'none' });
      return;
    }
    const patch = {};
    patch[field] = value;
    this.save(patch);
  }
});
