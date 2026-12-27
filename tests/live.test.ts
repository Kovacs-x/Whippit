import { describe, expect, it } from 'vitest'
import { lookAgain, readFound, trim, type Found } from '../src/lib/live.ts'
import { itemSize, queryFor } from '../src/lib/match.ts'
import { packsAt, priceKey, unsureAt } from '../src/lib/prices.ts'
import { sizeOf } from '../src/lib/size.ts'
import type { ShopId } from '../src/lib/shops.ts'
import { pounds, readRows, shopFrom } from '../worker/sources.ts'
import { book, find } from './helpers.ts'

const at = '2026-12-20T09:00:00.000Z'
const halal = { on: true, shops: ['butcher'] as ShopId[] }
const seen = (shop: ShopId, name: string, price: number, size?: string): Found => ({ shop, name, price, at, ...(size ? { size } : {}) })
const packs = (id: string, found: Found[], h = halal) => Object.fromEntries([...readFound(find(id)!, found, h)].map(([s, p]) => [s, p.packs.map((x) => [x.size, x.price])]))

describe('reading prices', () => {
  it('keeps the plain thing and leaves what’s made with it', () => {
    expect(packs('rice', [
      seen('tesco', 'Tesco Basmati Rice 1Kg', 1.95), seen('tesco', 'Tesco Basmati Rice 2kg', 3.5), seen('tesco', 'Tilda Pure Basmati Rice 1kg', 4.5), seen('tesco', 'Tilda Microwave Basmati Rice 250g', 1.2),
      seen('aldi', 'Worldwide Foods Basmati Rice', 1.45, '1kg'), seen('aldi', 'Rice Pudding 400g', 0.45),
    ])).toEqual({ tesco: [[1000, 1.95], [2000, 3.5]], aldi: [[1000, 1.45]] })
  })
  it('reads multipacks and things sold one at a time', () => {
    expect(packs('chopped-tomatoes', [seen('asda', 'ASDA Chopped Tomatoes 4 x 400g', 1.7), seen('asda', 'ASDA Chopped Tomatoes 400g', 0.47)])).toEqual({ asda: [[400, 0.47], [1600, 1.7]] })
    expect(packs('lemon', [seen('tesco', 'Tesco Lemons Each', 0.3), seen('tesco', 'Tesco Lemons 5 Pack', 1.2)]).tesco[0]).toEqual([1, 0.3])
  })
  it('ignores prices too good or too bad to be true', () => {
    expect(packs('rice', [seen('tesco', 'Tesco Basmati Rice 1Kg', 19.5), seen('aldi', 'Basmati Rice 1kg', 0.1)])).toEqual({})
  })
  it('only counts meat labelled halal, at a shop trusted for it', () => {
    const chicken = [seen('tesco', 'Tesco British Chicken Breast Fillets 600G', 4.2), seen('tesco', 'Halal Chicken Breast Fillets 600g', 5.1)]
    expect(packs('chicken-breast', chicken)).toEqual({})
    expect(packs('chicken-breast', chicken, { on: true, shops: ['butcher', 'tesco'] })).toEqual({ tesco: [[600, 5.1]] })
    expect(packs('chicken-breast', chicken, { on: false, shops: [] }).tesco).toEqual([[600, 4.2]])
  })
  it('never offers something with pork or alcohol in a halal home', () => {
    expect(packs('baked-beans', [seen('asda', 'Baked Beans & Pork Sausages 400g', 0.9)])).toEqual({})
  })
  it('works out sizes from the label or the name', () => {
    expect([sizeOf('4 x 400g'), sizeOf('1.5kg'), sizeOf('6 pack'), sizeOf('2 pints'), sizeOf('nothing')]).toEqual(['1600g', '1500g', '6ea', '1136ml', ''])
    expect(itemSize(find('rice')!, '', 'Basmati Rice 1kg')).toEqual({ size: 1000, label: '1kg' })
    expect(itemSize(find('rice')!, '', 'Basmati Rice')).toBeNull()
    expect(itemSize(find('lemon')!, '2l', 'Lemon')).toBeNull()
  })
  it('has something to search for, for everything we sell', () => { for (const id of ['rice', 'onion', 'harissa', 'halloumi']) expect(queryFor(find(id)!).length).toBeGreaterThan(2) })
  it('keeps only the thing itself, and not too much of it', () => {
    const lots = Array.from({ length: 14 }, (_, n) => seen('tesco', `Basmati Rice ${n + 1}kg`, n + 1))
    const kept = trim(find('rice')!, [seen('tesco', 'Rice Pudding 400g', 1), ...lots, seen('aldi', 'Basmati Rice 1kg', 1.2)])
    expect([kept.length, kept.filter((f) => f.shop === 'tesco').length, kept.some((f) => /pudding/i.test(f.name))]).toEqual([11, 10, false])
  })
  it('looks less often as the free lookups run down', () => { expect([lookAgain(90, 100), lookAgain(40, 100), lookAgain(5, 100)]).toEqual([10, 21, 45]) })
})

describe('using them', () => {
  const rice = find('rice')!
  const live = new Map([['tesco:rice', { at, packs: [{ name: 'Tesco Basmati Rice 1Kg', size: 1000, label: '1kg', price: 1.95, code: '5000119014184' }] }]])
  it('beats an estimate, and says where it came from', () => {
    expect(packsAt(rice, 'tesco', book({ live }))[0]).toMatchObject({ size: 1000, price: 1.95, source: 'live', at, product: 'Tesco Basmati Rice 1Kg' })
    expect(packsAt(rice, 'aldi', book({ live }))[0].source).toBe('estimate')
  })
  it('gives way to a price somebody corrected', () => {
    const known = new Map([[priceKey('tesco', 'rice', 1000), { price: 1.5, at, source: 'you' as const }]])
    expect(packsAt(rice, 'tesco', book({ live, known }))[0]).toMatchObject({ price: 1.5, source: 'you' })
  })
  it('prices the exact product somebody picked', () => {
    const products = new Map([['tesco:rice', { name: 'Tesco Basmati Rice', code: '5000119014184', size: 1000 }]])
    expect(packsAt(rice, 'tesco', book({ live, products }))[0]).toMatchObject({ price: 1.95, source: 'live', picked: true })
  })
  it('settles whether a small shop sells something', () => {
    const odd = find('harissa')!
    if (unsureAt(odd, 'aldi', book())) expect(unsureAt(odd, 'aldi', book({ live: new Map([['aldi:harissa', { at, packs: [{ name: 'Harissa', size: 90, label: '90g', price: 1.29 }] }]]) }))).toBe(false)
  })
})

describe('the price service’s answers', () => {
  it('knows the shops however they’re written', () => { expect(['Tesco', 'sainsburys-uk', "Sainsbury's", 'ALDI UK', 'Co-op', 'M&S', 'Marks & Spencer', 'Boots'].map(shopFrom)).toEqual(['tesco', 'sainsburys', 'sainsburys', 'aldi', 'coop', 'mands', 'mands', null]) })
  it('reads prices in pounds or pence', () => { expect(['£1.25', 1.25, '85p', { amount: 2 }, 'free', null].map(pounds)).toEqual([1.25, 1.25, 0.85, 2, 0, 0]) })
  it('reads a list of products', () => {
    expect(readRows({ data: [{ retailer: 'Tesco', product_name: 'Tesco  Onions 1kg', price_gbp: 0.95, pack_size: '1kg', source_url: 'https://www.tesco.com/x', observed_at: at, barcode: '05000119014184' }, { retailer: 'Boots', name: 'Soap', price: 1 }, null] }))
      .toEqual([{ shop: 'tesco', name: 'Tesco Onions 1kg', price: 0.95, size: '1kg', url: 'https://www.tesco.com/x', code: '05000119014184', at }])
  })
  it('reads one product with a price for each shop', () => {
    expect(readRows([{ name: 'Heinz Beans 415g', offers: [{ retailer: 'asda', price: '£1.10', date: at }, { retailer: 'aldi', price: '99p', date: at }] }]).map((f) => [f.shop, f.price])).toEqual([['asda', 1.1], ['aldi', 0.99]])
  })
  it('makes nothing of nonsense', () => { expect([readRows(null), readRows('hi'), readRows({ products: 'no' }), readRows({})]).toEqual([[], [], [], []]) })
})
