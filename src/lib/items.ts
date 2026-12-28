import type { Deal } from './live.ts'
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
  /** What it costs, when that's been checked. */
  deal?: Deal
  /** Sold in most big shops rather than being this shop's own. */
  brandwide: boolean
}

export const ITEM_AISLES: Record<string, string> = {
  v: 'Fruit and Veg', m: 'Meat', f: 'Fish', d: 'Dairy, Eggs and Desserts', b: 'Bread and Cakes', c: 'Cupboard', w: 'World Food', s: 'Sauces and Spices', z: 'Frozen', r: 'Ready Meals and Deli', n: 'Snacks and Sweets', k: 'Drinks', o: 'Everything Else',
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
/** Aldi, Lidl and M&S mostly sell their own, so the big brands aren't assumed there. */
const FEW_BRANDS: ShopId[] = ['aldi', 'lidl', 'mands']

/** Everything we know a shop sells: its own products first, then the brands most shops carry. */
export async function loadItems(shop: ShopId): Promise<ShopItem[]> {
  // Ocado sells the M&S food range alongside its own.
  const [own, brands, ms] = await Promise.all([fetchList(shop, false), FEW_BRANDS.includes(shop) ? [] : fetchList('brands', true), shop === 'ocado' ? fetchList('mands', false) : []])
  const seen = new Set(own.map((i) => i.code))
  const more = ms.filter((i) => !seen.has(i.code)).map((i) => ({ ...i, brand: i.brand || 'M&S' }))
  for (const i of more) seen.add(i.code)
  return [...own, ...more, ...brands.filter((i) => !seen.has(i.code))]
}

/** Shops spell things their own way, so "chillies" should find "chilli" and "yoghurt" should find "yogurt". */
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/×/g, ' x ').replace(/[-/&,]+/g, ' ').replace(/yoghurt/g, 'yogurt').replace(/ho?umm?ous|humm?ous|humous/g, 'hummus').replace(/chill?i(es|s)?\b/g, 'chilli')
/** Words shops often leave off. */
const MINOR = /^(fresh|dried|ground|whole|large|medium|small|baby|style|plain|firm|raw|cooked|boneless|skinless|bone|in|ready|rolled|light|dark|reduced|fat|low|salt|mild|hot|toasted|roasted|halal|chopped|sliced|grated|organic|free|range|and|of|the)$/
export const stem = (w: string) => (w.length > 4 ? w.replace(/(oes|ies|es|s)$/, (e) => (e === 'oes' ? 'o' : '')) : w)

/** Each product's name ready for searching. `head` is the word that says what it is: "tomatoes" in "Chopped tomatoes in juice". */
const keys = new WeakMap<ShopItem, { name: string; all: string; head: string }>()
function keyed(i: ShopItem) {
  let k = keys.get(i)
  if (!k) {
    const name = ` ${plain(i.name)}`
    keys.set(i, (k = { name, all: `${name} ${plain(i.brand)}`, head: name.split(/ (?:in|with|for|from) /)[0].trim().split(/\s+/).at(-1) ?? '' }))
  }
  return k
}

/** Finds products whose names have every word that was typed, best matches first. The lists come most-scanned first, so that settles ties. */
export function searchItems(list: ShopItem[], q: string, o: { aisle?: string; /** Aisles it's most likely to be in. */ near?: string; halal?: boolean; halalOnly?: boolean; most?: number } = {}): ShopItem[] {
  const typed = plain(q).split(/\s+/).filter(Boolean)
  const look = (words: string[]) => {
    const hits: [number, number, ShopItem][] = []
    for (let k = 0; k < list.length; k++) {
      const i = list[k]
      if (o.halal && i.avoid) continue
      if (o.halalOnly && !i.halal) continue
      if (o.aisle && i.aisle !== o.aisle) continue
      if (!words.length) { hits.push([-k, k, i]); continue }
      const { name, all, head } = keyed(i)
      let score = 0
      for (const w of words) {
        if (name.includes(` ${w}`)) score += 3
        else if (all.includes(w)) score += 1
        else { score = 0; break }
      }
      if (!score) continue
      const known = Math.max(0, 8 - Math.log2(1 + k / 40) * 1.6) + (i.size ? 2 : 0)
      // Shorter names are usually the plain thing rather than something made with it.
      hits.push([score * 10 - Math.min(20, name.length / 2.5) + known + (i.brandwide ? 0 : 5) + (i.deal ? 14 : 0) + (o.near?.includes(i.aisle) ? 8 : 0) + (head.startsWith(words[words.length - 1]) ? 7 : 0), k, i])
    }
    return hits
  }
  let hits = look(typed.map(stem))
  // Nothing called "fresh red chillies"? "Red chilli" will do.
  const plainer = typed.filter((w) => !MINOR.test(w))
  if (!hits.length && plainer.length && plainer.length < typed.length) hits = look(plainer.map(stem))
  hits.sort((a, b) => b[0] - a[0] || a[1] - b[1])
  return hits.slice(0, o.most ?? 60).map((h) => h[2])
}

export const sizeText = (i: Pick<ShopItem, 'size' | 'unit'>) => (!i.size || !i.unit ? '' : i.unit === 'ea' ? (i.size === 1 ? 'each' : `${i.size} pack`) : i.size >= 1000 ? `${+(i.size / 1000).toFixed(2)}${i.unit === 'g' ? 'kg' : ' litre'}` : `${+i.size.toFixed(0)}${i.unit}`)
