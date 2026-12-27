/**
 * Builds the list of what each shop sells from Open Food Facts, a free database shoppers fill in by scanning packs.
 *
 *   curl -O https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz
 *   node scripts/build-items.ts en.openfoodfacts.org.products.csv.gz
 *
 * The file is about 1 GB and takes a few minutes. Run it every few months to pick up new products.
 */
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'
import type { ShopId } from '../src/lib/shops.ts'
import { ownShop, rangeName, shopWords, soldAt } from './items/shops.ts'
import { aisleOf } from './items/aisles.ts'
import { flagsOf } from './items/flags.ts'
import { cleanName, decode, english, junk, mend, photographed, sizeOf, vocabulary } from './items/names.ts'

const [file, out = 'public/items'] = process.argv.slice(2)
if (!file) { console.error('Usage: node scripts/build-items.ts <products.csv.gz> [folder]'); process.exit(1) }
const report = process.env.REPORT

interface Item { code: string; name: string; brand: string; size: string; aisle: string; flags: string; scans: number; when: number; own?: boolean; photo?: boolean }
const lists = new Map<ShopId | 'brands', Map<string, Item>>()
const add = (to: ShopId | 'brands', i: Item) => {
  let m = lists.get(to)
  if (!m) lists.set(to, (m = new Map()))
  const key = `${i.name.toLowerCase().replace(/[^a-z0-9]/g, '')}|${i.brand.toLowerCase()}|${i.size}`
  const old = m.get(key)
  // The same thing often has several barcodes. Keep the one people scan most.
  if (!old || i.scans > old.scans || (i.scans === old.scans && i.when > old.when)) m.set(key, i)
}

const SINCE = Date.UTC(2021, 0) / 1000
/** Ranges the shops have dropped. */
const GONE = /everyday value|smart price|sainsbury.?s basics|\bm savers|chosen by you|jack.?s$|be good to yourself|love life|safeway/i
const NOT_FOOD = /\b(shampoo|conditioner|toothpaste|mouthwash|bleach|washing (up|powder|liquid)|laundry|fabric softener|dishwasher|toilet|kitchen roll|nappies|wipes|cat food|dog food|cat litter|kitten|puppy|pouches for cats|deodorant|shower gel|hand soap|soap|sun ?cream|moisturi[sz]er|candle|batteries|paracetamol|ibuprofen|multivitamins?|tablets|capsules (vitamin|omega)|whey|creatine|pre[- ]?workout|mass gainer|collagen powder|formula milk|follow[- ]on milk|cotton (buds|wool)|tissues?|cleaner|cloths?|towels?|lotion|bin liners?|liners|flowers|bouquet|effervescent|nasal|antacid|cough|lozenges|plasters|face mask|gonk|hand wash|body wash|bubble bath|foil|cling film|baking paper|parchment|sponges scourers|firelighters|charcoal|air freshener|sanitary|tampons|razors?|hair)\b/i

/** Company names and capitals aren't what's on the front of the pack. */
const brandOf = (s: string) => {
  let b = s.replace(/[|]/g, '').replace(/\s+(services|produits|foods? (uk|europe)|uk|belux|limited|ltd|plc|gmbh|inc|sas|sa|nv|b\.?v|s\.?p\.?a|co|company|sprungli|bakeries|polska)\b.*$/i, '').replace(/^h ?j (?=heinz)/i, '').replace(/\bkellogg s\b/i, 'Kellogg’s').replace(/[\s,.]+$/, '').replace(/'/g, '’').trim()
  if (b.length > 4 && (b === b.toUpperCase() || b === b.toLowerCase())) b = b.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a: string, c: string) => a + c.toUpperCase())
  return b.slice(0, 30)
}
const spellings = new Map<string, Map<string, number>>()
const keyOf = (b: string) => b.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

const input = createReadStream(file)
const lines = createInterface({ input: file.endsWith('.gz') ? input.pipe(createGunzip()) : input, crlfDelay: Infinity })
let ix: Record<string, number> = {}
let head = true
let seen = 0
const lost: string[] = []
for await (const line of lines) {
  const r = line.split('\t')
  if (head) { ix = Object.fromEntries(r.map((h, k) => [h, k])); head = false; continue }
  const get = (k: string) => r[ix[k]] ?? ''
  if (ix.countries_tags !== undefined && !/united-kingdom/.test(get('countries_tags'))) continue
  const raw = decode(get('product_name') || get('generic_name'))
  const code = get('code')
  const brands = decode(get('brands'))
  if (!raw || !/^\d{6,14}$/.test(code)) continue
  const scans = Math.round(Number(get('unique_scans_n')) || 0)
  const when = Math.max(Number(get('created_t')) || 0, Number(get('last_image_t')) || 0)
  if (GONE.test(brands) || GONE.test(raw) || NOT_FOOD.test(raw)) continue
  // Either somebody scanned it lately or its photo is recent, so it's probably still on the shelf.
  if (!scans && when < SINCE) continue
  const shop = ownShop(code, brands)
  const labels = get('labels_tags')
  const cats = get('categories_tags')
  seen++
  const size = sizeOf(get('quantity')) || sizeOf(raw) || ''
  const name = shop ? cleanName(raw, shopWords(shop), true) : cleanName(raw, [], false)
  if (name.length < 3 || (name.length === 3 && !/^(egg|bap|blt|jam|ham|tea|rum|gin|cod|fig|pie|oil|veg)$/i.test(name)) || name.length > 80 || !english(name, !!shop) || junk(name)) continue
  const aisle = aisleOf(name, cats)
  if (aisle === 'x') continue
  if (report && aisle === 'o' && shop) lost.push(name)
  const flags = flagsOf({ name: raw, brands, cats, labels, ingredients: get('ingredients_text'), analysis: get('ingredients_analysis_tags') })
  if (shop) {
    if (soldAt(name).length) continue
    const item = { code, name, brand: rangeName(shop, brands), size, aisle, flags, scans, when, own: true, photo: photographed(raw) }
    add(shop, item)
    continue
  }
  const brand = brandOf(brands.split(',')[0].trim())
  if (!brand || /^\d+$/.test(brand)) continue
  // It has a shop's own name on it, but we can't tell which shop's.
  if (soldAt(brand).length) continue
  const at = soldAt(get('stores'))
  // The list covers things sold in several countries. Keep what was made for here, seen in a shop here, or only sold here.
  const here = code.startsWith('50') || at.length > 0 || /^en:united-kingdom(,en:ireland)?$/.test(get('countries_tags')) || !get('countries_tags')
  if (!here) continue
  const spelt = spellings.get(keyOf(brand)) ?? new Map<string, number>()
  spellings.set(keyOf(brand), spelt.set(brand, (spelt.get(brand) ?? 0) + 1))
  // "Heinz Heinz Beanz" reads better as "Beanz" by Heinz.
  const bare = name.toLowerCase().startsWith(`${brand.toLowerCase()} `) && name.length > brand.length + 4 ? name.slice(brand.length + 1).replace(/^[\s,.;&–-]+/, '') : name
  const item = { code, name: bare[0].toUpperCase() + bare.slice(1), brand, size, aisle, flags, scans, when, photo: photographed(raw) }
  for (const s of at) add(s, item)
  if (scans >= 4 || at.length > 1 || (flags === 'h' && (scans > 0 || at.length))) add('brands', item)
}

const everything = new Set([...lists.values()].flatMap((m) => [...m.values()]))
const words = vocabulary([...everything].flatMap((i) => (i.photo ? [] : [i.name])))
let mended = 0, dropped = 0
for (const i of everything) if (i.photo) { const name = mend(i.name, words); if (!name) dropped++; else if (name !== i.name) mended++; i.name = name }
for (const m of lists.values()) for (const [k, i] of m) if (!i.name) m.delete(k)
console.log(`${dropped} names were gibberish, ${mended} were cut short and mended`)

// Spell each brand the way most people did.
const best = new Map([...spellings].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]))
for (const m of lists.values()) for (const i of m.values()) if (keyOf(i.brand)) i.brand = best.get(keyOf(i.brand)) ?? i.brand

/** The same thing is often there twice, once with its size or range filled in and once without. Keep the fuller one. */
function tidy(all: Item[]): Item[] {
  const by = Map.groupBy(all, (i) => `${i.name.toLowerCase().replace(/[^a-z0-9]/g, '')}|${i.own ? '' : i.brand}`)
  return [...by.values()].flatMap((g) => {
    const fuller = (i: Item) => g.find((o) => o !== i && ((!i.size && o.size && (o.brand === i.brand || !i.brand)) || (!i.brand && o.brand && o.size === i.size)))
    return g.filter((i) => { const f = fuller(i); if (f) f.scans += i.scans; return !f })
  })
}

mkdirSync(out, { recursive: true })
const day = new Date().toISOString().slice(0, 10)
for (const [name, m] of [...lists].sort()) {
  const all = tidy([...m.values()]).sort((a, b) => b.scans - a.scans || b.when - a.when)
  writeFileSync(`${out}/${name}.txt`, `# ${name === 'brands' ? 'Brands most big shops carry' : name}, from Open Food Facts (openfoodfacts.org), Open Database Licence. Built ${day}.\n${all.map((i) => [i.code, i.name, i.brand, i.size, i.aisle, i.flags].join('|')).join('\n')}\n`)
  const n = (f: string) => all.filter((i) => i.flags === f).length
  console.log(`${name.padEnd(11)} ${String(all.length).padStart(6)} products, ${n('h')} halal, ${n('p')} pork or gelatine, ${n('a')} alcohol, ${n('m')} other meat, ${all.filter((i) => i.aisle === 'o').length} unsorted, ${all.filter((i) => !i.size).length} without a size`)
}
console.log(`${seen.toLocaleString('en-GB')} current UK products read`)
if (report) {
  console.log('\nnot sorted:', lost.slice(0, 260).join(' / '))
}
// The lists also tell us which brands there are, and what the smaller shops don't seem to sell.
if (out === 'public/items') { await import('./brands.ts'); await import('./ranges.ts') }
