import type { ShopId } from './shops.ts'

/** A real product a shop sells, from Open Food Facts. */
export interface ShopItem {
  code: string
  name: string
  brand: string
  /** Grams, ml or pieces in the pack, when we know. */
  size?: number
  unit?: 'g' | 'ml' | 'ea'
  aisle: string
  /** Has a halal label or name. */
  halal: boolean
  /** Pork, gelatine or alcohol in the ingredients. */
  avoid: 'pork' | 'alcohol' | null
  /** Meat, with nothing to say it's halal. */
  meat: boolean
  /** Sold in most big shops rather than being this shop's own. */
  brandwide: boolean
}

export const ITEM_AISLES: Record<string, string> = {
  v: 'Fruit and veg', m: 'Meat', f: 'Fish', d: 'Dairy and eggs', b: 'Bakery', c: 'Cupboard', w: 'World food', s: 'Sauces and spices', z: 'Frozen', r: 'Ready meals', n: 'Snacks and sweets', k: 'Drinks', o: 'Everything else',
}

/** One product to a line: code|name|brand|size|aisle|flags */
export function parseItems(text: string, brandwide = false): ShopItem[] {
  const out: ShopItem[] = []
  for (const row of text.split('\n')) {
    if (!row || row.startsWith('#')) continue
    const [code, name, brand, size, aisle, flags = ''] = row.split('|')
    const m = size.match(/^([\d.]+)(g|ml|ea)$/)
    out.push({ code, name, brand, size: m ? Number(m[1]) : undefined, unit: m?.[2] as ShopItem['unit'], aisle, halal: flags.includes('h'), avoid: flags.includes('p') ? 'pork' : flags.includes('a') ? 'alcohol' : null, meat: flags.includes('m'), brandwide })
  }
  return out
}

const loads = new Map<string, Promise<ShopItem[]>>()
const fetchList = (name: string, brandwide: boolean) => {
  let p = loads.get(name)
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}items/${name}.txt`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text() }).then((t) => parseItems(t, brandwide))
    p.catch(() => loads.delete(name))
    loads.set(name, p)
  }
  return p
}

export const hasItems = (shop: ShopId) => shop !== 'butcher'

/** Everything we know a shop sells: its own products first, then the brands most shops carry. */
export async function loadItems(shop: ShopId): Promise<ShopItem[]> {
  const [own, brands] = await Promise.all([fetchList(shop, false), fetchList('brands', true)])
  const seen = new Set(own.map((i) => i.code))
  return [...own, ...brands.filter((i) => !seen.has(i.code))]
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '')

/** Finds products whose names have every word that was typed, best matches first. */
export function searchItems(list: ShopItem[], q: string, o: { aisle?: string; halal?: boolean; halalOnly?: boolean; most?: number } = {}): ShopItem[] {
  const words = plain(q).split(/\s+/).filter(Boolean)
  const hits: [number, number, ShopItem][] = []
  for (let k = 0; k < list.length; k++) {
    const i = list[k]
    if (o.halal && i.avoid) continue
    if (o.halalOnly && !i.halal) continue
    if (o.aisle && i.aisle !== o.aisle) continue
    const name = ` ${plain(i.name)}`
    const all = `${name} ${plain(i.brand)}`
    let score = 0
    let ok = true
    for (const w of words) {
      const stem = w.length > 4 ? w.replace(/(es|s)$/, '') : w
      if (name.includes(` ${stem}`)) score += 3
      else if (all.includes(stem)) score += 1
      else { ok = false; break }
    }
    if (!ok) continue
    // Shorter names are usually the plain thing rather than something made with it.
    hits.push([score * 10 - Math.min(20, name.length / 3) + (i.brandwide ? 0 : 6), k, i])
  }
  hits.sort((a, b) => b[0] - a[0] || a[1] - b[1])
  return hits.slice(0, o.most ?? 60).map((h) => h[2])
}

export const sizeText = (i: Pick<ShopItem, 'size' | 'unit'>) => (!i.size || !i.unit ? '' : i.unit === 'ea' ? (i.size === 1 ? 'each' : `${i.size} pack`) : i.size >= 1000 ? `${+(i.size / 1000).toFixed(2)}${i.unit === 'g' ? 'kg' : ' litre'}` : `${+i.size.toFixed(0)}${i.unit}`)
