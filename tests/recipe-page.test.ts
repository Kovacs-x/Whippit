import { describe, expect, it } from 'vitest'
import { minutes, readPage, safeUrl } from '../worker/recipe.ts'

const page = (data: unknown) => `<html><head><script type="application/ld+json">${typeof data === 'string' ? data : JSON.stringify(data)}</script></head><body>Hello</body></html>`

describe('reading a recipe from a web page', () => {
  it('reads the usual kind', () => {
    const r = readPage(page({ '@context': 'https://schema.org', '@type': 'Recipe', name: 'Lentil &amp; spinach dal', recipeYield: '4 servings', prepTime: 'PT10M', cookTime: 'PT35M', recipeIngredient: ['200g red lentils', '1 onion, chopped', ' &frac12; tsp turmeric '], recipeInstructions: [{ '@type': 'HowToStep', text: '<p>Rinse the lentils.</p>' }, { '@type': 'HowToStep', text: 'Simmer for 30 minutes.' }] }))
    expect(r).toEqual({ title: 'Lentil & spinach dal', serves: 4, mins: 45, ingredients: ['200g red lentils', '1 onion, chopped', '½ tsp turmeric'], steps: ['Rinse the lentils.', 'Simmer for 30 minutes.'] })
  })
  it('finds one inside a graph, with sections of steps', () => {
    const r = readPage(page({ '@graph': [{ '@type': 'WebPage' }, { '@type': ['Recipe', 'NewsArticle'], name: 'Pie', totalTime: 'PT1H30M', recipeYield: ['6', '6 people'], recipeIngredient: ['1 pie'], recipeInstructions: [{ '@type': 'HowToSection', name: 'Filling', itemListElement: [{ '@type': 'HowToStep', text: 'Fill it.' }] }, { '@type': 'HowToSection', name: 'Top', itemListElement: [{ '@type': 'HowToStep', text: 'Bake it.' }] }] }] }))
    expect(r).toMatchObject({ serves: 6, mins: 90, steps: ['Fill it.', 'Bake it.'] })
  })
  it('splits steps written as one block, and copes with raw line breaks', () => {
    expect(readPage(page({ '@type': 'Recipe', name: 'Soup', recipeIngredient: ['1 leek'], recipeInstructions: 'Chop the leek.\nFry it.\nAdd water.' }))!.steps).toEqual(['Chop the leek.', 'Fry it.', 'Add water.'])
    expect(readPage(page('{"@type":"Recipe","name":"Broken\nname","recipeIngredient":["1 egg"],"recipeInstructions":"Boil it."}'))).toMatchObject({ title: 'Broken name', steps: ['Boil it.'] })
  })
  it('tidies brackets a popular plugin leaves in a mess', () => {
    expect(readPage(page({ '@type': 'Recipe', name: 'Curry', recipeIngredient: ['1/2 cup plain yoghurt (, full fat)', '500g chicken ((boneless, or thighs))', '2 onions ()'], recipeInstructions: 'Cook.' }))!.ingredients).toEqual(['1/2 cup plain yoghurt (full fat)', '500g chicken (boneless, or thighs)', '2 onions'])
  })
  it('never passes on tags or scripts', () => {
    const r = readPage(page({ '@type': 'Recipe', name: '<img src=x onerror=alert(1)>Stew', recipeIngredient: ['<b>1</b> carrot', '&lt;script&gt;bad()&lt;/script&gt; 2 leeks'], recipeInstructions: ['Cook &lt;b&gt;slowly&lt;/b&gt;.'] }))!
    expect(JSON.stringify(r)).not.toMatch(/<[a-z/]/i)
    expect(r.title).toBe('Stew')
  })
  it('says when there is nothing to read', () => {
    expect(readPage('<html><body>No recipe</body></html>')).toBeNull()
    expect(readPage(page({ '@type': 'Recipe', name: 'Empty', recipeIngredient: [] }))).toBeNull()
    expect(readPage(page('not json'))).toBeNull()
  })
  it('reads times', () => {
    expect(['PT45M', 'PT1H', 'PT1H5M', 'P0DT2H', 'PT90M', '', 'an hour', undefined].map(minutes)).toEqual([45, 60, 65, 120, 90, undefined, undefined, undefined])
  })
  it('only opens public addresses', () => {
    for (const bad of ['http://localhost/x', 'http://127.0.0.1/', 'http://[::1]/', 'https://10.0.0.4/a', 'http://2130706433/', 'file:///etc/passwd', 'ftp://example.co.uk/', 'https://user:pass@example.co.uk/', 'https://example.co.uk:8443/', 'http://router.lan/', 'http://printer.local/', 'nonsense', '']) expect(safeUrl(bad), bad).toBeNull()
    expect(safeUrl('https://www.some-food-site.co.uk/recipes/dal?x=1')?.href).toBe('https://www.some-food-site.co.uk/recipes/dal?x=1')
  })
})
