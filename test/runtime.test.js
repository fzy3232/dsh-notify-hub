import test from 'node:test'
import assert from 'node:assert/strict'
import { NotifyRuntime } from '../lib/runtime.js'
import { defaultConfig } from '../lib/config.js'
import { signedUrl } from '../lib/adapters/dingtalk.js'

function fakeHub() {
  return {
    size: 1,
    broadcasts: [],
    broadcast(frame) {
      this.broadcasts.push(frame)
    },
  }
}

const event = (over = {}) => ({
  id: 'evt-1',
  kind: 'turn.completed',
  severity: 'done',
  sessionId: 's1',
  sessionTitle: '测试会话',
  summary: '完成了。',
  detail: '',
  durationMs: 5000,
  endedAt: Date.now(),
  ...over,
})

test('dispatch pushes a browser payload to the hub', async () => {
  const hub = fakeHub()
  const rt = new NotifyRuntime(null, hub)
  rt.setConfig(defaultConfig())
  const res = await rt.dispatch(event())
  assert.equal(res.ok, true)
  assert.equal(hub.broadcasts.length, 1)
  assert.equal(hub.broadcasts[0].type, 'notify')
  assert.equal(hub.broadcasts[0].payload.kind, 'turn.completed')
  assert.equal(hub.broadcasts[0].payload.systemNotification, true)
  assert.equal(rt.stats.dispatched, 1)
  assert.equal(rt.status().subscribers, 1)
})

test('dispatch respects disabled config, event filter and dedupe', async () => {
  const hub = fakeHub()
  const rt = new NotifyRuntime(null, hub)
  rt.setConfig({ ...defaultConfig(), enabled: false })
  assert.equal((await rt.dispatch(event())).reason, 'disabled')
  rt.setConfig(defaultConfig())
  assert.equal((await rt.dispatch(event({ kind: 'turn.aborted', severity: 'info' }))).reason, 'event-off')
  assert.equal((await rt.dispatch(event())).ok, true)
  assert.equal((await rt.dispatch(event())).reason, 'duplicate')
  assert.equal(hub.broadcasts.length, 1)
})

test('fanout with force posts a feishu card even when the channel is off', async () => {
  const hub = fakeHub()
  const rt = new NotifyRuntime(null, hub)
  const cfg = defaultConfig()
  cfg.channels.feishu.webhook = 'https://example.test/hook'
  rt.setConfig(cfg)
  const calls = []
  const prev = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ code: 0 }), { status: 200 })
  }
  try {
    const results = await rt.fanout(event(), ['feishu'], { force: true })
    assert.equal(results.feishu.ok, true)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'https://example.test/hook')
    const body = JSON.parse(calls[0].init.body)
    assert.equal(body.msg_type, 'interactive')
  } finally {
    globalThis.fetch = prev
  }
})

test('webhook rejection codes surface as failures', async () => {
  const hub = fakeHub()
  const rt = new NotifyRuntime(null, hub)
  const cfg = defaultConfig()
  cfg.channels.feishu.webhook = 'https://example.test/hook'
  cfg.channels.feishu.secret = 's3cret'
  rt.setConfig(cfg)
  const prev = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 19021, msg: 'sign match fail' }), { status: 200 })
  try {
    const results = await rt.fanout(event(), ['feishu'], { force: true })
    assert.equal(results.feishu.ok, false)
    assert.match(results.feishu.detail, /19021/)
    assert.match(results.feishu.detail, /sign match fail/)
  } finally {
    globalThis.fetch = prev
  }
})

test('missing webhook is reported instead of throwing', async () => {
  const hub = fakeHub()
  const rt = new NotifyRuntime(null, hub)
  rt.setConfig(defaultConfig())
  const results = await rt.fanout(event(), ['wecom'], { force: true })
  assert.equal(results.wecom.ok, false)
  assert.match(results.wecom.detail, /webhook/)
})

test('approval and question hooks emit needs-action events', async () => {
  const hub = fakeHub()
  const rt = new NotifyRuntime(null, hub)
  rt.setConfig({ ...defaultConfig(), events: [...defaultConfig().events, 'approval.requested', 'question.requested'] })
  await rt.handleApproval({ sessionId: 's9', toolName: 'bash', displayReason: '安装依赖' })
  await rt.handleQuestion({ sessionId: 's9', questions: [{ question: '用哪个数据库？' }] })
  assert.equal(hub.broadcasts.length, 2)
  assert.equal(hub.broadcasts[0].payload.severity, 'needs-action')
  assert.equal(hub.broadcasts[0].payload.sticky, true)
  assert.match(hub.broadcasts[0].payload.body, /bash/)
  assert.match(hub.broadcasts[1].payload.body, /用哪个数据库/)
})

test('dingtalk signedUrl keeps the access token and appends sign', () => {
  const url = signedUrl('https://oapi.dingtalk.com/robot/send?access_token=abc', 's3cret', 1_700_000_000_000)
  const u = new URL(url)
  assert.equal(u.searchParams.get('access_token'), 'abc')
  assert.equal(u.searchParams.get('timestamp'), '1700000000000')
  assert.ok(u.searchParams.get('sign'))
})
