import { sizeOf, UNIT } from '../../src/lib/size.ts'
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

export { sizeOf }

/** Leaves just what the thing is: no shop name, no size, no stray marks. */
/** People type these on their phones in the shop. */
const TYPOS: [RegExp, string][] = [
  [/\btomatos\b/gi, 'tomatoes'], [/\bpotatos\b/gi, 'potatoes'], [/\bbroc+ol+i\b/gi, 'broccoli'], [/\bras+berries\b/gi, 'raspberries'], [/\bpinapple\b/gi, 'pineapple'], [/\baspragus\b/gi, 'asparagus'], [/\bcarr?ots\b/gi, 'carrots'],
  [/\bgr[ao]nola\b/gi, 'granola'], [/\bspinash\b/gi, 'spinach'], [/\bblueberryies\b|\bbluberries\b/gi, 'blueberries'], [/\bfoccacia\b/gi, 'focaccia'], [/\bavacado(e?s)?\b/gi, 'avocado'], [/\bcous ?cous\b/gi, 'couscous'], [/\bmozz?arell?a\b/gi, 'mozzarella'], [/\bstrawberrys\b/gi, 'strawberries'], [/\bbiscuts\b/gi, 'biscuits'], [/\bvegtables?\b|\bvegatables?\b/gi, 'vegetables'],
]
export function cleanName(raw: string, drop: RegExp[], own: boolean): string {
  let s = decode(decode(raw)).replace(/[|\n\t]+|-food-/gi, ' ').replace(/[®™©*_"“”•]+/g, '').replace(/[`´']/g, '’')
  for (const d of drop) s = s.replace(new RegExp(d.source, 'gi'), ' ')
  s = s.replace(new RegExp(`\\(? ?(\\d+ ?[x×] ?)?\\d+(?:[.,]\\d+)? ?${UNIT}(?:\\b\\.? ?℮?|e\\b)\\)?`, 'gi'), ' ')
    .replace(/\b(\d+ ?(pack|pk|pcs)|pack of \d+|\d+ ?[x×] ?\d+|x ?\d+|\d+ ?x)\b/gi, ' ')
    .replace(/\((\s|by|and|&|,)*\)/gi, ' ').replace(/\b(by|from)\s*$/i, '')
    .replace(/\s+/g, ' ').replace(/^[\s,.:;&’+/~=–-]+|[\s,.:;&/~=–(-]+$/g, '').replace(/^(and|by|’s|s)\s+[&–-]*\s*/i, '').replace(/ ,/g, ',').trim()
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
export const junk = (s: string) => /ingredients|www|recycl|peel here|best before|use by|store in|allergy|contains|produced (in|by)|barcode|unknown|test product|\.com|:|£|\?\?|(?!\p{Script=Latin})\p{L}/iu.test(s) || /\d{5,}/.test(s) || (s.match(/(?:^|\s)[a-z0-9.](?=\s|$)/gi) ?? []).length > 2

/** A scanning app reads names off photos of the pack and stops at 50 letters, so its names are cut short or worse. */
export const photographed = (raw: string) => raw.length === 49 || raw.length === 50

const plainWord = (w: string) => w.toLowerCase().normalize('NFD').replace(/[’']s?$|[^a-z]/g, '')
/** Which words other people use in names, so a cut or misread one stands out. */
export function vocabulary(names: Iterable<string>) {
  const count = new Map<string, number>()
  for (const n of names) for (const w of new Set(n.split(/[\s/-]+/).map(plainWord))) if (w) count.set(w, (count.get(w) ?? 0) + 1)
  const of = (w: string) => Math.max(count.get(w) ?? 0, count.get(w.replace(/s$/, '')) ?? 0)
  const all = [...count]
  return {
    known: (w: string) => w.split('-').map(plainWord).every((x) => !x || (x.length > 1 || x === 'a' ? of(x) >= 4 : false)),
    /** The start of a much more common word, as "chees" is of "cheese". */
    cut: (w: string) => { const x = plainWord(w); return x.length < 3 || all.some(([y, n]) => y.length > x.length && y.startsWith(x) && !/^e?s$/.test(y.slice(x.length)) && n > 5 * of(x)) },
  }
}

const DANGLING = /^(and|&|with|in|of|on|the|a|an|for|from|by|to|or|our|your|made|served|topped|packed|ready|filled|covered|coated|low|high|rich|new|no|per|-|–|\d+%?)$/i
/** Finishes a photographed name at its last whole word. Nothing comes back if it's gibberish. */
export function mend(name: string, words: ReturnType<typeof vocabulary>): string {
  if (/%.*%|\benergy\b|\bkcals?\b|\bper bar\b|\bprivacy\b/i.test(name)) return ''
  const w = name.replace(/\bserving suggestion\b/gi, ' ').trim().replace(/^[b-z] (?=\S)/i, '').split(/\s+/)
  if (w.length > 1 && (!words.known(w.at(-1)!) || words.cut(w.at(-1)!))) w.pop()
  while (w.length && DANGLING.test(w.at(-1)!)) w.pop()
  const odd = w.filter((x) => !words.known(x)), numbers = w.filter((x, k) => /^\d+$/.test(x) && !/^(seed|grain|cheese|bean|fruit|pepper)s?$/i.test(w[k + 1] ?? '')).length
  if (w.length < 2 || odd.length > 1 || odd.some((x) => plainWord(x).length < 5) || numbers > 1 || (numbers && !/^\d{1,2}$/.test(w[0]))) return ''
  const s = w.join(' ').replace(/^[^\p{L}\d(‘]+|[\s,.;&–-]+$/gu, '')
  return s[0].toUpperCase() + s.slice(1)
}
