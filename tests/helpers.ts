import { ingredientBy, RECIPES } from '../src/lib/data.ts'
import { fitRecipe, isFit, type DietRules } from '../src/lib/diet.ts'
import { costPerHead, nutritionOf } from '../src/lib/nutrition.ts'
import type { Candidate, PlanRules } from '../src/lib/planner.ts'
import type { BasketRules } from '../src/lib/basket.ts'
import type { PriceBook } from '../src/lib/prices.ts'
import type { ShopId } from '../src/lib/shops.ts'

export const find = (id: string) => ingredientBy.get(id)
export const EAT_ALL: DietRules = { diet: 'everything', avoid: [], dislikes: [] }
export const book = (over: Partial<PriceBook> = {}): PriceBook => ({ known: new Map(), products: new Map(), halal: { on: true, shops: ['butcher'] }, ...over })

export const basketRules = (over: Partial<BasketRules> = {}): BasketRules => ({
  find, shops: ['tesco', 'aldi', 'butcher'] as ShopId[], book: book(), maxShops: 2, minSaving: 4,
  have: new Map(), always: new Set(), got: new Set(), pins: new Map(), ...over,
})

export const candidates = (rules: DietRules = EAT_ALL, b: BasketRules = basketRules()): Candidate[] =>
  RECIPES.map((r) => fitRecipe(r, rules, find)).filter(isFit).map((f) => ({ recipe: f.recipe, n: nutritionOf(f.recipe, find), perHead: costPerHead(f.recipe, find, b.shops, b.book) }))

export const planRules = (over: Partial<PlanRules> = {}): PlanRules => ({
  nights: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ slot: String(d), day: d, mins: d < 5 ? 45 : 150, portions: 4 })),
  eaten: new Map(), repeatWeeks: 4, most: { chicken: 3, beef: 1, lamb: 2, fish: 2, veggie: 2 }, tastes: [], cuisines: {}, weekly: {},
  loved: new Set(), blocked: new Set(), kidFriendly: false, halal: true, maxSpice: 3, kit: ['oven', 'hob', 'grill', 'blender'],
  budget: 90, month: 1, basket: basketRules(), seed: 1, ...over,
})
