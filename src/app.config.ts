import { ROUTES, TAB_BAR_CONFIG } from './constants/routes'

export default defineAppConfig({
  pages: [
    ROUTES.INDEX,
    'pages/training/index',
    'pages/activity-zone/index',
    'pages/activity-zone/detail',
    ROUTES.PROFILE,
  ],
  subPackages: [
    {
      root: 'pages/auth',
      pages: ['index'],
    },
    {
      root: 'pages/zones',
      pages: ['index'],
    },
    {
      root: 'pages/orders',
      pages: ['index'],
    },
    {
      root: 'pages/registration',
      pages: ['index', 'category', 'notice', 'form', 'form-sangfor', 'xuexin-guide', 'confirm'],
    },
    {
      root: 'pages/h3c',
      pages: ['index', 'form', 'exam-booking/index'],
    },
    {
      root: 'pages/nisp',
      pages: ['index', 'form'],
    },
    {
      root: 'pages/sangfor',
      pages: ['index', 'form', 'detail'],
    },
    {
      root: 'pages/cert-exchange',
      pages: ['index', 'result'],
    },
    {
      root: 'pages/renshe',
      pages: ['index', 'form'],
    },
    {
      root: 'pages/payment',
      pages: ['result'],
    },
    {
      root: 'pages/order-detail',
      pages: ['index'],
    },
    {
      root: 'pages/service',
      pages: ['index'],
    },
    {
      root: 'pages/ai-consult',
      pages: ['index'],
    },
    {
      root: 'pages/webview',
      pages: ['index'],
    },
    {
      root: 'pages/quiz',
      pages: ['index', 'questions', 'practice', 'prepare', 'libraries', 'history', 'mock', 'exam-history', 'wrong-book', 'collections', 'checkin', 'stats', 'question-select'],
    },
    {
      root: 'pages/mine',
      pages: ['profile', 'feedback', 'personal-info', 'personal-info-list', 'edit-profile', 'points', 'agreements', 'about', 'collections', 'exam-query', 'share', 'deactivate', 'exam-intention', 'contact-teachers', 'registrations', 'registration-detail', 'points-history', 'video-codes', 'video-login'],
    },
    {
      root: 'pages/competition',
      pages: ['detail', 'attachment'],
    },
    {
      root: 'pages/classroom',
      pages: ['join', 'detail', 'quiz', 'result'],
    },
    {
      root: 'pages/agreement',
      pages: ['view'],
    },
  ],
  // 跳转其他小程序需要先声明 appid（腾讯文档 / 金数据，换证登记表用）
  navigateToMiniProgramAppIdList: ['wxd45c635d754dbf59', 'wx34b0738d0eef5f78'],
  tabBar: {
    custom: true,
    color: '#999999',
    selectedColor: '#1677FF',
    backgroundColor: '#ffffff',
    borderStyle: 'white',
    list: TAB_BAR_CONFIG.map(tab => ({
      pagePath: tab.key,
      text: tab.label,
      iconPath: `assets/icons/${tab.icon}.png`,
      selectedIconPath: `assets/icons/${tab.icon}-active.png`,
    })),
  },
  window: {
    navigationStyle: 'custom',
    backgroundColor: '#F0F5FF',
  },
})
