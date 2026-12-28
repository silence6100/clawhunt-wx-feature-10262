// Promise 化的请求封装：统一拼接 baseUrl、校验业务码、归一化错误。
// 约定后端响应：{ code: 0, data: ... } 表示成功；非 0 或 HTTP 4xx/5xx 为失败。
const config = require('../config.js');

function normalizeError(res) {
  const body = res && res.data && typeof res.data === 'object' ? res.data : {};
  return {
    code: typeof body.code === 'number' ? body.code : (res ? res.statusCode : -1),
    message: body.message || '请求失败，请稍后重试',
    statusCode: res ? res.statusCode : -1
  };
}

function request(options) {
  const opts = options || {};
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.baseUrl + opts.url,
      method: (opts.method || 'GET').toUpperCase(),
      data: opts.data,
      header: Object.assign({ 'content-type': 'application/json' }, opts.header || {}),
      timeout: opts.timeout || config.timeout,
      success(res) {
        const body = res && typeof res.data === 'object' ? res.data : null;
        if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
          resolve(body.data);
          return;
        }
        reject(normalizeError(res));
      },
      fail(err) {
        reject({ code: -1, message: '网络异常，请稍后重试', raw: err });
      }
    });
  });
}

module.exports = { request, normalizeError };
