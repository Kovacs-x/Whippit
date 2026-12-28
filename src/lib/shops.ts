import RANGES from '../data/ranges.json' with { type: 'json' }
import type { Ingredient, Pack } from './types.ts'

export type ShopId =
  | 'tesco' | 'sainsburys' | 'asda' | 'morrisons' | 'aldi' | 'lidl'
  | 'waitrose' | 'mands' | 'ocado' | 'coop' | 'iceland' | 'butcher'

export interface Shop {
  id: ShopId
  name: string
  /** For the coloured dot and tab. */
  colour: string
  ink: string
  /** How this shop's prices usually compare with Tesco, for goods it doesn't price-match. */
  level: number
  /** The same for everyday lines most shops price-match. */
  matched: number
  /** Smaller shops don't carry the less common ingredients. */
  small?: boolean
  meatOnly?: boolean
  /**
   * The loyalty scheme with lower prices there, and what you need to get them.
   * Asda's and M&S's pay you back later instead, so they don't change a price.
   */
  card?: { name: string; need: string }
  search?: (q: string) => string
}

const q = encodeURIComponent

/**
 * Price levels come from Which?'s November 2026 comparison of 83 everyday items.
 * M&S, Co-op and Iceland weren't in it, so theirs are our own estimates.
 */
export const SHOPS: Shop[] = [
  { id: 'tesco', name: 'Tesco', colour: '#0A4EA2', ink: '#fff', level: 1, matched: 1, card: { name: 'Clubcard', need: 'a Clubcard' }, search: (s) => `https://www.tesco.com/groceries/en-GB/search?query=${q(s)}` },
  { id: 'sainsburys', name: 'Sainsbury’s', colour: '#E96A0C', ink: '#1d0d00', level: 1.02, matched: 1, card: { name: 'Nectar', need: 'a Nectar card' }, search: (s) => `https://www.sainsburys.co.uk/gol-ui/SearchResults/${q(s)}` },
  { id: 'asda', name: 'Asda', colour: '#4E8F2B', ink: '#fff', level: 0.97, matched: 1, search: (s) => `https://www.asda.com/groceries/search/${q(s)}` },
  { id: 'morrisons', name: 'Morrisons', colour: '#F4C400', ink: '#1c1a00', level: 1.02, matched: 1, card: { name: 'More Card', need: 'a More Card' }, search: (s) => `https://groceries.morrisons.com/search?q=${q(s)}` },
  { id: 'aldi', name: 'Aldi', colour: '#1C2C6B', ink: '#fff', level: 0.8, matched: 1, small: true, search: (s) => `https://www.aldi.co.uk/results?q=${q(s)}` },
  { id: 'lidl', name: 'Lidl', colour: '#D5202C', ink: '#fff', level: 0.81, matched: 1, small: true, card: { name: 'Lidl Plus', need: 'Lidl Plus' }, search: (s) => `https://www.lidl.co.uk/q/search?q=${q(s)}` },
  { id: 'waitrose', name: 'Waitrose', colour: '#53703B', ink: '#fff', level: 1.2, matched: 1.25, card: { name: 'myWaitrose', need: 'myWaitrose' }, search: (s) => `https://www.waitrose.com/ecom/shop/search?searchTerm=${q(s)}` },
  { id: 'mands', name: 'M&S', colour: '#232323', ink: '#fff', level: 1.18, matched: 1.15, small: true, search: (s) => `https://www.ocado.com/search?q=${q(`M&S ${s}`)}` },
  { id: 'ocado', name: 'Ocado', colour: '#5B2A86', ink: '#fff', level: 1.1, matched: 1.08, search: (s) => `https://www.ocado.com/search?q=${q(s)}` },
  { id: 'coop', name: 'Co-op', colour: '#0E9DC2', ink: '#00222c', level: 1.28, matched: 1.3, small: true, card: { name: 'Co-op Member', need: 'Co-op membership' }, search: (s) => `https://www.coop.co.uk/products/search?query=${q(s)}` },
  { id: 'iceland', name: 'Iceland', colour: '#B81F24', ink: '#fff', level: 1.03, matched: 1.1, small: true, card: { name: 'Bonus Card', need: 'a Bonus Card' }, search: (s) => `https://www.iceland.co.uk/search?q=${q(s)}` },
  { id: 'butcher', name: 'Halal Butcher', colour: '#8A3B2E', ink: '#fff', level: 0.93, matched: 0.93, meatOnly: true },
]

export const shopBy = Object.fromEntries(SHOPS.map((s) => [s.id, s])) as Record<ShopId, Shop>

export interface HalalRules { on: boolean; shops: ShopId[] }

export const isMeat = (i: Pick<Ingredient, 'aisle'>) => i.aisle === 'meat'

/** Can this be bought there? Halal households only get meat from the shops they trust for it. */
export function sells(shop: Shop, i: Ingredient, halal: HalalRules): boolean {
  if (isMeat(i)) return halal.on ? halal.shops.includes(shop.id) : shop.id !== 'butcher' || halal.shops.includes('butcher')
  if (shop.meatOnly || i.homemade) return false
  return !(i.rare && shop.small) || seenAt(shop.id, i)
}

const ranges = new Map(Object.entries(RANGES).map(([shop, r]) => [shop, { has: new Set<string>(r.has), not: new Set<string>(r.not) }]))
/** An unusual thing that this shop's own product list shows it does sell. */
const seenAt = (shop: ShopId, i: Pick<Ingredient, 'id'>) => !!ranges.get(shop)?.has.has(i.id)
/** We'd expect them to sell it, but it isn't in the list of their products. The lists have gaps, so it's a maybe. */
export const doubtful = (shop: ShopId, i: Pick<Ingredient, 'id'>) => !!ranges.get(shop)?.not.has(i.id)
/** Worth paying this much more to get something from a shop that surely has it. */
export const DOUBT = 1

/** Our starting guess, used until a real price is known. */
export function estimate(i: Ingredient, pack: Pack, shop: Shop): number {
  const p = pack.price * (i.matched && !isMeat(i) ? shop.matched : shop.level)
  return p < 1 ? Math.round(p * 100) / 100 : Math.round(p * 20) / 20
}
