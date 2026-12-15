/** DingTalk (钉钉) custom bot webhook adapter, with optional HMAC signing. */
import { renderDingtalk } from '../render.js'
import { dingtalkSign } from '../sign.js'
import { postJson } from './http.js'

export function signedUrl(webhook, secret, now = Date.now()) {
  const url = new URL(webhook)
  if (secret) {
    const timestamp = String(now)
    url.searchParams.set('timestamp', timestamp)
    url.searchParams.set('sign', dingtalkSign(secret, timestamp))
  }
  return url.toString()
}

export async function send(event, channel) {
  const url = channel.webhook
  if (!url) return { ok: false, detail: '缺少钉钉 webhook 地址' }
  try {
    const target = signedUrl(url, channel.secret)
    const r = await postJson(target, renderDingtalk(event, channel))
    if (!r.ok) return { ok: false, status: r.status, detail: `HTTP ${r.status} ${r.text}` }
    const errcode = r.json?.errcode
    if (errcode !== undefined && errcode !== 0) {
      return { ok: false, status: r.status, detail: `钉钉拒绝：errcode ${errcode} ${r.json?.errmsg ?? ''}`.trim() }
    }
    return { ok: true, status: r.status }
  } catch (error) {
    return { ok: false, detail: error?.message ?? String(error) }
  }
}
