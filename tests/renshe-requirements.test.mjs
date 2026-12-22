import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(path, 'utf8')

test('R5: batch sheet options only show the batch name', () => {
  const source = read('src/pages/registration/notice.tsx')
  assert.match(source, /title='报名批次'[\s\S]*?options=\{batchPlans\.map\(item => \(\{ value: String\(item\.id\), label: item\.name \}\)\)\}/)
})

test('R4/R11: renshe form exposes six steps and questionnaire fields', () => {
  const source = read('src/pages/renshe/graduated-form.tsx')
  for (const step of ['证件信息', '基本信息', '个人经历', '证件照', '申报信息', '佐证材料']) {
    assert.match(source, new RegExp(step))
  }
  assert.match(source, /candidate_source/)
  assert.match(source, /social_security_type/)
  assert.match(source, /appraisal_type/)
  assert.match(source, /onSwitchProject/)
  assert.match(source, /initialAdmissionPath/)
})

test('R9: realname user type offers the three confirmed labels', () => {
  const source = read('src/pages/mine/edit-profile.tsx')
  assert.match(source, /\['student', '院校学生'\]/)
  assert.match(source, /\['enterprise', '企业职工'\]/)
  assert.match(source, /\['social', '社会人员'\]/)
})
