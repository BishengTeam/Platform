import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(path, 'utf8')

test('R5: batch sheet options only show the batch name', () => {
  const source = read('src/pages/registration/notice.tsx')
  assert.match(source, /title='报名批次'[\s\S]*?options=\{batchPlans\.map\(item => \(\{ value: String\(item\.id\), label: item\.name \}\)\)\}/)
})

test('R4/R11: level-three form groups into three steps while other renshe flows keep six-step compatibility', () => {
  const source = read('src/pages/renshe/graduated-form.tsx')
  assert.match(source, /const LEVEL_THREE_STEPS = \['基本信息', '申报信息', '佐证材料'\] as const/)
  for (const step of ['证件信息', '基本信息', '个人经历', '证件照', '申报信息', '佐证材料']) {
    assert.match(source, new RegExp(step))
  }
  assert.match(source, /const formSteps = levelThree \? LEVEL_THREE_STEPS : FORM_STEPS/)
  assert.match(source, /showBasic && <>/)
  assert.match(source, /showPersonal && <>/)
  assert.match(source, /showPhotos && <>/)
  assert.match(source, /showDeclaration && <>/)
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

test('R-photo: enrollment photos are all uploaded per application and never reuse realname photos', () => {
  const source = read('src/pages/renshe/graduated-form.tsx')
  assert.doesNotMatch(source, /已复用实名认证资料/)
  assert.doesNotMatch(source, /实名证件照/)
  assert.match(source, /const PHOTO_MATERIAL_KINDS = \['id_card_front', 'id_card_back', 'portrait', 'registration_portrait'\]/)
  assert.match(source, /const materialRequirements = requirements\b/)
  assert.match(source, /const photoRequirements = materialRequirements\.filter/)
  assert.match(source, /const uploadRequirements = materialRequirements\.filter\(item => !PHOTO_MATERIAL_KINDS\.includes\(item\.kind\)\)/)
  assert.match(source, /photoRequirements\.map\(item =>/)
})
