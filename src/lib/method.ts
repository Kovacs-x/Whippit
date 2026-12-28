import type { Ingredient, Line, Recipe, Step } from './types.ts'
import { parseStep } from './parse.ts'
import { plainStep } from './own.ts'
import { amountOf, celsiusToF, gasMark, volume, type Units } from './format.ts'

type Find = (id: string) => Ingredient | undefined
export type Way = 'usual' | 'air' | 'slow'

export type Said =
  | { t: 'text'; v: string }
  | { t: 'ing'; amount?: string; name: string; id: string; gone?: boolean }
  | { t: 'timer'; secs: number; label: string }

/** What the packet calls it is often longer than a method needs. */
const short = (s: string) => s.replace(/^halal /, '').replace(/ from a jar$| in juice$| in oil$| in water$|, bone in$/, '')

/** Which other ways this dinner can be cooked. */
export const waysOf = (r: Recipe): Way[] => ['usual', ...(r.steps.some((s) => s.air) ? ['air' as const] : []), ...(r.steps.some((s) => s.slow) ? ['slow' as const] : [])]

const ovenText = (c: number, units: Units) => `${c}°C (${c - 20}°C fan, ${units === 'imperial' ? `${celsiusToF(c)}°F, ` : ''}gas ${gasMark(c)})`

/** One step, with amounts worked out for the number of portions being cooked. */
export function sayStep(s: Step, way: Way, r: Recipe, written: Recipe, k: number, units: Units, find: Find): Said[] {
  if (r.own) return plainStep(s.text).map((p) => (p.t === 'timer' ? { t: 'timer', secs: p.secs, label: p.label } : { t: 'text', v: (p as { v: string }).v }))
  const out: Said[] = []
  for (const p of parseStep((way === 'usual' ? undefined : s[way]) ?? s.text)) {
    if (p.t === 'text') out.push({ t: 'text', v: p.v })
    else if (p.t === 'timer') out.push({ t: 'timer', secs: p.secs, label: p.label })
    else if (p.t === 'temp') out.push({ t: 'text', v: ovenText(p.c, units) })
    else if (p.t === 'water') out.push({ t: 'text', v: `${volume(p.ml * k, units)} water` })
    else {
      const was = written.lines.find((l) => l.id === p.id)
      const now = r.lines.find((l) => (l.from ?? l.id) === p.id)
      const i = find(now?.id ?? p.id)
      if (!was || !i) continue
      if (!now) { out.push({ t: 'ing', id: p.id, name: short(i.many), gone: true }); continue }
      if (p.nameOnly) { out.push({ t: 'ing', id: now.id, name: short(i.unit === 'ea' && now.qty * k <= 1 ? i.one : i.many) }); continue }
      const share = p.frac ?? (p.qty === undefined ? 1 : inUnits(p.qty, p.as ?? 'ea', find(p.id)!) / was.qty)
      const as: Line['as'] = now.from ? now.as : p.as && p.as !== 'ea' ? p.as : now.as
      const a = amountOf(i, now.qty * share * k, as, units)
      out.push({ t: 'ing', id: now.id, amount: a.amount, name: short(a.name) })
    }
  }
  return out
}

/** An amount in the method turned into the ingredient's own unit. */
function inUnits(n: number, as: Line['as'], i: Ingredient): number {
  if (as === 'tbsp' || as === 'tsp') { const g = n * (i.tsp ?? 5) * (as === 'tbsp' ? 3 : 1); return i.unit === 'ea' ? g / (i.each ?? 1) : g }
  if (as === 'g' || as === 'ml') return i.unit === 'ea' ? n / (i.each ?? 1) : n
  return i.unit === 'ea' ? n : n * (i.each ?? 1)
}

export const sayPlainly = (parts: Said[]) => parts.map((p) => (p.t === 'text' ? p.v : p.t === 'timer' ? p.label : p.gone ? '' : [p.amount, p.name].filter(Boolean).join(' '))).join('').replace(/\s+/g, ' ')

/** How to make what supermarkets don't sell. */
export const MIX: Record<string, { about: string; parts: string[]; how: string }> = {
  xawaash: {
    about: 'Somalia’s everyday spice mix. Somali grocers and some halal shops sell it ready mixed, or make a jar for about six dinners:',
    parts: ['3 tbsp ground cumin', '3 tbsp ground coriander', '1 tbsp ground turmeric', '2 tsp ground black pepper', '1 tsp ground cinnamon', '1 tsp ground cardamom, or the crushed seeds of 12 pods', '¼ tsp ground cloves'],
    how: 'Stir it all together and keep it in a jar for up to six months. For more flavour, toast whole spices in a dry pan for 2 to 3 minutes, let them cool, then grind them and add the turmeric.',
  },
}

/** Things in a dinner worth checking the label of when you eat halal. */
export const CHECK: Record<string, string> = {
  'chicken-stock': 'Look for halal stock cubes; most supermarket meat stocks aren’t.',
  'beef-stock': 'Look for halal stock cubes; most supermarket meat stocks aren’t.',
  gravy: 'Some gravy granules contain meat stock.',
  parmesan: 'Parmesan is made with animal rennet. Vegetarian hard cheese isn’t.',
  'soy-sauce': 'Brewed soy sauce has a trace of natural alcohol. Some brands are certified halal.',
  'dark-soy': 'Brewed soy sauce has a trace of natural alcohol. Some brands are certified halal.',
  tamari: 'Some tamari has alcohol added to preserve it.',
  gochujang: 'Some brands add alcohol. Look for one certified halal.',
  miso: 'Some brands add alcohol. Look for one without.',
  worcestershire: 'Made with vinegar and anchovies. Check the brand if you’re strict about vinegar.',
  naan: 'Some shop naans have wine vinegar or animal fats.',
  'puff-pastry': 'Check it’s made with vegetable fat.',
  shortcrust: 'Check it’s made with vegetable fat.',
  'tortilla-chips': 'Plain ones are fine. Flavoured ones may not be.',
  marshmallow: 'Usually has gelatine.',
}
