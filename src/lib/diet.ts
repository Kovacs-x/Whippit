import { titleCase } from './format.ts'
import type { Allergen, Ingredient, Kind, Line, MainGroup, Recipe } from './types.ts'

export type Diet = 'everything' | 'pescatarian' | 'vegetarian' | 'vegan'

export interface DietRules {
  diet: Diet
  avoid: Allergen[]
  /** Ingredient ids nobody wants to eat. */
  dislikes: string[]
}

export interface Fit {
  recipe: Recipe
  swapped: { from: string; to: string }[]
  dropped: string[]
}

type Find = (id: string) => Ingredient | undefined

const VEGGIE: Kind[] = ['plant', 'dairy', 'egg', 'honey']
const KINDS: Record<Diet, Set<Kind> | null> = {
  everything: null,
  pescatarian: new Set([...VEGGIE, 'fish', 'shell']),
  vegetarian: new Set(VEGGIE),
  vegan: new Set<Kind>(['plant']),
}

/** What to use instead, best first. Anything not listed can only be left out or rules the dinner out. */
const SWAPS: Record<string, string[]> = {
  'soy-sauce': ['tamari'],
  'dark-soy': ['tamari'],
  'mushroom-sauce': ['tamari'],
  worcestershire: ['soy-sauce', 'tamari'],
  'fish-sauce': ['soy-sauce', 'tamari'],
  spaghetti: ['gf-spaghetti'],
  linguine: ['gf-spaghetti'],
  tagliatelle: ['gf-spaghetti'],
  penne: ['gf-penne'],
  macaroni: ['gf-penne'],
  farfalle: ['gf-penne'],
  orzo: ['rice'],
  flour: ['gf-flour'],
  'self-raising-flour': ['gf-flour'],
  breadcrumbs: ['gf-breadcrumbs'],
  tortilla: ['corn-tortilla', 'gf-wraps'],
  'burger-bun': ['sub-roll', 'gf-rolls'],
  'sub-roll': ['gf-rolls'],
  bread: ['gf-bread'],
  baguette: ['gf-bread'],
  naan: ['flatbread', 'gf-wraps'],
  pitta: ['gf-wraps'],
  flatbread: ['gf-wraps'],
  chapati: ['flatbread', 'gf-wraps'],
  couscous: ['quinoa'],
  bulgur: ['quinoa'],
  vermicelli: ['rice-noodles'],
  'egg-noodles': ['rice-noodles'],
  soba: ['rice-noodles'],
  'veg-stock': ['gf-stock'],
  'chicken-stock': ['veg-stock', 'gf-stock'],
  'beef-stock': ['veg-stock', 'gf-stock'],
  milk: ['oat-milk', 'soya-milk'],
  yoghurt: ['soya-yoghurt'],
  'soured-cream': ['soya-yoghurt'],
  'creme-fraiche': ['soya-yoghurt', 'dairy-free-cream'],
  'double-cream': ['dairy-free-cream'],
  butter: ['dairy-free-spread', 'olive-oil'],
  cheddar: ['vegan-cheese'],
  parmesan: ['vegan-cheese'],
  mozzarella: ['vegan-cheese'],
  feta: ['vegan-cheese'],
  paneer: ['tofu'],
  honey: ['maple-syrup'],
  mayonnaise: ['vegan-mayo'],
  'thai-red-paste': ['vegan-thai-red-paste'],
  'thai-green-paste': ['vegan-thai-green-paste'],
  peanuts: ['cashews', 'pumpkin-seeds'],
  almonds: ['pumpkin-seeds'],
  cashews: ['peanuts', 'pumpkin-seeds'],
  walnuts: ['pumpkin-seeds'],
  'pine-nuts': ['pumpkin-seeds'],
  'peanut-butter': ['tahini'],
  'sesame-oil': ['oil'],
  'red-onion': ['onion'],
  kale: ['spinach'],
  aubergine: ['courgette'],
}

/** Dinner still works without these, so they are left out rather than losing the recipe. */
const CAN_GO = new Set((
  'sesame-seeds peanuts almonds cashews walnuts pine-nuts pumpkin-seeds coriander parsley mint basil dill chives thyme rosemary ' +
  'jalapenos chilli chilli-flakes olives capers gherkins sultanas pomegranate soured-cream wholegrain-mustard celery radish sumac ' +
  'mango-chutney cranberry-sauce salad-leaves rocket lettuce cucumber avocado sriracha spring-onion lemon lime anchovy hummus feta bay-leaf desiccated-coconut banana'
).split(' '))

export function allowed(i: Ingredient, rules: DietRules): boolean {
  const kinds = KINDS[rules.diet]
  if (kinds && !kinds.has(i.kind)) return false
  if (i.allergens.some((a) => rules.avoid.includes(a))) return false
  return !rules.dislikes.includes(i.id)
}

const weigh = (i: Ingredient, qty: number) => (i.unit === 'ea' ? qty * (i.each ?? 1) : qty)

function swapLine(l: Line, from: Ingredient, to: Ingredient): Line {
  const base: Line = { ...l, id: to.id, from: l.from ?? l.id }
  if (from.unit === to.unit && from.unit !== 'ea') return base
  if (from.unit === 'ea' && to.unit === 'ea') {
    // One for one when the pieces are a similar size, otherwise match the weight.
    const ratio = (from.each ?? 1) / (to.each ?? 1)
    const near = ratio > 0.6 && ratio < 1.7
    return { ...base, qty: near ? l.qty : Math.max(1, Math.round(l.qty * ratio)) }
  }
  const grams = weigh(from, l.qty)
  return to.unit === 'ea' ? { ...base, qty: Math.max(1, Math.round(grams / (to.each ?? 1))), as: 'ea' } : { ...base, qty: grams, as: to.unit }
}

const CHEESE = /\b(?:cheddar|parmesan|mozzarella|cheese)\b/gi
/** How a swapped ingredient turns up in a dinner's name, and what to say instead. */
const NAMED: Record<string, RegExp> = {
  paneer: /\bpaneer\b/gi, feta: /\b(?:feta|cheese)\b/gi, cheddar: CHEESE, parmesan: CHEESE, mozzarella: CHEESE, honey: /\bhoney\b/gi, aubergine: /\baubergines?\b/gi, kale: /\bkale\b/gi, couscous: /\bcouscous\b/gi, bulgur: /\bbulgur(?: wheat)?\b/gi, orzo: /\borzo\b/gi,
  linguine: /\blinguine\b/gi, tagliatelle: /\btagliatelle\b/gi, farfalle: /\bfarfalle\b/gi, 'peanut-butter': /\bpeanut(?: butter)?\b/gi, peanuts: /\bpeanuts?\b/gi, cashews: /\bcashews?\b/gi, almonds: /\balmonds?\b/gi, walnuts: /\bwalnuts?\b/gi, 'pine-nuts': /\bpine nuts?\b/gi,
}
const SAY: Record<string, string> = {
  tofu: 'tofu', 'vegan-cheese': 'vegan cheese', 'maple-syrup': 'maple', courgette: 'courgette', spinach: 'spinach', quinoa: 'quinoa', rice: 'rice', 'gf-spaghetti': 'spaghetti', 'gf-penne': 'penne', tahini: 'tahini', 'pumpkin-seeds': 'pumpkin seed', cashews: 'cashew', peanuts: 'peanut',
}
function rename(text: string, swapped: Fit['swapped']): string {
  return swapped.reduce((t, s) => (NAMED[s.from] && SAY[s.to] ? t.replace(NAMED[s.from], (m, at: number) => {
    if (/vegan $/i.test(t.slice(0, at))) return m
    const say = SAY[s.to] + (/s$/i.test(m) && !/couscous$/i.test(m) ? 's' : '')
    return /^[A-Z]/.test(m) ? say.charAt(0).toUpperCase() + say.slice(1) : say
  }) : t), text)
}
/** "Spaghetti with anchovy" isn't worth offering without the anchovy. */
const headline = (r: Recipe, i: Ingredient) => [i.id.replace(/-/g, ' '), i.one, i.many].some((w) => ` ${r.title.toLowerCase()} `.includes(` ${w.replace(/^fresh /, '')} `) || r.title.toLowerCase().includes(`${w.replace(/^fresh /, '')},`))

/** The dinner made to suit the household, or the reason it can't be. */
export function fitRecipe(r: Recipe, rules: DietRules, find: Find): Fit | { blocked: string } {
  const lines: Line[] = []
  const swapped: Fit['swapped'] = []
  const dropped: string[] = []
  for (const l of r.lines) {
    const i = find(l.id)
    if (!i || allowed(i, rules)) { lines.push(l); continue }
    const alt = (SWAPS[l.id] ?? []).map(find).find((x) => x && allowed(x, rules))
    if (alt) {
      lines.push(swapLine(l, i, alt))
      swapped.push({ from: l.id, to: alt.id })
    } else if ((l.optional || CAN_GO.has(l.id)) && !headline(r, i)) dropped.push(l.id)
    else return { blocked: i.many }
  }
  if (!swapped.length && !dropped.length) return { recipe: r, swapped, dropped }
  // Without its anchovies a puttanesca counts as a vegetarian night.
  const fishy = groupOf(r) === 'fish' && !lines.some((l) => { const k = find(l.id)?.kind; return k === 'fish' || k === 'shell' })
  const main = fishy ? 'veg' : r.main === 'cheese' && swapped.some((s) => s.to === 'tofu') ? 'tofu' : r.main
  return { recipe: { ...r, title: titleCase(rename(r.title, swapped)), blurb: rename(r.blurb, swapped), main, lines }, swapped, dropped }
}

export const isFit = (f: Fit | { blocked: string }): f is Fit => 'recipe' in f

export function groupOf(r: Pick<Recipe, 'main'>): MainGroup {
  if (r.main === 'chicken' || r.main === 'beef' || r.main === 'lamb') return r.main
  if (r.main === 'fish' || r.main === 'seafood') return 'fish'
  return 'veggie'
}

export const GROUP_NAMES: Record<MainGroup, string> = {
  chicken: 'Chicken', beef: 'Beef', lamb: 'Lamb', fish: 'Fish & Prawns', veggie: 'Vegetarian',
}
export const GROUPS = Object.keys(GROUP_NAMES) as MainGroup[]
