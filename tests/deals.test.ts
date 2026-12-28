import { describe, expect, it } from 'vitest'
import { aisleOf, asItem, called, withDeals } from '../src/lib/deals.ts'
import { searchItems, sizeText, type ShopItem } from '../src/lib/items.ts'
import { dealOf, type Found } from '../src/lib/live.ts'
import { itemsFor } from '../src/lib/match.ts'
import { find } from './helpers.ts'

const at = new Date().toISOString()
const see = (name: string, more: Partial<Found> = {}): Found => ({ shop: 'tesco', name, price: 2, at, ...more })
const item = (name: string, code: string, more: Partial<ShopItem> = {}): ShopItem => ({ code, name, brand: '', aisle: 'd', halal: false, avoid: null, meat: false, brandwide: false, ...more })
const made = (name: string, size?: string) => { const f = see(name, size ? { size } : {}); const i = asItem(f, dealOf(f, [])); return [i.name, sizeText(i)] }

describe('products we have prices for', () => {
  it('writes them like the rest of the list', () => {
    expect(made('Tesco Extra Virgin Olive Oil 1Ltr', '1L')).toEqual(['Extra Virgin Olive Oil', '1 litre'])
    expect(made('Nescafe Azera Americano Instant Coffee 90g', '90g')).toEqual(['Nescafe Azera Americano Instant Coffee', '90g'])
    expect(made('Weetabix Original Breakfast Cereal 48 Pack')).toEqual(['Weetabix Original Breakfast Cereal', '48 pack'])
    expect(made('Tesco British Semi Skimmed Milk 2.272L', '2.27L')[0]).toBe('British Semi Skimmed Milk')
    expect(made('Banana', '1 each')).toEqual(['Banana', 'each'])
  })
  it('never loses a size that means something else', () => {
    expect(made('Original Tea Bags 240 Pack', '750g')).toEqual(['Original Tea Bags 240 Pack', '750g'])
    expect(made('Heinz Baked Beans In Tomato Sauce 4X415g', '4x415g')[0]).toContain('4 x 415g')
    expect(made('6 Bananas', '6PK')).toEqual(['6 Bananas', ''])
    expect(made('Tesco Bananas Loose')).toEqual(['Bananas Loose', ''])
  })
  it('takes the shop’s name off only at the front', () => { expect([called("Sainsbury's Onions 1kg", 'sainsburys'), called("Sainsbury's Onions 1kg"), called('Barber’s Cheddar', 'tesco'), called('ASDA mature cheddar', 'asda'), called('Heinz Baked Beans In Tomato Sauce 4X415G', 'tesco')]).toEqual(['Onions 1kg', 'Sainsbury’s Onions 1kg', 'Barber’s Cheddar', 'Mature Cheddar', 'Heinz Baked Beans in Tomato Sauce 4 x 415g']) })
  it('knows which aisle everyday things are in', () => {
    expect(['Yorkshire Tea 210 Tea Bags 656G', 'Pure Orange Juice 1L', 'Baked Beans in Tomato Sauce', 'Fusilli Pasta 1kg', 'Soft White Medium Sliced Bread', 'Extra Virgin Olive Oil', 'Semi Skimmed Milk', 'British Chicken Breast', 'Bananas Loose', 'Washing-up liquid'].map(aisleOf)).toEqual(['k', 'k', 'c', 'c', 'b', 's', 'd', 'm', 'v', 'o'])
  })
})

describe('adding prices to a shop’s list', () => {
  const list = [item('Mature cheddar', '5000295142893', { brand: 'Cathedral City', size: 350, unit: 'g' }), item('Mild cheddar', '1')]
  const seen = [see('Cathedral City Mature Cheddar 350G', { code: '05000295142893', price: 4.5, offer: 3.5 }), see('Tesco Mature Cheddar 400g', { size: '400g' })]
  const all = withDeals(list, seen, (f) => dealOf(f, ['tesco']))
  it('puts a price on the ones it has, and adds the ones it hasn’t', () => {
    expect(all.map((i) => [i.name, i.deal?.price, i.deal?.full])).toEqual([['Mature Cheddar', 2, undefined], ['Cathedral City Mature Cheddar', 3.5, 4.5], ['Mild cheddar', undefined, undefined]])
    expect(all[1]).toMatchObject({ code: '5000295142893', aisle: 'd', size: 350, unit: 'g' })
  })
  it('puts them first when choosing or searching', () => {
    expect(itemsFor(all, find('cheddar')!).map((i) => !!i.deal)).toEqual([true, true, false])
    expect(searchItems(all, 'cheddar').map((i) => !!i.deal)).toEqual([true, true, false])
  })
  it('knows the same product by its name and size when there’s no barcode', () => {
    const shelf = [item('Basmati rice', '11', { brand: 'Tesco', size: 1000, unit: 'g', aisle: 'c' }), item('Basmati rice', '12', { brand: 'Tesco', size: 500, unit: 'g', aisle: 'c' })]
    const now = withDeals(shelf, [see('Basmati Rice', { brand: 'Tesco', size: '1kg', price: 1.8 }), see('Tesco Brown Rice 1kg', { price: 1.5 })], (f) => dealOf(f, []))
    expect(now.map((i) => [i.code.length > 3 ? '-' : i.code, i.name, i.deal?.price])).toEqual([['-', 'Brown Rice', 1.5], ['11', 'Basmati Rice', 1.8], ['12', 'Basmati rice', undefined]])
  })
  it('leaves a list alone when there’s nothing to add', () => { expect(withDeals(list, [], (f) => dealOf(f, []))).toBe(list) })
  it('says what isn’t halal', () => {
    const flags = (name: string) => { const f = see(name); const i = asItem(f, dealOf(f, [])); return [i.halal, i.avoid, i.meat] }
    expect([flags('Halal Chicken Breast 500g'), flags('British Chicken Breast 500g'), flags('Pork Sausages 400g'), flags('Beef in Red Wine 400g')]).toEqual([[true, null, false], [false, null, true], [false, 'pork', true], [false, 'alcohol', true]])
  })
})
