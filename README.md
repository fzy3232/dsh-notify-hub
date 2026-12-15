# dsh-notify-hub

Multi-channel notifications for DeepSeek Harness (DSH): Feishu, WeCom, DingTalk, desktop (macOS / Windows / Linux), and browser, with distinct feedback for finished, failed, and needs-action states.

## Features

- **Five channels** — in-app browser toast + Web Notification API, native desktop toasts, and three group-bot webhooks.
- **State-specific feedback** — `done` (green ✅), `failed` (red ❌), `needs-action` (amber 🔔 for approvals and questions), and `info`, each with its own color and sound where the channel supports it.
- **Event normalization** — completed / failed turns, tool approval requests, and assistant questions are traced per session and turn.
- **Policy** — event allow-list, quiet hours (needs-action and failed can bypass), minimum turn duration, and rate limiting.
- **Configuration UI** — a **Settings (Ctrl+,) → Notify Hub** section with live save and one-click tests; the plugin detail page keeps the same form.
- **No extra dependencies** — Node 24+ built-ins only (`fetch`, `crypto`, `node:http`).
- **Real-world verified** — WeCom and DingTalk group bots tested against live webhooks (DingTalk HMAC signing included); browser toasts confirmed in a running DSH window.

## Install

From a DSH session with `plugin_manager`:

1. Install this directory: `plugin_manager` → `install_bundle` with the absolute path of this package.
2. Or open **Plugins → Add plugin**, pick this folder, then enable the **Notify Hub** row.

Open **Settings (Ctrl+,) → Notify Hub** (in the left sidebar, below Archived chats), enable the channels you want, and save. The same form is also reachable from the **Plugins → Notify Hub** detail page.

## Configuration

| Group | Keys |
| --- | --- |
| Events | `enabled`, `events[]`, `minDurationMs` |
| Quiet hours | `quietHours.enabled`, `start`, `end`, `allow[]` |
| Browser | `enabled`, `systemNotification` |
| Desktop | `enabled`, `sound`, `skipWhenFocused` |
| Feishu | `enabled`, `webhook`, `secret`, `format`, `mentionAll` |
| WeCom | `enabled`, `webhook`, `mentionAll` |
| DingTalk | `enabled`, `webhook`, `secret`, `atMobiles[]`, `isAtAll` |

The config is stored at `~/.dsh/notify-hub/config.json` (mode `0600`). Webhooks and secrets are stored in plain text.

### Webhooks

- Feishu: Group settings → Bots → Custom bot → copy the webhook, set a signature secret if you enable one.
- WeCom: Group settings → Group bot → copy the webhook key.
- DingTalk: Group settings → Bots → Custom bot → copy the webhook and the secret, then choose the mobile numbers to mention.

## HTTP API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/notify-hub/events` | SSE; browsers reconnect automatically |
| `GET` | `/notify-hub/config` | Config + masked webhooks |
| `POST` | `/notify-hub/config` | `{ "config": { ... } }` |
| `POST` | `/notify-hub/test` | `{ "channel": "feishu" \| "wecom" \| "dingtalk" \| "desktop" \| "browser" \| "all" }` |
| `GET` | `/notify-hub/health` | Delivery stats and connected pages |

## Development

```bash
node --test test/
```

The test suite covers event normalization, rendering, policy, signing, and the HTTP runtime without touching the network.

## Limitations

- Read-only: approvals and questions are notified, not answered from the IM side.
- Feishu was validated against a local mock receiver only — send one test message to your own Feishu bot to confirm the card format.
- Desktop toasts obey the OS notification settings.

## License

MIT — see [LICENSE](LICENSE).
