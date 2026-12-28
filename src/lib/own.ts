import { titleCase } from './format.ts'
import type { Carb, Form, Ingredient, Line, Main, Recipe, RecipeTag } from './types.ts'
import type { Part } from './parse.ts'

/** A dinner the household added, as it is saved. */
export interface OwnRecipe {
  title: string
  serves: number
  mins: number
  active?: number
  cuisine: string
  main: Main
  form: Form
  spice: 0 | 1 | 2 | 3
  tags: RecipeTag[]
  blurb?: string
  lines: OwnLine[]
  steps: string[]
  image?: string
  source?: string
}

export interface OwnLine {
  /** Exactly what was typed. */
  text: string
  id: string
  qty: number
  as: Line['as']
  label: string
  note?: string
}

type Find = (id: string) => Ingredient | undefined

/** Other words people use for the same thing. */
const WORDS: Record<string, string> = {
  onion: 'brown onion|white onion|yellow onion', 'red-onion': 'red onion', 'spring-onion': 'spring onion|salad onion|scallion|green onion', shallot: 'shallot|banana shallot',
  garlic: 'garlic|clove of garlic|cloves of garlic|garlic clove|clove garlic|cloves garlic', ginger: 'ginger|root ginger|ginger root|ginger piece', potato: 'potato|maris piper|king edward|baking potato|floury potato|jacket potato',
  'new-potato': 'new potato|baby potato|salad potato', squash: 'squash|butternut squash|butternut|pumpkin', broccoli: 'broccoli', longstem: 'tenderstem|tenderstem broccoli|long-stem broccoli|broccolini',
  cabbage: 'cabbage|savoy cabbage|sweetheart cabbage|hispi cabbage|pointed cabbage|spring greens', 'white-cabbage': 'white cabbage', 'red-cabbage': 'red cabbage', kale: 'kale|cavolo nero|curly kale', spinach: 'spinach|baby spinach',
  'salad-leaves': 'salad|mixed salad|salad leaves|mixed leaves|watercress', rocket: 'rocket|arugula', lettuce: 'lettuce|little gem|romaine|cos lettuce|iceberg', tomato: 'tomato|vine tomato|salad tomato|plum tomato', 'cherry-tomato': 'cherry tomato|baby plum tomato',
  pepper: 'pepper|bell pepper|red pepper|green pepper|yellow pepper|orange pepper|romano pepper|capsicum', courgette: 'courgette|zucchini', aubergine: 'aubergine|eggplant', okra: 'okra|bhindi|ladies finger', mushroom: 'mushroom|chestnut mushroom|button mushroom|shiitake|shiitake mushroom',
  'corn-cob': 'corn on the cob|corn cob|cob of corn', mangetout: 'mangetout|sugar snap pea|sugar snap|snow pea', 'green-beans': 'green bean|fine bean|french bean|runner bean', 'pak-choi': 'pak choi|bok choy|pak choy',
  celery: 'celery|celery stick|celery stalk|stick celery|stick of celery|sticks of celery', carrot: 'carrot', beetroot: 'beetroot', chilli: 'chilli|chili|red chilli|green chilli|fresh chilli|bird\'s eye chilli|jalapeno chilli', coriander: 'coriander|fresh coriander|cilantro|coriander leaf|coriander leaves',
  parsley: 'parsley|flat-leaf parsley|flat leaf parsley|curly parsley', basil: 'basil|basil leaf|basil leaves|thai basil', mint: 'mint|mint leaf|mint leaves', dill: 'dill', chives: 'chive|chives', thyme: 'thyme|thyme leaves|thyme sprig|sprig of thyme|sprigs of thyme', rosemary: 'rosemary|rosemary sprig',
  lemongrass: 'lemongrass|lemon grass', lemon: 'lemon|lemon juice|lemon zest', lime: 'lime|lime juice|lime zest', orange: 'orange|orange juice|orange zest', apple: 'apple|bramley apple|eating apple', pomegranate: 'pomegranate|pomegranate seeds',
  'chicken-breast': 'chicken breast|chicken breast fillet|chicken fillet|chicken|diced chicken|cooked chicken|chicken pieces|chicken mini fillet|turkey breast', 'chicken-thigh': 'chicken thigh|chicken thigh fillet|boneless chicken thigh|skinless boneless chicken thigh|boneless skinless chicken thigh|skinless chicken thigh',
  'chicken-thigh-bone': 'bone-in chicken thigh|chicken thighs, bone in|skin-on chicken thigh', 'chicken-drumstick': 'chicken drumstick|chicken leg|drumstick|chicken wing', 'whole-chicken': 'whole chicken|roasting chicken',
  'chicken-mince': 'chicken mince|minced chicken|ground chicken|turkey mince|minced turkey|ground turkey', 'beef-mince': 'beef mince|minced beef|ground beef|mince|lean mince|steak mince', 'stewing-beef': 'stewing beef|diced beef|braising steak|stewing steak|casserole steak|beef brisket|beef shin|beef joint|chuck steak|beef chuck|beef short rib|beef', 'beef-steak': 'steak|rump steak|sirloin steak|sirloin|ribeye|ribeye steak|fillet steak|beef steak|flank steak|bavette|minute steak', 'beef-strips': 'beef strips|stir-fry beef|beef stir-fry strips',
  'lamb-mince': 'lamb mince|minced lamb|ground lamb', 'lamb-diced': 'diced lamb|lamb|lamb neck|stewing lamb|lamb leg steak|mutton', 'lamb-shoulder': 'lamb shoulder|shoulder of lamb|leg of lamb|lamb leg', 'lamb-chop': 'lamb chop|lamb cutlet', 'lamb-shank': 'lamb shank',
  'beef-sausage': 'beef sausage|halal sausage', merguez: 'merguez|merguez sausage', 'turkey-rashers': 'turkey rasher|turkey bacon|beef bacon|halal bacon', 'beef-pepperoni': 'beef pepperoni|halal pepperoni',
  salmon: 'salmon|salmon fillet', 'white-fish': 'white fish|cod|cod fillet|haddock|haddock fillet|pollock|hake|coley|basa|tilapia|fish fillet|fish', 'smoked-haddock': 'smoked haddock', 'sea-bass': 'sea bass|sea bream|bream|bass fillet', trout: 'trout', prawn: 'prawn|king prawn|raw prawn|cooked prawn|tiger prawn|shrimp', 'tuna-steak': 'tuna steak', 'tuna-tin': 'tuna|tinned tuna|canned tuna|tuna chunks|tuna in oil|tuna in spring water', sardines: 'sardine', 'smoked-salmon': 'smoked salmon', 'smoked-mackerel': 'smoked mackerel|mackerel',
  egg: 'egg|egg yolk|egg white|beaten egg', milk: 'milk|semi-skimmed milk|whole milk|skimmed milk|buttermilk', butter: 'butter|unsalted butter|salted butter|ghee', cheddar: 'cheddar|mature cheddar|cheese|grated cheese|gruyere|gruyère|red leicester|double gloucester|monterey jack|gouda', mozzarella: 'mozzarella|mozzarella ball|ball mozzarella|burrata', parmesan: 'parmesan|parmigiano|pecorino|grana padano|hard cheese',
  feta: 'feta|feta cheese|greek salad cheese', halloumi: 'halloumi', paneer: 'paneer', 'goats-cheese': "goat's cheese|goats cheese|goats' cheese", 'cream-cheese': 'cream cheese|soft cheese|mascarpone|philadelphia', ricotta: 'ricotta|cottage cheese', 'double-cream': 'double cream|single cream|whipping cream|heavy cream|cream', 'creme-fraiche': 'creme fraiche|crème fraîche|crème fraiche', 'soured-cream': 'soured cream|sour cream', yoghurt: 'yoghurt|yogurt|greek yoghurt|greek yogurt|natural yoghurt|natural yogurt|plain yoghurt|plain yogurt',
  tofu: 'tofu|firm tofu|extra-firm tofu', 'puff-pastry': 'puff pastry', shortcrust: 'shortcrust|shortcrust pastry|pie crust', filo: 'filo|filo pastry|phyllo', bread: 'bread|crusty bread|sourdough|white bread|slice bread|slices bread|toast', baguette: 'baguette|ciabatta|french stick', 'burger-bun': 'burger bun|brioche bun|bun', 'sub-roll': 'hot dog roll|bread roll|soft roll|white roll', tortilla: 'tortilla|flour tortilla|tortilla wrap|wrap', 'corn-tortilla': 'corn tortilla', pitta: 'pitta|pita|pitta bread|pita bread', naan: 'naan|naan bread|nan bread', flatbread: 'flatbread', chapati: 'chapati|chapatti|roti|paratha|sabaayad', breadcrumbs: 'breadcrumb|panko|panko breadcrumb', 'tortilla-chips': 'tortilla chip|nacho',
  'chopped-tomatoes': 'chopped tomato|tinned tomato|canned tomato|tin tomato|tin of tomato|plum tomatoes in juice|tin plum tomato|crushed tomato|diced tomato', passata: 'passata|tomato sauce|sieved tomato', 'tomato-puree': 'tomato puree|tomato purée|tomato paste', 'coconut-milk': 'coconut milk|coconut cream', chickpeas: 'chickpea|garbanzo', 'butter-beans': 'butter bean', cannellini: 'cannellini|cannellini bean|white bean|haricot bean', 'kidney-beans': 'kidney bean', 'black-beans': 'black bean', 'black-eyed-beans': 'black-eyed bean|black eyed bean|black-eyed pea|black eyed pea|black eye bean|black eye pea', 'broad-beans-tin': 'tinned broad bean|fava bean|ful medames|foul medames|ful|foul', 'refried-beans': 'refried bean', sweetcorn: 'sweetcorn|corn|corn kernel|sweet corn', jalapenos: 'jalapeno|jalapeño', olives: 'olive|black olive|green olive|kalamata olive', 'sun-dried-tomatoes': 'sun-dried tomato|sundried tomato|sun dried tomato', 'roasted-peppers': 'roasted red pepper|roasted pepper|jarred pepper', gherkins: 'gherkin|pickle|cornichon', capers: 'caper', pesto: 'pesto|basil pesto|green pesto',
  'thai-green-paste': 'thai green curry paste|green curry paste', 'thai-red-paste': 'thai red curry paste|red curry paste', 'tikka-paste': 'tikka paste|curry paste|tikka masala paste|madras paste|balti paste|korma paste', harissa: 'harissa', 'mango-chutney': 'mango chutney|chutney',
  spaghetti: 'spaghetti|pasta|bucatini', penne: 'penne|fusilli|rigatoni|pasta shape|pasta shapes|conchiglie', macaroni: 'macaroni', tagliatelle: 'tagliatelle|pappardelle|fettuccine', lasagne: 'lasagne|lasagna|lasagne sheet', rice: 'rice|basmati|basmati rice|long-grain rice|long grain rice|jasmine rice|white rice|brown rice|pilau rice', 'risotto-rice': 'risotto rice|arborio|arborio rice|carnaroli|paella rice', couscous: 'couscous|giant couscous', bulgur: 'bulgur|bulgar wheat|bulgur wheat', 'red-lentils': 'red lentil|split red lentil', 'green-lentils': 'green lentil|brown lentil|puy lentil|dried lentil|lentil', 'egg-noodles': 'egg noodle|noodle|medium noodle', 'rice-noodles': 'rice noodle|flat rice noodle|pad thai noodle', vermicelli: 'vermicelli|rice vermicelli', udon: 'udon|udon noodle',
  flour: 'flour|plain flour|all-purpose flour|plain white flour', 'self-raising-flour': 'self-raising flour|self raising flour|self-rising flour', cornflour: 'cornflour|corn flour|cornstarch|corn starch', yeast: 'yeast|dried yeast|fast-action yeast', sugar: 'sugar|caster sugar|granulated sugar|golden caster sugar|white sugar', 'brown-sugar': 'brown sugar|soft brown sugar|light brown sugar|dark brown sugar|muscovado sugar|palm sugar', honey: 'honey|clear honey|runny honey', almonds: 'almond|flaked almond|ground almond', cashews: 'cashew|cashew nut', peanuts: 'peanut|roasted peanut', walnuts: 'walnut', sultanas: 'sultana|raisin|currant', 'dried-apricots': 'apricot|dried apricot',
  'veg-stock': 'vegetable stock|veg stock|vegetable stock cube|vegetable broth|stock|stock cube|hot stock', 'chicken-stock': 'chicken stock|chicken stock cube|chicken broth|chicken bouillon', 'beef-stock': 'beef stock|beef stock cube|beef broth|lamb stock', gravy: 'gravy|gravy granule', oil: 'oil|vegetable oil|sunflower oil|rapeseed oil|groundnut oil|olive oil spray|cooking oil|cooking spray|canola oil', 'olive-oil': 'olive oil|extra-virgin olive oil|extra virgin olive oil', 'sesame-oil': 'sesame oil|toasted sesame oil', 'soy-sauce': 'soy sauce|light soy sauce|soya sauce', 'dark-soy': 'dark soy sauce|dark soy', 'fish-sauce': 'fish sauce|nam pla', 'mushroom-sauce': 'oyster sauce|vegetarian oyster sauce', 'cider-vinegar': 'vinegar|cider vinegar|white wine vinegar|red wine vinegar|sherry vinegar|malt vinegar|balsamic vinegar|white vinegar', 'rice-vinegar': 'rice vinegar|rice wine vinegar', ketchup: 'ketchup|tomato ketchup', 'wholegrain-mustard': 'mustard|dijon mustard|wholegrain mustard|english mustard', worcestershire: 'worcestershire sauce|worcester sauce', anchovy: 'anchovy|anchovies|anchovy fillet', miso: 'miso|miso paste|white miso', gochujang: 'gochujang', tamarind: 'tamarind|tamarind paste',
  cumin: 'cumin|ground cumin', 'cumin-seeds': 'cumin seed', 'ground-coriander': 'ground coriander|coriander powder|coriander seed', turmeric: 'turmeric|ground turmeric', paprika: 'paprika|sweet paprika', 'smoked-paprika': 'smoked paprika', 'chilli-flakes': 'chilli flake|chili flake|red pepper flake|crushed chilli|dried chilli flake', 'chilli-powder': 'chilli powder|chili powder|mild chilli powder|hot chilli powder|cayenne|cayenne pepper|kashmiri chilli powder', 'garam-masala': 'garam masala', xawaash: 'xawaash|xawash|hawaash|hawash|somali spice mix', 'curry-powder': 'curry powder|medium curry powder|madras curry powder', cinnamon: 'cinnamon|ground cinnamon|cinnamon stick', cardamom: 'cardamom|cardamom pod', 'bay-leaf': 'bay leaf|bay leaves|bay', oregano: 'oregano|dried oregano', 'dried-thyme': 'dried thyme', 'mixed-herbs': 'mixed herbs|italian seasoning|dried herbs|herbes de provence', 'garlic-granules': 'garlic granules|garlic powder|onion powder|garlic salt', nutmeg: 'nutmeg', allspice: 'allspice', peas: 'pea|frozen pea|garden pea|petits pois', 'oven-chips': 'chips|oven chips|fries',
}

const clean = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
const singular = (w: string) => (/(ss|us|is|couscous|hummus|asparagus|molasses|swiss)$/.test(w) ? w : w.replace(/(tomato|potato|mango|chilli|chili)es$/, '$1').replace(/ies$/, 'y').replace(/(leaf|loaf)s$|leaves$/, (m) => (m === 'leaves' ? 'leaf' : m.slice(0, -1))).replace(/(ch|sh|x)es$/, '$1').replace(/s$/, ''))
const stem = (s: string) => clean(s).split(/[^a-z0-9'-]+/).filter(Boolean).map(singular).join(' ')

/** Builds the word list once, longest names first so "spring onion" wins over "onion". */
export function wordList(all: Ingredient[]): [words: string, id: string][] {
  const m = new Map<string, string>()
  for (const i of all) for (const w of [i.one, i.many]) if (!m.has(stem(w))) m.set(stem(w), i.id)
  for (const [id, words] of Object.entries(WORDS)) for (const w of words.split('|')) m.set(stem(w), id)
  return [...m].sort((a, b) => b[0].length - a[0].length)
}

/** Finds which ingredient somebody means by "2 large free-range eggs, beaten". */
export function matchName(text: string, words: [string, string][]): string | null {
  // Words after a comma or in brackets are usually about preparing it, so look before those first.
  for (const part of [text.replace(/\([^)]*\)/g, ' ').split(',')[0], text]) {
    const s = ` ${stem(part)} `
    for (const [w, id] of words) if (s.includes(` ${w} `)) return id
  }
  return null
}

const FRACTION: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875, '⅕': 0.2 }
const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)`
const WORD_NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, 'a few': 3, 'a couple of': 2 }
const toNum = (s: string) => { const m = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/); return m ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : Number(s) }

interface Read { n: number | null; unit: string; rest: string }

const UNIT = 'kilograms?|kilos?|kg|grams?|g|millilit(?:re|er)s?|ml|lit(?:re|er)s?|l|tablespoons?|tbsps?|tbs|teaspoons?|tsps?|ounces?|oz|fl\\.? ?oz|pounds?|lbs?|lb|pints?|cups?|tins?|cans?|cartons?|jars?|packs?|packets?|sachets?|pouches?|handfuls?|bunch(?:es)?|pinch(?:es)?|knobs?|sprigs?|slices?|rashers?|cloves?|sticks?|stalks?|heads?|balls?|blocks?|bags?|nests?|sheets?|thumbs?|pieces?|splash(?:es)?|drizzles?|dash(?:es)?|cubes?|cm'

function readAmount(raw: string): Read {
  let s = raw.replace(/[½⅓⅔¼¾⅛⅜⅝⅞⅕]/g, (c, at: number) => (/\d/.test(raw[at - 1] ?? '') ? ' ' : '') + `${FRACTION[c]}`)
  s = s.replace(/(\d+)\s+(0?\.\d+)/g, (_, a: string, b: string) => String(Number(a) + Number(b))).replace(/⁄/g, '/').trim()
  const word = s.match(/^(a couple of|a few|half an?|an?|one|two|three|four|five|six)\s+/i)
  if (word) s = `${WORD_NUMBERS[word[1].toLowerCase().replace(/^half an?$/, 'half')] ?? 1} ${s.slice(word[0].length)}`
  // "A small bunch of", "knob of" and "thumb-sized piece of" start with the unit.
  const bare = s.match(/^(small|large|big|good|generous)?\s*(bunch|handful|knob|pinch|splash|drizzle|dash|sprig|thumb|piece)(?:-sized?)?(?:\s+piece)?\s+(?:of\s+)?/i)
  if (bare) return { n: /small/i.test(bare[1] ?? '') ? 0.5 : 1, unit: bare[2].toLowerCase(), rest: s.slice(bare[0].length) }
  // "1 x 400g tin", "2 × 400g cans" and "1 (400g) tin" all mean a number of tins.
  const pack = s.match(new RegExp(`^(${NUM})(?:\\s*(?:x|×)\\s*\\(?|\\s*\\(|\\s+)\\s*(${NUM})\\s?-?(g|kg|ml|l|oz|ounces?)\\)?\\s*(${UNIT})\\b\\.?\\s*(?:of\\s+)?`, 'i'))
  if (pack) return { n: toNum(pack[1]) * toNum(pack[2]), unit: pack[3].toLowerCase(), rest: s.slice(pack[0].length) }
  const times = s.match(new RegExp(`^(${NUM})\\s*(?:x|×)\\s*(${NUM})\\s?(g|kg|ml|l)\\b\\s*`, 'i'))
  if (times) return { n: toNum(times[1]) * toNum(times[2]), unit: times[3].toLowerCase(), rest: s.slice(times[0].length) }
  const m = s.match(new RegExp(`^(${NUM})(?:\\s*(?:-|–|to|or)\\s*(${NUM}))?\\s*(?:(?:heaped|level|small|large|big|generous|good|rounded)\\s+)?(?:(${UNIT})\\b\\.?)?\\s*(?:\\/\\s*${NUM}[^\\s,]*(?:\\s+${NUM}\\s?oz)?(?:\\s+(?:oz|lb|fl oz|pints?))?)?\\s*(?:of\\s+)?`, 'i'))
  if (!m || !m[1]) return { n: null, unit: '', rest: s }
  const n = m[2] ? (toNum(m[1]) + toNum(m[2])) / 2 : toNum(m[1])
  // "2 large onions" isn't a unit, so give the size word back.
  const size = m[0].match(/\b(small|large|big)\b/i)
  return { n, unit: (m[3] ?? '').toLowerCase().replace(/\s|\./g, ''), rest: `${size && !m[3] ? `${size[1]} ` : ''}${s.slice(m[0].length)}` }
}

const ASSUMED = /^(?:(?:sea |table |flaky |fine |kosher )?salt|(?:freshly )?(?:ground )?(?:black |white )?pepper|water|boiling water|cold water|warm water|ice|seasoning)(?:$|,| to | and | for )/i

/** A plateful each of what fills a meal up, for "rice, to serve". */
const PLATE: Partial<Record<Carb, number>> = { rice: 75, pasta: 90, noodle: 65, grain: 65, potato: 200 }

/** Reads one ingredient the way a person would write it. Returns null for salt, pepper and water. */
export function readLine(text: string, find: Find, words: [string, string][], serves = 4): OwnLine | null {
  const raw = text.replace(/^[\s•*\-–—▢□·]+/, '').replace(/\s+/g, ' ').trim()
  if (!raw) return null
  const { n, unit, rest } = readAmount(raw)
  if (ASSUMED.test(clean(rest)) || /^salt (and|&) /i.test(clean(rest))) return null
  const comma = rest.indexOf(',')
  const label = (comma > 0 ? rest.slice(0, comma) : rest).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/^(?:of|the)\s+/i, '').trim() || raw
  const note = comma > 0 ? rest.slice(comma + 1).trim() : rest.match(/\(([^)]*)\)/)?.[1]
  const id = matchName(rest, words)
  const i = id ? find(id) : undefined
  const base = { text: raw, label, note: note || undefined }
  const count = n ?? 1
  const each = i?.each
  const grams = (g: number, as: 'g' | 'ml' = 'g'): OwnLine => ({ ...base, id: i?.id ?? ownId(label), as: i?.unit === 'ea' ? 'g' : i ? (i.unit as 'g' | 'ml') : as, qty: i?.unit === 'ea' ? g / (each ?? 100) : g })
  const spoon = (tsp: number, as: 'tsp' | 'tbsp'): OwnLine => {
    if (!i) return { ...base, id: ownId(label), qty: tsp * 5, as: 'ml' }
    const per = i.tsp ?? (i.unit === 'ea' ? 5 : 5)
    return { ...base, id: i.id, as: i.tsp ? as : i.unit === 'ea' ? 'g' : i.unit, qty: i.unit === 'ea' ? (tsp * per) / (each ?? 100) : tsp * per }
  }
  if (/^(kg|kilo|kilogram)/.test(unit)) return grams(count * 1000)
  if (/^(g|gram)s?$/.test(unit)) return grams(count)
  if (/^(l|litre|liter)s?$/.test(unit)) return stock(count * 1000) ?? grams(count * 1000, 'ml')
  if (/^(ml|millilit)/.test(unit)) return stock(count) ?? grams(count, 'ml')
  if (/^(oz|ounce)/.test(unit)) return grams(count * 28.35)
  if (/^(lb|pound)/.test(unit)) return grams(count * 453.6)
  if (/^floz/.test(unit)) return stock(count * 28.4) ?? grams(count * 28.4, 'ml')
  if (/^pint/.test(unit)) return stock(count * 568) ?? grams(count * 568, 'ml')
  if (/^(tbsp|tbs|tablespoon)/.test(unit)) return spoon(count * 3, 'tbsp')
  if (/^(tsp|teaspoon)/.test(unit)) return spoon(count, 'tsp')
  if (/^(pinch|dash)/.test(unit)) return spoon(count * 0.25, 'tsp')
  if (/^(splash|drizzle)/.test(unit)) return spoon(count * 3, 'tbsp')
  if (/^knob/.test(unit)) return grams(count * 15)
  if (/^cup/.test(unit)) return stock(count * 240) ?? grams(count * (i?.unit === 'ml' ? 240 : i?.tsp ? i.tsp * 48 : i?.unit === 'g' ? 180 : 150), i?.unit === 'ml' ? 'ml' : 'g')
  if (/^handful/.test(unit)) return grams(count * (i && ['coriander', 'parsley', 'basil', 'mint', 'dill', 'chives'].includes(i.id) ? 15 : 40))
  if (/^bunch/.test(unit)) return i?.id === 'spring-onion' ? { ...base, id: i.id, qty: count * 8, as: 'ea' } : grams(count * (i?.aisle === 'veg' && i.unit === 'g' && (i.packs[0]?.size ?? 99) <= 40 ? 30 : 200))
  if (/^(thumb|piece|cm)/.test(unit) && i?.id === 'ginger') return grams(unit === 'cm' ? count * 6 : 15)
  if (/^sprig/.test(unit)) return grams(count * 1.5)
  if (!i) return { ...base, id: ownId(label), qty: count, as: 'ea' }
  if (/^(tin|can|carton|jar|pack|packet|pouch|ball|block|bag|nest|sheet)/.test(unit)) {
    if (i.each && i.eachName) return { ...base, id: i.id, qty: i.unit === 'ea' ? count : count * i.each, as: /^(tin|can)/.test(unit) ? 'tin' : 'ea' }
    const p = i.packs[0]
    return { ...base, id: i.id, qty: count * (p?.size ?? 1), as: i.unit === 'ea' ? 'ea' : i.unit }
  }
  const plate = n === null && i.carb ? (i.unit === 'ea' ? Number(/\bserv/i.test(raw)) : PLATE[i.carb]) : 0
  if (plate) return { ...base, id: i.id, qty: serves * plate, as: i.unit }
  if (i.unit === 'ea') return { ...base, id: i.id, qty: count, as: 'ea' }
  if (i.each) return { ...base, id: i.id, qty: count * i.each, as: 'ea' }
  if (n === null) return { ...base, id: i.id, qty: i.tsp ? i.tsp : i.unit === 'ml' ? 15 : 20, as: i.tsp ? 'tsp' : i.unit }
  return { ...base, id: i.id, qty: count * (i.id === 'ginger' ? 15 : 100), as: i.unit }

  /** Stock comes as cubes, one for each half litre. */
  function stock(ml: number): OwnLine | null { return i && /-stock$/.test(i.id) ? { ...base, id: i.id, qty: ml / 500, as: 'ea', label: `${label}`, note: [base.note, `${Math.round(ml)}ml`].filter(Boolean).join(', ') } : null }
}

const slug = (s: string) => clean(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
/** Something we've no details for still goes on the list under its own name. */
export const ownId = (label: string) => `x-${slug(label) || 'item'}`

/** A stand-in for something we know nothing about beyond its name. */
export function unknownIngredient(id: string, label: string, unit: Ingredient['unit'] = 'ea'): Ingredient {
  return { id, one: label, many: label, aisle: 'other', unit, each: unit === 'ea' ? 0 : undefined, packs: [], n: { kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, fibre: 0 }, allergens: [], kind: 'plant', keeps: 0, staple: false, matched: false, rare: false, freezes: false, homemade: false }
}

/** Pork and alcohol, with what to use instead. An empty swap means it can simply be left out. */
export const SWITCHES: { test: RegExp; id: string | null; say: string }[] = [
  { test: /\b(?:smoked |streaky |back |unsmoked )*(?:bacon(?: lardons| rashers?)?|pancetta|lardons|speck|prosciutto|parma ham|serrano ham|ham|gammon)\b/gi, id: 'turkey-rashers', say: 'turkey rashers' },
  { test: /\b(?:cooking )?chorizo(?: sausages?)?\b/gi, id: 'merguez', say: 'merguez sausages' },
  { test: /\b(?:pork and beef mince|pork mince|minced pork|ground pork|sausage ?meat)\b/gi, id: 'beef-mince', say: 'beef mince' },
  { test: /\b(?:pork |cumberland |lincolnshire |italian )?sausages?\b(?<!beef sausages?|merguez sausages?|halal sausages?|chicken sausages?|vegetarian sausages?|veggie sausages?|vegan sausages?)/gi, id: 'beef-sausage', say: 'beef sausages' },
  { test: /\b(?:salami|(?<!beef |halal )pepperoni|nduja|'nduja)\b/gi, id: 'beef-pepperoni', say: 'beef pepperoni' },
  { test: /\bpork (?:shoulder|belly|joint|ribs?|loin joint)\b|\bpulled pork\b/gi, id: 'lamb-shoulder', say: 'lamb shoulder' },
  { test: /\bpork(?: (?:loins?|fillets?|tenderloins?|chops?|steaks?|escalopes?|strips))?\b/gi, id: 'chicken-thigh', say: 'chicken thighs' },
  { test: /\blard\b/gi, id: 'butter', say: 'butter' },
  { test: /\b(?:powdered |leaf |sheets? )?gelatine?\b/gi, id: null, say: 'agar-agar' },
  { test: /\b(?:dry |full-bodied |good )*red wine\b(?! vinegar)/gi, id: 'beef-stock', say: 'beef stock' },
  { test: /\b(?:dry |medium )*(?:white wine|vermouth|cooking wine)\b(?! vinegar)|\b(?:dry |medium )?sherry\b(?! vinegar)|\bmarsala\b|\bmadeira\b/gi, id: 'chicken-stock', say: 'chicken stock' },
  { test: /\b(?:shaoxing(?: rice)? wine|shaohsing(?: rice)? wine|chinese (?:rice|cooking) wine|rice wine(?! vinegar)|mirin|sake)\b/gi, id: 'rice-vinegar', say: 'rice vinegar' },
  // Methods often just say "add the wine".
  { test: /\bwine\b(?! vinegar| glass)/gi, id: 'chicken-stock', say: 'stock' },
  { test: /\b(?:beer|ale|stout|lager|guinness|dry cider|cider(?! vinegar))\b/gi, id: 'beef-stock', say: 'beef stock' },
  { test: /\b(?:brandy|cognac|rum|vodka|whisky|whiskey|bourbon|calvados|liqueur|tequila|port wine|ruby port)\b/gi, id: null, say: '' },
]

export const notHalal = (text: string) => SWITCHES.some((s) => { s.test.lastIndex = 0; return s.test.test(text) })

export interface Switched { recipe: OwnRecipe; changes: { from: string; to: string }[] }

/** Changes pork and alcohol to something halal, in the ingredients and in the method. */
export function makeHalal(r: OwnRecipe, find: Find): Switched {
  const changes: Switched['changes'] = []
  const swapText = (t: string) => SWITCHES.reduce((x, s) => x.replace(s.test, (m) => {
    // "Sausage pasta" becomes "beef sausage pasta", not "beef sausages pasta".
    const say = (/sausage$/i.test(m) ? s.say.replace(/sausages$/, 'sausage') : s.say) || 'stock'
    return /^[A-Z]/.test(m) ? say.charAt(0).toUpperCase() + say.slice(1) : say
  }), t)
  const lines: OwnLine[] = []
  for (const l of r.lines) {
    const hit = SWITCHES.find((s) => { s.test.lastIndex = 0; return s.test.test(l.text) })
    if (!hit) { lines.push(l); continue }
    const i = hit.id ? find(hit.id) : undefined
    const from = l.label
    if (!i) { changes.push({ from, to: hit.say || 'left out' }); if (hit.say) lines.push({ ...l, id: ownId(hit.say), label: hit.say, text: swapText(l.text) }); continue }
    const old = find(l.id)
    const weight = l.as === 'g' || l.as === 'ml' ? (old?.unit === 'ea' ? l.qty * (old.each ?? 100) : l.qty) : null
    let qty = l.qty
    let as: Line['as'] = l.as
    if (/-stock$/.test(i.id)) { qty = (weight ?? (l.as === 'tbsp' || l.as === 'tsp' ? 45 : 150)) / 500; as = 'ea' }
    else if (weight !== null) { qty = i.unit === 'ea' ? weight / (i.each ?? 100) : weight; as = 'g' }
    else if (i.id === 'rice-vinegar') { qty = (old && l.as !== 'ea' ? l.qty : 10) / 2; as = 'tsp' }
    else if (i.unit !== 'ea') { qty = l.qty * (i.each ?? 100); as = 'g' }
    lines.push({ ...l, id: i.id, qty, as, label: hit.say, text: swapText(l.text) })
    changes.push({ from, to: hit.say })
  }
  return { recipe: { ...r, title: titleCase(swapText(r.title)), blurb: r.blurb && swapText(r.blurb), lines, steps: r.steps.map(swapText) }, changes }
}

/** What it's mostly made of, from the ingredients. */
export function guessMain(lines: OwnLine[], find: Find): Main {
  const kinds = lines.map((l) => find(l.id)).filter((i): i is Ingredient => !!i && !/-stock$|fish-sauce|worcestershire|anchovy|paste|gravy/.test(i.id))
  const has = (k: Ingredient['kind']) => kinds.some((i) => i.kind === k)
  if (has('beef')) return 'beef'
  if (has('lamb')) return 'lamb'
  if (has('poultry')) return 'chicken'
  if (has('fish')) return 'fish'
  if (has('shell')) return 'seafood'
  if (kinds.some((i) => i.id === 'tofu')) return 'tofu'
  if (kinds.some((i) => ['chickpeas', 'butter-beans', 'cannellini', 'kidney-beans', 'black-beans', 'red-lentils', 'green-lentils', 'lentils-tin', 'cooked-lentils', 'refried-beans'].includes(i.id))) return 'beans'
  if (kinds.some((i) => ['cheddar', 'halloumi', 'paneer', 'feta', 'mozzarella', 'goats-cheese', 'ricotta'].includes(i.id))) return 'cheese'
  if (has('egg')) return 'eggs'
  return 'veg'
}

export function guessForm(title: string): Form {
  const t = title.toLowerCase()
  const found = ([['curry', /curry|masala|korma|tikka|dhal|dal|balti|madras|jalfrezi|karahi|bhuna/], ['stir-fry', /stir.?fry|chow mein/], ['noodles', /noodle|ramen|pho|pad thai|laksa/], ['pasta', /pasta|spaghetti|lasagn|carbonara|bolognese|macaroni|penne|linguine|tagliatelle|gnocchi/], ['rice', /rice|risotto|paella|biryani|pilaf|pilau/], ['soup', /soup|chowder|broth/], ['stew', /stew|casserole|tagine|chilli|goulash|hotpot/], ['pie', /\bpie\b|quiche|tart/], ['traybake', /traybake|tray bake|sheet pan/], ['roast', /roast/], ['burger', /burger/], ['wrap', /wrap|taco|burrito|fajita|kebab|gyros|quesadilla/], ['pizza', /pizza/], ['salad', /salad/], ['bake', /bake|gratin|enchilada/], ['bowl', /bowl/], ['grill', /grill|bbq|barbecue|skewer|kofta/]] as [Form, RegExp][]).find(([, r]) => r.test(t))
  return found ? found[0] : 'pan'
}

/** Turns pasted text into a recipe as best it can. */
export function readText(text: string, find: Find, words: [string, string][]): OwnRecipe {
  const rows = text.replace(/\r/g, '').split('\n').map((r) => r.trim())
  const head = (re: RegExp) => rows.findIndex((r) => re.test(r.replace(/[:*#_]/g, '').trim()))
  const iAt = head(/^(?:for the )?ingredients?(?: list)?$/i)
  const mAt = head(/^(method|instructions?|directions?|preparation|steps?|how to make(?: it)?|what to do)$/i)
  const firstAmount = rows.findIndex((r) => /^[\s•*\-–]*[\d½¼¾⅓⅔]/.test(r) && matchName(r, words))
  const title = rows.find((r, n) => r && n !== iAt && n !== mAt)?.replace(/^[#*\s]+|[*\s]+$/g, '') ?? ''
  const from = iAt >= 0 ? iAt + 1 : firstAmount
  const to = mAt > from ? mAt : rows.findIndex((r, n) => n > from && r.split(' ').length > 14)
  const ing = from >= 0 ? rows.slice(from, to > 0 ? to : rows.length) : []
  const rest = to > 0 ? rows.slice(mAt > from ? to + 1 : to) : []
  const steps = splitSteps(rest)
  return build({ title, ingredients: ing.filter((r) => r && !/:$/.test(r)), steps, serves: Number(text.match(/(?:serves|servings|for|feeds)\s*:?\s*(\d+)/i)?.[1]) || 4, mins: readMins(text) }, find, words)
}

const splitSteps = (rows: string[]) => rows.map((r) => r.replace(/^(?:step\s*)?\d+[.):]?\s+|^step \d+:?$/i, '').replace(/^[•*\-–]\s*/, '').trim()).filter((r) => r.length > 3)

function readMins(text: string): number {
  const time = (re: RegExp) => { const m = text.match(re); if (!m) return 0; const h = Number(m[1]?.match(/(\d+)\s*h/i)?.[1] ?? 0); const n = Number(m[1]?.match(/(\d+)\s*m/i)?.[1] ?? 0); return h * 60 + n }
  const span = String.raw`\s*(?:time)?\s*:?\s*((?:\d+\s*h(?:ou)?rs?)?\s*(?:and\s*)?(?:\d+\s*m(?:in(?:ute)?s?)?)?)`
  return time(new RegExp(`total${span}`, 'i')) || time(new RegExp(`prep(?:aration)?${span}`, 'i')) + time(new RegExp(`cook(?:ing)?${span}`, 'i'))
}

export interface Found { title: string; ingredients: string[]; steps: string[]; serves?: number; mins?: number; image?: string; source?: string; blurb?: string; cuisine?: string }

/** Puts a recipe together from a page, pasted text or a form. */
export function build(f: Found, find: Find, words: [string, string][]): OwnRecipe {
  const serves = Math.min(24, Math.max(1, f.serves ?? 4))
  const lines = f.ingredients.map((t) => readLine(t, find, words, serves)).filter((l): l is OwnLine => !!l)
  return {
    title: titleCase(f.title.replace(/\s+recipe$/i, '').slice(0, 120)), serves, mins: Math.min(1440, f.mins || 45), cuisine: f.cuisine || 'Our Own', main: guessMain(lines, find), form: guessForm(f.title), spice: 0, tags: [],
    lines, steps: f.steps, image: f.image, source: f.source, blurb: f.blurb,
  }
}

/** The saved form made into the same shape as a built-in dinner. */
export function toRecipe(id: string, o: OwnRecipe): Recipe {
  return {
    id, title: titleCase(o.title), cuisine: titleCase(o.cuisine), main: o.main, form: o.form, mins: o.mins, active: o.active ?? o.mins, kit: ['hob'], tags: o.tags, spice: o.spice,
    blurb: o.blurb ?? '', serves: o.serves, own: true, image: o.image, source: o.source,
    lines: join(o.lines), steps: o.steps.map((text) => ({ text })),
  }
}

/** The same thing listed twice, for a sauce and a filling say, is one line to buy. */
function join(lines: OwnLine[]): Line[] {
  const out: Line[] = []
  for (const l of lines) {
    const same = out.find((x) => x.id === l.id && x.as === l.as)
    if (same) same.qty += l.qty
    else out.push({ id: l.id, qty: l.qty, as: l.as, note: l.note, label: l.label })
  }
  return out
}

const TIME = /(\d+(?:\.\d+)?|½|an?|one|two|three|half an)(?:\s*(?:-|–|to)\s*(\d+))?\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/gi

/** Finds the times in a plain step, so they can be timers too. */
export function plainStep(text: string): Part[] {
  const parts: Part[] = []
  let at = 0
  for (const m of text.matchAll(TIME)) {
    const n = /^\d/.test(m[1]) ? Number(m[1]) : ({ '½': 0.5, a: 1, an: 1, one: 1, two: 2, three: 3, 'half an': 0.5 } as Record<string, number>)[m[1].toLowerCase()] ?? 1
    const secs = n * (/^h/i.test(m[3]) ? 3600 : /^m/i.test(m[3]) ? 60 : 1)
    if (secs < 10) continue
    if (m.index > at) parts.push({ t: 'text', v: text.slice(at, m.index) })
    parts.push({ t: 'timer', secs, label: m[0] })
    at = m.index + m[0].length
  }
  if (at < text.length) parts.push({ t: 'text', v: text.slice(at) })
  return parts
}
