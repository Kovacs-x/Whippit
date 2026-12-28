import type { Allergen, Kit, MainGroup } from '../lib/types.ts'
import type { Diet, DietRules } from '../lib/diet.ts'
import type { Units } from '../lib/format.ts'
import { SHOPS, type HalalRules, type ShopId } from '../lib/shops.ts'
import type { Taste } from '../lib/tastes.ts'
import type { Weekly } from '../lib/planner.ts'
import { memo, store } from './store.ts'

export interface Night { on: boolean; mins: number }
export const NO_LIMIT = 999

export interface Prefs {
  shops: ShopId[]
  halal: HalalRules
  /** Shops the household has a loyalty card for. */
  cards: ShopId[]
  /** Most supermarkets in a week. The butcher is extra. */
  maxShops: number
  /** What another supermarket has to save before we use it. */
  minSaving: number
  budget: number
  adults: number
  /** Younger children, who eat about half as much. */
  kids: number
  kidFriendly: boolean
  nights: Night[]
  tastes: Taste[]
  most: Record<MainGroup, number>
  repeatWeeks: number
  cuisines: Record<string, 'more' | 'less' | 'never'>
  /** Kitchens with a dinner or more in every plan. */
  weekly: Weekly
  diet: Diet
  prawns: boolean
  avoid: Allergen[]
  dislikes: string[]
  kit: Kit[]
  maxSpice: 0 | 1 | 2 | 3
  units: Units
  /** Setup has been finished. */
  ready: boolean
}

export const DEFAULTS: Prefs = {
  shops: [],
  halal: { on: true, shops: ['butcher'] },
  // They're free, or a pound at the Co-op, so most people have the ones for where they shop.
  cards: SHOPS.filter((s) => s.card).map((s) => s.id),
  // They picked their shops to be used.
  maxShops: 3,
  minSaving: 0,
  budget: 75,
  adults: 2,
  kids: 0,
  kidFriendly: false,
  nights: [45, 45, 45, 45, 45, 90, NO_LIMIT].map((mins) => ({ on: true, mins })),
  tastes: [],
  most: { chicken: 3, beef: 1, lamb: 2, fish: 2, veggie: 2 },
  repeatWeeks: 4,
  cuisines: {},
  weekly: {},
  diet: 'everything',
  prawns: true,
  avoid: [],
  dislikes: [],
  kit: ['hob', 'oven', 'grill', 'blender'],
  maxSpice: 2,
  units: 'metric',
  ready: false,
}

/** Each setting is saved on its own, so two people can change different ones at once. */
export const prefs = memo(() => [store.rev('prefs')], (): Prefs => ({ ...DEFAULTS, ...(Object.fromEntries(store.all('prefs')) as Partial<Prefs>) }))
export const setPrefs = (p: Partial<Prefs>) => store.write(Object.fromEntries(Object.entries(p).map(([k, v]) => [`prefs:${k}`, v])))

/** Has a kitchen's dinners in every plan, between so many and so many, or goes back to as they come. */
export function everyWeek(kitchen: string, range?: Weekly[string]) {
  const { [kitchen]: _, ...weekly } = prefs().weekly
  const { [kitchen]: now, ...cuisines } = prefs().cuisines
  setPrefs({ weekly: range ? { ...weekly, [kitchen]: range } : weekly, ...(range && now === 'never' ? { cuisines } : {}) })
}

export const portionsFor = (p: Pick<Prefs, 'adults' | 'kids'>) => Math.max(1, p.adults + p.kids * 0.5)

export const dietRules = memo(() => [prefs().diet, prefs().prawns, prefs().avoid, prefs().dislikes], (): DietRules => {
  const p = prefs()
  return { diet: p.diet, avoid: p.avoid, dislikes: p.prawns ? p.dislikes : [...p.dislikes, 'prawn'] }
})

/** Shops that sell the week's meat are only the ones the household trusts for halal. */
export const meatShops = (p: Prefs): ShopId[] => (p.halal.on ? p.halal.shops : p.shops)
