import { describe, expect, it } from 'vitest'
import { RECIPES } from '../src/lib/data.ts'
import { allowed, fitRecipe, isFit, type DietRules } from '../src/lib/diet.ts'
import type { Allergen } from '../src/lib/types.ts'
import { find } from './helpers.ts'

const fits = (rules: DietRules) => RECIPES.map((r) => fitRecipe(r, rules, find)).filter(isFit)
const none = { avoid: [] as Allergen[], dislikes: [] as string[] }

describe('diets and allergies', () => {
  const cases: [string, DietRules, number][] = [
    ['pescatarian', { diet: 'pescatarian', ...none }, 130],
    ['vegetarian', { diet: 'vegetarian', ...none }, 100],
    ['vegan', { diet: 'vegan', ...none }, 60],
    ['no gluten', { diet: 'everything', avoid: ['gluten'], dislikes: [] }, 200],
    ['no milk', { diet: 'everything', avoid: ['milk'], dislikes: [] }, 220],
    ['no nuts or peanuts', { diet: 'everything', avoid: ['nuts', 'peanuts'], dislikes: [] }, 250],
    ['no shellfish', { diet: 'everything', avoid: ['crustaceans', 'molluscs'], dislikes: [] }, 250],
    ['no eggs', { diet: 'everything', avoid: ['eggs'], dislikes: [] }, 190],
    ['no fish', { diet: 'everything', avoid: ['fish'], dislikes: [] }, 220],
    ['no sesame', { diet: 'everything', avoid: ['sesame'], dislikes: [] }, 220],
    ['no soya', { diet: 'everything', avoid: ['soya'], dislikes: [] }, 180],
    ['vegan without gluten', { diet: 'vegan', avoid: ['gluten'], dislikes: [] }, 40],
  ]
  for (const [name, rules, least] of cases) it(`${name}: only suitable ingredients, and still plenty to eat`, () => {
    const ok = fits(rules)
    for (const f of ok) for (const l of f.recipe.lines) expect(allowed(find(l.id)!, rules), `${f.recipe.id}: ${l.id}`).toBe(true)
    expect(ok.length).toBeGreaterThanOrEqual(least)
  })

  it('leaves the recipe alone when nothing clashes', () => {
    const f = fitRecipe(RECIPES[0], { diet: 'everything', ...none }, find)
    expect(isFit(f) && f.recipe).toBe(RECIPES[0])
  })

  it('swaps by weight when the pieces are different sizes', () => {
    const r = RECIPES.find((x) => x.lines.some((l) => l.id === 'baguette' && l.qty === 1))!
    const f = fitRecipe(r, { diet: 'everything', avoid: ['gluten'], dislikes: [] }, find)
    if (!isFit(f)) throw new Error('should fit')
    const l = f.recipe.lines.find((x) => x.from === 'baguette')!
    expect(l.id).toBe('gf-bread')
    expect(l.qty).toBe(4)
  })

  it('leaves out a disliked garnish, but drops the dinner when it matters', () => {
    const rules = (id: string): DietRules => ({ diet: 'everything', avoid: [], dislikes: [id] })
    const withCoriander = RECIPES.find((r) => r.lines.some((l) => l.id === 'coriander'))!
    const f = fitRecipe(withCoriander, rules('coriander'), find)
    expect(isFit(f) && f.dropped).toEqual(['coriander'])
    const salmon = RECIPES.find((r) => r.id === 'miso-salmon')!
    expect(isFit(fitRecipe(salmon, rules('salmon'), find))).toBe(false)
  })

  it('names dinners after what’s in them once they’re swapped', () => {
    const titled = (id: string, rules: DietRules) => { const f = fitRecipe(RECIPES.find((r) => r.id === id)!, rules, find); return isFit(f) ? `${f.recipe.title} (${f.recipe.main})` : `no ${f.blocked}` }
    const vegan: DietRules = { diet: 'vegan', ...none }
    const by = (t: string) => RECIPES.find((r) => r.title === t)!.id
    expect(titled(by('Palak Paneer'), vegan)).toBe('Palak Tofu (tofu)')
    expect(titled(by('Honey-Roast Carrots, Lentils & Feta'), vegan)).toMatch(/^Maple-Roast Carrots, Lentils & Vegan Cheese /)
    expect(titled(by('Penne Puttanesca'), vegan)).toBe('Penne Puttanesca (veg)')
    expect(titled(by('Spaghetti with Anchovy, Chilli & Greens'), vegan)).toMatch(/^no anchov/)
    expect(titled(by('Peanut Noodles with Cucumber'), { diet: 'everything', avoid: ['peanuts'], dislikes: [] })).toMatch(/^Tahini Noodles/)
    expect(titled(by('Palak Paneer'), { diet: 'vegetarian', ...none })).toBe('Palak Paneer (cheese)')
  })
})
