import { itemSize, plainEnough } from './match.ts'
import { estimate, isMeat, shopBy, type HalalRules, type ShopId } from './shops.ts'
import type { Ingredient } from './types.ts'

/** One thing a price search turned up. */
export interface Found {
  shop: ShopId
  name: string
  price: number
  /** As the shop writes it: "500g", "4 x 400g", "each". */
  size?: string
  url?: string
  /** When somebody last saw this price. */
  at: string
  /** The barcode. */
  code?: string
  /** Only with the shop's loyalty card. */
  card?: boolean
}

export interface LivePack { name: string; size: number; label: string; price: number; url?: string; code?: string; card?: true }
/** What one shop sells an ingredient in, with real prices. Empty when it was looked for and not found. */
export interface LivePacks { at: string; packs: LivePack[] }

/** One lookup's results: what was looked for, when, and everything it turned up. */
export type Looked = [id: string, at: number, found: Found[]]

/** What the server says about prices. */
export interface PriceNews {
  /** Whether a price service has been set up. */
  on: boolean
  from?: { name: string; url: string }
  /** Free lookups left this month, and how many there are to start with. */
  left?: number
  of?: number
  /** Why it stopped early: the key was refused, the service is having trouble, or the free lookups have run out. */
  why?: 'key' | 'trouble' | 'spent'
  prices: Looked[]
}

/** Most things to ask about at once. */
export const AT_ONCE = 8
/** An older price than this isn't worth showing. */
export const TOO_OLD = 60

/** How many days before it's worth looking again. Longer as the free lookups run down. */
export const lookAgain = (left: number, of: number) => (left > of / 2 ? 10 : left > of / 5 ? 21 : 45)

/** Drops everything that isn't the thing itself, so there's less to keep and share. */
export function trim(i: Ingredient, found: Found[]): Found[] {
  const shops = new Map<ShopId, number>()
  return found.map((f) => ({ f, off: plainEnough(f.name, i) })).filter((x) => x.off !== null && shopBy[x.f.shop]).sort((a, b) => a.off! - b.off!).map((x) => x.f)
    .filter((f) => { const n = (shops.get(f.shop) ?? 0) + 1; shops.set(f.shop, n); return n <= 10 })
}

const NOT_HALAL = /\b(pork|bacon|hams?|gammon|lard|chorizo|pancetta|prosciutto|salami|pepperoni|gelatine|beer|ale|brandy|rum|sherry|wine(?! vinegar)|cider(?! vinegar))\b/i

/**
 * Turns search results into packs we can shop with. It would rather miss a
 * price than show the wrong one, so only the plain thing counts, in a size we
 * understand, at a price that's believable.
 */
export function readFound(i: Ingredient, found: Found[], halal: HalalRules): Map<ShopId, LivePacks> {
  const by = new Map<ShopId, { off: number; pack: LivePack; at: string }[]>()
  for (const f of found) {
    const shop = shopBy[f.shop]
    if (!shop || !(f.price > 0) || !f.name) continue
    if (halal.on && (NOT_HALAL.test(f.name) || (isMeat(i) && !(halal.shops.includes(f.shop) && /\bhalal\b/i.test(f.name))))) continue
    const off = plainEnough(f.name, i)
    if (off === null) continue
    const s = itemSize(i, f.size ?? '', f.name)
    if (!s) continue
    // Ten times the usual price for the size means we've matched the wrong thing.
    const near = i.packs.length ? i.packs.reduce((a, b) => (Math.abs(Math.log(b.size / s.size)) < Math.abs(Math.log(a.size / s.size)) ? b : a)) : null
    if (near) { const k = f.price / s.size / (estimate(i, near, shop) / near.size); if (k > 3.2 || k < 0.28) continue }
    const pack: LivePack = { name: f.name, size: s.size, label: s.label, price: f.price, ...(f.url ? { url: f.url } : {}), ...(f.code ? { code: f.code } : {}), ...(f.card ? { card: true as const } : {}) }
    const list = by.get(f.shop) ?? []
    if (!list.length) by.set(f.shop, list)
    list.push({ off, pack, at: f.at })
  }
  const out = new Map<ShopId, LivePacks>()
  for (const [shop, all] of by) {
    const plain = all.filter((x) => x.off < 1)
    const cheapest = new Map<number, (typeof all)[number]>()
    for (const x of plain.length ? plain : all) { const b = cheapest.get(x.pack.size); if (!b || x.pack.price < b.pack.price) cheapest.set(x.pack.size, x) }
    // The sizes people usually buy first, so there's a small one and a big one to choose from.
    const far = (size: number) => Math.min(...i.packs.map((p) => Math.abs(Math.log(p.size / size))), i.packs.length ? Infinity : 0)
    const best = [...cheapest.values()].sort((a, b) => far(a.pack.size) - far(b.pack.size) || a.pack.price / a.pack.size - b.pack.price / b.pack.size).slice(0, 5)
    out.set(shop, { at: best.map((x) => x.at).sort()[0], packs: best.map((x) => x.pack).sort((a, b) => a.size - b.size) })
  }
  return out
}
