// 发布闲置页（既有功能）：表单填写 → 校验 → POST /api/goods。
const { createGoods } = require('../../services/goods.js');
const { validateForm } = require('../../utils/validators.js');
const { yuanToCents } = require('../../utils/format.js');

const CATEGORIES = [
  { key: 'book', label: '教材' },
  { key: 'digital', label: '数码' },
  { key: 'sport', label: '运动' },
  { key: 'life', label: '生活' }
];

Page({
  data: {
    categories: CATEGORIES,
    form: { title: '', description: '', priceYuan: '', category: 'book' },
    errors: '',
    submitting: false
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ ['form.' + field]: e.detail.value, errors: '' });
  },

  onCategoryTap(e) {
    const key = e.currentTarget.dataset.key;
    if (key) this.setData({ 'form.category': key });
  },

  submit() {
    if (this.data.submitting) return;
    const form = this.data.form;
    const msg = validateForm(form);
    if (msg) {
      this.setData({ errors: msg });
      wx.showToast({ title: msg, icon: 'none' });
      return;
    }
    const priceCents = yuanToCents(form.priceYuan);
    if (!isFinite(priceCents) || priceCents <= 0) {
      const m = '价格必须大于 0';
      this.setData({ errors: m });
      wx.showToast({ title: m, icon: 'none' });
      return;
    }
    this.setData({ submitting: true, errors: '' });
    return createGoods({
      title: form.title.trim(),
      description: form.description,
      priceCents: priceCents,
      category: form.category,
      images: []
    }).then(() => {
      this.setData({ submitting: false });
      wx.showToast({ title: '发布成功', icon: 'success' });
      wx.navigateBack();
    }).catch((e) => {
      const m = (e && e.message) || '发布失败，请稍后重试';
      this.setData({ submitting: false, errors: m });
      wx.showToast({ title: m, icon: 'none' });
    });
  }
});
