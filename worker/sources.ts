import type { Found } from '../src/lib/live.ts'
import type { ShopId } from '../src/lib/shops.ts'

/** What the server needs to know to use a price service. */
export interface PriceKeys {
  /** Key for the price service. A secret, and only the server ever sees it. */
  PRICE_KEY?: string
  /** Fewer lookups a month than the free plan allows, if you want to keep some back. */
  PRICE_LIMIT?: string
  /** Another address for the price service, for testing. */
  PRICE_URL?: string
}

/** Somewhere that knows what supermarkets charge. */
export interface Source {
  name: string
  url: string
  /** Free lookups in a month. We never go past this. */
  free: number
  /** One lookup, for every shop it covers. */
  find(q: string, env: PriceKeys): Promise<Found[]>
}

/** The service said no, and there's no point asking again straight away. */
export class Refused extends Error {
  why: 'key' | 'trouble' | 'spent'
  constructor(why: 'key' | 'trouble' | 'spent') { super(why); this.why = why }
}

const NAMES: [RegExp, ShopId][] = [
  [/tesco/, 'tesco'], [/sainsbury/, 'sainsburys'], [/asda/, 'asda'], [/morrison/, 'morrisons'], [/aldi/, 'aldi'], [/lidl/, 'lidl'],
  [/waitrose/, 'waitrose'], [/ocado/, 'ocado'], [/co-?op/, 'coop'], [/iceland/, 'iceland'], [/^m ?(&|and) ?s\b|marks (&|and) spencer/, 'mands'],
]
/** "Sainsbury's" and "sainsburys-uk" both to the shop we know. */
export function shopFrom(name: unknown): ShopId | null {
  const n = String(name ?? '').toLowerCase()
  return NAMES.find(([re]) => re.test(n))?.[1] ?? null
}

type Row = Record<string, unknown>
const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const first = (r: Row, names: string[]) => { for (const n of names) if (r[n] != null && r[n] !== '') return r[n]; return undefined }
const text = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : typeof v === 'number' ? String(v) : '')
/** Pounds, from 1.25, "£1.25", "85p" or { amount: 1.25 }. */
export function pounds(v: unknown): number {
  if (isRow(v)) return pounds(first(v, ['amount', 'value', 'price', 'gbp']))
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const m = typeof v === 'string' ? v.match(/^\s*£?\s*(\d+(?:\.\d+)?)\s*(p)?\s*$/i) : null
  return m ? Number(m[1]) / (m[2] ? 100 : 1) : 0
}
const day = (v: unknown) => { const t = typeof v === 'string' ? Date.parse(v) : typeof v === 'number' ? (v > 1e11 ? v : v * 1000) : NaN; return t > 1.5e12 && t < Date.now() + 864e5 ? new Date(t).toISOString() : new Date().toISOString() }

/** Reads products out of an answer, whatever it calls its fields. */
export function readRows(body: unknown): Found[] {
  const rows = Array.isArray(body) ? body : isRow(body) ? (['products', 'results', 'items', 'data', 'listings'].map((k) => body[k]).find(Array.isArray) as unknown[] | undefined) ?? [] : []
  const out: Found[] = []
  for (const r of rows.filter(isRow)) {
    // Some list one product with a price for each shop.
    const each = ['listings', 'prices', 'offers', 'retailers', 'stores'].map((k) => r[k]).find((v) => Array.isArray(v) && v.some(isRow)) as Row[] | undefined
    for (const x of each ? each.filter(isRow).map((e) => ({ ...r, ...e })) : [r]) {
      const shop = shopFrom(isRow(x.retailer) ? x.retailer.name : first(x, ['retailer', 'retailer_name', 'supermarket', 'shop', 'store', 'retailerName', 'retailer_id']))
      const name = text(first(x, ['product_name', 'productName', 'name', 'title', 'product']), 120)
      const price = pounds(first(x, ['price', 'price_gbp', 'priceGbp', 'current_price', 'currentPrice', 'shelf_price']))
      if (!shop || !name || !(price > 0) || price > 500) continue
      const url = text(first(x, ['url', 'source_url', 'sourceUrl', 'product_url', 'productUrl', 'link']), 300)
      const size = text(first(x, ['pack_size', 'packSize', 'size', 'quantity', 'unit_size', 'weight']), 40)
      const code = text(first(x, ['barcode', 'ean', 'gtin', 'gtin13', 'code']), 14).replace(/\D/g, '')
      out.push({ shop, name, price, ...(size ? { size } : {}), ...(/^https:\/\//.test(url) ? { url } : {}), ...(code.length >= 8 ? { code } : {}), at: day(first(x, ['observed_at', 'observedAt', 'observed_on', 'last_seen', 'updated_at', 'updatedAt', 'date', 'scraped_at', 'scrapedAt', 'timestamp'])) })
    }
  }
  return out
}

export async function ask(url: string, init: RequestInit): Promise<unknown> {
  let res: Response
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) }) } catch { throw new Refused('trouble') }
  if (res.status === 401 || res.status === 403) throw new Refused('key')
  if (res.status === 402 || res.status === 429) throw new Refused('spent')
  if (res.status === 404) return []
  if (!res.ok) throw new Refused('trouble')
  try { return await res.json() } catch { throw new Refused('trouble') }
}

const groceryStats: Source = {
  name: 'Grocery Stats',
  url: 'https://grocerystats.com/',
  free: 100,
  find: async (q, env) => readRows(await ask(`${env.PRICE_URL ?? 'https://grocerystats.com'}/api/v1/products?q=${encodeURIComponent(q)}`, { headers: { authorization: `Bearer ${env.PRICE_KEY}`, accept: 'application/json' } })),
}

/** The service that's been set up, if any. */
export const sourceFor = (env: PriceKeys): Source | null => (env.PRICE_KEY ? groceryStats : null)
