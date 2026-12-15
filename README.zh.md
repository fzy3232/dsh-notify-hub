# dsh-notify-hub

为 DeepSeek Harness（DSH）提供多渠道路通知：飞书、企业微信、钉钉、桌面端（macOS / Windows / Linux）与浏览器，完成、失败、需要操作等状态各有不同反馈。

## 特性

- **五个渠道** — 浏览器内 toast + Web Notification API、原生桌面通知、三个群机器人 webhook。
- **状态区分** — `done`（绿色 ✅）、`failed`（红色 ❌）、`needs-action`（琥珀色 🔔，审批与提问）、`info`，各渠道按状态给颜色和音效。
- **事件归一化** — 按会话与轮次追踪完成/失败、工具审批请求、助手提问。
- **策略** — 事件白名单、静默时段（需要操作与失败可豁免）、最短执行时长、限流。
- **配置界面** — **设置（Ctrl+,）→ 通知中心** 里的表单，即时保存、一键测试；插件详情页也保留同一份表单。
- **零依赖** — 只用 Node 24+ 内置模块（`fetch`、`crypto`、`node:http`）。
- **真实环境验证** — 企业微信、钉钉群机器人已用真实 webhook 实测通过（含钉钉 HMAC 加签）；浏览器 toast 已在运行中的 DSH 窗口确认。

## 安装

在带 `plugin_manager` 的 DSH 会话里：

1. 用 `install_bundle` 指向本目录的绝对路径；
2. 或打开 **插件 → 添加插件**，选择本目录，启用「通知中心」。

然后打开 **设置（Ctrl+,）→ 通知中心**（在左栏「归档会话」下方），勾选要用的渠道并保存。从 **插件 → 通知中心** 的详情页也能进入同一份表单。

## 配置项

| 分组 | 键 |
| --- | --- |
| 事件 | `enabled`、`events[]`、`minDurationMs` |
| 静默时段 | `quietHours.enabled`、`start`、`end`、`allow[]` |
| 浏览器 | `enabled`、`systemNotification` |
| 桌面端 | `enabled`、`sound`、`skipWhenFocused` |
| 飞书 | `enabled`、`webhook`、`secret`、`format`、`mentionAll` |
| 企业微信 | `enabled`、`webhook`、`mentionAll` |
| 钉钉 | `enabled`、`webhook`、`secret`、`atMobiles[]`、`isAtAll` |

配置保存在 `~/.dsh/notify-hub/config.json`（权限 0600）。webhook 与 secret 以明文保存，请当作凭据管理。

### 获取 webhook

- 飞书：群设置 → 机器人 → 自定义机器人 → 复制 webhook；开启签名校验时同时填入 secret。
- 企业微信：群设置 → 群机器人 → 复制 webhook 地址。
- 钉钉：群设置 → 机器人 → 自定义机器人 → 复制 webhook 与加签 secret，再填要 @ 的手机号。

## HTTP 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/notify-hub/events` | SSE 事件流，页面自动重连 |
| `GET` | `/notify-hub/config` | 当前配置与打码后的 webhook |
| `POST` | `/notify-hub/config` | `{ "config": { ... } }` |
| `POST` | `/notify-hub/test` | `{ "channel": "feishu" \| "wecom" \| "dingtalk" \| "desktop" \| "browser" \| "all" }` |
| `GET` | `/notify-hub/health` | 投递统计与已连接页面数 |

## 开发

```bash
node --test test/
```

测试覆盖事件归一化、渲染、策略、签名与 HTTP 运行时，不访问网络。

## 局限

- 只读通知：审批与提问会被通知，但不会从 IM 侧作答。
- 飞书只用本地 mock 接收端验证过结构，请向自己的飞书机器人发一条测试消息确认卡片格式。
- 桌面通知受系统通知设置影响。

## 许可

MIT，见 [LICENSE](LICENSE)。
