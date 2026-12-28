import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { CREDITS, INGREDIENTS, ingredientBy, licenceOf, RECIPES } from '../src/lib/data.ts'
import { parseStep } from '../src/lib/parse.ts'

describe('the built-in dinners', () => {
  it('has plenty of them, each with a photo and a credit', () => {
    expect(RECIPES.length).toBeGreaterThan(250)
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length)
    for (const r of RECIPES) {
      expect(existsSync(`public/photos/${r.id}.webp`), r.id).toBe(true)
      expect(existsSync(`public/photos/s/${r.id}.webp`), r.id).toBe(true)
      expect(CREDITS[r.id]?.slice(0, 3).filter(Boolean).length, r.id).toBeGreaterThan(1)
      const { name, url } = licenceOf(CREDITS[r.id])
      expect(url ? /^CC BY(-SA)? \d\.\d$/.test(name) : name === 'public domain', `${r.id}: ${name}`).toBe(true)
    }
  })

  it('never uses pork or alcohol', () => {
    const bad = /\b(pork|bacon|ham|gammon|chorizo|pancetta|prosciutto|salami|lard|gelatine?|wine|beer|lager|ale|cider(?!.vinegar)|sake|mirin|brandy|rum|vodka|sherry|marsala|whisky|bourbon)\b/i
    for (const i of INGREDIENTS) expect(`${i.id} ${i.one}`, i.id).not.toMatch(bad)
    for (const r of RECIPES) expect([r.title, r.blurb, ...r.lines.map((l) => `${l.id} ${l.note ?? ''}`), ...r.steps.map((s) => `${s.text} ${s.air ?? ''} ${s.slow ?? ''}`)].join(' '), r.id).not.toMatch(bad)
  })

  it('uses every ingredient in the method', () => {
    for (const r of RECIPES) {
      const told = new Set(r.steps.flatMap((s) => parseStep(s.text)).flatMap((p) => (p.t === 'ing' ? [p.id] : [])))
      for (const l of r.lines) expect(told.has(l.id), `${r.id}: ${l.id}`).toBe(true)
      for (const id of told) expect(r.lines.some((l) => l.id === id), `${r.id}: ${id}`).toBe(true)
    }
  })

  it('says how to tell that poultry, mince, sausages and fish are cooked through', () => {
    const ready = new Set(['smoked-salmon', 'smoked-mackerel'])
    const risky = (id: string) => { const i = ingredientBy.get(id)!; return !ready.has(id) && (i.kind === 'poultry' || i.kind === 'fish' || i.kind === 'shell' || /mince|sausage|merguez/.test(id)) }
    for (const r of RECIPES) {
      if (!r.lines.some((l) => risky(l.id) && !['tins', 'sauces', 'world'].includes(ingredientBy.get(l.id)!.aisle))) continue
      const parts = r.steps.flatMap((s) => parseStep(s.text))
      // Twenty minutes or more of simmering or baking is well past safe.
      if (parts.some((p) => p.t === 'timer' && p.secs >= 1200)) continue
      expect(r.steps.map((s) => `${s.text} ${s.air ?? ''}`).join(' '), r.id).toMatch(/cooked|tender|clear|flake|pink|white|falls? apart|falling|crisp|sticky|charred|warm|golden|brown|no longer/i)
    }
  })
})
