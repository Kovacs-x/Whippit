import { describe, expect, it } from 'vitest'
import { aisleOf } from '../scripts/items/aisles.ts'
import { flagsOf } from '../scripts/items/flags.ts'
import { cleanName, sizeOf } from '../scripts/items/names.ts'
import { ownShop, rangeName, shopWords, soldAt } from '../scripts/items/shops.ts'
import { parseItems, searchItems, sizeText } from '../src/lib/items.ts'

const flag = (name: string, more: Partial<Parameters<typeof flagsOf>[0]> = {}) => flagsOf({ name, brands: '', cats: '', labels: '', ingredients: '', analysis: '', ...more })

describe('halal flags', () => {
  it('catches pork however it’s named', () => {
    for (const n of ['Smoked back bacon', 'Honey roast ham', 'Pork loin steaks', 'Spiced porked belly slices', 'Chicken & chorizo pasta', 'Chicken and bacon sandwich', 'Chicken bacon & lettuce', 'Pepperoni pizza', 'Sausage rolls', 'Cumberland sausages', 'BBQ meat feast pizza', 'Scotch eggs', 'Pigs in blankets', 'Black pudding', 'Gammon joint', 'Peppered salami', 'Hot dogs', 'Brussels pâté']) expect(flag(n), n).toBe('p')
    expect(flag('Wiltshire ham slices', { labels: 'en:vegetarian' })).toBe('p')
    expect(flag('Wafer thin Brunswick ham', { cats: 'en:hams,en:meat-analogues', ingredients: 'Pork (98%), salt' })).toBe('p')
    expect(flag('Bean soup', { ingredients: 'beans, water, smoked bacon (3%)' })).toBe('p')
    expect(flag('Bratwurst', { analysis: 'en:vegetarian-status-unknown' })).toBe('p')
  })
  it('catches gelatine and alcohol', () => {
    expect(flag('Jelly babies', { ingredients: 'sugar, glucose syrup, gelatine' })).toBe('p')
    for (const n of ['Steak & ale pie', 'Red wine', 'Heineken lager', 'Coq au vin with brandy', 'Mirin']) expect(flag(n), n).toBe('a')
    expect(flag('Peppercorn sauce', { ingredients: 'cream, white wine, pepper' })).toBe('a')
  })
  it('doesn’t cry wolf', () => {
    for (const n of ['Red wine vinegar', 'Ginger beer', 'Bourbon creams', 'Hot dog rolls', 'Beef tomatoes', 'Duck eggs', 'Mince pies', 'Burger buns', 'Chicken seasoning', 'Goose berries', 'Basmati rice', 'Kidney beans', 'Tuna steaks']) expect(flag(n), n).toBe('')
    expect(flag('No pork sausage rolls')).toBe('')
    expect(flag('Bacon rashers', { brands: 'THIS' })).toBe('')
    expect(flag('Tomato soup', { ingredients: 'tomatoes, spirit vinegar' })).toBe('')
  })
  it('marks meat to check, and only calls something halal when it says so', () => {
    for (const n of ['Chicken breast fillets', 'Beef mince', 'Lamb chops', 'Turkey rashers', 'Beef lasagne']) expect(flag(n), n).toBe('m')
    expect(flag('Chicken breast fillets', { labels: 'en:halal' })).toBe('h')
    expect(flag('Halal beef pepperoni')).toBe('h')
    expect(flag('Chicken thighs', { brands: 'Shazans' })).toBe('h')
    expect(flag('Pork pie', { labels: 'en:halal' })).toBe('p')
  })
})

describe('tidying products', () => {
  it('knows whose own product it is', () => {
    expect(ownShop('5059697123456', '')).toBe('tesco')
    expect(ownShop('4088600123456', 'Ashfields')).toBe('aldi')
    expect(ownShop('20123456', 'Milbona')).toBe('lidl')
    expect(ownShop('5000157024671', 'Heinz')).toBeNull()
    expect(rangeName('sainsburys', 'Sainsbury\'s Taste The Difference')).toBe('Taste the Difference')
    expect(soldAt("Tesco, Sainsbury's,Asda")).toEqual(['tesco', 'sainsburys', 'asda'])
  })
  it('cleans names and sizes', () => {
    expect(cleanName('Tesco Finest British Lamb Mince 500g', shopWords('tesco'), true)).toBe('British lamb mince')
    expect(cleanName('MATURE CHEDDAR CHEESE (350 g)', [], true)).toBe('Mature Cheddar cheese')
    expect(cleanName('Beanz &amp; Sausages', [], false)).toBe('Beanz & Sausages')
    expect(['500 g', '4 x 100g', '1.5L', '1 pint 568ml', '12 eggs', '2kg', '16oz (454g)', 'one'].map(sizeOf)).toEqual(['500g', '400g', '1500ml', '568ml', '12ea', '2000g', '454g', ''])
  })
  it('puts things in sensible aisles', () => {
    const is = (n: string, a: string, cats = '') => expect(aisleOf(n, cats), n).toBe(a)
    is('Chopped tomatoes in tomato juice', 'c'); is('Vine tomatoes', 'v'); is('Beef stock cubes', 's'); is('Chicken breast fillets', 'm'); is('Smoked mackerel fillets', 'f'); is('Cheese and onion crisps', 'n')
    is('Garlic & coriander naan', 'b'); is('Tuna chunks in spring water', 'c'); is('Coconut milk', 'w'); is('Greek style yoghurt', 'd'); is('Orange juice', 'k'); is('Margherita pizza', 'r'); is('Frozen peas', 'z'); is('Smooth peanut butter', 'c', 'en:spreads,en:dairies')
    is('Ginger squares', 'n'); is('Lemon and garlic chicken', 'm'); is('Chilli crisp', 's'); is('Potato waffles', 'z'); is('Red chilli', 'v'); is('Vegetable stir fry', 'v')
  })
})

describe('searching a shop', () => {
  const list = parseItems('# made up\n1|Chicken breast fillets||650g|m|m\n2|Chicken stock cubes||80g|s|\n3|Smoked back bacon||300g|m|p\n4|Chicken thigh fillets|Shazans|500g|m|h\n5|Jalapeño peppers||200g|v|\n6|Greek style yogurt||500g|d|\n7|Red chilli||50g|v|\n8|Tomatoes||360g|v|\n9|Tomato ketchup||500g|s|\n')
  it('finds plain things first and hides what’s off the menu', () => {
    expect(searchItems(list, 'chicken fillets').map((i) => i.code)).toEqual(['4', '1'])
    expect(searchItems(list, 'bacon', { halal: true })).toEqual([])
    expect(searchItems(list, 'chicken', { halalOnly: true }).map((i) => i.code)).toEqual(['4'])
    expect(searchItems(parseItems('1|Chilli crisp|||v|\n2|Green chillies|||v|\n3|Tomato ketchup|||v|\n4|Vine ripened tomatoes|||v|\n'), 'chilli').map((i) => i.code)).toEqual(['2', '1'])
    expect(searchItems(list, 'jalapeno').map((i) => i.code)).toEqual(['5'])
    expect(searchItems(list, 'Greek-style yoghurt').map((i) => i.code)).toEqual(['6'])
    expect(searchItems(list, 'fresh red chillies').map((i) => i.code)).toEqual(['7'])
    expect(searchItems(list, 'harissa ketchup')).toEqual([])
    expect(searchItems(list, 'tomatoes', { near: 'v' }).map((i) => i.code)).toEqual(['8', '9'])
  })
  it('says sizes the way packs do', () => { expect([sizeText({ size: 1500, unit: 'ml' }), sizeText({ size: 500, unit: 'g' }), sizeText({ size: 6, unit: 'ea' })]).toEqual(['1.5 litre', '500g', '6 pack']) })
})
