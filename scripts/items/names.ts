/** Tidies names and sizes that thousands of different people typed in. */
const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: '’', lt: '', gt: '', nbsp: ' ' }
export const decode = (s: string) => s.replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (_, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? ' ')))

const PROPER = 'British|English|Scottish|Irish|Welsh|Cornish|Devon|Yorkshire|Cumberland|Lincolnshire|Lancashire|Cheshire|Somerset|Kent|Norfolk|Jersey|Orkney|Shetland|Hereford|Aberdeen|Angus|European|American|Greek|Italian|Sicilian|Tuscan|Spanish|French|German|Belgian|Swiss|Danish|Dutch|Polish|Portuguese|Turkish|Moroccan|Lebanese|Persian|Indian|Bombay|Madras|Kashmiri|Punjabi|Pakistani|Bengal|Thai|Chinese|Japanese|Korean|Vietnamese|Malaysian|Singapore|Mexican|Cajun|Caribbean|Jamaican|African|Asian|Mediterranean|Atlantic|Pacific|Norwegian|Alaskan|Icelandic|Himalayan|New Zealand|Cheddar|Stilton|Wensleydale|Double Gloucester|Red Leicester|Edam|Gouda|Brie|Camembert|Emmental|Gruyère|Manchego|Parmigiano|Reggiano|Grana|Padano|Pecorino|Romano|Roquefort|Gorgonzola|Dijon|Worcestershire|Caesar|Kalamata|Maris Piper|King Edward|Charlotte|Granny Smith|Pink Lady|Braeburn|Gala|Jazz|Bramley|Conference|Victoria|Battenberg|Bakewell|Eccles|Chelsea|Dundee|Madeira|Eton|Christmas|Easter|Halloween|Darjeeling|Assam|Ceylon|Earl Grey|English Breakfast|Kenyan|Colombian|Ethiopian|Brazilian|Arabica|Vitamin|Omega|Jaffa|Medjool|Lorraine|Kiev|Kyiv|Wellington|Bolognese|Milanese|Napoli|Neapolitan|Parma|Serrano|Iberico|Santa|Nutella|Oreo|Biscoff|Marmite|Belgian|Madagascan|Tahitian|Peruvian|Merlot|Shiraz|Malbec|Chardonnay|Sauvignon|Pinot|Prosecco|Rioja|Scotch|Halal|Buffalo|Philadelphia|Szechuan|Sichuan|Cantonese|Hoisin|Teriyaki|Hokkaido|Goan|Keralan|Sri Lankan|Middle Eastern|Levantine|Balti|Wagyu'
const properBy = new Map(PROPER.split('|').map((w) => [w.toLowerCase(), w]))
const KEEP = new Set(['BBQ', 'UHT', 'UK', 'IPA', 'BLT', 'XL', 'NAS', 'MSC', 'DIY', 'USA', 'TV', 'PDO', 'PGI', 'DOP', 'IGP', 'AOP', 'ABV', 'B12', 'D3', 'CO2', 'XXL', 'MSG', 'KFC', 'OJ', 'HP', 'PG', 'M&M', 'TNT', 'GF'])

/** "MATURE CHEDDAR CHEESE" and "Mature Cheddar Cheese" both to "Mature Cheddar cheese". */
export function sentence(s: string, keepCase = false): string {
  const words = s.split(' ')
  const shout = words.filter((w) => /[a-z]/i.test(w) && w === w.toUpperCase() && w.length > 2).length > words.length / 2
  if (keepCase && !shout && /[A-Z]/.test(s)) return s[0].toUpperCase() + s.slice(1)
  let t = words.map((w) => (KEEP.has(w.replace(/[^A-Z0-9&]/g, '')) ? w : w.toLowerCase())).join(' ')
  t = t.replace(/[a-z][a-z'’é-]*(?: (?:edward|smith|lady|piper|grey|breakfast|zealand|leicester|gloucester|lankan|eastern))?/g, (w) => properBy.get(w) ?? w.split(' ').map((x) => properBy.get(x) ?? x).join(' '))
  if (keepCase && shout) t = t.replace(/(^|[ -])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
  return t[0].toUpperCase() + t.slice(1)
}

const UNIT = '(kg|kilos?|kilograms?|grams?|gr|g|mg|litres?|liters?|ltr|lt|l|cl|ml|pints?|pt|fl ?oz|oz|lb)'
const SCALE: Record<string, [number, 'g' | 'ml']> = { kg: [1000, 'g'], kilo: [1000, 'g'], kilos: [1000, 'g'], g: [1, 'g'], gr: [1, 'g'], gram: [1, 'g'], grams: [1, 'g'], l: [1000, 'ml'], lt: [1000, 'ml'], ltr: [1000, 'ml'], litre: [1000, 'ml'], litres: [1000, 'ml'], liter: [1000, 'ml'], liters: [1000, 'ml'], cl: [10, 'ml'], ml: [1, 'ml'], pint: [568, 'ml'], pints: [568, 'ml'], pt: [568, 'ml'], oz: [28.35, 'g'], lb: [454, 'g'] }

export function sizeOf(text: string): string {
  const t = text.toLowerCase().replace(/,(\d)/g, '.$1').replace(/℮|\be\b/g, ' ').replace(/\s+/g, ' ')
  const many = t.match(new RegExp(`(\\d+) ?[x×*] ?(\\d+(?:\\.\\d+)?) ?${UNIT}\\b`))
  if (many) { const s = SCALE[many[3].replace(' ', '')]; if (s) return fit(Number(many[1]) * Number(many[2]) * s[0], s[1]) }
  // A metric size wins over pounds and ounces when both are printed.
  let best = ''
  for (const m of t.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?) ?${UNIT}\\b`, 'g'))) { const s = SCALE[m[2].replace(' ', '')]; if (!s) continue; const f = fit(Number(m[1]) * s[0], s[1]); if (f && (!best || !/oz|lb|pint|pt/.test(m[2]))) best = f; if (best && !/oz|lb|pint|pt/.test(m[2])) break }
  if (best) return best
  const ea = t.match(/(?:^|\b)(?:pack of |x ?)?(\d{1,2}) ?(?:x\b|pack|pk|pcs?|pieces?|eggs?|rolls?|bagels?|slices?|wraps?|sausages?|burgers?|bags?|sachets?|units?|portions?|cakes?|bars?|buns?|fillets?|muffins?|$)/)
  return ea && Number(ea[1]) >= 1 && Number(ea[1]) <= 48 && !/%/.test(t) ? `${Number(ea[1])}ea` : ''
}
const fit = (n: number, unit: 'g' | 'ml') => (n >= 3 && n <= 25_000 ? `${Math.round(n)}${unit}` : '')

/** Leaves just what the thing is: no shop name, no size, no stray marks. */
/** People type these on their phones in the shop. */
const TYPOS: [RegExp, string][] = [
  [/\btomatos\b/gi, 'tomatoes'], [/\bpotatos\b/gi, 'potatoes'], [/\bbroc+ol+i\b/gi, 'broccoli'], [/\bras+berries\b/gi, 'raspberries'], [/\bpinapple\b/gi, 'pineapple'], [/\baspragus\b/gi, 'asparagus'], [/\bcarr?ots\b/gi, 'carrots'],
  [/\bgr[ao]nola\b/gi, 'granola'], [/\bspinash\b/gi, 'spinach'], [/\bblueberryies\b|\bbluberries\b/gi, 'blueberries'], [/\bfoccacia\b/gi, 'focaccia'], [/\bavacado(e?s)?\b/gi, 'avocado'], [/\bcous ?cous\b/gi, 'couscous'], [/\bmozz?arell?a\b/gi, 'mozzarella'], [/\bstrawberrys\b/gi, 'strawberries'], [/\bbiscuts\b/gi, 'biscuits'], [/\bvegtables?\b|\bvegatables?\b/gi, 'vegetables'],
]
export function cleanName(raw: string, drop: RegExp[], own: boolean): string {
  let s = decode(decode(raw)).replace(/[|\n\t]+/g, ' ').replace(/[®™©*_"“”•]+/g, '').replace(/[`´']/g, '’')
  for (const d of drop) s = s.replace(new RegExp(d.source, 'gi'), ' ')
  s = s.replace(new RegExp(`\\(? ?(\\d+ ?[x×] ?)?\\d+(?:[.,]\\d+)? ?${UNIT}\\b\\.? ?℮?\\)?`, 'gi'), ' ')
    .replace(/\b(\d+ ?(pack|pk|pcs)|pack of \d+|x ?\d+|\d+ ?x)\b/gi, ' ')
    .replace(/\((\s|by|and|&|,)*\)/gi, ' ').replace(/\b(by|from)\s*$/i, '')
    .replace(/\s+/g, ' ').replace(/^[\s,.:;&’–-]+|[\s,.:;&–(-]+$/g, '').replace(/^(and|by|’s|s)\s+/i, '').replace(/ ,/g, ',').trim()
  for (const [wrong, right] of TYPOS) s = s.replace(wrong, (m) => (m[0] === m[0].toUpperCase() ? right[0].toUpperCase() + right.slice(1) : right))
  if (!s) return ''
  return sentence(s, !own)
}

/** Skips names that aren't in English, since the shops here label in English. */
const FOREIGN = /\b(mit|und|aux?|avec|sans|lait|poulet|fromage|jambon|mleko|ser|z|ze|dla|con|sin|leche|queso|della|senza|kaas|melk|met|zonder|och|med|ost|pain de|boeuf|saveur|goût|geschmack|scheiben|käse|milch|chocolat noir|lait entier|szynka|smak|kurczak|sok|woda|cu|fara|lapte)\b|[ąęłńśźżőűğışțșăãõøåßμα-ωа-я]/i
/** Shops' own packs do say things like "petits pois", so this longer list is only for brands. */
const IMPORTED = /\b(nature|noix|eau|minerale|minérale|naturelle?|p[eé]pites|noisettes?|complets?|compl[eè]tes?|avoine|huile|soja|noir|tostata|mediterraneo|flocons|cioccolato|fondente|deciso|sojasaus|ohne|zucker|mandel|nudeln|cr[eè]me des|ar[oô]me|petits?|biologique|bio|natuur|volle|halfvolle|entier|blanc|sucre|sel|fruits rouges|framboise|fraise|citron|cerise|poire|pomme|légumes|riz|blé|farine|œufs?|oeufs?|vierge|frais|tranches|filets? de|cookies? aux|galletas|aceite|oliva|arroz|agua|zumo|sabor|pollo|cerdo|jamón|atún|tomate|frito|patatas|harina|naranja|manzana|kekse|schokolade|joghurt|brot|wurst|saft|wasser|zout|suiker|appel|kip|vlees|groente|brood|melkchocolade|puur|alla|e pepe|olio|latte intero|biscotti al|gusto|con pomodoro)\b/i
export const english = (s: string, own = true) => !FOREIGN.test(s) && (own || !IMPORTED.test(s)) && /[a-z]{3}/i.test(s)

/** Skips lines a phone read off the wrong part of the pack. */
export const junk = (s: string) => /ingredients|www|recycl|peel here|best before|use by|store in|allergy|contains|produced (in|by)|barcode|unknown|test product|\.com|:/i.test(s) || /\d{5,}/.test(s) || (s.match(/(?:^|\s)[a-z0-9.](?=\s|$)/gi) ?? []).length > 2
