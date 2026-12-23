import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

const deferred = () => { let resolve; return { promise: new Promise(done => { resolve = done }), resolve: value => resolve(value) } }
function driver({ vendor = 'nisp', catalog, getNotice, options = {} }) {
  let cursor = 0, dirty = true, tree, loader
  const slots = [], effects = [], calls = [], remembered = []
  const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
  const React = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial; return [slots[index], value => { const next = typeof value === 'function' ? value(slots[index]) : value; if (!Object.is(slots[index], next)) { slots[index] = next; dirty = true } }] },
    useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial } },
    useCallback(callback, deps) { const index = cursor++; if (!same(slots[index]?.deps, deps)) slots[index] = { deps, value: callback }; return slots[index].value },
    useEffect(effect, deps) { const index = cursor++; if (!same(slots[index]?.deps, deps)) { effects.push(() => { slots[index]?.cleanup?.(); slots[index] = { deps, cleanup: effect() } }); slots[index] = { ...slots[index], deps } } },
  }
  const jsx = (type, props) => ({ type, props })
  const mocks = {
    react: React, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@tarojs/components': { View: 'View', Text: 'Text', Checkbox: 'Checkbox', Picker: 'Picker' },
    '@tarojs/taro': { __esModule: true, default: { getCurrentPages: () => [], navigateBack: async () => calls.push('back') }, useLoad: callback => { loader = callback } },
    '@/components/PageHeader': { PageHeader: 'PageHeader' }, '@/components/Button': { Button: 'Button' }, '@/components/CertificationEnrollment': { NoticeBlocks: 'NoticeBlocks' },
    '@/components/SelectSheet': { SelectSheet: 'SelectSheet' },
    '@/components/CertificationEnrollment/NoticeDetail': { NoticeDetail: 'NoticeDetail' },
    '@/components/CertAttachmentList': { CertAttachmentList: 'CertAttachmentList' },
    '@/services/certificationJourney': { certificationJourneyService: { catalog: async () => catalog, notice: getNotice, planAttachments: async () => [] } },
    '@/utils/enrollment': { VENDOR_KEYS: { nisp: 'nisp', h3c: 'h3c', renshe: 'renshe' }, currentNotice: () => null, enrollmentBatchLabel: batch => `${batch.name}｜考试${batch.exam_date || ''}｜截止${batch.apply_end || ''}`, enrollmentDeadline: value => value,
      enrollmentCountdown: () => '', enrollmentFormUrl: (vendor, batch, type) => `${vendor}:${batch.id}:${type}`, rememberNotice: value => remembered.push(value) },
    '@/utils/certificationBatch': { certificationBatchState: batch => ({ canApply: batch.can_apply }) },
    '@/utils/loginCoordinator': { navigateWithLogin: async target => calls.push(target), requireLogin: async () => true },
    '@/utils/navigation': { safeNavigateBack: async () => { calls.push('back'); return 'back' } },
    '@/utils/latestRequest': { createLatestGuard: () => ({ next: () => 1, isCurrent: () => true, invalidate() {} }) },
    '@/hooks/useCertificationBatchClock': { useCertificationBatchClock: () => Date.parse('2026-11-04') },
  }
  const source = ts.transpileModule(readFileSync('src/pages/registration/notice.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
  const exports = {}
  new Function('require', 'exports', source)(name => name.endsWith('.scss') ? { default: new Proxy({}, { get: (_, key) => key }) } : mocks[name] || (() => { throw new Error(name) })(), exports)
  function render() { cursor = 0; dirty = false; tree = exports.default(); for (const effect of effects.splice(0)) effect() }
  async function settle() { for (let turn = 0; turn < 40; turn++) { if (dirty) render(); await Promise.resolve() } }
  const walk = node => !node ? [] : Array.isArray(node) ? node.flatMap(walk) : typeof node !== 'object' ? [] : [node, ...walk(node.props?.children)]
  const nodes = () => walk(tree)
  render(); loader({ type: vendor, ...options })
  return { settle, nodes, calls, remembered, dispose: () => slots.forEach(slot => slot?.cleanup?.()),
    pick: async (index, optionIndex) => {
      // 选择器是页面内自绘弹层：先点触发框，再从展开的弹层里选第 N 项
      nodes().filter(node => typeof node.props?.['aria-label'] === 'string' && node.props['aria-label'].startsWith('选择'))[index].props.onClick()
      await settle()
      const sheet = nodes().find(node => node.type === 'SelectSheet' && node.props.visible)
      sheet.props.onSelect(sheet.props.options[optionIndex].value)
      sheet.props.onClose()
      await settle()
    },
    agree: async () => { nodes().find(node => node.props?.className === 'agreement').props.onClick(); await settle() },
    proceed: async () => { await nodes().find(node => node.type === 'Button' && node.props.children === '继续填写报名信息').props.onClick(); await settle() },
    get continueDisabled() { return nodes().find(node => node.type === 'Button' && node.props.children === '继续填写报名信息').props.disabled } }
}
const batch = (id, subject, price = 1000) => ({ id, plan_id: id + 100, subject_id: subject, name: `批次${id}`, can_apply: true, status: 'published', apply_end: '2026-11-20T15:59:00Z', exam_date: '2026-12-01', prices: [{ value: '1', label: '一级', price_cents: price }] })
const notice = (batch, hash = String(batch.id)) => ({ vendor: 'nisp', subject: { id: batch.subject_id, name: batch.subject_id }, batch, price: batch.prices[0], notice: { title: '须知', blocks: [] }, supplement: { title: '补充', blocks: [] }, notice_hash: hash })

test('deep link batch preselects its subject before the initial ref is reset', async t => {
  const b = batch(54, 'A')
  const seen = []
  const runtime = driver({
    vendor: 'h3c',
    options: { batch_id: '54' },
    catalog: { subjects: [{ id: 'A', name: 'A' }], batches: [b] },
    getNotice: async (_vendor, id) => { seen.push(id); return notice(b) },
  })
  t.after(runtime.dispose)
  await runtime.settle()

  assert.deepEqual(seen, [54])
  assert.ok(runtime.nodes().some(node => node.type === 'NoticeDetail'))
})

test('changing subjects isolates late notice responses, auto-selects a sole batch and resumes only the confirmed target', async t => {
  const first = deferred(), a = batch(1, 'A'), b = batch(2, 'B')
  const runtime = driver({ catalog: { subjects: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }], batches: [a, b] }, getNotice: async (_vendor, id) => id === 1 ? first.promise : notice(b) })
  t.after(runtime.dispose)
  await runtime.settle(); assert.equal(runtime.continueDisabled, true)
  await runtime.pick(0, 0); await runtime.pick(0, 1)
  first.resolve(notice(a)); await runtime.settle()
  const rendered = runtime.nodes().find(node => node.type === 'NoticeDetail')
  assert.ok(rendered)
  await runtime.agree(); assert.equal(runtime.continueDisabled, false)
  await runtime.proceed()
  assert.deepEqual(runtime.calls, ['nisp:2:1'])
  assert.equal(runtime.remembered[0].batch.id, 2)
})

test('price or notice changes during final confirmation clear the acknowledgement and do not navigate', async t => {
  const b = batch(3, 'A'); let count = 0
  const runtime = driver({ catalog: { subjects: [{ id: 'A', name: 'A' }], batches: [b] }, getNotice: async () => notice(b, ++count === 1 ? 'old' : 'new') })
  t.after(runtime.dispose)
  await runtime.settle(); await runtime.agree(); await runtime.proceed()
  assert.equal(runtime.continueDisabled, true)
  assert.deepEqual(runtime.calls, [])
  assert.deepEqual(runtime.remembered, [])
  assert.ok(runtime.nodes().some(node => node.props?.children === '须知、费用或批次要求已更新，请重新阅读并确认'))
})

test('H3C notice explains that exam time and location are determined by booking', async t => {
  const b = batch(7, 'GB0-192')
  const runtime = driver({
    vendor: 'h3c',
    catalog: { subjects: [{ id: 'GB0-192', name: 'H3CNE' }], batches: [b] },
    getNotice: async () => notice(b),
  })
  t.after(runtime.dispose)
  await runtime.settle()

  // 页面把当前厂商交给共用的须知正文组件，H3C 的预约口径在该组件内渲染
  const detail = runtime.nodes().find(node => node.type === 'NoticeDetail')
  assert.equal(detail.props.vendor, 'h3c')
  const source = readFileSync('src/components/CertificationEnrollment/NoticeDetail.tsx', 'utf8')
  assert.match(source, /'报名审核通过后预约'/)
  assert.match(source, /'考场地址以预约结果为准'/)
})

test('Renshe notice lets the candidate choose a concrete admission condition and derives its type', async t => {
  const planId = 88
  const conditions = [
    { id: 'p1', path_id: null, short_label: '相关专业毕业', condition: '相关专业毕业（含在读应届）', application_type: '学历型', batch_project_id: 801 },
    { id: 'p2', path_id: null, short_label: '累计工作满5年', condition: '累计从事本职业或相关职业工作满5年。', application_type: '工龄型', batch_project_id: 802 },
  ]
  const first = {
    ...batch(planId, 'RS-PROJ'), plan_id: planId, batch_project_id: 801,
    skill_level: '中级工', application_type: '学历型', conditions,
    prices: [{ value: 'default', label: '信息安全管理员', price_cents: 18000 }],
  }
  const second = { ...first, batch_project_id: 802, application_type: '工龄型' }
  const seen = []
  const runtime = driver({
    vendor: 'renshe',
    catalog: {
      subjects: [{ id: 'RS-PROJ', name: '信息安全管理员' }],
      batches: [first, second],
    },
    getNotice: async (vendor, id, _type, batchProjectId) => {
      seen.push([vendor, id, batchProjectId])
      const selected = batchProjectId === second.batch_project_id ? second : first
      return {
        vendor, subject: { id: 'RS-PROJ', name: '信息安全管理员' }, batch: selected,
        price: selected.prices[0], notice: { title: '须知', blocks: [] },
        supplement: { title: '补充', blocks: [] }, notice_hash: `renshe-${selected.batch_project_id}`,
      }
    },
  })
  t.after(runtime.dispose)
  await runtime.settle()
  assert.deepEqual(seen, [])
  const conditionNodes = runtime.nodes().filter(node => typeof node.props?.['aria-label'] === 'string' && node.props['aria-label'].startsWith('选择申报条件'))
  assert.equal(conditionNodes.length, 2)
  conditionNodes[1].props.onClick()
  await runtime.settle()
  assert.deepEqual(seen.at(-1), ['renshe', planId, 802])
  await runtime.agree()
  await runtime.proceed()
  assert.equal(runtime.remembered[0].batch.batch_project_id, 802)
  assert.equal(runtime.remembered[0].batch.application_type, '工龄型')

  // 同一批次内切换具体条件时，必须重新加载并按新条件重新确认须知。
  const currentConditions = () => runtime.nodes().filter(node => typeof node.props?.['aria-label'] === 'string' && node.props['aria-label'].startsWith('选择申报条件'))
  currentConditions()[0].props.onClick()
  await runtime.settle()
  assert.equal(seen.at(-1)[2], 801)
  assert.equal(runtime.continueDisabled, true)
  assert.ok(runtime.nodes().some(node => node.type === 'NoticeDetail'))
  currentConditions()[1].props.onClick()
  await runtime.settle()
  assert.equal(seen.at(-1)[2], 802)
  assert.equal(runtime.continueDisabled, true)
})

test('Renshe batch selection is displayed before a concrete admission condition is chosen', async t => {
  const planId = 88
  const conditions = [
    { id: 'p1', path_id: null, short_label: '累计工作满10年', condition: '累计从事本职业或相关职业工作满10年。', application_type: '工龄型', batch_project_id: 801 },
    { id: 'p2', path_id: null, short_label: '四级证书后工作满4年', condition: '取得四级证书后累计工作满4年。', application_type: '复合型', batch_project_id: 802 },
  ]
  const first = {
    ...batch(planId, 'RS-PROJ'), plan_id: planId, batch_project_id: 801,
    skill_level: '高级工', application_type: '工龄型', conditions,
    prices: [{ value: 'default', label: '信息安全管理员', price_cents: 18000 }],
  }
  const second = { ...first, batch_project_id: 802, application_type: '复合型' }
  const seen = []
  const runtime = driver({
    vendor: 'renshe',
    catalog: {
      subjects: [{ id: 'RS-PROJ', name: '信息安全管理员' }],
      batches: [first, second],
    },
    getNotice: async (vendor, id, _type, batchProjectId) => {
      seen.push([vendor, id, batchProjectId])
      const selected = batchProjectId === second.batch_project_id ? second : first
      return {
        vendor, subject: { id: 'RS-PROJ', name: '信息安全管理员' }, batch: selected,
        price: selected.prices[0], notice: { title: '须知', blocks: [] },
        supplement: { title: '补充', blocks: [] }, notice_hash: `renshe-${selected.batch_project_id}`,
      }
    },
  })
  t.after(runtime.dispose)
  await runtime.settle()

  const pickerText = label => {
    const node = runtime.nodes().find(item => item.props?.['aria-label'] === label)
    assert.ok(node, `missing picker ${label}`)
    return [].concat(node.props.children).join('')
  }
  // 唯一批次会自动选中：批次显示与等级入口不能依赖具体申报条件先被选中。
  assert.match(pickerText('选择报名批次'), /批次88/)
  assert.doesNotMatch(pickerText('选择报名批次'), /考试|截止/)
  assert.match(pickerText('选择报考等级'), /高级工/)
  assert.equal(runtime.continueDisabled, true)
  assert.deepEqual(seen, [])

  const conditionNodes = runtime.nodes().filter(node => typeof node.props?.['aria-label'] === 'string' && node.props['aria-label'].startsWith('选择申报条件'))
  assert.equal(conditionNodes.length, 2)
  conditionNodes[1].props.onClick()
  await runtime.settle()
  assert.deepEqual(seen, [['renshe', planId, 802]])
})

test('Renshe multi-level batch keeps the level picker reachable before a condition is resolved', async t => {
  const planId = 89
  const middleConditions = [
    { id: 'm1', path_id: null, short_label: '累计工作满5年', condition: '累计工作满5年。', application_type: '工龄型', batch_project_id: 901 },
    { id: 'm2', path_id: null, short_label: '五级证书后工作满3年', condition: '取得五级证书后累计工作满3年。', application_type: '复合型', batch_project_id: 901 },
  ]
  const seniorConditions = [
    { id: 'h1', path_id: null, short_label: '累计工作满10年', condition: '累计工作满10年。', application_type: '工龄型', batch_project_id: 902 },
  ]
  const base = { ...batch(planId, 'RS-PROJ'), plan_id: planId, prices: [{ value: 'default', label: '信息安全管理员', price_cents: 18000 }] }
  const middle = { ...base, batch_project_id: 901, skill_level: '中级工', application_type: '工龄型', conditions: middleConditions }
  const senior = { ...base, batch_project_id: 902, skill_level: '高级工', application_type: '工龄型', conditions: seniorConditions }
  const seen = []
  const runtime = driver({
    vendor: 'renshe',
    catalog: {
      subjects: [{ id: 'RS-PROJ', name: '信息安全管理员' }],
      batches: [middle, senior],
    },
    getNotice: async (vendor, id, _type, batchProjectId) => {
      seen.push([vendor, id, batchProjectId])
      const selected = batchProjectId === 901 ? middle : senior
      return {
        vendor, subject: { id: 'RS-PROJ', name: '信息安全管理员' }, batch: selected,
        price: selected.prices[0], notice: { title: '须知', blocks: [] },
        supplement: { title: '补充', blocks: [] }, notice_hash: `renshe-${batchProjectId}`,
      }
    },
  })
  t.after(runtime.dispose)
  await runtime.settle()
  assert.deepEqual(seen, [])

  // 选择器顺序：0 报考科目、1 报名批次、2 报考等级
  await runtime.pick(2, 0)
  const conditionNodes = runtime.nodes().filter(node => typeof node.props?.['aria-label'] === 'string' && node.props['aria-label'].startsWith('选择申报条件'))
  assert.equal(conditionNodes.length, 2)
  assert.deepEqual(seen, [])
  conditionNodes[1].props.onClick()
  await runtime.settle()
  assert.deepEqual(seen, [['renshe', planId, 901]])
})
