// Works out from each shop's product list what the shops with smaller ranges do and don't seem to sell.
// Run after the lists change: node scripts/ranges.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { parseItems } from '../src/lib/items.ts'
import { inRange } from '../src/lib/match.ts'
import { parseIngredients } from '../src/lib/parse.ts'

const root = new URL('../', import.meta.url).pathname
const all = parseIngredients(readFileSync(`${root}src/data/ingredients.txt`, 'utf8'))
/** Loose fruit, bread and fresh meat often have no barcode to scan, so not seeing them says nothing. */
const PACKED = new Set(['chilled', 'tins', 'dry', 'world', 'sauces', 'spices', 'baking', 'frozen'])
/** Lists long enough for a gap to mean something. */
const LONG = new Set(['aldi', 'lidl', 'mands'])
const out: Record<string, { has: string[]; not: string[] }> = {}
for (const shop of ['aldi', 'lidl', 'mands', 'coop', 'iceland']) {
  const list = parseItems(readFileSync(`${root}public/items/${shop}.txt`, 'utf8'))
  const seen = new Set(all.filter((i) => inRange(list, i)).map((i) => i.id))
  out[shop] = {
    has: all.filter((i) => i.rare && seen.has(i.id)).map((i) => i.id),
    not: LONG.has(shop) ? all.filter((i) => !i.rare && !i.staple && PACKED.has(i.aisle) && !seen.has(i.id)).map((i) => i.id) : [],
  }
  console.log(`${shop}: also has ${out[shop].has.join(', ') || 'nothing unusual'}\n  not seen: ${out[shop].not.join(', ') || '-'}`)
}
writeFileSync(`${root}src/data/ranges.json`, `${JSON.stringify(out, null, 1)}\n`)
