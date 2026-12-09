import assert from 'node:assert/strict'
import test from 'node:test'

import { resolveExternalFormTarget } from '../src/utils/externalForm.ts'

const DOCS = 'wxd45c635d754dbf59'
const JINSHUJU = 'wx34b0738d0eef5f78'

test('腾讯文档收集表走通用 webview 入口', () => {
  const url = 'https://docs.qq.com/form/page/DTG9Yd2VTdEp5aHdM'
  assert.deepEqual(resolveExternalFormTarget(url), {
    appId: DOCS,
    path: `pages/webview/webview?url=${encodeURIComponent(url)}`,
  })
})

test('腾讯文档在线文档走详情页入口', () => {
  const url = 'https://docs.qq.com/doc/DVmtlZUVtVGxQZFp3'
  assert.deepEqual(resolveExternalFormTarget(url), {
    appId: DOCS,
    path: `pages/detail/detail?url=${encodeURIComponent(url)}`,
  })
})

test('金数据表单按 token 拼小程序路径', () => {
  assert.deepEqual(resolveExternalFormTarget('https://jinshuju.net/f/AbC123'), {
    appId: JINSHUJU,
    path: 'pages/forms/publish?token=AbC123',
  })
  assert.deepEqual(resolveExternalFormTarget('https://acme.jinshuju.net/f/AbC123'), {
    appId: JINSHUJU,
    path: 'pages/forms/publish?token=AbC123',
  })
})

for (const url of ['', 'http://docs.qq.com/form/page/x', 'https://evil.com/f/x', 'https://docs.qq.com.evil.com/x']) {
  test(`未识别的链接返回 null: ${url}`, () => {
    assert.equal(resolveExternalFormTarget(url), null)
  })
}
