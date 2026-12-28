import { describe, expect, it } from 'vitest'
import { RECIPES } from '../src/lib/data.ts'
import { buildBasket, needsOf, pickShops, type Dish } from '../src/lib/basket.ts'
import { canMiss, choosePacks, packsAt, priceKey, type ShopPack } from '../src/lib/prices.ts'
import { isMeat, sells, SHOPS, type ShopId } from '../src/lib/shops.ts'
import { rng } from '../src/lib/planner.ts'
import { DEFAULTS } from '../src/state/prefs.ts'
import { basketRules, book, find } from './helpers.ts'

const pick = (seed: number, n = 7): Dish[] => { const r = rng(seed); return Array.from({ length: n }, (_, k) => ({ slot: String(k), recipe: RECIPES[Math.floor(r() * RECIPES.length)], portions: 4 })) }
const pack = (size: number, price: number): ShopPack => ({ size, price, label: `${size}`, source: 'estimate' })

describe('choosing packs', () => {
  it('buys the cheapest combination that covers it', () => {
    expect(choosePacks([pack(500, 2), pack(1000, 3.5)], 1400, 98)!.cost).toBe(5.5)
    expect(choosePacks([pack(1, 0.17), pack(3, 0.8), pack(8, 0.99)], 7, 0.05)!.cost).toBe(0.99)
    expect(choosePacks([pack(2, 1.2)], 3, 0.05)!.packs[0].count).toBe(2)
  })
  it('does not buy another pack for the last few grams', () => {
    expect(choosePacks([pack(500, 2)], 520, 36)!.packs[0].count).toBe(1)
    expect(choosePacks([pack(500, 2)], 600, 42)!.packs[0].count).toBe(2)
  })
  it('makes do with six tomatoes for seven, but never runs short of burger buns', () => {
    const tomatoes = find('tomato')!, buns = find('burger-bun')!
    expect(choosePacks([pack(6, 0.95)], 7, canMiss(tomatoes, 7))!.packs[0].count).toBe(1)
    expect(choosePacks([pack(6, 0.95)], 8, canMiss(tomatoes, 8))!.packs[0].count).toBe(2)
    expect(choosePacks([pack(6, 0.95)], 7, canMiss(buns, 7))!.packs[0].count).toBe(2)
  })
  it('agrees with trying every combination', () => {
    const r = rng(9)
    for (let t = 0; t < 300; t++) {
      const packs = [pack(1 + Math.floor(r() * 4), +(r() * 2 + 0.2).toFixed(2)), pack(5 + Math.floor(r() * 5), +(r() * 4 + 0.5).toFixed(2)), pack(12, +(r() * 6 + 1).toFixed(2))]
      const want = 1 + Math.floor(r() * 30)
      let best = Infinity
      for (let a = 0; a <= 30; a++) for (let b = 0; b <= 6; b++) for (let c = 0; c <= 3; c++) if (a * packs[0].size + b * packs[1].size + c * 12 >= want) best = Math.min(best, a * packs[0].price + b * packs[1].price + c * packs[2].price)
      expect(choosePacks(packs, want, 0)!.cost).toBeCloseTo(best, 2)
    }
  })
})

describe('the shopping list', () => {
  it('adds up, and covers what the dinners need', () => {
    for (let s = 1; s <= 25; s++) {
      const dishes = pick(s)
      const b = buildBasket(needsOf(dishes), basketRules())
      const buying = b.items.filter((x) => x.status === 'buy')
      expect(b.total).toBeCloseTo(buying.reduce((t, x) => t + x.cost, 0), 1)
      expect(b.shops.reduce((t, x) => t + x.total, 0)).toBeCloseTo(b.total, 1)
      expect(b.used).toBeLessThanOrEqual(b.total + 0.05)
      for (const x of buying) if (x.choice) expect(x.choice.size, x.id).toBeGreaterThanOrEqual(x.buy - canMiss(find(x.id)!, x.buy) - 1e-9)
    }
  })

  it('only ever buys meat where the household buys halal', () => {
    for (let s = 1; s <= 25; s++) {
      const b = buildBasket(needsOf(pick(s)), basketRules({ shops: ['tesco', 'asda', 'aldi', 'butcher'], book: book({ halal: { on: true, shops: ['butcher', 'asda'] } }) }))
      for (const x of b.items) if (x.shop) {
        if (isMeat(find(x.id)!)) expect(['butcher', 'asda']).toContain(x.shop)
        else expect(x.shop).not.toBe('butcher')
      }
    }
  })

  it('only splits the shop when it saves enough to be worth it', () => {
    for (let s = 1; s <= 25; s++) {
      const needs = needsOf(pick(s))
      const one = buildBasket(needs, basketRules({ maxShops: 1 }))
      const two = buildBasket(needs, basketRules({ maxShops: 2, minSaving: 5 }))
      const markets = two.shops.filter((x) => x.shop !== 'butcher')
      expect(markets.length).toBeLessThanOrEqual(2)
      if (markets.length === 2 && one.missing.length === two.missing.length) expect(one.total - two.total).toBeGreaterThanOrEqual(4.99)
    }
  })

  it('never adds a stop just because a shop might be out of something', () => {
    const at = (aldi: number, tesco: number) => new Map<ShopId, number>([['aldi', aldi], ['tesco', tesco]])
    const costs = [at(1, 4), ...Array.from({ length: 6 }, () => at(1, 1.2))]
    const doubts = costs.map((_, k) => new Set<ShopId>(k ? ['aldi'] : []))
    // Aldi is cheapest but may be missing six things, so it's Tesco. Going to both would save £3.
    expect(pickShops(costs, ['aldi', 'tesco'], new Set(), 2, 4, doubts)).toEqual(['tesco'])
    expect(pickShops(costs, ['aldi', 'tesco'], new Set(), 2, 3, doubts)).toEqual(['aldi', 'tesco'])
    expect(pickShops(costs, ['aldi', 'tesco'], new Set(), 2, 4)).toEqual(['aldi'])
    // The same price either way is one trip, not two.
    expect(pickShops([at(2, 2)], ['aldi', 'tesco'], new Set(), 2, 0)).toHaveLength(1)
  })

  it('uses every shop you picked, with each thing at the cheapest', () => {
    const at = (aldi: number, tesco: number, butcher?: number) => new Map<ShopId, number>([['aldi', aldi], ['tesco', tesco], ...(butcher ? [['butcher', butcher] as [ShopId, number]] : [])])
    const costs = [at(1, 1.2), at(2, 1.9), at(3, 3.4)]
    expect(pickShops(costs, ['aldi', 'tesco'], new Set(), 3, 0)).toEqual(['aldi', 'tesco'])
    expect(pickShops(costs, ['aldi', 'tesco'], new Set(), 1, 0)).toEqual(['aldi'])
    // A guess at what the butcher charges isn't worth another stop when a supermarket has the meat, unless it's a lot less.
    expect(pickShops([...costs, at(7, 7.5, 6)], ['aldi', 'tesco', 'butcher'], new Set(), 3, 0)).toEqual(['aldi', 'tesco'])
    expect(pickShops([...costs, at(12, 12.5, 6)], ['aldi', 'tesco', 'butcher'], new Set(), 3, 0)).toEqual(['aldi', 'tesco', 'butcher'])
    for (let s = 1; s <= 12; s++) {
      const b = buildBasket(needsOf(pick(s)), basketRules({ shops: ['tesco', 'sainsburys'], maxShops: DEFAULTS.maxShops, minSaving: DEFAULTS.minSaving }))
      for (const x of b.items) if (x.shop) expect(x.cost).toBe(Math.min(...x.options.map((o) => o.choice.cost)))
    }
  })

  it('leaves out what is already in the kitchen', () => {
    const chilli = RECIPES.find((r) => r.id === 'beef-chilli')!
    const needs = () => needsOf([{ slot: '0', recipe: chilli, portions: 4 }])
    const all = buildBasket(needs(), basketRules())
    const some = buildBasket(needs(), basketRules({ always: new Set(['cumin', 'oil']), have: new Map([['rice', 1000]]), got: new Set(['cheddar']) }))
    expect(some.items.find((x) => x.id === 'cumin')!.status).toBe('cupboard')
    expect(some.items.find((x) => x.id === 'rice')!.status).toBe('have')
    expect(some.items.find((x) => x.id === 'cheddar')!.status).toBe('have')
    expect(some.total).toBeLessThan(all.total)
  })

  it('goes where you say, and uses prices you have corrected', () => {
    const chilli = RECIPES.find((r) => r.id === 'beef-chilli')!
    const known = new Map([[priceKey('tesco', 'rice', 500), { price: 0.4, at: '2026-12-01', source: 'you' as const }]])
    const b = buildBasket(needsOf([{ slot: '0', recipe: chilli, portions: 4 }]), basketRules({ pins: new Map([['rice', 'tesco']]), book: book({ known }) }))
    const rice = b.items.find((x) => x.id === 'rice')!
    expect(rice.shop).toBe('tesco')
    expect(rice.cost).toBe(0.4)
    expect(rice.choice!.packs[0].pack.source).toBe('you')
  })

  it('uses the exact product you picked', () => {
    const products = new Map([['tesco:rice', { name: 'Tilda Pure Basmati', size: 1000, price: 4 }]])
    const [p] = packsAt(find('rice')!, 'tesco', book({ products }))
    expect(p).toMatchObject({ size: 1000, price: 4, product: 'Tilda Pure Basmati' })
  })

  it('says so when no chosen shop sells something', () => {
    const pho = RECIPES.find((r) => r.lines.some((l) => l.id === 'gochujang'))!
    const b = buildBasket(needsOf([{ slot: '0', recipe: pho, portions: 4 }]), basketRules({ shops: ['aldi', 'butcher'] }))
    expect(b.missing).toContain('gochujang')
  })

  it('has you mix what no supermarket sells, and only when it’s run out', () => {
    const needs = () => needsOf([{ slot: '0', recipe: RECIPES.find((r) => r.id === 'suqaar-digaag')!, portions: 4 }])
    const out = buildBasket(needs(), basketRules())
    const mix = out.items.find((x) => x.id === 'xawaash')!
    expect(mix).toMatchObject({ status: 'make', shop: null, cost: 0 })
    expect(out.missing).not.toContain('xawaash')
    const stocked = buildBasket(needs(), basketRules({ always: new Set(['xawaash']) }))
    expect(stocked.items.find((x) => x.id === 'xawaash')!.status).toBe('cupboard')
    expect(stocked.total).toBe(out.total)
    for (const s of SHOPS) expect(sells(s, find('xawaash')!, { on: false, shops: [] })).toBe(false)
  })

  it('buys what a shop may not have from one that surely does', () => {
    const dinner = { ...RECIPES[0], lines: [{ id: 'harissa', qty: 30, as: 'g' as const }, { id: 'rice', qty: 300, as: 'g' as const }] }
    const b = buildBasket(needsOf([{ slot: '0', recipe: dinner, portions: 4 }]), basketRules({ shops: ['aldi', 'tesco'], pins: new Map([['rice', 'tesco']]) }))
    const x = b.items.find((i) => i.id === 'harissa')!
    expect(x.options.find((o) => o.shop === 'aldi')!.unsure).toBe(true)
    expect(x.options.find((o) => o.shop === 'aldi')!.choice.cost).toBeLessThan(x.options.find((o) => o.shop === 'tesco')!.choice.cost)
    expect(x.shop).toBe('tesco')
    // Until you pick the exact one you buy there.
    const known = buildBasket(needsOf([{ slot: '0', recipe: dinner, portions: 4 }]), basketRules({ shops: ['aldi', 'tesco'], maxShops: 2, minSaving: 0, book: book({ products: new Map([['aldi:harissa', { name: 'Rose harissa', size: 90, price: 0.99 }]]) }) }))
    expect(known.items.find((i) => i.id === 'harissa')!.shop).toBe('aldi')
  })
})
