import { DurableObject } from 'cloudflare:workers'
import type { Env } from './index.ts'

/** Hidden name, scrambled value, and when it changed. The server can't read any of it. */
type Sealed = [name: string, body: string, t: number]
type Said = { t: 'hello'; since?: unknown } | { t: 'put'; cells?: unknown }

const NAME = /^[0-9a-f]{32}$/
const BODY = /^[A-Za-z0-9+/]+={0,2}$/
const MOST_AT_ONCE = 250
const MOST_ROWS = 40_000
const BIGGEST = 700_000
const PAGE = 500_000
const FULL = 80_000_000
const DAY = 864e5
/** A household nobody has opened for this long is cleared. Their phones still have everything, and put it back if they return. */
const FORGET = 200 * DAY

/** Keeps one household's phones in step. */
export class Household extends DurableObject<Env> {
  private sql: SqlStorage

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS cells (name TEXT PRIMARY KEY, body TEXT NOT NULL, t INTEGER NOT NULL, seq INTEGER NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_seq ON cells (seq)')
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  private seq() { return this.sql.exec<{ n: number }>('SELECT COALESCE(MAX(seq), 0) AS n FROM cells').one().n }

  async fetch(): Promise<Response> {
    if (this.ctx.getWebSockets().length >= 30) return new Response('Too many phones', { status: 429 })
    const { 0: theirs, 1: ours } = new WebSocketPair()
    this.ctx.acceptWebSocket(ours)
    const alarm = await this.ctx.storage.getAlarm()
    if (!alarm || alarm < Date.now() + FORGET - 7 * DAY) await this.ctx.storage.setAlarm(Date.now() + FORGET)
    return new Response(null, { status: 101, webSocket: theirs })
  }

  async alarm() { if (!this.ctx.getWebSockets().length) { this.sql.exec('DELETE FROM cells') } else await this.ctx.storage.setAlarm(Date.now() + FORGET) }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string' || data.length > 1_000_000) return ws.close(1009, 'Too big')
    let m: Said
    try { m = JSON.parse(data) as Said } catch { return ws.close(1003, 'Not understood') }
    if (m.t === 'hello') this.catchUp(ws, Number(m.since) || 0)
    else if (m.t === 'put') this.put(ws, m.cells)
  }

  private catchUp(ws: WebSocket, since: number) {
    const seq = this.seq()
    // They remember more than we do, so we've been cleared. Ask for all of it again.
    if (since > seq) { ws.send(JSON.stringify({ t: 'reset' })); since = 0 }
    let page: Sealed[] = []
    let size = 0
    for (const r of this.sql.exec<{ name: string; body: string; t: number }>('SELECT name, body, t FROM cells WHERE seq > ? ORDER BY seq', since)) {
      if (page.length && size + r.body.length > PAGE) { ws.send(JSON.stringify({ t: 'cells', cells: page, more: true })); page = []; size = 0 }
      page.push([r.name, r.body, r.t])
      size += r.body.length
    }
    ws.send(JSON.stringify({ t: 'cells', cells: page, seq }))
    this.count()
  }

  private put(ws: WebSocket, cells: unknown) {
    if (!Array.isArray(cells) || !cells.length || cells.length > MOST_AT_ONCE) return ws.close(1008, 'Not allowed')
    for (const c of cells as unknown[]) if (!Array.isArray(c) || c.length !== 3 || typeof c[0] !== 'string' || !NAME.test(c[0]) || typeof c[1] !== 'string' || c[1].length > BIGGEST || !BODY.test(c[1]) || !Number.isSafeInteger(c[2]) || (c[2] as number) <= 0) return ws.close(1008, 'Not allowed')
    if (this.sql.databaseSize > FULL || this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM cells').one().n > MOST_ROWS) return ws.send(JSON.stringify({ t: 'full' }))
    let seq = this.seq()
    const kept: Sealed[] = []
    this.ctx.storage.transactionSync(() => {
      for (const [name, body, t] of cells as Sealed[]) {
        const now = this.sql.exec<{ t: number }>('SELECT t FROM cells WHERE name = ?', name).toArray()[0]
        if (now && now.t > t) continue
        this.sql.exec('INSERT INTO cells (name, body, t, seq) VALUES (?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET body = excluded.body, t = excluded.t, seq = excluded.seq', name, body, t, ++seq)
        kept.push([name, body, t])
      }
    })
    ws.send(JSON.stringify({ t: 'ok', seq }))
    if (kept.length) this.tell(JSON.stringify({ t: 'cells', cells: kept, seq }), ws)
  }

  private tell(text: string, but?: WebSocket) { for (const s of this.ctx.getWebSockets()) if (s !== but) try { s.send(text) } catch { /* It has just gone. */ } }
  private count(gone?: WebSocket) { this.tell(JSON.stringify({ t: 'here', n: this.ctx.getWebSockets().filter((s) => s !== gone).length }), gone) }

  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* Already closed. */ } this.count(ws) }
  async webSocketError(ws: WebSocket) { this.count(ws) }
}
