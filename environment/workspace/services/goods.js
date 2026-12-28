// 商品相关的接口调用，统一走 utils/request。
const { request } = require('../utils/request.js');

function fetchGoodsList(page, pageSize) {
  return request({ url: '/api/goods?page=' + page + '&pageSize=' + pageSize });
}

function fetchGoodsDetail(id) {
  return request({ url: '/api/goods/' + encodeURIComponent(id) });
}

function createGoods(payload) {
  return request({ url: '/api/goods', method: 'POST', data: payload });
}

function updateGoods(id, payload) {
  return request({ url: '/api/goods/' + encodeURIComponent(id), method: 'PUT', data: payload });
}

module.exports = { fetchGoodsList, fetchGoodsDetail, createGoods, updateGoods };
