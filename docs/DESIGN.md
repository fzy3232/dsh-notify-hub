# DSH 多通道通知插件 · 设计文档

> 状态：待用户确认（设计阶段，未开始编码）
> 目标 DSH 版本：0.3.0（Desktop / Web 共用同一 profile 代码库）
> 插件包名：`@local/dsh-notify-hub`（本地 bundle，直接目录安装）

---

## 1. 目标

把 DSH 会话的关键状态变化，实时推送到 **飞书 / 企业微信 / 钉钉 / 桌面（macOS、Windows）/ 浏览器**，并且同一语义的状态在各渠道给出一致、但适配平台能力的反馈形态。

用户价值：长时间任务（长 turn、多子代理、审批挂起）不需要人盯着窗口。

## 2. 非目标

- **不做入站**：审批、回答仍在 DSH 内完成；webhook 只读推送。飞书/钉钉交互卡片回调、企微应用消息回复属于后续可选项，不进入首版。
- **不做云端服务**：纯本地插件，不引入服务器、账号体系、数据库。
- **不做多渠道去重之外的聚合报表**。

## 3. 事件模型

### 3.1 统一事件

```ts
type NotifySeverity = 'done' | 'needs-action' | 'failed' | 'info'

interface NotifyEvent {
  id: string                 // 去重键，形如 `${kind}:${sessionId}:${turnId}:${ts}`
  kind: NotifyKind
  severity: NotifySeverity
  sessionId: string
  sessionTitle: string       // 取 sessionTitle 服务，缺失时回落为会话 id 前 8 位
  turnId?: string
  summary: string            // 完成=末段回复摘要；失败=错误首行；审批=被请求的工具名+原因
  detail?: string            // 失败栈首 800 字符 / 阻塞原因全文
  durationMs?: number        // turn 时长
  startedAt: number
  endedAt: number
  cta?: { label: string; url: string }  // 打开会话的深链（桌面用 GUI URL + session 路由）
}

type NotifyKind =
  | 'turn.completed' | 'turn.blocked' | 'turn.failed'
  | 'turn.interrupted' | 'turn.aborted' | 'turn.max-tokens'
  | 'approval.requested' | 'question.requested'
  | 'goal.completed' | 'goal.blocked'
  | 'agent.error'
  | 'subagent.finished' | 'job.finished' | 'workflow.finished'
```

### 3.2 事件来源（已核对框架契约）

| 来源 | 事件 | 映射 |
| --- | --- | --- |
| 会话事件流 | `session/event` → `turn/end` | `reason.completed` → `turn.completed`；`blocked` → `turn.blocked`；`error` → `turn.failed`；`interrupted` → `turn.interrupted`；`aborted` → `turn.aborted`；`max-tokens` → `turn.max-tokens`；`forked` 不通知 |
| 会话事件流 | `session/event` → `tool/result`（`error/isError=true`） | 默认不单独通知，仅作为 `turn.failed` 的 `detail` 素材，避免刷屏 |
| 会话事件流 | `session/event` → `user-questions/request` | `question.requested`（needs-action） |
| 框架 | `approval/request`（waterfall） | `approval.requested`（needs-action），**只观察** |
| 框架 | `agent/error` | `agent.error` |
| 框架 | `goal/changed` | 状态 `done` → `goal.completed`；`blocked` → `goal.blocked` |
| 框架 | `subagent/end`、`workflow/end`、后台任务完成 | 可选（默认关闭），`info`/`done` |

**审批观察的安全约束**：`approval/request` 是 waterfall 事件。插件必须以最低优先级注册、`try/catch` 包裹、**恒返回 `undefined`**，确保不改变审批流结果；任何异常只写日志，向上抛给框架的必须吞掉。

### 3.3 severity 与渠道形态

| severity | 语义 | 默认常驻 | 声音 | @规则 |
| --- | --- | --- | --- | --- |
| `done` | 任务完成 | 否 | 轻提示 | 默认不 @ |
| `needs-action` | 审批/提问/阻塞，需人处理 | **是（置顶卡片）** | 醒目提示 | @全员（可配） |
| `failed` | 失败/致命错误 | **是** | 错误提示 | @值班人（可配） |
| `info` | 子代理/后台任务完成 | 否 | 无 | 不 @ |

## 4. 架构

```
┌──────────────────────── Host 插件（index.js，运行在 DSH 主进程）────────────────────────┐
│                                                                                          │
│  事件订阅层  eventSource                                                                  │
│    ctx.on('session/event', …)            归一化为 NotifyEvent                            │
│    ctx.on('approval/request', …)         只观察，恒返回 undefined                         │
│    ctx.on('agent/error' | 'goal/changed' | 'subagent/end' | 'workflow/end', …)            │
│         │                                                                                 │
│         ▼                                                                                 │
│  策略层  policy                                                                            │
│    事件白名单 / 会话白名单 / 最短时长 / 静音时段 / 去重（id TTL 10min）/ 每秒≤5 条节流       │
│         │                                                                                 │
│         ▼                                                                                 │
│  分发层  router（各渠道并发，失败隔离，指数退避重试 ×3，超时 8s）                             │
│         ├─ FeishuAdapter    POST webhook（支持加签、卡片/文本）                             │
│         ├─ WecomAdapter     POST webhook（markdown，4096B 截断）                            │
│         ├─ DingtalkAdapter  POST webhook（加签、markdown）                                  │
│         ├─ DesktopAdapter   子进程调系统通知（Windows toast / macOS osascript）              │
│         └─ BrowserAdapter   写入 SSE 广播环（见下）                                          │
│                                                                                          │
│  SSE Hub  ctx.webServer.register({ auth:'anonymous', kind:'prefix', path:'/notify-hub' }) │
│    GET  /notify-hub/events    text/event-stream，心跳 25s，Last-Event-ID 续传（内存环 200 条）│
│    POST /notify-hub/test      { channel } 触发测试通知，返回每个渠道结果                      │
│                                                                                          │
└──────────────────────────────────────────────────────────────────────────────────────────┘
                             ▲ SSE
                             │
┌──────────────────── Client 插件（client.js，浏览器/Electron 渲染进程）───────────────────┐
│  EventSource('/notify-hub/events')                                                       │
│    ├─ Web Notification：完成/失败/审批，tag=sessionId 合并，click → 聚焦会话                 │
│    └─ 应用内 toast（shell.overlay + --dsw-alias-* 主题令牌），审批类常驻 8s                    │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

选型理由：

- **SSE 而非 WebSocket**：单向推送、断线自动重连、`Last-Event-ID` 天然续传；`ctx.webServer.register` 已被社区插件验证可用。
- **桌面通知走子进程**：不依赖 DSH 内部 Electron 通道，Windows 用 WinRT Toast（已实测 AUMID `electron.app.DeepSeek Harness` 在开始菜单注册），macOS 用 `osascript display notification`，两端都能带标题/副标题/声音。
- **零第三方依赖**：Node 24 内置 `fetch`、`crypto`（HMAC 签名），插件目录无需 `npm install`，安装即用。

## 5. 渠道规格

### 5.1 飞书自定义机器人

- 地址：`POST https://open.feishu.cn/open-apis/bot/v2/hook/{token}`
- 加签：`stringToSign = timestamp + "\n" + secret`，`HMAC-SHA256(secret, stringToSign)` → base64，body 附 `timestamp`/`sign`
- 消息：`msg_type: "interactive"` 卡片；卡片头 `template` 按 severity：`green`（完成）/ `orange`（审批）/ `red`（失败）/ `grey`（信息）；`text` 模式作降级
- 正文：标题 + 会话名 + 摘要 + 耗时 + 打开链接（`lark_md`）
- @：`<at user_id="all">所有人</at>`（仅 needs-action / failed）

### 5.2 企业微信群机器人

- 地址：`POST https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key={key}`
- 消息：`msgtype: "markdown"`，`<font color="info|warning|comment">` 着色；内容超 4096 字节按 UTF-8 安全截断
- @：`<@all>` 或 `mentioned_list: ["@all"]`（仅 needs-action / failed）
- 若用户已启用 `@deepseek-ai/dsh-wecom` 连接器（wecom-cli 已授权），可选第二实现：走 CLI 发消息到指定会话；**默认仍用群机器人 webhook**，因为它免授权、免登录、跨平台一致

### 5.3 钉钉自定义机器人

- 地址：`POST https://oapi.dingtalk.com/robot/send?access_token={token}`
- 加签：`timestamp` 毫秒 + `\n` + secret → HMAC-SHA256 → base64 → `sign` 参数；body 附 `timestamp`
- 消息：`msgtype: "markdown"`，`title` 必填（首行），`text` 支持 `### 标题`、`> 引用`、`[链接]`
- @：`at.atMobiles`（配置里给手机号）或 `isAtAll`
- 注意：钉钉限制 20 条/分钟，需节流（已在 policy 层实现，按渠道计数）

### 5.4 桌面端

| 平台 | 实现 | 参数 |
| --- | --- | --- |
| Windows | `powershell -NoProfile -Command` 调 `Windows.UI.Notifications.ToastNotificationManager`，AUMID `electron.app.DeepSeek Harness` | 标题、正文、`audio`（完成 `Default`、审批 `Reminder`、失败 `Alarm`）、`launch` 深链 |
| macOS | `osascript -e 'display notification "<body>" with title "<title>" subtitle "<sub>" sound name "Glass"'` | `Glass`（完成）/ `Ping`（审批）/ `Basso`（失败） |

非阻塞：子进程不等待完成结果参与主流程，失败只记日志并在插件状态页显示「桌面通知不可用」。可选「窗口聚焦时不发系统通知」开关（浏览器渠道同理）。

### 5.5 浏览器

- Channel 由 Client 插件实现：`new EventSource('/notify-hub/events')`
- 首次使用请求 `Notification.requestPermission()`；未授权时降级为应用内 toast
- 已在 DSH 页面聚焦时不弹系统通知（避免打扰），但应用内 toast 仍显示
- 应用内 toast 挂在 `shell.overlay`，审批类不自动消失，带「去处理」按钮

## 6. 状态差异化反馈矩阵（核心交付物）

| 状态 | 渠道前缀 | 飞书卡片色 | 企微字体色 | 钉钉 | 桌面声音 | 浏览器 | @ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 完成 `done` | ✅ | green | info | markdown 绿标题 | Glass / Default | 系统通知 4s | 否 |
| 审批/提问 `needs-action` | ⏳ | orange | warning | markdown 橙标题 | Ping / Reminder | 常驻 toast | @all 可配 |
| 失败 `failed` | ❌ | red | comment | markdown 红标题 | Basso / Alarm | 系统通知 + 常驻 toast | @值班人 可配 |
| 阻塞 `blocked` | 🚧 | orange | warning | markdown 橙标题 | Ping | 常驻 toast | @all 可配 |
| 中断 `interrupted` | ⏹️ | grey | comment | markdown 灰标题 | 无 | 静默 | 否 |
| 信息 `info` | ℹ️ | grey | info | markdown 灰标题 | 无 | 静默 toast 2s | 否 |

各渠道正文统一结构：

```
[图标] {会话标题}
{summary 一行}
{可选：耗时 · 子代理数 · 模型}
{详情链接}
```

## 7. 配置模型

```yaml
- insert:
    - id: notify-hub
      name: '@local/dsh-notify-hub'
      config:
        enabled: true
        events: [turn.completed, turn.blocked, turn.failed, approval.requested, question.requested]
        minDurationMs: 0          # 短任务不推
        quietHours: { start: '22:00', end: '08:00', allow: [needs-action, failed] }
        channels:
          - id: feishu-1
            type: feishu
            webhook: https://open.feishu.cn/open-apis/bot/v2/hook/xxxx
            secret: ''            # 可选加签
            format: card          # card | text
            enabled: true
          - id: wecom-1
            type: wecom
            webhook: https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxxx
            mentionAll: true
            enabled: true
          - id: dingtalk-1
            type: dingtalk
            webhook: https://oapi.dingtalk.com/robot/send?access_token=xxxx
            secret: SECxxxx
            atMobiles: []
            enabled: true
          - id: desktop-1
            type: desktop
            sound: true
            skipWhenFocused: true
            enabled: true
          - id: browser-1
            type: browser
            systemNotification: true
            enabled: true
```

敏感信息（webhook、secret）：配置文件明文（与 DSH 其它插件一致）；插件页展示时脱敏（只显示前缀+尾 4 位）。

## 8. 差异化能力（比"能收消息"更进一步）

1. **审批一眼可辨**：橙色、常驻、@all、"去处理"深链直达会话。
2. **失败带上下文**：自动带错误首行 + 最近一次失败工具名，而不是只说"失败了"。
3. **静音时段**：夜间只放行 `needs-action` / `failed`，其余累积到早上摘要（可选，S4）。
4. **会话聚合**：同一会话 30s 内多条完成事件合并为一条「会话有 N 个任务完成」。
5. **渠道健康**：插件详情页显示每个渠道最近一次发送结果与失败原因，不用翻日志。
6. **防打扰**：窗口聚焦时桌面/浏览器不弹系统通知；同一会话同状态去重。

## 9. 工程结构

```
dsh-notify-hub/
├── package.json          # type:module, exports .,./client,./locale/*.json,./icon; dsh.bundle.patch; dsh.client
├── cordis.patch.yml      # - insert: - id: notify-hub ...
├── index.js              # Host：事件源 / policy / router / adapters / SSE hub / 配置校验
├── client.js             # Client：EventSource + Notification + shell.overlay toast
├── locale/en.json
├── locale/zh.json        # meta.title/description/detail
├── icon.svg              # 铃铛 + 三通道，≤256KiB
├── docs/DESIGN.md
└── test/
    ├── render.test.js    # 各状态 → 各渠道消息体快照
    ├── sign.test.js      # 飞书/钉钉加签向量
    └── policy.test.js    # 白名单/静音/去重/节流
```

Host 侧文件按职责拆分到 `lib/`，`index.js` 只做装配；测试用内置 `node:test`，无需依赖。

## 10. 阶段计划

| 阶段 | 内容 | 可见成果 |
| --- | --- | --- |
| S1 | 骨架 + 事件源 + 桌面渠道 + 配置校验 | 一次 turn 结束，系统弹出通知 |
| S2 | 飞书 / 企微 / 钉钉 webhook + 加签 + 三种消息渲染 | 群机器人收到带颜色的状态消息 |
| S3 | SSE hub + Client 插件（Web Notification + 应用内 toast） | 浏览器收到推送，审批常驻卡片 |
| S4 | 插件页配置表单、测试按钮、渠道路由健康度、静音时段、会话聚合 | 全部可在 DSH 内配置 |
| S5 | 图标、中英文 locale、docs、安装与卸载验证 | 可交付 |

## 11. 验收标准

1. 一次 `turn.completed` → 五个渠道均收到，且样式符合矩阵。
2. 一次审批请求 → 飞书橙色卡片 + @all、桌面醒目通知、浏览器常驻 toast，且审批流程本身不受影响（在 DSH 内照常批准/拒绝）。
3. 一次 `turn.failed` → 正文含错误首行；其他渠道失败不影响该渠道之外的发送。
4. 某渠道 webhook 配错 → 只该渠道告警，不重试风暴，会话继续。
5. 静音时段内 `done` 被抑制、`needs-action` 放行。
6. 桌面通知在 Windows 与 macOS 都能出现标题/正文/声音。
7. 卸载插件后无残留路由、无后台定时器、无错误日志。

## 12. 风险与限制

- `approval/request` 观察者若实现不当会改变审批结果 → 已限定为恒返回 `undefined` + 异常吞噬。
- 企业内网可能无法直连公网 webhook → 支持配置 `proxy`（Node fetch 不原生支持，需在 S4 用 `https-proxy-agent` 或直接声明不支持，倾向后者，保持零依赖）。
- Windows toast 依赖开始菜单 AUMID 存在（已实测存在）；卸载/重装 DSH 后可能需要重新校验，插件提供「发送测试通知」自检。
- SSE 只在本机 Web GUI（含桌面内嵌）有效；纯 CLI/headless 场景无浏览器渠道。
- 桌面通知文案受系统通知中心折叠策略影响，长文本可能截断 → 正文控制在 180 字内，详情走链接。
