// Reads every recipe and reports anything that would show up wrong in the app.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { titleCase } from '../src/lib/format.ts'
import { parseIngredients, parseRecipes, parseStep } from '../src/lib/parse.ts'

const root = new URL('../', import.meta.url).pathname
const ings = parseIngredients(readFileSync(root + 'src/data/ingredients.txt', 'utf8'))
const by = new Map(ings.map((i) => [i.id, i]))
const only = process.argv[2]
let bad = 0
const say = (m: string) => { bad++; console.log(m) }
const seen = new Set<string>()
const used = new Set<string>()
const FORMS = 'curry stir-fry noodles pasta rice soup stew bake pie traybake roast burger wrap pizza salad bowl grill pan'.split(' ')
const MAINS = 'chicken beef lamb fish seafood eggs cheese beans tofu veg'.split(' ')
const CUISINES = 'British,Italian,Indian,Pakistani,Chinese,Japanese,Korean,Thai,Vietnamese,Malaysian,Indonesian,Filipino,Mexican,Middle Eastern,Lebanese,Turkish,Persian,Central Asian,Greek,Moroccan,North African,European,French,Spanish,Portuguese,American,Cajun,Jamaican,Cuban,Austrian,Swedish,Hungarian,Irish,Somali'.split(',')
const TAGS = 'family batch onepan cosy fresh treat ahead'.split(' ')
const KIT = 'oven hob grill air slow blender microwave'.split(' ')
const meat = new Set(['beef', 'lamb', 'poultry', 'fish', 'shell'])
// Every built-in dinner is halal-friendly: no pork, no alcohol, no ingredients made from them.
const HARAM = /\b(pork|bacon|ham|gammon|chorizo|pancetta|prosciutto|lard|gelatine?|wine|beer|sake|mirin|cider(?!-vinegar| vinegar)|brandy|rum|vodka|sherry|marsala|whisky|bourbon|liqueur|vanilla extract)\b/i
const table: string[] = []
let count = 0
for (const f of readdirSync(root + 'src/data/recipes').filter((f) => f.endsWith('.txt') && (!only || f.startsWith(only)))) {
  for (const r of parseRecipes(readFileSync(`${root}src/data/recipes/${f}`, 'utf8'), (id) => by.get(id))) {
    count++
    const at = `${f} ${r.id}:`
    if (seen.has(r.id)) say(`${at} written twice`)
    seen.add(r.id)
    if (!existsSync(`${root}public/photos/${r.id}.webp`)) say(`${at} no photo`)
    if (titleCase(r.title) !== r.title) say(`${at} should be called ${titleCase(r.title)}`)
    if (!FORMS.includes(r.form)) say(`${at} form ${r.form}`)
    if (!MAINS.includes(r.main)) say(`${at} main ${r.main}`)
    if (!CUISINES.includes(r.cuisine)) say(`${at} cuisine ${r.cuisine}`)
    for (const t of r.tags) if (!TAGS.includes(t)) say(`${at} tag ${t}`)
    for (const k of r.kit) if (!KIT.includes(k)) say(`${at} kit ${k}`)
    if (!r.mins || r.mins < 5) say(`${at} time ${r.mins}`)
    const words = [r.title, r.blurb, ...r.lines.map((l) => `${l.id} ${l.note ?? ''}`), ...r.steps.map((x) => `${x.text} ${x.air ?? ''} ${x.slow ?? ''}`)].join(' ')
    if (HARAM.test(words)) say(`${at} mentions ${words.match(HARAM)![0]}`)
    const ids = r.lines.map((l) => l.id)
    if (new Set(ids).size !== ids.length) say(`${at} repeats ${ids.filter((x, i) => ids.indexOf(x) !== i)}`)
    const told = new Map<string, number>()
    for (const s of r.steps) for (const [which, t] of [['', s.text], ['air', s.air], ['slow', s.slow]] as const) {
      if (!t) continue
      for (const p of parseStep(t)) {
        if (p.t === 'ing') {
          const l = r.lines.find((x) => x.id === p.id)
          if (!l) { say(`${at} step mentions ${p.id}, which is not in the ingredients`); continue }
          if (which) continue
          const i = by.get(p.id)!
          const q = p.nameOnly ? 0 : p.frac ? l.qty * p.frac : p.qty === undefined ? l.qty
            : p.as === 'tbsp' ? p.qty * 3 * (i.tsp ?? 0) : p.as === 'tsp' ? p.qty * (i.tsp ?? 0) : p.as === 'ea' && i.unit !== 'ea' ? p.qty * (i.each ?? 0) : p.qty
          told.set(p.id, (told.get(p.id) ?? 0) + q)
        }
      }
      if (/[{}]|\[\d/.test(parseStep(t).filter((p) => p.t === 'text').map((p) => (p as { v: string }).v).join(''))) say(`${at} odd token in "${t.slice(0, 60)}"`)
    }
    for (const l of r.lines) {
      used.add(l.id)
      const q = told.get(l.id)
      if (q === undefined) say(`${at} ${l.id} is never used in the method`)
      else if (Math.abs(q - l.qty) > l.qty * 0.02 + 0.01) say(`${at} ${l.id}: method uses ${+q.toFixed(1)}, list has ${+l.qty.toFixed(1)}`)
    }
    if (r.kit.includes('oven') !== r.steps.some((s) => /@\d{3}/.test(s.text))) say(`${at} oven kit does not match the method`)
    const n = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugars: 0 }
    let cost = 0
    for (const l of r.lines) {
      const i = by.get(l.id)!
      const g = (i.unit === 'ea' ? l.qty * (i.each ?? 0) : l.qty) * (l.frying ? 0.3 : 1)
      for (const k of Object.keys(n) as (keyof typeof n)[]) n[k] += (i.n[k] * g) / 100 / 4
      if (i.packs.length) cost += Math.min(...i.packs.map((p) => p.price / p.size)) * l.qty / 4
    }
    const kinds = new Set(r.lines.filter((l) => !l.optional).map((l) => by.get(l.id)!.kind))
    const isVeg = ![...kinds].some((k) => meat.has(k))
    const isVegan = isVeg && ![...kinds].some((k) => k === 'dairy' || k === 'egg' || k === 'honey')
    if (n.kcal < 330 || n.kcal > 950) say(`${at} ${Math.round(n.kcal)} kcal a serving`)
    const file = f.replace('.txt', '')
    if (file === 'vegan' && !isVegan) say(`${at} is filed as vegan but has ${[...kinds]}`)
    if (file === 'veggie' && !isVeg) say(`${at} is filed as vegetarian but has ${[...kinds]}`)
    table.push(`${r.id.padEnd(28)} ${String(Math.round(n.kcal)).padStart(4)}kcal P${Math.round(n.protein)} C${Math.round(n.carbs)} F${Math.round(n.fat)} fib${Math.round(n.fibre)} £${cost.toFixed(2)} ${r.mins}m`)
  }
}
if (process.argv.includes('-v')) console.log(table.join('\n'))
if (!only) {
  const idle = ings.filter((i) => !used.has(i.id)).map((i) => i.id)
  console.log('not used by any recipe:', idle.join(' '))
  const photos = readdirSync(root + 'public/photos').filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5))
  console.log('photos with no recipe:', photos.filter((p) => !seen.has(p)).join(' '))
}
console.log(`${count} recipes, ${bad} problems`)
process.exit(bad ? 1 : 0)
