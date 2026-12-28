import { titleCase } from '../src/lib/format.ts'
import { PER_KG, type Found, type Multi } from '../src/lib/live.ts'
import { plain } from '../src/lib/items.ts'
import { shopBy, type ShopId } from '../src/lib/shops.ts'
import { sizeOf } from '../src/lib/size.ts'

/** What the server needs to know to look prices up. */
export interface PriceKeys {
  /** Key for the price service. A secret, and only the server ever sees it. */
  PRICE_KEY?: string
  /** Fewer lookups a month than the free plan allows, if you want to keep some back. */
  PRICE_LIMIT?: string
  /** Other addresses for the price service and the daily list, for testing. */
  PRICE_URL?: string
  DAILY_URL?: string
}

/** Somewhere that knows what supermarkets charge. */
export interface Source {
  name: string
  url: string
  shops: ShopId[]
  /** About how many free lookups there are in a calendar month, at the least. */
  free: number
  /** One lookup, at one shop or at every shop it covers, and how many are left after it. Finding nothing at all is free. */
  find(q: string, env: PriceKeys, shop?: ShopId): Promise<{ found: Found[]; nothing: boolean; left?: number }>
  /** How many are left, without using one. */
  check(env: PriceKeys): Promise<number>
}

/** The service said no, and there's no point asking again straight away. */
export class Refused extends Error {
  why: 'key' | 'trouble' | 'spent'
  constructor(why: 'key' | 'trouble' | 'spent') { super(why); this.why = why }
}

type Row = Record<string, unknown>
const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === 'object' && !Array.isArray(x)) : [])
const text = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '')
const money = (v: unknown) => (typeof v === 'number' && v > 0 && v < 500 ? v : 0)
const link = (v: unknown) => { const u = text(v, 300); return /^https:\/\//.test(u) ? { url: u } : {} }
const when = (v: unknown) => { const t = Date.parse(text(v, 40)); return t > 1.5e12 && t < Date.now() + 864e5 ? new Date(t).toISOString() : null }

async function ask(url: string, init: RequestInit = {}): Promise<{ body: Row | Row[]; headers: Headers }> {
  let res: Response
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) }) } catch { throw new Refused('trouble') }
  if (res.status === 401 || res.status === 403) throw new Refused('key')
  if (res.status === 402) throw new Refused('spent')
  if (res.status === 429) throw new Refused(/listing/i.test(await res.text().catch(() => '')) ? 'spent' : 'trouble')
  // Words it can't search for are the same as finding nothing.
  if (res.status === 400 || res.status === 404) return { body: {}, headers: res.headers }
  if (!res.ok) throw new Refused('trouble')
  try { return { body: await res.json(), headers: res.headers } } catch { throw new Refused('trouble') }
}

/** "6" and "each" is a six pack. "400", "g" and a count of 4 is 4 x 400g, unless the name says something else. */
function sizeText(r: Row, name: string): string {
  const n = text(r.pack_size, 12), unit = text(r.pack_unit, 12).toLowerCase(), many = Number(r.pack_count)
  if (!n) return many > 1 ? `${many} pack` : ''
  if (/^(ea|each|s|x|pk|packs?|units?|count|pieces?|items?|)$/.test(unit)) return `${n} pack`
  return many > 1 ? (sizeOf(name) ? '' : `${many} x ${n}${unit}`) : `${n}${unit}`
}
const GONE = new Set<unknown>(['not_seen_recently', 'out_of_stock', 'unavailable', 'discontinued'])

/** Shops where a lower price nearly always means the loyalty one. Elsewhere it's an offer for everybody. */
const CARD_OFFERS = new Set<ShopId>(['tesco', 'sainsburys', 'morrisons'])

const NOBODY = /^(?:n\/?a|none|no brand|unbranded|generic|own (?:brand|label)|unknown|other)$/i
/** Asda and Aldi leave the maker out of their names, but not out of their web addresses: "pink-lady-apples-4pk". */
function fromAddress(url: unknown, name: string): string {
  const slug = text(url, 300).split(/[?#]/)[0].split('/').reverse().find((p) => /[a-z]{3}/i.test(p)) ?? '', w = slug.toLowerCase().split('-'), said = plain(name).trim().split(/\s+/).slice(0, 2)
  const at = w.findIndex((_, k) => said.every((x, n) => w[k + n] === x))
  return at > 0 && at < 5 ? titleCase(w.slice(0, at).join(' ').replace(/(\w) s(?= |$)/g, '$1’s')) : ''
}
/** Who makes it, unless the name already gives some of that away, or it's the shop's own. */
function maker(r: Row, name: string, shop: ShopId): { brand?: string } {
  const brand = text(r.brand, 40) || fromAddress(r.url, name), said = ` ${plain(name).trim()} `, words = plain(brand).trim().split(/\s+/)
  return !brand || NOBODY.test(brand) || words.join(' ') === plain(shopBy[shop].name).trim() || said.includes(` ${words.join(' ')} `) || words.some((w) => w.length > 3 && said.includes(` ${w} `)) ? {} : { brand }
}
/** Asda's names arrive without the word Asda, which leaves a "by" with nobody after it. */
const whole = (name: string) => name.replace(/\b(Just Essentials) by\b(?! asda)/i, '$1').replace(/\s+by$/i, '')

/** Reads Grocery Stats' answer, as described at grocerystats.com/docs. */
export function readListings(body: unknown): Found[] {
  return rowsOf((body as Row | null)?.data).flatMap((r): Found[] => {
    const shop = shopBy[text(r.retailer, 20) as ShopId]
    const name = whole(text(r.name, 120)), price = money(r.price_gbp), offer = money(r.offer_price_gbp), at = when(r.observed_on), size = sizeText(r, name)
    if (!shop || !name || !price || !at || GONE.has(r.listing_status) || GONE.has(r.listing_availability)) return []
    const less = offer > 0 && offer < price, card = CARD_OFFERS.has(shop.id)
    return [{ shop: shop.id, name, ...maker(r, name, shop.id), price: less && !card ? offer : price, ...(less && card ? { offer } : {}), ...(size ? { size } : {}), ...link(r.source_url), at }]
  })
}

/** Free accounts get 100 lookups and 500 different products a month, and one lookup can bring back ten products. */
const PAGE = 10
const least = (credits: unknown, listings: unknown) => {
  const c = Number(credits ?? NaN), l = listings == null ? Infinity : Math.floor(Number(listings) / PAGE)
  return Number.isFinite(c) && !Number.isNaN(l) ? Math.max(0, Math.min(c, l)) : undefined
}

const groceryStats: Source = {
  name: 'Grocery Stats',
  url: 'https://grocerystats.com/',
  shops: ['tesco', 'sainsburys', 'asda', 'morrisons', 'aldi', 'waitrose', 'ocado'],
  free: 50,
  async find(q, env, shop) {
    const { body, headers } = await ask(`${base(env)}/products?q=${encodeURIComponent(q)}${shop ? `&retailer=${shop}` : ''}`, keyed(env))
    return { found: readListings(body), nothing: !rowsOf((body as Row).data).length, left: least(headers.get('x-credits-remaining'), headers.get('x-listings-remaining')) }
  },
  async check(env) {
    const { remaining, listings } = (await ask(`${base(env)}/credits`, keyed(env))).body as { remaining?: unknown; listings?: { remaining?: unknown } }
    return least(remaining, listings?.remaining) ?? 0
  },
}
const base = (env: PriceKeys) => `${env.PRICE_URL ?? 'https://grocerystats.com'}/api/v1`
const keyed = (env: PriceKeys) => ({ headers: { authorization: `Bearer ${env.PRICE_KEY}`, accept: 'application/json' } })

/** The service that's been set up, if any. */
export const sourceFor = (env: PriceKeys): Source | null => (env.PRICE_KEY ? groceryStats : null)

const FIELDS = 'retailer,retailerProductId,name,packSize,price,unitPrice,loyaltyPrice,multibuyQuantity,multibuyPrice,promotionText,promotionStartsAt,promotionEndsAt,ean,url,scrapedAt,inStock'
const day = (v: unknown) => text(v, 10).match(/^\d{4}-\d\d-\d\d$/)?.[0]
/** Reads the daily list, which comes newest first and goes back months. */
export function readDaily(body: unknown): Found[] {
  const seen = new Set<string>()
  const old = Date.now() - 10 * 864e5
  return rowsOf(body).flatMap((r): Found[] => {
    const shop = shopBy[text(r.retailer, 20) as ShopId], id = `${text(r.retailer, 20)} ${text(r.retailerProductId, 40)}`
    if (!shop || seen.has(id)) return []
    seen.add(id)
    const name = text(r.name, 120), price = money(r.price), offer = money(r.loyaltyPrice), at = when(r.scrapedAt), many = Number(r.multibuyQuantity), together = money(r.multibuyPrice)
    if (!name || !price || !at || Date.parse(at) < old || r.inStock === false) return []
    const code = text(Array.isArray(r.ean) ? r.ean[0] : '', 14)
    // The shops' sites show offers for the next delivery, which can be a day before they start.
    const until = day(r.promotionEndsAt), on = Date.parse(day(r.promotionStartsAt) ?? '2000-01-01') < Date.now() + 1.5 * 864e5
    const less = on && offer > 0 && offer < price
    const multi: Multi | null = on && many > 1 && many < 7 && together > 0 && together < many * price ? { n: many, price: together, ...(/clubcard|nectar|more card/i.test(text(r.promotionText, 200)) ? { card: true } : {}) } : null
    // Loose fruit and veg has no pack, only a price by weight.
    const per = r.unitPrice as Row | null | undefined, size = text(r.packSize, 40) || (per?.measure === 'kg' && per.value === price && !sizeOf(name) ? PER_KG : '')
    return [{ shop: shop.id, name, ...maker(r, name, shop.id), price, ...(less ? { offer } : {}), ...(multi ? { multi } : {}), ...((less || multi) && until ? { until } : {}), ...(size ? { size } : {}), ...link(r.url), ...(/^\d{8,14}$/.test(code) ? { code } : {}), at, day: true }]
  })
}

/**
 * Yappman Data's free list: 20 kinds of everyday thing at Tesco, Sainsbury's, Asda and Aldi, read every morning.
 * It's public, needs no key, and is shared under CC BY 4.0, so the app says where it came from.
 */
export const daily = async (env: PriceKeys): Promise<Found[]> => readDaily((await ask(`${env.DAILY_URL ?? 'https://api.apify.com/v2/datasets/ynAT9NPps2EdjMOJa/items'}?clean=true&desc=true&limit=250&fields=${FIELDS}`)).body)
