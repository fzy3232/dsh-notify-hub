/**
 * NotifyRuntime: turns DSH session events into normalized NotifyEvents, runs
 * them through policy (filter / quiet hours / dedupe), and fans them out to the
 * enabled channels (browser SSE + webhook / desktop adapters).
 */
import { SessionTracker, textOf } from './events.js'
import { Policy, RateLimiter } from './policy.js'
import { clip, meta, needsHuman, renderBrowser } from './render.js'
import { defaultConfig, CHANNEL_TYPES } from './config.js'
import * as feishu from './adapters/feishu.js'
import * as wecom from './adapters/wecom.js'
import * as dingtalk from './adapters/dingtalk.js'
import * as desktop from './adapters/desktop.js'

const ADAPTERS = { feishu, wecom, dingtalk, desktop }
const RECENT_MAX = 30

export class NotifyRuntime {
  /**
   * @param {any} ctx host plugin context (unused today, kept for future DSH services)
   * @param {import('./hub.js').SseHub} hub
   */
  constructor(ctx, hub) {
    this.ctx = ctx
    this.hub = hub
    this.tracker = new SessionTracker()
    this.policy = new Policy()
    this.limiter = new RateLimiter(20, 60_000)
    this.config = defaultConfig()
    this.stats = { dispatched: 0, delivered: 0, failed: 0 }
    /** @type {Array<{at:number, id:string, kind:string, title:string, results:Record<string, any>}>} */
    this.recent = []
  }

  setConfig(config) {
    this.config = config
  }

  /** @param {{id?: string, sessionId?: string}} session @param {any} event */
  async handleSessionEvent(session, event) {
    let events = []
    try {
      events = this.tracker.handle(session, event)
    } catch (error) {
      this.ctx?.logger?.warn?.('notify-hub: session event normalize failed', error)
      return
    }
    for (const ev of events) {
      try {
        await this.dispatch(ev)
      } catch (error) {
        this.ctx?.logger?.warn?.('notify-hub: dispatch failed', error)
      }
    }
  }

  sessionIdOf(req) {
    return (
      req?.sessionId ??
      req?.session?.id ??
      req?.agent?.sessionId ??
      req?.agent?.session?.id ??
      req?.agent?.id ??
      'unknown'
    )
  }

  /** Waterfall hook: a tool call is waiting for the user's approval. */
  async handleApproval(req) {
    const sessionId = this.sessionIdOf(req)
    const st = this.tracker.state(sessionId)
    const tool = typeof req?.toolName === 'string' && req.toolName !== '' ? req.toolName : '工具'
    const why = req?.displayReason ?? req?.reason ?? ''
    const event = this.#actionEvent(sessionId, st, 'approval.requested', {
      summary: `工具「${tool}」请求你的批准${why ? `：${clip(String(why), 160)}` : ''}`,
      detail: req?.callId ? `调用：${req.callId}` : '',
    })
    await this.dispatch(event)
  }

  /** Waterfall hook: the assistant is asking the user a question. */
  async handleQuestion(req) {
    const sessionId = this.sessionIdOf(req)
    const st = this.tracker.state(sessionId)
    const qs = req?.questions ?? req?.items ?? []
    const q0 = Array.isArray(qs) ? qs[0] : qs
    const text = q0?.question ?? q0?.text ?? q0?.prompt ?? req?.question ?? '助手正在等待你回答问题'
    const count = Array.isArray(qs) && qs.length > 1 ? `（共 ${qs.length} 个问题）` : ''
    const event = this.#actionEvent(sessionId, st, 'question.requested', {
      summary: `助手在等待你回答${count}：${clip(String(text), 160)}`,
      detail: '',
    })
    await this.dispatch(event)
  }

  #actionEvent(sessionId, st, kind, extra) {
    const now = Date.now()
    return {
      id: `${kind}:${sessionId}:${now}`,
      kind,
      severity: meta(kind).severity,
      sessionId,
      sessionTitle: st.title || sessionId,
      turnId: st.turn ?? null,
      summary: extra.summary ?? '',
      detail: extra.detail ?? '',
      endedAt: now,
    }
  }

  /** Policy-checked delivery for a real event. */
  async dispatch(event) {
    const decision = this.policy.check(event, this.config)
    if (!decision.ok) return { ok: false, reason: decision.reason }
    const channels = CHANNEL_TYPES.filter((c) => this.config.channels[c]?.enabled)
    const results = await this.fanout(event, channels)
    this.stats.dispatched += 1
    for (const r of Object.values(results)) {
      if (r?.ok) this.stats.delivered += 1
      else this.stats.failed += 1
    }
    this.#remember(event, results)
    return { ok: true, results }
  }

  /**
   * Deliver one event to the given channels, bypassing policy and channel
   * `enabled` flags (used by the "send test" button and unit tests).
   * @returns {Promise<Record<string, {ok:boolean, detail?:string, status?:number}>>}
   */
  async fanout(event, channels, { force = false } = {}) {
    const results = {}
    if (channels.includes('browser')) {
      const payload = renderBrowser(event)
      payload.systemNotification = this.config.channels.browser?.systemNotification !== false
      const hasClients = this.hub.size > 0
      this.hub.broadcast({ type: 'notify', payload })
      results.browser = { ok: true, detail: hasClients ? `已推送至 ${this.hub.size} 个页面` : '当前没有已连接的页面' }
      if (!hasClients) results.browser.ok = false
    }
    for (const ch of ['feishu', 'wecom', 'dingtalk', 'desktop']) {
      if (!channels.includes(ch)) continue
      const channel = this.config.channels[ch]
      if (!channel?.enabled && !force) continue
      if (ch === 'dingtalk' && !this.limiter.allow('dingtalk')) {
        results[ch] = { ok: false, detail: '钉钉限流（20 条/分钟），已跳过' }
        continue
      }
      try {
        results[ch] = await ADAPTERS[ch].send(event, channel)
      } catch (error) {
        results[ch] = { ok: false, detail: error?.message ?? String(error) }
      }
    }
    return results
  }

  /** Send a synthetic test event for one channel (or all). */
  async sendTest(channel = 'all') {
    const event = {
      id: `test:${Date.now()}`,
      kind: 'turn.completed',
      severity: 'done',
      sessionId: 'test',
      sessionTitle: 'dsh-notify-hub 测试',
      turnId: null,
      summary: '这是一条测试通知，说明当前渠道工作正常。',
      detail: '',
      endedAt: Date.now(),
      test: true,
    }
    const channels = channel === 'all' ? [...CHANNEL_TYPES] : [channel]
    return this.fanout(event, channels, { force: true })
  }

  #remember(event, results) {
    const payload = renderBrowser(event)
    this.recent.unshift({
      at: Date.now(),
      id: event.id,
      kind: event.kind,
      title: payload.title,
      severity: event.severity,
      results,
    })
    if (this.recent.length > RECENT_MAX) this.recent.length = RECENT_MAX
  }

  status() {
    return {
      stats: { ...this.stats },
      subscribers: this.hub.size,
      recent: this.recent.slice(0, 10),
    }
  }
}

export { needsHuman, textOf }
