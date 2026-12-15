/** WeCom (企业微信) group bot webhook adapter. */
import { renderWecom } from '../render.js'
import { postJson } from './http.js'

export async function send(event, channel) {
  const url = channel.webhook
  if (!url) return { ok: false, detail: '缺少企业微信 webhook 地址' }
  try {
    const r = await postJson(url, renderWecom(event, channel))
    if (!r.ok) return { ok: false, status: r.status, detail: `HTTP ${r.status} ${r.text}` }
    const errcode = r.json?.errcode
    if (errcode !== undefined && errcode !== 0) {
      return { ok: false, status: r.status, detail: `企业微信拒绝：errcode ${errcode} ${r.json?.errmsg ?? ''}`.trim() }
    }
    return { ok: true, status: r.status }
  } catch (error) {
    return { ok: false, detail: error?.message ?? String(error) }
  }
}
