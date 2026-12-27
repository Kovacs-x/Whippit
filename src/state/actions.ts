import { ANY_SIZE, priceKey, type KnownPrice, type Product } from '../lib/prices.ts'
import type { ShopId } from '../lib/shops.ts'
import type { WeekId } from '../lib/weeks.ts'
import type { OwnRecipe } from '../lib/own.ts'
import { mealKey, nightsOf, type Extra, type ListItem, type Meal, type Tick } from './house.ts'
import { store } from './store.ts'

type Undo = () => void
type Changes = Record<string, unknown>
const save = (c: Changes): Undo => { const before = store.write(c); return () => { store.write(before) } }
export const undoTo = (before: Changes): Undo => () => { store.write(before) }

export const newId = () => { const a = crypto.getRandomValues(new Uint8Array(8)); return [...a].map((b) => (b % 36).toString(36)).join('') }

const meal = (week: WeekId, slot: string) => store.get<Meal>(mealKey(week, slot)) ?? null

/** Nights eating this one's leftovers need clearing when it goes. */
function orphans(week: WeekId, slot: string): Changes {
  const out: Changes = {}
  for (const n of nightsOf(week)) if (n.meal?.of === slot) out[mealKey(week, n.slot)] = null
  return out
}

export function choose(week: WeekId, slot: string, id: string): Undo {
  const old = meal(week, slot)
  return save({ [mealKey(week, slot)]: { r: id, ...(old?.n ? { n: old.n } : {}) } })
}
export const remove = (week: WeekId, slot: string): Undo => save({ ...orphans(week, slot), [mealKey(week, slot)]: null })
export const nightOff = (week: WeekId, slot: string, off: string): Undo => save({ ...orphans(week, slot), [mealKey(week, slot)]: { off } })
export const keep = (week: WeekId, slot: string, on: boolean): Undo => { const { lock: _, ...m } = meal(week, slot) ?? {}; return save({ [mealKey(week, slot)]: on ? { ...m, lock: 1 } : m }) }
export const portions = (week: WeekId, slot: string, n: number): Undo => save({ [mealKey(week, slot)]: { ...meal(week, slot), n } })

/** Cooks enough for a second night. */
export const cookDouble = (week: WeekId, slot: string, night: string): Undo => save({ ...orphans(week, slot), ...orphans(week, night), [mealKey(week, night)]: { of: slot } })
export const cookOnce = (week: WeekId, slot: string): Undo => save(orphans(week, slot))

/** Swaps what's on two nights. Leftovers have to come after the night they were cooked. */
export function move(week: WeekId, a: string, b: string): Undo {
  const at = (s: string) => (s === a ? b : s === b ? a : s)
  const out: Changes = {}
  const next = new Map<string, Meal | null>()
  for (const n of nightsOf(week)) if (n.slot === a || n.slot === b || n.meal?.of) next.set(at(n.slot), n.meal)
  for (const [slot, m] of next) out[mealKey(week, slot)] = m?.of ? (at(m.of)[0] < slot[0] ? { ...m, of: at(m.of) } : null) : m
  return save(out)
}

export function clearWeek(week: WeekId): Undo {
  const out: Changes = {}
  for (const n of nightsOf(week)) if (n.meal && !n.past) out[mealKey(week, n.slot)] = null
  return save(out)
}

export interface SavedWeek { name: string; at: string; meals: Record<string, Meal> }
export function saveWeek(week: WeekId, name: string): Undo {
  const meals = Object.fromEntries(nightsOf(week).filter((n) => n.meal).map((n) => { const { lock: _, ...m } = n.meal!; return [n.slot, m] }))
  return save({ [`saved:${newId()}`]: { name, at: new Date().toISOString(), meals } satisfies SavedWeek })
}
export function reuseWeek(week: WeekId, w: SavedWeek): Undo {
  const out: Changes = {}
  for (const n of nightsOf(week)) if (n.meal) out[mealKey(week, n.slot)] = null
  for (const [slot, m] of Object.entries(w.meals)) out[mealKey(week, slot)] = m
  return save(out)
}

export const love = (id: string, on: boolean): Undo => save({ [`fav:${id}`]: on ? 1 : null, ...(on ? { [`hide:${id}`]: null } : {}) })
export const hide = (id: string, on: boolean): Undo => save({ [`hide:${id}`]: on ? 1 : null, ...(on ? { [`fav:${id}`]: null } : {}) })
export const note = (id: string, text: string): Undo => save({ [`note:${id}`]: text.trim() || null })
export const saveOwn = (id: string, r: OwnRecipe): Undo => save({ [`own:${id}`]: r })
export function deleteOwn(id: string): Undo {
  const out: Changes = { [`own:${id}`]: null, [`fav:${id}`]: null, [`note:${id}`]: null }
  return save(out)
}

// ---- Shopping ----

export function tick(week: WeekId, x: ListItem): Undo {
  const key = `tick:${week}:${x.id}`
  if (x.tick) return save({ [key]: null, ...(x.ing.staple ? { [`cup:${x.id}`]: 'out' } : {}) })
  if (!x.choice || !x.shop) return () => {}
  const before = store.get<Tick>(key)
  const size = x.choice.size >= ANY_SIZE ? x.buy : x.choice.size
  // If the plan changed after a first trip, add to what's already been bought.
  const t: Tick = before && x.short ? { q: before.q + x.short, c: before.c, s: x.shop, at: new Date().toISOString() } : { q: size, c: x.cost, s: x.shop, at: new Date().toISOString() }
  return save({ [key]: t, ...(x.ing.staple ? { [`cup:${x.id}`]: 'in' } : {}) })
}
export function tickExtra(week: WeekId, e: Extra & { id: string; tick?: Tick }, shop: ShopId): Undo {
  return save({ [`tick:${week}:+${e.id}`]: e.tick ? null : { q: 1, c: e.price ?? 0, s: shop, at: new Date().toISOString() } })
}
export const alreadyGot = (week: WeekId, id: string, on: boolean): Undo => save({ [`got:${week}:${id}`]: on ? 1 : null })
export const buyFrom = (week: WeekId, id: string, shop: ShopId | null): Undo => save({ [`pin:${week}:${id}`]: shop })
export const setTrip = (week: WeekId, shops: ShopId[] | null): Undo => save({ [`trip:${week}`]: shops })
export const addExtra = (e: Extra): Undo => save({ [`extra:${newId()}`]: e })
export const editExtra = (id: string, e: Extra | null): Undo => save({ [`extra:${id}`]: e })

export const setPrice = (shop: ShopId, ing: string, size: number, price: number | null, card = false): Undo => save({ [`price:${priceKey(shop, ing, size)}`]: price === null ? null : ({ price, at: new Date().toISOString(), source: 'you', ...(card ? { card } : {}) } satisfies KnownPrice) })
export const setProduct = (shop: ShopId, ing: string, p: Product | null): Undo => save({ [`product:${shop}:${ing}`]: p })

export const cupboard = (id: string, on: boolean): Undo => save({ [`cup:${id}`]: on ? 'in' : 'out' })
export const setStock = (id: string, qty: number | null, at: string): Undo => save({ [`stock:${id}`]: qty === null ? { qty: 0, at } : { qty, at } })
