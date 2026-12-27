import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RECIPES } from '../src/lib/data.ts'
import { facts, titleCase } from '../src/lib/format.ts'

describe('titles', () => {
  const same = (pairs: [string, string][]) => { for (const [from, to] of pairs) { expect(titleCase(from), from).toBe(to); expect(titleCase(to), to).toBe(to) } }
  it('start each word with a capital, apart from the small ones', () => same([
    ['chicken tikka masala', 'Chicken Tikka Masala'], ['Potato rösti with fried eggs & tomatoes', 'Potato Rösti with Fried Eggs & Tomatoes'], ['Beetroot & goat’s cheese pizza', 'Beetroot & Goat’s Cheese Pizza'],
    ['Spiced cauliflower ‘couscous’ with feta', 'Spiced Cauliflower ‘Couscous’ with Feta'], ['chilli con carne', 'Chilli con Carne'], ['mac ’n’ cheese', 'Mac ’n’ Cheese'], ['add to a night', 'Add to a Night'], ['à la carte', 'À la Carte'], ['', ''],
  ]))
  it('always start and end with one', () => same([['the works: a feast', 'The Works: A Feast'], ['what it’s for', 'What It’s For'], ['chicken pie (to share)', 'Chicken Pie (To Share)']]))
  it('treat both halves of a joined word alike', () => same([['Sun-dried tomato', 'Sun-Dried Tomato'], ['ready-to-eat apricots', 'Ready-to-Eat Apricots'], ['tomatoes on-the-vine', 'Tomatoes On-the-Vine'], ['mascarpone stir-in', 'Mascarpone Stir-In'], ['Co-op honey', 'Co-op Honey']]))
  it('leave sizes, initials and brands as they are', () => same([
    ['500g halal beef mince', '500g Halal Beef Mince'], ['tuna chunks 4 x 145g', 'Tuna Chunks 4 x 145g'], ['eggs x6', 'Eggs x6'], ['pack of 6', 'Pack of 6'], ['bbq sauce', 'BBQ Sauce'], ['M&S butter', 'M&S Butter'], ['iPhone cable', 'iPhone Cable'],
  ]))
  it('leave units written on their own', () => same([['olive oil 500 ml', 'Olive Oil 500 ml'], ['grams and ml', 'Grams and ml']]))
  it('calm down names a shop shouts', () => same([['ASDA LOW SUGAR granola', 'Asda Low Sugar Granola'], ['WHAT THE CLUCK soya chunks', 'What the Cluck Soya Chunks'], ['HEINZ BBQ sauce', 'Heinz BBQ Sauce'], ['Baked Beans In Tomato Sauce', 'Baked Beans in Tomato Sauce']]))
  it('leave the small print as short phrases', () => { expect(facts(['pack of 6', null, 'Mon, Tue', false, 'checked today'])).toBe('Pack of 6 · Mon, Tue · Checked today') })
  it('are how every dinner is written', () => { expect(RECIPES.filter((r) => titleCase(r.title) !== r.title).map((r) => r.title)).toEqual([]) })
  it('are how every heading, button, tab and label is written', () => {
    const ui = new URL('../src/ui/', import.meta.url).pathname
    const wrong: string[] = []
    let seen = 0
    const check = (file: string, text: string, after = '') => { seen++; const t = after + text.trim(); if (titleCase(t) !== t) wrong.push(`${file}: ${text.trim()}`) }
    for (const f of readdirSync(ui).filter((x) => x.endsWith('.tsx'))) {
      const s = readFileSync(ui + f, 'utf8')
      // Words that follow a number or a name, such as "Show {n}", are the middle of a title.
      for (const m of s.matchAll(/([>}])([^<>{}]+)<\/(?:Button|Chip|button|h[1-4]|label|summary)>/g)) if (/\p{L}/u.test(m[2])) check(f, m[2], m[1] === '}' ? 'X ' : '')
      for (const m of s.matchAll(/\? '([^']+)' : '([^']+)'\}<\/(?:Button|Chip|button|h[1-4]|label|summary)>/g)) { check(f, m[1]); check(f, m[2]) }
      for (const m of s.matchAll(/\s(?:title|name|short)(?:=|: )["']([^"']+)["']|<Toggle label="([^"]+)"/g)) check(f, m[1] ?? m[2])
    }
    expect(seen).toBeGreaterThan(200)
    expect(wrong).toEqual([])
  })
})
