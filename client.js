window.__ModuleLoader__.load({
  id: 'dsh-notify-hub',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'notify-hub'
    const BUNDLE = 'dsh-notify-hub'
    const API = '/notify-hub'

    const EVENT_LABELS = {
      'turn.completed': '✅ 完成',
      'turn.blocked': '🚧 阻塞',
      'turn.failed': '❌ 失败',
      'turn.interrupted': '⏹️ 中断',
      'turn.aborted': '⏹️ 已取消',
      'turn.max-tokens': '⚠️ 达到长度上限',
      'approval.requested': '⏳ 等待审批',
      'question.requested': '❓ 等待回答',
      'goal.completed': '🎯 目标达成',
      'goal.blocked': '🚧 目标受阻',
      'agent.error': '❌ 出错',
      'subagent.finished': 'ℹ️ 子任务完成',
      'job.finished': 'ℹ️ 后台任务完成',
      'workflow.finished': 'ℹ️ 工作流结束',
    }

    const SEVERITIES = [
      ['done', '完成'],
      ['needs-action', '需要处理'],
      ['failed', '失败'],
      ['info', '信息'],
    ]

    const SEVERITY_COLOR = {
      done: '#3fb950',
      'needs-action': '#d29922',
      failed: '#f85149',
      info: '#8b949e',
    }

    const DICT = {
      title: '通知中心',
      subtitle: '配置推送渠道、触发事件与免打扰规则；保存后即时生效。',
      general: '通用',
      enableHub: '启用通知中心',
      events: '通知事件',
      minDuration: '最短时长（秒，0 为不限制）',
      quiet: '免打扰',
      quietEnabled: '启用免打扰',
      quietStart: '开始时间',
      quietEnd: '结束时间',
      quietAllow: '免打扰期间仍放行的状态',
      enabled: '启用',
      test: '测试',
      testAll: '测试全部',
      save: '保存',
      saving: '保存中…',
      saved: '已保存并即时生效',
      saveFailed: '保存失败：',
      loadFailed: '加载失败：',
      retry: '重试',
      loading: '加载中…',
      webhook: 'Webhook 地址',
      secret: '加签密钥（可选）',
      format: '消息格式',
      formatCard: '卡片',
      formatText: '纯文本',
      mentionAll: '需要处理时 @所有人',
      atMobiles: '需要处理时 @手机号（逗号分隔）',
      isAtAll: '需要处理时 @所有人',
      sound: '播放提示音',
      systemNotification: '同时使用浏览器系统通知',
      requestPermission: '请求浏览器通知权限',
      permission: '浏览器通知权限',
      testResults: '测试结果',
      status: '状态',
      subscribers: '已连接页面',
      dispatched: '已分发事件',
      delivered: '成功投递',
      failedCount: '失败次数',
      none: '暂无',
      desktopHint: 'Windows 使用系统气泡通知，macOS 使用通知中心（按状态播放不同提示音）。',
      browserHint: '页内提示浮层始终可用；勾选后还会尝试浏览器系统通知（需授权且页面不在前台）。',
      busy: '处理中…',
    }

    const t0 = (key) => DICT[key] ?? key

    const inputStyle = {
      flex: 1,
      minWidth: 220,
      padding: '6px 8px',
      borderRadius: 6,
      border: '1px solid rgba(128,128,128,0.4)',
      background: 'transparent',
      color: 'inherit',
      font: 'inherit',
      fontSize: 13,
    }

    const btnStyle = {
      padding: '5px 12px',
      borderRadius: 6,
      border: '1px solid rgba(128,128,128,0.45)',
      background: 'rgba(128,128,128,0.12)',
      color: 'inherit',
      font: 'inherit',
      fontSize: 13,
      cursor: 'pointer',
    }

    function Card({ title, children }) {
      return h(
        'div',
        { style: { border: '1px solid rgba(128,128,128,0.28)', borderRadius: 10, padding: '14px 16px', marginBottom: 12 } },
        h('div', { style: { fontWeight: 600, fontSize: 14, marginBottom: 10 } }, title),
        children,
      )
    }

    function Row({ label, hint, children }) {
      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 10 } },
        h('div', { style: { fontSize: 12, opacity: 0.75, fontWeight: 500 } }, label),
        children,
        hint ? h('div', { style: { fontSize: 11, opacity: 0.6 } }, hint) : null,
      )
    }

    function Check({ label, checked, onChange }) {
      return h(
        'label',
        { style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', marginRight: 14, marginBottom: 6 } },
        h('input', { type: 'checkbox', checked: checked === true, onChange: (e) => onChange(e.target.checked) }),
        label,
      )
    }

    function useToasts(controller) {
      const [toasts, setToasts] = React.useState(() => controller.getToasts())
      React.useEffect(() => {
        const off = controller.subscribe(() => setToasts(controller.getToasts()))
        setToasts(controller.getToasts())
        return off
      }, [controller])
      return toasts
    }

    function toastStyle(severity) {
      const color = SEVERITY_COLOR[severity] ?? SEVERITY_COLOR.info
      return {
        pointerEvents: 'auto',
        background: 'rgba(28,30,36,0.97)',
        color: '#f0f2f5',
        border: '1px solid rgba(255,255,255,0.12)',
        borderLeft: `4px solid ${color}`,
        borderRadius: 10,
        padding: '10px 12px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        fontSize: 13,
        maxWidth: 420,
      }
    }

    function Overlay(props) {
      const controller = props.controller
      const toasts = useToasts(controller)
      if (!toasts || toasts.length === 0) return null
      return h(
        'div',
        {
          style: {
            position: 'fixed',
            right: 16,
            bottom: 16,
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            alignItems: 'flex-end',
            pointerEvents: 'none',
          },
        },
        toasts.map((toast) =>
          h(
            'div',
            { key: toast.id, role: 'status', style: toastStyle(toast.severity) },
            h(
              'div',
              { style: { display: 'flex', gap: 8, alignItems: 'flex-start' } },
              h('div', { style: { fontSize: 18, lineHeight: '22px' } }, toast.icon),
              h(
                'div',
                { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 2, wordBreak: 'break-word' } }, toast.title),
                toast.body
                  ? h('div', { style: { fontSize: 13, opacity: 0.9, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, toast.body)
                  : null,
              ),
              h(
                'button',
                {
                  type: 'button',
                  title: '关闭',
                  onClick: () => controller.dismiss(toast.id),
                  style: {
                    border: 'none',
                    background: 'transparent',
                    color: '#f0f2f5',
                    fontSize: 16,
                    lineHeight: '18px',
                    cursor: 'pointer',
                    padding: '0 2px',
                    opacity: 0.7,
                  },
                },
                '×',
              ),
            ),
          ),
        ),
      )
    }

    function createController() {
      let toasts = []
      let listeners = new Set()
      let timers = new Map()
      let source = null
      let stopped = false

      const emit = () => {
        for (const fn of [...listeners]) {
          try {
            fn()
          } catch {
            /* ignore subscriber errors */
          }
        }
      }

      const dismiss = (id) => {
        const timer = timers.get(id)
        if (timer) {
          clearTimeout(timer)
          timers.delete(id)
        }
        const next = toasts.filter((x) => x.id !== id)
        if (next.length !== toasts.length) {
          toasts = next
          emit()
        }
      }

      const push = (payload) => {
        if (!payload || typeof payload !== 'object') return
        const id = String(payload.id ?? `n-${Date.now()}-${Math.floor(Math.random() * 1e6)}`)
        if (toasts.some((x) => x.id === id)) return
        const toast = {
          id,
          title: payload.title ?? '通知',
          body: payload.body ?? '',
          icon: payload.icon ?? 'ℹ️',
          severity: payload.severity ?? 'info',
          sticky: payload.sticky === true,
        }
        toasts = [...toasts, toast]
        if (toasts.length > 8) toasts = toasts.slice(toasts.length - 8)
        emit()
        if (!toast.sticky) {
          timers.set(
            id,
            setTimeout(() => dismiss(id), 8000),
          )
        }
        trySystemNotification(payload, toast)
      }

      const trySystemNotification = (payload, toast) => {
        if (payload.systemNotification === false) return
        if (typeof Notification === 'undefined') return
        if (Notification.permission !== 'granted') return
        const focused =
          typeof document !== 'undefined' && document.visibilityState === 'visible' && typeof document.hasFocus === 'function' && document.hasFocus()
        if (focused && !toast.sticky) return
        try {
          const n = new Notification(toast.title, { body: toast.body, tag: payload.id ?? toast.id, silent: false })
          n.onclick = () => {
            try {
              window.focus()
              n.close()
            } catch {
              /* ignore */
            }
          }
        } catch {
          /* Notification construction can throw in some environments */
        }
      }

      return {
        getToasts: () => toasts,
        subscribe: (fn) => {
          listeners.add(fn)
          return () => listeners.delete(fn)
        },
        dismiss,
        start() {
          if (stopped) return
          if (typeof EventSource === 'undefined') return
          try {
            source = new EventSource(`${API}/events`)
          } catch {
            source = null
            return
          }
          source.addEventListener('notify', (ev) => {
            try {
              const data = JSON.parse(ev.data)
              if (data && data.type === 'notify') push(data.payload)
            } catch {
              /* malformed frame */
            }
          })
        },
        stop() {
          stopped = true
          for (const timer of timers.values()) clearTimeout(timer)
          timers.clear()
          if (source) {
            try {
              source.close()
            } catch {
              /* ignore */
            }
            source = null
          }
          toasts = []
          listeners.clear()
        },
      }
    }

    function Settings(props) {
      const t = typeof props.t === 'function' ? props.t : t0
      const [model, setModel] = React.useState(null)
      const [status, setStatus] = React.useState(null)
      const [phase, setPhase] = React.useState('loading')
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [results, setResults] = React.useState(null)
      const [permission, setPermission] = React.useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')

      const refresh = React.useCallback(async () => {
        setPhase('loading')
        setError('')
        try {
          const res = await fetch(`${API}/config`, { cache: 'no-store' })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
          setModel(data.config)
          setStatus(data.status ?? null)
          setPhase('ready')
        } catch (e) {
          setError(e?.message ?? String(e))
          setPhase('error')
        }
      }, [])

      React.useEffect(() => {
        refresh()
      }, [refresh])

      const mutate = React.useCallback((fn) => {
        setModel((prev) => {
          if (!prev) return prev
          const next = JSON.parse(JSON.stringify(prev))
          fn(next)
          return next
        })
        setMessage('')
      }, [])

      const save = React.useCallback(async () => {
        if (!model || busy) return
        setBusy(true)
        setMessage('')
        setResults(null)
        try {
          const res = await fetch(`${API}/config`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ config: model }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
          setModel(data.config)
          setStatus(data.status ?? null)
          setMessage(t('saved'))
        } catch (e) {
          setMessage(`${t('saveFailed')}${e?.message ?? e}`)
        } finally {
          setBusy(false)
        }
      }, [model, busy])

      const test = React.useCallback(async (channel) => {
        if (busy) return
        setBusy(true)
        setResults(null)
        setMessage('')
        try {
          const res = await fetch(`${API}/test`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ channel }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
          setResults({ channel, results: data.results ?? {} })
        } catch (e) {
          setResults({ channel, error: e?.message ?? String(e) })
        } finally {
          setBusy(false)
        }
      }, [busy])

      const requestPermission = async () => {
        try {
          if (typeof Notification === 'undefined') return
          const p = await Notification.requestPermission()
          setPermission(p)
        } catch {
          /* ignore */
        }
      }

      if (phase === 'loading') return h('div', { style: { padding: 12, fontSize: 13, opacity: 0.8 } }, t('loading'))
      if (phase === 'error') {
        return h(
          'div',
          { style: { padding: 12, fontSize: 13 } },
          h('div', { style: { color: '#f85149', marginBottom: 8 } }, t('loadFailed') + error),
          h('button', { type: 'button', style: btnStyle, onClick: refresh }, t('retry')),
        )
      }
      if (!model) return null

      const channelTestBtn = (channel) =>
        h(
          'button',
          { type: 'button', style: { ...btnStyle, padding: '3px 10px', fontSize: 12 }, disabled: busy, onClick: () => test(channel) },
          busy ? t('busy') : t('test'),
        )

      const ch = model.channels

      const generalCard = h(
        Card,
        { title: t('general') },
        h(Check, { label: t('enableHub'), checked: model.enabled, onChange: (v) => mutate((m) => { m.enabled = v }) }),
        h(
          Row,
          { label: t('minDuration') },
          h('input', {
            type: 'number',
            min: 0,
            value: Math.round((model.minDurationMs ?? 0) / 1000),
            onChange: (e) => mutate((m) => { m.minDurationMs = Math.max(0, Number(e.target.value) || 0) * 1000 }),
            style: { ...inputStyle, flex: 'none', width: 120, minWidth: 0 },
          }),
        ),
      )

      const eventsCard = h(
        Card,
        { title: t('events') },
        h(
          'div',
          { style: { display: 'flex', flexWrap: 'wrap' } },
          Object.keys(EVENT_LABELS).map((kind) =>
            h(Check, {
              key: kind,
              label: EVENT_LABELS[kind],
              checked: model.events.includes(kind),
              onChange: (v) =>
                mutate((m) => {
                  if (v) {
                    if (!m.events.includes(kind)) m.events.push(kind)
                  } else {
                    m.events = m.events.filter((k) => k !== kind)
                  }
                }),
            }),
          ),
        ),
      )

      const quietCard = h(
        Card,
        { title: t('quiet') },
        h(Check, { label: t('quietEnabled'), checked: model.quietHours.enabled, onChange: (v) => mutate((m) => { m.quietHours.enabled = v }) }),
        h(
          'div',
          { style: { display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 8 } },
          h(
            Row,
            { label: t('quietStart') },
            h('input', {
              type: 'time',
              value: model.quietHours.start,
              onChange: (e) => mutate((m) => { m.quietHours.start = e.target.value }),
              style: { ...inputStyle, flex: 'none', minWidth: 0 },
            }),
          ),
          h(
            Row,
            { label: t('quietEnd') },
            h('input', {
              type: 'time',
              value: model.quietHours.end,
              onChange: (e) => mutate((m) => { m.quietHours.end = e.target.value }),
              style: { ...inputStyle, flex: 'none', minWidth: 0 },
            }),
          ),
        ),
        h(
          'div',
          { style: { fontSize: 12, opacity: 0.75, marginBottom: 4 } },
          t('quietAllow'),
        ),
        h(
          'div',
          { style: { display: 'flex', flexWrap: 'wrap' } },
          SEVERITIES.map(([sev, label]) =>
            h(Check, {
              key: sev,
              label,
              checked: model.quietHours.allow.includes(sev),
              onChange: (v) =>
                mutate((m) => {
                  if (v) {
                    if (!m.quietHours.allow.includes(sev)) m.quietHours.allow.push(sev)
                  } else {
                    m.quietHours.allow = m.quietHours.allow.filter((s) => s !== sev)
                  }
                }),
            }),
          ),
        ),
      )

      const feishuCard = h(
        Card,
        { title: `飞书 ${''}` },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 } },
          h(Check, { label: t('enabled'), checked: ch.feishu.enabled, onChange: (v) => mutate((m) => { m.channels.feishu.enabled = v }) }),
          channelTestBtn('feishu'),
        ),
        h(Row, { label: t('webhook') }, h('input', { type: 'text', value: ch.feishu.webhook, placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/…', onChange: (e) => mutate((m) => { m.channels.feishu.webhook = e.target.value }), style: inputStyle })),
        h(Row, { label: t('secret') }, h('input', { type: 'password', value: ch.feishu.secret, onChange: (e) => mutate((m) => { m.channels.feishu.secret = e.target.value }), style: inputStyle })),
        h(
          Row,
          { label: t('format') },
          h(
            'select',
            { value: ch.feishu.format, onChange: (e) => mutate((m) => { m.channels.feishu.format = e.target.value }), style: { ...inputStyle, flex: 'none', minWidth: 160 } },
            h('option', { value: 'card' }, t('formatCard')),
            h('option', { value: 'text' }, t('formatText')),
          ),
        ),
        h(Check, { label: t('mentionAll'), checked: ch.feishu.mentionAll, onChange: (v) => mutate((m) => { m.channels.feishu.mentionAll = v }) }),
      )

      const wecomCard = h(
        Card,
        { title: '企业微信' },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 } },
          h(Check, { label: t('enabled'), checked: ch.wecom.enabled, onChange: (v) => mutate((m) => { m.channels.wecom.enabled = v }) }),
          channelTestBtn('wecom'),
        ),
        h(Row, { label: t('webhook') }, h('input', { type: 'text', value: ch.wecom.webhook, placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…', onChange: (e) => mutate((m) => { m.channels.wecom.webhook = e.target.value }), style: inputStyle })),
        h(Check, { label: t('mentionAll'), checked: ch.wecom.mentionAll, onChange: (v) => mutate((m) => { m.channels.wecom.mentionAll = v }) }),
      )

      const dingtalkCard = h(
        Card,
        { title: '钉钉' },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 } },
          h(Check, { label: t('enabled'), checked: ch.dingtalk.enabled, onChange: (v) => mutate((m) => { m.channels.dingtalk.enabled = v }) }),
          channelTestBtn('dingtalk'),
        ),
        h(Row, { label: t('webhook') }, h('input', { type: 'text', value: ch.dingtalk.webhook, placeholder: 'https://oapi.dingtalk.com/robot/send?access_token=…', onChange: (e) => mutate((m) => { m.channels.dingtalk.webhook = e.target.value }), style: inputStyle })),
        h(Row, { label: t('secret') }, h('input', { type: 'password', value: ch.dingtalk.secret, onChange: (e) => mutate((m) => { m.channels.dingtalk.secret = e.target.value }), style: inputStyle })),
        h(
          Row,
          { label: t('atMobiles') },
          h('input', {
            type: 'text',
            value: (ch.dingtalk.atMobiles ?? []).join(', '),
            placeholder: '13800000000, 13900000000',
            onChange: (e) => mutate((m) => { m.channels.dingtalk.atMobiles = e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }),
            style: inputStyle,
          }),
        ),
        h(Check, { label: t('isAtAll'), checked: ch.dingtalk.isAtAll, onChange: (v) => mutate((m) => { m.channels.dingtalk.isAtAll = v }) }),
      )

      const desktopCard = h(
        Card,
        { title: '桌面（macOS / Windows）' },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 } },
          h(Check, { label: t('enabled'), checked: ch.desktop.enabled, onChange: (v) => mutate((m) => { m.channels.desktop.enabled = v }) }),
          channelTestBtn('desktop'),
        ),
        h(Check, { label: t('sound'), checked: ch.desktop.sound, onChange: (v) => mutate((m) => { m.channels.desktop.sound = v }) }),
        h('div', { style: { fontSize: 11, opacity: 0.65, lineHeight: 1.5 } }, t('desktopHint')),
      )

      const browserCard = h(
        Card,
        { title: '浏览器' },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 } },
          h(Check, { label: t('enabled'), checked: ch.browser.enabled, onChange: (v) => mutate((m) => { m.channels.browser.enabled = v }) }),
          channelTestBtn('browser'),
        ),
        h(Check, { label: t('systemNotification'), checked: ch.browser.systemNotification, onChange: (v) => mutate((m) => { m.channels.browser.systemNotification = v }) }),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 } },
          h('div', { style: { fontSize: 12, opacity: 0.75 } }, `${t('permission')}：${permission}`),
          h('button', { type: 'button', style: { ...btnStyle, padding: '3px 10px', fontSize: 12 }, onClick: requestPermission }, t('requestPermission')),
        ),
        h('div', { style: { fontSize: 11, opacity: 0.65, lineHeight: 1.5, marginTop: 6 } }, t('browserHint')),
      )

      const statusLine = status
        ? h(
            'div',
            { style: { fontSize: 12, opacity: 0.75, marginBottom: 10 } },
            `${t('status')}：${t('subscribers')} ${status.subscribers ?? 0} · ${t('dispatched')} ${status.stats?.dispatched ?? 0} · ${t('delivered')} ${status.stats?.delivered ?? 0} · ${t('failedCount')} ${status.stats?.failed ?? 0}`,
          )
        : null

      const resultsBlock = results
        ? h(
            'div',
            { style: { border: '1px solid rgba(128,128,128,0.28)', borderRadius: 10, padding: '10px 14px', marginTop: 10, fontSize: 12 } },
            h('div', { style: { fontWeight: 600, marginBottom: 6 } }, `${t('testResults')}（${results.channel}）`),
            results.error
              ? h('div', { style: { color: '#f85149' } }, results.error)
              : Object.entries(results.results).map(([name, r]) =>
                  h('div', { key: name, style: { marginBottom: 3 } }, `${name}：${r?.ok ? '✅' : '❌'} ${r?.detail ?? ''}`),
                ),
          )
        : null

      return h(
        'div',
        { style: { fontSize: 13, maxWidth: 720 } },
        h(
          'div',
          { style: { marginBottom: 12 } },
          h('div', { style: { fontSize: 18, fontWeight: 600 } }, t('title')),
          h('div', { style: { fontSize: 12, opacity: 0.7, marginTop: 2 } }, t('subtitle')),
        ),
        statusLine,
        generalCard,
        eventsCard,
        quietCard,
        feishuCard,
        wecomCard,
        dingtalkCard,
        desktopCard,
        browserCard,
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 } },
          h('button', { type: 'button', style: btnStyle, disabled: busy, onClick: save }, busy ? t('saving') : t('save')),
          h('button', { type: 'button', style: btnStyle, disabled: busy, onClick: () => test('all') }, t('testAll')),
          message ? h('span', { style: { fontSize: 12, opacity: 0.85 } }, message) : null,
        ),
        resultsBlock,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const controller = createController()
        ctx.effect(() => {
          controller.start()
          return () => controller.stop()
        })
        ctx.effect(() => ctx.locale.register(NS, { zh: DICT, en: DICT }))
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'notify-hub-overlay', order: 100, registrant: 'dsh-notify-hub', inject: () => ({ controller }) },
            Overlay,
          ),
        )
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register({ name: 'plugins.bundle.config', key: BUNDLE, locale: NS, inject: () => ({}) }, Settings),
        )
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'notify-hub', order: 80, label: () => t0('title'), locale: NS, inject: () => ({}) },
            Settings,
          ),
        )
      },
    }
  },
})
