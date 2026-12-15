import test from 'node:test'
import assert from 'node:assert/strict'
import {
  KIND_META,
  clipBytes,
  escapeHtml,
  fmtDuration,
  meta,
  plain,
  renderBrowser,
  renderDesktop,
  renderDingtalk,
  renderFeishu,
  renderWecom,
} from '../lib/render.js'

const ev = (over = {}) => ({
  id: 'e1',
  kind: 'turn.completed',
  severity: 'done',
  sessionId: 's1',
  sessionTitle: '重构登录',
  summary: '已经完成登录模块重构。',
  detail: '',
  durationMs: 95_000,
  endedAt: 1_700_000_000_000,
  ...over,
})

test('meta falls back for unknown kinds', () => {
  assert.deepEqual(meta('nope').severity, 'info')
  assert.ok(Object.keys(KIND_META).length >= 14)
  assert.equal(meta('turn.failed').severity, 'failed')
})

test('plain builds a title from the state and session', () => {
  const p = plain(ev())
  assert.equal(p.label, '完成')
  assert.match(p.title, /完成 · 重构登录/)
  assert.equal(p.footer, '1m 35s')
})

test('feishu: done uses a green card, needs-action mentions everyone', () => {
  const done = renderFeishu(ev())
  assert.equal(done.msg_type, 'interactive')
  assert.equal(done.card.header.template, 'green')
  assert.equal(done.card.elements[0].text.content.includes('@所有人'), false)

  const approval = renderFeishu(ev({ kind: 'approval.requested', severity: 'needs-action', summary: '工具请求批准' }))
  assert.equal(approval.card.header.template, 'orange')
  assert.ok(approval.card.elements[0].text.content.includes('<at id=all></at>'))

  const failed = renderFeishu(ev({ kind: 'turn.failed', severity: 'failed' }))
  assert.equal(failed.card.header.template, 'red')
})

test('feishu: text format and HTML escaping', () => {
  const text = renderFeishu(ev({ summary: '<b>危险</b>' }), { format: 'text' })
  assert.equal(text.msg_type, 'text')
  assert.ok(text.content.text.includes('<b>危险</b>'))

  const card = renderFeishu(ev({ summary: '<b>危险</b>' }))
  assert.ok(card.card.elements[0].text.content.includes('&lt;b&gt;危险&lt;/b&gt;'))
})

test('wecom: info states use markdown, human-action states use text with @all', () => {
  const done = renderWecom(ev())
  assert.equal(done.msgtype, 'markdown')
  assert.ok(done.markdown.content.includes('<font color="info">'))

  const approval = renderWecom(ev({ kind: 'approval.requested', severity: 'needs-action' }))
  assert.equal(approval.msgtype, 'text')
  assert.deepEqual(approval.text.mentioned_list, ['@all'])
  assert.ok(Buffer.byteLength(approval.text.content, 'utf8') <= 3900)
})

test('dingtalk: markdown with per-mobile mentions only for human-action states', () => {
  const done = renderDingtalk(ev(), { atMobiles: ['13800000000'], isAtAll: true })
  assert.equal(done.msgtype, 'markdown')
  assert.deepEqual(done.at, {})

  const failed = renderDingtalk(ev({ kind: 'turn.failed', severity: 'failed' }), { atMobiles: ['13800000000'], isAtAll: true })
  assert.deepEqual(failed.at, { atMobiles: ['13800000000'], isAtAll: true })
  assert.ok(failed.markdown.text.includes('@13800000000'))
  assert.ok(failed.markdown.text.includes('@所有人'))
})

test('desktop and browser payloads carry severity and sticky flag', () => {
  const d = renderDesktop(ev({ kind: 'turn.failed', severity: 'failed', summary: '构建失败' }))
  assert.equal(d.severity, 'failed')
  assert.ok(d.body.includes('1m 35s'))

  assert.equal(renderBrowser(ev()).sticky, false)
  assert.equal(renderBrowser(ev({ kind: 'turn.blocked', severity: 'needs-action' })).sticky, true)
  assert.equal(renderBrowser(ev({ test: true })).test, true)
})

test('clipBytes never splits a multi-byte character', () => {
  const out = clipBytes('通知中心通知中心', 10)
  assert.ok(Buffer.byteLength(out, 'utf8') <= 10)
  assert.ok(out.endsWith('…'))
})

test('helpers', () => {
  assert.equal(fmtDuration(500), '')
  assert.equal(fmtDuration(12_000), '12s')
  assert.equal(fmtDuration(3_600_000), '60m')
  assert.equal(escapeHtml('<a>&'), '&lt;a&gt;&amp;')
})
