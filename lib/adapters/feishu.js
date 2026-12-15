/** Feishu custom bot webhook adapter. */
import { renderFeishu } from '../render.js'
import { feishuSign } from '../sign.js'
import { postJson } from './http.js'

export async function send(event, channel) {
  const url = channel.webhook
  if (!url) return { ok: false, detail: '缺少飞书 webhook 地址' }
  try {
    const body = renderFeishu(event, channel)
    if (channel.secret) {
      const timestamp = String(Math.floor(Date.now() / 1000))
      body.timestamp = timestamp
      body.sign = feishuSign(channel.secret, timestamp)
    }
    const r = await postJson(url, body)
    if (!r.ok) return { ok: false, status: r.status, detail: `HTTP ${r.status} ${r.text}` }
    const code = r.json?.code ?? r.json?.StatusCode
    if (code !== undefined && code !== 0) {
      return { ok: false, status: r.status, detail: `飞书拒绝：code ${code} ${r.json?.msg ?? r.json?.StatusMessage ?? ''}`.trim() }
    }
    return { ok: true, status: r.status }
  } catch (error) {
    return { ok: false, detail: error?.message ?? String(error) }
  }
}
