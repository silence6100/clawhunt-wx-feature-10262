// 运行配置：baseUrl 由本地 mock 服务在测试时注入，默认指向本机 3000 端口。
const config = {
  baseUrl: 'http://127.0.0.1:3000',
  timeout: 10000
};

module.exports = config;
