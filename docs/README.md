# 智优学小程序（Platform）交付文档

本文档是 Platform 前端源码的交付说明入口，介绍项目结构、环境配置、构建与测试方式，并提供各功能文档的索引。

## 一、项目概览

Platform 是智优学平台的微信小程序前端，使用 Taro 4.2 + React 18 + TypeScript + SCSS Modules + NutUI 开发，主要包含：

- **首页**：内容聚合、Banner、资讯、快捷入口；
- **认证专区与报名**：H3C、深信服、NISP、人社（三级、五级）认证报名与认证换证中心；
- **学习**：课程、课堂、课程资料与文档预览；
- **活动与竞赛**：活动专区、竞赛、英才计划；
- **题库**：题库目录、练习、模拟考试、错题本、收藏、打卡与统计；
- **积分商城与订单**：积分兑换、订单与付款进度；
- **个人中心**：个人资料、我的报名、协议、客服与 AI 咨询等。

## 二、技术栈

| 项目 | 说明 |
|---|---|
| 框架 | Taro 4.2 + React 18 |
| 语言 | TypeScript 5.4（严格模式，`noEmit`） |
| 构建 | Taro Vite Runner |
| 样式 | SCSS Modules + 全局设计令牌（`src/styles`） |
| 组件库 | `@nutui/nutui-react-taro` |
| 测试 | Node.js 原生测试运行器（`node --test`），共 82 个测试文件 |
| 代码检查 | `tsc --noEmit`、commitlint（Husky） |

## 三、目录结构

```text
Platform/
├── src/
│   ├── pages/          页面（主包 + 19 个业务分包）
│   ├── components/     通用组件
│   ├── services/       接口封装（认证报名、课程、题库、订单、支付等）
│   ├── hooks/          通用 Hook
│   ├── utils/          工具函数与业务状态派生
│   ├── contracts/      题库数据契约
│   ├── types/          业务领域类型
│   ├── constants/      路由、文案、功能开关
│   ├── styles/         全局样式与设计令牌
│   ├── assets/         静态资源（图片、图标、授权素材）
│   ├── app.tsx / app.config.ts / app.scss
│   └── index.html
├── config/             Taro 构建配置（dev / prod 及功能开关）
├── scripts/            小程序产物检查脚本（版别、脚本语法）
├── tests/              自动化测试
├── types/              全局类型声明
├── docs/               项目文档（见下方文档索引）
├── .env.development    开发环境变量
├── .env.production     生产环境变量
├── .env.test           测试环境变量
├── project.config.json 微信开发者工具项目配置
├── package.json
├── tsconfig.json
└── babel.config.js / .eslintrc / commitlint.config.mjs / .editorconfig
```

## 四、环境变量

Taro 在开发模式读取 `.env.development`，生产构建读取 `.env.production`。交付包已包含现有环境配置；部署到新环境时按实际值修改。

| 变量 | 说明 |
|---|---|
| `TARO_APP_API_BASE` | 后端 API 基地址（必填），各 service 与请求模块均以此拼接接口地址 |
| `TARO_APP_ID` | 微信小程序 AppID，需与 `project.config.json` 中的 `appid` 保持一致 |
| `TARO_APP_H3C_SUBSCRIBE_TMPL_ID` | H3C 报名页订阅消息模板 ID，可留空 |
| `TARO_APP_HOME_CERT_ENTRY_VISIBLE` | 首页金刚区“认证专区”快捷入口开关：严格等于 `true` 时显示，否则不显示 |
| `TARO_APP_CERT_ZONE_VISIBLE` | 可选。显式设为 `false` 时隐藏认证专区展示层（报名页仍保留在包内） |
| `TARO_APP_ACTIVITY_VISIBLE` | 可选。显式设为 `false` 时隐藏活动内容（不影响竞赛 / 英才） |
| `TARO_APP_YINGCAI_VISIBLE` | 可选。显式设为 `false` 时隐藏英才计划展示层 |

说明：`TARO_APP_CERT_ZONE_VISIBLE`、`TARO_APP_ACTIVITY_VISIBLE`、`TARO_APP_YINGCAI_VISIBLE` 默认开启，需要屏蔽时在构建环境中显式传 `false`。构建命令前的同名环境变量优先于 `.env.*` 文件。

## 五、构建与发布

```bash
# 1. 安装依赖（建议按 package-lock.json 精确安装）
npm ci

# 2. 类型检查与自动化测试
npm run typecheck
npm test

# 3. 生产构建（全量版）
npm run build:weapp
```

`npm run build:weapp` 包含两步：

1. `taro build --type weapp --mode production`，产物输出到 `dist/`；
2. `npm run check:weapp`：`scripts/check-weapp-edition.mjs` 校验 `dist/EDITION` 必须为 `full`，`scripts/check-weapp-syntax.mjs` 校验全部小程序脚本可被微信运行时正常解析。

发布步骤：

1. 确认 `dist/EDITION` 内容为 `full`；
2. 用微信开发者工具打开仓库根目录（`project.config.json` 的 `miniprogramRoot` 指向 `./dist`），编译预览；
3. 按团队发布流程上传代码并提交审核。

生产构建统一使用全量口径，不存在其他发布版别的 npm 构建入口。

## 六、自动化测试

- 命令：`npm test`
- 运行器：Node.js 原生测试运行器，`tests/taro-node-globals.mjs` 为 Taro 运行时提供最小全局环境；
- 覆盖范围：页面 / 组件契约、认证报名流程与批次状态、游客浏览与登录恢复、付款进度、题库练习与考试、订单与积分、构建版别与产物语法等；
- 类型检查：`npm run typecheck`（对应 `tsconfig.json` 严格模式）。

## 七、功能与规范文档

| 文档 | 内容 |
|---|---|
| [guest-browsing.md](./guest-browsing.md) | 游客可访问范围、登录入口与登录后恢复约定、后端接口要求 |
| [home-display.md](./home-display.md) | 首页快捷入口开关与入口排布规则 |
| [payment-progress.md](./payment-progress.md) | 认证交易付款进度页的状态来源、刷新与操作约定 |
| [certification-batch-availability.md](./certification-batch-availability.md) | 认证批次可报名状态的时间窗口、校验与刷新规则 |
| [DEVELOPMENT_STANDARDS.md](./DEVELOPMENT_STANDARDS.md) | 代码组织、命名、组件、TypeScript、样式与提交规范 |

## 八、交付范围说明

- 仓库仅包含 Platform 小程序前端源码、构建配置、测试与文档；后端、管理端为独立工程。
- 后端接口地址、订阅消息模板等项目配置以 `.env.*` 与 `project.config.json` 为准，新环境部署时需替换为对应环境的有效值。
- 本交付的构建与验证范围以微信小程序（weapp）为准；`package.json` 中其他平台的构建脚本来自 Taro 模板，未纳入交付验证。
