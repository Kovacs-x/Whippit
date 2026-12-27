import { describe, expect, it } from 'vitest'
import { codeId, dealOf, lookAgain, mix, PER_KG, readFound, trim, type Deal, type Found } from '../src/lib/live.ts'
import { itemSize, queryFor } from '../src/lib/match.ts'
import { cardSaves, choosePacks, needsCard, packsAt, priceKey, unsureAt, withCard, type PriceBook, type Product } from '../src/lib/prices.ts'
import { sizeOf } from '../src/lib/size.ts'
import type { ShopId } from '../src/lib/shops.ts'
import { readDaily, readListings } from '../worker/sources.ts'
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
  const live = new Map([['tesco:rice', { at, packs: [{ id: 'tesco 1', name: 'Tesco Basmati Rice 1Kg', size: 1000, label: '1kg', price: 1.95, at }] }]])
  it('beats an estimate, and says where it came from', () => {
    expect(packsAt(rice, 'tesco', book({ live }))[0]).toMatchObject({ size: 1000, price: 1.95, source: 'live', at, product: 'Tesco Basmati Rice 1Kg' })
    expect(packsAt(rice, 'aldi', book({ live }))[0].source).toBe('estimate')
  })
  it('still guesses at sizes that didn’t turn up', () => {
    const milk = find('milk')!
    const big = new Map([['tesco:milk', { at, packs: [{ id: 'tesco 2', name: 'Tesco Semi Skimmed Milk 2.272L', size: 2272, label: '2.27 litres', price: 1.75, at }] }]])
    const packs = packsAt(milk, 'tesco', book({ live: big }))
    expect(packs.map((p) => [p.size, p.source])).toEqual([[2272, 'live'], [568, 'estimate'], [1136, 'estimate']])
    expect([choosePacks(packs, 150, 0)!.packs[0].pack.size, choosePacks(packs, 1500, 0)!.packs[0].pack.size]).toEqual([568, 2272])
  })
  it('gives way to a price somebody corrected', () => {
    const known = new Map([[priceKey('tesco', 'rice', 1000), { price: 1.5, at, source: 'you' as const }]])
    expect(packsAt(rice, 'tesco', book({ live, known }))[0]).toMatchObject({ price: 1.5, source: 'you' })
  })
  it('prices the exact product somebody picked', () => {
    const deal: Deal = { id: 'tesco 77', name: 'Tilda Basmati Rice 1Kg', price: 3.5, full: 4.5, until: '2026-12-31', at }
    const deals = new Map([['tesco 77', deal], [codeId('tesco', '05000119014184'), deal]])
    const picked = (p: Partial<Product>, over: Partial<PriceBook> = {}) => packsAt(rice, 'tesco', book({ live, deals, products: new Map([['tesco:rice', { name: 'Tilda Basmati Rice', size: 1000, at, ...p }]]), ...over }))
    expect(picked({ code: '5000119014184' })).toHaveLength(1)
    expect(picked({ code: '5000119014184' })[0]).toMatchObject({ price: 3.5, full: 4.5, card: true, source: 'live', picked: true })
    expect(picked({ seen: 'tesco 77' })[0]).toMatchObject({ price: 3.5, source: 'live' })
    expect(picked({ seen: 'tesco 77' }, { day: '2027-01-01' })[0]).toMatchObject({ price: 4.5 })
    expect(picked({ code: '123' })[0].source).toBe('estimate')
    // A price typed in before it was picked was for something else.
    const typed = (when: string) => picked({ seen: 'tesco 77' }, { known: new Map([[priceKey('tesco', 'rice', 1000), { price: 1.5, at: when, source: 'you' as const }]]) })[0].price
    expect([typed('2020-01-01T00:00:00.000Z'), typed('2099-01-01T00:00:00.000Z')]).toEqual([3.5, 1.5])
  })
  it('settles whether a small shop sells something', () => {
    const odd = find('harissa')!
    if (unsureAt(odd, 'aldi', book())) expect(unsureAt(odd, 'aldi', book({ live: new Map([['aldi:harissa', { at, packs: [{ id: 'aldi 1', name: 'Harissa', size: 90, label: '90g', price: 1.29, at }] }]]) }))).toBe(false)
  })
})

describe('loyalty prices', () => {
  const now = Date.parse('2026-12-27T09:00:00Z')
  const butter = find('butter')!
  const seenAt = (o: Partial<Found> = {}): Found => ({ shop: 'sainsburys', name: 'Anchor Salted Butter 200g', price: 2.75, offer: 1.6, until: '2026-12-31', at: '2026-12-27T05:30:00.000Z', ...o })
  const read = (f: Found, cards: ShopId[] = ['sainsburys'], when = now) => readFound(butter, [f], halal, cards, when).get('sainsburys')!.packs[0]
  const live = (f: Found, cards: ShopId[] = ['sainsburys']) => new Map([...readFound(butter, [f], halal, cards, now)].map(([s, p]) => [`${s}:butter`, p]))
  it('uses the lower price when there’s a card, and remembers what it is without', () => {
    expect(read(seenAt())).toMatchObject({ price: 1.6, full: 2.75, until: '2026-12-31' })
    expect(read(seenAt())).not.toHaveProperty('offer')
  })
  it('uses the shelf price without one, and says what it could be', () => {
    expect(read(seenAt(), ['tesco'])).toMatchObject({ price: 2.75, offer: 1.6 })
    expect(read(seenAt(), ['tesco'])).not.toHaveProperty('full')
  })
  it('stops when the offer does', () => {
    expect(read(seenAt(), ['sainsburys'], Date.parse('2026-12-31T12:00:00Z')).price).toBe(1.6)
    expect(read(seenAt(), ['sainsburys'], Date.parse('2027-01-01T12:00:00Z'))).toMatchObject({ price: 2.75 })
  })
  it('gives one with no last day two weeks', () => {
    expect(read(seenAt({ until: undefined }), ['sainsburys'], now + 13 * 864e5).price).toBe(1.6)
    expect(read(seenAt({ until: undefined }), ['sainsburys'], now + 15 * 864e5).price).toBe(2.75)
  })
  it('doesn’t count one that ends before the week’s shopping', () => {
    const b = { live: live(seenAt()), cards: ['sainsburys' as const] }
    expect(packsAt(butter, 'sainsburys', book({ ...b, day: '2026-12-31' }))[0]).toMatchObject({ price: 1.6, card: true, full: 2.75 })
    const later = packsAt(butter, 'sainsburys', book({ ...b, day: '2027-01-01' }))[0]
    expect([later.price, later.card, later.full]).toEqual([2.75, undefined, undefined])
  })
  it('counts one somebody typed in only while there’s a card for it', () => {
    const known = new Map([[priceKey('coop', 'butter', 250), { price: 1.5, at, source: 'you' as const, card: true as const }]])
    const at250 = (cards: ShopId[]) => packsAt(butter, 'coop', book({ known, cards })).find((p) => p.size === 250)!
    expect(at250(['coop'])).toMatchObject({ price: 1.5, card: true, source: 'you' })
    expect(at250([]).source).toBe('estimate')
  })
  it('gives way to a price somebody corrected', () => {
    const known = new Map([[priceKey('sainsburys', 'butter', 200), { price: 2.5, at, source: 'you' as const }]])
    const p = packsAt(butter, 'sainsburys', book({ live: live(seenAt()), known, cards: ['sainsburys'] }))[0]
    expect([p.price, p.source, p.card, p.full]).toEqual([2.5, 'you', undefined, undefined])
  })
  it('says what the card would save, whichever product that is', () => {
    const packs = packsAt(butter, 'sainsburys', book({ live: new Map([['sainsburys:butter', readFound(butter, [seenAt(), seenAt({ name: 'Sainsbury’s Salted Butter 250g', price: 1.99, offer: undefined, until: undefined })], halal, [], now).get('sainsburys')!]]) }))
    const plain = choosePacks(packs, 200, 0)!
    expect([plain.cost, needsCard(plain)]).toEqual([1.99, false])
    expect(withCard(packs, plain, 200, 0)).toMatchObject({ cost: 1.6 })
    expect(withCard(packs, plain, 240, 0)).toBeNull()
    expect(withCard(packs.filter((p) => !p.offer), plain, 200, 0)).toBeNull()
  })
  it('ignores a multi-buy on something sold by weight', () => {
    const loose = seenAt({ name: 'Sainsbury’s Onions Loose', price: 0.95, size: PER_KG, offer: undefined, until: undefined, multi: { n: 2, price: 1.5 } })
    expect(dealOf(loose, [], now).multi).toBeUndefined()
    expect(dealOf({ ...loose, size: '1kg' }, [], now).multi).toEqual({ n: 2, price: 1.5 })
  })
  it('adds up what the card saves', () => {
    const c = choosePacks(packsAt(butter, 'sainsburys', book({ live: live(seenAt()), cards: ['sainsburys'] })), 400, 0)!
    expect([c.cost, needsCard(c), Math.round(cardSaves(c) * 100)]).toEqual([3.2, true, 230])
    const none = choosePacks(packsAt(butter, 'sainsburys', book()), 400, 0)
    expect([needsCard(none), cardSaves(none)]).toEqual([false, 0])
  })
})

describe('multi-buys and loose things', () => {
  const now = Date.parse('2026-12-27T09:00:00Z')
  const cheddar = find('cheddar')!, onion = find('onion')!
  const two = (o: Partial<Found> = {}): Found => ({ shop: 'asda', name: 'Extra Mature Cheddar 400g', price: 3.2, multi: { n: 2, price: 5 }, until: '2027-01-31', at: '2026-12-27T05:30:00.000Z', ...o })
  const buy = (f: Found, qty: number, over: Partial<PriceBook> = {}) => choosePacks(packsAt(cheddar, f.shop, book({ live: new Map([...readFound(cheddar, [f], halal, over.cards ?? [], now)].map(([s, p]) => [`${s}:cheddar`, p])), ...over })), qty, 0)!
  it('takes two when two are needed, and one when they aren’t', () => {
    expect([buy(two(), 800).cost, buy(two(), 400).cost, buy(two(), 1200).cost]).toEqual([5, 3.2, 8.2])
    expect(buy(two(), 800).packs[0].pack).toMatchObject({ many: 2, size: 800 })
    expect(needsCard(buy(two(), 800))).toBe(false)
  })
  it('needs the card when it says so', () => {
    const f = two({ shop: 'tesco', multi: { n: 2, price: 5, card: true } })
    expect(buy(f, 800).cost).toBe(6.4)
    const c = buy(f, 800, { cards: ['tesco'] })
    expect([c.cost, needsCard(c), Math.round(cardSaves(c) * 100)]).toEqual([5, true, 140])
  })
  it('stops when it does', () => { expect(buy(two(), 800, { day: '2027-02-01' }).cost).toBe(6.4) })
  it('works out one from a price per kilo', () => {
    const p = readFound(onion, [{ shop: 'sainsburys', name: 'Onions Loose', price: 0.95, size: 'per kg', at }], halal).get('sainsburys')!.packs[0]
    expect([p.size, p.label, p.price]).toEqual([1, 'each', Math.round(95 * onion.each! / 1000) / 100])
    expect(readFound(find('potato')!, [{ shop: 'sainsburys', name: 'White Potatoes Loose', price: 0.95, size: 'per kg', at }], halal).get('sainsburys')!.packs[0]).toMatchObject({ size: 1000, price: 0.95 })
  })
})

describe('putting sightings together', () => {
  const url = 'https://www.tesco.com/groceries/en-GB/products/254516076'
  it('keeps the latest of the same product, however it’s written', () => {
    const old = { ...seen('tesco', 'Tesco Basmati Rice 1kg', 1.9), url }, fresh = { ...seen('tesco', 'Tesco Basmati Rice 1Kg', 1.8), url: 'https://www.tesco.com/shop/en-GB/products/254516076?x=1', at: '2026-12-27T05:00:00.000Z' }
    expect(mix([old], [fresh])).toEqual([fresh])
    expect(mix([fresh], [old])).toEqual([fresh])
  })
  it('keeps different products, and the same one at another shop', () => {
    expect(mix([seen('tesco', 'Basmati Rice 1kg', 1.9)], [seen('tesco', 'Basmati Rice 2kg', 3), seen('aldi', 'Basmati Rice 1kg', 1.5)])).toHaveLength(3)
  })
})

describe('Grocery Stats’ answers', () => {
  const row = { id: 339393, name: 'Lurpak Slightly Salted Spreadable', brand: 'LURPAK', pack_size: '750', pack_unit: 'g', pack_count: null, retailer: 'tesco', price_gbp: 6.25, offer_price_gbp: 5, observed_on: '2026-12-04', source_url: 'https://www.tesco.com/groceries/en-GB/products/312574321', listing_status: 'recently_seen' }
  const one = (o: object) => readListings({ data: [{ ...row, ...o }], next_offset: null })[0]
  it('reads the shop, size, price, date and page, and keeps nothing else', () => {
    expect(one({})).toEqual({ shop: 'tesco', name: 'Lurpak Slightly Salted Spreadable', price: 6.25, offer: 5, size: '750g', url: row.source_url, at: '2026-12-04T00:00:00.000Z' })
  })
  it('takes an offer as the price where it doesn’t need a card', () => {
    expect(one({ retailer: 'asda' })).toMatchObject({ price: 5 })
    expect(one({ retailer: 'asda' })).not.toHaveProperty('offer')
    expect(one({ offer_price_gbp: null })).not.toHaveProperty('offer')
  })
  it('reads multipacks', () => {
    expect([one({ pack_size: '6', pack_unit: 'each' }).size, one({ pack_size: '400', pack_count: '4' }).size, one({ name: 'Beans 4 x 415g', pack_size: '1660', pack_count: '4' }).size, one({ pack_size: null, pack_unit: null, pack_count: '6' }).size]).toEqual(['6 pack', '4 x 400g', undefined, '6 pack'])
  })
  it('leaves out what’s gone, and shops we don’t have', () => { expect([one({ listing_status: 'discontinued' }), one({ listing_status: 'not_seen_recently' }), one({ retailer: 'boots' }), one({ price_gbp: 0 }), one({ observed_on: 'soon' })]).toEqual(Array(5).fill(undefined)) })
  it('makes nothing of nonsense', () => { expect([readListings(null), readListings('hi'), readListings({ data: 'no' }), readListings({}), readListings([1, null])]).toEqual([[], [], [], [], []]) })
})

describe('the free daily list', () => {
  const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString()
  const row = { retailer: 'sainsburys', retailerProductId: '1', name: 'Sainsbury\'s Onions 1kg', packSize: '1kg', price: 0.95, loyaltyPrice: 0.8, promotionStartsAt: day(9).slice(0, 10), promotionEndsAt: day(-4).slice(0, 10), ean: ['00000012'], url: 'https://www.sainsburys.co.uk/gol-ui/product/onions-1kg', scrapedAt: day(0), inStock: true }
  it('reads products with their loyalty prices, and when those end', () => {
    expect(readDaily([row])).toEqual([{ shop: 'sainsburys', name: 'Sainsbury\'s Onions 1kg', price: 0.95, offer: 0.8, until: row.promotionEndsAt, size: '1kg', url: row.url, code: '00000012', at: row.scrapedAt, day: true }])
  })
  it('keeps only the newest of each, in stock and recent', () => {
    expect(readDaily([row, { ...row, price: 1.2, scrapedAt: day(1) }, { ...row, retailerProductId: '2', inStock: false }, { ...row, retailerProductId: '3', scrapedAt: day(30) }, { ...row, retailerProductId: '4', retailer: 'boots' }]).map((f) => f.price)).toEqual([0.95])
  })
  it('leaves an offer that hasn’t started', () => { expect(readDaily([{ ...row, promotionStartsAt: day(-5).slice(0, 10) }])[0]).not.toHaveProperty('offer') })
  it('reads multi-buys, and which need a card', () => {
    const many = (promotionText: string, more = {}) => readDaily([{ ...row, loyaltyPrice: null, multibuyQuantity: 2, multibuyPrice: 1.5, promotionText, ...more }])[0].multi
    expect([many('Any 2 for £1.50'), many('Any 2 for £1.50 Clubcard Price'), many('Buy any 2 for £1.50 with Nectar'), many('Any 2 for £9', { multibuyPrice: 9 })]).toEqual([{ n: 2, price: 1.5 }, { n: 2, price: 1.5, card: true }, { n: 2, price: 1.5, card: true }, undefined])
  })
  it('spots a price by weight', () => {
    const size = (more: object) => readDaily([{ ...row, name: 'Onions Loose', packSize: null, unitPrice: { value: 0.95, measure: 'kg' }, ...more }])[0].size
    expect([size({}), size({ price: 0.11 }), size({ name: 'Onions 1kg' })]).toEqual(['per kg', undefined, undefined])
  })
  it('makes nothing of nonsense', () => { expect([readDaily(null), readDaily({ error: 'x' }), readDaily([1, null, {}])]).toEqual([[], [], []]) })
})
