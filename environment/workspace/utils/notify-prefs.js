// 通知偏好（免打扰开关 / 静音时段）本地持久化工具（既有工具，可直接复用）。
// 存储键：notify_prefs
// 存储值：{ dnd:boolean, quietEnabled:boolean, quietStart:'HH:MM', quietEnd:'HH:MM' }
// 静音判定：dnd 为 true，或 quietEnabled 为 true 且当前本地时间落在 [quietStart, quietEnd) 内。
//   - 跨零点（quietStart > quietEnd）时覆盖 [quietStart, 24:00) ∪ [00:00, quietEnd)；
//   - quietStart === quietEnd 视为空窗口（不静音）。
'use strict';

const STORAGE_KEY = 'notify_prefs';
const DEFAULTS = { dnd: false, quietEnabled: false, quietStart: '22:00', quietEnd: '08:00' };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidTime(v) {
  return typeof v === 'string' && TIME_RE.test(v);
}

function normalizePrefs(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    dnd: !!p.dnd,
    quietEnabled: !!p.quietEnabled,
    quietStart: isValidTime(p.quietStart) ? p.quietStart : DEFAULTS.quietStart,
    quietEnd: isValidTime(p.quietEnd) ? p.quietEnd : DEFAULTS.quietEnd
  };
}

function loadPrefs() {
  try {
    return normalizePrefs(wx.getStorageSync(STORAGE_KEY));
  } catch (e) {
    return normalizePrefs(null);
  }
}

function savePrefs(prefs) {
  const next = normalizePrefs(prefs);
  try {
    wx.setStorageSync(STORAGE_KEY, next);
  } catch (e) { /* 存储失败时仍返回规范化结果 */ }
  return next;
}

function toMinutes(hhmm) {
  const parts = String(hhmm).split(':');
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function isQuietNow(prefs, now) {
  const p = normalizePrefs(prefs);
  if (!p.quietEnabled) return false;
  const start = toMinutes(p.quietStart);
  const end = toMinutes(p.quietEnd);
  if (start === end) return false;
  const d = now || new Date();
  const cur = d.getHours() * 60 + d.getMinutes();
  if (start < end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

function isMuted(prefs, now) {
  const p = normalizePrefs(prefs);
  return !!p.dnd || isQuietNow(p, now || new Date());
}

module.exports = {
  STORAGE_KEY,
  DEFAULTS,
  TIME_RE,
  isValidTime,
  normalizePrefs,
  loadPrefs,
  savePrefs,
  isQuietNow,
  isMuted
};
