import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { INGREDIENTS, ingredientBy } from '../src/lib/data.ts'
import { parseItems } from '../src/lib/items.ts'
import { inRange, itemsFor, lookFor, offBy } from '../src/lib/match.ts'
import { doubtful, sells, shopBy } from '../src/lib/shops.ts'

const ing = (id: string) => ingredientBy.get(id)!
const list = (shop: string) => parseItems(readFileSync(`public/items/${shop}.txt`, 'utf8'))
const tesco = list('tesco'), aldi = list('aldi')

describe('telling a product from something made with it', () => {
  it('knows the plain thing however it’s dressed up', () => {
    for (const [id, names] of Object.entries({
      garlic: ['Garlic', 'Organic garlic'], broccoli: ['British broccoli'], 'chicken-breast': ['British chicken breast fillets', '2 skinless boneless chicken breasts'], chickpeas: ['Organic chickpeas in water'], 'creme-fraiche': ['Reduced fat crème fraîche'],
      tortilla: ['8 plain tortilla wraps'], harissa: ['Harissa paste'], 'chopped-tomatoes': ['Italian chopped tomatoes in tomato juice'], yoghurt: ['Greek style natural yoghurt'], 'white-fish': ['2 cod fillets'], 'chilli-flakes': ['Crushed chillies'],
      couscous: ['Couscous'], banana: ['Fairtrade bananas', '5 bananas'], okra: ['Okra'], chapati: ['6 chapattis', 'Plain parathas', 'Plain rotis'], 'black-eyed-beans': ['Black eyed beans in water'], 'broad-beans-tin': ['Broad beans in water'], cucumber: ['Whole cucumber'], 'green-beans': ['Fine green beans'], sugar: ['White granulated sugar'], hummus: ['Classic houmous'], penne: ['Penne', 'Penne pasta'], parmesan: ['Italian hard cheese'],
    })) for (const n of names) expect(offBy(n, ing(id)), n).toBeLessThan(1)
  })
  it('isn’t fooled by the rest', () => {
    for (const [id, names] of Object.entries({
      harissa: ['Harissa flatbread', 'Fish in a harissa sauce'], 'fish-sauce': ['Fish steaks in butter sauce'], 'beef-strips': ['Plant! no beef strips'], tomato: ['Tomato ketchup'], miso: ['Miso soup'], cheddar: ['Vegan Cheddar style'],
      'chicken-breast': ['Roast chicken breast slices'], 'red-cabbage': ['Pickled red cabbage'], macaroni: ['Macaroni cheese'], walnuts: ['Walnut oil'], pepper: ['Black pepper'], coriander: ['Ground coriander'], 'corn-tortilla': ['Wheat & corn tortillas'],
      couscous: ['Giant couscous', 'Israeli couscous', 'Toasted pasta pearl couscous'], banana: ['Banana chips', 'Banana shallots'], 'broad-beans-tin': ['Broad beans', 'Baby broad beans'], 'black-eyed-beans': ['Black eyed bean stew'], cucumber: ['Mini cucumbers', 'Pickled cucumber'], 'green-beans': ['Whole green beans', 'Sliced green beans'], sugar: ['Golden granulated sugar'], breadcrumbs: ['Golden breadcrumbs'],
      'tomato-puree': ['Tomato purée with garlic'], 'chilli-flakes': ['Chipotle chilli flakes', 'Ancho chilli flakes'], peanuts: ['Dry roasted peanuts'], parmesan: ['Dried grated hard cheese'], bulgur: ['Quinoa and bulgur wheat'],
    })) for (const n of names) expect(offBy(n, ing(id)), n).toBeGreaterThanOrEqual(2)
  })
  it('puts something sensible first for nearly everything at a big shop', () => {
    const none = INGREDIENTS.filter((i) => !i.rare && !i.id.startsWith('gf-') && !itemsFor(tesco, i, { halal: true, most: 1 }).length).map((i) => i.id)
    expect(none.length, none.join(', ')).toBeLessThan(28)
    expect(itemsFor(tesco, ing('garlic'), { most: 1 })[0].name).toMatch(/garlic$/i)
    // Frozen and ready-cut ones can still be chosen, but they aren't what most people mean.
    const peppers = itemsFor(tesco, ing('pepper')).map((x) => x.name)
    expect(peppers[0]).toBe('Mixed peppers')
    expect(peppers.findIndex((n) => /sliced/i.test(n))).toBeGreaterThan(5)
    expect(itemsFor(tesco, ing('milk'), { most: 1 })[0].name).toMatch(/semi.skimmed milk/i)
  })
  it('never offers pork or alcohol in a halal kitchen', () => {
    for (const i of INGREDIENTS.filter((x) => x.aisle === 'meat')) for (const x of itemsFor(tesco, i, { halal: true })) expect(x.avoid, x.name).toBeNull()
  })
  it('has search words for real ingredients only', () => {
    for (const i of INGREDIENTS) expect(lookFor(i).terms.every((t) => t.length > 2), i.id).toBe(true)
  })
})

describe('what the smaller shops sell', () => {
  const rules = { on: true, shops: ['butcher' as const] }
  it('trusts the list over our guess', () => {
    expect(inRange(aldi, ing('kimchi'))).toBe(true)
    expect(sells(shopBy.aldi, ing('kimchi'), rules)).toBe(true)
    expect(sells(shopBy.aldi, ing('sumac'), rules)).toBe(false)
    expect(sells(shopBy.tesco, ing('sumac'), rules)).toBe(true)
  })
  it('is unsure about things nobody has scanned there', () => {
    expect(doubtful('aldi', ing('harissa'))).toBe(true)
    expect(doubtful('lidl', ing('harissa'))).toBe(false)
    expect(doubtful('tesco', ing('harissa'))).toBe(false)
  })
})
