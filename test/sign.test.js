import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { dingtalkSign, feishuSign, hmacBase64 } from '../lib/sign.js'

test('hmacBase64 is plain HMAC-SHA256 base64', () => {
  const expected = createHmac('sha256', 'key').update('data').digest('base64')
  assert.equal(hmacBase64('key', 'data'), expected)
})

test('feishu signature signs `${timestamp}\\n${secret}` keyed by the secret', () => {
  const expected = createHmac('sha256', 's3cret').update('1700000000\ns3cret').digest('base64')
  assert.equal(feishuSign('s3cret', '1700000000'), expected)
})

test('dingtalk signature signs `${timestamp}\\n${secret}` keyed by the secret', () => {
  const expected = createHmac('sha256', 's3cret').update('1700000000000\ns3cret').digest('base64')
  assert.equal(dingtalkSign('s3cret', '1700000000000'), expected)
})
