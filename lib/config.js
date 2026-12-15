/**
 * Configuration model for dsh-notify-hub.
 *
 * The plugin owns a small JSON document under `$DSH_HOME/notify-hub/config.json`
 * (default `~/.dsh/notify-hub/config.json`). Keeping it outside the DSH profile
 * loader means the settings form can save and apply changes live, without
 * restarting the plugin (which would drop SSE clients and health state).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const EVENT_KINDS = [
  'turn.completed',
  'turn.blocked',
  'turn.failed',
  'turn.interrupted',
  'turn.aborted',
  'turn.max-tokens',
  'approval.requested',
  'question.requested',
  'goal.completed',
  'goal.blocked',
  'agent.error',
  'subagent.finished',
  'job.finished',
  'workflow.finished',
]

export const DEFAULT_EVENTS = [
  'turn.completed',
  'turn.blocked',
  'turn.failed',
  'approval.requested',
  'question.requested',
]

/** @returns {object} a fresh default configuration */
export function defaultConfig() {
  return {
    enabled: true,
    events: [...DEFAULT_EVENTS],
    minDurationMs: 0,
    quietHours: { enabled: false, start: '22:00', end: '08:00', allow: ['needs-action', 'failed'] },
    channels: {
      feishu: { enabled: false, webhook: '', secret: '', format: 'card', mentionAll: true },
      wecom: { enabled: false, webhook: '', mentionAll: true },
      dingtalk: { enabled: false, webhook: '', secret: '', atMobiles: [], isAtAll: false },
      // Off by default: a native OS toast is intrusive until the user opts in
      // on the settings page. Browser toasts are unobtrusive and start on.
      desktop: { enabled: false, sound: true, skipWhenFocused: true },
      browser: { enabled: true, systemNotification: true },
    },
  }
}

export const CHANNEL_TYPES = ['feishu', 'wecom', 'dingtalk', 'desktop', 'browser']

export function configDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'notify-hub')
}

export function configPath() {
  return path.join(configDir(), 'config.json')
}

function asBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function asString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function cleanTime(value, fallback) {
  return typeof value === 'string' && TIME_RE.test(value) ? value : fallback
}

/**
 * Coerce arbitrary input into a complete, valid configuration.
 * Unknown keys are dropped; every missing field falls back to its default.
 */
export function normalizeConfig(input) {
  const base = defaultConfig()
  const raw = input && typeof input === 'object' ? input : {}
  const events = Array.isArray(raw.events)
    ? [...new Set(raw.events.filter((e) => typeof e === 'string' && EVENT_KINDS.includes(e)))]
    : base.events
  const q = raw.quietHours && typeof raw.quietHours === 'object' ? raw.quietHours : {}
  const allow = Array.isArray(q.allow)
    ? [...new Set(q.allow.filter((s) => typeof s === 'string' && ['done', 'needs-action', 'failed', 'info'].includes(s)))]
    : base.quietHours.allow
  const ch = raw.channels && typeof raw.channels === 'object' ? raw.channels : {}
  const f = ch.feishu && typeof ch.feishu === 'object' ? ch.feishu : {}
  const w = ch.wecom && typeof ch.wecom === 'object' ? ch.wecom : {}
  const d = ch.dingtalk && typeof ch.dingtalk === 'object' ? ch.dingtalk : {}
  const dk = ch.desktop && typeof ch.desktop === 'object' ? ch.desktop : {}
  const b = ch.browser && typeof ch.browser === 'object' ? ch.browser : {}

  return {
    enabled: asBool(raw.enabled, base.enabled),
    events,
    minDurationMs: Math.max(0, asNumber(raw.minDurationMs, base.minDurationMs)),
    quietHours: {
      enabled: asBool(q.enabled, base.quietHours.enabled),
      start: cleanTime(q.start, base.quietHours.start),
      end: cleanTime(q.end, base.quietHours.end),
      allow,
    },
    channels: {
      feishu: {
        enabled: asBool(f.enabled, base.channels.feishu.enabled),
        webhook: asString(f.webhook, base.channels.feishu.webhook).trim(),
        secret: asString(f.secret, base.channels.feishu.secret).trim(),
        format: f.format === 'text' ? 'text' : 'card',
        mentionAll: asBool(f.mentionAll, base.channels.feishu.mentionAll),
      },
      wecom: {
        enabled: asBool(w.enabled, base.channels.wecom.enabled),
        webhook: asString(w.webhook, base.channels.wecom.webhook).trim(),
        mentionAll: asBool(w.mentionAll, base.channels.wecom.mentionAll),
      },
      dingtalk: {
        enabled: asBool(d.enabled, base.channels.dingtalk.enabled),
        webhook: asString(d.webhook, base.channels.dingtalk.webhook).trim(),
        secret: asString(d.secret, base.channels.dingtalk.secret).trim(),
        atMobiles: Array.isArray(d.atMobiles)
          ? d.atMobiles.filter((m) => typeof m === 'string' && m.trim() !== '').map((m) => m.trim()).slice(0, 20)
          : base.channels.dingtalk.atMobiles,
        isAtAll: asBool(d.isAtAll, base.channels.dingtalk.isAtAll),
      },
      desktop: {
        enabled: asBool(dk.enabled, base.channels.desktop.enabled),
        sound: asBool(dk.sound, base.channels.desktop.sound),
        skipWhenFocused: asBool(dk.skipWhenFocused, base.channels.desktop.skipWhenFocused),
      },
      browser: {
        enabled: asBool(b.enabled, base.channels.browser.enabled),
        systemNotification: asBool(b.systemNotification, base.channels.browser.systemNotification),
      },
    },
  }
}

/** Read the persisted configuration, or `null` when none has been saved yet. */
export function loadConfig() {
  try {
    const text = fs.readFileSync(configPath(), 'utf8')
    return normalizeConfig(JSON.parse(text))
  } catch {
    return null
  }
}

/** Persist atomically (write temp file, then rename). */
export function saveConfig(config) {
  const dir = configDir()
  fs.mkdirSync(dir, { recursive: true })
  const file = configPath()
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
  return file
}

/** Hide webhook tokens/secrets for status surfaces that only display. */
export function maskWebhook(url) {
  if (typeof url !== 'string' || url === '') return ''
  return url.replace(/(hook\/|access_token=|key=)([A-Za-z0-9_-]{4})[A-Za-z0-9_-]+/g, (m, prefix, head) => `${prefix}${head}…`)
}
