import { useSyncExternalStore } from 'react'
import { AT_ONCE, codeId, dealOf, lookAgain, mix, readFound, TOO_OLD, trim, type DayList, type Deal, type Found, type LivePacks, type PriceNews } from '../lib/live.ts'
import { nearFor } from '../lib/match.ts'
import type { Sighting } from '../lib/deals.ts'
import { ingredientBy } from '../lib/data.ts'
import { isMeat, type ShopId } from '../lib/shops.ts'
import { isoDay } from '../lib/weeks.ts'
import type { Ingredient } from '../lib/types.ts'
import { memo, memoBy, store } from './store.ts'
import { prefs } from './prefs.ts'

const DAY = 864e5
/** What's been seen for one thing, and when it was last looked up. It's shared with the household, so every phone works out the same list. */
interface Row { at: number; found: Found[] }
/** How this device last found the price service. */
interface Service extends Omit<PriceNews, 'prices'> { at: number }

const plainId = (id: string) => id.replace(/^halal\./, '')
const idOf = (i: Ingredient) => (prefs().halal.on && isMeat(i) ? `halal.${i.id}` : i.id)
export const rowOf = (i: Ingredient) => store.get<Row>(`live:${idOf(i)}`)
export const service = (): Service | undefined => store.get<Service>('~:live')

/** Everything looked up so far, as packs with prices, under "tesco:rice". */
export const livePacks = memo(() => [store.rev('live'), prefs().halal, prefs().cards, isoDay(new Date())], (): Map<string, LivePacks> => {
  const m = new Map<string, LivePacks>()
  const old = new Date(Date.now() - TOO_OLD * DAY).toISOString()
  for (const [id, row] of store.all<Row>('live')) {
    const i = ingredientBy.get(plainId(id))
    if (i && idOf(i) === id) for (const [shop, packs] of readFound(i, row.found.filter((f) => f.at > old), prefs().halal, prefs().cards)) m.set(`${shop}:${i.id}`, packs)
  }
  return m
})

/** Every product with a checked price, whatever it's for: what's been looked up, and the daily list this device read. */
const sightings = memo(() => [store.rev('live'), store.get('~:day'), isoDay(new Date())], (): Sighting[] => {
  const old = new Date(Date.now() - TOO_OLD * DAY).toISOString()
  const looked = store.all<Row>('live').flatMap(([id, r]): Sighting[] => { const i = ingredientBy.get(plainId(id)); return r.found.map((f) => ({ ...f, aisle: i && nearFor(i)[0] })) })
  return mix(store.get<DayList>('~:day')?.found ?? [], looked).filter((f) => f.at > old)
})
/** What a shop sells that we've a checked price for. */
export const seenAt = memoBy((shop) => [sightings(), shop], (shop) => sightings().filter((f) => f.shop === shop))
/** What each of them would cost us, by which product it is and by barcode. */
export const deals = memo(() => [sightings(), prefs().cards, isoDay(new Date())], (): Map<string, Deal> => {
  const by = new Map<string, Deal>()
  for (const f of sightings()) { const d = dealOf(f, prefs().cards); by.set(d.id, d); if (f.code) by.set(codeId(f.shop, f.code), d) }
  return by
})

/** Where we'd buy this that the price service knows about. Halal meat is only from shops trusted for it. */
const askable = (i: Ingredient): ShopId[] => { const p = prefs(); const known = service()?.from?.shops ?? []; return (isMeat(i) && p.halal.on ? p.halal.shops : p.shops).filter((s) => known.includes(s)) }
/** Things looking up would help with. */
export const canLook = (i: Ingredient) => i.packs.length > 0 && ingredientBy.has(i.id) && askable(i).length > 0
/** Whether one of our shops has no price for it, or an old one, and it hasn't been looked up lately. */
function due(i: Ingredient, days: number): boolean {
  const since = Date.now() - days * DAY
  return (rowOf(i)?.at ?? 0) < since && askable(i).some((s) => { const l = livePacks().get(`${s}:${i.id}`); return !l?.packs.length || Date.parse(l.at) < since })
}

let busy: { done: number; of: number } | null = null
const subs = new Set<() => void>()
const say = (b: typeof busy) => { busy = b; subs.forEach((f) => f()) }
export const useLooking = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => busy)

async function ask(look?: string[]): Promise<PriceNews | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}api/prices`, look ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ look }) } : {})
  // A copy of the app with no server behind it answers with a page, or nothing.
  if (!res.headers.get('content-type')?.includes('json')) return { on: false, prices: [] }
  return res.ok ? ((await res.json()) as PriceNews) : null
}

function take(news: PriceNews) {
  const { prices, ...rest } = news
  store.set('~:live', { ...rest, at: Date.now() } satisfies Service)
  store.write(Object.fromEntries(prices.flatMap(([id, at, found]) => { const i = ingredientBy.get(plainId(id)), old = store.get<Row>(`live:${id}`); return i && at > (old?.at ?? 0) ? [[`live:${id}`, { at, found: mix((old?.found ?? []).filter((f) => f.day), trim(i, found)) } satisfies Row]] : [] })))
}

const facts = (found: Found[]) => found.filter((f) => f.day).map((f) => `${f.shop} ${f.name} ${f.price} ${f.offer ?? ''} ${f.multi ? `${f.multi.n} ${f.multi.price}` : ''} ${f.until ?? ''}`).sort().join()
/** Adds the daily list to what we know. Only changes are written, or a new date every few days, so phones aren't forever sending each other the same prices. */
function takeDay(list: DayList) {
  if (list.found.length) store.set('~:day', list)
  const old = new Date(Date.now() - 10 * DAY).toISOString(), stale = new Date(Date.now() - 3 * DAY).toISOString()
  store.write(Object.fromEntries([...ingredientBy.values()].flatMap((i) => {
    // None of the meat on it is halal.
    const seen = i.packs.length && !(isMeat(i) && prefs().halal.on) ? trim(i, list.found) : []
    if (!seen.length) return []
    const row = store.get<Row>(`live:${i.id}`) ?? { at: 0, found: [] }
    const found = mix(row.found.filter((f) => !f.day || f.at > old), seen)
    return facts(found) === facts(row.found) && row.found.some((f) => f.day && f.at > stale) ? [] : [[`live:${i.id}`, { at: row.at, found } satisfies Row]]
  })))
}

/** When the newest prices from the daily list were read, if we have any. */
export const dayRead = memo(() => [store.rev('live')], (): string => store.all<Row>('live').reduce((last, [, r]) => r.found.reduce((l, f) => (f.day && f.at > l ? f.at : l), last), ''))

/** Reads the free daily list of everyday things, a couple of times a day at most. */
export async function checkDaily() {
  if ((store.get<number>('~:daily') ?? 0) > Date.now() - DAY / 2 || navigator.onLine === false) return
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}api/daily.json`)
    if (res.ok && res.headers.get('content-type')?.includes('json')) takeDay((await res.json()) as DayList)
    // A copy with no server won't have it, and there's no point asking every time it's opened.
    if (res.ok || res.status === 404) store.set('~:daily', Date.now())
  } catch { /* No signal. We'll ask another time. */ }
}

/** Finds out whether prices can be looked up. Once a day is plenty. */
export async function checkService() {
  if ((service()?.at ?? 0) > Date.now() - DAY / 2 || navigator.onLine === false) return
  try { const news = await ask(); if (news) take(news) } catch { /* No signal. We'll ask another time. */ }
}

/** Looks up prices, in the order given, until everything's up to date or the free lookups run out. */
export async function lookUp(things: Ingredient[], now = false): Promise<void> {
  const s = service()
  if (busy || !s?.on || navigator.onLine === false) return
  const days = lookAgain(s.left ?? 0, s.of ?? 1)
  const ids = things.filter((i) => canLook(i) && (now || due(i, days))).map(idOf)
  if (!ids.length) return
  say({ done: 0, of: ids.length })
  try {
    for (let n = 0; n < ids.length; n += AT_ONCE) {
      const news = await ask(ids.slice(n, n + AT_ONCE))
      if (!news) break
      take(news)
      if (!news.on || news.why || !news.left) break
      say({ done: Math.min(ids.length, n + AT_ONCE), of: ids.length })
    }
  } catch { /* Lost signal part way. What came back is kept. */ }
  say(null)
}
