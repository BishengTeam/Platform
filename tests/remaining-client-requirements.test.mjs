import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('level-three registration uses three grouped steps, moved culture field, reordered work info and agreement drawer', async () => {
  const [form, employment, education] = await Promise.all([
    readFile('src/pages/renshe/graduated-form.tsx', 'utf8'),
    readFile('src/pages/renshe/employment-fields.tsx', 'utf8'),
    readFile('src/utils/rensheGraduated.ts', 'utf8'),
  ])
  assert.match(form, /const LEVEL_THREE_STEPS = \['基本信息', '申报信息', '佐证材料'\] as const/)
  assert.match(form, /const formSteps = levelThree \? LEVEL_THREE_STEPS : FORM_STEPS/)
  assert.match(form, /showBasic && <>/)
  assert.match(form, /showPersonal && <>/)
  assert.match(form, /showPhotos && <>/)
  assert.match(form, /showDeclaration && <>/)
  assert.match(form, /levelThree && <View className=\{styles\.card\}>\s*<Text className=\{styles\.sectionTitle\}>文化程度<\/Text>/)
  assert.match(form, /showEducation=\{!levelThree\}/)
  assert.match(employment, /showEducation && <View/)
  assert.match(employment, /label='岗位名称'/)
  assert.ok(form.indexOf('{levelThree && workInfoCard}') < form.indexOf('<EmploymentFields'))
  assert.match(form, /第一次参加工作的时间/)
  assert.match(education, /bachelor: '大学'/)
  assert.match(education, /higher_vocational: '大专'/)
  assert.match(form, /import AgreementDrawer from '@\/components\/AgreementDrawer'/)
  assert.match(form, /hasAcceptedLatest\('cert_registration'\)/)
  assert.match(form, /<AgreementDrawer/)
  assert.match(form, /Taro\.showModal\(\{ title: '提示', content: message/)
  for (const field of ['acquired_occupation_name', 'acquired_occupation_level', 'acquired_title_major', 'acquired_title_level']) {
    assert.match(form, new RegExp(field))
  }
})

test('H3C notice no longer duplicates registration type; form carries student note and registration-time exam selection', async () => {
  const [notice, form, service] = await Promise.all([
    readFile('src/pages/registration/notice.tsx', 'utf8'),
    readFile('src/pages/h3c/form.tsx', 'utf8'),
    readFile('src/services/h3cService.ts', 'utf8'),
  ])
  assert.doesNotMatch(notice, /aria-label='选择报名方式'/)
  assert.match(notice, /const registrationType = isH3c \? 'full' : type/)
  assert.match(form, /学生报名仅限大学学籍处于在读状态，并学信网可查。/)
  assert.match(form, /h3cService\.getRegistrationExamOptions\(/)
  assert.match(form, /选择考试时间/)
  assert.match(form, /exam_schedule_id: examScheduleId, exam_date: examDate, exam_slot_id: examSlotId/)
  assert.match(form, /每位考生仅可改期一次，且须在原考试日期之前/)
  assert.match(service, /'\/api\/h3c\/exam-options'/)
})

test('agreement drawer renders full template content and signs in place', async () => {
  const [component, style] = await Promise.all([
    readFile('src/components/AgreementDrawer/index.tsx', 'utf8'),
    readFile('src/components/AgreementDrawer/index.module.scss', 'utf8'),
  ])
  assert.match(component, /getAgreementTemplate\(type\)/)
  assert.match(component, /acceptAgreements\(\[\{ type, version: template\.version \}\]\)/)
  assert.match(component, /normalizeAgreementHtml\(template\.content/)
  assert.match(component, /position='right'/)
  assert.match(component, /<AgreementCheckbox/)
  assert.match(style, /\.drawer\s*\{[\s\S]*?height: 100%/)
})
