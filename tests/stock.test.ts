import { describe, expect, it } from 'vitest'
import { stockAt, type StockEntry, type Use } from '../src/lib/stock.ts'
import { addWeeks, mondayOf, weekName, weekRange, weekSub, weekWords } from '../src/lib/weeks.ts'
import { amountOf, gasMark, money, nice, timeText } from '../src/lib/format.ts'
import { find } from './helpers.ts'

const W = '2026-12-28'
const run = (manual: Record<string, StockEntry>, bought: Record<string, Record<string, StockEntry>>, used: Record<string, Record<string, Use[]>>, week = W) =>
  stockAt(week, { find, manual: new Map(Object.entries(manual)), bought: (w) => new Map(Object.entries(bought[w] ?? {})), used: (w) => new Map(Object.entries(used[w] ?? {})) })

describe('what is left in the kitchen', () => {
  const last = addWeeks(W, -1)
  it('is what was bought less what was cooked', () => {
    const s = run({}, { [last]: { rice: { qty: 1000, at: last } } }, { [last]: { rice: [{ day: 1, qty: 300 }, { day: 4, qty: 280 }] } })
    expect(s.get('rice')).toBe(420)
  })
  it('forgets fresh food that will have gone off', () => {
    expect(run({}, { [last]: { spinach: { qty: 400, at: last } } }, {}).has('spinach')).toBe(false)
    expect(run({}, { [last]: { carrot: { qty: 11, at: last } } }, { [last]: { carrot: [{ day: 0, qty: 3 }] } }).get('carrot')).toBe(8)
  })
  it('only keeps whole tins', () => {
    const s = run({}, { [last]: { 'coconut-milk': { qty: 800, at: last } } }, { [last]: { 'coconut-milk': [{ day: 2, qty: 200 }] } })
    expect(s.get('coconut-milk')).toBe(400)
  })
  it('trusts what you typed in over its own sums', () => {
    const s = run({ rice: { qty: 700, at: '2026-12-24' } }, { [last]: { rice: { qty: 5000, at: last } } }, { [last]: { rice: [{ day: 1, qty: 300 }, { day: 5, qty: 200 }] } })
    expect(s.get('rice')).toBe(500)
  })
  it('never goes below nothing', () => {
    expect(run({}, { [last]: { rice: { qty: 100, at: last } } }, { [last]: { rice: [{ day: 0, qty: 900 }] } }).has('rice')).toBe(false)
  })
})

describe('weeks', () => {
  it('start on Monday', () => {
    expect(mondayOf('2026-12-27')).toBe('2026-12-21')
    expect(mondayOf('2026-12-28')).toBe('2026-12-28')
    expect(addWeeks('2026-12-28', 1)).toBe('2027-01-04')
    expect(weekRange('2026-12-28')).toBe('28 Dec – 3 Jan')
    expect(weekName('2026-12-28', new Date(2026, 11, 27))).toBe('Next Week')
    expect(weekWords('2026-12-28', new Date(2026, 11, 27))).toBe('next week')
    expect([weekName, weekWords].map((f) => f('2026-12-28', new Date(2026, 10, 1)))).toEqual(['28 Dec – 3 Jan', '28 Dec – 3 Jan'])
    // The dates go under the name, or how far off it is when they are the name.
    expect([weekSub('2026-12-28', new Date(2026, 11, 27)), weekSub('2026-12-28', new Date(2026, 11, 8)), weekSub('2026-12-28', new Date(2027, 0, 12))]).toEqual(['28 Dec – 3 Jan', '3 weeks away', '2 weeks ago'])
  })
})

describe('amounts', () => {
  it('are ones you could measure', () => {
    expect(nice(1.5)).toBe('1½')
    expect(nice(0.33)).toBe('⅓')
    expect(nice(2.98)).toBe('3')
    expect(amountOf(find('soy-sauce')!, 45, 'tbsp', 'metric')).toEqual({ amount: '3 tbsp', name: 'soy sauce' })
    expect(amountOf(find('onion')!, 1, 'ea', 'metric')).toEqual({ amount: '1', name: 'onion' })
    expect(amountOf(find('onion')!, 2, 'ea', 'metric')).toEqual({ amount: '2', name: 'onions' })
    expect(amountOf(find('chopped-tomatoes')!, 800, 'tin', 'metric')).toEqual({ amount: '2 × 400g tins', name: 'chopped tomatoes' })
    expect(amountOf(find('chicken-breast')!, 600, 'g', 'imperial').amount).toBe('1lb 5oz')
    expect(amountOf(find('chicken-breast')!, 1200, 'g', 'metric').amount).toBe('1.2kg')
  })
  it('read naturally', () => {
    expect(money(3.5)).toBe('£3.50')
    expect(money(-2)).toBe('−£2.00')
    expect(timeText(95)).toBe('1 hr 35')
    expect(gasMark(200)).toBe('6')
    expect(gasMark(160)).toBe('3')
  })
})
