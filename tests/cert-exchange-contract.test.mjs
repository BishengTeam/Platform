import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { toOrder } from '../src/services/orderMapper.ts'
import { exchangeOpenTimeText } from '../src/utils/certExchange.ts'

async function source(path) {
  return readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
}

test('cert exchange order shows the batch title in my orders', () => {
  const order = toOrder({
    id: 31,
    order_kind: 'certification',
    product_type: 'SCSA-T',
    plan_id: null,
    application_id: null,
    candidate_name: '张三',
    candidate_phone: '13800138000',
    price: 38000,
    status: 'pending',
    payment_channel: 'bank_transfer',
    offline_status: 'awaiting_proof',
    extra_data: { business_type: 'cert_exchange', batch_id: 3, batch_title: '2026 全国 AI 安全竞赛' },
  })

  assert.equal(order.title, '换证 · 2026 全国 AI 安全竞赛')
  assert.equal(order.description, '张三 · 138****8000')
  assert.equal(order.amount, '¥380.00')
})

test('cert exchange pages are registered as a subpackage', async () => {
  const config = await source('app.config.ts')
  const routes = await source('constants/routes.ts')

  assert.match(config, /root: 'pages\/cert-exchange'/)
  assert.match(config, /pages: \['index', 'result'\]/)
  assert.match(routes, /CERT_EXCHANGE: 'pages\/cert-exchange\/index'/)
  assert.match(routes, /CERT_EXCHANGE_RESULT: 'pages\/cert-exchange\/result'/)
})

test('the query form asks for 姓名 and 手机号码 and posts only those three values', async () => {
  const page = await source('pages/cert-exchange/index.tsx')
  const service = await source('services/certExchangeService.ts')

  assert.match(page, /label='姓名'/)
  assert.match(page, /label='手机号码'/)
  assert.doesNotMatch(page, /label='联系方式'/)
  assert.match(service, /batch_id: batchId/)
  assert.match(service, /name,/)
  assert.match(service, /phone,/)
})

test('below the pass score the result page lists every configured contact method', async () => {
  const page = await source('pages/cert-exchange/result.tsx')

  assert.match(page, /联系方式/)
  assert.match(page, /batch\.wechat_id/)
  assert.match(page, /batch\.contact_qq/)
  assert.match(page, /batch\.contact_phone/)
  assert.match(page, /batch\.contact_email/)
  assert.match(page, /batch\.qr_image_url/)
  assert.doesNotMatch(page, /sangfor\/form/)
})

test('below the pass score never tells the student they missed the line', async () => {
  const page = await source('pages/cert-exchange/result.tsx')
  const index = await source('pages/cert-exchange/index.tsx')

  assert.doesNotMatch(page, /未达到换证线/)
  assert.match(page, /result\.passed &&/)
  assert.match(page, /置换说明/)
  assert.match(index, /置换说明/)
})

test('the landing page hides the exchange fee until the score passes', async () => {
  const index = await source('pages/cert-exchange/index.tsx')
  const result = await source('pages/cert-exchange/result.tsx')

  assert.doesNotMatch(index, /换证费/)
  assert.match(result, /换证费/)
})

test('the exchange entry is removed from the activity sub tab', async () => {
  const page = await source('pages/activity-zone/index.tsx')

  // 2026-12-09 起换证改走竞赛详情页「我要换证」跳外部登记表，活动子页不再挂入口卡。
  assert.doesNotMatch(page, /exchangeBatch/)
  assert.doesNotMatch(page, /getCurrentExchangeBatch/)
  assert.doesNotMatch(page, /CERT_EXCHANGE/)
  // 活动列表仍是卡片列表渲染。
  const activityBlock = page.match(/mainTab === 'activity' && \([\s\S]*?mainTab === 'competition'/)?.[0] ?? ''
  assert.match(activityBlock, /<View className=\{styles\.cardList\}>/)
  assert.match(activityBlock, /activityData\.map/)
})

test('the landing page shows the batch window that the entry card no longer carries', async () => {
  const page = await source('pages/cert-exchange/index.tsx')

  assert.match(page, /import \{ exchangeOpenTimeText \} from '@\/utils\/certExchange'/)
  assert.match(page, /\{exchangeOpenTimeText\(batch\)\}/)
})

test('the entry subtitle shows the batch window as dates', () => {
  // 只到日期，不展示后台设置的时分。
  assert.match(
    exchangeOpenTimeText({ open_at: '2026-12-08T16:00:00Z', close_at: '2026-12-30T15:59:59Z' }),
    /^开放时间：\d{4}-\d{2}-\d{2} ~ \d{4}-\d{2}-\d{2}$/,
  )
  // 后台「开放时间（留空表示不限）」：单边与全空都要有兜底文案。
  assert.match(exchangeOpenTimeText({ open_at: '2026-12-08T16:00:00Z', close_at: null }), /^开放时间：\d{4}-\d{2}-\d{2} 起$/)
  assert.match(exchangeOpenTimeText({ open_at: null, close_at: '2026-12-30T15:59:59Z' }), /^开放时间：截止 \d{4}-\d{2}-\d{2}$/)
  assert.equal(exchangeOpenTimeText({ open_at: null, close_at: null }), '开放时间：不限')
})
