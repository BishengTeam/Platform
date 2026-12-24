# 首页快捷入口

首页金刚区的“认证专区”快捷按钮由 `TARO_APP_HOME_CERT_ENTRY_VISIBLE` 独立控制：`.env.production` 与 `.env.development` 均已设为 `true`，全量版显示该入口。此项只控制首页快捷入口，不影响首页下方的认证标签、认证卡片、Banner 跳转及认证报名、订单等业务。

## 入口排布规则

- 无认证入口时，学习、竞赛为两列；有可用活动时增加活动入口并使用三列；
- 有认证入口时，共三至四个入口，四个入口使用两列；
- 无活动时不显示占位。

## 配置方式

- 构建前修改 `.env.production` / `.env.development` 中的 `TARO_APP_HOME_CERT_ENTRY_VISIBLE`：值为 `true` 时显示，未设置或其他值时不显示；
- 也可以在构建命令前临时覆盖同名环境变量（优先级高于 env 文件）：

```powershell
# PowerShell
$env:TARO_APP_HOME_CERT_ENTRY_VISIBLE = 'true'
npm run dev:weapp
```

```bash
# Bash
TARO_APP_HOME_CERT_ENTRY_VISIBLE=true npm run dev:weapp
```

修改后需要重新构建小程序；该功能仅涉及小程序端配置，Admin、Backend 无需配套变更。

## 构建口径

生产构建统一使用 `npm run build:weapp`（全量版），`npm run check:weapp` 会拒绝 `dist/EDITION` 不为 `full` 的产物。
