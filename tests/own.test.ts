import { describe, expect, it } from 'vitest'
import { INGREDIENTS } from '../src/lib/data.ts'
import { build, guessMain, makeHalal, notHalal, plainStep, readLine, readText, toRecipe, wordList } from '../src/lib/own.ts'
import { find } from './helpers.ts'

const words = wordList(INGREDIENTS)
const read = (t: string) => { const l = readLine(t, find, words); return l && [l.id, Math.round(l.qty * 100) / 100, l.as] }

describe('things with no amount', () => {
  const four = (t: string, serves = 4) => { const l = readLine(t, find, words, serves)!; return [l.id, l.qty, l.as] }
  it('come as a plateful each when they fill the meal up', () => {
    expect([four('cooked basmati rice, to serve'), four('basmati rice', 2), four('naan breads, to serve'), four('couscous, to serve', 6)]).toEqual([['rice', 300, 'g'], ['rice', 150, 'g'], ['naan', 4, 'ea'], ['couscous', 390, 'g']])
  })
  it('stay small when they don’t', () => { expect([four('puff pastry')[1], four('plain flour, for dusting')[1] as number < 40, four('fresh coriander, to serve')[1] as number < 40]).toEqual([1, true, true]) })
})

describe('reading ingredients people write', () => {
  const cases: [string, [string, number, string] | null][] = [
    ['2 large onions, finely chopped', ['onion', 2, 'ea']],
    ['500g/1lb 2oz beef mince', ['beef-mince', 500, 'g']],
    ['1 x 400g tin chopped tomatoes', ['chopped-tomatoes', 400, 'g']],
    ['2 × 400g cans kidney beans, drained', ['kidney-beans', 800, 'g']],
    ['250g pack mushrooms, sliced', ['mushroom', 250, 'g']],
    ['125g ball mozzarella, torn', ['mozzarella', 125, 'g']],
    ['1½ tbsp soy sauce', ['soy-sauce', 22.5, 'tbsp']],
    ['3-4 garlic cloves, crushed', ['garlic', 3.5, 'ea']],
    ['3 spring onions', ['spring-onion', 3, 'ea']],
    ['Small bunch of coriander, chopped', ['coriander', 15, 'g']],
    ['1 tsp ground coriander', ['ground-coriander', 2, 'tsp']],
    ['thumb-sized piece of ginger, grated', ['ginger', 15, 'g']],
    ['1 celery stick, sliced', ['celery', 1, 'ea']],
    ['1/2 cucumber', ['cucumber', 0.5, 'ea']],
    ['300ml chicken stock', ['chicken-stock', 0.6, 'ea']],
    ['Juice of 1 lemon', ['lemon', 1, 'ea']],
    ['1kg Maris Piper potatoes, peeled', ['potato', 1000, 'g']],
    ['salt and freshly ground black pepper', null],
    ['1 red pepper, sliced', ['pepper', 1, 'ea']],
    ['a pinch of saffron', ['x-saffron', 1.25, 'ml']],
  ]
  for (const [text, want] of cases) it(text, () => { const got = read(text); expect(got && [got[0], got[1], got[2] === 'g' ? 'g' : got[2]]).toEqual(want) })
})

const CARBONARA = `Spaghetti carbonara
Serves 4
Prep: 10 mins
Cook: 15 mins

Ingredients
100g pancetta
50g pecorino cheese
3 large eggs
350g spaghetti
2 garlic cloves, crushed
100ml white wine
salt and pepper

Method
1. Fry the pancetta for 5 minutes, until crisp.
2. Add the white wine and bubble for 2 mins.
3. Toss with the pasta, eggs and cheese.`

describe('pasted recipes', () => {
  const r = readText(CARBONARA, find, words)
  it('are split into their parts', () => {
    expect(r).toMatchObject({ title: 'Spaghetti Carbonara', serves: 4, mins: 25, form: 'pasta' })
    expect(r.lines.map((l) => l.id)).toEqual(['x-pancetta', 'parmesan', 'egg', 'spaghetti', 'garlic', 'x-white-wine'])
    expect(r.steps).toHaveLength(3)
    expect(r.steps[0]).toBe('Fry the pancetta for 5 minutes, until crisp.')
  })
  it('have pork and alcohol changed, in the method too', () => {
    const { recipe, changes } = makeHalal(r, find)
    expect(changes).toEqual([{ from: 'pancetta', to: 'turkey rashers' }, { from: 'white wine', to: 'chicken stock' }])
    expect(recipe.lines.map((l) => l.id)).toEqual(['turkey-rashers', 'parmesan', 'egg', 'spaghetti', 'garlic', 'chicken-stock'])
    expect(recipe.lines[0].qty).toBe(4)
    expect(recipe.steps[0]).toBe('Fry the turkey rashers for 5 minutes, until crisp.')
    expect([recipe.title, ...recipe.steps, ...recipe.lines.map((l) => l.text)].some(notHalal)).toBe(false)
  })
  it('change what the method calls them too', () => {
    const { recipe } = makeHalal({ ...r, steps: ['Add the wine and bubble for 2 minutes.', 'Finish with the bacon and a splash of red wine vinegar.'] }, find)
    expect(makeHalal({ ...r, title: 'Sausage pasta' }, find).recipe.title).toBe('Beef Sausage Pasta')
    expect(recipe.steps).toEqual(['Add the stock and bubble for 2 minutes.', 'Finish with the turkey rashers and a splash of red wine vinegar.'])
  })
  it('turn times into timers', () => {
    expect(plainStep('Fry for 5 minutes, then rest for 1 hour.').filter((p) => p.t === 'timer')).toEqual([{ t: 'timer', secs: 300, label: '5 minutes' }, { t: 'timer', secs: 3600, label: '1 hour' }])
  })
  it('become dinners the planner can use', () => {
    const d = toRecipe('own-1', r)
    expect(d.own).toBe(true)
    expect(d.lines).toHaveLength(6)
    expect(guessMain(readText('Beef stew\nIngredients\n500g diced beef\n300ml beef stock\nMethod\nCook it slowly for 2 hours.', find, words).lines, find)).toBe('beef')
  })
})

describe('spotting pork and alcohol', () => {
  it('knows them by their many names', () => {
    for (const t of ['200g smoked bacon lardons', '6 pork sausages', 'Parma ham', '1 glass red wine', '2 tbsp mirin', '330ml lager', 'chorizo ring', '2 leaves gelatine', 'pork shoulder', '1 tbsp Shaoxing wine', '4 sausages']) expect(notHalal(t), t).toBe(true)
  })
  it('leaves everything else alone', () => {
    for (const t of ['2 tbsp red wine vinegar', 'cider vinegar', '8 beef sausages', 'hamburger buns', 'graham crackers', 'rice wine vinegar', 'ginger', 'grated ginger', 'beef pepperoni', '1 shallot', 'gammonia', 'drumsticks', 'porkless']) expect(notHalal(t), t).toBe(false)
  })
  it('keeps the amounts sensible', () => {
    const r = build({ title: 'Chorizo and bean stew', ingredients: ['200g chorizo, sliced', '150ml red wine', '2 tins cannellini beans'], steps: ['Fry the chorizo.', 'Add the wine.'], serves: 4 }, find, words)
    const { recipe } = makeHalal(r, find)
    expect(recipe.title).toBe('Merguez Sausages and Bean Stew')
    expect(recipe.lines[0].id).toBe('merguez')
    expect(recipe.lines[0].qty * find('merguez')!.each!).toBeCloseTo(200)
    expect(recipe.lines[1]).toMatchObject({ id: 'beef-stock', as: 'ea' })
    expect(recipe.lines[1].qty).toBeCloseTo(0.3)
  })
})
