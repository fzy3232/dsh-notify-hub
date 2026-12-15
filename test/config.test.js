import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defaultConfig, normalizeConfig, maskWebhook, DEFAULT_EVENTS, EVENT_KINDS } from '../lib/config.js'

test('defaults are self-consistent', () => {
  const cfg = defaultConfig()
  assert.equal(cfg.enabled, true)
  for (const e of DEFAULT_EVENTS) assert.ok(EVENT_KINDS.includes(e))
  assert.equal(cfg.channels.browser.enabled, true)
  assert.equal(cfg.channels.desktop.enabled, false)
  assert.equal(cfg.quietHours.enabled, false)
})

test('normalizeConfig coerces garbage into a complete config', () => {
  const cfg = normalizeConfig({
    enabled: 'yes',
    events: ['turn.completed', 'bogus', 'turn.completed', 7],
    minDurationMs: -5,
    quietHours: { enabled: true, start: '25:00', end: '08:00', allow: ['failed', 'nope'] },
    channels: {
      feishu: { enabled: true, webhook: '  https://a/b  ', format: 'weird', mentionAll: false },
      dingtalk: { atMobiles: [' 138 ', '', 3], isAtAll: 'yes' },
      unknown: { enabled: true },
    },
  })
  assert.equal(cfg.enabled, true)
  assert.deepEqual(cfg.events, ['turn.completed'])
  assert.equal(cfg.minDurationMs, 0)
  assert.equal(cfg.quietHours.start, '22:00')
  assert.deepEqual(cfg.quietHours.allow, ['failed'])
  assert.equal(cfg.channels.feishu.webhook, 'https://a/b')
  assert.equal(cfg.channels.feishu.format, 'card')
  assert.equal(cfg.channels.feishu.mentionAll, false)
  assert.deepEqual(cfg.channels.dingtalk.atMobiles, ['138'])
  assert.equal(cfg.channels.dingtalk.isAtAll, false)
  assert.equal(cfg.channels.wecom.enabled, false)
  assert.equal('unknown' in cfg.channels, false)
})

test('normalizeConfig keeps arrays fresh per call', () => {
  const a = defaultConfig()
  a.events.push('turn.aborted')
  assert.equal(defaultConfig().events.includes('turn.aborted'), false)
})

test('maskWebhook hides most of the token', () => {
  assert.equal(maskWebhook('https://open.feishu.cn/open-apis/bot/v2/hook/abcd-1234-token'), 'https://open.feishu.cn/open-apis/bot/v2/hook/abcd…')
  assert.equal(maskWebhook('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abcdef123456'), 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abcd…')
  assert.equal(maskWebhook(''), '')
})

test('load/save round-trip uses DSH_HOME', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notify-hub-'))
  const prev = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  try {
    const { loadConfig, saveConfig, configPath } = await import('../lib/config.js')
    assert.equal(loadConfig(), null)
    const cfg = normalizeConfig({ channels: { feishu: { enabled: true, webhook: 'https://x/y' } } })
    saveConfig(cfg)
    assert.equal(configPath(), path.join(dir, 'notify-hub', 'config.json'))
    assert.deepEqual(loadConfig(), cfg)
  } finally {
    if (prev === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prev
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
