// 通知相关接口调用，统一走 utils/request。
const { request } = require('../utils/request.js');

function fetchNotifications(params) {
  const p = params || {};
  const query = 'page=' + (p.page || 1) + '&pageSize=' + (p.pageSize || 10) + '&type=' + (p.type || 'all');
  return request({ url: '/api/notifications?' + query });
}

function fetchUnreadCount() {
  return request({ url: '/api/notifications/unread-count' });
}

function markRead(id) {
  return request({ url: '/api/notifications/' + encodeURIComponent(id) + '/read', method: 'POST' });
}

function markAllRead(type) {
  return request({ url: '/api/notifications/read-all', method: 'POST', data: { type: type || 'all' } });
}

module.exports = { fetchNotifications, fetchUnreadCount, markRead, markAllRead };
