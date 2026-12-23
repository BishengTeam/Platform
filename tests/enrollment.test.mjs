import assert from 'node:assert/strict'
import test from 'node:test'
import Taro from '@tarojs/taro'
import { currentNotice, rememberNotice, enrollmentDeadline, enrollmentFormUrl, enrollmentDetailUrl, rememberEnrollmentContact, enrollmentContactDraft } from '../src/utils/enrollment.ts'
import { enrollmentPhone } from '../src/utils/enrollment.ts'
import { safeLoginTarget, isPublicPage } from '../src/utils/loginTargets.ts'
import { certificationBatchState } from '../src/utils/certificationBatch.ts'
import { clearAuthTokens } from '../src/utils/authState.ts'

const batch = { id: 7, plan_id: 28, level: '2', status: 'published', apply_start: '2026-11-01T00:00:00+08:00', apply_end: '2026-11-20T23:59:00+08:00', remaining_count: 2, can_apply: true }
test('one selected batch dispatches to the correct dedicated form with no personal data', () => {
  assert.equal(enrollmentFormUrl('h3c', batch, 'student'), '/pages/h3c/form?batch_id=7&registration_type=student')
  assert.equal(enrollmentFormUrl('nisp', batch, '2'), '/pages/nisp/form?batch_id=7&level=2')
  assert.equal(enrollmentFormUrl('renshe', batch, 'default'), '/pages/renshe/form?plan_id=7')
  assert.equal(enrollmentFormUrl('sangfor', batch, 'default'), '/pages/sangfor/form?batch_id=7')
  for (const vendor of ['h3c', 'nisp', 'renshe', 'sangfor']) assert.ok(safeLoginTarget(enrollmentFormUrl(vendor, batch, 'student')))
})

test('an H3C subject handoff survives the notice-to-form navigation', () => {
  const target = enrollmentFormUrl('h3c', { ...batch, batch_product_id: 11 }, 'full')
  assert.equal(target, '/pages/h3c/form?batch_id=7&registration_type=full&batch_product_id=11')
  assert.equal(safeLoginTarget(target), target)
  assert.equal(safeLoginTarget(`${target}x`), null)
})
test('a renshe multi-project handoff carries the selected project to the form', () => {
  const target = enrollmentFormUrl('renshe', { ...batch, batch_project_id: 12 }, 'default')
  assert.equal(target, '/pages/renshe/form?plan_id=7&batch_project_id=12')
  assert.equal(safeLoginTarget(target), target)
  assert.equal(safeLoginTarget('/pages/renshe/form?plan_id=7&batch_project_id=abc'), null)
})
test('a renshe admission path handoff survives login and navigation validation', () => {
  const projectBatch = { ...batch, batch_project_id: 12 }
  for (const path of ['work_10', 'skill_4_work_4', 'title_work_1', 'skill_4_degree', 'technical_senior', 'evaluated_college']) {
    const target = enrollmentFormUrl('renshe', projectBatch, 'default', path)
    assert.equal(target, `/pages/renshe/form?plan_id=7&batch_project_id=12&admission_path=${path}`)
    assert.equal(safeLoginTarget(target), target)
  }
  assert.equal(safeLoginTarget('/pages/renshe/form?plan_id=7&batch_project_id=12&admission_path=Work10'), null)
  assert.equal(safeLoginTarget(`/pages/renshe/form?plan_id=7&batch_project_id=12&admission_path=${encodeURIComponent('bad path')}`), null)
  assert.equal(safeLoginTarget('/pages/h3c/form?batch_id=7&admission_path=work_10'), null)
})
test('confirmation is scoped to the selected renshe project', () => {
  rememberNotice({ vendor: 'renshe', batch: { ...batch, plan_id: 7, batch_project_id: 12 }, price: { value: 'default' }, notice_hash: 'project-confirmed' })
  assert.equal(currentNotice('renshe', 7, 'default', 12).notice_hash, 'project-confirmed')
  assert.equal(currentNotice('renshe', 7, 'default', 13), null)
  assert.equal(currentNotice('renshe', 7, 'default').notice_hash, 'project-confirmed')
})
test('confirmation is scoped to vendor, batch and H3C registration method', () => {
  rememberNotice({ vendor: 'h3c', batch, price: { value: 'student' }, notice_hash: 'confirmed' })
  assert.equal(currentNotice('h3c', 7, 'student').notice_hash, 'confirmed')
  assert.equal(currentNotice('h3c', 7, 'coupon'), null)
  assert.equal(currentNotice('h3c', 8, 'student'), null)
  assert.equal(currentNotice('nisp', 7), null)
})
test('notice is public and dates stay Beijing time on any client timezone', () => {
  assert.equal(isPublicPage('/pages/registration/notice?type=nisp'), true)
  assert.equal(enrollmentDeadline(batch.apply_end), '2026年11月20日 23:59（北京时间）')
  for (const state of ['cancelled', 'registration_closed', 'archived', 'draft']) assert.equal(certificationBatchState({ ...batch, status: state }, Date.parse('2026-11-04')).canApply, false)
  assert.equal(certificationBatchState(batch, Date.parse(batch.apply_end)).canApply, false)
})
test('detail targets preserve certification identity and contact drafts never cross sessions', () => {
  Taro.removeStorageSync = () => {}
  Taro.setStorageSync = () => {}
  Taro.getStorageSync = () => ''
  Taro.getStorageInfoSync = () => ({ keys: [] })
  assert.equal(enrollmentDetailUrl('sangfor', 7), '/pages/sangfor/detail?id=7')
  assert.equal(enrollmentDetailUrl('renshe', 7), '/pages/mine/registration-detail?type=renshe&id=7')
  rememberEnrollmentContact({ phone: '13800138000' })
  assert.equal(enrollmentContactDraft().phone, '13800138000')
  clearAuthTokens()
  assert.deepEqual(enrollmentContactDraft(), {})
})

test('registration prefill only accepts plaintext mobile numbers and ignores masked values', () => {
  assert.equal(enrollmentPhone('177****3418', '13800138000'), '13800138000')
  assert.equal(enrollmentPhone('177****3418', null, undefined, '', '177****3418'), '')
  assert.equal(enrollmentPhone(' 13800138000 '), '13800138000')
})

test('profile aggregation exposes phone_raw and registration forms never prefill masked phone', async () => {
  const { readFileSync } = await import('node:fs')
  const service = readFileSync('src/services/userService.ts', 'utf8')
  assert.match(service, /phone_raw: d\.phone_raw \|\| null/)
  const forms = [
    'src/pages/renshe/graduated-form.tsx',
    'src/pages/renshe/form.tsx',
    'src/pages/nisp/form.tsx',
    'src/pages/sangfor/form.tsx',
    'src/pages/h3c/form.tsx',
    'src/pages/registration/form.tsx',
  ]
  for (const file of forms) {
    const source = readFileSync(file, 'utf8')
    assert.doesNotMatch(source, /profile\.profile\.phone\b/, `${file} 不应回填脱敏手机号`)
    assert.match(source, /enrollmentPhone/, `${file} 应过滤脱敏/非法手机号`)
  }
})
