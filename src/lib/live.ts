import { plain } from './items.ts'
import { asSold, itemSize, plainEnough } from './match.ts'
import { estimate, isMeat, shopBy, type HalalRules, type Shop, type ShopId } from './shops.ts'
import { sizeOf } from './size.ts'
import type { Ingredient } from './types.ts'
import { isoDay } from './weeks.ts'

/** One product somebody saw at one shop, with its price. */
export interface Found {
  shop: ShopId
  name: string
  /** Who makes it, where the shop's name for it doesn't say. */
  brand?: string
  price: number
  /** What it costs with the shop's loyalty card, when that's less. */
  offer?: number
  /** "Any 2 for £5." */
  multi?: Multi
  /** The offer's last day, like 2026-12-31. */
  until?: string
  /** As the shop writes it: "500g", "4 x 400g", "each". Loose things can be priced "per kg". */
  size?: string
  url?: string
  /** When somebody last saw this price. */
  at: string
  /** The barcode. */
  code?: string
  /** It came from the free daily list. */
  day?: true
}

export interface Multi { n: number; price: number; /** It needs the shop's loyalty card. */ card?: true }
export const PER_KG = 'per kg'

/** What one product would cost this household. */
export interface Deal {
  /** Which product it is, so its price can be found again. */
  id: string
  name: string
  /** Its size, as the shop writes it. */
  said?: string
  price: number
  /** The price is with the shop's loyalty card, and this is what it is without. */
  full?: number
  /** What it would be with a loyalty card the household hasn't got. */
  offer?: number
  multi?: Multi
  /** The last day of any of those. */
  until?: string
  url?: string
  at: string
}
/** A product that will do for an ingredient, with its size in the ingredient's own unit. */
export interface LivePack extends Deal { size: number; label: string; day?: true }
/** What one shop sells an ingredient in, with real prices. Empty when it was looked for and not found. */
export interface LivePacks { at: string; packs: LivePack[] }

/** Its name with the maker's on the front. One shop can sell five different things called "Coconut Milk". */
export const inFull = (f: Pick<Found, 'name' | 'brand'>) => (f.brand ? `${f.brand} ${f.name}` : f.name)

/** What to ask the server for: one thing at one shop, "halal.chicken-breast@tesco", or without a shop, at all of them at once. */
export const askFor = (id: string, shop?: ShopId) => (shop ? `${id}@${shop}` : id)
export const askedFor = (key: string) => { const [id, shop] = key.split('@'); return { id, shop: shop as ShopId | undefined } }

/** One lookup's results: what was asked for, when, and everything it turned up. */
export type Looked = [key: string, at: number, found: Found[]]

/** What the server says about prices. */
export interface PriceNews {
  /** Whether a price service has been set up. */
  on: boolean
  from?: { name: string; url: string; shops: ShopId[] }
  /** Free lookups left this month, and about how many there are to start with. */
  left?: number
  of?: number
  /** Why it stopped early: the key was refused, the service is having trouble, or the free lookups have run out. */
  why?: 'key' | 'trouble' | 'spent'
  prices: Looked[]
}

/** Everyday things at four shops, read every morning and given away. */
export interface DayList { at: number; found: Found[] }
export const DAY_LIST = { name: 'Yappman Data', title: 'UK Supermarket Prices: Daily 212-Item Basket', url: 'https://data.yappman.com/', licence: 'https://creativecommons.org/licenses/by/4.0/' }

/** Most things to ask about at once. */
export const AT_ONCE = 8
/** An older price than this isn't worth showing. */
export const TOO_OLD = 60

/** How many days before it's worth looking again. Longer as the free lookups run down. */
export const lookAgain = (left: number, of: number) => (left > of / 2 ? 10 : left > of / 5 ? 21 : 45)
/** And how many when somebody taps to ask. */
export const AGAIN = 2

/** Drops everything that isn't the thing itself, so there's less to keep and share. */
export function trim(i: Ingredient, found: Found[]): Found[] {
  const shops = new Map<ShopId, number>()
  return found.map((f) => ({ f, off: plainEnough(f.name, i, f.brand) })).filter((x) => x.off !== null && shopBy[x.f.shop]).sort((a, b) => a.off! - b.off!).map((x) => x.f)
    .filter((f) => { const n = (shops.get(f.shop) ?? 0) + 1; shops.set(f.shop, n); return n <= 10 })
}

/** A product's page says which one it is, however the name's written. */
export const seenId = (f: Found) => `${f.shop} ${f.url?.split(/[?#]/)[0].split('/').filter(Boolean).at(-1) ?? plain(inFull(f)).trim()}`
/** Barcodes are written with and without the noughts on the front. */
export const codeId = (shop: ShopId, code: string) => `${shop} #${code.replace(/^0+/, '')}`
/** Puts newer sightings with older ones. Where the same product's in both, the latest price wins. */
export function mix<T extends Found>(old: T[], fresh: T[]): T[] {
  const by = new Map<string, T>()
  for (const f of [...old, ...fresh]) { const k = seenId(f); const b = by.get(k); if (!b || f.at >= b.at) by.set(k, f) }
  return [...by.values()]
}

/** What's been seen for one thing, when it was last looked up, and when each shop was asked. It's shared with the household, so every phone works out the same list. */
export interface Row { at: number; found: Found[]; asked?: Partial<Record<ShopId, number>> }

/** Adds an answer to what's known, except about shops that have been asked since. Nothing at all from one shop means it's gone, but a look round every shop doesn't show everything. */
export function answer(old: Row, shops: ShopId[], at: number, found: Found[]): Row | null {
  const newer = shops.filter((s) => at > (old.asked?.[s] ?? 0))
  if (!newer.length) return null
  const fresh = found.filter((f) => newer.includes(f.shop)), gone = shops.length === 1 ? newer : fresh.map((f) => f.shop)
  return { at: Math.max(at, old.at), found: mix(old.found.filter((f) => f.day || !gone.includes(f.shop)), fresh), asked: { ...old.asked, ...Object.fromEntries(newer.map((s) => [s, at])) } }
}

/** What something has to cost to be worth one of the free lookups. The fewer are left, the dearer. */
const worth = (left: number, of: number) => (left > of / 2 ? 0.5 : left > of / 5 ? 1 : 2)
/** The ones to look up, dearest first, because that's where a wrong guess matters most. */
export const worthwhile = <T extends { cost: number }>(things: T[], left: number, of: number): T[] => [...things].sort((a, b) => b.cost - a.cost).filter((x, n) => n < left && x.cost >= worth(left - n, of))

/** Offers come and go. One with no last day counts for two weeks after it was seen. */
const stillOn = (f: Found, now: number) => (f.until ? f.until >= isoDay(new Date(now)) : Date.parse(f.at) > now - 14 * 864e5)

/** What it costs with the loyalty cards this household has. */
export function dealOf(f: Found, cards: ShopId[], now = Date.now()): Deal {
  const mine = cards.includes(f.shop), on = stillOn(f, now)
  const less = on && !!f.offer && f.offer < f.price, multi = on && f.multi && f.size !== PER_KG && f.multi.price < f.multi.n * f.price ? f.multi : undefined
  return {
    id: seenId(f), name: inFull(f), price: less && mine ? f.offer! : f.price, at: f.at,
    ...(less ? (mine ? { full: f.price } : { offer: f.offer }) : {}), ...(multi ? { multi } : {}), ...((less || multi) && f.until ? { until: f.until } : {}),
    ...(f.size ? { said: f.size } : {}), ...(f.url ? { url: f.url } : {}),
  }
}

export const NOT_HALAL = /\b(pork|bacon|hams?|gammon|lard|chorizo|pancetta|prosciutto|salami|pepperoni|gelatine|beer|ale|brandy|rum|sherry|wine(?! vinegar)|cider(?! vinegar))\b/i

/** "Mixed Peppers" with no size is one of the usual packs, and the price says which. */
function usualPack(i: Ingredient, f: Found, shop: Shop): { size: number; label: string } | null {
  if (i.unit !== 'ea' || sizeOf(f.size ?? '') || sizeOf(f.name)) return null
  const [best] = i.packs.map((p) => ({ p, off: Math.abs(Math.log(f.price / estimate(i, p, shop))) })).sort((a, b) => a.off - b.off)
  return best?.off < 0.4 ? { size: best.p.size, label: best.p.size === 1 ? 'each' : best.p.label } : null
}

/**
 * Turns search results into packs we can shop with. It would rather miss a
 * price than show the wrong one, so only the plain thing counts, in a size we
 * understand, at a price that's believable. Loyalty prices only count at
 * shops the household has a card for.
 */
export function readFound(i: Ingredient, found: Found[], halal: HalalRules, cards: ShopId[] = [], now = Date.now()): Map<ShopId, LivePacks> {
  const by = new Map<ShopId, { off: number; pack: LivePack }[]>()
  for (const f of found) {
    const shop = shopBy[f.shop], name = inFull(f)
    if (!shop || !(f.price > 0) || !f.name) continue
    if (halal.on && (NOT_HALAL.test(name) || (isMeat(i) && !(halal.shops.includes(f.shop) && /\bhalal\b/i.test(name))))) continue
    const off = plainEnough(f.name, i, f.brand)
    if (off === null || !asSold(f.name, i, off)) continue
    // Where we count things, a price by weight becomes a price for one.
    const share = f.size === PER_KG && i.unit === 'ea' && i.each ? i.each / 1000 : 1
    const s = itemSize(i, f.size !== PER_KG ? f.size ?? '' : share < 1 ? '1 each' : '1kg', f.name) ?? usualPack(i, f, shop)
    if (!s) continue
    // Ten times the usual price for the size means we've matched the wrong thing.
    const near = i.packs.length ? i.packs.reduce((a, b) => (Math.abs(Math.log(b.size / s.size)) < Math.abs(Math.log(a.size / s.size)) ? b : a)) : null
    if (near) { const k = (f.price * share) / s.size / (estimate(i, near, shop) / near.size); if (k > 3.2 || k < 0.28) continue }
    const pack: LivePack = { ...dealOf(f, cards, now), size: s.size, label: s.label, ...(f.day ? { day: f.day } : {}) }
    if (share < 1) for (const k of ['price', 'full', 'offer'] as const) if (pack[k]) pack[k] = Math.max(0.01, Math.round(pack[k] * share * 100) / 100)
    const list = by.get(f.shop) ?? []
    if (!list.length) by.set(f.shop, list)
    list.push({ off, pack })
  }
  const out = new Map<ShopId, LivePacks>()
  for (const [shop, all] of by) {
    const plain = all.filter((x) => x.off < 1)
    const cheapest = new Map<number, (typeof all)[number]>()
    for (const x of plain.length ? plain : all) { const b = cheapest.get(x.pack.size); if (!b || x.pack.price < b.pack.price) cheapest.set(x.pack.size, x) }
    // The sizes people usually buy first, so there's a small one and a big one to choose from.
    const far = (size: number) => Math.min(...i.packs.map((p) => Math.abs(Math.log(p.size / size))), i.packs.length ? Infinity : 0)
    const best = [...cheapest.values()].sort((a, b) => far(a.pack.size) - far(b.pack.size) || a.pack.price / a.pack.size - b.pack.price / b.pack.size).slice(0, 5)
    out.set(shop, { at: best.map((x) => x.pack.at).sort()[0], packs: best.map((x) => x.pack).sort((a, b) => a.size - b.size) })
  }
  return out
}
