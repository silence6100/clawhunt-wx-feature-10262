// 发布/编辑表单校验。返回空字符串表示通过，否则返回给用户看的提示文案。
function validateTitle(title) {
  if (!title) return '请填写商品标题';
  return '';
}

function validateDescription(description) {
  return '';
}

function validatePrice(priceYuan) {
  const n = parseFloat(priceYuan);
  if (isNaN(n)) return '请输入正确的价格';
  return '';
}

// 返回第一个不通过的提示；全部通过返回 ''。
function validateForm(form) {
  const f = form || {};
  return (
    validateTitle(f.title) ||
    validateDescription(f.description) ||
    validatePrice(f.priceYuan) ||
    ''
  );
}

module.exports = { validateTitle, validateDescription, validatePrice, validateForm };
