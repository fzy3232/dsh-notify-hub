/**
 * Cross-platform native desktop toast adapter (Windows / macOS / Linux).
 * Spawns a short-lived OS helper process; never throws out of send().
 */
import { spawn } from 'node:child_process'
import { renderDesktop } from '../render.js'

function run(command, args, { timeoutMs = 6000 } = {}) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let done = false
    let child
    try {
      child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    } catch (error) {
      resolve({ code: -1, stdout, stderr: String(error?.message ?? error) })
      return
    }
    const finish = (code) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ code: code ?? 0, stdout, stderr })
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        /* already gone */
      }
      finish(0)
    }, timeoutMs)
    child.stdout?.on('data', (d) => (stdout += d.toString()))
    child.stderr?.on('data', (d) => (stderr += d.toString()))
    child.on('error', (error) => {
      stderr += String(error?.message ?? error)
      finish(-1)
    })
    child.on('close', (code) => finish(code ?? 0))
  })
}

function psQuote(text) {
  return String(text ?? '').replace(/'/g, "''")
}

/** Windows: PowerShell NotifyIcon balloon, which Windows 10/11 shows as a toast. */
function windowsScript(p, channel) {
  const title = psQuote(p.title)
  const body = psQuote(p.body)
  const ms = Math.max(1000, Math.min(10000, Number(channel.durationMs) || 6000))
  return [
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    '$n = New-Object System.Windows.Forms.NotifyIcon',
    "$n.Icon = [System.Drawing.SystemIcons]::Information",
    '$n.Visible = $true',
    `$n.ShowBalloonTip(${ms}, '${title}', '${body}', 'Info')`,
    `Start-Sleep -Milliseconds ${ms}`,
    '$n.Dispose()',
  ].join('; ')
}

async function sendWindows(p, channel) {
  const script = windowsScript(p, channel)
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { timeoutMs: 9000 })
  if (r.code === 0) return { ok: true, detail: 'Windows 通知已触发' }
  return { ok: false, detail: `Windows 通知失败：${(r.stderr || r.stdout).trim().slice(0, 200)}` }
}

const MAC_SOUNDS = { done: 'Glass', failed: 'Basso', 'needs-action': 'Ping', info: 'Pop' }

function applescriptString(text) {
  return String(text ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')
}

async function sendDarwin(p, channel) {
  const sound = channel.sound === false ? '' : MAC_SOUNDS[p.severity] ?? 'Pop'
  const script = `display notification "${applescriptString(p.body)}" with title "${applescriptString(p.title)}"${sound ? ` sound name "${sound}"` : ''}`
  const r = await run('osascript', ['-e', script], { timeoutMs: 6000 })
  if (r.code === 0) return { ok: true, detail: 'macOS 通知已触发' }
  return { ok: false, detail: `macOS 通知失败：${(r.stderr || r.stdout).trim().slice(0, 200)}` }
}

async function sendLinux(p, channel) {
  const r = await run('notify-send', ['-a', 'DSH Notify Hub', p.title, p.body], { timeoutMs: 6000 })
  if (r.code === 0) return { ok: true, detail: 'Linux 通知已触发' }
  return { ok: false, detail: `Linux 通知失败：${(r.stderr || r.stdout).trim().slice(0, 200)}` }
}

/**
 * @param {object} event normalized NotifyEvent
 * @param {object} channel
 */
export async function send(event, channel = {}) {
  const p = renderDesktop(event)
  const platform = channel.platform && channel.platform !== 'auto' ? channel.platform : process.platform
  try {
    if (platform === 'win32') return await sendWindows(p, channel)
    if (platform === 'darwin') return await sendDarwin(p, channel)
    return await sendLinux(p, channel)
  } catch (error) {
    return { ok: false, detail: error?.message ?? String(error) }
  }
}
