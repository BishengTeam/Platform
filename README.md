# 智优学小程序（Platform）

智优学微信小程序前端工程，基于 Taro 4.2 + React 18 + TypeScript 开发，面向微信小程序端构建与发布。

## 快速开始

环境要求：Node.js 22 及以上（已在 Node 24.14.0 / npm 11.9.0 下验证）、npm、微信开发者工具。

```bash
# 安装依赖
npm ci

# 开发模式：监听源码并构建到 dist/
npm run dev:weapp

# 类型检查
npm run typecheck

# 自动化测试
npm test

# 生产构建（全量版），并执行产物检查
npm run build:weapp
```

开发模式下，使用微信开发者工具导入仓库根目录（`project.config.json` 已配置 `miniprogramRoot: ./dist`），即可预览小程序。

## 文档

完整交付说明见 [docs/README.md](docs/README.md)，包括项目结构、环境变量、构建与测试说明以及各功能模块的文档索引。

## 说明

- 生产构建统一为全量版（`full`），`npm run build:weapp` 会自动执行版别与脚本语法检查。
- 本交付的构建与验证范围以微信小程序（weapp）为准；`package.json` 中其他平台的构建脚本来自 Taro 模板，未纳入本次交付验证。
