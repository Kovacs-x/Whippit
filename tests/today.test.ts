import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { distinct, READ_AGAIN, readFound, reread, searchWords, sift, thing, toRead, unread, type FindNews, type Found, type Row, type TodayAsk, type TodayNews } from '../src/lib/live.ts'
import { wordsFor } from '../src/lib/match.ts'
import { choosePacks, packsAt, type ShopPack } from '../src/lib/prices.ts'
import type { ShopId } from '../src/lib/shops.ts'
import { restoreBackup } from '../src/state/backup.ts'
import { listOf, mealKey, thisWeek } from '../src/state/house.ts'
import { addExtra, setProduct } from '../src/state/actions.ts'
import { deals, livePacks, looking, rowOf, seenAt } from '../src/state/live.ts'
import { setPrefs } from '../src/state/prefs.ts'
import { store } from '../src/state/store.ts'
import { askShop, canAsk, checkToday, coming, follow, heard, lastAsked, moved, readNow, stale, today, toFollow, wanting } from '../src/state/today.ts'
import { readPal } from '../worker/sources.ts'
import { book, find } from './helpers.ts'

const DAY = 864e5, HOUR = 36e5, MINUTE = 6e4
const start = Date.parse('2026-12-28T10:00:00Z')
const seen = (shop: ShopId, name: string, price: number, size = '1kg', more: Partial<Found> = {}): Found => ({ shop, name, price, size, url: `https://mygrocerypal.co.uk/api/go/${shop}/${name.replace(/ /g, '-')}`, at: new Date(start).toISOString(), ...more })

describe('MyGroceryPal’s answers', () => {
  const one = (p: object, x: object = {}) => readPal({ products: [{ productId: 'p1', name: 'Tesco Basmati Rice 1Kg', brand: 'Tesco', ownBrand: true, size: '1kg', prices: [{ store: 'tesco', pricePence: 179, regularPricePence: null, offer: null, loyaltyCard: null, unitPrice: '£1.79/kg', storeUrl: 'https://mygrocerypal.co.uk/api/go/tesco/p1', ...x }], ...p }] })[0]
  it('reads the shop, size, price and page', () => { expect(one({})).toMatchObject({ shop: 'tesco', brand: 'Tesco', name: 'Basmati Rice 1Kg', price: 1.79, size: '1kg', url: 'https://mygrocerypal.co.uk/api/go/tesco/p1' }) })
  it('keeps a loyalty price beside the shelf price', () => {
    expect(one({}, { pricePence: 125, regularPricePence: 200, loyaltyCard: 'Clubcard' })).toMatchObject({ price: 2, offer: 1.25 })
    // Everybody gets this one.
    expect(one({}, { pricePence: 125, regularPricePence: 200, offer: 'Rollback' })).toMatchObject({ price: 1.25 })
    // No use without knowing what it is for everybody else.
    expect(one({}, { pricePence: 125, loyaltyCard: 'Clubcard' })).toBeUndefined()
  })
  it('works out how many from the price of one', () => { expect(one({ name: 'Happy Eggs Free Range Eggs', brand: 'Happy Eggs', size: null }, { pricePence: 240, unitPrice: '40p each' }).size).toBe('6 pack') })
  it('knows Sainsbury’s loose veg is priced by the kilo', () => {
    const loose = one({ name: "Sainsbury's Root Ginger Loose", brand: "Sainsbury's", size: null }, { store: 'sainsburys', pricePence: 600, unitPrice: '£6.00 each' })
    expect(loose.size).toBe('per kg')
    expect(readFound(find('ginger')!, [loose], { on: true, shops: [] }).get('sainsburys')?.packs).toMatchObject([{ size: 100, price: 0.6 }])
  })
  it('makes nothing of nonsense', () => { expect([readPal(null), readPal('hi'), readPal({ products: 'no' }), readPal({ products: [null, { name: 'Rice' }, { name: 'Rice', prices: [{ store: 'boots', pricePence: 5 }] }] })]).toEqual([[], [], [], []]) })
})

describe('what to ask it', () => {
  it('is about shops it can read, or the nearest thing to them', () => { expect([toRead(['tesco', 'lidl', 'butcher']), toRead(['aldi', 'lidl', 'mands'])]).toEqual([['tesco', 'aldi'], ['aldi', 'ocado']]) })
  it('uses words that find it at more than one shop', () => { expect([wordsFor(find('garlic')!), wordsFor(find('yoghurt')!), wordsFor(find('rice')!)]).toEqual([['garlic', 'garlic bulb'], ['greek style yogurt', 'natural yogurt'], ['basmati rice', 'white basmati rice']]) })
})

describe('taking in a newer reading', () => {
  const old: Row = { at: 5, found: [seen('tesco', 'Rice', 1.5), seen('aldi', 'Rice', 1.2), seen('tesco', 'Basmati', 1, '1kg', { day: true })], read: { tesco: 5, aldi: 5 } }
  const names = (r: Row | null) => r?.found.map((f) => `${f.shop} ${f.price}`).sort()
  it('replaces what that shop had, and keeps the daily list', () => { const r = reread(old, { found: [seen('tesco', 'Other Rice', 1.7)], read: { tesco: 9 } }); expect([names(r), r!.read]).toEqual([['aldi 1.2', 'tesco 1', 'tesco 1.7'], { tesco: 9, aldi: 5 }]) })
  it('keeps what a shop had if nothing turned up this time', () => { expect(names(reread(old, { found: [], read: { tesco: 9 } }))).toEqual(['aldi 1.2', 'tesco 1', 'tesco 1.5']) })
  it('takes no notice of an older one', () => { expect([reread(old, { found: [seen('tesco', 'Rice', 9)], read: { tesco: 5 } }), reread(old, { found: [], read: {} })]).toEqual([null, null]) })
  it('knows which shops are out of date', () => { const now = 50 * DAY; expect([unread({ read: { tesco: 49 * DAY, aldi: 47 * DAY } }, ['tesco', 'aldi', 'asda'], 2, now), unread(null, ['tesco'], 14, now)]).toEqual([['aldi', 'asda'], ['tesco']]) })
})

describe('the same product on two lists', () => {
  it('is told by its name and size, however they’re written', () => {
    const same = (a: Partial<Found>, b: Partial<Found>) => thing({ shop: 'sainsburys', name: '', ...a }) === thing({ shop: 'sainsburys', name: '', ...b })
    expect(same({ name: "Sainsbury's Basmati Rice 1kg" }, { name: 'Basmati Rice', brand: "Sainsbury's", size: '1000g' })).toBe(true)
    expect([same({ name: 'Basmati Rice 1kg' }, { name: 'Basmati Rice 500g' }), same({ name: 'Basmati Rice 1kg' }, { name: 'Brown Basmati Rice 1kg' })]).toEqual([false, false])
  })
  it('counts once, at the newest price', () => {
    const at = (h: number) => new Date(start - h * HOUR).toISOString(), url = (n: number) => ({ url: `https://example.com/${n}` })
    const pick = (day: number, pal: number) => distinct([seen('tesco', 'Tesco Basmati Rice 1kg', 1.9, '1kg', { day: true, at: at(day), ...url(1) }), seen('tesco', 'Basmati Rice', 1.8, '1kg', { brand: 'Tesco', at: at(pal), ...url(2) })]).map((f) => f.price)
    // The daily list says when offers end, so it wins unless it's well behind.
    expect([pick(20, 1), pick(72, 1), pick(1, 20)]).toEqual([[1.9], [1.8], [1.9]])
  })
})

describe('halal, by the maker and by what’s in it', () => {
  const at = (id: string, f: Found, shops: ShopId[] = ['asda'], on = true) => readFound(find(id)!, [f], { on, shops }).get(f.shop)?.packs.length ?? 0
  it('trusts makers who only sell halal, at shops the household trusts', () => {
    const breast = seen('asda', 'Chicken Breast Fillets', 4.5, '500g', { brand: 'Shazans' })
    expect([at('chicken-breast', breast), at('chicken-breast', breast, ['butcher']), at('chicken-breast', { ...breast, brand: 'ASDA' })]).toEqual([1, 0, 0])
  })
  it('leaves out cheese made with calf rennet', () => {
    const cheese = (name: string) => seen('asda', name, 2.9, '200g')
    expect([at('parmesan', cheese('Parmigiano Reggiano')), at('parmesan', cheese('Italian Hard Cheese')), at('parmesan', cheese('Parmigiano Reggiano'), [], false)]).toEqual([0, 1, 1])
  })
})

describe('things that aren’t what they look like', () => {
  const sizes = (id: string, ...f: Found[]) => [...readFound(find(id)!, f, { on: true, shops: [] }).values()].flatMap((x) => x.packs.map((p) => [p.size, p.price]))
  it('counts garlic, celery and ginger with no size as one', () => { expect([sizes('garlic', seen('tesco', 'Large Garlic', 0.5, '')), sizes('celery', seen('asda', 'Mild & Crunchy Celery', 0.74, '')), sizes('ginger', seen('tesco', 'Root Ginger Loose', 0.57, ''))]).toEqual([[[10, 0.5]], [[9, 0.74]], [[100, 0.57]]]) })
  it('knows a tin of fish from a fillet, and seeds from a bunch', () => { expect([sizes('salmon', seen('tesco', 'John West Atlantic Salmon Fillet in Olive Oil', 3.6, '115g')), sizes('coriander', seen('tesco', 'Coriander Whole', 1, '100g', { brand: 'East End' })), sizes('chilli', seen('tesco', 'Whole Red Chillies', 1.2, '40g', { brand: 'Rajah' }))]).toEqual([[], [], []]) })
  it('has fresh fish before frozen, and Greek-style yoghurt before plain', () => {
    expect(sizes('salmon', seen('aldi', 'Boneless Salmon Fillets', 3.49, '240g'), seen('aldi', 'Frozen Wild Salmon Fillet', 2.35, '250g'))).toEqual([[240, 3.49]])
    expect(sizes('salmon', seen('aldi', 'Frozen Wild Salmon Fillet', 2.35, '250g'))).toEqual([[250, 2.35]])
    expect(sizes('yoghurt', seen('asda', 'Low Fat Natural Yogurt', 0.55, '500g'), seen('asda', 'Greek Style Yogurt', 0.95, '500g'))).toEqual([[500, 0.95]])
    expect(sizes('yoghurt', seen('asda', 'Low Fat Natural Yogurt', 0.55, '500g'))).toEqual([[500, 0.55]])
  })
  it('takes “each” to mean one, whatever size it says', () => { expect([sizes('squash', seen('tesco', 'Butternut Squash Each', 1.5, '15 pack')), sizes('lemon', seen('tesco', 'Lemons', 1.2, '5 pack'))]).toEqual([[[1, 1.5]], [[5, 1.2]]]) })
  it('knows when a shop only had something close', () => {
    const close = (...f: Found[]) => readFound(find('hummus')!, f, { on: true, shops: [] }).get('tesco')?.close
    expect([close(seen('tesco', 'Jalapeno Houmous', 1.3, '200g')), close(seen('tesco', 'Jalapeno Houmous', 1.3, '200g'), seen('tesco', 'Houmous', 1.35, '200g'))]).toEqual([true, undefined])
  })
  it('drops what doesn’t fit any more, and says which shops that leaves with nothing', () => {
    const giant = seen('tesco', 'Giant Couscous', 1.2, '300g'), right = [seen('aldi', 'Couscous', 0.8, '500g'), seen('asda', 'Couscous', 0.9, '500g')], also = seen('asda', 'Israeli Couscous', 1.3, '250g')
    const now = sift(find('couscous')!, [giant, ...right, also], ['tesco', 'aldi', 'asda', 'iceland'], false)
    expect([now.kept.map((f) => f.name + f.shop).sort(), now.lost]).toEqual([['Couscousaldi', 'Couscousasda'], ['tesco']])
    // Once is enough: there's nothing left to drop, so it isn't asked for again and again.
    expect(sift(find('couscous')!, now.kept, ['tesco', 'aldi', 'asda', 'iceland'], false).lost).toEqual([])
  })
})

describe('choosing between packs', () => {
  const pick = (qty: number, miss: number, ...packs: [number, number][]) => choosePacks(packs.map(([size, price]): ShopPack => ({ size, price, label: '', source: 'live' })), qty, miss)?.size
  it('has enough when it costs no more, but not more than enough', () => { expect([pick(7, 1.05, [6, 1.55], [8, 1.55]), pick(7, 1.05, [6, 1.45], [8, 1.55]), pick(7, 1.05, [8, 1.55], [12, 1.55])]).toEqual([8, 6, 8]) })
})

describe('guessing from what other shops charge', () => {
  const live = (...f: Found[]) => new Map([...readFound(find('rice')!, f, { on: true, shops: [] })].map(([s, p]) => [`${s}:rice`, p]))
  const at = (shop: ShopId, l?: ReturnType<typeof live>) => packsAt(find('rice')!, shop, book({ live: l })).find((p) => p.size === 1000)!
  it('moves a guess by what the others really charge', () => {
    const usual = at('morrisons').price, dear = at('morrisons', live(seen('tesco', 'Basmati Rice', 2.4), seen('asda', 'Basmati Rice', 2.4)))
    expect(dear.source).toBe('estimate')
    expect(dear.price / usual).toBeGreaterThan(1.25)
  })
  it('goes by the most alike shop for the ones nobody can read', () => {
    const l = live(seen('tesco', 'Basmati Rice', 2.6), seen('asda', 'Basmati Rice', 2.6), seen('aldi', 'Basmati Rice', 1.2))
    expect(at('lidl', l).price).toBeLessThan(at('lidl').price)
    expect(at('morrisons', l).price).toBeGreaterThan(at('morrisons').price)
  })
  it('only goes so far', () => { expect(at('morrisons', live(seen('tesco', 'Basmati Rice', 4.9))).price / at('morrisons').price).toBeLessThan(1.65) })
  it('leaves the butcher alone', () => {
    const lamb = find('lamb-mince')!, l = new Map([...readFound(lamb, [seen('asda', 'Halal Lamb Mince', 6.9, '500g')], { on: true, shops: ['asda'] })].map(([s, p]) => [`${s}:lamb-mince`, p]))
    expect(l.size).toBe(1)
    expect(packsAt(lamb, 'butcher', book({ live: l }))).toEqual(packsAt(lamb, 'butcher', book()))
  })
})

/** A pretend server, which has read these and answers however a test says. */
let read: Record<string, Found[]>
let asks: TodayAsk[]
let say: (a: TodayAsk) => Partial<TodayNews>
const server = async (_: string, o: RequestInit) => {
  const a = JSON.parse(String(o.body)) as TodayAsk
  asks.push(a)
  const now = Date.now(), rows = Object.entries(read).filter(([id]) => a.now?.includes(id)).map(([id, f]): TodayNews['rows'][number] => [id, Object.fromEntries(['tesco', 'asda', 'aldi'].map((s) => [s, now])), f.map((x) => ({ ...x, at: new Date(now).toISOString() }))])
  return new Response(JSON.stringify({ at: now, done: 9, of: 9, rows, ...say(a) }), { headers: { 'content-type': 'application/json' } })
}
const price = (key: string) => livePacks().get(key)?.packs[0]?.price

describe('keeping the household’s prices up to date', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: start }); read = {}; asks = []; say = () => ({})
    vi.stubGlobal('fetch', vi.fn(server))
    store.clear()
    setPrefs({ ready: true, shops: ['tesco', 'aldi'], halal: { on: true, shops: ['butcher', 'asda'] } })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('asks for the food the dinners need, with this week’s list first', async () => {
    const r = listOf(thisWeek())
    expect(r.items).toEqual([])
    store.set(mealKey(thisWeek(), '1'), { r: 'chicken-karahi' })
    const first = listOf(thisWeek()).items.filter((x) => x.status === 'buy').map((x) => x.ing.id)
    expect(first.length).toBeGreaterThan(5)
    await checkToday()
    expect(asks).toHaveLength(1)
    expect(asks[0]).toMatchObject({ since: 0, shops: ['tesco', 'aldi'], meat: ['butcher', 'asda'], halal: true })
    expect(asks[0].foods.slice(0, first.length).map((id) => id.replace('halal.', ''))).toEqual(first)
    expect(asks[0].foods).toContain('halal.chicken-breast')
    // A day's worth, so what's rare or usually in the cupboard has to be on a list.
    expect(asks[0].foods.length).toBeGreaterThan(80); expect(asks[0].foods.length).toBeLessThan(135)
    const rare = ['preserved-lemon', 'laksa-paste', 'sugar'].filter((id) => !first.includes(id))
    expect([rare.length, rare.filter((id) => asks[0].foods.includes(id))]).toEqual([3, []])
    expect(asks[0].now).toBeUndefined()
  })
  it('takes in prices at the household’s own shops', async () => {
    read = { rice: [seen('tesco', 'Basmati Rice', 1.8), seen('asda', 'Basmati Rice', 1.7)], 'halal.beef-mince': [seen('asda', 'Halal Beef Mince', 5.5, '500g'), seen('tesco', 'Halal Beef Mince', 5.9, '500g')] }
    await checkToday(); await readNow([find('rice')!, find('beef-mince')!])
    // They shop at Tesco and only trust Asda for meat.
    expect([price('tesco:rice'), price('asda:rice'), price('asda:beef-mince'), price('tesco:beef-mince')]).toEqual([1.8, undefined, 5.5, undefined])
    expect(Object.keys(rowOf(find('rice')!)!.read!)).toEqual(['tesco', 'aldi'])
  })
  it('asks again when the server says there’ll be more, and a few times a day anyway', async () => {
    const after = async (ms: number) => { vi.setSystemTime(start + ms); await checkToday(); return asks.length }
    say = () => ({ next: 2000 }); await checkToday(); await checkToday()
    expect(asks).toHaveLength(1)
    // Never more than once a minute.
    expect([await after(MINUTE / 2), await after(1.1 * MINUTE)]).toEqual([1, 2])
    expect(asks[1].since).toBe(start)
    say = () => ({ next: HOUR }); expect(await after(3 * MINUTE)).toBe(3)
    expect([await after(50 * MINUTE), heard(), await after(70 * MINUTE)]).toEqual([3, true, 4])
    say = () => ({ next: 20 * HOUR }); expect([await after(3 * HOUR), await after(8 * HOUR), await after(9.5 * HOUR)]).toEqual([5, 5, 6])
  })
  it('tells the server about a new plan straight away', async () => {
    await checkToday(); vi.setSystemTime(start + 2 * MINUTE); expect(heard()).toBe(true)
    // Nothing else needs this one's things often enough.
    store.set(mealKey(thisWeek(), '1'), { r: 'chicken-karahi' }); store.set(mealKey(thisWeek(), '2'), { r: 'beef-chilli' })
    const more = listOf(thisWeek()).items.filter((x) => x.status === 'buy').map((x) => x.ing.id)
    expect(heard()).toBe(false); await checkToday()
    expect([asks.length, heard(), more.every((id) => asks[1].foods.some((f) => f.replace('halal.', '') === id))]).toEqual([2, true, true])
    vi.setSystemTime(start + 4 * MINUTE); expect(heard()).toBe(true)
  })
  it('starts again when the household changes shops', async () => {
    await checkToday(); expect(moved()).toBe(false)
    setPrefs({ shops: ['tesco', 'asda'] }); expect(moved()).toBe(true)
    await checkToday()
    expect([asks.length, asks[1].since, asks[1].shops, moved()]).toEqual([2, 0, ['tesco', 'asda'], false])
  })
  it('leaves prices be while somebody’s shopping', async () => {
    store.set(`tick:${thisWeek()}:rice`, { q: 1, s: 'tesco', at: new Date(start - HOUR).toISOString() })
    await checkToday(); expect(asks).toHaveLength(0)
    vi.setSystemTime(start + 2 * HOUR); await checkToday(); expect(asks).toHaveLength(1)
  })
  it('reads a list a few at a time, and never twice', async () => {
    const some = ['onion', 'garlic', 'carrot', 'leek', 'potato', 'milk', 'butter', 'feta', 'halloumi', 'egg', 'spinach', 'kale', 'naan', 'pitta'].map((id) => find(id)!)
    await checkToday(); expect(some.every(wanting)).toBe(true)
    await readNow(some)
    expect(asks.slice(1).map((a) => a.now)).toEqual([some.slice(0, 12).map((i) => i.id), ['naan', 'pitta']])
    expect([some.some(wanting), looking()]).toEqual([false, null])
  })
  it('waits when the server’s been told to', async () => {
    await checkToday()
    let waits = 2; say = () => (waits-- > 0 ? { wait: 40_000 } : {})
    const all = readNow([find('naan')!])
    await vi.advanceTimersByTimeAsync(39_000); expect([asks.length, looking()]).toEqual([2, { done: 0, of: 1 }])
    await vi.advanceTimersByTimeAsync(50_000); await all
    expect([asks.length, looking()]).toEqual([4, null])
  })
  it('stops when that’s all for today, and says it’s coming', async () => {
    await checkToday(); say = () => ({ why: 'spent', done: 2 })
    const more = ['tofu', 'orzo', 'lime', 'lemon', 'mango', 'apple', 'orange', 'avocado', 'leek', 'kale', 'feta', 'egg', 'pitta'].map((id) => find(id)!), last = more.at(-1)!
    await readNow(more)
    expect([asks.length, today()?.why, wanting(last), coming(last)]).toEqual([2, 'spent', false, true])
    // When it isn't answering, there's no telling when it'll come.
    say = () => ({ why: 'trouble' }); await readNow([last]); expect(coming(last)).toBe(false)
  })
  it('reads things again after a couple of days', async () => {
    read = { rice: [seen('tesco', 'Basmati Rice', 1.8)] }
    await checkToday(); await readNow([find('rice')!])
    expect([stale(find('rice')!), stale(find('rice')!, READ_AGAIN.tapped)]).toEqual([[], []])
    vi.setSystemTime(start + 3 * DAY); expect([stale(find('rice')!), coming(find('rice')!)]).toEqual([['tesco', 'aldi'], false])
  })
  it('gets by without a server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })))
    await checkToday()
    expect([today()?.on, heard(), stale(find('rice')!), wanting(find('rice')!)]).toEqual([false, true, [], false])
  })
  it('keeps what it knew when the server’s in trouble', async () => {
    await checkToday(); vi.setSystemTime(start + 7 * HOUR); vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 500 }))); await checkToday()
    expect(today()).toMatchObject({ on: true, done: 9, of: 9, at: start, asked: start + 7 * HOUR })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') })); vi.setSystemTime(start + 14 * HOUR); await checkToday()
    expect([today()?.asked, looking()]).toEqual([start + 7 * HOUR, null])
  })
  it('keeps prices out of backups, and out of what comes back from one', async () => {
    read = { rice: [seen('tesco', 'Basmati Rice', 1.8)] }; await checkToday(); await readNow([find('rice')!])
    expect(Object.keys(store.dump()).filter((k) => /^live|^~/.test(k))).toEqual([])
    const cell = (v: unknown) => ({ v, t: 1 })
    await restoreBackup(new File([JSON.stringify({ app: 'whippit', cells: { 'live:rice': cell({ at: 1, found: [] }), 'fav:x': cell(true) } })], 'b.json'))
    expect([price('tesco:rice'), store.get('fav:x')]).toEqual([1.8, true])
  })
})

describe('searching a shop for other food', () => {
  /** What the shop has, by its number, and what's been typed. */
  let has: Record<string, Found[]>
  let typed: string[]
  let no: () => Partial<FindNews>
  const squash = (price: number, more: Partial<Found> = {}) => seen('tesco', 'Robinsons Orange Squash', price, '1 litre', more)
  const extra = () => listOf(thisWeek()).extras[0]
  const seenOf = (f: Found) => `${f.shop} ${f.url!.split('/').at(-1)}`
  beforeEach(async () => {
    vi.useFakeTimers({ now: start }); read = {}; asks = []; say = () => ({}); has = {}; typed = []; no = () => ({})
    vi.stubGlobal('fetch', vi.fn(async (url: string, o: RequestInit) => {
      if (!url.endsWith('api/find')) return server(url, o)
      const { shop, words } = JSON.parse(String(o.body)) as { shop: string; words: string }
      typed.push(`${words} at ${shop}`)
      return new Response(JSON.stringify({ at: Date.now(), found: (has[words] ?? []).map((f) => ({ ...f, at: new Date(Date.now()).toISOString() })), ...no() }), { headers: { 'content-type': 'application/json' } })
    }))
    store.clear()
    setPrefs({ ready: true, shops: ['tesco', 'lidl'], halal: { on: true, shops: ['butcher'] } })
    await checkToday()
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('writes a search the same way each time', () => { expect([searchWords('  Half-Fat  Crème Fraîche! '), searchWords('Ben & Jerry’s'), searchWords('Nescafé 200g'), searchWords('🧻'), searchWords('x'.repeat(200)).length]).toEqual(['half fat creme fraiche', "ben & jerry's", 'nescafe 200g', '', 80]) })
  it('is only for food', async () => {
    for (const n of ['Nappies', 'Bread']) addExtra({ name: n, shop: 'tesco', week: thisWeek(), seen: `tesco ${n}` })
    expect(toFollow(listOf(thisWeek())).map((p) => p.name)).toEqual(['Bread'])
    // Somebody searched for these when it wasn't.
    store.set('live:+tesco.nappies', { at: start, found: [seen('tesco', 'Size 4', 5, '40 pack')] }); store.set('live:+tesco.bread', { at: start, found: [seen('tesco', 'Toastie White', 0.75, '800g')] })
    expect(seenAt('tesco').map((f) => f.name)).toEqual(['Toastie White'])
  })
  it('is only for shops it can read', () => { expect([canAsk('tesco'), canAsk('lidl'), canAsk('butcher')]).toEqual([true, false, false]) })
  it('puts what it finds on the shop’s list, for the whole household', async () => {
    has = { 'orange squash': [squash(1.5)] }
    expect(await askShop('tesco', 'Orange  squash')).toBeNull()
    expect(seenAt('tesco').map((f) => [f.name, f.price])).toEqual([['Robinsons Orange Squash', 1.5]])
    expect([lastAsked('tesco', 'orange squash')?.found.length, store.get('live:+tesco.orange squash')]).toEqual([1, { at: start, found: [expect.objectContaining({ price: 1.5 })] }])
    vi.setSystemTime(start + 7 * HOUR); expect(lastAsked('tesco', 'orange squash')).toBeNull()
  })
  it('doesn’t take what somebody searched for as what a dinner needs', async () => {
    has = { rice: [seen('tesco', 'Basmati Rice', 1.8)] }; await askShop('tesco', 'rice')
    expect(price('tesco:rice')).toBeUndefined()
  })
  it('says when it can’t', async () => {
    no = () => ({ at: 0, why: 'spent' }); expect(await askShop('tesco', 'ice lollies')).toBe('spent')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') })); expect(await askShop('tesco', 'ice lollies')).toBe('trouble')
    expect(lastAsked('tesco', 'ice lollies')).toBeNull()
  })
  it('waits its turn when the minute’s full', async () => {
    let waits = 1; no = () => (waits-- > 0 ? { wait: 30_000 } : {}); has = { 'ice lollies': [seen('tesco', 'Ice Lollies', 2, '8 pack')] }
    const one = askShop('tesco', 'ice lollies'); await vi.advanceTimersByTimeAsync(31_000)
    expect([await one, typed.length, lastAsked('tesco', 'ice lollies')?.found.length]).toEqual([null, 2, 1])
  })
  it('only keeps so many', async () => {
    for (let n = 0; n < 45; n++) { vi.setSystemTime(start + n * MINUTE); await askShop('tesco', `thing ${n}`) }
    const kept = store.all<Row>('live').map(([id]) => id)
    expect([kept.length, kept.includes('+tesco.thing 44'), kept.includes('+tesco.thing 4')]).toEqual([40, true, false])
  })

  it('keeps up with the price of something they picked', async () => {
    has = { 'orange squash': [squash(1.5), seen('tesco', 'Orange Squash', 0.8, '500ml')], 'robinsons orange squash 1 litre': [squash(1.75), seen('tesco', 'Robinsons Lemon Squash', 1.7, '1 litre')] }
    await askShop('tesco', 'orange squash')
    addExtra({ name: 'Robinsons Orange Squash 1 litre', shop: 'tesco', week: thisWeek(), every: true, seen: seenOf(squash(1)) })
    expect([extra().price, toFollow(listOf(thisWeek()))]).toEqual([1.5, []])
    vi.setSystemTime(start + 3 * DAY)
    const due = toFollow(listOf(thisWeek())); expect(due).toHaveLength(1)
    await follow(due)
    expect([extra().price, extra().checked?.slice(0, 10), looking()]).toEqual([1.75, '2026-12-31', null])
    // Only the one they buy is kept.
    expect(store.get<Row>('live:+tesco.robinsons orange squash 1 litre')!.found).toHaveLength(1)
    expect(toFollow(listOf(thisWeek()))).toEqual([])
  })
  it('asks once in a while about something that’s gone, and keeps its last price', async () => {
    has = { squash: [squash(1.5, { name: 'Squash' })] }; await askShop('tesco', 'squash')
    addExtra({ name: 'Squash 1 litre', shop: 'tesco', week: thisWeek(), every: true, seen: seenOf(squash(1)) })
    vi.setSystemTime(start + 3 * DAY); await follow(toFollow(listOf(thisWeek())))
    expect([extra().price, typed.length, toFollow(listOf(thisWeek()))]).toEqual([1.5, 2, []])
  })
  it('keeps up with an exact product somebody chose for a dinner', async () => {
    const tilda = (p: number) => seen('tesco', 'Tilda Pure Basmati', p, '1kg'), name = 'Tilda Pure Basmati 1kg'
    has = { tilda: [tilda(4.5)], 'tilda pure basmati 1kg': [tilda(5)] }
    setPrefs({ shops: ['tesco'] }); await checkToday()
    store.set(mealKey(thisWeek(), '1'), { r: 'beef-chilli' })
    await askShop('tesco', 'tilda'); setProduct('tesco', 'rice', { name, size: 1000, seen: seenOf(tilda(1)) })
    const rice = () => listOf(thisWeek()).items.find((x) => x.ing.id === 'rice')!
    expect([rice().cost, toFollow(listOf(thisWeek()))]).toEqual([4.5, []])
    vi.setSystemTime(start + 3 * DAY); await follow(toFollow(listOf(thisWeek())))
    expect(rice().cost).toBe(5)
  })
  it('leaves a price somebody typed in alone', async () => {
    addExtra({ name: 'Squash', shop: 'tesco', week: thisWeek(), price: 2, seen: seenOf(squash(1)) })
    expect(toFollow(listOf(thisWeek()))).toEqual([])
  })
  it('stops at the first sign of trouble, and doesn’t go round and round', async () => {
    for (const n of ['One', 'Two']) addExtra({ name: n, shop: 'tesco', week: thisWeek(), seen: `tesco ${n}` })
    no = () => ({ at: 0, why: 'trouble' }); const due = toFollow(listOf(thisWeek())); expect(due).toHaveLength(2)
    await follow(due); expect([typed.length, toFollow(listOf(thisWeek())).length]).toEqual([1, 1])
  })
  it('knows a product by its number on either list', async () => {
    const daily = seen('tesco', 'Tesco Robinsons Orange Squash 1 litre', 1.4, '1 litre', { url: 'https://www.tesco.com/groceries/en-GB/products/254', day: true })
    has = { squash: [squash(1.5)] }; await askShop('tesco', 'squash')
    addExtra({ name: 'Squash', shop: 'tesco', week: thisWeek(), seen: seenOf(squash(1)) }); expect(extra().price).toBe(1.5)
    // Now the daily list has it as well, and that's the one that counts.
    store.set('~:day', { read: start, found: [daily] })
    expect([extra().price, deals().get('tesco 254')?.price, seenAt('tesco')]).toEqual([1.4, 1.4, [expect.objectContaining({ price: 1.4 })]])
  })
})
