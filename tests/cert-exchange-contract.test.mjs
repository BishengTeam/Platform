import assert from 'node:assert/strict'
import test from 'node:test'

import { toOrder } from '../src/services/orderMapper.ts'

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
