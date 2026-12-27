import type { Ingredient, Line, Nutrition, Recipe } from './types.ts'
import { unitCost, type PriceBook } from './prices.ts'
import type { ShopId } from './shops.ts'

export const ZERO: Nutrition = { kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, fibre: 0 }

/** Most of the oil something is fried in stays in the pan. */
const FRYING = 0.3

export const gramsOf = (l: Line, i: Ingredient) => (i.unit === 'ea' ? l.qty * (i.each ?? 0) : l.qty)

/** Nutrition for one person. */
export function nutritionOf(r: Recipe, find: (id: string) => Ingredient | undefined): Nutrition {
  const t = { ...ZERO }
  for (const l of r.lines) {
    const i = find(l.id)
    if (!i) continue
    const g = (gramsOf(l, i) * (l.frying ? FRYING : 1)) / 100 / r.serves
    for (const k of Object.keys(t) as (keyof Nutrition)[]) t[k] += i.n[k] * g
  }
  return t
}

/** What the food in one portion costs. Whole packs are counted on the shopping list instead. */
export function costPerHead(r: Recipe, find: (id: string) => Ingredient | undefined, shops: ShopId[], book: PriceBook): number {
  let sum = 0
  for (const l of r.lines) {
    const i = find(l.id)
    if (!i || !i.packs.length) continue
    sum += (unitCost(i, l.qty, shops, book) ?? 0) * l.qty
  }
  return sum / r.serves
}
