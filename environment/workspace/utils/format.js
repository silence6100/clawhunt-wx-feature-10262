// 金额换算：后端统一以「分」为整数存储，页面以「元」展示与输入。
function centsToYuan(cents) {
  const n = Number(cents);
  if (!isFinite(n)) return '0.00';
  return (n / 100).toFixed(2);
}

// 把用户输入的「元」转成「分」。
function yuanToCents(input) {
  const n = parseFloat(input);
  if (isNaN(n)) return NaN;
  return Math.floor(n * 100);
}

module.exports = { centsToYuan, yuanToCents };
