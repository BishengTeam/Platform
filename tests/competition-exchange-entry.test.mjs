import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function source(path) {
  return readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
}

test('「我要换证」入口由后台赛事开关控制，链接优先用赛事配置', async () => {
  const page = await source('pages/competition/detail.tsx')

  // 展示条件：后台开关为 true，且最终链接非空
  assert.match(page, /competition\?\.show_cert_exchange === true/)
  assert.match(page, /Boolean\(exchangeFormUrl\)/)
  // 链接优先取赛事配置，空则回退内置默认链接
  assert.match(page, /competition\?\.cert_exchange_url\?\.trim\(\) \|\| CERT_EXCHANGE_FORM_URL/)
  // 底栏按钮与跳转
  assert.match(page, /我要换证/)
  assert.match(page, /openExternalForm\(exchangeFormUrl\)/)
  // 不再用前端写死的竞赛 id 收口
  assert.doesNotMatch(page, /CERT_EXCHANGE_COMPETITION_ID/)
})

test('详情页类型声明了换证开关与链接', async () => {
  const types = await source('types/zone.ts')
  assert.match(types, /show_cert_exchange\?: boolean/)
  assert.match(types, /cert_exchange_url\?: string \| null/)
})
