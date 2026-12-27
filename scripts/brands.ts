// Lists the brand names in the shops' product lists, so a price for "Tilda Pure Basmati Rice" can be matched to basmati rice.
// Run after the lists change: node scripts/brands.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseItems, plain, stem } from '../src/lib/items.ts'
import { lookFor } from '../src/lib/match.ts'
import { parseIngredients } from '../src/lib/parse.ts'

const root = new URL('../', import.meta.url).pathname
const all = parseIngredients(readFileSync(`${root}src/data/ingredients.txt`, 'utf8'))
/** Words that name a food. A brand with one of these in it would take part of the food away with it. */
const FOOD = new Set(all.flatMap((i) => [i.one, i.many, ...lookFor(i).terms]).map((t) => stem(plain(t).split(/ (?:in|with|for|from) /)[0].trim().split(' ').at(-1)!)))
/** Names that say something about the food, or that belong to imitations. */
const NOT = /^(this|bear|simply|deluxe|luxury|essential|the deli|taste of|pure|good|fresh|organic|british|naked|free from|exceptional)$|quorn|linda mccartney|la vie|vivera|moving mountains|plant|vemondo|wicked|omv|squeaky|beyond|tofoo|vfc|naturli|violife|sheese|dopsu|heura|cauldron|frys|alpro|oatly|koko|nush|vegan|vegetarian|meatless|richmond/

const n = new Map<string, Set<string>>()
for (const f of readdirSync(`${root}public/items`)) for (const i of parseItems(readFileSync(`${root}public/items/${f}`, 'utf8'))) {
  const b = plain(i.brand).replace(/\s+/g, ' ').trim()
  if (b.length > 1) n.set(b, (n.get(b) ?? new Set()).add(i.code))
}
/** Brands named after food that's never sold on its own. */
const ANYWAY = ['asia green garden', 'the spice tailor']
const kept = [...n].filter(([b, codes]) => codes.size >= 3 && !NOT.test(b) && !b.split(' ').some((w) => FOOD.has(stem(w)))).map(([b]) => b).concat(ANYWAY).sort()
writeFileSync(`${root}src/data/brands.json`, `${JSON.stringify(kept)}\n`)
console.log(`${kept.length} brands`)
console.log('left out:', [...n].filter(([b, c]) => c.size >= 12 && !kept.includes(b)).map(([b]) => b).join(', '))
