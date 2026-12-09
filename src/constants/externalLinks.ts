/**
 * 外部表单入口配置。
 * - 换证登记表链接（腾讯文档收集表）；置空字符串则不渲染「我要换证」按钮
 * - 是否展示由后台赛事的 show_cert_exchange 开关控制
 */
export const CERT_EXCHANGE_FORM_URL =
  process.env.TARO_APP_CERT_EXCHANGE_FORM_URL ??
  'https://docs.qq.com/form/page/DTG9Yd2VTdEp5aHdM'
