import { codeId, GUIDE, middle, type Deal, type LivePacks } from './live.ts'
import type { Ingredient, Pack } from './types.ts'
import { doubtful, estimate, isMeat, shopBy, SHOPS, sells, type HalalRules, type ShopId } from './shops.ts'

export type PriceSource = 'you' | 'live' | 'estimate'

export interface KnownPrice { price: number; at: string; source: PriceSource; /** It was the price with the shop's loyalty card. */ card?: true }

/** A real product somebody picked for an ingredient at one shop. `seen` finds its price among the ones that have been checked. */
export interface Product { code?: string; seen?: string; name: string; brand?: string; size: number; price?: number; at?: string; card?: true }

export interface ShopPack extends Pack {
  source: PriceSource
  at?: string
  product?: string
  /** The household chose this exact product. */
  picked?: true
  url?: string
  /** The price needs the shop's loyalty card. */
  card?: true
  /** What it is without the card, when we know. */
  full?: number
  /** What it would be with a loyalty card the household hasn't got. */
  offer?: number
  /** The last day of an offer. */
  until?: string
  /** It's this many of the pack together, on a multi-buy. The size is for all of them. */
  many?: number
}

export const priceKey = (shop: ShopId, ing: string, size: number) => `${shop}:${ing}:${size}`

/** Somewhere to look things up. */
export type Lookup<T> = Pick<ReadonlyMap<string, T>, 'get'>
export interface PriceBook {
  known: ReadonlyMap<string, KnownPrice>
  products: ReadonlyMap<string, Product>
  /** Packs and prices looked up at each shop, under "tesco:rice". */
  live?: Lookup<LivePacks>
  /** Every product with a checked price, by which product it is and by barcode. */
  deals?: Lookup<Deal>
  halal: HalalRules
  /** Shops the household has a loyalty card for. */
  cards?: ShopId[]
  /** The soonest the shopping could be done. Loyalty prices that end before then don't count. */
  day?: string
}

/** Stands for "however much you need" of something we have no pack sizes for. */
export const ANY_SIZE = 1e6

/** What it will be on the day of the shopping. */
export function dealPrice(p: Deal, day = ''): Pick<ShopPack, 'price' | 'card' | 'full' | 'offer' | 'until'> {
  if (p.until && p.until < day) return { price: p.full ?? p.price }
  return { price: p.price, ...(p.full ? { card: true, full: p.full } : {}), ...(p.offer ? { offer: p.offer } : {}), ...(p.until ? { until: p.until } : {}) }
}

/** "Any 2 for £5" is as good as another, bigger pack. */
function multiBuy(p: ShopPack, deal: Deal, shop: ShopId, book: PriceBook): ShopPack[] {
  const m = deal.multi
  if (!m || p.source !== 'live' || (m.card && !book.cards?.includes(shop)) || (deal.until && deal.until < (book.day ?? ''))) return []
  const { card: _, full: __, offer: ___, ...one } = p
  return [{ ...one, size: p.size * m.n, many: m.n, price: m.price, ...(m.card ? { card: true, full: Math.round((p.full ?? p.price) * m.n * 100) / 100 } : {}), ...(deal.until ? { until: deal.until } : {}) }]
}

const moves = new WeakMap<object, Map<string, number>>()
/**
 * How far to move a guess, going by what's really charged for the same thing: at this shop in another size, at the shop most
 * like it, or at the rest. Butchers don't follow the supermarkets, so theirs stay put.
 */
function moved(i: Ingredient, shop: ShopId, book: PriceBook): number {
  if (!book.live || shopBy[shop].meatOnly) return 1
  let known = moves.get(book.live)
  if (!known) moves.set(book.live, (known = new Map()))
  const key = `${shop}:${i.id}`
  let n = known.get(key)
  if (n === undefined) {
    const at = (s: ShopId | undefined) => (s && book.live!.get(`${s}:${i.id}`)?.off) || 0
    n = Math.min(1.6, Math.max(0.6, at(shop) || at(GUIDE[shop]) || middle(SHOPS.map((s) => at(s.id)).filter(Boolean)) || 1))
    known.set(key, n)
  }
  return n
}
/** Our best guess at what a pack costs there today. */
const guess = (i: Ingredient, p: Pack, shop: ShopId, book: PriceBook) => estimate(i, { ...p, price: p.price * moved(i, shop, book) }, shopBy[shop])

/** Everything this shop sells the ingredient in, each with the best price we know. */
export function packsAt(i: Ingredient, shopId: ShopId, book: PriceBook): ShopPack[] {
  const shop = shopBy[shopId]
  // If you've picked a product there, or told us what they charge, then they sell it.
  if (!shop || !(sells(shop, i, book.halal) || (!isMeat(i) && !shop.meatOnly && (book.products.has(`${shopId}:${i.id}`) || i.packs.some((p) => book.known.has(priceKey(shopId, i.id, p.size))))))) return []
  /** A price somebody typed in. One that needed a loyalty card is no use without it. */
  const told = (size: number) => { const k = book.known.get(priceKey(shopId, i.id, size)); return k && (!k.card || book.cards?.includes(shopId)) ? { price: k.price, source: k.source, at: k.at, ...(k.card ? { card: k.card } : {}) } : undefined }
  if (!i.packs.length && !book.products.has(`${shopId}:${i.id}`)) return [{ size: ANY_SIZE, label: 'as much as you need', price: 0, source: 'estimate', ...told(ANY_SIZE) }]
  const pick = book.products.get(`${shopId}:${i.id}`)
  const live = book.live?.get(`${shopId}:${i.id}`)
  if (!pick && live?.packs.length) {
    const seen = live.packs.flatMap((p) => { const one: ShopPack = { size: p.size, label: p.label, product: p.name, url: p.url, ...(told(p.size) ?? { source: 'live', at: p.at, ...dealPrice(p, book.day) }) }; return [one, ...multiBuy(one, p, shopId, book)] })
    // Nobody lists every size. A pint of milk is still for sale when only four pints turned up, so sizes nothing came close to get a guess.
    const near = (size: number) => live.packs.some((l) => Math.abs(Math.log(l.size / size)) < 0.4)
    return [...seen, ...i.packs.flatMap((p): ShopPack[] => { const k = told(p.size); return seen.some((s) => s.size === p.size) ? [] : k ? [{ ...p, ...k }] : near(p.size) ? [] : [{ ...p, price: guess(i, p, shopId, book), source: 'estimate' }] })]
  }
  const packs: Pack[] = pick
    ? [{ size: pick.size, label: pick.name, price: guessFor(i, pick.size) }]
    : i.packs
  return packs.flatMap((p): ShopPack[] => {
    const mine = pick && { product: pick.name, picked: true as const }
    const deal = pick && ((pick.code ? book.deals?.get(codeId(shopId, pick.code)) : undefined) ?? (pick.seen ? book.deals?.get(pick.seen) : undefined))
    const known = told(p.size)
    // A price typed in before this product was picked was for something else.
    if (known && !(deal && known.at < (pick.at ?? ''))) return [{ ...p, ...mine, ...known }]
    if (pick?.price != null && (!pick.card || book.cards?.includes(shopId))) return [{ ...p, ...mine, price: pick.price, source: 'you', at: pick.at, ...(pick.card ? { card: pick.card } : {}) }]
    if (deal) { const one: ShopPack = { ...p, ...mine, source: 'live', at: deal.at, url: deal.url, ...dealPrice(deal, book.day) }; return [one, ...multiBuy(one, deal, shopId, book)] }
    return [{ ...p, ...mine, price: guess(i, p, shopId, book), source: 'estimate' }]
  })
}

/** Whether we're only guessing that a shop sells this. */
export const unsureAt = (i: Ingredient, shop: ShopId, book: PriceBook) => doubtful(shop, i) && !book.live?.get(`${shop}:${i.id}`)?.packs.length && !book.products.has(`${shop}:${i.id}`) && !i.packs.some((p) => book.known.has(priceKey(shop, i.id, p.size)))

/** A fair guess for a pack size we have no figure for: the nearest pack's price per gram, with a small discount for bigger packs. */
function guessFor(i: Ingredient, size: number): number {
  const near = [...i.packs].sort((a, b) => Math.abs(Math.log(a.size / size)) - Math.abs(Math.log(b.size / size)))[0]
  if (!near) return 0
  return near.price * (size / near.size) ** 0.9
}

export interface PackChoice { packs: { pack: ShopPack; count: number }[]; cost: number; size: number }
/** Whether it only costs this with the shop's loyalty card. */
export const needsCard = (c: PackChoice | null | undefined) => !!c?.packs.some((p) => p.pack.card)
/** What the loyalty card takes off. */
export const cardSaves = (c: PackChoice | null | undefined) => (c?.packs ?? []).reduce((n, { pack, count }) => n + (pack.full ? (pack.full - pack.price) * count : 0), 0)

/** How little short you can be without buying another pack: six tomatoes will do where seven were wanted, but six burger buns won't. */
export const canMiss = (i: Pick<Ingredient, 'unit' | 'aisle'>, qty: number) => (i.unit !== 'ea' ? qty * 0.07 : i.aisle === 'veg' && qty > 5 ? qty * 0.15 : 0.05)

/** The cheapest way to get this much, give or take what you can do without. For the same money it's better to have enough, but not more than that. */
export function choosePacks(packs: ShopPack[], qty: number, miss: number): PackChoice | null {
  if (!packs.length) return null
  const want = qty - miss, short = (size: number) => size < qty - 1e-9
  const sorted = [...packs].sort((a, b) => b.size - a.size)
  let best: { counts: number[]; cost: number; size: number } | null = null
  const counts = sorted.map(() => 0)
  const go = (k: number, left: number, cost: number, size: number) => {
    if (best && cost > best.cost + 1e-9) return
    if (left <= 1e-9) {
      if (!best || cost < best.cost - 1e-9 || (short(size) === short(best.size) ? size < best.size : short(best.size))) best = { counts: [...counts], cost, size }
      return
    }
    if (k === sorted.length) return
    const p = sorted[k]
    const most = Math.ceil(left / p.size - 1e-9)
    for (let n = k === sorted.length - 1 ? most : 0; n <= most; n++) {
      counts[k] = n
      go(k + 1, left - n * p.size, cost + n * p.price, size + n * p.size)
    }
    counts[k] = 0
  }
  go(0, Math.max(want, 0.0001), 0, 0)
  const b = best as { counts: number[]; cost: number; size: number } | null
  if (!b) return null
  return { packs: sorted.map((pack, n) => ({ pack, count: b.counts[n] })).filter((x) => x.count > 0), cost: Math.round(b.cost * 100) / 100, size: b.size }
}

/** The best buy with a loyalty card this household hasn't got, when that would be cheaper. */
export function withCard(packs: ShopPack[], now: PackChoice, qty: number, miss: number): PackChoice | null {
  if (!packs.some((p) => p.offer)) return null
  const c = choosePacks(packs.map(({ offer, ...p }) => (offer ? { ...p, price: offer, full: p.price, card: true } : p)), qty, miss)
  return c && c.cost < now.cost - 0.005 ? c : null
}

/** Cost of one gram, ml or piece, bought the way this household would buy it. */
export function unitCost(i: Ingredient, qty: number, shops: ShopId[], book: PriceBook): number | null {
  let best: number | null = null
  for (const s of shops) {
    const packs = packsAt(i, s, book)
    if (!packs.length) continue
    // Judge by the pack you'd really pick up, not a bulk bag for one spoonful.
    const sensible = packs.filter((p) => p.size <= qty * 4)
    const use = sensible.length ? sensible : [packs.reduce((a, b) => (b.size < a.size ? b : a))]
    for (const p of use) { const u = p.price / p.size; if (best === null || u < best) best = u }
  }
  return best
}
