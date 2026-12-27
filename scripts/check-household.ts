// Checks the sharing server's rules against a running copy: npx wrangler dev, then node scripts/check-household.ts http://127.0.0.1:8787/
import { randomBytes } from 'node:crypto'

const base = `${(process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/$/, '')}/`
const hex = (n: number) => randomBytes(n).toString('hex')
const room = hex(16)
type Msg = { t: string; cells?: [string, string, number][]; seq?: number; more?: boolean; n?: number }
let bad = 0
const check = (name: string, yes: boolean) => { console.log(`${yes ? 'ok  ' : 'FAIL'} ${name}`); if (!yes) bad++ }

function phone(where = room) {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}api/room/${where}`)
  const got: Msg[] = []
  let wake = () => {}
  let closed = 0
  ws.onmessage = (e) => { got.push(e.data === 'pong' ? { t: 'pong' } : (JSON.parse(String(e.data)) as Msg)); wake() }
  ws.onclose = (e) => { closed = e.code; wake() }
  const next = async (t: string): Promise<Msg | undefined> => { for (let k = 0; k < 40; k++) { const n = got.findIndex((m) => m.t === t); if (n >= 0) return got.splice(n, 1)[0]; if (closed) return; await new Promise<void>((r) => { wake = r; setTimeout(r, 100) }) } return }
  return { ws, next, opened: new Promise<void>((r, no) => { ws.onopen = () => r(); ws.onerror = () => no(new Error('could not connect')) }), say: (m: unknown) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)), closedWith: async () => { for (let k = 0; k < 30 && !closed; k++) await new Promise((r) => setTimeout(r, 100)); return closed } }
}
const a = phone(); const b = phone()
await Promise.all([a.opened, b.opened])
a.say('ping'); check('answers a ping', !!(await a.next('pong')))
a.say({ t: 'hello', since: 0 })
const first = await a.next('cells'); check('a new household is empty', first?.cells?.length === 0 && first.seq === 0)
b.say({ t: 'hello', since: 0 }); await b.next('cells')
const name = hex(16)
a.say({ t: 'put', cells: [[name, 'QUJD', 100]] })
check('says when a change is stored', (await a.next('ok'))?.seq === 1)
check('passes it on', (await b.next('cells'))?.cells?.[0]?.[1] === 'QUJD')
b.say({ t: 'put', cells: [[name, 'T0xE', 50]] }); await b.next('ok')
const c = phone(); await c.opened; c.say({ t: 'hello', since: 0 })
check('an older change never beats a newer one', (await c.next('cells'))?.cells?.[0]?.[1] === 'QUJD')
check('counts who is here', (await c.next('here'))?.n === 3)
const big = Buffer.alloc(300_000, 7).toString('base64')
a.say({ t: 'put', cells: [[hex(16), big, 200]] }); a.say({ t: 'put', cells: [[hex(16), big, 201]] }); a.say({ t: 'put', cells: [[hex(16), big, 202]] })
for (let k = 0; k < 3; k++) await a.next('ok')
const d = phone(); await d.opened; d.say({ t: 'hello', since: 0 })
const parts: Msg[] = []
for (;;) { const m = await d.next('cells'); if (!m) break; parts.push(m); if (!m.more) break }
check('sends photos in several parts', parts.length > 1 && parts.reduce((n, p) => n + p.cells!.length, 0) === 4 && parts.at(-1)!.seq === 4)
const e = phone(); await e.opened; e.say({ t: 'hello', since: 999 })
check('asks for everything again if it has forgotten', !!(await e.next('reset')))
for (const [what, cells] of [['a readable name', [['meal:x', 'QUJD', 1]]], ['something that isn’t scrambled', [[hex(16), '{"a":1}', 1]]], ['a silly time', [[hex(16), 'QUJD', -5]]], ['nothing', []], ['too much at once', Array.from({ length: 300 }, () => [hex(16), 'QUJD', 1])]] as const) { const x = phone(); await x.opened; x.say({ t: 'put', cells }); check(`refuses ${what}`, (await x.closedWith()) === 1008) }
const http = await fetch(`${base}api/room/${room}`); check('only talks to phones', http.status === 426)
const other = await fetch(`${base}api/recipe?url=https://a.co.uk/`, { headers: { origin: 'https://elsewhere.example' } }); check('refuses other websites', other.status === 403)
for (const p of [a, b, c, d, e]) p.ws.close()
console.log(bad ? `${bad} failed` : 'All fine')
process.exit(bad ? 1 : 0)
