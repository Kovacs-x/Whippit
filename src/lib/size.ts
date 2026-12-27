/** Reads pack sizes the way shops write them: "4 x 400g", "1.5kg", "6 pack". */
export const UNIT = '(kg|kilos?|kilograms?|grams?|gr|g|mg|litres?|liters?|ltr|lt|l|cl|ml|pints?|pt|fl ?oz|oz|lb)'
const SCALE: Record<string, [number, 'g' | 'ml']> = { kg: [1000, 'g'], kilo: [1000, 'g'], kilos: [1000, 'g'], g: [1, 'g'], gr: [1, 'g'], gram: [1, 'g'], grams: [1, 'g'], l: [1000, 'ml'], lt: [1000, 'ml'], ltr: [1000, 'ml'], litre: [1000, 'ml'], litres: [1000, 'ml'], liter: [1000, 'ml'], liters: [1000, 'ml'], cl: [10, 'ml'], ml: [1, 'ml'], pint: [568, 'ml'], pints: [568, 'ml'], pt: [568, 'ml'], oz: [28.35, 'g'], lb: [454, 'g'] }

export function sizeOf(text: string): string {
  const t = text.toLowerCase().replace(/,(\d)/g, '.$1').replace(/℮|\be\b/g, ' ').replace(/\s+/g, ' ')
  const many = t.match(new RegExp(`(\\d+) ?[x×*] ?(\\d+(?:\\.\\d+)?) ?${UNIT}\\b`))
  if (many) { const s = SCALE[many[3].replace(' ', '')]; if (s) return fit(Number(many[1]) * Number(many[2]) * s[0], s[1]) }
  // A metric size wins over pounds and ounces when both are printed.
  let best = ''
  for (const m of t.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?) ?${UNIT}\\b`, 'g'))) { const s = SCALE[m[2].replace(' ', '')]; if (!s) continue; const f = fit(Number(m[1]) * s[0], s[1]); if (f && (!best || !/oz|lb|pint|pt/.test(m[2]))) best = f; if (best && !/oz|lb|pint|pt/.test(m[2])) break }
  if (best) return best
  const ea = t.match(/(?:^|\b)(?:pack of |x ?)?(\d{1,2}) ?(?:x\b|each|pack|pk|pcs?|pieces?|eggs?|rolls?|bagels?|slices?|wraps?|sausages?|burgers?|bags?|sachets?|units?|portions?|cakes?|bars?|buns?|fillets?|muffins?|$)/)
  return ea && Number(ea[1]) >= 1 && Number(ea[1]) <= 48 && !/%/.test(t) ? `${Number(ea[1])}ea` : ''
}
const fit = (n: number, unit: 'g' | 'ml') => (n >= 3 && n <= 25_000 ? `${Math.round(n)}${unit}` : '')
