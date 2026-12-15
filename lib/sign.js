/** Signing helpers for Feishu and DingTalk custom bots (HMAC-SHA256, base64). */
import { createHmac } from 'node:crypto'

export function hmacBase64(secret, data) {
  return createHmac('sha256', secret).update(data).digest('base64')
}

/**
 * Feishu: stringToSign = `${timestamp}\n${secret}`, HMAC-SHA256 keyed by the
 * secret, base64 verbatim in the request body.
 * @param {string} secret
 * @param {string|number} timestamp seconds
 */
export function feishuSign(secret, timestamp) {
  return hmacBase64(secret, `${timestamp}\n${secret}`)
}

/**
 * DingTalk: stringToSign = `${timestamp}\n${secret}`, HMAC-SHA256 keyed by the
 * secret. The caller URL-encodes the base64 result into the `sign` query.
 * @param {string} secret
 * @param {string|number} timestamp milliseconds
 */
export function dingtalkSign(secret, timestamp) {
  return hmacBase64(secret, `${timestamp}\n${secret}`)
}
