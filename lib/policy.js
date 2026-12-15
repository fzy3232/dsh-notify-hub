/** Delivery policy: event filter, quiet hours, dedupe and per-channel throttling. */
import { meta } from './render.js'

export function inQuietHours(quiet, now = new Date()) {
  if (!quiet || quiet.enabled !== true) return false
  if (typeof quiet.start !== 'string' || typeof quiet.end !== 'string') return false
  const [sh, sm] = quiet.start.split(':').map(Number)
  const [eh, em] = quiet.end.split(':').map(Number)
  if (![sh, sm, eh, em].every(Number.isFinite)) return false
  const start = sh * 60 + sm
  const end = eh * 60 + em
  if (start === end) return false
  const m = now.getHours() * 60 + now.getMinutes()
  return start < end ? m >= start && m < end : m >= start || m < end
}

export class Policy {
  constructor({ dedupeTtlMs = 10 * 60 * 1000 } = {}) {
    this.dedupeTtlMs = dedupeTtlMs
    /** @type {Map<string, number>} event id -> first seen at */
    this.seen = new Map()
  }

  /**
   * Decide whether an event should be delivered.
   * On success the event id is remembered (dedupe). Pure with respect to `now`.
   * @returns {{ok: boolean, reason?: string}}
   */
  check(event, config, now = Date.now()) {
    if (!config?.enabled) return { ok: false, reason: 'disabled' }
    if (!Array.isArray(config.events) || !config.events.includes(event.kind)) return { ok: false, reason: 'event-off' }
    const min = config.minDurationMs ?? 0
    if (min > 0 && typeof event.durationMs === 'number' && event.durationMs < min) return { ok: false, reason: 'too-short' }
    if (event.durationMs === undefined && ['turn.completed', 'turn.failed', 'turn.blocked'].includes(event.kind)) {
      // no duration measured for turn-less events; nothing to compare
    }
    if (inQuietHours(config.quietHours, new Date(now))) {
      const allow = Array.isArray(config.quietHours.allow) ? config.quietHours.allow : []
      if (!allow.includes(meta(event.kind).severity)) return { ok: false, reason: 'quiet' }
    }
    if (event.id && this.isDuplicate(event.id, now)) return { ok: false, reason: 'duplicate' }
    if (event.id) this.seen.set(event.id, now)
    this.prune(now)
    return { ok: true }
  }

  isDuplicate(id, now) {
    const at = this.seen.get(id)
    if (at === undefined) return false
    return now - at < this.dedupeTtlMs
  }

  prune(now = Date.now()) {
    if (this.seen.size < 500) return
    for (const [id, at] of this.seen) {
      if (now - at >= this.dedupeTtlMs) this.seen.delete(id)
    }
  }

  reset() {
    this.seen.clear()
  }
}

/**
 * Sliding-window counter for channels with a hard rate limit (DingTalk: 20/min).
 */
export class RateLimiter {
  constructor(limit = 20, windowMs = 60 * 1000) {
    this.limit = limit
    this.windowMs = windowMs
    /** @type {Map<string, number[]>} */
    this.hits = new Map()
  }

  allow(channel, now = Date.now()) {
    const list = (this.hits.get(channel) ?? []).filter((t) => now - t < this.windowMs)
    if (list.length >= this.limit) {
      this.hits.set(channel, list)
      return false
    }
    list.push(now)
    this.hits.set(channel, list)
    return true
  }

  reset() {
    this.hits.clear()
  }
}
