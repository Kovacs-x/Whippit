import { useSyncExternalStore } from 'react'
import { AT_ONCE, lookAgain, readFound, TOO_OLD, trim, type Found, type LivePacks, type PriceNews } from '../lib/live.ts'
import { ingredientBy } from '../lib/data.ts'
import { isMeat, shopBy } from '../lib/shops.ts'
import type { Ingredient } from '../lib/types.ts'
import { memo, store } from './store.ts'
import { prefs } from './prefs.ts'

const DAY = 864e5
/** What was found for one thing. It's shared with the household, so every phone works out the same list. */
interface Row { at: number; found: Found[] }
/** How this device last found the price service. */
interface Service extends Omit<PriceNews, 'prices'> { at: number }

const plainId = (id: string) => id.replace(/^halal\./, '')
const idOf = (i: Ingredient) => (prefs().halal.on && isMeat(i) ? `halal.${i.id}` : i.id)
export const rowOf = (i: Ingredient) => store.get<Row>(`live:${idOf(i)}`)
export const service = (): Service | undefined => store.get<Service>('~:live')

/** Everything looked up so far, as packs with prices, under "tesco:rice". */
export const livePacks = memo(() => [store.rev('live'), prefs().halal], (): Map<string, LivePacks> => {
  const m = new Map<string, LivePacks>()
  const old = new Date(Date.now() - TOO_OLD * DAY).toISOString()
  for (const [id, row] of store.all<Row>('live')) {
    const i = ingredientBy.get(plainId(id))
    if (i && idOf(i) === id) for (const [shop, packs] of readFound(i, row.found.filter((f) => f.at > old), prefs().halal)) m.set(`${shop}:${i.id}`, packs)
  }
  return m
})

/** Things an online price would help with. Meat only when a supermarket on the list is trusted for halal. */
export const canLook = (i: Ingredient) => i.packs.length > 0 && ingredientBy.has(i.id) && !(isMeat(i) && prefs().halal.on && prefs().halal.shops.every((s) => shopBy[s]?.meatOnly))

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
  store.write(Object.fromEntries(prices.flatMap(([id, at, found]) => { const i = ingredientBy.get(plainId(id)); return i && at > (store.get<Row>(`live:${id}`)?.at ?? 0) ? [[`live:${id}`, { at, found: trim(i, found) } satisfies Row]] : [] })))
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
  const due = things.filter((i) => canLook(i) && (now || (rowOf(i)?.at ?? 0) < Date.now() - days * DAY))
  if (!due.length) return
  say({ done: 0, of: due.length })
  try {
    for (let n = 0; n < due.length; n += AT_ONCE) {
      const news = await ask(due.slice(n, n + AT_ONCE).map(idOf))
      if (!news) break
      take(news)
      if (!news.on || news.why || !news.left) break
      say({ done: Math.min(due.length, n + AT_ONCE), of: due.length })
    }
  } catch { /* Lost signal part way. What came back is kept. */ }
  say(null)
}
