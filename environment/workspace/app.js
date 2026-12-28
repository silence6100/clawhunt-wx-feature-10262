App({
  globalData: {
    user: null,
    baseUrl: ''
  },
  onLaunch() {
    // 真实小程序里这里会做登录与用户信息拉取；评测环境不联网，仅保留占位。
    this.globalData.user = { id: 'u_1001', nickname: '校园用户' };
  }
});
