import type { ShopId } from '../../src/lib/shops.ts'

/** The start of each shop's own barcodes, found by checking which names share them. "8:" means short eight-digit codes. */
const CODES: Partial<Record<ShopId, string>> = {
  tesco: '8:03 5059697 5057753 5063250 5063445 5057545 5063446 5059512 5057967 5057008 5000119 5063942 5059944 5063249 5057373 5052910 5054269 5053947 5053526 5054402 5018374 5054268 5054775 5063637 5000436 5052909 5051007 5052320 5052004 5051140 5051898 5051399 5031021 5000358 5052109 5010204 5050179 5052003 5000462 5051790 5052319 5051277 5051622 5051008',
  sainsburys: '8:01 5063334',
  asda: '8:21 8:27 5063089 5057172 5054781 5054070 5063717 5052449 5051413 5050854',
  morrisons: '5010525 5010251',
  aldi: '8:25 4088600 4061459 4061461 4061462 4061463 4061464 4069365 4069366 4087344',
  lidl: '8:20 4056489 4335619',
  mands: '8:29 5059572',
  coop: '5000128 5000129',
  waitrose: '5000169 5063210',
  iceland: '5010482',
  ocado: '5055540',
}
const byCode = new Map(Object.entries(CODES).flatMap(([s, list]) => list!.split(' ').map((c) => [c, s as ShopId] as const)))

/** How people type each shop's name, slips and all. */
const NAMES: Partial<Record<ShopId, RegExp>> = {
  tesco: /\btescos?\b|\bte[a-z]co\b|\btesc\b/,
  sainsburys: /\bs\w{0,3}insb\w*r\w*|\bsa(?!lis)[a-z]{1,4}bu[ry]\w*/,
  asda: /\basda\b|\basds\b/,
  morrisons: /\bmor+is+ons?\b/,
  aldi: /\baldi\b/,
  lidl: /\blidls?\b/,
  waitrose: /\bwaitrose( & partners)?\b/,
  mands: /marks? ?(&|and|et|'n') ?spencers?|\bm ?& ?s( food)?\b|\bm and s\b/,
  coop: /\bco[- ]?op\b|co-?operative/,
  iceland: /\bicelands?\b/,
  ocado: /\bocado\b/,
}

/** The ranges and made-up farms each shop sells under. A star means no other shop would use the name, so it settles whose it is. */
const RANGES: Partial<Record<ShopId, string>> = {
  tesco: 'Finest|Creamfields*|Grower’s Harvest*|Eastman’s*|Stockwell & Co*|Stockwell*|Ms Molly’s*|Redmere Farms*|Nightingale Farms*|Suntrail Farms*|Rosedene Farms*|Willow Farm*|Boswell Farms*|Woodside Farms*|Hearty Food Co*|Plant Chef*|Wicked Kitchen*|Root & Soul|Fire Pit|H.W. Nevill’s*|Bay Fishmongers*|Butcher’s Choice*',
  sainsburys: 'Taste the Difference*|TTD|Stamford Street Co*|Stamford Street*|Hubbard’s Foodstore*|Mary Ann’s|J. James & Family|Plant Pioneers*|SO Organic|Greengrocer’s',
  asda: 'Extra Special|Just Essentials*|OMV!|Bom Bahia|Exceptional|Farm Stores',
  morrisons: 'The Best|Savers|Market Street|Plant Revolution',
  aldi: 'Specially Selected*|Ashfield Farm*|Ashfields Grill*|Ashfields*|Oakhurst*|Snackrite*|Bramwells*|Village Bakery|Four Seasons|Brooklea*|Cowbelle*|Everyday Essentials*|Harvest Morn*|Belmont Biscuit Co*|Belmont*|Moser Roth*|The Fishmonger|Nature’s Pick|The Pantry|Cucina|The Foodie Market*|Emporium|Dairyfine*|Crestwood|Plant Menu*|Inspired Cuisine*|Asia Green Garden*|Worldwide Foods*|The Juice Company|Savour Bakes*|Gianni’s|Stonemill*|Bilash*|Merevale*|Broad Oak Farm*|Acti Leaf*|Quixo*|Nature’s Glen*|Soupreme*|The Deli|Roosters|Carlos|Grandessa*|Let’s Cook|Choceur*|The Dessert Menu',
  lidl: 'Deluxe|Milbona*|Birchwood Farm*|Birchwood*|Chef Select*|Vitasia*|Italiamo*|Combino*|Freshona*|Kania*|Snaktastic*|Alesto*|Oaklands|Rowan Hill Bakery*|Rowan Hill*|Crownfield*|Sondey*|Tower Gate*|Newgate|Baresa*|Batts|Vemondo*|Lighthouse Bay*|Nixe*|Dulano*|Belbake*|Dairy Manor*|Gelatelli*|Ocean Sea|Meadow Fresh|Valley Spire*|Simply|Maribel*|Eridanous*|Taste of|Bellarom*|Harvest Basket*|Trattoria Alfredo*|Braemoor*|Favorina*|Strathvale*|Rivercote*|Mister Choc*|Sol & Mar*|Snack Day*',
  waitrose: 'Duchy Organic*|Cooks’ Ingredients*|Essential|No.1|PlantLiving*',
  mands: 'Plant Kitchen|Remarksable*|Gastropub|Made Without',
  coop: 'Irresistible|Honest Value|GRO',
  iceland: 'Slimming World|TGI Fridays|Myprotein|Greggs|Luxury|Cathedral City|Del Monte',
  ocado: 'Royal Gourmet',
}
const bare = (s: string) => s.toLowerCase().normalize('NFD').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '')
interface Range { shop: ShopId; name: string; key: string; sure: boolean }
const ranges: Range[] = (Object.entries(RANGES) as [ShopId, string][]).flatMap(([shop, list]) => list.split('|').map((x) => { const name = x.replace('*', ''); return { shop, name, key: bare(name), sure: x.endsWith('*') } })).sort((a, b) => b.key.length - a.key.length)
const inRange = (r: Range, brand: string) => { const b = bare(brand); return r.key.length > 6 ? b.includes(r.key) : b === r.key || b.startsWith(r.key) || b.endsWith(r.key) }

const codeKey = (code: string) => (code.length <= 8 || code.startsWith('00000') ? `8:${code.slice(-8).slice(0, 2)}` : code.slice(0, 7))

/** Whose own product is it? Barcodes settle it when the name on the pack is one several shops could use. */
export function ownShop(code: string, brands: string): ShopId | null {
  const names = brands.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean)
  const coded = byCode.get(codeKey(code)) ?? null
  const named = (Object.entries(NAMES) as [ShopId, RegExp][]).filter(([, rx]) => names.some((n) => rx.test(n))).map(([s]) => s)
  if (named.length === 1) return named[0]
  if (named.length > 1) return coded && named.includes(coded) ? coded : null
  if (coded) return coded
  const house = new Set(ranges.filter((r) => r.sure && names.some((n) => inRange(r, n))).map((r) => r.shop))
  return house.size === 1 ? [...house][0] : null
}

/** The shop's own range, such as Finest, spelt properly. */
export const rangeName = (shop: ShopId, brands: string): string => ranges.find((r) => r.shop === shop && brands.split(',').some((b) => inRange(r, b)))?.name.replace(/^TTD$/, 'Taste the Difference') ?? ''

const APOSTROPHE = '[’\'\u0060]?'
const loose = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[’']/g, APOSTROPHE).replace(/ & /g, ' ?(&|and) ?').replace(/ /g, ' ?')
/** Words to leave out of a product's name because the shop and its range are shown separately. */
export const shopWords = (shop: ShopId): RegExp[] => [
  new RegExp('(' + NAMES[shop]!.source + ')(' + APOSTROPHE + 's)?( finest)?'),
  ...ranges.filter((r) => r.shop === shop && r.key.length > 5).map((r) => new RegExp('\\b' + loose(r.name) + '(?![a-z])')),
]

/** Shops named in the "stores" box, for brands that aren't the shop's own. */
export function soldAt(stores: string): ShopId[] {
  const t = stores.toLowerCase()
  return (Object.entries(NAMES) as [ShopId, RegExp][]).filter(([, rx]) => rx.test(t)).map(([s]) => s)
}
