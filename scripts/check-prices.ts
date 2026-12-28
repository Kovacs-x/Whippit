// Checks the server's price lookups, daily list and snapshot against pretend price services: npm run build && node scripts/check-prices.ts
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'

const root = new URL('../', import.meta.url).pathname
const KEY = 'not-a-real-key'
let bad = 0
const ok = (what: string, yes: boolean, more: unknown = '') => { console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}`, yes ? '' : JSON.stringify(more).slice(0, 400)); if (!yes) bad++ }

interface Found { shop: string; name: string; price: number; size?: string; offer?: number; multi?: { n: number; price: number; card?: true }; until?: string; day?: true }
interface FindNews { at: number; found: Found[]; why?: string }
interface News { on: boolean; left: number; of: number; why?: string; prices: [string, number, Found[]][] }
/** What the pretend service has left, and anything it should do wrong. */
interface Pretend { credits: number; listings: number; wrong?: (q: string) => [number, unknown] | null; none?: (q: string, shop: string) => boolean; daily?: () => [number, unknown]; pal?: (a: PalAsk) => [number, unknown, Record<string, string>?] }
/** A question for the pretend MyGroceryPal, and what the server tells a phone. */
interface PalAsk { query: string; stores: string[]; ownBrandOnly?: boolean; limit: number }
interface Snap { at: number; done: number; of: number; next: number; why?: string; more?: true; wait?: number; rows: [string, Record<string, number>, Found[]][] }

const today = new Date().toISOString()
const listing = (retailer: string, name: string, price_gbp: number, pack_size: string, more = {}) => ({ id: 1, retailer, name, brand: null, price_gbp, offer_price_gbp: null, pack_size, pack_unit: 'g', pack_count: null, observed_on: today.slice(0, 10), listing_status: 'recently_seen', ...more })
const results = (q: string) => [listing('tesco', `Tesco ${q} 1kg`, 1.5, '1000', { offer_price_gbp: 1.2 }), listing('aldi', `Everyday Essentials ${q} 1kg`, 1.2, '1000'), listing('boots', `${q} 1kg`, 3, '1000'), listing('asda', `${q} 1kg`, 1.4, '1000', { listing_status: 'discontinued' })]
const staple = (retailer: string, id: string, name: string, price: number, more = {}) => ({ retailer, retailerProductId: id, name, packSize: '1kg', price, loyaltyPrice: null, url: `https://example.com/${id}`, scrapedAt: today, inStock: true, ...more })

const palSays = (products: unknown[]): [number, unknown] => [200, { jsonrpc: '2.0', id: 1, result: { content: [], structuredContent: { query: '', products, totalHits: products.length } } }]
/** What MyGroceryPal would say if every shop had it but these. */
const palHas = (a: PalAsk, not: string[] = [], size = '1kg') => palSays(a.stores.filter((s) => !not.includes(s)).map((store) => ({ productId: `p-${store}`, name: `${store} ${a.query}`, brand: null, size, prices: [{ store, pricePence: 150, regularPricePence: store === 'tesco' ? 200 : null, offer: null, loyaltyCard: store === 'tesco' ? 'Clubcard' : null, unitPrice: '£1.50/kg', storeUrl: `https://mygrocerypal.co.uk/api/go/${store}/p-${a.query.replace(/ /g, '-')}` }] })))

/** A server of our own with a pretend price service behind it, which keeps count the way the real one does. */
async function start(port: number, p: Pretend, vars: Record<string, string> = {}) {
  const asked: string[] = [], pal: string[] = []
  let checks = 0, dailies = 0
  const fake = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x')
    const answer = (status: number, body: unknown, headers = {}) => setTimeout(() => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)) }, 60)
    if (url.pathname === '/pal') {
      let said = ''
      req.on('data', (d) => { said += String(d) }).on('end', () => {
        const a = (JSON.parse(said) as { params: { arguments: PalAsk } }).params.arguments
        pal.push(`${a.query} at ${a.stores.join(' and ')}${a.ownBrandOnly ? '' : ', any brand'}`)
        const [status, body, headers] = p.pal?.(a) ?? palHas(a)
        answer(status, body, headers)
      })
      return
    }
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
    vars: { PRICE_KEY: KEY, PRICE_URL: `http://127.0.0.1:${port + 1}`, DAILY_URL: `http://127.0.0.1:${port + 1}/daily`, TODAY_URL: `http://127.0.0.1:${port + 1}/pal`, ...vars },
  }))
  const worker = spawn('npx', ['wrangler', 'dev', '-c', config, '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(port + 2), '--persist-to', state, '--show-interactive-dev-session=false'], { cwd: root, detached: true, stdio: 'ignore' })
  const base = `http://127.0.0.1:${port}/`
  for (let n = 0; n < 60; n++) { try { if ((await fetch(base)).ok) break } catch { /* Not up yet. */ } await new Promise((r) => setTimeout(r, 500)) }
  return {
    base, asked, pal, checks: () => checks, dailies: () => dailies,
    today: async (more: Record<string, unknown> = {}, headers: Record<string, string> = {}) => { const r = await fetch(`${base}api/today`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ since: 0, shops: ['tesco', 'aldi', 'lidl'], meat: ['butcher'], halal: true, foods: ['rice', 'feta', 'onion', 'halal.chicken-breast'], ...more }) }); return { status: r.status, snap: (await r.json()) as Snap } },
    find: async (shop: string, words: unknown, headers: Record<string, string> = {}) => { const r = await fetch(`${base}api/find`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ shop, words }) }); return { status: r.status, ...((await r.json()) as FindNews) } },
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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Waits for something the server does by itself. */
const until = async (yes: () => boolean, most = 15) => { for (let n = 0; n < most * 10 && !yes(); n++) await wait(100) }

async function snapshot() {
  const s = await start(8814, { credits: 0, listings: 0, pal: (a) => (a.query === 'feta' ? palHas(a, ['aldi'], '200g') : a.query === 'halal beef mince' ? palHas(a, ['aldi'], '250g') : a.query === 'fish sauce' ? (a.ownBrandOnly ? palSays([]) : palHas(a, [], '150ml')) : palHas(a)) }, { PRICE_KEY: '' })
  try {
    const [a] = await Promise.all([s.today({ now: ['rice'] }), s.today({ now: ['rice'] })])
    ok('reads what’s on a list straight away, at every shop at once', a.snap.rows[0]?.[0] === 'rice' && a.snap.rows[0][2].map((f) => f.shop).sort().join() === 'aldi,tesco' && s.pal.join() === 'basmati rice at tesco and aldi', [a.snap, s.pal])
    ok('with the loyalty price beside the shelf price', a.snap.rows[0]?.[2].some((f) => f.shop === 'tesco' && f.price === 2 && f.offer === 1.5), a.snap.rows)
    await until(() => s.pal.length >= 4); await wait(400)
    ok('then reads the rest by itself, in order, and fills in any gaps after that', s.pal.slice(1).join() === 'feta at tesco and aldi,brown onion at tesco and aldi,feta at aldi, any brand', s.pal)
    const b = await s.today({ since: a.snap.at })
    ok('says what’s changed since last time, and no more', b.snap.rows.map(([id]) => id).sort().join() === 'feta,onion' && b.snap.at > a.snap.at && !(await s.today({ since: b.snap.at })).snap.rows.length, b.snap)
    ok('counts what it can read, which isn’t the butcher’s', b.snap.done === 3 && b.snap.of === 3 && !b.snap.why, b.snap)
    ok('says when it’ll have something new', a.snap.next <= 2000 && b.snap.next > 6e5, [a.snap.next, b.snap.next])
    await s.today({ now: ['rice', 'feta'] }); await s.today({ now: ['rice'], tapped: true })
    ok('doesn’t ask again so soon', s.pal.length === 4, s.pal)
    ok('but says what it knows about anything asked for by name', (await s.today({ since: b.snap.at, now: ['rice'] })).snap.rows.map(([id]) => id).join() === 'rice')
    await s.today({ now: ['nonsense', 'toString', 'halal.rice', 5], foods: ['rice', 'nonsense', 'halal.rice', 7] })
    ok('ignores anything that isn’t in the dinners', s.pal.length === 4, s.pal)
    const c = await s.today({ meat: ['asda', 'aldi'], foods: ['halal.beef-mince', 'fish-sauce'], now: ['halal.beef-mince', 'fish-sauce'] })
    ok('asks for halal meat by name, at the shops trusted for it', s.pal.includes('halal beef mince at asda and aldi, any brand') && !s.pal.some((q) => q.startsWith('halal') && q.includes('at aldi')), s.pal)
    ok('tries every brand when no shop has its own', s.pal.includes('fish sauce at tesco and aldi') && s.pal.includes('fish sauce at tesco and aldi, any brand') && c.snap.rows.some(([id, , f]) => id === 'fish-sauce' && f.length === 2), [s.pal, c.snap.rows])
    await s.today({ shops: ['lidl'], foods: ['milk'], now: ['milk'] })
    ok('goes by Aldi for a home that only uses Lidl', s.pal.includes('semi skimmed milk at aldi'), s.pal)
    ok('refuses other websites', (await s.today({}, { origin: 'https://elsewhere.example' })).status === 403)
    const say = async (method: string, body?: string) => (await fetch(`${s.base}api/today`, { method, body })).status
    ok('refuses nonsense', (await say('POST', 'hello')) === 400 && (await say('POST', '{"shops":[],"foods":["rice"]}')) === 400 && (await say('GET')) === 405)
  } finally { s.stop() }
}

async function snapshotLimits() {
  const s = await start(8818, { credits: 0, listings: 0 }, { PRICE_KEY: '', TODAY_LIMIT: '3' })
  try {
    const ask = () => s.today({ foods: ['rice', 'onion', 'feta', 'milk', 'butter'], now: ['rice', 'onion', 'feta'] })
    let a = await ask()
    while (a.snap.wait) a = await ask()
    ok('stops at a limit of our own', s.pal.length === 3 && a.snap.why === 'spent' && a.snap.done === 3 && a.snap.of === 5, [s.pal, a.snap])
    await wait(3000)
    ok('and asks for nothing more by itself', s.pal.length === 3, s.pal)
  } finally { s.stop() }
  // Nobody has any of it, so everything takes two questions.
  const t = await start(8834, { credits: 0, listings: 0, pal: () => palSays([]) }, { PRICE_KEY: '' })
  try {
    const foods = readFileSync(`${root}src/data/ingredients.txt`, 'utf8').split('\n').flatMap((l) => { const [id, , , type] = l.split('|'); return type && !['meat', 'water'].includes(type) && !l.startsWith('#') ? [id] : [] }).slice(0, 40)
    let last: Snap | undefined
    for (let n = 0; n < foods.length && !last?.wait; n += 12) last = (await t.today({ foods, now: foods.slice(n, n + 12) })).snap
    ok('stops for breath before it’s asked too much in a minute, and says for how long', t.pal.length === 54 && last!.wait! > 30_000 && last!.wait! <= 60_100 && !last!.why, [t.pal.length, last?.wait, last?.why, last?.done])
    ok('but a search doesn’t have to wait for that', (await t.find('tesco', 'squash')).at > 0 && t.pal.length === 55, t.pal.slice(-2))
  } finally { t.stop() }
}

/** The first time round, for a home with a list and plenty else its dinners need. */
async function snapshotPace() {
  const foods = ['onion', 'garlic', 'carrot', 'milk', 'egg', 'lemon', 'kale', 'leek', 'potato', 'naan', 'pitta', 'orzo', 'pepper', 'celery', 'mushroom', 'broccoli', 'tomato', 'spaghetti', 'rice', 'passata', 'gnocchi', 'honey', 'sugar', 'flour', 'peas', 'cucumber', 'couscous', 'chickpeas', 'yoghurt', 'red-onion'], list = foods.slice(0, 14)
  // Aldi hasn't got its own carrots or celery, but it has somebody else's.
  const s = await start(8846, { credits: 0, listings: 0, pal: (a) => palHas(a, a.query === 'carrots' || a.query === 'celery' ? ['aldi'] : []) }, { PRICE_KEY: '' })
  try {
    const began = Date.now(); let a: Snap | undefined
    for (let n = 0; n < list.length; n += 12) a = (await s.today({ foods, now: list.slice(n, n + 12) })).snap
    const took = Date.now() - began, first = s.pal.slice(0, 14)
    ok('reads a list in seconds, with one question about each thing', took < 4000 && new Set(first).size === 14 && first.every((q) => !q.includes('any brand')) && !a!.wait, [took, s.pal])
    ok('and counts the ones with a gap, because they’ve a price', a!.done === 14 && a!.of === foods.length, a)
    await until(() => s.pal.length >= 24, 12); await wait(300)
    ok('then fills the list’s gaps before anything else', s.pal.slice(14, 16).every((q) => /^(?:carrot|celery) at aldi/.test(q)), s.pal.slice(14))
    ok('and reads the rest ten at a time', s.pal.length === 24 && new Set(s.pal).size === 24, [s.pal.length, s.pal.slice(14)])
    const b = await s.today({ foods, since: a!.at })
    ok('saying what’s new as it goes', b.snap.done === 22 && b.snap.rows.length === 10 && b.snap.next <= 30_000 && !b.snap.why, [b.snap.done, b.snap.rows.length, b.snap.next])
    const asked = s.pal.length; await s.today({ foods: ['orange'], now: ['orange'] })
    ok('a list opened part way through doesn’t have to wait', s.pal.length === asked + 1 && s.pal.at(-1) === 'oranges at tesco and aldi', s.pal.slice(asked))
    await wait(2600)
    ok('and a new plan takes the place of the old one', s.pal.length === asked + 1, s.pal.slice(asked))
  } finally { s.stop() }
}

/** Tesco only shows its fancy houmous to the first question, and the plain one to the second. */
async function snapshotClose() {
  const plain = (store: string, name: string, pricePence: number) => ({ productId: `${store}-${name}`, name, brand: null, size: '200g', prices: [{ store, pricePence }] })
  const s = await start(8854, { credits: 0, listings: 0, pal: (a) => (a.query === 'houmous' ? palSays([plain('tesco', 'Jalapeno Houmous', 130), plain('aldi', 'Houmous', 85)]) : a.query === 'hummus' ? palSays([plain('tesco', 'Houmous', 120)]) : palHas(a)) }, { PRICE_KEY: '' })
  try {
    const a = await s.today({ foods: ['hummus'], now: ['hummus'] }), first = a.snap.rows[0][2].map((f) => `${f.shop} ${f.name}`).sort().join()
    ok('uses something close until it’s found the plain thing', first === 'aldi Houmous,tesco Jalapeno Houmous' && s.pal.join() === 'houmous at tesco and aldi', [first, s.pal])
    await until(() => s.pal.length >= 2); await wait(400)
    const b = await s.today({ foods: ['hummus'], since: a.snap.at }), then = b.snap.rows[0]?.[2].map((f) => `${f.shop} ${f.name}`).sort().join()
    ok('and asks that shop once more, another way', then === 'aldi Houmous,tesco Houmous,tesco Jalapeno Houmous' && s.pal.slice(1).join() === 'hummus at tesco', [then, s.pal])
    await wait(2600)
    ok('but not a third time', s.pal.length === 2, s.pal)
  } finally { s.stop() }
}

async function snapshotTrouble() {
  let how: [number, unknown, Record<string, string>?] = [500, 'oops']
  const s = await start(8822, { credits: 0, listings: 0, pal: () => how }, { PRICE_KEY: '' })
  try {
    const a = await s.today({ now: ['rice'] })
    ok('says when it isn’t answering, and rests', a.snap.why === 'trouble' && !a.snap.rows.length && a.snap.done === 0, a.snap)
    const n = s.pal.length; await s.today({ now: ['rice', 'onion'] }); await wait(2500)
    ok('without asking again', s.pal.length === n && n <= 4, s.pal)
  } finally { s.stop() }
  how = [200, { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'Daily limit reached. Try again after midnight.' }], isError: true } }]
  const t = await start(8826, { credits: 0, listings: 0, pal: () => how }, { PRICE_KEY: '' })
  try { const a = await t.today({ now: ['rice'] }); ok('knows when it’s had its share for the day', a.snap.why === 'spent' && t.pal.length === 1, [a.snap, t.pal]) } finally { t.stop() }
  const u = await start(8830, { credits: 0, listings: 0 }, { PRICE_KEY: '', TODAY_LIMIT: '0' })
  try { ok('can be turned off', (await u.today({ now: ['rice'] })).status === 404 && !u.pal.length, u.pal) } finally { u.stop() }
}

async function searches() {
  // Everything's sold, but only squash comes in more kinds than fit on a page. Lemons come up beside something for the sink.
  const many = (a: PalAsk) => palSays(Array.from({ length: a.ownBrandOnly ? 2 : 20 }, (_, n) => ({ productId: `s${a.ownBrandOnly ? 'o' : ''}${n}`, name: `${'abcdefghijklmnopqrst'[n]} ${a.ownBrandOnly ? 'own ' : ''}squash`, brand: null, size: '1 litre', prices: [{ store: a.stores[0], pricePence: 100 }] })))
  const s = await start(8838, { credits: 0, listings: 0, pal: (a) => (a.query === 'squash' ? many(a) : a.query === 'lemon' ? palSays(['Lemons', 'Lemon Washing Up Liquid'].map((name) => ({ productId: name, name, brand: null, size: '1 pack', prices: [{ store: 'tesco', pricePence: 90 }] }))) : palHas(a)) }, { PRICE_KEY: '' })
  try {
    const a = await s.find('tesco', 'Oven  Chips')
    ok('finds what somebody’s typed, at the shop they’re looking at', a.found.length === 1 && a.found[0].shop === 'tesco' && a.found[0].price === 2 && a.found[0].offer === 1.5 && s.pal.join() === 'oven chips at tesco, any brand', [a, s.pal])
    const b = await s.find('tesco', 'oven chips')
    ok('gives the same answer to the same search', b.at === a.at && b.found.length === 1 && s.pal.length === 1, [b, s.pal])
    ok('refuses shops it can’t read, and nonsense', (await Promise.all([s.find('lidl', 'bread'), s.find('butcher', 'bread'), s.find('toString', 'bread'), s.find('tesco', '!'), s.find('tesco', 5)])).every((r) => r.status === 400) && s.pal.length === 1, s.pal)
    ok('refuses anything that isn’t food', (await Promise.all([s.find('tesco', 'nappies'), s.find('tesco', 'washing up liquid'), s.find('tesco', 'cat food')])).every((r) => r.status === 400) && s.pal.length === 1, s.pal)
    ok('and leaves it out of what it finds', (await s.find('tesco', 'lemon')).found.map((f) => f.name).join() === 'Lemons' && s.pal.length === 2, s.pal)
    const own = await s.find('tesco', 'squash')
    ok('asks for the shop’s own as well when there’s more than fits on a page', s.pal.slice(2).join() === 'squash at tesco, any brand,squash at tesco' && own.found.length === 22, [s.pal, own.found.length])
    ok('refuses searches from other websites', (await s.find('tesco', 'squash', { origin: 'https://elsewhere.example' })).status === 403)
    for (let n = 0; n < 22; n++) await s.find('tesco', `thing ${n}`)
    const c = await s.find('tesco', 'one more')
    ok('keeps most of the day’s questions for the dinners', s.pal.length === 26 && c.why === 'spent' && !c.found.length && (await s.find('tesco', 'thing 3')).found.length === 1, [s.pal.length, c])
    ok('which can still be read', (await s.today({ foods: ['rice'], now: ['rice'] })).snap.rows.length === 1)
  } finally { s.stop() }
  const t = await start(8842, { credits: 0, listings: 0, pal: () => [500, 'oops'] }, { PRICE_KEY: '' })
  try { const a = await t.find('tesco', 'squash'); ok('says when a search gets no answer, and rests', a.why === 'trouble' && (await t.find('tesco', 'bread')).why === 'trouble' && t.pal.length === 1, [a, t.pal]) } finally { t.stop() }
}

await Promise.all([everyday(), oneShop(), limits(), trouble(), daily(), snapshot(), snapshotLimits(), snapshotPace(), snapshotClose(), snapshotTrouble(), searches()])
console.log(bad ? `${bad} failed` : 'All fine')
process.exit(bad ? 1 : 0)
