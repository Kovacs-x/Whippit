import { DurableObject } from 'cloudflare:workers'
import list from '../src/data/ingredients.txt'
import { AT_ONCE, lookAgain, type Found, type Looked, type PriceNews } from '../src/lib/live.ts'
import { plainEnough, queryFor } from '../src/lib/match.ts'
import { parseIngredients } from '../src/lib/parse.ts'
import type { Ingredient } from '../src/lib/types.ts'
import type { Env } from './index.ts'
import { Refused, sourceFor, type Source } from './sources.ts'

const HOUR = 36e5
const DAY = 24 * HOUR
/** Free allowances are monthly. Counting back over the longest month means we stay inside one whenever it starts. */
const MONTH = 31 * DAY

let known: Map<string, Ingredient> | null = null
/** Only things the dinners use can be looked up, so nobody can waste the free lookups on anything else. */
function wanted(id: string): { i: Ingredient; q: string } | null {
  known ??= new Map(parseIngredients(list).map((i) => [i.id, i]))
  const halal = id.startsWith('halal.')
  const i = known.get(halal ? id.slice(6) : id)
  return i && i.packs.length && (!halal || i.aisle === 'meat') ? { i, q: `${halal ? 'halal ' : ''}${queryFor(i)}` } : null
}

/** Remembers every price that's been looked up, and stops when the free lookups run out. */
export class Prices extends DurableObject<Env> {
  private sql: SqlStorage
  private going = new Map<string, Promise<void>>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS looked (id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL) WITHOUT ROWID')
    this.sql.exec('CREATE TABLE IF NOT EXISTS used (at INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS rest (one INTEGER PRIMARY KEY CHECK (one = 1), until INTEGER NOT NULL, why TEXT NOT NULL)')
  }

  private limit(source: Source) { const n = Number(this.env.PRICE_LIMIT); return Number.isInteger(n) && n >= 0 && n < source.free ? n : source.free }
  private left(source: Source) { return Math.max(0, this.limit(source) - this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM used WHERE at > ?', Date.now() - MONTH).one().n) }
  private resting(): PriceNews['why'] | undefined { return this.sql.exec<{ why: string }>('SELECT why FROM rest WHERE until > ?', Date.now()).toArray()[0]?.why as PriceNews['why'] | undefined }

  /** How things stand. */
  async news(ids: string[] = []): Promise<PriceNews> {
    const source = sourceFor(this.env)
    if (!source) return { on: false, prices: [] }
    const prices = ids.flatMap((id): Looked[] => this.sql.exec<{ at: number; body: string }>('SELECT at, body FROM looked WHERE id = ?', id).toArray().map((r) => [id, r.at, JSON.parse(r.body) as Found[]]))
    const left = this.left(source)
    const why = this.resting() ?? (left ? undefined : 'spent')
    return { on: true, from: { name: source.name, url: source.url }, left, of: this.limit(source), ...(why ? { why } : {}), prices }
  }

  /** Looks up whatever hasn't been looked up lately, then says what's known about all of it. */
  async look(ids: string[]): Promise<PriceNews> {
    const source = sourceFor(this.env)
    if (!source) return { on: false, prices: [] }
    const ask = [...new Set(ids)].filter(wanted).slice(0, AT_ONCE)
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
    const { i, q } = wanted(id)!
    const now = Date.now()
    const left = this.left(source)
    const last = this.sql.exec<{ at: number }>('SELECT at FROM looked WHERE id = ?', id).toArray()[0]?.at ?? 0
    if (last > now - lookAgain(left, this.limit(source)) * DAY || !left || this.resting()) return
    // Counted before asking, so a failure can never lead to more than the free number.
    this.sql.exec('INSERT INTO used (at) VALUES (?)', now)
    this.sql.exec('DELETE FROM used WHERE at < ?', now - MONTH)
    try {
      const found = await source.find(q, this.env)
      const shops = new Map<string, number>()
      const kept = found.map((f) => ({ f, off: plainEnough(f.name, i) ?? 9 })).filter((x) => x.off < 9).sort((a, b) => a.off - b.off).map((x) => x.f)
        .filter((f) => { const n = (shops.get(f.shop) ?? 0) + 1; shops.set(f.shop, n); return n <= 10 })
      this.sql.exec('INSERT OR REPLACE INTO looked (id, at, body) VALUES (?, ?, ?)', id, Date.now(), JSON.stringify(kept))
    } catch (e) {
      const why = e instanceof Refused ? e.why : 'trouble'
      this.sql.exec('INSERT OR REPLACE INTO rest (one, until, why) VALUES (1, ?, ?)', Date.now() + (why === 'trouble' ? 10 * 60_000 : why === 'key' ? HOUR : 12 * HOUR), why)
    }
  }
}
