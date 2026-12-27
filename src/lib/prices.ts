import type { LivePack, LivePacks } from './live.ts'
import type { Ingredient, Pack } from './types.ts'
import { doubtful, estimate, isMeat, shopBy, sells, type HalalRules, type ShopId } from './shops.ts'

export type PriceSource = 'you' | 'live' | 'estimate'

export interface KnownPrice { price: number; at: string; source: PriceSource; /** It was the price with the shop's loyalty card. */ card?: true }

/** A real product somebody picked for an ingredient at one shop. */
export interface Product { code?: string; name: string; brand?: string; size: number; price?: number; at?: string; card?: true }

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
  /** The last day of a loyalty price. */
  until?: string
}

export const priceKey = (shop: ShopId, ing: string, size: number) => `${shop}:${ing}:${size}`

export interface PriceBook {
  known: ReadonlyMap<string, KnownPrice>
  products: ReadonlyMap<string, Product>
  /** Packs and prices looked up at each shop, under "tesco:rice". */
  live?: ReadonlyMap<string, LivePacks>
  halal: HalalRules
  /** Shops the household has a loyalty card for. */
  cards?: ShopId[]
  /** The soonest the shopping could be done. Loyalty prices that end before then don't count. */
  day?: string
}

/** Stands for "however much you need" of something we have no pack sizes for. */
export const ANY_SIZE = 1e6

function livePrice(p: LivePack, book: PriceBook): Pick<ShopPack, 'price' | 'card' | 'full' | 'offer' | 'until'> {
  if (p.until && book.day && p.until < book.day) return { price: p.full ?? p.price }
  return { price: p.price, ...(p.full ? { card: true, full: p.full } : {}), ...(p.offer ? { offer: p.offer } : {}), ...(p.until ? { until: p.until } : {}) }
}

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
    const seen = live.packs.map((p): ShopPack => ({ size: p.size, label: p.label, product: p.name, url: p.url, ...(told(p.size) ?? { source: 'live', at: live.at, ...livePrice(p, book) }) }))
    // Prices you've corrected still count, even for a size the search didn't turn up.
    return [...seen, ...i.packs.flatMap((p) => { const k = told(p.size); return k && !seen.some((s) => s.size === p.size) ? [{ ...p, ...k }] : [] })]
  }
  const packs: Pack[] = pick
    ? [{ size: pick.size, label: pick.name, price: guessFor(i, pick.size) }]
    : i.packs
  return packs.map((p): ShopPack => {
    const mine = pick && { product: pick.name, picked: true as const }
    const known = told(p.size)
    if (known) return { ...p, ...mine, ...known }
    if (pick?.price != null && (!pick.card || book.cards?.includes(shopId))) return { ...p, ...mine, price: pick.price, source: 'you', at: pick.at, ...(pick.card ? { card: pick.card } : {}) }
    const same = pick && live?.packs.find((l) => (l.code && l.code === pick.code) || l.name === pick.name)
    if (same) return { ...p, ...mine, source: 'live', at: live!.at, url: same.url, ...livePrice(same, book) }
    return { ...p, ...mine, price: estimate(i, p, shop), source: 'estimate' }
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

/** The cheapest way to get this much, give or take what you can do without. */
export function choosePacks(packs: ShopPack[], qty: number, miss: number): PackChoice | null {
  if (!packs.length) return null
  const want = qty - miss
  const sorted = [...packs].sort((a, b) => b.size - a.size)
  let best: { counts: number[]; cost: number; size: number } | null = null
  const counts = sorted.map(() => 0)
  const go = (k: number, left: number, cost: number, size: number) => {
    if (best && cost > best.cost + 1e-9) return
    if (left <= 1e-9) {
      if (!best || cost < best.cost - 1e-9 || size < best.size) best = { counts: [...counts], cost, size }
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
