import { AT_ONCE, distinct, PAL, READ_AGAIN, readFound, reread, searchWords, TOO_OLD, toRead, trim, unread, type Found, type Row, type Times, type TodayAsk } from '../src/lib/live.ts'
import { wordsFor } from '../src/lib/match.ts'
import { isMeat, SHOPS, type ShopId } from '../src/lib/shops.ts'
import type { Env } from './index.ts'
import { foodOf } from './foods.ts'
import { askPal, Refused } from './sources.ts'

const MINUTE = 6e4
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** Questions a day, out of the 150 MyGroceryPal allows. The server only uses some by itself: most of them the first time round, and a few a day once everything's been read. */
const A_DAY = 130
const FIRST = 100
const AFTER = 40
/** Searches a day for what people type in, at one or two questions each, so there are always some left for the dinners. */
const SEARCHES = 25
/** An answer this long has more behind it. A page is 20, less any with no price we can use. */
const FULL = 16
/** It allows 60 a minute. The last few are for searches, so nobody has to wait while a list's being read. */
const A_MINUTE = 50
const AT_MOST = 58
/** How many things to read in one sitting, and how long to leave it before the next. */
const SITTING = 5
const PAUSE = MINUTE / 2
/** About as much as a phone should be sent in one go. */
const HELPING = 300_000
/** Nobody's opened the app for this long, so there's no point reading prices for it. */
const GONE = 8 * DAY

type Wants = Pick<TodayAsk, 'shops' | 'meat' | 'halal' | 'foods'>
interface Due { id: string; shops: ShopId[]; /** It's never been read at one of these. */ first: boolean; /** When it was last read. */ last: number }

/** When today started in London, which is when the questions start again. */
function midnight(now = Date.now()): number {
  const [h, m, s] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number)
  return now - (now % 1000) - ((h * 60 + m) * 60 + s) * 1000
}
/** A little after midnight, and not at the same moment as everybody else. */
const tomorrow = () => midnight() + DAY + (10 + Math.random() * 30) * MINUTE

const shopsIn = (v: unknown) => SHOPS.map((s) => s.id).filter((id) => Array.isArray(v) && v.includes(id))
const foodsIn = (v: unknown) => [...new Set(Array.isArray(v) ? v : [])].filter((id): id is string => typeof id === 'string' && !!foodOf(id))
/** Makes sense of what a phone sent. Only what the dinners use can be asked about, so nobody can use up the questions on anything else. */
function understood(said: string): TodayAsk | null {
  try {
    const a = JSON.parse(said) as Record<string, unknown> | null
    const shops = shopsIn(a?.shops), foods = foodsIn(a?.foods)
    return a && shops.length && foods.length ? { since: Number(a.since) || 0, shops, meat: shopsIn(a.meat), halal: a.halal === true, foods, now: foodsIn(a.now), tapped: a.tapped === true } : null
  } catch { return null }
}
/** The same for a search. */
function searching(said: string): { shop: ShopId; words: string } | null {
  try {
    const a = JSON.parse(said) as Record<string, unknown> | null, shop = PAL.shops.find((s) => s === a?.shop), words = typeof a?.words === 'string' ? searchWords(a.words) : ''
    return shop && words.length > 1 ? { shop, words } : null
  } catch { return null }
}
const shopsFor = (id: string, w: Wants) => toRead(isMeat(foodOf(id)!.i) ? w.meat : w.shops)

/** Keeps up-to-date prices for everything the household's dinners use, by asking MyGroceryPal a few questions at a time. */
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
    this.sql.exec('CREATE TABLE IF NOT EXISTS asked (at INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS wants (body TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS searched (words TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS pause (one INTEGER PRIMARY KEY CHECK (one = 1), until INTEGER NOT NULL, why TEXT NOT NULL)')
  }

  private limit() { const n = Number(this.env.TODAY_LIMIT || NaN); return Number.isInteger(n) && n >= 0 && n < A_DAY ? n : A_DAY }
  /** One question often leads to another, so there has to be room for two. */
  private spent(most = this.limit()) { return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM asked WHERE at >= ?', midnight()).one().n + 2 > most }
  private resting() { return this.sql.exec<{ until: number; why: string }>('SELECT until, why FROM pause WHERE until > ?', Date.now()).toArray()[0] }
  private row(id: string): Row {
    const r = this.sql.exec<{ shops: string; body: string }>('SELECT shops, body FROM read WHERE id = ?', id).toArray()[0]
    return r ? { at: 0, found: JSON.parse(r.body) as Found[], read: JSON.parse(r.shops) as Times } : { at: 0, found: [] }
  }
  private times() { return new Map([...this.sql.exec<{ id: string; shops: string }>('SELECT id, shops FROM read')].map((r) => [r.id, JSON.parse(r.shops) as Times])) }

  /** Reads what a phone wants straight away, remembers what else it wants for later, and says what's changed since it last heard. */
  async tell(said: string): Promise<string | null> {
    const ask = understood(said)
    if (!ask || !this.limit()) return ask && ''
    const { since, now = [], tapped, ...wants } = ask
    this.sql.exec('INSERT OR REPLACE INTO wants (body, at) VALUES (?, ?)', JSON.stringify(wants), Date.now())
    this.sql.exec('DELETE FROM wants WHERE at < ? OR body NOT IN (SELECT body FROM wants ORDER BY at DESC LIMIT 4)', Date.now() - GONE)
    const old = () => now.slice(0, AT_ONCE).flatMap((id): [string, ShopId[]][] => { const shops = unread(this.row(id), shopsFor(id, wants), tapped ? READ_AGAIN.tapped : READ_AGAIN.list); return shops.length ? [[id, shops]] : [] })
    const queue = old()
    const next = async (): Promise<void> => { const x = queue.shift(); if (x) { await this.one(...x, this.limit()); return next() } }
    await Promise.all([next(), next(), next(), next()])
    await this.plan(2000)
    // The phone asks again when there's room, because a phone that's kept waiting for a minute gives up.
    return this.news(since, wants, now.slice(0, AT_ONCE), old().length && !this.resting() && !this.spent() ? Math.max(1, this.wait()) : 0)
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
    if (no() || !this.count(this.limit(), AT_MOST)) return answer(0, '[]', no() ? `,"why":"${no()}"` : `,"wait":${Math.max(1, this.wait(AT_MOST))}`)
    try {
      const found = await askPal(this.env, ask.words, [ask.shop], false)
      // The shop's own are usually the cheapest, and big brands can fill a page.
      if (found.length < FULL) this.giveBack()
      else found.push(...(await askPal(this.env, ask.words, [ask.shop], true).catch((e): Found[] => { this.stop(e); return [] })))
      const body = JSON.stringify(distinct(found))
      this.sql.exec('INSERT OR REPLACE INTO searched (words, at, body) VALUES (?, ?, ?)', words, now, body)
      return answer(now, body)
    } catch (e) { this.stop(e); return answer(0, '[]', `,"why":"${no()}"`) }
  }

  /** Written out here, because the part of the server that answers phones gets very little time to think. */
  private news(since: number, wants: Wants, now: string[], wait: number): string {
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
    const times = this.times(), all = wants.foods.map((id) => [id, shopsFor(id, wants)] as const).filter(([, shops]) => shops.length)
    const done = all.filter(([id, shops]) => shops.every((s) => times.get(id)?.[s])).length
    const why = this.resting()?.why ?? (this.spent() ? 'spent' : '')
    return `{"at":${at},"done":${done},"of":${all.length}${why && `,"why":"${why}"`}${more ? ',"more":true' : ''}${wait ? `,"wait":${wait}` : ''},"rows":[${rows.join()}]}`
  }

  /** What to read next. Things that have never been read go first, in the order the dinners need them, and then whatever was read longest ago. */
  private due(): Due[] {
    const times = this.times(), want = new Map<string, Set<ShopId>>()
    for (const { body } of this.sql.exec<{ body: string }>('SELECT body FROM wants WHERE at > ? ORDER BY at DESC', Date.now() - GONE)) {
      const w = JSON.parse(body) as Wants
      for (const id of w.foods) for (const s of shopsFor(id, w)) want.set(id, (want.get(id) ?? new Set()).add(s))
    }
    const all = [...want].flatMap(([id, set]): Due[] => {
      const read = times.get(id), never = [...set].filter((s) => !read?.[s]), shops = never.length ? never : unread({ read }, [...set], READ_AGAIN.rest)
      return shops.length ? [{ id, shops, first: never.length > 0, last: Math.min(...shops.map((s) => read?.[s] ?? 0)) }] : []
    })
    return [...all.filter((d) => d.first), ...all.filter((d) => !d.first).sort((a, b) => a.last - b.last)]
  }
  private room(d: Due) { return Math.min(this.limit(), d.first ? FIRST : AFTER) }

  /** Decides when to read some more. */
  private async plan(soon = PAUSE) {
    const [next] = this.due(), rest = this.resting(), now = Date.now()
    const at = rest ? rest.until : !next ? now + DAY / 2 : this.spent(this.room(next)) ? tomorrow() : now + (next.first ? soon : HOUR)
    const set = await this.ctx.storage.getAlarm()
    if (set === null || set > at) await this.ctx.storage.setAlarm(at)
  }

  /** One sitting. */
  async work() {
    // Worked out afresh each time, as a phone might be reading some of these at the same moment.
    for (let n = 0; n < SITTING; n++) { const [d] = this.due(); if (!d || !(await this.one(d.id, d.shops, this.room(d)))) break }
    if (this.sql.exec('SELECT 1 FROM wants WHERE at > ?', Date.now() - GONE).toArray().length) await this.plan()
  }

  /** Anybody asking about the same thing at once shares the answer. */
  private one(id: string, shops: ShopId[], most: number): Promise<boolean> {
    const p = this.going.get(id) ?? this.read(id, shops, most).finally(() => this.going.delete(id))
    this.going.set(id, p)
    return p
  }

  /** How long until there's room for two more questions this minute. */
  private wait(most = A_MINUTE): number {
    const now = Date.now(), full = this.sql.exec<{ at: number }>('SELECT at FROM asked WHERE at > ? ORDER BY at DESC LIMIT 1 OFFSET ?', now - MINUTE, most - 2).toArray()[0]
    return full ? full.at + MINUTE - now + 20 : 0
  }
  /** Counts two questions, if there's room for them. They're counted before they're asked, so a failure can't lead to more than the limit. */
  private count(most: number, minute = A_MINUTE): boolean {
    if (this.resting() || this.spent(most) || this.wait(minute)) return false
    this.sql.exec('INSERT INTO asked (at) VALUES (?1), (?1)', Date.now())
    this.sql.exec('DELETE FROM asked WHERE at < ?', Date.now() - 2 * DAY)
    return true
  }

  /** The second question wasn't needed. */
  private giveBack() { this.sql.exec('DELETE FROM asked WHERE rowid = (SELECT MAX(rowid) FROM asked)') }

  /** Reads what one thing costs at these shops. Says whether it finished. */
  private async read(id: string, shops: ShopId[], most: number): Promise<boolean> {
    const { i, halal } = foodOf(id)!, words = wordsFor(i).map((w) => (halal ? `halal ${w}` : w)), found: Found[] = []
    if (!this.count(most)) return false
    let left = shops
    try {
      found.push(...(await askPal(this.env, words[0], shops, !halal)))
      const has = readFound(i, found, { on: halal, shops })
      left = shops.filter((s) => !has.get(s)?.packs.length)
      // Shops have their own words for things, so the ones with nothing are asked again another way. If nobody had it, perhaps it's only sold by other makers.
      const none = left.length === shops.length
      const again: [string, boolean] | null = !left.length ? null : halal ? (none && words[1] ? [words[1], false] : null) : none ? [words[0], false] : [words[1] ?? words[0], !!words[1]]
      if (again) found.push(...(await askPal(this.env, again[0], left, again[1])))
      else this.giveBack()
      left = []
    } catch (e) { this.stop(e) }
    // Any that got no answer are left for next time.
    const read = shops.filter((s) => !left.includes(s))
    if (!read.length) return false
    const now = Date.now(), old = new Date(now - TOO_OLD * DAY).toISOString(), next = reread(this.row(id), { found: trim(i, found), read: Object.fromEntries(read.map((s) => [s, now])) })!
    // Phones ask for what's changed since a time, so no two changes can share one.
    const last = this.sql.exec<{ at: number | null }>('SELECT MAX(at) AS at FROM read').one().at ?? 0
    this.sql.exec('INSERT OR REPLACE INTO read (id, at, shops, body) VALUES (?, ?, ?, ?)', id, Math.max(now, last + 1), JSON.stringify(next.read), JSON.stringify(next.found.filter((f) => f.at > old)))
    return !left.length
  }

  private stop(e: unknown) {
    const { why, wait } = e instanceof Refused ? e : { why: 'trouble', wait: undefined }
    this.sql.exec('INSERT OR REPLACE INTO pause (one, until, why) VALUES (1, ?, ?)', why === 'spent' ? tomorrow() : Date.now() + (wait ? wait * 1000 : HOUR), why === 'spent' ? why : 'trouble')
  }
}
