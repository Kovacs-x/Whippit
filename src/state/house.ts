import { shelfName, titleCase } from '../lib/format.ts'
import type { Ingredient, MainGroup, Recipe } from '../lib/types.ts'
import { INGREDIENTS, ingredientBy, RECIPES } from '../lib/data.ts'
import { fitRecipe, groupOf, isFit, type Fit } from '../lib/diet.ts'
import { costPerHead, nutritionOf } from '../lib/nutrition.ts'
import { buildBasket, compareTrips, needsOf, type Basket, type BasketItem, type BasketRules, type Dish, type Trip } from '../lib/basket.ts'
import { alternatives, canCook, cheapest, plan, timeOn, type Alternative, type Candidate, type NightAsk, type Plan, type PlanRules } from '../lib/planner.ts'
import { PER_KG } from '../lib/live.ts'
import { canMiss, dealPrice, type KnownPrice, type PriceBook, type Product } from '../lib/prices.ts'
import { shopBy, type ShopId } from '../lib/shops.ts'
import { stockAt, type StockEntry, type Use } from '../lib/stock.ts'
import { toRecipe, unknownIngredient, wordList, type OwnRecipe } from '../lib/own.ts'
import { HALAL_KITCHENS, inSeason } from '../lib/tastes.ts'
import { daysBetween, addDays, addWeeks, isoDay, mondayOf, toDate, weekday, weeksBetween, type WeekId } from '../lib/weeks.ts'
import { deals, livePacks } from './live.ts'
import { memo, memoBy, store } from './store.ts'
import { dietRules, portionsFor, prefs, type Prefs } from './prefs.ts'

/** What's down for one night. */
export interface Meal {
  /** Dinner id. */
  r?: string
  /** Portions, when it's not the usual number. */
  n?: number
  lock?: 1
  /** Not cooking, and why. */
  off?: string
  /** Eating what was left from this night. */
  of?: string
}

export interface Night {
  week: WeekId
  /** Day number, with "+" for a second dish. */
  slot: string
  day: number
  date: string
  second: boolean
  meal: Meal | null
  /** The dinner, already changed to suit the household. */
  recipe?: Recipe
  fit?: Fit
  /** Set when the dinner has something in it they no longer eat. */
  clash?: string
  /** How many are eating. */
  eat: number
  /** How many portions get cooked, counting any for another night. */
  cook: number
  /** Where tonight's leftovers came from. */
  from?: Night
  /** The night that gets this dinner's leftovers. */
  gives?: string
  past: boolean
  today: boolean
}

export interface Tick { /** Amount bought. */ q: number; /** What it cost. */ c: number; s: ShopId; at: string }
export interface Extra { name: string; shop?: ShopId; price?: number; /** The price is with the shop's loyalty card. */ card?: true; every?: boolean; week: WeekId; code?: string; /** Finds its price among the ones that have been checked. */ seen?: string; note?: string }

export const todayIso = () => isoDay(new Date())
export const thisWeek = () => mondayOf(new Date())
/** From Friday on, people are usually thinking about the week ahead. */
export const firstWeek = () => (weekday(toDate(todayIso())) >= 4 ? addWeeks(thisWeek(), 1) : thisWeek())
export const mealKey = (week: WeekId, slot: string) => `meal:${week}:${slot}`

// ---- Recipes and ingredients ----

const ownList = memo(() => [store.rev('own')], () => store.all<OwnRecipe>('own'))

const unknown = memo(() => [store.rev('own')], () => {
  const m = new Map<string, Ingredient>()
  for (const [, r] of ownList()) for (const l of r.lines) if (!ingredientBy.has(l.id) && !m.has(l.id)) m.set(l.id, unknownIngredient(l.id, l.label, l.as === 'g' || l.as === 'ml' ? l.as : 'ea'))
  return m
})
export const findIng = (id: string): Ingredient | undefined => ingredientBy.get(id) ?? unknown().get(id)

export const library = memo(() => [store.rev('own')], (): Recipe[] => [...ownList().map(([id, r]) => toRecipe(id, r)), ...RECIPES])
const libraryBy = memo(() => [library()], () => new Map(library().map((r) => [r.id, r])))
export const recipeAsWritten = (id: string) => libraryBy().get(id)

let words: [string, string][] | null = null
export const wordsList = () => (words ??= wordList(INGREDIENTS))

const fits = memo(() => [library(), dietRules()], () => new Map(library().map((r) => [r.id, fitRecipe(r, dietRules(), findIng)])))
/** The dinner with any swaps this household needs, or why it's not suitable. */
export const fitOf = (id: string) => fits().get(id)

export const book = memo(() => [store.rev('price'), store.rev('product'), livePacks(), store.get('~:day'), prefs().halal, prefs().cards], (): PriceBook => ({
  known: new Map(store.all<KnownPrice>('price')), products: new Map(store.all<Product>('product')), live: livePacks(), deals: { get: (id) => deals().get(id) }, halal: prefs().halal, cards: prefs().cards,
}))

/** Shops the household uses, with the butcher added when that's where the meat comes from. */
export const shopsOf = (p: Prefs): ShopId[] => {
  const all = [...p.shops, ...(p.halal.on ? p.halal.shops : [])]
  const known = [...new Set(all)].filter((s) => shopBy[s])
  return known.length ? known : ['tesco']
}
const shops = memo(() => [prefs().shops, prefs().halal], () => shopsOf(prefs()))

/** Every dinner that suits the household. */
export const suited = memo(() => [fits()], () => [...fits().values()].filter(isFit).map((f) => f.recipe))
const costed = memo(() => [fits(), book(), shops()], () => new Map<string, Candidate>())
/** What's in a dinner and what it costs, if it suits the household. Only worked out when it's wanted, so a week doesn't have to wait for every dinner there is. */
export function candidateOf(id: string): Candidate | undefined {
  const f = fits().get(id)
  let c = costed().get(id)
  if (!c && f && isFit(f)) costed().set(id, (c = { recipe: f.recipe, n: nutritionOf(f.recipe, findIng), perHead: costPerHead(f.recipe, findIng, shops(), book()) }))
  return c
}
/** The same for every dinner that suits them. */
export const candidates = memo(() => [costed()], (): Candidate[] => [...fits().keys()].flatMap((id) => candidateOf(id) ?? []))

/** The same figures for a dinner that doesn't suit the household, so its page still works. */
export function detailsOf(id: string): Candidate | undefined {
  const c = candidateOf(id)
  if (c) return c
  const r = recipeAsWritten(id)
  return r && { recipe: r, n: nutritionOf(r, findIng), perHead: costPerHead(r, findIng, shops(), book()) }
}

export const hidden = memo(() => [store.rev('hide')], () => new Set(store.all('hide').map(([id]) => id)))
export const loved = memo(() => [store.rev('fav')], () => new Set(store.all('fav').map(([id]) => id)))

// ---- Weeks ----

export const nightsOf = memoBy((week) => [store.rev('meal'), fits(), prefs(), todayIso(), week], (week): Night[] => {
  const today = todayIso()
  const eat = portionsFor(prefs())
  const meals = new Map(store.all<Meal>('meal', `${week}:`))
  const nights: Night[] = []
  for (let day = 0; day < 7; day++) for (const second of [false, true]) {
    const slot = `${day}${second ? '+' : ''}`
    const meal = meals.get(slot) ?? null
    if (second && !meal) continue
    const date = addDays(week, day)
    const n: Night = { week, slot, day, date, second, meal, eat: meal?.n ?? eat, cook: 0, past: date < today, today: date === today }
    if (meal?.r) {
      const f = fitOf(meal.r)
      if (f && isFit(f)) { n.recipe = f.recipe; n.fit = f } else if (f) { n.recipe = recipeAsWritten(meal.r); n.clash = f.blocked }
      if (n.recipe) n.cook = n.eat
    }
    nights.push(n)
  }
  for (const n of nights) if (n.meal?.of) {
    const from = nights.find((x) => x.slot === n.meal!.of && x.recipe)
    if (from) { n.from = from; from.cook += n.eat; from.gives = n.slot }
  }
  return nights
})

/** Cooked dishes that need shopping for. */
export const dishesOf = (week: WeekId): Dish[] => nightsOf(week).filter((n) => n.recipe).map((n) => ({ slot: n.slot, recipe: n.recipe!, portions: n.cook }))
export const hasPlan = (week: WeekId) => nightsOf(week).some((n) => n.recipe)

/** How many weeks away each dinner last was, or next is. */
function eatenAround(week: WeekId): Map<string, number> {
  const m = new Map<string, number>()
  for (const [id, meal] of store.all<Meal>('meal')) {
    const w = id.slice(0, 10)
    if (w === week || !meal.r) continue
    const away = Math.abs(weeksBetween(week, w))
    const now = m.get(meal.r)
    if (now === undefined || away < now) m.set(meal.r, away)
  }
  return m
}

// ---- Kitchen ----

/** Staples most kitchens have run out of as often as not, so they start on the list. */
const START_OUT = new Set(['butter', 'rice', 'peas', 'peanut-butter', 'gravy'])
export const staples = INGREDIENTS.filter((i) => i.staple)
export const inCupboard = (id: string): boolean => {
  const set = store.get<string>(`cup:${id}`)
  return set ? set === 'in' : !!ingredientBy.get(id)?.staple && !START_OUT.has(id)
}
const cupboard = memo(() => [store.rev('cup')], () => new Set(staples.filter((i) => inCupboard(i.id)).map((i) => i.id)))

export const ticksOf = memoBy((week) => [store.rev('tick'), week], (week) => new Map(store.all<Tick>('tick', `${week}:`)))
const usesOf = memoBy((week) => [nightsOf(week)], (week) => {
  const out = new Map<string, Use[]>()
  for (const n of needsOf(dishesOf(week)).values()) out.set(n.id, n.uses.map((u) => ({ day: Number(u.slot[0]), qty: u.qty })))
  return out
})
const boughtIn = (week: WeekId): Map<string, StockEntry> => new Map([...ticksOf(week)].filter(([id]) => !id.startsWith('+')).map(([id, t]) => [id, { qty: t.q, at: t.at }]))

const manualStock = memo(() => [store.rev('stock')], () => new Map(store.all<StockEntry>('stock')))

/** What should be in the kitchen when a week starts. */
export const kitchenAt = memoBy((week) => [store.rev('stock'), store.rev('tick'), store.rev('meal'), fits(), prefs(), week], (week) => {
  const m = stockAt(week, { find: findIng, manual: manualStock(), bought: boughtIn, used: usesOf })
  // Amounts typed in part way through the week don't include what was already cooked.
  for (const [id, e] of manualStock()) if (mondayOf(e.at) === week) {
    const day = weekday(toDate(e.at))
    const before = (usesOf(week).get(id) ?? []).reduce((t, u) => t + (u.day < day ? u.qty : 0), 0)
    if (before) m.set(id, (m.get(id) ?? 0) + before)
  }
  return m
})

// ---- Shopping ----

export const tripOf = (week: WeekId) => store.get<ShopId[]>(`trip:${week}`)
const isMarket = (s: ShopId) => !shopBy[s].meatOnly

/** Prices as they'll be on the day of that week's shopping, which could be as soon as the Friday before. */
export const bookFor = memoBy((week) => [book(), todayIso(), week], (week): PriceBook => ({ ...book(), day: [todayIso(), addDays(week, -3)].sort()[1] }))

function rulesFor(week: WeekId, any = false): BasketRules {
  const p = prefs()
  const trip = any ? undefined : tripOf(week)?.filter((s) => shops().includes(s))
  const pins = new Map(store.all<ShopId>('pin', `${week}:`))
  // Something already in the trolley stays with the shop it came from.
  for (const [id, t] of ticksOf(week)) if (shops().includes(t.s)) pins.set(id, t.s)
  return {
    find: findIng, book: bookFor(week), have: kitchenAt(week), always: cupboard(), pins: any ? new Map() : pins,
    got: new Set(store.all('got', `${week}:`).map(([id]) => id)),
    shops: trip?.length ? [...trip, ...shops().filter((s) => !isMarket(s))] : shops(),
    maxShops: trip?.length ? trip.length : any ? 1 : p.maxShops, minSaving: trip?.length ? 0 : p.minSaving,
  }
}

export interface ListItem extends BasketItem { ing: Ingredient; tick?: Tick; /** Bought, but the plan now needs more. */ short?: number }
/** Something the household added. If nobody typed a price, `checked` is when the one we have was read, and `kilo` means it's for a kilo. */
export type Added = Extra & { id: string; tick?: Tick; checked?: string; kilo?: true }
export interface List extends Omit<Basket, 'items'> {
  items: ListItem[]
  /** Bought this week, but no dinner uses it any more. */
  spare: { ing: Ingredient; tick: Tick }[]
  extras: Added[]
  extrasTotal: number
  spent: number
  done: number
  count: number
}

const basketDeps = (week: WeekId) => [store.rev('meal'), store.rev('tick'), store.rev('cup'), store.rev('stock'), store.rev('got'), store.rev('pin'), store.rev('trip'), store.rev('extra'), book(), fits(), prefs(), todayIso(), week]

export const listOf = memoBy(basketDeps, (week): List => {
  const needs = needsOf(dishesOf(week))
  const rules = rulesFor(week)
  const b = buildBasket(needs, rules)
  const ticks = ticksOf(week)
  let spent = 0
  const items = b.items.map((x): ListItem => {
    const item: ListItem = { ...x, ing: findIng(x.id)! }
    const t = ticks.get(x.id)
    if (!t) return item
    if (x.status !== 'buy' || t.q >= x.buy - Math.max(canMiss(item.ing, x.buy), x.buy * 0.08)) { item.tick = t; if (x.status === 'buy') { item.cost = t.c; item.shop = t.s } } else item.short = x.buy - t.q
    return item
  })
  const spare = [...ticks].filter(([id]) => !id.startsWith('+') && !needs.has(id)).flatMap(([id, tick]) => { const ing = findIng(id); return ing ? [{ ing, tick }] : [] })
  const extras = store.all<Extra>('extra').map(([id, e]): Added => {
      const deal = !e.price && e.seen ? deals().get(e.seen) : undefined
      const now = deal && dealPrice(deal, rules.book.day)
      return { ...e, name: titleCase(e.name), ...(now ? { price: now.price, ...(now.card ? { card: now.card } : {}), ...(deal.said === PER_KG ? { kilo: true as const } : {}), checked: deal.at } : {}), id, tick: ticks.get(`+${id}`) }
    })
    .filter((e) => e.every ? e.week <= week : e.week === week || (e.week < week && !store.get(`tick:${e.week}:+${e.id}`)))
  const extrasTotal = extras.reduce((t, e) => t + (e.tick?.c ?? e.price ?? 0), 0)
  for (const t of ticks.values()) spent += t.c
  const buying = items.filter((x) => x.status === 'buy')
  const total = buying.reduce((t, x) => t + x.cost, 0) + spare.reduce((t, x) => t + x.tick.c, 0)
  const perShop = new Map<ShopId, { total: number; count: number }>()
  const add = (s: ShopId, c: number) => { const x = perShop.get(s) ?? { total: 0, count: 0 }; x.total += c; x.count++; perShop.set(s, x) }
  for (const x of buying) if (x.shop) add(x.shop, x.cost)
  const first = [...perShop].filter(([s]) => isMarket(s)).sort((a, c) => c[1].count - a[1].count)[0]?.[0] ?? shops().find(isMarket) ?? shops()[0]
  for (const e of extras) add(e.tick?.s ?? (e.shop && shops().includes(e.shop) ? e.shop : first), e.tick?.c ?? e.price ?? 0)
  return {
    ...b, items, spare, total: Math.round(total * 100) / 100, spent,
    extras: extras.map((e) => ({ ...e, shop: e.tick?.s ?? (e.shop && shops().includes(e.shop) ? e.shop : first) })), extrasTotal,
    shops: shops().filter((s) => perShop.has(s)).map((shop) => ({ shop, ...perShop.get(shop)! })),
    count: buying.length + extras.length, done: buying.filter((x) => x.tick).length + extras.filter((e) => e.tick).length,
  }
})

/** Other ways to do this week's shop, with what each would cost. */
export const tripsOf = memoBy(basketDeps, (week): Trip[] => {
  const all = buildBasket(needsOf(dishesOf(week)), rulesFor(week, true))
  return compareTrips(all.items, shops(), 3, prefs().minSaving)
})

// ---- Planning ----

export type Shape = 'shuffle' | 'fill'

function asksFor(week: WeekId, shape: Shape, only?: string): NightAsk[] {
  const p = prefs()
  const out: NightAsk[] = []
  for (const n of nightsOf(week)) {
    const usual = p.nights[n.day] ?? { on: true, mins: 45 }
    const ask = { slot: n.slot, day: n.day, mins: usual.mins, portions: n.cook || n.eat }
    if (n.recipe) out.push({ ...ask, fixed: n.past || n.meal?.lock || shape === 'fill' || n.gives || (only && only !== n.slot) ? n.recipe.id : undefined })
    else if (!n.meal && usual.on && !n.past && !only) out.push(ask)
  }
  return out
}

function planRules(week: WeekId, nights: NightAsk[]): PlanRules {
  const p = prefs()
  const own = nightsOf(week)
  // Nights that stay as they are still count towards the week's money.
  return {
    nights, eaten: eatenAround(week), repeatWeeks: p.repeatWeeks, most: p.most, tastes: p.tastes, cuisines: p.cuisines, weekly: p.weekly, loved: loved(), blocked: hidden(),
    kidFriendly: p.kidFriendly, halal: p.halal.on, maxSpice: p.maxSpice, kit: p.kit, budget: budgetFor(p, nights.length, own), month: Number(week.slice(5, 7)),
    basket: { ...rulesFor(week), pins: new Map() }, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0,
  }
}

/** The weekly budget, scaled down when only some nights are left to plan. */
function budgetFor(p: Prefs, planned: number, nights: Night[]): number {
  const usual = p.nights.filter((n) => n.on).length || 7
  const gone = nights.filter((n) => !n.second && n.past && !n.recipe && p.nights[n.day]?.on).length
  return gone && planned < usual ? (p.budget * planned) / usual : p.budget
}
export const weekBudget = (week: WeekId) => budgetFor(prefs(), nightsOf(week).filter((n) => n.recipe).length, nightsOf(week))

/** Picks dinners for a week. "fill" only fills the gaps; "shuffle" changes everything that isn't kept. */
export function planWeek(week: WeekId, shape: Shape): { plan: Plan; before: Record<string, unknown> } {
  const nights = asksFor(week, shape)
  const rules = planRules(week, nights)
  const out = new Set(nightsOf(week).filter((n) => n.recipe && !nights.find((x) => x.slot === n.slot)?.fixed).map((n) => n.recipe!.id))
  const made = plan(candidates(), { ...rules, skip: out })
  const changes: Record<string, unknown> = {}
  for (const x of made.picks) changes[mealKey(week, x.slot)] = { ...(store.get<Meal>(mealKey(week, x.slot)) ?? {}), r: x.recipe }
  changes[`planned:${week}`] = { at: new Date().toISOString(), notes: made.notes }
  return { plan: made, before: store.write(changes) }
}

/** Meat and fish that was bought too early to stay fresh until the night it's for. */
export function toFreeze(week: WeekId): { ing: Ingredient; night: Night; bought: string }[] {
  const ticks = ticksOf(week)
  return nightsOf(week).flatMap((night) => (night.past ? [] : night.recipe?.lines ?? []).flatMap((l) => {
    const t = ticks.get(l.id)
    const ing = findIng(l.id)
    if (!t || !ing?.freezes || (ing.aisle !== 'meat' && ing.aisle !== 'fish') || daysBetween(t.at, night.date) <= ing.keeps) return []
    // A frozen bag is already where it should be.
    return ing.packs.some((p) => /frozen/.test(p.label) && t.q > 0 && t.q % p.size === 0) ? [] : [{ ing, night, bought: t.at }]
  }))
}
/** What to take out of the freezer tonight. */
export function toThaw(): { what: string; night: Night }[] {
  const tomorrow = addDays(todayIso(), 1)
  const week = mondayOf(tomorrow)
  const fresh = toFreeze(week).filter((x) => x.night.date === tomorrow).map((x) => ({ what: shelfName(x.ing), night: x.night }))
  const again = nightsOf(week).filter((n) => n.date === tomorrow && n.from?.recipe && n.day - n.from.day > 2).map((night) => ({ what: 'leftovers', night }))
  return [...fresh, ...again]
}

export const planNotes = (week: WeekId) => store.get<{ notes: string[] }>(`planned:${week}`)?.notes ?? []

/** The least a week could cost with these choices. */
export function leastFor(week: WeekId): number {
  const p = prefs()
  const nights = p.nights.flatMap((n, day): NightAsk[] => (n.on ? [{ slot: String(day), day, mins: n.mins, portions: portionsFor(p) }] : []))
  return cheapest(candidates(), { ...planRules(week, nights), eaten: new Map(), seed: 7 }).total
}
/** What a typical week comes to, to help choose a budget. */
export function typicalFor(week: WeekId): number {
  const p = prefs()
  const nights = p.nights.flatMap((n, day): NightAsk[] => (n.on ? [{ slot: String(day), day, mins: n.mins, portions: portionsFor(p) }] : []))
  const totals = [11, 12, 13].map((seed) => plan(candidates(), { ...planRules(week, nights), eaten: new Map(), budget: 400, seed }).total)
  return totals.sort((a, b) => a - b)[1]
}

export function swapsFor(week: WeekId, slot: string): Alternative[] {
  const now = nightsOf(week).find((n) => n.slot === slot)
  if (!now) return []
  const p = prefs()
  const nights = nightsOf(week).filter((n) => n.recipe).map((n): NightAsk => ({ slot: n.slot, day: n.day, mins: p.nights[n.day]?.mins ?? 45, portions: n.cook, fixed: n.recipe!.id }))
  if (!nights.some((n) => n.slot === slot)) nights.push({ slot, day: now.day, mins: p.nights[now.day]?.mins ?? 45, portions: now.eat })
  return alternatives(candidates(), { ...planRules(week, nights), seed: weeksBetween('2024-01-01', week) * 7 + now.day }, slot)
}

/** A dinner still to come that isn't being kept or cooked double. */
export const canChange = (n: Night) => !!n.recipe && !n.past && !n.second && !n.gives && !n.meal?.lock

/** Finds a week with nothing from a kitchen a dinner from it, and the night it suits best. */
export function fitIn(week: WeekId, kitchen: string): { slot: string; recipe: Recipe } | undefined {
  const nights = nightsOf(week)
  if (listOf(week).done || nights.some((n) => n.recipe?.cuisine === kitchen)) return
  const open = nights.filter(canChange)
  const later = open.filter((n) => !n.today)
  const from = (n: Night) => swapsFor(week, n.slot).flatMap((a) => { const recipe = candidateOf(a.recipe)?.recipe; return recipe?.cuisine === kitchen ? [{ slot: n.slot, recipe, score: a.score }] : [] })
  return (later.length ? later : open).flatMap(from).sort((a, b) => b.score - a.score)[0]
}

/** Short reasons a dinner is a good pick. */
export function reasons(c: Candidate, week: WeekId): string[] {
  const r = c.recipe
  const out: string[] = []
  const stock = kitchenAt(week)
  const using = r.lines.filter((l) => (stock.get(l.id) ?? 0) > 0 && !findIng(l.id)?.staple).map((l) => findIng(l.id)!.many)
  if (loved().has(r.id)) out.push('Favourite')
  if (using.length) out.push(`Uses Up ${titleCase(using[0])}`)
  const p = prefs()
  if (p.cuisines[r.cuisine] === 'more') out.push(`You Like ${r.cuisine}`)
  if (p.tastes.includes('protein') && c.n.protein >= 35) out.push(`${Math.round(c.n.protein)}g Protein`)
  if (timeOn(r, p.kit) <= 25) out.push('Quick')
  if (c.perHead < 1.3) out.push('Good Value')
  if (inSeason(r, Number(week.slice(5, 7)))) out.push('In Season')
  if (p.halal.on && HALAL_KITCHENS.has(r.cuisine)) out.push('Halal Kitchen')
  return out.slice(0, 2)
}

export const cookable = (r: Recipe) => canCook(r, prefs().kit)

// ---- How varied it's been ----

export interface Variety { dinners: number; groups: Record<MainGroup, number>; cuisines: [string, number][]; repeats: number; weeks: number }

export const varietyTo = memoBy((week) => [store.rev('meal'), library(), week], (week): Variety => {
  const groups: Record<MainGroup, number> = { chicken: 0, beef: 0, lamb: 0, fish: 0, veggie: 0 }
  const cuisines = new Map<string, number>()
  const seen = new Map<string, number>()
  let weeks = 0
  for (let k = 0; k < 4; k++) {
    const list = nightsOf(addWeeks(week, -k)).filter((n) => n.recipe)
    if (list.length) weeks++
    for (const n of list) {
      groups[groupOf(n.recipe!)]++
      cuisines.set(n.recipe!.cuisine, (cuisines.get(n.recipe!.cuisine) ?? 0) + 1)
      seen.set(n.recipe!.id, (seen.get(n.recipe!.id) ?? 0) + 1)
    }
  }
  return { dinners: [...seen.values()].reduce((a, b) => a + b, 0), groups, cuisines: [...cuisines].sort((a, b) => b[1] - a[1]), repeats: [...seen.values()].filter((n) => n > 1).length, weeks }
})
