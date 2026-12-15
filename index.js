/**
 * dsh-notify-hub — Host (Node) entry.
 *
 * Owns the HTTP surface under `/notify-hub` (SSE stream + config + test),
 * normalizes DSH session/approval/question events and fans them out to the
 * enabled channels.
 */
import { defaultConfig, loadConfig, normalizeConfig, saveConfig, maskWebhook, CHANNEL_TYPES } from './lib/config.js'
import { SseHub } from './lib/hub.js'
import { NotifyRuntime } from './lib/runtime.js'

export const name = 'notify-hub'
export const inject = ['webServer']

const MAX_BODY = 256 * 1024

function sendJson(res, status, body) {
  if (res.headersSent) {
    try {
      res.end()
    } catch {
      /* gone */
    }
    return
  }
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readJson(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new Error('请求体过大')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text) return {}
  const parsed = JSON.parse(text)
  return parsed && typeof parsed === 'object' ? parsed : {}
}

function invalidWebhook(config) {
  for (const type of ['feishu', 'wecom', 'dingtalk']) {
    const url = config.channels[type]?.webhook ?? ''
    if (url !== '' && !/^https?:\/\/\S+$/i.test(url)) return type
  }
  return null
}

function publicStatus(runtime) {
  return {
    ...runtime.status(),
    webhooks: Object.fromEntries(
      ['feishu', 'wecom', 'dingtalk'].map((t) => [t, maskWebhook(runtime.config.channels[t]?.webhook ?? '')]),
    ),
  }
}

async function handleRequest(req, res, runtime, hub) {
  let url
  try {
    url = new URL(req.url ?? '/', 'http://localhost')
  } catch {
    sendJson(res, 400, { error: 'bad url' })
    return
  }
  const path = url.pathname.replace(/^\/notify-hub(?=\/|$)/, '') || '/'
  const method = (req.method ?? 'GET').toUpperCase()

  try {
    if (method === 'GET' && path === '/events') {
      hub.add(res)
      return
    }
    if (method === 'GET' && path === '/config') {
      sendJson(res, 200, { config: runtime.config, status: publicStatus(runtime) })
      return
    }
    if (method === 'POST' && path === '/config') {
      const body = await readJson(req)
      const incoming = body.config && typeof body.config === 'object' ? body.config : body
      const config = normalizeConfig(incoming)
      const bad = invalidWebhook(config)
      if (bad) {
        sendJson(res, 400, { error: `${bad} webhook 必须以 http:// 或 https:// 开头` })
        return
      }
      saveConfig(config)
      runtime.setConfig(config)
      sendJson(res, 200, { ok: true, config, status: publicStatus(runtime) })
      return
    }
    if (method === 'POST' && path === '/test') {
      const body = await readJson(req)
      const channel = typeof body.channel === 'string' && body.channel !== '' ? body.channel : 'all'
      if (channel !== 'all' && !CHANNEL_TYPES.includes(channel)) {
        sendJson(res, 400, { error: `未知渠道：${channel}` })
        return
      }
      const results = await runtime.sendTest(channel)
      sendJson(res, 200, { ok: true, results })
      return
    }
    if (method === 'GET' && path === '/health') {
      sendJson(res, 200, { ok: true, ...publicStatus(runtime) })
      return
    }
    sendJson(res, 404, { error: 'not found' })
  } catch (error) {
    sendJson(res, 500, { error: error?.message ?? String(error) })
  }
}

export function apply(ctx, _pluginConfig) {
  const hub = new SseHub()
  const runtime = new NotifyRuntime(ctx, hub)
  runtime.setConfig(loadConfig() ?? defaultConfig())

  ctx.on('session/event', (session, event) => {
    void runtime.handleSessionEvent(session, event)
  })

  ctx.on('approval/request', (req, next) => {
    void runtime.handleApproval(req).catch(() => {})
    return typeof next === 'function' ? next() : undefined
  })

  ctx.on('user-questions/request', (req, next) => {
    void runtime.handleQuestion(req).catch(() => {})
    return typeof next === 'function' ? next() : undefined
  })

  ctx.effect(() =>
    ctx.webServer.register({
      auth: 'anonymous',
      kind: 'prefix',
      path: '/notify-hub',
      handler: (req, res) => {
        void handleRequest(req, res, runtime, hub)
      },
    }),
  )

  ctx.effect(() => () => hub.closeAll())
}
