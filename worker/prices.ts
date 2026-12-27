import { DurableObject } from 'cloudflare:workers'
import list from '../src/data/ingredients.txt'
import { AT_ONCE, lookAgain, type DayList, type Found, type Looked, type PriceNews } from '../src/lib/live.ts'
import { queryFor } from '../src/lib/match.ts'
import { parseIngredients } from '../src/lib/parse.ts'
import type { Ingredient } from '../src/lib/types.ts'
import type { Env } from './index.ts'
import { daily, Refused, sourceFor, type Source } from './sources.ts'

const HOUR = 36e5
const DAY = 24 * HOUR
/** The free lookups start again on the first of the month. */
const monthStart = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) }
const MOST_KEPT = 120

let known: Map<string, Ingredient> | null = null
/** Only things the dinners use can be looked up, so nobody can waste the free lookups on anything else. */
function wanted(id: string): string | null {
  known ??= new Map(parseIngredients(list).map((i) => [i.id, i]))
  const halal = id.startsWith('halal.')
  const i = known.get(halal ? id.slice(6) : id)
  return i && i.packs.length && (!halal || i.aisle === 'meat') ? `${halal ? 'halal ' : ''}${queryFor(i)}` : null
}

/** Remembers every price that's been looked up, and stops when the free lookups run out. */
export class Prices extends DurableObject<Env> {
  private sql: SqlStorage
  private going = new Map<string, Promise<void>>()
  private reading: Promise<string | null> | null = null

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS looked (id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS used (at INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS said (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL, left INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS rest (one INTEGER PRIMARY KEY CHECK (one = 1), until INTEGER NOT NULL, why TEXT NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS daily (one INTEGER PRIMARY KEY CHECK (one = 1), tried INTEGER NOT NULL, body TEXT NOT NULL)')
  }

  private limit(source: Source) { const n = Number(this.env.PRICE_LIMIT || NaN); return Number.isInteger(n) && n >= 0 && n < source.free ? n : source.free }
  /** What the service last said was left, this month. */
  private said() { return this.sql.exec<{ at: number; left: number }>('SELECT at, left FROM said WHERE at >= ?', monthStart()).toArray()[0] }
  private left(source: Source) {
    const limit = this.limit(source)
    const said = this.said()?.left ?? source.free
    // With a limit of our own, we count for ourselves too.
    return limit === source.free ? said : Math.max(0, Math.min(said, limit - this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM used WHERE at >= ?', monthStart()).one().n))
  }
  private note(left: number | undefined) { if (left !== undefined) this.sql.exec('INSERT OR REPLACE INTO said (one, at, left) VALUES (1, ?, ?)', Date.now(), left) }
  private stop(e: unknown) {
    const why = e instanceof Refused ? e.why : 'trouble'
    if (why === 'spent') this.note(0)
    else this.sql.exec('INSERT OR REPLACE INTO rest (one, until, why) VALUES (1, ?, ?)', Date.now() + (why === 'key' ? HOUR : HOUR / 6), why)
  }
  private resting(): PriceNews['why'] | undefined { return this.sql.exec<{ why: string }>('SELECT why FROM rest WHERE until > ?', Date.now()).toArray()[0]?.why as PriceNews['why'] | undefined }

  /** Asks how many lookups are left. It's free, and shows whether the key works. Twice a day is plenty. */
  private async check(source: Source) {
    if (this.resting() || (this.said()?.at ?? 0) > Date.now() - DAY / 2) return
    try { this.note(await source.check(this.env)) } catch (e) { this.stop(e) }
  }

  /** How things stand. */
  async news(ids: string[] = []): Promise<PriceNews> {
    const source = sourceFor(this.env)
    if (!source) return { on: false, prices: [] }
    await this.check(source)
    const prices = ids.flatMap((id): Looked[] => this.sql.exec<{ at: number; body: string }>('SELECT at, body FROM looked WHERE id = ?', id).toArray().map((r) => [id, r.at, JSON.parse(r.body) as Found[]]))
    const left = this.left(source)
    const why = this.resting() ?? (left ? undefined : 'spent')
    return { on: true, from: { name: source.name, url: source.url, shops: source.shops }, left, of: this.limit(source), ...(why ? { why } : {}), prices }
  }

  /** Looks up whatever hasn't been looked up lately, then says what's known about all of it. */
  async look(ids: string[]): Promise<PriceNews> {
    const source = sourceFor(this.env)
    if (!source) return { on: false, prices: [] }
    const ask = [...new Set(ids)].filter(wanted).slice(0, AT_ONCE)
    await this.check(source)
    const queue = [...ask]
    const next = async (): Promise<void> => { const id = queue.shift(); if (!id) return; await this.one(id, source); return next() }
    await Promise.all([next(), next(), next(), next()])
    return this.news(ask)
  }

  private async one(id: string, source: Source) {
    // Two phones asking at once share one lookup.
    let p = this.going.get(id)
    if (!p) { p = this.fetchOne(id, source).finally(() => this.going.delete(id)); this.going.set(id, p) }
    return p
  }

  private async fetchOne(id: string, source: Source) {
    const q = wanted(id)!
    const now = Date.now()
    const left = this.left(source)
    const last = this.sql.exec<{ at: number }>('SELECT at FROM looked WHERE id = ?', id).toArray()[0]?.at ?? 0
    if (last > now - lookAgain(left, this.limit(source)) * DAY || !left || this.resting()) return
    // Counted before asking, so a failure can never lead to more than the limit.
    this.sql.exec('INSERT INTO used (at) VALUES (?)', now)
    this.sql.exec('DELETE FROM used WHERE at < ?', monthStart())
    try {
      const { found, left: after } = await source.find(q, this.env)
      // Four go at once, so answers can come back out of turn. The lowest is the latest.
      this.note(Math.min(after ?? Infinity, (this.said()?.left ?? left) - (after === undefined ? 1 : 0)))
      // Kept as it came. The phone works out which are the thing itself, because free servers get very little time to think.
      this.sql.exec('INSERT OR REPLACE INTO looked (id, at, body) VALUES (?, ?, ?)', id, Date.now(), JSON.stringify(found.slice(0, MOST_KEPT)))
    } catch (e) { this.stop(e) }
  }

  /** The free daily list, or nothing if it's never been reached. Every phone shares one download, a few times a day at most. */
  daily(): Promise<string | null> { return (this.reading ??= this.readDaily().finally(() => { this.reading = null })) }

  private async readDaily(): Promise<string | null> {
    const kept = this.sql.exec<{ tried: number; body: string }>('SELECT tried, body FROM daily').toArray()[0]
    if (kept && kept.tried > Date.now() - (kept.body ? 6 * HOUR : HOUR)) return kept.body || null
    let body = kept?.body ?? ''
    try { const found = await daily(this.env); if (found.length) body = JSON.stringify({ at: Date.now(), found } satisfies DayList) } catch { /* What we had will do, and we'll try again later. */ }
    this.sql.exec('INSERT OR REPLACE INTO daily (one, tried, body) VALUES (1, ?, ?)', Date.now(), body)
    return body || null
  }
}
