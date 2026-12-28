import type { Ingredient, Recipe } from './types.ts'
import { ANY_SIZE, canMiss, choosePacks, needsCard, packsAt, unitCost, unsureAt, type PackChoice, type PriceBook } from './prices.ts'
import { DOUBT, shopBy, type ShopId } from './shops.ts'

export interface Dish {
  /** Day number, with "+" for a second dish the same night. */
  slot: string
  recipe: Recipe
  /** Portions to cook. */
  portions: number
}

export interface NeedUse { slot: string; recipe: string; qty: number }
export interface Need { id: string; qty: number; uses: NeedUse[] }

export function needsOf(dishes: Dish[]): Map<string, Need> {
  const out = new Map<string, Need>()
  for (const d of dishes) {
    const k = d.portions / d.recipe.serves
    for (const l of d.recipe.lines) {
      let n = out.get(l.id)
      if (!n) out.set(l.id, (n = { id: l.id, qty: 0, uses: [] }))
      n.qty += l.qty * k
      const last = n.uses.at(-1)
      if (last?.slot === d.slot && last.recipe === d.recipe.id) last.qty += l.qty * k
      else n.uses.push({ slot: d.slot, recipe: d.recipe.id, qty: l.qty * k })
    }
  }
  return out
}

export interface BasketRules {
  find: (id: string) => Ingredient | undefined
  shops: ShopId[]
  book: PriceBook
  /** Most supermarkets to visit in a week. The butcher is counted separately. */
  maxShops: number
  /** What another supermarket has to save before it's used. Nothing means they all are. */
  minSaving: number
  have: ReadonlyMap<string, number>
  always: ReadonlySet<string>
  got: ReadonlySet<string>
  pins: ReadonlyMap<string, ShopId>
}

export interface Option { shop: ShopId; choice: PackChoice; /** It isn't in the list we have of their products. */ unsure?: boolean }
/** What an option counts as when choosing between shops. */
const weigh = (o: Option) => o.choice.cost + (o.unsure ? DOUBT : 0)

export interface BasketItem {
  id: string
  need: number
  uses: NeedUse[]
  /** Already in the kitchen. */
  have: number
  buy: number
  /** "make" is for what no supermarket sells, once it's run out. */
  status: 'buy' | 'have' | 'cupboard' | 'make'
  shop: ShopId | null
  choice: PackChoice | null
  cost: number
  options: Option[]
  /** What will be over at the end of the week. */
  left: number
}

export interface Basket {
  items: BasketItem[]
  total: number
  /** Value of the food that gets eaten this week. */
  used: number
  shops: { shop: ShopId; total: number; count: number }[]
  /** What the whole list costs at one supermarket, cheapest first. */
  alone: { shop: ShopId; total: number; missing: number }[]
  /** What going to more than one supermarket saves. */
  saving: number
  /** Things none of the chosen shops usually sell. */
  missing: string[]
}

const MISSING = 40
const pence = (n: number) => Math.round(n * 100) / 100

export function* subsets<T>(all: T[], most: number, from = 0, picked: T[] = []): Generator<T[]> {
  if (picked.length) yield picked
  if (picked.length === most) return
  for (let i = from; i < all.length; i++) yield* subsets(all, most, i + 1, [...picked, all[i]])
}

/** What a halal butcher has to save when a supermarket's got the meat too. We can only guess at its prices, so it has to look a good deal cheaper. */
const BUTCHER = 4
/**
 * Which shops to visit, given what each item costs in each of them. The household
 * picked them to be used, so another supermarket only has to save something, unless
 * they've said how much. `doubts` lists shops that might not have an item, which
 * steers the choice between equal trips but is never a reason for a longer one.
 */
export function pickShops(costs: Map<ShopId, number>[], shops: ShopId[], pinned: Set<ShopId>, maxShops: number, minSaving: number, doubts?: Set<ShopId>[]): ShopId[] {
  const markets = shops.filter((s) => !shopBy[s].meatOnly)
  const butcher = shops.filter((s) => shopBy[s].meatOnly)
  const must = [...pinned].filter((s) => markets.includes(s))
  const stop = Math.max(0.01, minSaving)
  /** The best trip to one supermarket, then to one and the butcher, then to two and so on. */
  const best: ({ shops: ShopId[]; score: number; cash: number } | undefined)[] = []
  const consider = (set: ShopId[], meat: boolean) => {
    const kind = set.length * 2 + (meat ? -1 : 0), now = best[kind]
    let score = 0
    let cash = 0
    for (let k = 0; k < costs.length; k++) {
      let low = MISSING
      let pay = MISSING
      for (const s of set) {
        const v = costs[k].get(s)
        if (v === undefined) continue
        const w = doubts?.[k].has(s) ? v + DOUBT : v
        if (w < low) { low = w; pay = v }
      }
      score += low
      cash += pay
      if (now && score >= now.score) return
    }
    best[kind] = { shops: set, score, cash: cash + (set.length - (meat ? 1 : 0)) * stop + (meat ? Math.max(BUTCHER, stop) : 0) }
  }
  const sets: Iterable<ShopId[]> = markets.length ? subsets(markets, Math.max(maxShops, must.length, 1)) : [[]]
  for (const set of sets) {
    if (must.some((s) => !set.includes(s))) continue
    if (set.length && !pinned.has('butcher')) consider(set, false)
    for (const b of butcher) consider([...set, b], true)
  }
  let pick: { shops: ShopId[]; cash: number } | undefined
  for (const b of best) if (b && (!pick || b.cash <= pick.cash + 0.001)) pick = b
  return pick?.shops ?? shops.slice(0, 1)
}

export function buildBasket(needs: Map<string, Need>, r: BasketRules): Basket {
  const items: BasketItem[] = []
  for (const n of needs.values()) {
    const i = r.find(n.id)
    if (!i) continue
    const base = { id: n.id, need: n.qty, uses: n.uses, shop: null, choice: null, cost: 0, options: [], left: 0 }
    if (r.always.has(n.id)) { items.push({ ...base, have: n.qty, buy: 0, status: 'cupboard' }); continue }
    const have = r.got.has(n.id) ? n.qty : Math.min(r.have.get(n.id) ?? 0, n.qty)
    const buy = n.qty - have
    // A few grams short isn't worth a trip.
    if (buy <= n.qty * 0.05 + 0.01) { items.push({ ...base, have: n.qty, buy: 0, status: 'have', left: Math.max(0, (r.have.get(n.id) ?? 0) - n.qty) }); continue }
    if (i.homemade) { items.push({ ...base, have, buy, status: 'make' }); continue }
    const options: Option[] = []
    for (const shop of r.shops) {
      const choice = choosePacks(packsAt(i, shop, r.book), buy, canMiss(i, buy))
      if (choice) options.push({ shop, choice, ...(unsureAt(i, shop, r.book) ? { unsure: true } : {}) })
    }
    options.sort((a, b) => weigh(a) - weigh(b))
    items.push({ ...base, have, buy, status: 'buy', options })
  }
  const buying = items.filter((x) => x.status === 'buy')
  const able = buying.map((x) => {
    const pin = r.pins.get(x.id)
    const pinned = pin && x.options.find((o) => o.shop === pin)
    return pinned ? [pinned] : x.options
  })
  const costs = able.map((o) => new Map(o.map((x) => [x.shop, x.choice.cost])))
  const doubts = able.map((o) => new Set(o.filter((x) => x.unsure).map((x) => x.shop)))
  const pinned = new Set<ShopId>()
  for (const x of buying) { const p = r.pins.get(x.id); if (p && x.options.some((o) => o.shop === p)) pinned.add(p) }
  const chosen = pickShops(costs, r.shops, pinned, r.maxShops, r.minSaving, doubts)

  const missing: string[] = []
  let used = 0
  for (const x of buying) {
    const pin = r.pins.get(x.id)
    const from = x.options.find((o) => o.shop === pin) ?? x.options.find((o) => chosen.includes(o.shop))
    if (!from) { missing.push(x.id); continue }
    x.shop = from.shop
    x.choice = from.choice
    x.cost = from.choice.cost
    x.left = from.choice.size >= ANY_SIZE ? 0 : Math.max(0, from.choice.size + x.have - x.need)
  }
  for (const x of items) {
    const i = r.find(x.id)!
    if (x.status === 'cupboard' || x.status === 'make') continue
    used += x.choice && x.choice.size >= ANY_SIZE ? x.cost : x.choice ? Math.min(1, x.buy / x.choice.size) * x.cost + x.have * (unitCost(i, x.need, r.shops, r.book) ?? 0) : x.need * (unitCost(i, x.need, r.shops, r.book) ?? 0)
  }

  const byShop = new Map<ShopId, { total: number; count: number }>()
  for (const x of buying) if (x.shop) {
    const t = byShop.get(x.shop) ?? { total: 0, count: 0 }
    t.total += x.cost
    t.count++
    byShop.set(x.shop, t)
  }
  const total = pence(buying.reduce((t, x) => t + x.cost, 0))

  const butchers = r.shops.filter((s) => shopBy[s].meatOnly)
  const alone = r.shops.filter((s) => !shopBy[s].meatOnly).map((shop) => {
    let sum = 0
    let gone = 0
    for (const x of buying) {
      const o = x.options.find((y) => y.shop === shop) ?? x.options.find((y) => butchers.includes(y.shop))
      if (o) sum += o.choice.cost
      else gone++
    }
    return { shop, total: pence(sum), missing: gone }
  }).sort((a, b) => a.missing - b.missing || a.total - b.total)
  const full = alone.find((a) => a.missing === missing.length)
  const markets = [...byShop.keys()].filter((s) => !shopBy[s].meatOnly)

  return {
    items, total, used: pence(used), missing, alone,
    shops: r.shops.filter((s) => byShop.has(s)).map((shop) => ({ shop, total: pence(byShop.get(shop)!.total), count: byShop.get(shop)!.count })),
    saving: markets.length > 1 && full ? Math.max(0, pence(full.total - total)) : 0,
  }
}

export interface Trip { shops: ShopId[]; total: number; missing: number; /** Shops where the total counts on a loyalty card. */ cards: ShopId[] }

/** What the same list would come to on different trips, best first. Pass a basket worked out with every shop allowed. */
export function compareTrips(items: BasketItem[], shops: ShopId[], most: number, minSaving: number): Trip[] {
  const buying = items.filter((x) => x.status === 'buy')
  const markets = shops.filter((s) => !shopBy[s].meatOnly)
  const butchers = shops.filter((s) => shopBy[s].meatOnly)
  const price = (set: ShopId[]): Trip => {
    let total = 0
    let missing = 0
    const cards = new Set<ShopId>()
    for (const x of buying) { const o = x.options.find((y) => set.includes(y.shop)); if (o) { total += o.choice.cost; if (needsCard(o.choice)) cards.add(o.shop) } else missing++ }
    return { shops: set, total: pence(total), missing, cards: [...cards] }
  }
  const out: Trip[] = []
  for (const set of subsets(markets, most)) {
    let best = price(set)
    for (const b of butchers) { const t = price([...set, b]); if (t.missing < best.missing || (t.missing === best.missing && t.total <= best.total - Math.max(BUTCHER, minSaving))) best = t }
    out.push(best)
  }
  // Leave out trips where one of the shops makes no difference.
  return out
    .filter((t) => !out.some((o) => o !== t && o.shops.length < t.shops.length && o.shops.every((s) => t.shops.includes(s)) && o.missing <= t.missing && o.total <= t.total + 0.005))
    .sort((a, b) => a.missing - b.missing || a.total - b.total)
}
