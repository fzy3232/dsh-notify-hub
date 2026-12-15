import test from 'node:test'
import assert from 'node:assert/strict'
import { SessionTracker, textOf } from '../lib/events.js'

const session = { id: 'sess-1' }
const ev = (type, data, time) => ({ type, data, time })

test('textOf reads the common message shapes', () => {
  assert.equal(textOf('hi'), 'hi')
  assert.equal(textOf({ text: 'a' }), 'a')
  assert.equal(textOf({ content: 'b' }), 'b')
  assert.equal(textOf({ content: [{ type: 'text', text: 'c' }, { type: 'text', text: 'd' }] }), 'cd')
  assert.equal(textOf(null), '')
})

test('completed turn: summary is the last paragraph, duration measured from start', () => {
  const t = new SessionTracker()
  t.handle(session, ev('session/title', { title: '重构登录' }, 1000))
  t.handle(session, ev('turn/start', { turn: 1 }, 2000))
  t.handle(session, ev('assistant/message', { content: [{ type: 'text', text: '第一段。\n\n最终答复。' }] }, 3000))
  const out = t.handle(session, ev('turn/end', { turn: 1, reason: { kind: 'completed' } }, 62000))
  assert.equal(out.length, 1)
  assert.equal(out[0].kind, 'turn.completed')
  assert.equal(out[0].severity, 'done')
  assert.equal(out[0].sessionTitle, '重构登录')
  assert.equal(out[0].summary, '最终答复。')
  assert.equal(out[0].durationMs, 60000)
  assert.equal(out[0].id, 'turn.completed:sess-1:1:62000')
})

test('failed turn: error text and failed tool are surfaced', () => {
  const t = new SessionTracker()
  t.handle(session, ev('turn/start', { turn: 2 }, 1000))
  t.handle(session, ev('tool/call', { name: 'bash' }, 1100))
  t.handle(session, ev('tool/result', { isError: true, content: 'command not found: foo\nstack…' }, 1200))
  const out = t.handle(session, ev('turn/end', { turn: 2, reason: { kind: 'error' } }, 5000))
  assert.equal(out[0].kind, 'turn.failed')
  assert.equal(out[0].severity, 'failed')
  assert.equal(out[0].summary, 'command not found: foo')
  assert.equal(out[0].detail, '失败工具：bash')
})

test('other turn end reasons map to distinct kinds', () => {
  for (const [reason, kind] of [
    ['blocked', 'turn.blocked'],
    ['interrupted', 'turn.interrupted'],
    ['aborted', 'turn.aborted'],
    ['max-tokens', 'turn.max-tokens'],
  ]) {
    const t = new SessionTracker()
    t.handle(session, ev('turn/start', { turn: 1 }, 1000))
    const out = t.handle(session, ev('turn/end', { turn: 1, reason: { kind: reason } }, 2000))
    assert.equal(out[0].kind, kind)
  }
})

test('unknown turn end reasons produce nothing', () => {
  const t = new SessionTracker()
  t.handle(session, ev('turn/start', { turn: 1 }, 1000))
  assert.deepEqual(t.handle(session, ev('turn/end', { turn: 1, reason: { kind: 'weird' } }, 2000)), [])
})

test('a second turn resets the assistant text', () => {
  const t = new SessionTracker()
  t.handle(session, ev('turn/start', { turn: 1 }, 1000))
  t.handle(session, ev('assistant/message', { text: '旧内容' }, 1100))
  t.handle(session, ev('turn/end', { turn: 1, reason: { kind: 'completed' } }, 2000))
  t.handle(session, ev('turn/start', { turn: 2 }, 3000))
  const out = t.handle(session, ev('turn/end', { turn: 2, reason: { kind: 'completed' } }, 4000))
  assert.equal(out[0].summary, '本轮已完成。')
})

test('goal/change with a terminal status becomes a goal event', () => {
  const t = new SessionTracker()
  const out = t.handle(session, ev('goal/change', { status: 'completed', title: '发布 v1' }, 1000))
  assert.equal(out[0].kind, 'goal.completed')
  assert.equal(out[0].summary, '发布 v1')
  assert.deepEqual(t.handle(session, ev('goal/change', { status: 'active' }, 1000)), [])
})
