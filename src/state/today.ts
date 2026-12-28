import { AT_ONCE, READ_AGAIN, reread, toRead, unread, type Row, type TodayAsk, type TodayNews } from '../lib/live.ts'
import { ingredientBy } from '../lib/data.ts'
import { isMeat, type ShopId } from '../lib/shops.ts'
import type { Ingredient } from '../lib/types.ts'
import { addWeeks } from '../lib/weeks.ts'
import { candidates, findIng, hidden, listOf, loved, thisWeek, type Tick } from './house.ts'
import { idOf, looking, plainId, rowOf, say } from './live.ts'
import { meatShops, prefs } from './prefs.ts'
import { memo, store } from './store.ts'

const MINUTE = 6e4
const HOUR = 60 * MINUTE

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
  why?: TodayNews['why']
}
export const today = () => store.get<Heard>('~:today')

const wants = (): Pick<TodayAsk, 'shops' | 'meat' | 'halal'> => ({ shops: prefs().shops, meat: meatShops(prefs()), halal: prefs().halal.on })
const who = memo(() => [prefs()], () => JSON.stringify(wants()))
/** The household's changed where it shops since the server last heard. */
export const moved = () => prefs().ready && today()?.for !== who()

/** Everything our dinners use: what's on this week's list and next week's, then whatever we spend the most on. */
export const foods = memo(() => [candidates(), listOf(thisWeek()), listOf(addWeeks(thisWeek(), 1)), loved(), hidden()], (): string[] => {
  const spend = new Map<Ingredient, number>()
  for (const { recipe: r } of candidates()) {
    if (hidden().has(r.id)) continue
    for (const l of r.lines) { const i = findIng(l.id); if (i?.packs.length && ingredientBy.has(i.id)) spend.set(i, (spend.get(i) ?? 0) + Math.max(0.4, i.packs[0].price) * (i.staple ? 0.5 : 1) * (loved().has(r.id) ? 4 : 1)) }
  }
  const listed = [thisWeek(), addWeeks(thisWeek(), 1)].flatMap((w) => listOf(w).items).filter((x) => x.status === 'buy' && !x.tick && spend.has(x.ing)).map((x) => x.ing)
  return [...new Set([...listed, ...[...spend].sort((a, b) => b[1] - a[1]).map(([i]) => i)])].map(idOf)
})

/** Somebody's ticked something in the last couple of hours. New prices can wait, so nothing moves to another shop while they're halfway round. */
export const outShopping = () => { const since = new Date(Date.now() - 2 * HOUR).toISOString(); return store.all<Tick>('tick').some(([, t]) => t.at > since) }

/** Adds newer prices to what we know. */
function take({ rows, more: _, wait: __, ...news }: TodayNews, asked: string) {
  const { shops, meat } = JSON.parse(asked) as ReturnType<typeof wants>
  store.write(Object.fromEntries(rows.flatMap(([id, read, found]) => {
    const i = ingredientBy.get(plainId(id)), ours = i ? toRead(isMeat(i) ? meat : shops) : []
    const row = reread(store.get<Row>(`live:${id}`) ?? { at: 0, found: [] }, { found: found.filter((f) => ours.includes(f.shop)), read: Object.fromEntries(Object.entries(read).filter(([s]) => ours.includes(s as ShopId))) })
    return row ? [[`live:${id}`, row]] : []
  })))
  store.set('~:today', { ...news, on: true, asked: Date.now(), for: asked } satisfies Heard)
}

/** Tells the server what our dinners use, and takes in whatever it's read since last time. */
async function tell(now: string[] = [], tapped = false): Promise<TodayNews | null> {
  const asked = who()
  let wait: number | undefined
  for (let first = true; ; first = false) {
    const last = today(), since = last?.for === asked ? last.at : 0
    const res = await fetch(`${import.meta.env.BASE_URL}api/today`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...wants(), since, foods: foods(), ...(first && now.length ? { now, tapped } : {}) } satisfies TodayAsk) })
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) {
      // A copy of the app with no server behind it answers with a page, or nothing. Any other trouble will pass.
      const none = res.ok || res.status === 404 || res.status === 405
      store.set('~:today', { ...(none || !last ? { on: false, done: 0, of: 0 } : last), at: since, asked: Date.now(), for: asked } satisfies Heard)
      return null
    }
    const news = (await res.json()) as TodayNews
    take(news, asked)
    if (first) wait = news.wait
    if (!news.more) return { ...news, wait }
  }
}

/** Whether we've heard lately enough: every few minutes while the server's on its first time round, and then a few times a day. */
export function heard(): boolean {
  const t = today()
  return !!t && !moved() && t.asked > Date.now() - (t.on && t.done < t.of && !t.why ? 5 * MINUTE : 6 * HOUR)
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
    for (let n = 0; n < ids.length; n += AT_ONCE) {
      const some = ids.slice(n, n + AT_ONCE)
      some.forEach((id) => tried.add(id))
      let news = await tell(some, tapped)
      while (news?.wait) { await new Promise((r) => setTimeout(r, Math.max(300, news!.wait!))); news = await tell(some, tapped) }
      if (!news || news.why) break
      say({ done: Math.min(ids.length, n + AT_ONCE), of: ids.length })
    }
  } catch { /* Lost signal part way. What came back is kept. */ }
  say(null)
}
