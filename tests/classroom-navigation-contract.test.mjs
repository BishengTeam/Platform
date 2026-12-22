import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('profile temporarily hides learning entries while training courses are hidden', async () => {
  const source = await readFile('src/constants/mock/profile.ts', 'utf8')

  assert.doesNotMatch(source, /route: 'pages\/mine\/courses'/)
  // 课堂入口已恢复：课堂与课程购买链路独立，不受学习专区下线影响
})

test('settings exposes classroom entry in profile list', async () => {
  const source = await readFile('src/constants/mock/profile.ts', 'utf8')

  assert.match(source, /route: 'pages\/classroom\/join'/)
  assert.match(source, /PROFILE_GRID_MY_CLASSROOMS/)
})

test('classroom join always submits a trimmed six-digit string', async () => {
  const page = await readFile('src/pages/classroom/join.tsx', 'utf8')
  const service = await readFile('src/services/classroomService.ts', 'utf8')

  assert.match(page, /function normalizeClassroomCode[\s\S]*replace\(\/\\D\/g, ''\)/)
  assert.match(page, /joinClassroom\(normalizedCode\)/)
  assert.match(page, /maxlength=\{6\}/)
  assert.match(service, /const normalizedCode = String\(code\)\.trim\(\)/)
  assert.match(service, /code: normalizedCode/)
})
