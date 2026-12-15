/**
 * Session event normalizer. Consumes the DSH `session/event` stream
 * (`turn/start`, `assistant/message`, `tool/result`, `turn/end`, ...) and turns
 * it into NotifyEvents. Pure apart from its bounded per-session memory.
 */
import { clip, meta } from './render.js'

const MAX_TRACKED = 300

/** Pull display text out of the many shapes a message part can take. */
export function textOf(data) {
  if (data == null) return ''
  if (typeof data === 'string') return data
  if (Array.isArray(data)) return data.map(textOf).join('')
  if (typeof data !== 'object') return ''
  if (typeof data.text === 'string') return data.text
  if (typeof data.content === 'string') return data.content
  if (typeof data.output === 'string') return data.output
  const c = data.content ?? data.message?.content ?? data.parts ?? data.result
  if (typeof c === 'string') return c
  if (Array.isArray(c)) return c.map(textOf).join('')
  if (c && typeof c === 'object') return textOf(c)
  return ''
}

function lastParagraph(text, max = 240) {
  const parts = String(text ?? '').trim().split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)
  const last = parts.length > 0 ? parts[parts.length - 1] : ''
  return clip(last.replace(/\s+/g, ' '), max)
}

function firstLine(text, max = 240) {
  return clip(String(text ?? '').trim().split(/\r?\n/)[0] ?? '', max)
}

const TURN_END_KIND = {
  completed: 'turn.completed',
  blocked: 'turn.blocked',
  error: 'turn.failed',
  interrupted: 'turn.interrupted',
  aborted: 'turn.aborted',
  'max-tokens': 'turn.max-tokens',
}

export class SessionTracker {
  constructor() {
    /** @type {Map<string, object>} */
    this.map = new Map()
  }

  state(id) {
    let st = this.map.get(id)
    if (!st) {
      st = { title: '', startedAt: null, turn: null, lastText: '', errorText: '', failedTool: null, lastTool: null }
      this.map.set(id, st)
      if (this.map.size > MAX_TRACKED) this.map.delete(this.map.keys().next().value)
    }
    return st
  }

  reset() {
    this.map.clear()
  }

  /**
   * @param {{id?: string, sessionId?: string}} session
   * @param {{type?: string, time?: number, data?: any}} event
   * @returns {object[]} zero or more NotifyEvents
   */
  handle(session, event, now = Date.now()) {
    const id = session?.id ?? session?.sessionId
    if (!id || !event || typeof event.type !== 'string') return []
    const data = event.data && typeof event.data === 'object' ? event.data : {}
    const time = typeof event.time === 'number' && event.time > 0 ? event.time : now
    const st = this.state(id)

    switch (event.type) {
      case 'session/title':
        if (typeof data.title === 'string' && data.title.trim() !== '') st.title = data.title.trim()
        return []
      case 'turn/start':
        st.turn = data.turn ?? null
        st.startedAt = time
        st.lastText = ''
        st.errorText = ''
        st.failedTool = null
        return []
      case 'assistant/message': {
        const text = textOf(data)
        if (text) st.lastText = text
        return []
      }
      case 'tool/call':
        if (typeof data.name === 'string') st.lastTool = data.name
        else if (typeof data.toolName === 'string') st.lastTool = data.toolName
        return []
      case 'tool/result':
        if (data.isError === true || data.error === true) {
          const name = data.name ?? data.toolName ?? st.lastTool
          if (typeof name === 'string') st.failedTool = name
          const text = textOf(data)
          if (text) st.errorText = text
        }
        return []
      case 'turn/end':
        return this.#turnEnd(id, st, data, time)
      case 'goal/change': {
        const status = data.status ?? data.state ?? data.goal?.status
        const summary = typeof data.summary === 'string' ? data.summary : typeof data.title === 'string' ? data.title : ''
        if (status === 'done' || status === 'completed') {
          return [this.#make(id, st, 'goal.completed', time, { summary, detail: '' })]
        }
        if (status === 'blocked') return [this.#make(id, st, 'goal.blocked', time, { summary, detail: '' })]
        return []
      }
      default:
        return []
    }
  }

  #turnEnd(id, st, data, time) {
    const reason = data.reason && typeof data.reason === 'object' ? data.reason : {}
    const kind = typeof reason.kind === 'string' ? reason.kind : 'completed'
    const our = TURN_END_KIND[kind]
    if (!our) return []
    const startedAt = typeof st.startedAt === 'number' ? st.startedAt : time
    const durationMs = Math.max(0, time - startedAt)
    let summary = ''
    let detail = ''
    if (our === 'turn.completed') {
      summary = lastParagraph(st.lastText) || '本轮已完成。'
    } else if (our === 'turn.failed') {
      const message = st.errorText || reason.message || reason.error?.message || '本轮因错误结束'
      summary = firstLine(message)
      detail = st.failedTool ? `失败工具：${st.failedTool}` : ''
    } else if (our === 'turn.blocked') {
      summary = firstLine(reason.message ?? reason.displayReason ?? '本轮被阻塞，需要人工处理。')
    } else if (our === 'turn.max-tokens') {
      summary = '已达到本轮最大输出长度。'
    } else if (our === 'turn.interrupted') {
      summary = '本轮被中断。'
    } else if (our === 'turn.aborted') {
      summary = '本轮已取消。'
    }
    return [this.#make(id, st, our, time, { summary, detail, durationMs, startedAt })]
  }

  #make(id, st, kind, time, extra = {}) {
    return {
      id: `${kind}:${id}:${st.turn ?? 0}:${time}`,
      kind,
      severity: meta(kind).severity,
      sessionId: id,
      sessionTitle: st.title || id,
      turnId: st.turn ?? null,
      summary: extra.summary ?? '',
      detail: extra.detail ?? '',
      durationMs: extra.durationMs,
      startedAt: extra.startedAt,
      endedAt: time,
    }
  }
}
