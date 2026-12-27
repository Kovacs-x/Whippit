// Checks the server's price lookups against a pretend price service: npm run build && node scripts/check-prices.ts
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'

const root = new URL('../', import.meta.url).pathname
const KEY = 'not-a-real-key'
let bad = 0
const ok = (what: string, yes: boolean, more: unknown = '') => { console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}`, yes ? '' : JSON.stringify(more).slice(0, 400)); if (!yes) bad++ }

interface News { on: boolean; left: number; of: number; why?: string; prices: [string, number, { shop: string; name: string; price: number }[]][] }

/** A server of our own with a pretend price service behind it. */
async function start(port: number, limit: number, answer: (q: string) => [number, unknown]) {
  const asked: string[] = []
  const fake = createServer((req, res) => {
    const q = new URL(req.url!, 'http://x').searchParams.get('q') ?? ''
    asked.push(`${req.headers.authorization === `Bearer ${KEY}` ? '' : 'NO KEY '}${q}`)
    const [status, body] = answer(q)
    setTimeout(() => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }, 60)
  }).listen(port + 1, '127.0.0.1')
  const state = mkdtempSync(`${tmpdir()}/whippit-prices-`)
  mkdirSync(`${root}.wrangler`, { recursive: true })
  const config = `${root}.wrangler/check-${port}.json`
  writeFileSync(config, JSON.stringify({
    name: 'whippit-check', main: '../worker/index.ts', compatibility_date: '2026-12-01', assets: { directory: '../dist', not_found_handling: 'none', run_worker_first: ['/api/*'] },
    durable_objects: { bindings: [{ name: 'HOUSEHOLD', class_name: 'Household' }, { name: 'PRICES', class_name: 'Prices' }] }, migrations: [{ tag: 'v1', new_sqlite_classes: ['Household', 'Prices'] }],
    vars: { PRICE_KEY: KEY, PRICE_LIMIT: String(limit), PRICE_URL: `http://127.0.0.1:${port + 1}` },
  }))
  const worker = spawn('npx', ['wrangler', 'dev', '-c', config, '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(port + 2), '--persist-to', state, '--show-interactive-dev-session=false'], { cwd: root, detached: true, stdio: 'ignore', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } })
  const base = `http://127.0.0.1:${port}/`
  for (let n = 0; n < 60; n++) { try { if ((await fetch(base)).ok) break } catch { /* Not up yet. */ } await new Promise((r) => setTimeout(r, 500)) }
  return {
    base, asked,
    look: async (look: unknown, headers: Record<string, string> = {}) => { const r = await fetch(`${base}api/prices`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ look }) }); const text = await r.text(); if (text.includes(KEY)) ok('the key stays on the server', false, text); return { status: r.status, news: JSON.parse(text) as News } },
    stop: () => { try { process.kill(-worker.pid!) } catch { /* Already gone. */ } fake.close(); fake.closeAllConnections(); rmSync(state, { recursive: true, force: true }); rmSync(config, { force: true }) },
  }
}

const row = (retailer: string, product_name: string, price_gbp: number, pack_size: string) => ({ retailer, product_name, price_gbp, pack_size, observed_at: new Date().toISOString() })
const good = (q: string): [number, unknown] => [200, { data: [row('Tesco', `Tesco ${q} 1kg`, 1.5, '1kg'), row('ALDI', `Everyday Essentials ${q} 1kg`, 1.2, '1kg'), row('Tesco', `Heinz ${q} crisps with cheese`, 2, '150g'), row('Boots', q, 3, '1kg')] }]

async function everyday() {
  const s = await start(8790, 6, good)
  try {
    const first = (await (await fetch(`${s.base}api/prices`)).json()) as News
    ok('says it’s on, with 6 lookups', first.on && first.left === 6 && first.of === 6 && !s.asked.length, first)
    const a = await s.look(['rice', 'chickpeas'])
    ok('looks up two things', a.news.prices.length === 2 && a.news.left === 4, a.news)
    ok('keeps the shops we know and drops what isn’t the thing itself', a.news.prices[0][2].map((f) => f.shop).sort().join() === 'aldi,tesco', a.news.prices[0])
    ok('sends the key to the price service', s.asked.every((q) => !q.startsWith('NO KEY')), s.asked)
    const b = await s.look(['rice', 'chickpeas'])
    ok('remembers them, and doesn’t ask again', b.news.prices.length === 2 && b.news.left === 4 && s.asked.length === 2, s.asked)
    await Promise.all([s.look(['onion']), s.look(['onion']), s.look(['onion', 'onion'])])
    ok('two phones asking at once share one lookup', s.asked.length === 3, s.asked)
    await s.look(['nonsense', '../../etc', 'halal.rice', 5, null])
    ok('ignores anything that isn’t in the dinners', s.asked.length === 3, s.asked)
    await s.look(['halal.chicken-breast'])
    ok('asks for halal meat by name', s.asked.at(-1)!.startsWith('halal chicken breast'), s.asked)
    const c = await s.look(['feta', 'halloumi', 'butter', 'milk', 'egg', 'carrot', 'lemon', 'lime'])
    ok('stops dead at the free limit', s.asked.length === 6 && c.news.left === 0 && c.news.why === 'spent' && c.news.prices.length === 2, [s.asked, c.news])
    ok('refuses other websites', (await s.look(['rice'], { origin: 'https://elsewhere.example' })).status === 403)
    ok('refuses nonsense', (await fetch(`${s.base}api/prices`, { method: 'POST', body: 'hello' })).status === 400 && (await fetch(`${s.base}api/prices`, { method: 'DELETE' })).status === 405)
  } finally { s.stop() }
}

async function trouble() {
  const s = await start(8794, 9, (q) => (q.includes('feta') ? [401, { error: 'bad key' }] : good(q)))
  try {
    await s.look(['rice'])
    const a = await s.look(['feta'])
    ok('says when the key is refused', a.news.why === 'key' && !a.news.prices.length && a.news.left === 7, a.news)
    const b = await s.look(['butter', 'rice'])
    ok('then rests, and still has what it knew', s.asked.length === 2 && b.news.prices.length === 1 && b.news.why === 'key', [s.asked, b.news])
  } finally { s.stop() }
}

await Promise.all([everyday(), trouble()])
console.log(bad ? `${bad} failed` : 'All fine')
process.exit(bad ? 1 : 0)
