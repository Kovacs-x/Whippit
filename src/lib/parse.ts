import type { Aisle, Allergen, Carb, Form, Ingredient, Kind, Kit, Line, Main, Pack, Recipe, RecipeTag, Step, Unit } from './types.ts'

const num = (s: string) => {
  const t = s.trim()
  const frac = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/)
  if (frac) return Number(frac[1] ?? 0) + Number(frac[2]) / Number(frac[3])
  return Number(t)
}

const CARBS = new Set(['rice', 'pasta', 'noodle', 'potato', 'bread', 'grain'])

export function packLabel(size: number, unit: Unit): string {
  if (unit === 'ea') return size === 1 ? 'each' : `${size} pack`
  const big = unit === 'g' ? 'kg' : ' litre'
  return size >= 1000 ? `${+(size / 1000).toFixed(2)}${big}` : `${size}${unit}`
}

export function parseIngredients(text: string): Ingredient[] {
  const out: Ingredient[] = []
  for (const row of text.split('\n')) {
    if (!row.trim() || row.startsWith('#')) continue
    const c = row.split('|')
    const unit = c[4] as Unit
    const each = c[5].match(/^([\d.]+)\s*(.*)$/)
    const n = c[8].split(',').map(Number)
    const flags = c[12].split(' ').filter(Boolean)
    out.push({
      id: c[0], one: c[1], many: c[2], aisle: c[3] as Aisle, unit,
      each: each ? Number(each[1]) : undefined,
      eachName: each?.[2] || undefined,
      tsp: c[6] === '-' ? undefined : Number(c[6]),
      packs: c[7] === '-' ? [] : c[7].split(',').map((p): Pack => {
        const [left, price] = p.split(':')
        const [size, label] = left.split('=')
        return { size: Number(size), label: label ?? packLabel(Number(size), unit), price: Number(price) }
      }),
      n: { kcal: n[0], protein: n[1], carbs: n[2], sugars: n[3], fat: n[4], fibre: n[5] },
      allergens: c[9] === '-' ? [] : (c[9].split(',') as Allergen[]),
      kind: c[10] as Kind,
      keeps: Number(c[11]),
      staple: flags.includes('s'),
      matched: flags.includes('m'),
      rare: flags.includes('r'),
      freezes: flags.includes('f'),
      homemade: flags.includes('h'),
      carb: flags.find((f) => CARBS.has(f)) as Carb | undefined,
    })
  }
  return out
}

const LINE = /^(\?)?\s*([\d./ ]*\d)\s*(kg|g|ml|l|tbsp|tsp|tins?|x)?\s+([a-z][a-z0-9-]*)\s*(?:,\s*(.*))?$/

/** One ingredient line, such as "600g chicken-thigh, in chunks" or "?15g coriander, chopped". */
export function parseLine(raw: string, find: (id: string) => Ingredient | undefined): Line {
  const m = raw.trim().match(LINE)
  if (!m) throw new Error(`Cannot read ingredient line: "${raw}"`)
  const [, opt, q, unit, id, note] = m
  const ing = find(id)
  if (!ing) throw new Error(`Unknown ingredient "${id}" in "${raw}"`)
  const n = num(q)
  let qty = n
  let as: Line['as'] = 'ea'
  if (unit === 'g' || unit === 'ml') { as = unit; if (ing.unit === 'ea') qty = n / (ing.each ?? 1) }
  else if (unit === 'kg') { qty = n * 1000; as = 'g' }
  else if (unit === 'l') { qty = n * 1000; as = 'ml' }
  else if (unit === 'tbsp' || unit === 'tsp') {
    if (!ing.tsp) throw new Error(`"${id}" has no spoon weight ("${raw}")`)
    as = unit
    qty = n * ing.tsp * (unit === 'tbsp' ? 3 : 1)
    if (ing.unit === 'ea') qty /= ing.each ?? 1
  } else {
    if (unit?.startsWith('tin')) as = 'tin'
    if (ing.unit !== 'ea') {
      if (!ing.each) throw new Error(`"${id}" cannot be counted ("${raw}")`)
      qty = n * ing.each
    }
  }
  const text = note?.trim() || undefined
  return { id, qty, as, note: text, optional: opt ? true : undefined, frying: text?.startsWith('for frying') || undefined }
}

export function parseRecipes(text: string, find: (id: string) => Ingredient | undefined): Recipe[] {
  const out: Recipe[] = []
  for (const block of text.split(/^== /m).slice(1)) {
    const rows = block.split('\n').map((r) => r.trim()).filter(Boolean)
    const id = rows[0]
    try {
      const [title, cuisine, main, form, time, kit, tags, spice] = rows[1].split('|').map((s) => s.trim())
      const [a, b] = time.split('/').map(Number)
      const cut = rows.indexOf('--')
      if (cut < 0) throw new Error('no "--" before the method')
      const steps: Step[] = []
      for (const row of rows.slice(cut + 1)) {
        const alt = row.match(/^(air|slow):\s*(.*)$/)
        if (alt) steps[steps.length - 1][alt[1] as 'air' | 'slow'] = alt[2]
        else steps.push({ text: row })
      }
      out.push({
        id, title, cuisine, main: main as Main, form: form as Form,
        mins: b || a, active: a,
        kit: kit.split(/[ ,]+/).filter((k) => k && k !== '-') as Kit[],
        tags: (tags ? tags.split(/[ ,]+/).filter((t) => t && t !== '-') : []) as RecipeTag[],
        spice: Number(spice || 0) as Recipe['spice'],
        blurb: rows[2], serves: 4,
        lines: rows.slice(3, cut).map((r) => parseLine(r, find)),
        steps,
      })
    } catch (e) {
      throw new Error(`Recipe "${id}": ${(e as Error).message}`)
    }
  }
  return out
}

export type Part =
  | { t: 'text'; v: string }
  | { t: 'ing'; id: string; qty?: number; as?: Line['as']; frac?: number; nameOnly?: boolean }
  | { t: 'water'; ml: number }
  | { t: 'timer'; secs: number; label: string }
  | { t: 'temp'; c: number }

const TOKEN = /\{([a-z0-9-]+)(?:\s+([^}]+))?\}|\[(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?\s*(sec|min|hr)s?\]|@(\d{3})/g

/** Splits a method step into words, ingredient amounts, timers and oven temperatures. */
export function parseStep(text: string): Part[] {
  const parts: Part[] = []
  let at = 0
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > at) parts.push({ t: 'text', v: text.slice(at, m.index) })
    at = m.index + m[0].length
    if (m[1] === 'water') {
      parts.push({ t: 'water', ml: Number(m[2].replace(/ml$/, '')) })
    } else if (m[1]) {
      const arg = m[2]?.trim()
      if (!arg) parts.push({ t: 'ing', id: m[1] })
      else if (arg === '.') parts.push({ t: 'ing', id: m[1], nameOnly: true })
      else if (arg.startsWith('/')) parts.push({ t: 'ing', id: m[1], frac: 1 / Number(arg.slice(1)) })
      else if (arg.endsWith('%')) parts.push({ t: 'ing', id: m[1], frac: Number(arg.slice(0, -1)) / 100 })
      else {
        const q = arg.match(/^([\d./ ]*\d)\s*(g|ml|tbsp|tsp)?$/)
        if (!q) throw new Error(`Cannot read "${m[0]}"`)
        parts.push({ t: 'ing', id: m[1], qty: num(q[1]), as: (q[2] as Line['as']) ?? 'ea' })
      }
    } else if (m[3]) {
      const mult = m[5] === 'hr' ? 3600 : m[5] === 'min' ? 60 : 1
      const word = m[5] === 'hr' ? (m[3] === '1' && !m[4] ? 'hour' : 'hours') : m[5] === 'min' ? (m[3] === '1' && !m[4] ? 'minute' : 'minutes') : 'seconds'
      parts.push({ t: 'timer', secs: Number(m[3]) * mult, label: `${m[3]}${m[4] ? `–${m[4]}` : ''} ${word}` })
    } else parts.push({ t: 'temp', c: Number(m[6]) })
  }
  if (at < text.length) parts.push({ t: 'text', v: text.slice(at) })
  return parts
}
