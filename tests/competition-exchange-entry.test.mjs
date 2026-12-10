import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function source(path) {
  return readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
}

test('「我要换证」入口由后台开关控制：有链接跳链接，否则跳对应批次', async () => {
  const page = await source('pages/competition/detail.tsx')

  // 展示条件：后台赛事开关为 true，且配置了登记表链接或该竞赛存在换证批次
  assert.match(page, /competition\?\.show_cert_exchange === true/)
  assert.match(page, /Boolean\(exchangeFormUrl \|\| exchangeBatch\?\.id\)/)
  // 链接优先取赛事配置
  assert.match(page, /competition\?\.cert_exchange_url\?\.trim\(\) \?\? ''/)
  // 未配置链接时按竞赛取对应换证批次，跳内置换证中心
  assert.match(page, /getCurrentExchangeBatch\(competitionId\)/)
  assert.match(page, /ROUTES\.CERT_EXCHANGE/)
  // 底栏按钮与统一跳转入口
  assert.match(page, /我要换证/)
  assert.match(page, /openExchangeEntry/)
  // 不再用前端写死的竞赛 id 收口
  assert.doesNotMatch(page, /CERT_EXCHANGE_COMPETITION_ID/)
})

test('详情页类型声明了换证开关与链接', async () => {
  const types = await source('types/zone.ts')
  assert.match(types, /show_cert_exchange\?: boolean/)
  assert.match(types, /cert_exchange_url\?: string \| null/)
})
