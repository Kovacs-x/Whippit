import type { ShopItem } from './items.ts'
import { notHalal, saysHalal } from './halal.ts'
import { inFull, thing, type Deal, type Found } from './live.ts'
import { titleCase } from './format.ts'
import { shopBy, type ShopId } from './shops.ts'
import { sizeOf } from './size.ts'

/** A product's name with proper apostrophes, sizes and capitals, and without the shop's own name when that's already beside it. */
export function called(name: string, beside?: ShopId | null): string {
  const n = name.replace(/'/g, '’').replace(/(\d) ?[x×] ?(?=\d)/gi, '$1 x ').replace(/(\d ?)(KG|G|ML|CL)\b/g, (_, d: string, u: string) => d + u.toLowerCase()), shop = beside && `${shopBy[beside].name} `
  return titleCase(shop && n.toLowerCase().startsWith(shop.toLowerCase()) ? n.slice(shop.length) : n)
}

/** Which part of a shop's list something belongs in, going by its name. The first that fits wins. */
const AISLES: [string, RegExp][] = [
  ['k', /\b(tea|coffee|juice|squash|cola|lemonade|water)\b/],
  ['c', /\b(cereal|corn flakes|weetabix|porridge|oats|granola|muesli|baked beans|sugar|flour|rice|pasta|spaghetti|penne|fusilli|macaroni|rigatoni|noodles|lentils|chickpeas|kidney beans|chopped tomatoes|coconut milk)\b/],
  ['b', /\b(bread|loaf|bloomer|toastie|rolls?|buns?|bagels?|wraps?|pittas?|naans?)\b/],
  ['s', /\b(oil|sauce|stock|paste|vinegar|ketchup|mayonnaise|mustard|spice|seasoning)\b/],
  ['d', /\b(milk|butter|cheese|cheddar|mozzarella|feta|halloumi|eggs?|yogh?urt|cream)\b/],
  ['m', /\b(chicken|beef|lamb|turkey|duck|mince|steaks?|sausages?|burgers?)\b/],
  ['f', /\b(salmon|cod|haddock|tuna|prawns?|fish|sea bass)\b/],
  ['v', /\b(apples?|bananas?|onions?|potato(es)?|tomato(es)?|carrots?|peppers?|broccoli|cucumbers?|lemons?|limes?|garlic|mushrooms?|spinach|lettuce)\b/],
]
export const aisleOf = (name: string) => AISLES.find(([, words]) => words.test(name.toLowerCase()))?.[0] ?? 'o'

/** A size on the end of a name: "1kg", "1.5 Litre", "6 Pack". */
const END = /[\s,(]+\d+(?:\.\d+)? ?(?:kg|g|ml|cl|l|ltr|litres?|pints?|pack|pk)\)?$/i

/** A product somebody's seen on sale, written like the ones on our own lists. */
export function asItem(f: Found, deal: Deal, aisle = aisleOf(f.name)): ShopItem {
  const whole = inFull(f), full = called(whole, f.shop).trim(), said = sizeOf(f.size ?? ''), tail = full.match(END)?.[0], end = tail ? sizeOf(tail) : ''
  // The size gets its own line, so it needn't be in the name as well.
  const cut = !!end && (!said || (said.replace(/\d+/, '') === end.replace(/\d+/, '') && Math.abs(parseInt(said) / parseInt(end) - 1) < 0.02))
  const counted = said.endsWith('ea') && full.startsWith(`${parseInt(said)} `)
  const [, n, unit] = (cut ? end : sizeOf(full) || counted ? '' : said).match(/^(\d+)(g|ml|ea)$/) ?? []
  const bad = notHalal(whole), halal = saysHalal(whole)
  return {
    code: f.code ?? deal.id, name: cut ? full.slice(0, -tail!.length) : full, brand: '', ...(n ? { size: Number(n), unit: unit as ShopItem['unit'] } : {}), aisle, deal, brandwide: false,
    halal, avoid: !bad ? null : /beer|ale|brandy|rum|sherry|wine|cider/i.test(bad) ? 'alcohol' : 'pork', meat: aisle === 'm' && !halal,
  }
}

/** Something that's been seen on sale, and the part of the shop it's in if we know. */
export type Sighting = Found & { aisle?: string }

const things = new WeakMap<ShopItem, string>()
/** What a listed product would be called if it had a price. */
function thingOf(i: ShopItem, shop: ShopId): string {
  let t = things.get(i)
  if (t === undefined) things.set(i, (t = thing({ shop, name: i.name, brand: i.brand, size: i.size ? `${i.size}${i.unit === 'ea' ? ' pack' : i.unit}` : '' })))
  return t
}

/** Puts checked prices on a shop's list, and adds any products it was missing. The shop's own name for something beats a shopper's. */
export function withDeals(items: ShopItem[], seen: Sighting[], dealFor: (f: Found) => Deal): ShopItem[] {
  if (!seen.length) return items
  const bar = (code: string) => code.replace(/^0+/, '')
  const codes = new Map(seen.flatMap((f) => (f.code ? [[bar(f.code), f] as const] : [])))
  const pairs = new Map<ShopItem, Sighting>(), used = new Set<Sighting>()
  const pair = (i: ShopItem, f?: Sighting) => { if (f && !used.has(f)) { used.add(f); pairs.set(i, f) } }
  for (const i of items) pair(i, codes.get(bar(i.code)))
  // Most prices come without a barcode, but the name and size say it's the same thing.
  const names = new Map(seen.filter((f) => !used.has(f)).map((f) => [thing(f), f]))
  if (names.size) for (const i of items) if (!pairs.has(i)) pair(i, names.get(thingOf(i, seen[0].shop)))
  const priced = items.map((i) => { const f = pairs.get(i); return f ? { ...asItem(f, dealFor(f), i.aisle), code: i.code, halal: i.halal, avoid: i.avoid, meat: i.meat, brandwide: i.brandwide } : i })
  return [...seen.filter((f) => !used.has(f)).map((f) => asItem(f, dealFor(f), f.aisle)), ...priced]
}
