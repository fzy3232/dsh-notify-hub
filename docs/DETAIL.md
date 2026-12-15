# Notify Hub — plugin details

Notify Hub pushes DeepSeek Harness state changes to the channels you enable. It is a read-only notification layer: it never answers an approval or a question for you.

## What it sends

Events are normalized into four kinds, each with its own icon, color, and (optional) sound:

| Kind | Trigger |
| --- | --- |
| `done` | A turn ended normally (`turn/end` with `completed`) |
| `failed` | A turn ended with `max-tokens` or an error |
| `needs-action` | A tool waits for approval, or the assistant asks a question |
| `info` | Anything else you explicitly enabled |

Each notification carries the session title, the turn number, a short summary, and the reason (when the runtime reports one). Finished turns shorter than `minDurationMs` are skipped.

## Channels

- **Browser** — an in-app toast drawn by the overlay, plus the Web Notification API when the page allows it. Reachable on every connected page through a Server-Sent Events stream.
- **Desktop** — Windows uses a PowerShell `NotifyIcon` balloon; macOS uses `osascript display notification` with a per-kind sound; Linux uses `notify-send`. The helper process is short-lived.
- **Feishu / WeCom / DingTalk** — group-bot webhooks. Feishu and DingTalk support the optional HMAC signature; DingTalk is rate-limited to 20 messages per minute.

## Configuration

Open **Settings (Ctrl+,) → Notify Hub** in DSH (or the same form under **Plugins → Notify Hub**). The form edits: enabled events, quiet hours, minimum turn duration, per-channel switches, webhook URLs and secrets, mention options, and desktop sound/focus behavior. **Save** writes the config, **Test** sends a synthetic notification without touching your filters.

Config lives in `~/.dsh/notify-hub/config.json` (mode `0600`). Webhooks are stored there in plain text; treat that file as a credential.

## HTTP surface

The Host plugin registers routes on the running Web server:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/notify-hub/events` | SSE stream of normalized events |
| `GET` | `/notify-hub/config` | Current config and masked webhooks |
| `POST` | `/notify-hub/config` | Save a config object |
| `POST` | `/notify-hub/test` | Send a test to one channel or all |
| `GET` | `/notify-hub/health` | Stats, subscribers, recent deliveries |

## Limitations

- **Read-only**: approvals and questions are forwarded as notifications; they are not answered from the IM side.
- **Channel verification**: WeCom and DingTalk were confirmed against live group bots (including DingTalk HMAC signing); Feishu was checked against a local mock receiver only. A bot that rejects the card format reports the rejection in the Test result.
- **Desktop toasts depend on the OS notification settings**: when notifications are disabled system-wide nothing appears even though the helper exits cleanly.
- **Browser notifications need a secure context** for the Web Notification API; the in-app toast always works.
