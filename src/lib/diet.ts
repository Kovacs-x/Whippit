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
  'mango-chutney cranberry-sauce salad-leaves rocket lettuce cucumber avocado sriracha spring-onion lemon lime anchovy hummus feta bay-leaf desiccated-coconut'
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
    } else if (l.optional || CAN_GO.has(l.id)) dropped.push(l.id)
    else return { blocked: i.many }
  }
  return swapped.length || dropped.length ? { recipe: { ...r, lines }, swapped, dropped } : { recipe: r, swapped, dropped }
}

export const isFit = (f: Fit | { blocked: string }): f is Fit => 'recipe' in f

export function groupOf(r: Pick<Recipe, 'main'>): MainGroup {
  if (r.main === 'chicken' || r.main === 'beef' || r.main === 'lamb') return r.main
  if (r.main === 'fish' || r.main === 'seafood') return 'fish'
  return 'veggie'
}

export const GROUP_NAMES: Record<MainGroup, string> = {
  chicken: 'Chicken', beef: 'Beef', lamb: 'Lamb', fish: 'Fish & prawns', veggie: 'Vegetarian',
}
export const GROUPS = Object.keys(GROUP_NAMES) as MainGroup[]
