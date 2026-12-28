// 第二实现：通知接口封装（统一 call 辅助函数 + URLSearchParams 拼接）。
const { request } = require('../utils/request.js');

function call(path, method, data) {
  return request({ url: path, method: method || 'GET', data });
}

function fetchNotifications(params) {
  const p = Object.assign({ page: 1, pageSize: 10, type: 'all' }, params || {});
  const qs = new URLSearchParams({ page: String(p.page), pageSize: String(p.pageSize), type: String(p.type) });
  return call('/api/notifications?' + qs.toString());
}

function fetchUnreadCount() {
  return call('/api/notifications/unread-count');
}

function markRead(id) {
  return call('/api/notifications/' + encodeURIComponent(id) + '/read', 'POST');
}

function markAllRead(type) {
  return call('/api/notifications/read-all', 'POST', { type: type || 'all' });
}

module.exports = { fetchNotifications, fetchUnreadCount, markRead, markAllRead };
