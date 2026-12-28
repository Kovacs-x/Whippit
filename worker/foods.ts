import list from '../src/data/ingredients.txt'
import { parseIngredients } from '../src/lib/parse.ts'
import { isMeat } from '../src/lib/shops.ts'
import type { Ingredient } from '../src/lib/types.ts'

let known: Map<string, Ingredient> | null = null
/** One of our ingredients, by the name its prices go under: "rice", or "halal.chicken-breast" for halal meat. */
export function foodOf(id: string): { i: Ingredient; halal: boolean } | null {
  known ??= new Map(parseIngredients(list).map((i) => [i.id, i]))
  const halal = id.startsWith('halal.'), i = known.get(halal ? id.slice(6) : id)
  return i?.packs.length && (!halal || isMeat(i)) ? { i, halal } : null
}
