import { describe, expect, it } from 'vitest'
import { INGREDIENTS, RECIPES, recipeBy } from '../src/lib/data.ts'
import { fitRecipe, isFit } from '../src/lib/diet.ts'
import { MIX, sayPlainly, sayStep, waysOf } from '../src/lib/method.ts'
import { find } from './helpers.ts'

const tell = (id: string, k = 1, rules = { diet: 'everything' as const, avoid: [] as never[], dislikes: [] as string[] }) => {
  const written = recipeBy.get(id)!
  const f = fitRecipe(written, rules, find)
  if (!isFit(f)) throw new Error('should fit')
  return f.recipe.steps.map((s) => sayPlainly(sayStep(s, 'usual', f.recipe, written, k, 'metric', find))).join(' ')
}

describe('the method', () => {
  it('never shows its workings', () => {
    for (const r of RECIPES) for (const way of waysOf(r)) for (const units of ['metric', 'imperial'] as const) for (const s of r.steps) {
      const t = sayPlainly(sayStep(s, way, r, r, 1.5, units, find))
      expect(t, r.id).not.toMatch(/[{}[\]@]|undefined|NaN|Infinity/)
      expect(t.length, r.id).toBeGreaterThan(10)
    }
  })
  it('has the amounts in it, and scales them', () => {
    expect(tell('beef-chilli')).toMatch(/Brown 500g beef mince/)
    expect(tell('beef-chilli', 2)).toMatch(/Brown 1kg beef mince/)
    expect(tell('beef-chilli', 2)).toMatch(/1\.12 litres water/)
  })
  it('uses the stand-ins for diets', () => {
    const t = tell('beef-broccoli', 1, { diet: 'everything', avoid: ['gluten'] as never[], dislikes: [] })
    expect(t).toMatch(/tamari/)
    expect(t).not.toMatch(/soy sauce/)
  })
  it('tells you how to mix whatever the shops don’t sell', () => {
    const made = INGREDIENTS.filter((i) => i.homemade).map((i) => i.id)
    expect(made).toEqual(Object.keys(MIX))
    for (const id of made) { expect(RECIPES.some((r) => r.lines.some((l) => l.id === id)), id).toBe(true); expect(MIX[id].parts.length).toBeGreaterThan(3) }
  })
  it('gives fan and gas settings', () => {
    const lasagne = tell('beef-lasagne')
    expect(lasagne).toMatch(/\d{3}°C \(\d{3}°C fan, gas \d\)/)
  })
})
