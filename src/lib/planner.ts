import type { Ingredient, Kit, MainGroup, Nutrition, Recipe } from './types.ts'
import { groupOf, GROUPS } from './diet.ts'
import { canMiss, choosePacks, packsAt } from './prices.ts'
import { pickShops, type BasketRules } from './basket.ts'
import type { ShopId } from './shops.ts'
import { HALAL_KITCHENS, inSeason, suits, weatherFit, type Taste } from './tastes.ts'

export interface Candidate { recipe: Recipe; n: Nutrition; perHead: number }

export interface NightAsk {
  slot: string
  day: number
  /** Longest it may take that night. */
  mins: number
  portions: number
  /** Stays as it is. */
  fixed?: string
}

/** Kitchens wanted every week, each with the fewest and most dinners. */
export type Weekly = Record<string, [least: number, most: number]>

export interface PlanRules {
  nights: NightAsk[]
  /** How many weeks away each dinner was last on the menu, before or after. The nearest counts. */
  eaten: ReadonlyMap<string, number>
  repeatWeeks: number
  most: Record<MainGroup, number>
  tastes: Taste[]
  cuisines: Record<string, 'more' | 'less' | 'never'>
  weekly: Weekly
  loved: ReadonlySet<string>
  blocked: ReadonlySet<string>
  kidFriendly: boolean
  halal: boolean
  maxSpice: number
  kit: Kit[]
  budget: number
  month: number
  basket: BasketRules
  seed: number
  /** Don't offer these again straight away, such as the ones just shuffled out. */
  skip?: ReadonlySet<string>
}

export interface Plan {
  picks: { slot: string; recipe: string }[]
  /** What the shopping would come to, in whole packs. */
  total: number
  overBudget: boolean
  notes: string[]
}

/** A small, repeatable random number generator. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PREHEAT = /[^.]*Heat the (oven|grill)[^.]*\./g

/** The air fryer version covers everything that would have gone in the oven. */
export const airReady = (r: Recipe) => r.steps.some((s) => s.air) && r.steps.every((s) => s.air || !/\b(bake|roast|grill|oven)\b/i.test(s.text.replace(PREHEAT, '').replace(/\{[^}]*\}/g, '')))

/** Can it be cooked with what's in this kitchen? */
export function canCook(r: Recipe, kit: Kit[]): boolean {
  return r.kit.every((k) => kit.includes(k) || k === 'microwave' || (k === 'grill' && kit.includes('oven')) || ((k === 'oven' || k === 'grill') && kit.includes('air') && airReady(r)))
}

/** How long it ties up the evening. With a slow cooker, only the hands-on time counts. */
export const timeOn = (r: Recipe, kit: Kit[]) => (kit.includes('slow') && r.steps.some((s) => s.slow) ? Math.min(r.mins, r.active + 15) : r.mins)

export const mainCarb = (r: Recipe, find: (id: string) => Ingredient | undefined) => {
  let best = ''
  let most = 0
  for (const l of r.lines) {
    const i = find(l.id)
    if (!i?.carb) continue
    const g = i.unit === 'ea' ? l.qty * (i.each ?? 0) : l.qty
    if (g > most) { most = g; best = i.carb }
  }
  return best
}

/** Works out what a set of dinners costs, quickly enough to try thousands. */
export class Coster {
  private r: BasketRules
  private shops: ShopId[]
  private slot = new Map<string, number>()
  private ids: string[] = []
  /** Cost of an amount at each shop, by ingredient then rounded amount. */
  private known: Map<number, Map<ShopId, number>>[] = []
  /** The same, but only the lowest among the shops being visited. */
  private low: Map<number, number>[] = []
  private lines = new Map<Recipe, { at: number[]; per: number[] }>()
  private sum: number[] = []
  private touched: number[] = []

  constructor(r: BasketRules) { this.r = r; this.shops = r.shops }

  private prep(recipe: Recipe) {
    let p = this.lines.get(recipe)
    if (p) return p
    p = { at: [], per: [] }
    for (const l of recipe.lines) {
      if (this.r.always.has(l.id) || this.r.got.has(l.id) || this.r.find(l.id)?.homemade) continue
      let k = this.slot.get(l.id)
      if (k === undefined) { k = this.ids.length; this.slot.set(l.id, k); this.ids.push(l.id); this.known.push(new Map()); this.low.push(new Map()); this.sum.push(0) }
      p.at.push(k)
      p.per.push(l.qty / recipe.serves)
    }
    this.lines.set(recipe, p)
    return p
  }

  private costs(k: number, q: number): Map<ShopId, number> {
    let m = this.known[k].get(q)
    if (!m) {
      m = new Map()
      const i = this.r.find(this.ids[k])
      if (i) for (const s of this.r.shops) { const c = choosePacks(packsAt(i, s, this.r.book), q, canMiss(i, q)); if (c) m.set(s, c.cost) }
      this.known[k].set(q, m)
    }
    return m
  }

  /** Runs through what has to be bought, with amounts rounded up a little so the sums can be reused. */
  private each(dishes: { recipe: Recipe; portions: number }[], go: (k: number, q: number) => void) {
    for (const d of dishes) {
      const p = this.prep(d.recipe)
      for (let n = 0; n < p.at.length; n++) {
        const k = p.at[n]
        if (this.sum[k] === 0) this.touched.push(k)
        this.sum[k] += p.per[n] * d.portions
      }
    }
    for (const k of this.touched) {
      const need = this.sum[k]
      this.sum[k] = 0
      const buy = need - (this.r.have.get(this.ids[k]) ?? 0)
      if (buy <= need * 0.05 + 0.01) continue
      const step = this.r.find(this.ids[k])?.unit === 'ea' ? 0.25 : 10
      go(k, Math.ceil(buy / step - 1e-6) * step)
    }
    this.touched.length = 0
  }

  /** Settle which shops these dinners would send you to. */
  settle(dishes: { recipe: Recipe; portions: number }[]) {
    const list: Map<ShopId, number>[] = []
    this.each(dishes, (k, q) => list.push(this.costs(k, q)))
    this.shops = pickShops(list, this.r.shops, new Set(), this.r.maxShops, this.r.minSaving)
    for (const m of this.low) m.clear()
  }

  total(dishes: { recipe: Recipe; portions: number }[]): number {
    let sum = 0
    this.each(dishes, (k, q) => {
      let v = this.low[k].get(q)
      if (v === undefined) {
        v = Infinity
        const c = this.costs(k, q)
        for (const s of this.shops) { const x = c.get(s); if (x !== undefined && x < v) v = x }
        // Something your shops don't sell means another trip, so treat it as costing a bit.
        if (v === Infinity) v = 4
        this.low[k].set(q, v)
      }
      sum += v
    })
    return sum
  }
}

interface Rated extends Candidate { solo: number; group: MainGroup; carb: string; cut: string; time: number }

export function plan(all: Candidate[], p: PlanRules): Plan {
  const rand = rng(p.seed)
  const notes: string[] = []
  const byId = new Map(all.map((c) => [c.recipe.id, c]))
  const mainCut = (r: Recipe) => r.lines.find((l) => { const a = p.basket.find(l.id)?.aisle; return a === 'meat' || a === 'fish' })?.id ?? r.main
  const fixed = new Set(p.nights.map((n) => n.fixed).filter(Boolean) as string[])
  const open = p.nights.filter((n) => !n.fixed)
  const portionsAll = p.nights.reduce((t, n) => t + n.portions, 0) || 1
  const target = p.budget / portionsAll

  const usable = all.filter(({ recipe: r }) =>
    !p.blocked.has(r.id) && canCook(r, p.kit) && r.spice <= p.maxSpice && p.most[groupOf(r)] > 0 &&
    p.cuisines[r.cuisine] !== 'never' && !(p.kidFriendly && r.spice >= 3))

  // Give up on "nothing we've had lately" only as far as we have to.
  let repeat = p.repeatWeeks
  const fresh = () => usable.filter((c) => { const w = p.eaten.get(c.recipe.id); return !fixed.has(c.recipe.id) && (w === undefined || w > repeat) && !p.skip?.has(c.recipe.id) })
  let pool = fresh()
  const enough = Math.max(open.length * 3, 8)
  while (repeat > 0 && pool.length < enough) { repeat--; pool = fresh() }
  if (repeat < p.repeatWeeks && open.length) notes.push(repeat ? `Not many dinners fit your choices, so some may be ones you had ${repeat + 1} weeks ago.` : 'Not many dinners fit your choices, so there may be a repeat from last week.')
  if (pool.length < open.length) pool = usable.filter((c) => !fixed.has(c.recipe.id))
  // A kitchen they want every week needs a few to pick from, even if one has to come back sooner.
  const weekly = Object.entries(p.weekly).filter(([c]) => p.cuisines[c] !== 'never')
  const wanted = new Set(weekly.map(([c]) => c))
  const sooner = new Set<string>()
  for (const [c, [least]] of open.length ? weekly : []) {
    const from = (list: Candidate[]) => list.filter((x) => x.recipe.cuisine === c && open.some((n) => timeOn(x.recipe, p.kit) <= n.mins))
    const have = new Set(from(pool))
    const again = from(usable).filter((x) => !have.has(x) && !fixed.has(x.recipe.id) && !p.skip?.has(x.recipe.id))
      .sort((a, b) => (p.eaten.get(b.recipe.id) ?? 99) - (p.eaten.get(a.recipe.id) ?? 99)).slice(0, Math.max(0, least + 2 - have.size))
    for (const x of again) { pool.push(x); sooner.add(x.recipe.id) }
  }

  const rated: Rated[] = pool.map((c) => {
    const r = c.recipe
    let s = 0
    if (p.tastes.length) s += (p.tastes.reduce((t, x) => t + suits(x, r, c.n), 0) / p.tastes.length) * 1.7
    if (p.loved.has(r.id)) s += 0.55
    if (p.cuisines[r.cuisine] === 'more') s += 0.7
    if (p.cuisines[r.cuisine] === 'less') s -= 0.8
    if (p.kidFriendly) s += r.tags.includes('family') ? 0.45 : -0.25
    if (inSeason(r, p.month)) s += 0.12
    s += weatherFit(r, p.month) * 0.2
    const ago = p.eaten.get(r.id)
    if (ago === undefined) s += 0.25
    if (p.halal && HALAL_KITCHENS.has(r.cuisine)) s += 0.3
    // Well over budget a head is a poor fit however tasty it is.
    s -= Math.max(0, c.perHead - target) * 0.35
    s += rand() * 1.1
    return { ...c, solo: s, group: groupOf(r), carb: mainCarb(r, p.basket.find), cut: mainCut(r), time: timeOn(r, p.kit) }
  })
  const ratedBy = new Map(rated.map((c) => [c.recipe.id, c]))
  const rate = (id: string): Rated | undefined => {
    const c = ratedBy.get(id)
    if (c) return c
    const f = byId.get(id)
    return f && { ...f, solo: 0, group: groupOf(f.recipe), carb: mainCarb(f.recipe, p.basket.find), cut: mainCut(f.recipe), time: f.recipe.mins }
  }

  const nights = [...p.nights].sort((a, b) => a.day - b.day)
  const state: (Rated | undefined)[] = nights.map((n) => (n.fixed ? rate(n.fixed) : undefined))
  const free = nights.map((n, k) => (n.fixed ? -1 : k)).filter((k) => k >= 0)
  if (!free.length || !rated.length) return finish()

  const choices = nights.map((n) => { const ok = rated.filter((c) => c.time <= n.mins); return ok.length ? ok : [...rated].sort((a, b) => a.time - b.time).slice(0, 5) })
  if (nights.some((n, k) => !n.fixed && !rated.some((c) => c.time <= n.mins) && choices[k].length)) notes.push('Nothing fits the time you gave for one of the nights, so it has the quickest dinner we could find.')

  const togetherness = (s: (Rated | undefined)[]): number => {
    let v = 0
    const group: Partial<Record<MainGroup, number>> = {}
    const cuisine: Record<string, number> = {}
    const form: Record<string, number> = {}
    const carb: Record<string, number> = {}
    const main: Record<string, number> = {}
    const hot = { n: 0 }
    let prev: Rated | undefined
    for (let k = 0; k < s.length; k++) {
      const c = s[k]
      if (!c) { prev = undefined; continue }
      v += c.solo
      group[c.group] = (group[c.group] ?? 0) + 1
      cuisine[c.recipe.cuisine] = (cuisine[c.recipe.cuisine] ?? 0) + 1
      form[c.recipe.form] = (form[c.recipe.form] ?? 0) + 1
      if (c.carb) carb[c.carb] = (carb[c.carb] ?? 0) + 1
      main[c.cut] = (main[c.cut] ?? 0) + 1
      if (c.recipe.spice >= 2) hot.n++
      if (prev && nights[k].day - nights[k - 1].day <= 1) {
        if (prev.group === c.group) v -= 0.7
        if (prev.recipe.cuisine === c.recipe.cuisine) v -= 0.8
        if (prev.carb && prev.carb === c.carb) v -= 0.35
        if (prev.recipe.form === c.recipe.form) v -= 0.4
      }
      prev = c
    }
    for (const g of GROUPS) v -= Math.max(0, (group[g] ?? 0) - p.most[g]) * 8
    for (const [c, n] of Object.entries(cuisine)) if (!wanted.has(c)) v -= Math.max(0, n - 1) * 0.7 + Math.max(0, n - 2) * 1.5
    for (const [c, [least, most]] of weekly) { const n = cuisine[c] ?? 0; v -= Math.max(0, least - n) * 6 + Math.max(0, n - most) * 4 }
    for (const n of Object.values(form)) v -= Math.max(0, n - 1) * 0.35 + Math.max(0, n - 2) * 1
    for (const n of Object.values(carb)) v -= Math.max(0, n - 2) * 0.5
    for (const n of Object.values(main)) v -= Math.max(0, n - 1) * 0.35 + Math.max(0, n - 2) * 0.8
    v -= Math.max(0, hot.n - Math.ceil(s.length / 2)) * 0.5
    // Two or three different kinds of dinner is the least a week should have.
    v += Object.keys(group).length * 0.25
    return v
  }

  const coster = new Coster(p.basket)
  const dishes = (s: (Rated | undefined)[]) => s.flatMap((c, k) => (c ? [{ recipe: c.recipe, portions: nights[k].portions }] : []))
  const value = (s: (Rated | undefined)[], strict: number) => {
    const cost = coster.total(dishes(s))
    return { v: togetherness(s) - Math.max(0, cost - p.budget * 0.98) * strict - cost * 0.012, cost }
  }

  // Start with a sensible pick for each night, hardest nights first and nights alike in any order.
  const turn = new Map(free.map((k) => [k, rand()]))
  for (const k of [...free].sort((a, b) => choices[a].length - choices[b].length || turn.get(a)! - turn.get(b)!)) {
    let best: Rated | undefined
    let top = -Infinity
    const must = choices[k].filter((c) => wanted.has(c.recipe.cuisine))
    for (let t = 0; t < 40 + must.length; t++) {
      const c = must[t - 40] ?? choices[k][Math.floor(rand() * choices[k].length)]
      if (state.includes(c)) continue
      state[k] = c
      const v = togetherness(state)
      if (v > top) { top = v; best = c }
    }
    state[k] = best
  }
  coster.settle(dishes(state))

  let now = value(state, 0.5)
  let best = { s: [...state], v: value(state, 1.5).v }
  const rounds = 1500 + free.length * 300
  for (let t = 0; t < rounds; t++) {
    if (t === Math.floor(rounds / 3) || t === Math.floor((rounds * 2) / 3)) { coster.settle(dishes(best.s)); now = value(state, 0.5); best = { s: best.s, v: value(best.s, 1.5).v } }
    const strict = 0.5 + t / rounds
    const heat = 0.5 * (1 - t / rounds) ** 2
    const k = free[Math.floor(rand() * free.length)]
    const before = [...state]
    if (rand() < 0.2 && free.length > 1) {
      const j = free[Math.floor(rand() * free.length)]
      const a = state[k]
      const b = state[j]
      if (j === k || !a || !b || a.time > nights[j].mins || b.time > nights[k].mins) continue
      state[k] = b
      state[j] = a
    } else {
      const list = choices[k]
      // When money's tight, look at cheaper dinners first.
      const over = now.cost > p.budget
      const pull = (x: Rated) => x.solo - (over ? x.perHead * nights[k].portions * 0.6 : 0)
      let c = list[Math.floor(rand() * list.length)]
      for (let q = over ? 4 : 2; q > 0; q--) { const x = list[Math.floor(rand() * list.length)]; if (pull(x) > pull(c)) c = x }
      if (state.includes(c)) continue
      state[k] = c
    }
    const next = value(state, strict)
    if (next.v >= now.v || rand() < Math.exp((next.v - now.v) / Math.max(heat, 1e-3))) {
      now = next
      const fair = value(state, 1.5).v
      if (fair > best.v) best = { s: [...state], v: fair }
    } else for (let q = 0; q < state.length; q++) state[q] = before[q]
  }
  best.s.forEach((c, q) => { state[q] = c })
  coster.settle(dishes(state))
  return finish()

  function finish(): Plan {
    const c = new Coster(p.basket)
    const d = state.flatMap((x, k) => (x ? [{ recipe: x.recipe, portions: nights[k].portions }] : []))
    c.settle(d)
    const total = Math.round(c.total(d) * 100) / 100
    const empty = state.filter((x) => !x).length
    if (empty) notes.push(`${empty === 1 ? 'One night is' : `${empty} nights are`} empty, because nothing else fits your choices.`)
    for (const x of state) if (x && sooner.has(x.recipe.id) && !fixed.has(x.recipe.id)) notes.push(`${x.recipe.title} is back sooner than usual, so there’s something ${x.recipe.cuisine} this week.`)
    for (const [c, [least]] of open.length ? weekly : []) if (state.filter((x) => x?.recipe.cuisine === c).length < least) notes.push(least > 1 ? `We couldn’t fit in as many ${c} dinners as you wanted this week.` : `No ${c} dinner fits your other choices this week.`)
    return {
      picks: state.flatMap((x, k) => (x && !nights[k].fixed ? [{ slot: nights[k].slot, recipe: x.recipe.id }] : [])),
      total, overBudget: total > p.budget * 1.02, notes,
    }
  }
}

/** The least this household could spend and still keep to its other choices. */
export function cheapest(all: Candidate[], p: PlanRules): Plan {
  return plan(all, { ...p, budget: 0.01, tastes: [], loved: new Set() })
}

export interface Alternative { recipe: string; cost: number; score: number }

/** Dinners that could go in one slot, best fit first, each with what it does to the week's total. */
export function alternatives(all: Candidate[], p: PlanRules, slot: string): Alternative[] {
  const night = p.nights.find((n) => n.slot === slot)
  if (!night) return []
  const others = p.nights.filter((n) => n.slot !== slot && n.fixed).flatMap((n) => { const c = all.find((x) => x.recipe.id === n.fixed); return c ? [{ n, c }] : [] })
  const taken = new Set(p.nights.map((n) => n.fixed).filter(Boolean) as string[])
  const counts: Partial<Record<MainGroup, number>> = {}
  const cuisines: Record<string, number> = {}, forms: Record<string, number> = {}
  for (const { c } of others) { const g = groupOf(c.recipe); counts[g] = (counts[g] ?? 0) + 1; cuisines[c.recipe.cuisine] = (cuisines[c.recipe.cuisine] ?? 0) + 1; forms[c.recipe.form] = (forms[c.recipe.form] ?? 0) + 1 }
  const coster = new Coster(p.basket)
  const dishes = others.map(({ n, c }) => ({ recipe: c.recipe, portions: n.portions }))
  const now = p.nights.find((n) => n.slot === slot)?.fixed
  const current = now && all.find((x) => x.recipe.id === now)
  const withNow = current ? [...dishes, { recipe: current.recipe, portions: night.portions }] : dishes
  coster.settle(withNow)
  const base = coster.total(withNow)
  const near = others.filter(({ n }) => Math.abs(n.day - night.day) === 1).map(({ c }) => c)
  const rand = rng(p.seed)
  return mixed(all.filter(({ recipe: r }) => !taken.has(r.id) && !p.blocked.has(r.id) && canCook(r, p.kit) && r.spice <= p.maxSpice && p.cuisines[r.cuisine] !== 'never')
    .map((c) => {
      const r = c.recipe
      const g = groupOf(r)
      let s = 0
      if (p.tastes.length) s += (p.tastes.reduce((t, x) => t + suits(x, r, c.n), 0) / p.tastes.length) * 1.7
      if (p.loved.has(r.id)) s += 0.6
      if (p.cuisines[r.cuisine] === 'more') s += 0.6
      if (p.cuisines[r.cuisine] === 'less') s -= 0.8
      if (p.kidFriendly && !r.tags.includes('family')) s -= 0.4
      const ago = p.eaten.get(r.id)
      if (ago !== undefined && ago <= p.repeatWeeks) s -= 2.5
      if ((counts[g] ?? 0) >= p.most[g]) s -= 3
      const same = cuisines[r.cuisine] ?? 0, want = p.weekly[r.cuisine]
      s -= (want ? Math.max(0, same + 1 - want[1]) * 2 : same * 0.7) + (forms[r.form] ?? 0) * 0.35
      // The last dinner from a kitchen they want every week is best swapped for another from it.
      if (want && same < want[0]) s += 1.5
      if (near.some((x) => groupOf(x.recipe) === g)) s -= 0.6
      if (timeOn(r, p.kit) > night.mins) s -= 2.5
      s += weatherFit(r, p.month) * 0.2 + rand() * 0.6
      const cost = coster.total([...dishes, { recipe: r, portions: night.portions }]) - base
      s -= Math.max(0, cost) * 0.12
      return { recipe: r.id, cost: Math.round(cost * 100) / 100, score: s, r }
    })
    .sort((a, b) => b.score - a.score))
}

/** Best first, but without four soups in a row: each dinner marks down the next few that are like it. */
function mixed(list: (Alternative & { r: Recipe })[]): Alternative[] {
  const left = [...list], out: typeof list = []
  while (left.length && out.length < 60) {
    const last = out.slice(-6).map((x) => x.r)
    const now = left.slice(0, 80).map(({ r, score }) => last.reduce((s, x) => s - (x.form === r.form ? 0.55 : 0) - (x.cuisine === r.cuisine ? 0.5 : 0) - (groupOf(x) === groupOf(r) ? 0.2 : 0), score))
    out.push(...left.splice(now.indexOf(Math.max(...now)), 1))
  }
  return [...out, ...left].map(({ recipe, cost, score }) => ({ recipe, cost, score }))
}
