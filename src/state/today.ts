import { notFood } from '../lib/food.ts'
import { LIST_AT_ONCE, PAL, READ_AGAIN, reread, searchWords, seenId, TOO_OLD, toRead, unread, type FindNews, type Row, type TodayAsk, type TodayNews } from '../lib/live.ts'
import { ingredientBy } from '../lib/data.ts'
import { isMeat, type ShopId } from '../lib/shops.ts'
import type { Ingredient } from '../lib/types.ts'
import { addWeeks } from '../lib/weeks.ts'
import { book, findIng, hidden, listOf, loved, suited, thisWeek, type List, type Tick } from './house.ts'
import { deals, idOf, looking, plainId, rowOf, say } from './live.ts'
import { meatShops, prefs } from './prefs.ts'
import { memo, store } from './store.ts'

const MINUTE = 6e4
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const pause = (ms: number) => new Promise((r) => setTimeout(r, Math.max(300, ms)))

/** What this device last heard about today's prices. */
interface Heard {
  /** Whether there's a server reading them. */
  on: boolean
  /** When we asked, and the last thing we heard by the server's clock. */
  asked: number
  at: number
  /** The shops it was for. */
  for: string
  done: number
  of: number
  next?: number
  why?: TodayNews['why']
  /** The food we told it about. */
  told?: string[]
}
/** Something has to be in this many dinners for its price to be worth keeping up with all the time. */
const OFTEN = 5
export const today = () => store.get<Heard>('~:today')

const wants = (): Pick<TodayAsk, 'shops' | 'meat' | 'halal'> => ({ shops: prefs().shops, meat: meatShops(prefs()), halal: prefs().halal.on })
const who = memo(() => [prefs()], () => JSON.stringify(wants()))
/** The household's changed where it shops since the server last heard. */
export const moved = () => prefs().ready && today()?.for !== who()

/**
 * The food our dinners need: what's on this week's list and next week's, then what they use the most, dearest first. Rarer
 * things, and ones that are usually in the cupboard, can wait until they're on a list.
 */
export const foods = memo(() => [suited(), listOf(thisWeek()), listOf(addWeeks(thisWeek(), 1)), loved(), hidden()], (): string[] => {
  const spend = new Map<Ingredient, number>(), uses = new Map<Ingredient, number>()
  for (const r of suited()) {
    if (hidden().has(r.id)) continue
    const times = loved().has(r.id) ? OFTEN : 1
    for (const l of r.lines) { const i = findIng(l.id); if (i?.packs.length && ingredientBy.has(i.id)) { uses.set(i, (uses.get(i) ?? 0) + times); spend.set(i, (spend.get(i) ?? 0) + Math.max(0.4, i.packs[0].price) * times) } }
  }
  const listed = [thisWeek(), addWeeks(thisWeek(), 1)].flatMap((w) => listOf(w).items).filter((x) => x.status === 'buy' && !x.tick && spend.has(x.ing)).map((x) => x.ing)
  const often = [...spend].filter(([i]) => !i.staple && uses.get(i)! >= OFTEN).sort((a, b) => b[1] - a[1]).map(([i]) => i)
  return [...new Set([...listed, ...often])].map(idOf)
})

/** Somebody's ticked something in the last couple of hours. New prices can wait, so nothing moves to another shop while they're halfway round. */
export const outShopping = () => { const since = new Date(Date.now() - 2 * HOUR).toISOString(); return store.all<Tick>('tick').some(([, t]) => t.at > since) }

/** Adds newer prices to what we know. */
function take({ rows, more: _, wait: __, ...news }: TodayNews, asked: string, told: string[]) {
  const { shops, meat } = JSON.parse(asked) as ReturnType<typeof wants>
  store.write(Object.fromEntries(rows.flatMap(([id, read, found]) => {
    const i = ingredientBy.get(plainId(id)), ours = i ? toRead(isMeat(i) ? meat : shops) : []
    const row = reread(store.get<Row>(`live:${id}`) ?? { at: 0, found: [] }, { found: found.filter((f) => ours.includes(f.shop)), read: Object.fromEntries(Object.entries(read).filter(([s]) => ours.includes(s as ShopId))) })
    return row ? [[`live:${id}`, row]] : []
  })))
  store.set('~:today', { ...news, on: true, asked: Date.now(), for: asked, told } satisfies Heard)
}

/** Tells the server what our dinners need, and takes in whatever it's read since last time. */
async function tell(now: string[] = [], tapped = false): Promise<TodayNews | null> {
  const asked = who(), told = foods()
  let wait: number | undefined
  for (let first = true; ; first = false) {
    const last = today(), since = last?.for === asked ? last.at : 0
    const res = await fetch(`${import.meta.env.BASE_URL}api/today`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...wants(), since, foods: told, ...(first && now.length ? { now, tapped } : {}) } satisfies TodayAsk) })
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) {
      // A copy of the app with no server behind it answers with a page, or nothing. Any other trouble will pass.
      const none = res.ok || res.status === 404 || res.status === 405
      store.set('~:today', { ...(none || !last ? { on: false, done: 0, of: 0 } : last), at: since, asked: Date.now(), for: asked } satisfies Heard)
      return null
    }
    const news = (await res.json()) as TodayNews
    take(news, asked, told)
    if (first) wait = news.wait
    if (!news.more) return { ...news, wait }
  }
}

/** Whether we've heard lately enough. The server says when it'll have something new, which is every minute or so the first time round, and it's worth asking a few times a day anyway. It needs telling when we plan something new, too. */
export function heard(): boolean {
  const t = today(), ago = Date.now() - (t?.asked ?? 0)
  if (!t || moved()) return false
  return ago < MINUTE || (ago < Math.min(6 * HOUR, (t.next ?? DAY) + MINUTE / 3) && !(t.on && foods().some((id) => !t.told?.includes(id))))
}
let telling = false
/** Fetches new prices, if it's time to. */
export async function checkToday() {
  if (telling || looking() || !prefs().ready || !prefs().shops.length || heard() || navigator.onLine === false || outShopping()) return
  telling = true
  try { await tell() } catch { /* No signal. We'll ask another time. */ }
  telling = false
}

/** Shops whose price for this is more than a couple of days old, or was never read. */
export const stale = (i: Ingredient, days = READ_AGAIN.list): ShopId[] => (today()?.on && i.packs.length && ingredientBy.has(i.id) ? unread(rowOf(i), toRead(isMeat(i) ? meatShops(prefs()) : prefs().shops), days) : [])

/** What's been read since the app was opened. A list never asks for the same thing twice. */
const tried = new Set<string>()
/** Whether a list should have this read again. */
export const wanting = (i: Ingredient) => !today()?.why && !tried.has(idOf(i)) && stale(i).length > 0
/** The server hasn't got round to this yet, so there's no need to spend a lookup on it. */
export const coming = (i: Ingredient) => today()?.why !== 'trouble' && stale(i, READ_AGAIN.rest).length > 0

/** Has the server read these straight away, a few at a time. */
export async function readNow(things: Ingredient[], tapped = false): Promise<void> {
  const ids = [...new Set(things.map(idOf))]
  if (looking() || !ids.length || navigator.onLine === false) return
  say({ done: 0, of: ids.length })
  try {
    for (let n = 0; n < ids.length; n += LIST_AT_ONCE) {
      const some = ids.slice(n, n + LIST_AT_ONCE)
      some.forEach((id) => tried.add(id))
      let news = await tell(some, tapped)
      while (news?.wait) { await pause(news.wait); news = await tell(some, tapped) }
      if (!news || news.why) break
      say({ done: Math.min(ids.length, n + LIST_AT_ONCE), of: ids.length })
    }
  } catch { /* Lost signal part way. What came back is kept. */ }
  say(null)
}

// ---- Things people search for, and products they've picked ----

/** Most searches to keep. */
const KEPT = 40
/** Searches are kept beside everything else that's been checked, so the whole household has them. */
const searchKey = (shop: ShopId, q: string) => `live:+${shop}.${searchWords(q)}`
/** Whether we can find out what this shop has today. */
export const canAsk = (shop: ShopId) => !!today()?.on && PAL.shops.includes(shop)
/** What a search found, if somebody's done it in the last few hours. */
export const lastAsked = (shop: ShopId, q: string) => { const r = store.get<Row>(searchKey(shop, q)); return r && r.at > Date.now() - READ_AGAIN.tapped * DAY ? r : null }

/** Finds what a shop has that fits these words, at today's prices. Says why, if it can't. */
export async function askShop(shop: ShopId, q: string, /** The one product it's for. */ only?: string): Promise<TodayNews['why'] | null> {
  try {
    for (let n = 0; n < 3; n++) {
      const res = await fetch(`${import.meta.env.BASE_URL}api/find`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shop, words: searchWords(q) }) })
      if (!res.ok || !res.headers.get('content-type')?.includes('json')) return 'trouble'
      const { at, found, why, wait } = (await res.json()) as FindNews
      if (wait) { await pause(wait); continue }
      if (why) return why
      const key = searchKey(shop, q), others = store.all<Row>('live').filter(([id]) => id.startsWith('+') && `live:${id}` !== key).sort((a, b) => b[1].at - a[1].at)
      const gone = others.filter(([, r], k) => k >= KEPT - 1 || r.at < Date.now() - TOO_OLD * DAY)
      store.write({ ...Object.fromEntries(gone.map(([id]) => [`live:${id}`, null])), [key]: { at, found: only ? found.filter((f) => seenId(f) === only) : found } satisfies Row })
      return null
    }
  } catch { /* No signal. */ }
  return 'trouble'
}

/** A product somebody picked, and the shop it's at. */
interface Picked { shop: ShopId; name: string; seen: string }
/** The food on a list that somebody picked themselves, where the price is more than a couple of days old. The rest of the list doesn't cover those. */
export function toFollow(list: List): Picked[] {
  if (today()?.why) return []
  const old = Date.now() - READ_AGAIN.list * DAY
  const picked = [
    ...list.items.flatMap((x): Picked[] => { const p = x.status === 'buy' && !x.tick && x.shop ? book().products.get(`${x.shop}:${x.ing.id}`) : undefined; return p?.seen && p.price == null ? [{ shop: x.shop!, name: p.name, seen: p.seen }] : [] }),
    ...list.extras.flatMap((e): Picked[] => (e.seen && !e.tick && (e.checked || !e.price) ? [{ shop: e.seen.split(' ')[0] as ShopId, name: e.name, seen: e.seen }] : [])),
  ]
  return picked.filter((p) => !notFood(p.name)).filter((p) => { const key = searchKey(p.shop, p.name); return canAsk(p.shop) && !tried.has(key) && !(Date.parse(deals().get(p.seen)?.at ?? '') > old) && !((store.get<Row>(key)?.at ?? 0) > old) })
}
/** Brings their prices up to date. */
export async function follow(picked: Picked[]): Promise<void> {
  if (looking() || !picked.length || navigator.onLine === false) return
  for (let n = 0; n < picked.length; n++) {
    const { shop, name, seen } = picked[n]
    say({ done: n, of: picked.length })
    tried.add(searchKey(shop, name))
    if (await askShop(shop, name, seen)) break
  }
  say(null)
}
