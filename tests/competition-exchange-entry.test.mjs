import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

async function source(path) {
  return readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
}

test('「我要换证」入口由后台赛事开关控制', async () => {
  const page = await source('pages/competition/detail.tsx')

  // 展示条件：配置了表单链接 + 后台赛事开关为 true
  assert.match(page, /Boolean\(CERT_EXCHANGE_FORM_URL\)/)
  assert.match(page, /competition\?\.show_cert_exchange === true/)
  // 底栏按钮与跳转
  assert.match(page, /我要换证/)
  assert.match(page, /openExternalForm\(CERT_EXCHANGE_FORM_URL\)/)
  // 不再用前端写死的竞赛 id 收口
  assert.doesNotMatch(page, /CERT_EXCHANGE_COMPETITION_ID/)
})

test('详情页类型声明了 show_cert_exchange', async () => {
  const types = await source('types/zone.ts')
  assert.match(types, /show_cert_exchange\?: boolean/)
})
