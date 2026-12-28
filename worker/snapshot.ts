import { notFood } from '../src/lib/food.ts'
import { distinct, LIST_AT_ONCE, mix, PAL, READ_AGAIN, readFound, reread, searchWords, sift, TOO_OLD, toRead, trim, unread, type Found, type Row, type Times, type TodayAsk } from '../src/lib/live.ts'
import { wordsFor } from '../src/lib/match.ts'
import { isMeat, SHOPS, type ShopId } from '../src/lib/shops.ts'
import type { Env } from './index.ts'
import { foodOf } from './foods.ts'
import { askPal, Refused } from './sources.ts'

const MINUTE = 6e4
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** Questions a day, out of the 150 MyGroceryPal allows. The server only uses some by itself: most of them the first time round, and a few a day once everything's been read. */
const A_DAY = 140
const FIRST = 120
const AFTER = 40
/** Searches a day for what people type in, at one or two questions each, so there are always some left for the dinners. */
const SEARCHES = 25
/** An answer this long has more behind it. A page is 20, less any with no price we can use. */
const FULL = 16
/** It allows 60 a minute. A search goes first, then a list somebody's just opened, and the server fits in what it's reading by itself around those. */
const SEARCH = 58
const LIST = 54
const QUIET = 30
/** How many things to read in one sitting, and how long to leave it before the next. */
const SITTING = 10
const PAUSE = MINUTE / 2
/** About as much as a phone should be sent in one go. */
const HELPING = 300_000
/** Nobody's opened the app for this long, so there's no point reading prices for it. */
const GONE = 8 * DAY

type Wants = Pick<TodayAsk, 'shops' | 'meat' | 'halal' | 'foods'>
/** Shops that had nothing the first time, or only something close, and are worth asking another way. */
interface Gap { shops: ShopId[]; /** Nobody had it. */ none: boolean; /** It's on somebody's list. */ listed: boolean }
/** What's next: gaps in a list, then things nobody's asked about, then the other gaps, then whatever was read longest ago. */
interface Due { id: string; shops: ShopId[]; turn: 0 | 1 | 2 | 3; /** When it was last read. */ last: number }

/** When today started in London, which is when the questions start again. */
function midnight(now = Date.now()): number {
  const [h, m, s] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number)
  return now - (now % 1000) - ((h * 60 + m) * 60 + s) * 1000
}
/** A little after midnight, and not at the same moment as everybody else. */
const tomorrow = () => midnight() + DAY + (10 + Math.random() * 30) * MINUTE

const shopsIn = (v: unknown) => SHOPS.map((s) => s.id).filter((id) => Array.isArray(v) && v.includes(id))
const foodsIn = (v: unknown) => [...new Set(Array.isArray(v) ? v : [])].filter((id): id is string => typeof id === 'string' && !!foodOf(id))
/** Makes sense of what a phone sent. Only food the dinners use can be asked about, so nobody can use up the questions on anything else. */
function understood(said: string): TodayAsk | null {
  try {
    const a = JSON.parse(said) as Record<string, unknown> | null
    const shops = shopsIn(a?.shops), foods = foodsIn(a?.foods)
    return a && shops.length && foods.length ? { since: Number(a.since) || 0, shops, meat: shopsIn(a.meat), halal: a.halal === true, foods, now: foodsIn(a.now), tapped: a.tapped === true } : null
  } catch { return null }
}
/** The same for a search, which has to be for food. */
function searching(said: string): { shop: ShopId; words: string } | null {
  try {
    const a = JSON.parse(said) as Record<string, unknown> | null, shop = PAL.shops.find((s) => s === a?.shop), words = typeof a?.words === 'string' ? searchWords(a.words) : ''
    return shop && words.length > 1 && !notFood(words) ? { shop, words } : null
  } catch { return null }
}
/** Another way of asking, as shops have their own words for things. If nobody had it, perhaps it's only sold by other makers. */
const otherWay = (words: string[], halal: boolean, none: boolean): [string, boolean] | null => (halal ? (none && words[1] ? [words[1], false] : null) : none || !words[1] ? [words[0], false] : [words[1], true])
const home = (w: Wants) => JSON.stringify([w.shops, w.meat, w.halal])
const shopsFor = (id: string, w: Wants) => toRead(isMeat(foodOf(id)!.i) ? w.meat : w.shops)

/** Keeps up-to-date prices for the food the household's dinners need, by asking MyGroceryPal a few questions at a time. */
export class Snapshot {
  private ctx: DurableObjectState
  private env: Env
  private sql: SqlStorage
  private going = new Map<string, Promise<boolean>>()

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx
    this.env = env
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS read (id TEXT PRIMARY KEY, at INTEGER NOT NULL, shops TEXT NOT NULL, body TEXT NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS gaps (id TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS asked (at INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS wants (body TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS searched (words TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS pause (one INTEGER PRIMARY KEY CHECK (one = 1), until INTEGER NOT NULL, why TEXT NOT NULL)')
  }

  private limit() { const n = Number(this.env.TODAY_LIMIT || NaN); return Number.isInteger(n) && n >= 0 && n < A_DAY ? n : A_DAY }
  private spent(most = this.limit()) { return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM asked WHERE at >= ?', midnight()).one().n >= most }
  private resting() { return this.sql.exec<{ until: number; why: string }>('SELECT until, why FROM pause WHERE until > ?', Date.now()).toArray()[0] }
  private row(id: string): Row {
    const r = this.sql.exec<{ shops: string; body: string }>('SELECT shops, body FROM read WHERE id = ?', id).toArray()[0]
    return r ? { at: 0, found: JSON.parse(r.body) as Found[], read: JSON.parse(r.shops) as Times } : { at: 0, found: [] }
  }
  private times() { return new Map([...this.sql.exec<{ id: string; shops: string }>('SELECT id, shops FROM read')].map((r) => [r.id, JSON.parse(r.shops) as Times])) }
  private gaps() { return new Map([...this.sql.exec<{ id: string; body: string }>('SELECT id, body FROM gaps')].map((r) => [r.id, JSON.parse(r.body) as Gap])) }
  private setGap(id: string, gap: Gap) {
    if (gap.shops.length) this.sql.exec('INSERT OR REPLACE INTO gaps (id, body) VALUES (?, ?)', id, JSON.stringify(gap))
    else this.sql.exec('DELETE FROM gaps WHERE id = ?', id)
  }

  /** Reads what a phone wants straight away, remembers what else it wants for later, and says what's changed since it last heard. */
  async tell(said: string): Promise<string | null> {
    const ask = understood(said)
    if (!ask || !this.limit()) return ask && ''
    const { since, now: all = [], tapped, ...wants } = ask, now = all.slice(0, LIST_AT_ONCE)
    // Plans change, so what a home wanted before doesn't count once it's said something newer.
    for (const { body } of this.sql.exec<{ body: string }>('SELECT body FROM wants').toArray()) { const w = JSON.parse(body) as Wants; if (home(w) === home(wants)) this.sql.exec('DELETE FROM wants WHERE body = ?', body) }
    this.sql.exec('INSERT OR REPLACE INTO wants (body, at) VALUES (?, ?)', JSON.stringify(wants), Date.now())
    this.sql.exec('DELETE FROM wants WHERE at < ? OR body NOT IN (SELECT body FROM wants ORDER BY at DESC LIMIT 4)', Date.now() - DAY)
    for (const [id, gap] of this.gaps()) if (now.includes(id) && !gap.listed) this.setGap(id, { ...gap, listed: true })
    /** A list only waits for the first question about each thing, which gets most of it, and for another where nobody had any. The other gaps are filled in the next minute or two, unless somebody's asked about this one thing. */
    const old = () => {
      const gaps = this.gaps()
      return now.flatMap((id): [string, ShopId[]][] => {
        const gap = gaps.get(id), shops = unread(this.row(id), shopsFor(id, wants), tapped ? READ_AGAIN.tapped : READ_AGAIN.list).filter((s) => tapped || gap?.none || !gap?.shops.includes(s))
        return shops.length ? [[id, shops]] : []
      })
    }
    let queue = old()
    for (let go = 0; go < 2 && queue.length; go++, queue = old()) await Promise.all(Array.from({ length: 6 }, async () => { for (let x = queue.shift(); x; x = queue.shift()) await this.one(...x, this.limit(), true) }))
    await this.plan(2000)
    // The phone asks again when there's room, because a phone that's kept waiting for a minute gives up.
    return this.news(since, wants, now, queue.length && !this.resting() && !this.spent() ? Math.max(1, this.wait(LIST)) : 0, Math.max(0, ((await this.ctx.storage.getAlarm()) ?? Date.now() + DAY) - Date.now()))
  }

  /** What one shop has that fits what somebody's typed. The same search soon after gets the same answer. */
  async find(said: string): Promise<string | null> {
    const ask = searching(said)
    if (!ask || !this.limit()) return ask && ''
    const words = `${ask.shop} ${ask.words}`, now = Date.now(), answer = (at: number, found: string, more = '') => `{"at":${at},"found":${found}${more}}`
    this.sql.exec('DELETE FROM searched WHERE at < ?', now - DAY)
    const old = this.sql.exec<{ at: number; body: string }>('SELECT at, body FROM searched WHERE words = ? AND at > ?', words, now - READ_AGAIN.tapped * DAY).toArray()[0]
    if (old) return answer(old.at, old.body)
    const no = () => this.resting()?.why ?? (this.spent() || this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM searched WHERE at >= ?', midnight()).one().n >= SEARCHES ? 'spent' : '')
    if (no() || !this.count(this.limit(), SEARCH)) return answer(0, '[]', no() ? `,"why":"${no()}"` : `,"wait":${Math.max(1, this.wait(SEARCH))}`)
    try {
      const found = await askPal(this.env, ask.words, [ask.shop], false)
      // The shop's own are usually the cheapest, and big brands can fill a page.
      if (found.length >= FULL && this.count(this.limit(), SEARCH)) found.push(...(await askPal(this.env, ask.words, [ask.shop], true).catch((e): Found[] => { this.stop(e); return [] })))
      const body = JSON.stringify(distinct(found.filter((f) => !notFood(f.name, f.brand))))
      this.sql.exec('INSERT OR REPLACE INTO searched (words, at, body) VALUES (?, ?, ?)', words, now, body)
      return answer(now, body)
    } catch (e) { this.stop(e); return answer(0, '[]', `,"why":"${no()}"`) }
  }

  /** Written out here, because the part of the server that answers phones gets very little time to think. */
  private news(since: number, wants: Wants, now: string[], wait: number, next: number): string {
    type Line = { id: string; at: number; shops: string; body: string }
    const line = (r: Line) => `[${JSON.stringify(r.id)},${r.shops},${r.body}]`
    // Whatever it asked for by name goes in, new or not, in case the household's lost track of it.
    const rows = now.flatMap((id) => this.sql.exec<Line>('SELECT * FROM read WHERE id = ? AND at <= ?', id, since).toArray().map(line))
    let at = since, size = 0, more = false
    for (const r of this.sql.exec<Line>('SELECT * FROM read WHERE at > ? ORDER BY at', since)) {
      if (size > HELPING) { more = true; break }
      const s = line(r)
      rows.push(s); size += s.length; at = r.at
    }
    const times = this.times(), gaps = this.gaps(), all = wants.foods.map((id) => [id, shopsFor(id, wants)] as const).filter(([, shops]) => shops.length)
    const done = all.filter(([id, shops]) => shops.every((s) => times.get(id)?.[s] || gaps.get(id)?.shops.includes(s))).length
    const why = this.resting()?.why ?? (this.spent() ? 'spent' : '')
    return `{"at":${at},"done":${done},"of":${all.length},"next":${next}${why && `,"why":"${why}"`}${more ? ',"more":true' : ''}${wait ? `,"wait":${wait}` : ''},"rows":[${rows.join()}]}`
  }

  /** What to read next, in the order the dinners need it. */
  private due(): Due[] {
    const times = this.times(), gaps = this.gaps(), want = new Map<string, Set<ShopId>>()
    for (const { body } of this.sql.exec<{ body: string }>('SELECT body FROM wants WHERE at > ? ORDER BY at DESC', Date.now() - GONE)) {
      const w = JSON.parse(body) as Wants
      for (const id of w.foods) for (const s of shopsFor(id, w)) want.set(id, (want.get(id) ?? new Set()).add(s))
    }
    // A list for later on can have things on it that nothing else needs yet.
    for (const [id, gap] of gaps) if (gap.listed && !want.has(id)) want.set(id, new Set(gap.shops))
    return [...want].flatMap(([id, set]): Due[] => {
      const read = times.get(id), gap = gaps.get(id), open = [...set].filter((s) => gap?.shops.includes(s)), never = [...set].filter((s) => !read?.[s] && !open.includes(s))
      if (never.length) return [{ id, shops: never, turn: 1, last: 0 }]
      if (open.length) return [{ id, shops: open, turn: gap!.listed ? 0 : 2, last: 0 }]
      const shops = unread({ read }, [...set], READ_AGAIN.rest)
      return shops.length ? [{ id, shops, turn: 3, last: Math.min(...shops.map((s) => read?.[s] ?? 0)) }] : []
    }).sort((a, b) => a.turn - b.turn || a.last - b.last)
  }
  private room(d: Due) { return Math.min(this.limit(), d.turn < 3 ? FIRST : AFTER) }

  /** Decides when to read some more. */
  private async plan(soon = PAUSE) {
    const [next] = this.due(), rest = this.resting(), now = Date.now()
    const at = rest ? rest.until : !next ? now + DAY / 2 : this.spent(this.room(next)) ? tomorrow() : now + (next.turn < 3 ? soon : HOUR)
    const set = await this.ctx.storage.getAlarm()
    if (set === null || set > at) await this.ctx.storage.setAlarm(at)
  }

  /** Drops what doesn't fit any more, now that we know better what to look for. A shop left with nothing is asked again, another way. */
  private recheck() {
    const gaps = this.gaps()
    for (const { id, shops, body } of this.sql.exec<{ id: string; shops: string; body: string }>('SELECT id, shops, body FROM read').toArray()) {
      const food = foodOf(id), found = JSON.parse(body) as Found[], gap = gaps.get(id)
      if (!food) continue
      const { kept, lost } = sift(food.i, found, Object.keys(JSON.parse(shops) as Times) as ShopId[], food.halal), more = lost.filter((s) => !gap?.shops.includes(s))
      if (kept.length < found.length) this.sql.exec('UPDATE read SET body = ? WHERE id = ?', JSON.stringify(kept), id)
      if (more.length) this.setGap(id, { shops: [...(gap?.shops ?? []), ...more], none: false, listed: !!gap?.listed })
    }
  }

  /** One sitting. */
  async work() {
    this.recheck()
    // Worked out afresh each time, as a phone might be reading some of these at the same moment.
    for (let n = 0; n < SITTING; n++) { const [d] = this.due(); if (!d || !(await this.one(d.id, d.shops, this.room(d), false))) break }
    if (this.sql.exec('SELECT 1 FROM wants WHERE at > ?', Date.now() - GONE).toArray().length) await this.plan()
  }

  /** Anybody asking about the same thing at once shares the answer. */
  private one(id: string, shops: ShopId[], most: number, listed: boolean): Promise<boolean> {
    const p = this.going.get(id) ?? this.read(id, shops, most, listed).finally(() => this.going.delete(id))
    this.going.set(id, p)
    return p
  }

  /** How long until there's room for another question this minute. */
  private wait(minute: number): number {
    const now = Date.now(), full = this.sql.exec<{ at: number }>('SELECT at FROM asked WHERE at > ? ORDER BY at DESC LIMIT 1 OFFSET ?', now - MINUTE, minute - 1).toArray()[0]
    return full ? full.at + MINUTE - now + 20 : 0
  }
  /** Counts a question, if there's room for it. It's counted before it's asked, so a failure can't lead to more than the limit. */
  private count(most: number, minute: number): boolean {
    if (this.resting() || this.spent(most) || this.wait(minute)) return false
    this.sql.exec('INSERT INTO asked (at) VALUES (?)', Date.now())
    this.sql.exec('DELETE FROM asked WHERE at < ?', Date.now() - 2 * DAY)
    return true
  }

  /** Asks one question about one thing, at all of these shops. Says whether it got an answer. */
  private async read(id: string, shops: ShopId[], most: number, listed: boolean): Promise<boolean> {
    const { i, halal } = foodOf(id)!, words = wordsFor(i).map((w) => (halal ? `halal ${w}` : w)), gap = this.gaps().get(id)
    const again = !!gap && shops.every((s) => gap.shops.includes(s)), ask = again ? shops : shops.filter((s) => !gap?.shops.includes(s))
    const [query, own] = (again && otherWay(words, halal, gap.none)) || [words[0], !halal]
    if (!this.count(most, listed ? LIST : QUIET)) return false
    let found: Found[]
    try { found = await askPal(this.env, query, ask, own) } catch (e) { this.stop(e); return false }
    const now = Date.now(), old = new Date(now - TOO_OLD * DAY).toISOString(), row = this.row(id), has = readFound(i, found, { on: halal, shops: ask }), none = (gap?.none ?? true) && !has.size
    // Another go is only worth it at shops with nothing but something close, that had it before, or that haven't been asked both ways for a while.
    const left = again || !otherWay(words, halal, none) ? [] : ask.filter((s) => has.get(s)?.close || (!has.has(s) && ((row.read?.[s] ?? 0) < now - READ_AGAIN.rest * DAY || row.found.some((f) => f.shop === s))))
    // The second answer goes with the first, which might have had the best there is.
    const both = again ? mix(row.found.filter((f) => ask.includes(f.shop) && (row.read?.[f.shop] ?? 0) > now - READ_AGAIN.list * DAY), found) : found
    this.setGap(id, { shops: [...(gap?.shops ?? []).filter((s) => !ask.includes(s)), ...left], none, listed: listed || !!gap?.listed })
    const next = reread(row, { found: trim(i, both), read: Object.fromEntries(ask.filter((s) => has.has(s) || !left.includes(s)).map((s) => [s, now])) })
    // Phones ask for what's changed since a time, so no two changes can share one.
    const last = this.sql.exec<{ at: number | null }>('SELECT MAX(at) AS at FROM read').one().at ?? 0
    if (next) this.sql.exec('INSERT OR REPLACE INTO read (id, at, shops, body) VALUES (?, ?, ?, ?)', id, Math.max(now, last + 1), JSON.stringify(next.read), JSON.stringify(next.found.filter((f) => f.at > old)))
    return true
  }

  private stop(e: unknown) {
    const { why, wait } = e instanceof Refused ? e : { why: 'trouble', wait: undefined }
    this.sql.exec('INSERT OR REPLACE INTO pause (one, until, why) VALUES (1, ?, ?)', why === 'spent' ? tomorrow() : Date.now() + (wait ? wait * 1000 : HOUR), why === 'spent' ? why : 'trouble')
  }
}
