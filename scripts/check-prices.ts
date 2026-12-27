// Checks the server's price lookups and daily list against a pretend price service: npm run build && node scripts/check-prices.ts
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'

const root = new URL('../', import.meta.url).pathname
const KEY = 'not-a-real-key'
let bad = 0
const ok = (what: string, yes: boolean, more: unknown = '') => { console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}`, yes ? '' : JSON.stringify(more).slice(0, 400)); if (!yes) bad++ }

interface Found { shop: string; name: string; price: number; size?: string; offer?: number; multi?: { n: number; price: number; card?: true }; until?: string; day?: true }
interface News { on: boolean; left: number; of: number; why?: string; prices: [string, number, Found[]][] }
/** What the pretend service has left, and anything it should do wrong. */
interface Pretend { credits: number; listings: number; wrong?: (q: string) => [number, unknown] | null; none?: (q: string, shop: string) => boolean; daily?: () => [number, unknown] }

const today = new Date().toISOString()
const listing = (retailer: string, name: string, price_gbp: number, pack_size: string, more = {}) => ({ id: 1, retailer, name, brand: null, price_gbp, offer_price_gbp: null, pack_size, pack_unit: 'g', pack_count: null, observed_on: today.slice(0, 10), listing_status: 'recently_seen', ...more })
const results = (q: string) => [listing('tesco', `Tesco ${q} 1kg`, 1.5, '1000', { offer_price_gbp: 1.2 }), listing('aldi', `Everyday Essentials ${q} 1kg`, 1.2, '1000'), listing('boots', `${q} 1kg`, 3, '1000'), listing('asda', `${q} 1kg`, 1.4, '1000', { listing_status: 'discontinued' })]
const staple = (retailer: string, id: string, name: string, price: number, more = {}) => ({ retailer, retailerProductId: id, name, packSize: '1kg', price, loyaltyPrice: null, url: `https://example.com/${id}`, scrapedAt: today, inStock: true, ...more })

/** A server of our own with a pretend price service behind it, which keeps count the way the real one does. */
async function start(port: number, p: Pretend, vars: Record<string, string> = {}) {
  const asked: string[] = []
  let checks = 0, dailies = 0
  const fake = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x')
    const answer = (status: number, body: unknown, headers = {}) => setTimeout(() => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)) }, 60)
    if (url.pathname === '/daily') { dailies++; const [status, body] = p.daily?.() ?? [404, {}]; return answer(status, body) }
    if (req.headers.authorization !== `Bearer ${KEY}`) return answer(401, { error: { code: 'invalid_api_key' } })
    if (url.pathname === '/api/v1/credits') { checks++; return p.wrong?.('') ? answer(...p.wrong('')!) : answer(200, { remaining: p.credits, listings: { used: 500 - p.listings, limit: 500, remaining: p.listings, resets_at: today } }) }
    const q = url.searchParams.get('q') ?? '', shop = url.searchParams.get('retailer')
    asked.push(shop ? `${q} at ${shop}` : q)
    const wrong = p.wrong?.(q)
    if (wrong) return answer(...wrong)
    if (!p.credits) return answer(402, { error: { code: 'credits_exhausted' } })
    const data = p.none?.(q, shop ?? '') ? [] : results(q).filter((r) => !shop || r.retailer === shop)
    // A page with nothing on it is free.
    if (data.length) { p.credits--; p.listings -= shop ? 1 : 4 }
    answer(200, { data, next_offset: null }, { 'x-credits-used': data.length ? '1' : '0', 'x-credits-remaining': String(p.credits), 'x-listings-remaining': String(p.listings) })
  }).listen(port + 1, '127.0.0.1')
  const state = mkdtempSync(`${tmpdir()}/whippit-prices-`)
  mkdirSync(`${root}.wrangler`, { recursive: true })
  const config = `${root}.wrangler/check-${port}.json`
  writeFileSync(config, JSON.stringify({
    name: 'whippit-check', main: '../worker/index.ts', compatibility_date: '2026-12-01', assets: { directory: '../dist', not_found_handling: 'none', run_worker_first: ['/api/*'] },
    durable_objects: { bindings: [{ name: 'HOUSEHOLD', class_name: 'Household' }, { name: 'PRICES', class_name: 'Prices' }] }, migrations: [{ tag: 'v1', new_sqlite_classes: ['Household', 'Prices'] }],
    vars: { PRICE_KEY: KEY, PRICE_URL: `http://127.0.0.1:${port + 1}`, DAILY_URL: `http://127.0.0.1:${port + 1}/daily`, ...vars },
  }))
  const worker = spawn('npx', ['wrangler', 'dev', '-c', config, '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(port + 2), '--persist-to', state, '--show-interactive-dev-session=false'], { cwd: root, detached: true, stdio: 'ignore' })
  const base = `http://127.0.0.1:${port}/`
  for (let n = 0; n < 60; n++) { try { if ((await fetch(base)).ok) break } catch { /* Not up yet. */ } await new Promise((r) => setTimeout(r, 500)) }
  return {
    base, asked, checks: () => checks, dailies: () => dailies,
    news: async () => (await (await fetch(`${base}api/prices`)).json()) as News,
    look: async (look: unknown, headers: Record<string, string> = {}, now = false) => { const r = await fetch(`${base}api/prices`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ look, now }) }); return { status: r.status, news: (await r.json()) as News } },
    daily: async () => { const r = await fetch(`${base}api/daily.json`); return { status: r.status, list: (await r.json()) as { found?: Found[] } } },
    stop: () => { try { process.kill(-worker.pid!) } catch { /* Already gone. */ } fake.close(); fake.closeAllConnections(); rmSync(state, { recursive: true, force: true }); rmSync(config, { force: true }) },
  }
}

async function everyday() {
  const s = await start(8790, { credits: 6, listings: 500 })
  try {
    const first = await s.news()
    ok('says it’s on, and how many lookups are left', first.on && first.left === 6 && !first.why && !s.asked.length, first)
    const a = await s.look(['rice', 'chickpeas'])
    ok('looks up two things', a.news.prices.length === 2 && a.news.left === 4, a.news)
    ok('keeps what’s on sale at shops we know', a.news.prices[0][2].map((f) => f.shop).sort().join() === 'aldi,tesco', a.news.prices[0])
    ok('keeps the loyalty price beside the shelf price', a.news.prices[0][2].some((f) => f.shop === 'tesco' && f.price === 1.5 && f.offer === 1.2), a.news.prices[0])
    const b = await s.look(['rice', 'chickpeas'])
    ok('remembers them, and doesn’t ask again', b.news.prices.length === 2 && b.news.left === 4 && s.asked.length === 2, s.asked)
    await Promise.all([s.look(['onion']), s.look(['onion']), s.look(['onion', 'onion'])])
    ok('two phones asking at once share one lookup', s.asked.length === 3, s.asked)
    await s.look(['nonsense', '../../etc', 'halal.rice', 5, null])
    ok('ignores anything that isn’t in the dinners', s.asked.length === 3, s.asked)
    await s.look(['halal.chicken-breast'])
    ok('asks for halal meat by name', s.asked.at(-1)!.startsWith('halal chicken breast'), s.asked)
    const c = await s.look(['feta', 'halloumi', 'butter', 'milk', 'egg', 'carrot', 'lemon', 'lime'])
    ok('stops when the free lookups run out', c.news.left === 0 && c.news.why === 'spent' && c.news.prices.length === 2, c.news)
    const asked = s.asked.length
    await s.look(['pepper', 'garlic'])
    ok('and asks for nothing more', s.asked.length === asked && s.checks() === 1, [s.asked, s.checks()])
    ok('refuses other websites', (await s.look(['rice'], { origin: 'https://elsewhere.example' })).status === 403)
    ok('refuses nonsense', (await fetch(`${s.base}api/prices`, { method: 'POST', body: 'hello' })).status === 400 && (await fetch(`${s.base}api/prices`, { method: 'DELETE' })).status === 405)
  } finally { s.stop() }
}

async function oneShop() {
  const s = await start(8810, { credits: 20, listings: 500, none: (q, shop) => (shop === 'morrisons' && q !== 'natural yogurt') || shop === 'ocado' })
  try {
    const a = await s.look(['rice@aldi'])
    ok('asks one shop', s.asked.join() === 'basmati rice at aldi' && a.news.prices[0][0] === 'rice@aldi' && a.news.prices[0][2].map((f) => f.shop).join() === 'aldi', [s.asked, a.news.prices])
    await s.look(['chickpeas'])
    const b = await s.look(['chickpeas@tesco', 'chickpeas@asda'])
    ok('a look round every shop counts for the ones it found it at', s.asked.length === 3 && s.asked[2].endsWith('at asda') && b.news.prices.map(([k, , f]) => `${k} ${f.length}`).join() === 'chickpeas@tesco 1,chickpeas@asda 0', [s.asked, b.news.prices])
    await s.look(['rice@aldi', 'chickpeas@asda'])
    await s.look(['rice@aldi', 'chickpeas@tesco'], {}, true)
    ok('and nobody’s asked twice, even by tapping', s.asked.length === 3, s.asked)
    const c = await s.look(['yoghurt@morrisons', 'yoghurt@ocado'])
    ok('tries other words when there’s nothing, which is free', s.asked.length === 9 && c.news.left === 17 && c.news.prices.length === 2, [s.asked, c.news.left])
    await s.look(['rice@boots', 'rice@lidl', 'rice@tesco@1', 'rice@', '@tesco', 'halal.rice@tesco'])
    ok('ignores shops it doesn’t cover, and nonsense', s.asked.length === 9, s.asked)
    await s.look(['halal.chicken-breast@tesco'])
    ok('asks one shop for halal meat by name', s.asked.at(-1) === 'halal chicken breast fillets at tesco', s.asked)
  } finally { s.stop() }
}

async function limits() {
  const s = await start(8794, { credits: 100, listings: 23 }, { PRICE_LIMIT: '3' })
  try {
    ok('counts ten products to a lookup', (await s.news()).left === 2)
    const a = await s.look(['rice', 'feta'])
    ok('stops short of the 500 products', a.news.left === 1 && s.asked.length === 2, a.news)
    const b = await s.look(['butter', 'milk'])
    ok('keeps to a limit of our own', s.asked.length === 3 && b.news.left === 0 && b.news.of === 3, [s.asked, b.news])
  } finally { s.stop() }
}

async function trouble() {
  const s = await start(8798, { credits: 9, listings: 500, wrong: (q) => (q.includes('feta') ? [429, { error: { code: 'monthly_listing_limit' } }] : null), daily: () => [500, {}] })
  try {
    await s.look(['rice'])
    const a = await s.look(['feta'])
    ok('takes the product limit for an answer', a.news.why === 'spent' && a.news.left === 0 && !a.news.prices.length, a.news)
    ok('still has what it knew', (await s.look(['rice', 'butter'])).news.prices.length === 1 && s.asked.length === 2, s.asked)
    ok('says when there’s no daily list yet', (await s.daily()).status === 503)
  } finally { s.stop() }
  const t = await start(8802, { credits: 9, listings: 500, wrong: () => [401, { error: 'bad key' }] })
  try {
    const a = await t.look(['butter', 'rice'])
    ok('says when the key is refused, and rests', a.news.why === 'key' && !a.news.prices.length && !t.asked.length && t.checks() === 1, [a.news, t.asked])
  } finally { t.stop() }
}

async function daily() {
  const rows = [staple('sainsburys', '1', 'Sainsbury’s Onions 1kg', 0.95, { loyaltyPrice: 0.8, promotionStartsAt: today.slice(0, 10), promotionEndsAt: '2099-01-01' }), staple('sainsburys', '1', 'Sainsbury’s Onions 1kg', 2), staple('aldi', '2', 'Onions 1kg', 0.9, { inStock: false }), staple('tesco', '3', 'Tesco Onions 1kg', 1),
    staple('tesco', '4', 'Cravendale Milk 2L', 2.65, { multibuyQuantity: 2, multibuyPrice: 4, promotionText: 'Any 2 for £4 Clubcard Price', promotionEndsAt: '2099-01-01' }), staple('sainsburys', '5', 'Sainsbury’s Onions Loose', 0.95, { packSize: null, unitPrice: { value: 0.95, measure: 'kg' } })]
  const s = await start(8806, { credits: 0, listings: 0, daily: () => [200, rows] }, { PRICE_KEY: '' })
  try {
    ok('works with no key', !(await s.news()).on)
    const a = await s.daily()
    ok('reads the daily list', a.list.found?.length === 4 && a.list.found.every((f) => f.day), a)
    ok('with its loyalty prices and when they end', a.list.found?.[0].price === 0.95 && a.list.found[0].offer === 0.8 && a.list.found[0].until === '2099-01-01', a.list.found?.[0])
    const milk = a.list.found?.find((f) => f.name.includes('Milk')), loose = a.list.found?.find((f) => f.name.includes('Loose'))
    ok('with multi-buys, and which card they need', milk?.multi?.n === 2 && milk.multi.price === 4 && milk.multi.card === true && milk.until === '2099-01-01', milk)
    ok('and prices by the kilo', loose?.size === 'per kg', loose)
    await Promise.all([s.daily(), s.daily()])
    ok('once for everybody', s.dailies() === 1, s.dailies())
  } finally { s.stop() }
}

await Promise.all([everyday(), oneShop(), limits(), trouble(), daily()])
console.log(bad ? `${bad} failed` : 'All fine')
process.exit(bad ? 1 : 0)
