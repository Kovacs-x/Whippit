import { useSyncExternalStore } from 'react'
import { AGAIN, answer, askedFor, askFor, AT_ONCE, codeId, dealOf, distinct, lookAgain, mix, readFound, seenId, thing, TOO_OLD, trim, type DayList, type Deal, type Found, type LivePacks, type PriceNews, type Row } from '../lib/live.ts'
import { notFood } from '../lib/food.ts'
import { nearFor } from '../lib/match.ts'
import type { Sighting } from '../lib/deals.ts'
import { ingredientBy } from '../lib/data.ts'
import type { Lookup } from '../lib/prices.ts'
import { isMeat, type ShopId } from '../lib/shops.ts'
import { isoDay } from '../lib/weeks.ts'
import type { Ingredient } from '../lib/types.ts'
import { memo, memoBy, store } from './store.ts'
import { prefs } from './prefs.ts'

const DAY = 864e5
/** How this device last found the price service. */
interface Service extends Omit<PriceNews, 'prices'> { at: number }

export const plainId = (id: string) => id.replace(/^halal\./, '')
/** What its prices are kept under. */
export const idOf = (i: Ingredient) => (prefs().halal.on && isMeat(i) ? `halal.${i.id}` : i.id)
export const rowOf = (i: Ingredient) => store.get<Row>(`live:${idOf(i)}`)
export const service = (): Service | undefined => store.get<Service>('~:live')

/** Each row's packs, kept until the row changes, so one new price doesn't mean working out all the others again. */
const worked = memo(() => [prefs().halal, prefs().cards, isoDay(new Date())], () => new WeakMap<Row, Map<ShopId, LivePacks>>())
/** Everything looked up so far, as packs with prices, under "tesco:rice". Each thing's only worked out when it's wanted, so the app opens just as fast with prices for everything. */
export const livePacks = memo(() => [store.rev('live'), worked()], (): Lookup<LivePacks> => {
  const by = new Map<string, Map<ShopId, LivePacks> | undefined>(), done = worked()
  const old = new Date(Date.now() - TOO_OLD * DAY).toISOString()
  const find = (id: string) => {
    const i = ingredientBy.get(id), row = i && rowOf(i)
    let at = row && done.get(row)
    if (i && row && !at) done.set(row, (at = readFound(i, distinct(row.found.filter((f) => f.at > old)), prefs().halal, prefs().cards)))
    by.set(id, at)
    return at
  }
  return { get(key) { const n = key.indexOf(':'), id = key.slice(n + 1); return (by.has(id) ? by.get(id) : find(id))?.get(key.slice(0, n) as ShopId) } }
})

/** All food with a checked price, whatever it's for: what's been looked up, searched for, and on the daily list this device read. */
const sighted = memo(() => [store.rev('live'), store.get('~:day'), isoDay(new Date())], (): Sighting[] => {
  const old = new Date(Date.now() - TOO_OLD * DAY).toISOString()
  const looked = store.all<Row>('live').filter(([id]) => !(id.startsWith('+') && notFood(id.slice(id.indexOf('.') + 1)))).flatMap(([id, r]): Sighting[] => { const i = ingredientBy.get(plainId(id)); return r.found.map((f) => ({ ...f, aisle: i && nearFor(i)[0] })) })
  return mix(store.get<DayList>('~:day')?.found ?? [], looked).filter((f) => f.at > old)
})
const sightings = memo(() => [sighted()], () => distinct(sighted()))
/** What a shop sells that we've a checked price for. */
export const seenAt = memoBy((shop) => [sightings(), shop], (shop) => sightings().filter((f) => f.shop === shop))
/** What each of them would cost us, by which product it is and by barcode. */
export const deals = memo(() => [sightings(), prefs().cards, isoDay(new Date())], (): Map<string, Deal> => {
  const by = new Map<string, Deal>(), best = new Map(sightings().map((f) => [thing(f), dealOf(f, prefs().cards)]))
  // The same product goes by another number on another list. Whichever one somebody picked, they get its newest price.
  for (const f of sighted()) { const d = best.get(thing(f))!; by.set(seenId(f), d); if (f.code) by.set(codeId(f.shop, f.code), d) }
  return by
})

/** Where we'd buy this that the price service knows about. Halal meat is only from shops trusted for it. */
const askable = (i: Ingredient): ShopId[] => { const p = prefs(); const known = service()?.from?.shops ?? []; return (isMeat(i) && p.halal.on ? p.halal.shops : p.shops).filter((s) => known.includes(s)) }
/** Things looking up would help with. */
export const canLook = (i: Ingredient) => i.packs.length > 0 && ingredientBy.has(i.id) && askable(i).length > 0
/** Whether a shop hasn't been asked about it lately. */
const quiet = (i: Ingredient, shop: ShopId, days: number) => (rowOf(i)?.asked?.[shop] ?? 0) < Date.now() - days * DAY
/** Whether we're still guessing what it costs at this shop, or going by an old price, and asking might help. */
export function guessing(i: Ingredient, shop: ShopId): boolean {
  const days = lookAgain(service()?.left ?? 0, service()?.of ?? 1), l = livePacks().get(`${shop}:${i.id}`)
  return askable(i).includes(shop) && quiet(i, shop, days) && (!l?.packs.length || Date.parse(l.at) < Date.now() - days * DAY)
}
/** Which of our shops it's worth somebody tapping to ask. */
export const toAsk = (i: Ingredient) => askable(i).filter((s) => quiet(i, s, AGAIN))

let busy: { done: number; of: number } | null = null
const subs = new Set<() => void>()
/** Shows how far along a check is, or that it's finished. */
export const say = (b: typeof busy) => { busy = b; subs.forEach((f) => f()) }
export const looking = () => busy
export const useLooking = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => busy)

async function ask(look?: string[], now = false): Promise<PriceNews | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}api/prices`, look ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ look, ...(now ? { now } : {}) }) } : {})
  // A copy of the app with no server behind it answers with a page, or nothing.
  if (!res.headers.get('content-type')?.includes('json')) return { on: false, prices: [] }
  return res.ok ? ((await res.json()) as PriceNews) : null
}

function take(news: PriceNews) {
  const { prices, ...rest } = news
  store.set('~:live', { ...rest, at: Date.now() } satisfies Service)
  const rows = new Map<string, Row>()
  for (const [key, at, all] of prices) {
    const { id, shop } = askedFor(key), i = ingredientBy.get(plainId(id))
    const row = i && answer(rows.get(id) ?? store.get<Row>(`live:${id}`) ?? { at: 0, found: [] }, shop ? [shop] : rest.from?.shops ?? [], at, trim(i, all))
    if (row) rows.set(id, row)
  }
  store.write(Object.fromEntries([...rows].map(([id, r]) => [`live:${id}`, r])))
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
    return facts(found) === facts(row.found) && row.found.some((f) => f.day && f.at > stale) ? [] : [[`live:${i.id}`, { ...row, found } satisfies Row]]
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

/** One look round every shop costs the same as asking one, so past this many it's the better buy. */
const TOGETHER = 3
/** What's been asked since the app was opened. A list never asks for the same thing twice. */
const tried = new Set<string>()

/** Looks up things at the shops given, in that order, until it's done or the free lookups run out. */
export async function lookUp(asks: [Ingredient, ShopId[]][], tapped = false): Promise<void> {
  const s = service()
  if (busy || !s?.on || navigator.onLine === false) return
  const keys = asks.flatMap(([i, shops]) => (shops.length > TOGETHER ? [askFor(idOf(i))] : shops.map((x) => askFor(idOf(i), x)))).filter((k) => tapped || !tried.has(k))
  if (!keys.length) return
  say({ done: 0, of: keys.length })
  try {
    for (let n = 0; n < keys.length; n += AT_ONCE) {
      const some = keys.slice(n, n + AT_ONCE)
      some.forEach((k) => tried.add(k))
      const news = await ask(some, tapped)
      if (!news) break
      take(news)
      if (!news.on || news.why || !news.left) break
      say({ done: Math.min(keys.length, n + AT_ONCE), of: keys.length })
    }
  } catch { /* Lost signal part way. What came back is kept. */ }
  say(null)
}
