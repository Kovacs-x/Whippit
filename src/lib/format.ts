import type { Ingredient, Line } from './types.ts'

export type Units = 'metric' | 'imperial'

const FRACTIONS: [number, string][] = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']]

/** 1.5 → "1½". Rounds to something you could actually measure. */
export function nice(n: number): string {
  if (n >= 10) return String(Math.round(n))
  const whole = Math.floor(n + 1e-6)
  const rest = n - whole
  let best = FRACTIONS[0]
  for (const f of FRACTIONS) if (Math.abs(f[0] - rest) < Math.abs(best[0] - rest)) best = f
  if (best[0] === 1) return String(whole + 1)
  if (!whole && best[0] === 0) return n > 0 ? '¼' : '0'
  return `${whole || ''}${best[1]}`
}

export const money = (n: number) => { const a = Math.abs(n); return (n < 0 ? '−' : '') + (a > 0.004 && a < 0.995 ? `${Math.round(a * 100)}p` : `£${a.toFixed(2)}`) }
export const roughMoney = (n: number) => '£' + Math.round(n)

function grams(n: number, units: Units): string {
  if (units === 'imperial') {
    const oz = n / 28.35
    if (oz >= 16) { const lb = Math.floor(oz / 16); const r = Math.round(oz - lb * 16); return r === 16 ? `${lb + 1}lb` : r ? `${lb}lb ${r}oz` : `${lb}lb` }
    return `${nice(oz)}oz`
  }
  if (n >= 1000) return `${+(n / 1000).toFixed(2)}kg`
  return `${n >= 50 ? Math.round(n / 5) * 5 : Math.max(1, Math.round(n))}g`
}

export function volume(n: number, units: Units): string {
  if (units === 'imperial') {
    const oz = n / 28.41
    return oz >= 10 ? `${nice(oz / 20)} pint${oz > 21 ? 's' : ''}` : `${nice(oz)} fl oz`
  }
  if (n >= 1000) return `${+(n / 1000).toFixed(2)} litre${n >= 1100 ? 's' : ''}`
  return `${n >= 50 ? Math.round(n / 10) * 10 : Math.max(1, Math.round(n / 5) * 5)}ml`
}

export const weight = (n: number, unit: 'g' | 'ml', units: Units) => (unit === 'g' ? grams(n, units) : volume(n, units))

function spoons(tsp: number): string {
  if (tsp >= 2.75) return `${nice(tsp / 3)} tbsp`
  return `${nice(tsp)} tsp`
}

const plural = (n: number, word: string) => (n > 1.01 ? (/(s|x|ch|sh)$/.test(word) ? `${word}es` : word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`) : word)

export interface Amount { amount: string; name: string }

/** An amount for the page, such as { amount: "1½ tbsp", name: "soy sauce" }. `k` scales it from the recipe's own servings. */
export function amountOf(i: Ingredient, qty: number, as: Line['as'], units: Units): Amount {
  if ((as === 'tbsp' || as === 'tsp') && i.tsp) return { amount: spoons((i.unit === 'ea' ? qty * (i.each ?? 1) : qty) / i.tsp), name: i.many }
  if (i.unit === 'ea') {
    if (as === 'g') return { amount: grams(qty * (i.each ?? 1), units), name: i.many }
    const n = nice(qty)
    return { amount: n, name: qty > 1.01 ? i.many : i.one }
  }
  if ((as === 'ea' || as === 'tin') && i.each && i.eachName) {
    const n = qty / i.each
    if (i.eachName === 'nest') return { amount: `${nice(n)} ${plural(n, 'nest')}`, name: i.many }
    return { amount: `${nice(n)} × ${weight(i.each, i.unit, units)} ${plural(n, i.eachName)}`, name: i.many }
  }
  if (as === 'ea' && i.each) { const n = qty / i.each; return { amount: nice(n), name: n > 1.01 ? i.many : i.one } }
  return { amount: weight(qty, i.unit, units), name: i.many }
}

/** "a", "a and b", "a, b and c". */
export const andList = (s: string[]) => (s.length < 2 ? s.join('') : `${s.slice(0, -1).join(', ')} and ${s.at(-1)}`)
export const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Words that stay small in the middle of a title. */
const SMALL = new Set('a al alla an and as at au aux by con de du en for from in iyo la le nor of on or per the to vs with x à'.split(' '))
const RAISED = /^(And|As|At|By|For|From|In|Of|On|Or|The|To|With)$/
/** Always in capitals, and never. */
const LETTERS = /^(bbq|blt|gf|hp|pg|uht|uk|usa|xl|xxl)$/i
const UNITS = /^(g|kg|ml|cl|l|oz|lb|cm|mm|min|mins|hr|kcal|kj)$/
/** Shops that write names IN CAPITALS. */
const SHOUTED = /(?<!\p{L})[\p{Lu}’']{2,}(?:[\s&-]+[\p{Lu}’']{2,})+(?![\p{L}\d])|(?<!\p{L})[\p{Lu}’']{4,}(?![\p{L}\d])/gu

/** "chicken tikka masala" → "Chicken Tikka Masala". Capitals that are already there are kept, so BBQ and M&S stay right. */
export function titleCase(s: string): string {
  const t = s.replace(SHOUTED, (w) => w.toLowerCase())
  return t.replace(/\p{L}[\p{L}\p{M}\d’']*/gu, (word, at: number) => {
    const before = t.slice(0, at), after = t.slice(at + word.length), w = RAISED.test(word) ? word.toLowerCase() : word
    if (LETTERS.test(w)) return w.toUpperCase()
    // Sizes such as 500g and x4, the "n" in mac ’n’ cheese, and Co-op.
    if (/\d$/.test(before) || UNITS.test(w) || /^x\d|^n[’']?$/.test(w) || /\p{Lu}/u.test(w) || (w === 'op' && /\bco-$/i.test(before))) return w
    const inside = /[\p{L}\d]-$/u.test(before), more = /^-[\p{L}\d]/u.test(after)
    // "Ready-to-Eat" keeps its small word, but "Stir-In" and "On-the-Vine" don't.
    const edge = inside || more ? !(inside && more) : !/[\p{L}\d]/u.test(before) || !/[\p{L}\d]/u.test(after) || /[:.?!–—]\s+$|[([“‘"]$/.test(before)
    return SMALL.has(w) && !edge ? w : title(w)
  })
}

/** Small facts on one line, each starting with a capital: "Pack of 6 · Mon, Tue". */
export const facts = (parts: (string | false | null | undefined)[]) => parts.flatMap((x) => (x ? [title(x)] : [])).join(' · ')

export function timeText(mins: number): string {
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} hr ${m}` : `${h} hr`
}

export const celsiusToF = (c: number) => Math.round((c * 9) / 5 / 5 + 32 / 5) * 5
export const gasMark = (c: number) => { const g = Math.round((c - 121) / 13.9); return g < 1 ? '½' : String(Math.min(9, g)) }

/** What a shop calls it, where that isn't what a cook calls it. */
const ON_SHELF: Record<string, string> = {
  garlic: 'garlic', celery: 'celery', broccoli: 'broccoli', fennel: 'fennel', lemongrass: 'lemongrass', bread: 'crusty bread', 'gf-bread': 'gluten-free bread', yeast: 'fast-action yeast', 'beef-pepperoni': 'beef pepperoni',
  'chicken-thigh-bone': 'bone-in chicken thighs', 'lamb-shoulder': 'lamb shoulder', 'puff-pastry': 'ready-rolled puff pastry', shortcrust: 'ready-rolled shortcrust pastry', anchovy: 'anchovies', 'squash': 'butternut squash', lettuce: 'little gem lettuce',
}
/** A kitchen's own page: "Middle Eastern" is at /discover/middle-eastern. */
export const kitchenId = (name: string) => name.toLowerCase().replace(/\W+/g, '-')

export const shelfName = (i: Pick<Ingredient, 'id' | 'many'>) => ON_SHELF[i.id] ?? i.many

/** "Tesco’s", "Morrisons’", and "Sainsbury’s" just as it is. */
export const whose = (name: string) => (name.endsWith('’s') ? name : name.endsWith('s') ? `${name}’` : `${name}’s`)
