import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Found } from '../src/lib/live.ts'
import { listOf, thisWeek } from '../src/state/house.ts'
import { checkDaily, dayRead, deals, livePacks, seenAt } from '../src/state/live.ts'
import { setPrefs } from '../src/state/prefs.ts'
import { store } from '../src/state/store.ts'

const DAY = 864e5
const start = Date.parse('2026-12-27T09:00:00Z')
const onion: Found = { shop: 'sainsburys', name: "Sainsbury's Onions 1kg", price: 0.95, offer: 0.8, until: '2027-01-20', size: '1kg', at: '', day: true }
const milk: Found = { shop: 'tesco', name: 'Tesco Semi Skimmed Milk 2.27L 4 Pints', price: 1.75, size: '2.27L', at: '', day: true }
const breast: Found = { shop: 'tesco', name: 'Tesco British Chicken Breast Fillets 650g', price: 4.95, size: '650g', at: '', day: true }
let found: Found[]
let asked = 0
/** Today's list, read this morning. */
const answer = async () => { asked++; const at = new Date(Date.now() - 3 * 36e5).toISOString(); return new Response(JSON.stringify({ at: Date.now(), found: found.map((f) => ({ ...f, at })) }), { headers: { 'content-type': 'application/json' } }) }
const writes = () => store.all('live').map(([id]) => id).sort()
const price = (key: string) => livePacks().get(key)?.packs[0]

beforeEach(() => { vi.useFakeTimers({ now: start }); found = [onion, milk, breast]; asked = 0; vi.stubGlobal('fetch', vi.fn(answer)); store.write(Object.fromEntries([...store.all('live').map(([id]) => [`live:${id}`, null]), ...store.all('extra').map(([id]) => [`extra:${id}`, null]), ['~:daily', null], ['~:day', null]])); setPrefs({ halal: { on: true, shops: ['butcher'] }, cards: ['sainsburys'] }) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('reading the daily list', () => {
  it('fills in prices, with the loyalty price where there’s a card', async () => {
    await checkDaily()
    expect([price('sainsburys:onion')?.price, price('sainsburys:onion')?.full, price('tesco:milk')?.price]).toEqual([0.8, 0.95, 1.75])
    setPrefs({ cards: [] })
    expect([price('sainsburys:onion')?.price, price('sainsburys:onion')?.offer]).toEqual([0.95, 0.8])
    expect(dayRead()).toBe('2026-12-27T06:00:00.000Z')
  })
  it('leaves meat alone in a halal home', async () => { await checkDaily(); expect(writes()).toEqual(['milk', 'onion']) })
  it('asks twice a day at most', async () => {
    await checkDaily(); await checkDaily(); vi.setSystemTime(start + DAY / 4); await checkDaily()
    expect(asked).toBe(1)
    vi.setSystemTime(start + DAY); await checkDaily()
    expect(asked).toBe(2)
  })
  it('only writes what’s changed, and new dates now and then', async () => {
    await checkDaily()
    const before = store.get('live:milk')
    vi.setSystemTime(start + DAY); found = [{ ...onion, offer: undefined, until: undefined }, milk]; await checkDaily()
    expect(store.get('live:milk')).toBe(before)
    expect(price('sainsburys:onion')).toMatchObject({ price: 0.95 })
    expect(price('sainsburys:onion')).not.toHaveProperty('full')
    vi.setSystemTime(start + 5 * DAY); await checkDaily()
    expect(store.get('live:milk')).not.toBe(before)
  })
  it('knows what everything on it costs, even what no dinner uses', async () => {
    found.push({ shop: 'tesco', name: 'Clipper Everyday Tea 80 Bags 232g', price: 4.25, offer: 2.75, until: '2027-01-19', at: '', code: '05021991938818', day: true })
    await checkDaily()
    expect(seenAt('tesco').map((f) => f.name)).toContain('Clipper Everyday Tea 80 Bags 232g')
    expect(deals().get('tesco #5021991938818')).toMatchObject({ price: 4.25, offer: 2.75 })
  })
  it('keeps the price of an extra up to date', async () => {
    await checkDaily()
    const id = seenAt('sainsburys')[0] && [...deals().values()].find((d) => /Onions/.test(d.name))!.id
    store.write({ 'extra:a': { name: 'Onions', shop: 'sainsburys', week: thisWeek(), every: true, seen: id }, 'extra:b': { name: 'Onions', shop: 'sainsburys', week: thisWeek(), price: 2, seen: id }, 'extra:c': { name: 'Soap', shop: 'sainsburys', week: thisWeek() } })
    const extras = () => Object.fromEntries(listOf(thisWeek()).extras.map((e) => [e.id, [e.price, e.card, !!e.checked]]))
    expect(extras()).toEqual({ a: [0.8, true, true], b: [2, undefined, false], c: [undefined, undefined, false] })
    vi.setSystemTime(start + DAY); found = [{ ...onion, price: 1.05, offer: undefined, until: undefined }]; await checkDaily()
    expect(extras().a).toEqual([1.05, undefined, true])
  })
  it('gets by without a server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })))
    await checkDaily()
    expect(writes()).toEqual([])
  })
})
