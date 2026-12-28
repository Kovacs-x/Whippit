import type { Nutrition, Recipe } from './types.ts'
import { groupOf } from './diet.ts'

export type Taste =
  | 'protein' | 'healthy' | 'lowcarb' | 'lowfat' | 'lowcal' | 'lowsugar' | 'fibre' | 'med'
  | 'plants' | 'meat' | 'quick' | 'family' | 'comfort' | 'batch' | 'grill' | 'spicy'

export const TASTES: { id: Taste; name: string; about: string }[] = [
  { id: 'family', name: 'Family Favourites', about: 'Crowd-pleasers that go easy on the chilli' },
  { id: 'quick', name: 'Quick', about: 'On the table in half an hour' },
  { id: 'healthy', name: 'Balanced', about: 'Plenty of veg, sensible calories' },
  { id: 'protein', name: 'High Protein', about: '35g or more a portion' },
  { id: 'grill', name: 'Kebabs & Grills', about: 'Skewers, kofta and anything charred' },
  { id: 'comfort', name: 'Comfort Food', about: 'Pies, stews and bakes' },
  { id: 'med', name: 'Mediterranean', about: 'Olive oil, fish, beans and bright veg' },
  { id: 'spicy', name: 'Bring the Heat', about: 'Properly spicy dinners' },
  { id: 'plants', name: 'More Plants', about: 'Beans, lentils, tofu and veg up front' },
  { id: 'meat', name: 'Meat Lover', about: 'More chicken, lamb and beef' },
  { id: 'batch', name: 'Cook Once, Eat Twice', about: 'Dinners that double and freeze well' },
  { id: 'lowcarb', name: 'Lower Carb', about: 'Under about 45g a portion' },
  { id: 'lowfat', name: 'Lower Fat', about: 'Under about 18g a portion' },
  { id: 'lowcal', name: 'Lighter', about: 'Around 550 calories or less' },
  { id: 'lowsugar', name: 'Lower Sugar', about: 'Under about 8g a portion' },
  { id: 'fibre', name: 'High Fibre', about: '10g or more a portion' },
]

/** Kitchens where halal is simply how the food is cooked. */
export const HALAL_KITCHENS = new Set(['Pakistani', 'Turkish', 'Lebanese', 'Middle Eastern', 'Moroccan', 'North African', 'Persian', 'Central Asian', 'Malaysian', 'Indonesian', 'Somali'])

const MED = new Set(['Italian', 'Greek', 'Spanish', 'Turkish', 'Lebanese', 'Moroccan', 'Middle Eastern', 'North African', 'Portuguese', 'French'])
const ramp = (v: number, zero: number, one: number) => Math.max(0, Math.min(1, (v - zero) / (one - zero)))

/** How well a dinner suits one taste, from 0 to 1. */
export function suits(t: Taste, r: Recipe, n: Nutrition): number {
  const g = groupOf(r)
  switch (t) {
    case 'protein': return ramp(n.protein, 24, 42)
    case 'healthy': return (ramp(n.fibre, 4, 10) + ramp(n.kcal, 850, 600) + ramp(n.fat, 38, 20)) / 3
    case 'lowcarb': return ramp(n.carbs, 72, 40)
    case 'lowfat': return ramp(n.fat, 32, 16)
    case 'lowcal': return ramp(n.kcal, 760, 540)
    case 'lowsugar': return ramp(n.sugars, 18, 7)
    case 'fibre': return ramp(n.fibre, 5, 12)
    case 'med': return MED.has(r.cuisine) ? 0.6 + (r.lines.some((l) => l.id === 'olive-oil') ? 0.2 : 0) + (g === 'fish' || g === 'veggie' ? 0.2 : 0) : 0
    case 'plants': return g === 'veggie' ? 1 : g === 'fish' ? 0.3 : 0
    case 'meat': return g === 'chicken' || g === 'beef' || g === 'lamb' ? 1 : 0
    case 'quick': return ramp(r.mins, 50, 28)
    case 'family': return (r.tags.includes('family') ? 1 : 0.25) * (r.spice >= 2 ? 0.4 : 1)
    case 'comfort': return r.tags.includes('cosy') || r.form === 'pie' || r.form === 'bake' ? 1 : 0
    case 'batch': return r.tags.includes('batch') ? 1 : r.tags.includes('ahead') ? 0.6 : 0
    case 'grill': return r.form === 'grill' || /kebab|kofta|shish|doner|satay|tikka|tandoori/i.test(r.title) ? 1 : 0
    case 'spicy': return r.spice >= 3 ? 1 : r.spice === 2 ? 0.75 : 0
  }
}

/** Months when British-grown veg is at its best and cheapest. */
export const SEASON: Record<string, [number, number]> = {
  asparagus: [4, 6], 'broad-beans': [5, 8], courgette: [6, 9], aubergine: [7, 10], tomato: [6, 9], 'cherry-tomato': [6, 9],
  squash: [9, 12], leek: [10, 3], kale: [10, 3], 'red-cabbage': [9, 2], 'new-potato': [4, 7], 'green-beans': [6, 9],
  beetroot: [7, 11], cauliflower: [9, 4], 'corn-cob': [8, 9], spinach: [4, 10], pepper: [6, 9], lettuce: [5, 9], cabbage: [9, 3], 'sweet-potato': [9, 3],
}

export function inSeason(r: Recipe, month: number): boolean {
  return r.lines.some((l) => { const s = SEASON[l.id]; return s && (s[0] <= s[1] ? month >= s[0] && month <= s[1] : month >= s[0] || month <= s[1]) })
}
/** Hot soups in July and cold salads in January are both a bit sad. */
export function weatherFit(r: Recipe, month: number): number {
  const warm = month >= 5 && month <= 9
  const cosy = r.tags.includes('cosy') || r.form === 'soup' || r.form === 'stew'
  const light = r.tags.includes('fresh') || r.form === 'salad' || r.form === 'grill'
  return warm ? (cosy ? -1 : light ? 1 : 0) : (cosy ? 1 : r.form === 'salad' ? -1 : 0)
}
