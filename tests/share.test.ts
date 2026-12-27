import { describe, expect, it } from 'vitest'
import { bitsFrom, goodCode, keysFrom, newCode, seal, showCode, unseal } from '../src/state/sync.ts'
import { Store, type Cells } from '../src/state/store.ts'

describe('household sharing', () => {
  it('makes codes that can be read out and typed back in', () => {
    const c = newCode()
    expect(goodCode(c)).toBe(c)
    expect(goodCode(` ${showCode(c).toLowerCase()} `)).toBe(c)
    expect(goodCode('ABCD-EFGH-JKL')).toBeNull()
    expect(goodCode('ABCD-EFGH-JKL0')).toBeNull()
    expect(new Set(Array.from({ length: 200 }, newCode)).size).toBe(200)
  })
  it('scrambles everything the server sees, and only the household can read it', async () => {
    const mine = await keysFrom(await bitsFrom('ABCDEFGHJKLM'))
    const same = await keysFrom(await bitsFrom('ABCDEFGHJKLM'))
    const other = await keysFrom(await bitsFrom('ABCDEFGHJKLN'))
    const sent = await seal(mine, 'meal:2026-12-28:0', { r: 'chicken-karahi' }, 1234)
    expect(mine.room).toMatch(/^[0-9a-f]{32}$/)
    expect(sent[0]).toMatch(/^[0-9a-f]{32}$/)
    expect(JSON.stringify(sent) + mine.room).not.toMatch(/karahi|meal|ABCDEF/)
    expect(same.room).toBe(mine.room)
    expect(other.room).not.toBe(mine.room)
    expect(await unseal(same, sent)).toEqual(['meal:2026-12-28:0', { v: { r: 'chicken-karahi' }, t: 1234 }])
    expect(await unseal(other, sent)).toBeNull()
    // Nobody in between can move a value to another name or make it look newer.
    expect(await unseal(same, [sent[0], sent[1], 9999])).toBeNull()
    expect(await unseal(same, ['0'.repeat(32), sent[1], 1234])).toBeNull()
  })
  it('ends up the same on every phone whatever order changes arrive in', () => {
    const changes: Cells[] = [{ 'tick:w:egg': { v: 1, t: 5 } }, { 'tick:w:egg': { v: null, t: 9 } }, { 'tick:w:egg': { v: 3, t: 7 } }, { 'prefs:budget': { v: 70, t: 4 } }, { 'prefs:budget': { v: 80, t: 4 } }]
    const run = (order: number[]) => { const s = new Store(); for (const n of order) s.merge(changes[n], 'house'); return JSON.stringify([s.get('tick:w:egg'), s.get('prefs:budget')]) }
    const all = [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [2, 0, 4, 1, 3], [1, 3, 0, 4, 2]].map(run)
    expect(new Set(all).size).toBe(1)
    expect(all[0]).toBe('[null,80]')
  })
  it('keeps this phone’s own settings to itself', () => {
    const s = new Store()
    s.set('~:theme', 'dark')
    s.set('prefs:budget', 60)
    expect(Object.keys(s.unsent())).toEqual(['prefs:budget'])
    expect(s.merge({ '~:share': { v: 'x', t: Date.now() + 9e9 } }, 'house')).toEqual([])
  })
})
