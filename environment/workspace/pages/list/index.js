const { fetchGoodsList } = require('../../services/goods.js');

const PAGE_SIZE = 10;

Page({
  data: {
    items: [],
    page: 1,
    total: 0,
    loading: false,
    finished: false
  },

  onLoad() {
    this.loadPage(1);
  },

  onPullDownRefresh() {
    this.loadPage(1).then(() => {
      if (wx.stopPullDownRefresh) wx.stopPullDownRefresh();
    });
  },

  onReachBottom() {
    if (this.data.loading || this.data.finished) return;
    this.loadPage(this.data.page + 1);
  },

  loadPage(page) {
    this.setData({ loading: true });
    return fetchGoodsList(page, PAGE_SIZE)
      .then((res) => {
        const items = res.items || [];
        const merged = page === 1 ? items : this.data.items.concat(items);
        this.setData({
          items: merged,
          page: page,
          total: res.total || 0,
          finished: merged.length >= (res.total || 0) || items.length < PAGE_SIZE,
          loading: false
        });
        return res;
      })
      .catch(() => {
        this.setData({ loading: false });
      });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/index?id=' + id });
  },

  goPublish() {
    wx.navigateTo({ url: '/pages/publish/index' });
  }
});
