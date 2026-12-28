import text from '../data/ingredients.txt?raw'
import credits from '../data/credits.json'
import { parseIngredients, parseRecipes } from './parse.ts'
import type { Ingredient, Recipe } from './types.ts'

const files = import.meta.glob<string>('../data/recipes/*.txt', { query: '?raw', import: 'default', eager: true })

export const INGREDIENTS: Ingredient[] = parseIngredients(text)
export const ingredientBy: ReadonlyMap<string, Ingredient> = new Map(INGREDIENTS.map((i) => [i.id, i]))
export const RECIPES: Recipe[] = Object.values(files).flatMap((t) => parseRecipes(t, (id) => ingredientBy.get(id)))
export const recipeBy: ReadonlyMap<string, Recipe> = new Map(RECIPES.map((r) => [r.id, r]))

/** Photographer, title and page for each photo, and its licence when that isn't CC BY 2.0. */
export type Credit = [author: string, title: string, url: string, licence?: string]
export const CREDITS = credits as unknown as Record<string, Credit>
/** What a photo is shared under, and where that's written out. */
export function licenceOf(c: Credit): { name: string; url?: string } {
  const name = c[3] ?? 'CC BY 2.0', m = name.match(/^CC (BY|BY-SA) (\d\.\d)$/)
  return m ? { name, url: `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/` } : { name }
}
