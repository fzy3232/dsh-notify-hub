import test from 'node:test'
import assert from 'node:assert/strict'
import { Policy, RateLimiter, inQuietHours } from '../lib/policy.js'
import { defaultConfig, normalizeConfig } from '../lib/config.js'

const at = (h, m = 0) => new Date(2026, 0, 1, h, m, 0, 0)

const event = (over = {}) => ({
  id: 'evt-1',
  kind: 'turn.completed',
  severity: 'done',
  durationMs: 30_000,
  ...over,
})

test('inQuietHours handles same-day and overnight windows', () => {
  assert.equal(inQuietHours({ enabled: true, start: '09:00', end: '17:00' }, at(10)), true)
  assert.equal(inQuietHours({ enabled: true, start: '09:00', end: '17:00' }, at(18)), false)
  assert.equal(inQuietHours({ enabled: true, start: '22:00', end: '08:00' }, at(23, 30)), true)
  assert.equal(inQuietHours({ enabled: true, start: '22:00', end: '08:00' }, at(7, 59)), true)
  assert.equal(inQuietHours({ enabled: true, start: '22:00', end: '08:00' }, at(8)), false)
  assert.equal(inQuietHours({ enabled: false, start: '22:00', end: '08:00' }, at(23)), false)
})

test('policy filters disabled, unlisted events and short turns', () => {
  const policy = new Policy()
  const cfg = defaultConfig()
  assert.equal(policy.check(event(), { ...cfg, enabled: false }).reason, 'disabled')
  assert.equal(policy.check(event({ kind: 'turn.aborted' }), cfg).reason, 'event-off')
  assert.equal(policy.check(event({ durationMs: 100 }), { ...cfg, minDurationMs: 1000 }).reason, 'too-short')
  assert.equal(policy.check(event({ durationMs: 5000 }), { ...cfg, minDurationMs: 1000 }).ok, true)
})

test('policy dedupes repeated ids within the TTL', () => {
  const policy = new Policy({ dedupeTtlMs: 1000 })
  const cfg = defaultConfig()
  assert.equal(policy.check(event(), cfg, 0).ok, true)
  assert.equal(policy.check(event(), cfg, 500).reason, 'duplicate')
  assert.equal(policy.check(event({ id: 'evt-2' }), cfg, 500).ok, true)
  // after the TTL the same id is deliverable again
  assert.equal(policy.check(event(), cfg, 1500).ok, true)
})

test('quiet hours suppress ordinary states but allow the configured severities', () => {
  const policy = new Policy()
  const quiet = { enabled: true, start: '00:00', end: '23:59', allow: ['failed', 'needs-action'] }
  const cfg = { ...normalizeConfig(defaultConfig()), quietHours: quiet }
  const noon = at(12).getTime()
  assert.equal(policy.check(event(), cfg, noon).reason, 'quiet')
  assert.equal(policy.check(event({ id: 'f', kind: 'turn.failed', severity: 'failed' }), cfg, noon).ok, true)
  assert.equal(policy.check(event({ id: 'a', kind: 'approval.requested', severity: 'needs-action' }), cfg, noon).ok, true)
})

test('rate limiter caps a channel within the window', () => {
  const limiter = new RateLimiter(2, 1000)
  assert.equal(limiter.allow('dingtalk', 0), true)
  assert.equal(limiter.allow('dingtalk', 100), true)
  assert.equal(limiter.allow('dingtalk', 200), false)
  assert.equal(limiter.allow('dingtalk', 1200), true)
})
