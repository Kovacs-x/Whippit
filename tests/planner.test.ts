import { describe, expect, it } from 'vitest'
import { groupOf } from '../src/lib/diet.ts'
import { alternatives, canCook, cheapest, plan, timeOn } from '../src/lib/planner.ts'
import { RECIPES } from '../src/lib/data.ts'
import { basketRules, candidates, planRules } from './helpers.ts'

const all = candidates()
const get = (id: string) => all.find((c) => c.recipe.id === id)!.recipe

describe('planning a week', () => {
  it('fills every night without repeats, over-long dinners or too much of one thing', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rules = planRules({ seed })
      const p = plan(all, rules)
      expect(p.picks.length).toBe(7)
      expect(new Set(p.picks.map((x) => x.recipe)).size).toBe(7)
      const count: Record<string, number> = {}
      for (const x of p.picks) {
        const r = get(x.recipe)
        count[groupOf(r)] = (count[groupOf(r)] ?? 0) + 1
        expect(timeOn(r, rules.kit)).toBeLessThanOrEqual(rules.nights.find((n) => n.slot === x.slot)!.mins)
      }
      expect(count.beef ?? 0).toBeLessThanOrEqual(1)
      expect(count.chicken ?? 0).toBeLessThanOrEqual(3)
      expect(new Set(p.picks.map((x) => get(x.recipe).cuisine)).size).toBeGreaterThanOrEqual(4)
      expect(p.total).toBeLessThanOrEqual(90 * 1.02)
      expect(p.overBudget).toBe(false)
    }
  })

  it('goes two months with hardly a repeat', () => {
    const eaten = new Map<string, number>()
    const seen = new Set<string>()
    for (let w = 0; w < 8; w++) {
      const p = plan(all, planRules({ seed: w * 31 + 2, eaten }))
      for (const x of p.picks) expect(eaten.get(x.recipe) ?? 99).toBeGreaterThan(4)
      for (const [k, v] of eaten) eaten.set(k, v + 1)
      for (const x of p.picks) { eaten.set(x.recipe, 1); seen.add(x.recipe) }
    }
    expect(seen.size).toBeGreaterThanOrEqual(48)
  })

  it('keeps the nights you have fixed', () => {
    const nights = planRules().nights.map((n) => (n.slot === '2' ? { ...n, fixed: 'beef-chilli' } : n))
    const p = plan(all, planRules({ nights }))
    expect(p.picks.some((x) => x.slot === '2')).toBe(false)
    expect(p.picks.length).toBe(6)
    // Beef is already used up by the fixed night.
    expect(p.picks.some((x) => groupOf(get(x.recipe)) === 'beef')).toBe(false)
  })

  it('respects blocked dinners, cuisines, spice and equipment', () => {
    const blocked = new Set(all.slice(0, 40).map((c) => c.recipe.id))
    for (let seed = 1; seed <= 6; seed++) {
      const p = plan(all, planRules({ seed, blocked, cuisines: { Italian: 'never' }, maxSpice: 1, kit: ['hob'] }))
      for (const x of p.picks) {
        const r = get(x.recipe)
        expect(blocked.has(r.id)).toBe(false)
        expect(r.cuisine).not.toBe('Italian')
        expect(r.spice).toBeLessThanOrEqual(1)
        expect(r.kit.every((k) => k === 'hob')).toBe(true)
      }
    }
  })

  it('says so when the budget cannot be met, and knows the least it could cost', () => {
    const rules = planRules({ budget: 20 })
    const p = plan(all, rules)
    expect(p.overBudget).toBe(true)
    const low = cheapest(all, rules)
    expect(low.total).toBeGreaterThan(20)
    const roomy = plan(all, planRules({ budget: 120 }))
    expect(low.total).toBeLessThan(roomy.total)
  })

  it('copes when almost nothing fits', () => {
    const few = all.filter((c) => c.recipe.mins <= 40).slice(0, 5)
    const p = plan(few, planRules({ eaten: new Map(few.map((c) => [c.recipe.id, 1])) }))
    expect(p.picks.length).toBe(5)
    expect(p.notes.join(' ')).toMatch(/2 nights are empty/)
    expect(plan([], planRules()).picks).toEqual([])
  })

  it('takes different nights when shuffled', () => {
    const a = plan(all, planRules({ seed: 1 })).picks.map((x) => x.recipe)
    const b = plan(all, planRules({ seed: 2, skip: new Set(a) })).picks.map((x) => x.recipe)
    expect(b.some((x) => a.includes(x))).toBe(false)
  })
})

describe('a kitchen you want every week', () => {
  const from = (c: string, p: ReturnType<typeof plan>) => p.picks.filter((x) => get(x.recipe).cuisine === c)

  it('has as many as you asked for, in every plan for months', () => {
    for (const range of [[1, 1], [1, 2], [2, 2], [3, 3]] as [number, number][]) {
      const eaten = new Map<string, number>(), seen = new Set<string>()
      let last = 0
      for (let w = 0; w < 10; w++) {
        const p = plan(all, planRules({ weekly: { Somali: range }, eaten, seed: 50 + w }))
        const n = from('Somali', p).length
        expect(n, `${range}, week ${w}`).toBeGreaterThanOrEqual(range[0])
        expect(n, `${range}, week ${w}`).toBeLessThanOrEqual(range[1])
        expect(p.notes).toEqual([])
        expect(p.picks.filter((x) => groupOf(get(x.recipe)) === 'beef').length).toBeLessThanOrEqual(1)
        for (const x of p.picks) expect(eaten.get(x.recipe) ?? 99).toBeGreaterThan(4)
        for (const [k, v] of eaten) eaten.set(k, v + 1)
        for (const x of p.picks) eaten.set(x.recipe, 1)
        for (const x of from('Somali', p)) seen.add(x.recipe)
        last += n
      }
      // A different one nearly every time.
      expect(seen.size).toBeGreaterThanOrEqual(last * 0.75)
    }
  })

  it('counts the nights you’ve kept', () => {
    const nights = planRules().nights.map((n) => (n.slot === '2' ? { ...n, fixed: 'maraq-digaag' } : n.slot === '4' ? { ...n, fixed: 'baasto-tuuna' } : n))
    for (let seed = 1; seed <= 6; seed++) expect(from('Somali', plan(all, planRules({ nights, weekly: { Somali: [1, 2] }, seed })))).toEqual([])
  })

  it('lets one come back sooner when a kitchen has only a few, and says so', () => {
    const persian = all.filter((c) => c.recipe.cuisine === 'Persian')
    expect(persian.length).toBeLessThan(4)
    const p = plan(all, planRules({ weekly: { Persian: [1, 1] }, eaten: new Map(persian.map((c, k) => [c.recipe.id, k + 1])) }))
    expect(from('Persian', p).length).toBe(1)
    expect(p.notes.join(' ')).toMatch(/is back sooner than usual, so there’s something Persian this week/)
  })

  it('says when none of them fit, and leaves out a kitchen you never want', () => {
    const quick = planRules().nights.map((n) => ({ ...n, mins: 15 }))
    const none = plan(all, planRules({ weekly: { Persian: [1, 1] }, nights: quick }))
    expect(from('Persian', none)).toEqual([])
    expect(none.notes).toContain('No Persian dinner fits your other choices this week.')
    const never = plan(all, planRules({ weekly: { Somali: [1, 2] }, cuisines: { Somali: 'never' } }))
    expect(from('Somali', never)).toEqual([])
    expect(never.notes).toEqual([])
  })

  it('offers another from the same kitchen when you swap the only one', () => {
    const p = plan(all, planRules({ weekly: { Somali: [1, 1] }, seed: 3 }))
    const only = from('Somali', p)[0]
    const nights = planRules().nights.map((n) => ({ ...n, fixed: p.picks.find((x) => x.slot === n.slot)!.recipe }))
    const rank = (weekly: Record<string, [number, number]>) => alternatives(all, planRules({ nights, weekly }), only.slot).slice(0, 12).filter((x) => get(x.recipe).cuisine === 'Somali').length
    expect(rank({ Somali: [1, 1] })).toBeGreaterThan(rank({}))
  })
})

describe('swapping one dinner', () => {
  it('offers dinners that are not already on the menu, with a real price difference', () => {
    const p = plan(all, planRules())
    const nights = planRules().nights.map((n) => ({ ...n, fixed: p.picks.find((x) => x.slot === n.slot)!.recipe }))
    const list = alternatives(all, planRules({ nights }), '3')
    expect(list.length).toBeGreaterThan(100)
    const on = new Set(p.picks.map((x) => x.recipe))
    expect(list.some((x) => on.has(x.recipe))).toBe(false)
    expect(list.some((x) => x.cost < 0) && list.some((x) => x.cost > 0)).toBe(true)
  })
  it('offers a mix, not one soup after another', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const p = plan(all, planRules({ seed })), nights = planRules().nights.map((n) => ({ ...n, fixed: p.picks.find((x) => x.slot === n.slot)!.recipe }))
      const top = alternatives(all, planRules({ nights, seed }), String(seed % 7)).slice(0, 8).map((x) => RECIPES.find((r) => r.id === x.recipe)!)
      const most = (f: (r: (typeof top)[number]) => string) => Math.max(...Object.values(Object.groupBy(top, f)).map((x) => x!.length))
      expect(most((r) => r.form), top.map((r) => r.title).join(', ')).toBeLessThanOrEqual(2)
      expect(most((r) => r.cuisine), top.map((r) => r.cuisine).join(', ')).toBeLessThanOrEqual(2)
    }
  })
})

describe('kitchen kit', () => {
  it('lets an air fryer replace the oven only when the recipe has steps for it', () => {
    const lasagne = RECIPES.find((r) => r.id === 'beef-lasagne')!
    const salmon = RECIPES.find((r) => r.id === 'miso-salmon')!
    expect(canCook(lasagne, ['hob', 'air'])).toBe(false)
    expect(canCook(salmon, ['hob', 'air'])).toBe(true)
    expect(canCook(lasagne, ['hob', 'oven'])).toBe(true)
  })
  it('counts only the hands-on time for a slow cooker', () => {
    const stew = RECIPES.find((r) => r.id === 'beef-stew')!
    expect(timeOn(stew, ['hob'])).toBe(140)
    expect(timeOn(stew, ['hob', 'slow'])).toBeLessThanOrEqual(45)
  })
  it('prefers dinners the chosen shops can supply', () => {
    const b = basketRules({ shops: ['aldi', 'butcher'], maxShops: 1 })
    const rare = new Set(all.filter((c) => c.recipe.lines.some((l) => b.find(l.id)!.rare)).map((c) => c.recipe.id))
    let hits = 0
    for (let seed = 1; seed <= 10; seed++) hits += plan(all, planRules({ seed, basket: b })).picks.filter((x) => rare.has(x.recipe)).length
    expect(hits).toBeLessThan(10)
  })
})
