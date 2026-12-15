/**
 * Pure renderers: one normalized NotifyEvent -> the payload for each channel.
 * No I/O here, so the whole feedback matrix is unit-testable.
 */

/** @type {Record<string, {severity: string, icon: string, label: string}>} */
export const KIND_META = {
  'turn.completed': { severity: 'done', icon: '✅', label: '完成' },
  'turn.blocked': { severity: 'needs-action', icon: '🚧', label: '阻塞' },
  'turn.failed': { severity: 'failed', icon: '❌', label: '失败' },
  'turn.interrupted': { severity: 'info', icon: '⏹️', label: '中断' },
  'turn.aborted': { severity: 'info', icon: '⏹️', label: '已取消' },
  'turn.max-tokens': { severity: 'failed', icon: '⚠️', label: '达到长度上限' },
  'approval.requested': { severity: 'needs-action', icon: '⏳', label: '等待审批' },
  'question.requested': { severity: 'needs-action', icon: '❓', label: '等待回答' },
  'goal.completed': { severity: 'done', icon: '🎯', label: '目标达成' },
  'goal.blocked': { severity: 'needs-action', icon: '🚧', label: '目标受阻' },
  'agent.error': { severity: 'failed', icon: '❌', label: '出错' },
  'subagent.finished': { severity: 'info', icon: 'ℹ️', label: '子任务完成' },
  'job.finished': { severity: 'info', icon: 'ℹ️', label: '后台任务完成' },
  'workflow.finished': { severity: 'info', icon: 'ℹ️', label: '工作流结束' },
}

export function meta(kind) {
  return KIND_META[kind] ?? { severity: 'info', icon: 'ℹ️', label: '通知' }
}

/** States that ask for a human: they stay on screen and may @ people. */
export function needsHuman(severity) {
  return severity === 'needs-action' || severity === 'failed'
}

export function severityColorFeishu(severity) {
  return { done: 'green', 'needs-action': 'orange', failed: 'red', info: 'grey' }[severity] ?? 'grey'
}

export function severityColorWecom(severity) {
  return { done: 'info', 'needs-action': 'warning', failed: 'comment', info: 'comment' }[severity] ?? 'comment'
}

export function fmtDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 1000) return ''
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return r ? `${m}m ${r}s` : `${m}m`
}

export function clip(text, max) {
  if (typeof text !== 'string') return ''
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - 1))}…`
}

/** Truncate to a UTF-8 byte budget without splitting a code point. */
export function clipBytes(text, maxBytes) {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text
  // '…' is 3 bytes in UTF-8, so reserve its budget before walking characters.
  const budget = Math.max(0, maxBytes - Buffer.byteLength('…', 'utf8'))
  let out = ''
  let used = 0
  for (const ch of text) {
    const b = Buffer.byteLength(ch, 'utf8')
    if (used + b > budget) break
    out += ch
    used += b
  }
  return `${out}…`
}

export function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Shared plain-text form every channel starts from. */
export function plain(event) {
  const m = meta(event.kind)
  return {
    icon: m.icon,
    label: m.label,
    severity: m.severity,
    title: `${m.icon} ${m.label} · ${event.sessionTitle || '未命名会话'}`,
    body: typeof event.summary === 'string' ? event.summary : '',
    footer: [fmtDuration(event.durationMs), event.detail].filter(Boolean).join(' · '),
  }
}

/**
 * Feishu custom bot: interactive card (colored header) or plain text.
 * https://open.feishu.cn/open-apis/bot/v2/hook/{token}
 */
export function renderFeishu(event, channel = {}) {
  const p = plain(event)
  const mention = channel.mentionAll !== false && needsHuman(p.severity)
  if (channel.format === 'text') {
    const text = [p.title, p.body, p.footer, mention ? '@所有人' : ''].filter(Boolean).join('\n')
    return { msg_type: 'text', content: { text: clip(text, 3000) } }
  }
  const lines = []
  if (p.body) lines.push(escapeHtml(p.body))
  if (p.footer) lines.push(escapeHtml(p.footer))
  if (mention) lines.push('<at id=all></at>')
  const elements = []
  if (lines.length > 0) {
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: lines.join('\n') } })
  }
  return {
    msg_type: 'interactive',
    card: {
      config: { wide_screen_mode: true },
      header: { template: severityColorFeishu(p.severity), title: { tag: 'plain_text', content: clip(p.title, 120) } },
      elements,
    },
  }
}

/**
 * WeCom group bot. Markdown supports `<font color>`; mentions require a text
 * message, so human-action states fall back to text + mentioned_list.
 */
export function renderWecom(event, channel = {}) {
  const p = plain(event)
  const mention = channel.mentionAll !== false && needsHuman(p.severity)
  if (mention) {
    const text = [p.title, p.body, p.footer].filter(Boolean).join('\n')
    return {
      msgtype: 'text',
      text: { content: clipBytes(text, 3900), mentioned_list: ['@all'] },
    }
  }
  const parts = [`<font color="${severityColorWecom(p.severity)}">${escapeHtml(p.title)}</font>`]
  if (p.body) parts.push(escapeHtml(p.body))
  if (p.footer) parts.push(`<font color="comment">${escapeHtml(p.footer)}</font>`)
  return { msgtype: 'markdown', markdown: { content: clipBytes(parts.join('\n'), 3900) } }
}

/** DingTalk custom bot: markdown message with optional @mobiles / @all. */
export function renderDingtalk(event, channel = {}) {
  const p = plain(event)
  const human = needsHuman(p.severity)
  const mobiles = Array.isArray(channel.atMobiles) ? channel.atMobiles.filter(Boolean) : []
  const isAtAll = channel.isAtAll === true && human
  const atMobiles = human ? mobiles : []
  const at = {}
  if (atMobiles.length > 0) at.atMobiles = atMobiles
  if (isAtAll) at.isAtAll = true
  const lines = [`### ${p.title}`]
  if (p.body) lines.push(`> ${p.body.replace(/\n+/g, '\n> ')}`)
  if (p.footer) lines.push(`---\n${p.footer}`)
  const mentions = []
  if (isAtAll) mentions.push('@所有人')
  for (const m of atMobiles) mentions.push(`@${m}`)
  if (mentions.length > 0) lines.push(mentions.join(' '))
  return {
    msgtype: 'markdown',
    markdown: { title: clip(p.title, 60), text: clip(lines.join('\n\n'), 3000) },
    at,
  }
}

/** Native desktop toast (Windows WinRT / macOS notification center). */
export function renderDesktop(event) {
  const p = plain(event)
  const body = clip([p.body, p.footer].filter(Boolean).join('\n'), 180)
  return { title: clip(p.title, 80), subtitle: p.label, body, severity: p.severity }
}

/** In-page / browser Notification payload broadcast over SSE. */
export function renderBrowser(event) {
  const p = plain(event)
  return {
    id: event.id,
    kind: event.kind,
    severity: p.severity,
    icon: p.icon,
    label: p.label,
    title: clip(p.title, 100),
    body: clip([p.body, p.footer].filter(Boolean).join('\n'), 240),
    sessionId: event.sessionId ?? null,
    sessionTitle: event.sessionTitle ?? '',
    sticky: needsHuman(p.severity),
    test: event.test === true,
    at: event.endedAt ?? Date.now(),
  }
}
