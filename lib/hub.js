/**
 * Server-Sent Events fan-out hub. Each connected browser page is a separate
 * subscriber; events are pushed as `data: {json}\n\n` frames.
 */

export class SseHub {
  constructor() {
    /** @type {Set<{res: any, ping: any}>} */
    this.clients = new Set()
  }

  get size() {
    return this.clients.size
  }

  /**
   * Register an HTTP response as an SSE subscriber.
   * @param {any} res
   */
  add(res) {
    if (typeof res.writeHead === 'function' && !res.headersSent) {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      })
    }
    if (typeof res.write === 'function') res.write(': connected\n\n')
    const client = { res, ping: null }
    client.ping = setInterval(() => {
      try {
        res.write(': ping\n\n')
      } catch {
        this.#drop(client)
      }
    }, 25_000)
    if (typeof client.ping.unref === 'function') client.ping.unref()
    this.clients.add(client)
    const cleanup = () => this.#drop(client)
    if (typeof res.on === 'function') res.on('close', cleanup)
    if (typeof res.on === 'function') res.on('error', cleanup)
    return client
  }

  #drop(client) {
    if (!this.clients.delete(client)) return
    if (client.ping) clearInterval(client.ping)
    try {
      if (typeof client.res.end === 'function') client.res.end()
    } catch {
      /* already gone */
    }
  }

  /** Push one event to every subscriber. */
  broadcast(event) {
    const frame = `event: notify\ndata: ${JSON.stringify(event)}\n\n`
    for (const client of [...this.clients]) {
      try {
        client.res.write(frame)
      } catch {
        this.#drop(client)
      }
    }
  }

  closeAll() {
    for (const client of [...this.clients]) this.#drop(client)
  }
}
