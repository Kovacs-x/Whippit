import BRANDS from '../data/brands.json' with { type: 'json' }
import type { Ingredient } from './types.ts'
import { weight } from './format.ts'
import { plain, stem, type ShopItem } from './items.ts'
import { sizeOf } from './size.ts'

/**
 * What it says on the packet, where that isn't the recipe's own word for it.
 * First choice first, with a "~" before what will only do if there's nothing better.
 * After a "!", words that mean it's something else. "Broad beans in water" has to say so: without it they're frozen.
 */
const LOOK: Record<string, string> = {
  asparagus: 'asparagus spears, asparagus tips, asparagus',
  hummus: 'houmous, hummus', penne: 'penne pasta, penne', couscous: 'couscous ! israeli giant pearl pasta vegetable', cucumber: 'cucumber, whole cucumber ! baby mini pickled',
  'green-beans': 'green beans, fine green beans, fine beans ! whole cut sliced',
  orzo: 'orzo', banana: 'bananas, banana ! chips shallots dried mini snack foam blossom ketchup puree', okra: 'okra ! sauce pickled',
  chapati: 'chapattis, plain chapattis, chapatis, chapatti, chapati, plain parathas, parathas, paratha, flame baked roti, roti ! mix kit flour methi masala tikka madras korma',
  'black-eyed-beans': 'black eyed beans, black eye beans, black eyed peas ! dried foods', 'broad-beans-tin': 'broad beans in water',
  'red-lentils': 'red split lentils, red lentils',
  spinach: 'spinach, babyleaf spinach ! ricotta creamed',
  honey: 'clear honey, honey, runny honey, set honey', avocado: 'avocados, hass avocados',
  apple: 'apples, gala apples, royal gala apples, braeburn apples, cox apples, granny smith apples, apple ! juice cider sauce pie toffee',
  cheddar: 'mature cheddar, cheddar ! mini minis snack biscuits crackers',
  orange: 'oranges, unwaxed oranges, navel oranges, orange ! juice squash chocolate',
  lemon: 'lemons, unwaxed lemons, lemon ! juice squash curd',
  shallot: 'shallots, echalion shallots, banana shallots ! crispy fried',
  cauliflower: 'cauliflower ! cheese broccoli',
  macaroni: 'macaroni ! cheese',
  egg: 'free range eggs, eggs, egg ! scotch noodles mayonnaise chocolate',
  'bean-sprouts': 'beansprouts, bean sprouts', 'spring-onion': 'spring onions, salad onions, spring onion',
  onion: 'brown onion, onion ! spring salad pickled crispy', garlic: 'garlic bulb, garlic', ginger: 'root ginger, fresh ginger, ginger ! ground beer tea', celery: 'celery', 'new-potato': 'new potatoes, baby potatoes ! tin', potato: 'white potatoes, maris piper potatoes, potatoes, king edward potatoes, rooster potatoes ! sweet new salad baby water',
  broccoli: 'broccoli ! tenderstem stem cauliflower', longstem: 'tenderstem broccoli, long stem broccoli, tenderstem ! butter stir', cabbage: 'savoy cabbage, sweetheart cabbage, pointed cabbage, green cabbage, spring greens', 'red-cabbage': 'red cabbage ! pickled',
  'salad-leaves': 'mixed leaf salad, leaf salad, salad leaves, mixed salad, mixed leaves', lettuce: 'little gem, little gem lettuce, gem lettuce, romaine lettuce, lettuce', 'corn-cob': 'corn on the cob, corn cobs, cobettes', mangetout: 'mangetout, sugar snap peas', 'pak-choi': 'pak choi, pak choy, bok choi',
  fennel: 'fennel ! seeds tea', beetroot: 'cooked beetroot, beetroot ! pickled crinkle', pepper: 'mixed peppers, red peppers, peppers ! black white ground cracked stuffed', chilli: 'red chillies, fresh chillies, chillies, finger chillies', lemongrass: 'lemongrass, lemon grass', pomegranate: 'pomegranate seeds, pomegranate ! juice molasses',
  coriander: 'coriander ! ground seeds dried', parsley: 'flat leaf parsley, parsley ! dried', basil: 'basil ! dried pesto', mint: 'mint ! dried sauce tea chocolate gum', dill: 'dill ! dried', chives: 'chives ! dried', thyme: 'thyme ! dried', rosemary: 'rosemary ! dried', 'cherry-tomato': 'cherry tomatoes, baby plum tomatoes, cherry vine tomatoes', tomato: 'salad tomatoes, vine tomatoes, tomatoes, round tomatoes ! cherry plum chopped dried ketchup soup puree sauce', mushroom: 'closed cup mushrooms, chestnut mushrooms, closed cup white mushrooms, mushrooms, button mushrooms, closed cup chestnut mushrooms, closed cup mushrooms vitamin d', portobello: 'portobello mushrooms, flat mushrooms', squash: 'butternut squash',
  'chicken-breast': 'chicken breast fillets, chicken breasts ! cooked wafer sliced roast', 'chicken-thigh': 'chicken thigh fillets, boneless chicken thighs', 'chicken-thigh-bone': 'chicken thighs ! fillets boneless', 'whole-chicken': 'whole chicken ! cooked', 'beef-mince': 'beef mince, minced beef, beef steak mince, steak mince', 'lamb-mince': 'lamb mince, minced lamb', 'beef-strips': 'beef stir fry strips, beef stir fry, beef strips, steak strips', 'stewing-beef': 'diced beef, stewing beef, braising steak, casserole steak, beef braising steak, beef stewing steak, beef casserole steak', 'beef-steak': 'rump steak, sirloin steak, beef rump steak, beef sirloin steak', 'lamb-shoulder': 'lamb shoulder', 'beef-sausage': 'beef sausages ! lorne', merguez: 'merguez', 'turkey-rashers': 'turkey rashers', 'beef-pepperoni': 'beef pepperoni, halal pepperoni', 'lamb-chop': 'lamb chops, lamb cutlets', 'lamb-diced': 'diced lamb',
  salmon: 'salmon fillets', 'white-fish': 'white fish fillets, cod fillets, haddock fillets, pollock fillets, basa fillets ! breaded battered smoked', trout: 'trout fillets', prawn: 'raw king prawns, king prawns, raw prawns, raw peeled king prawns, peeled king prawns, raw jumbo king prawns, raw peeled jumbo king prawns ! cooked tempura breaded', 'fish-fingers': 'fish fingers',
  milk: 'semi skimmed milk, whole milk, milk ! coconut oat almond soya chocolate powder uht life evaporated condensed', butter: 'unsalted butter, salted butter, butter ! peanut garlic spreadable', parmesan: 'italian hard cheese, hard cheese, italian style hard cheese, parmigiano reggiano, grana padano, parmesan ! goats dried', 'goats-cheese': 'goats cheese', 'cream-cheese': 'soft cheese, cream cheese ! goats garlic', 'creme-fraiche': 'creme fraiche', yoghurt: 'greek style yogurt, greek yogurt, ~natural yogurt, greek style natural yogurt ! honey lemon lime vanilla strawberry raspberry blueberry cherry peach mango passion coconut fruit toffee granola', tofu: 'firm tofu, tofu, extra firm tofu, super firm tofu, organic tofu, naked organic extra firm tofu ! silken smoked', 'puff-pastry': 'puff pastry', shortcrust: 'shortcrust pastry', filo: 'filo pastry, filo',
  bread: 'crusty bread, sourdough, bloomer, sourdough bloomer, farmhouse loaf ! garlic', baguette: 'baguettes, baguette ! garlic', 'burger-bun': 'burger buns, brioche burger buns', 'sub-roll': 'sub rolls, hot dog rolls, finger rolls, white rolls', tortilla: 'tortilla wraps, plain wraps, white wraps, wraps', 'corn-tortilla': 'corn tortillas ! wheat chips', pitta: 'pitta breads, pitta', naan: 'naan breads, naan ! mini', breadcrumbs: 'panko breadcrumbs, panko, ~breadcrumbs ! golden', 'taco-shells': 'taco shells', 'tortilla-chips': 'tortilla chips',
  'tomato-puree': 'tomato puree ! garlic', 'lentils-tin': 'green lentils, lentils ! dried', jalapenos: 'sliced jalapenos, jalapenos', 'sun-dried-tomatoes': 'sun dried tomatoes, sundried tomatoes ! paste pesto', 'roasted-peppers': 'roasted red peppers, roasted peppers, chargrilled peppers', artichokes: 'artichoke hearts, artichokes', olives: 'black olives, pitted olives, olives', pesto: 'green pesto, basil pesto, pesto ! red',
  'vegan-thai-red-paste': 'vegan thai red curry paste, vegan red curry paste', 'vegan-thai-green-paste': 'vegan thai green curry paste, vegan green curry paste', 'thai-green-paste': 'thai green curry paste, green curry paste', 'thai-red-paste': 'thai red curry paste, red curry paste', 'massaman-paste': 'massaman curry paste, massaman paste', 'laksa-paste': 'laksa curry paste, laksa paste', 'tikka-paste': 'tikka curry paste, tikka paste, tikka masala paste, tikka masala curry paste', harissa: 'harissa paste, rose harissa, harissa', pineapple: 'pineapple chunks, pineapple slices, pineapple pieces, pineapple rings', 'tuna-tin': 'tuna chunks, tuna steak, tuna ! mayonnaise', sardines: 'sardines', anchovy: 'anchovy fillets, anchovies',
  lasagne: 'lasagne sheets, egg lasagne', cannelloni: 'cannelloni ! spinach beef', rice: 'basmati rice, white basmati rice, easy cook basmati rice ! microwave pouch pot', 'risotto-rice': 'risotto rice, arborio rice, arborio risotto rice, carnaroli risotto rice', bulgur: 'bulgur wheat, bulgur ! quinoa', polenta: 'polenta', 'cooked-lentils': 'puy lentils, ready to eat lentils, cooked lentils', 'split-peas': 'split peas', 'green-lentils': 'green lentils ! water', 'egg-noodles': 'egg noodles', 'rice-noodles': 'flat rice noodles, rice noodles, ribbon noodles', vermicelli: 'rice vermicelli, vermicelli rice noodles, vermicelli', udon: 'udon noodles, udon', soba: 'soba noodles, soba', 'glass-noodles': 'glass noodles, mung bean noodles, sweet potato noodles',
  yeast: 'fast action yeast, dried yeast, easy bake yeast, yeast ! extract', sugar: 'granulated sugar, caster sugar ! golden', 'brown-sugar': 'light brown sugar, light brown soft sugar, soft light brown sugar', cashews: 'cashew nuts, cashews', peanuts: 'roasted peanuts, salted peanuts, peanuts ! chocolate dry', almonds: 'flaked almonds, almonds', 'dried-apricots': 'dried apricots, soft apricots', 
  'veg-stock': 'vegetable stock cubes, vegetable stock pots, vegetable stock', 'chicken-stock': 'chicken stock cubes, chicken stock pots, chicken stock', 'beef-stock': 'beef stock cubes, beef stock pots, beef stock', oil: 'vegetable oil, sunflower oil, rapeseed oil', 'fish-sauce': 'fish sauce, nam pla fish sauce, nam pla', 'mushroom-sauce': 'vegetarian oyster sauce, vegetarian stir fry sauce, mushroom stir fry sauce', 'sweet-chilli': 'sweet chilli sauce, sweet chilli dipping sauce', sriracha: 'sriracha sauce, sriracha, sriracha chilli sauce, sriracha hot chilli sauce, sriracha hot sauce ! mayo honey', gochujang: 'gochujang paste, gochujang ! mayo', miso: 'miso paste, white miso, miso ! soup', 'rice-vinegar': 'rice vinegar, rice wine vinegar', worcestershire: 'worcestershire sauce, worcester sauce', 'pomegranate-molasses': 'pomegranate molasses', tamarind: 'tamarind paste, tamarind', tamari: 'tamari soy sauce, tamari', 'soy-sauce': 'light soy sauce, soy sauce ! dark', 'dark-soy': 'dark soy sauce', 'bbq-sauce': 'bbq sauce, barbecue sauce', mayonnaise: 'mayonnaise, mayo ! vegan', ketchup: 'tomato ketchup',
  cumin: 'ground cumin, cumin ! seeds', 'ground-coriander': 'ground coriander', turmeric: 'ground turmeric, turmeric', paprika: 'paprika ! smoked', 'chilli-flakes': 'chilli flakes, crushed chillies, crushed chilli ! chipotle ancho kashmiri aleppo urfa', 'chilli-powder': 'mild chilli powder, chilli powder', 'curry-powder': 'mild curry powder, curry powder', cinnamon: 'ground cinnamon, cinnamon ! sticks', cardamom: 'cardamom pods, green cardamom, cardamom ! ground', 'bay-leaf': 'bay leaves, bay leaf', 'star-anise': 'star anise', oregano: 'oregano', 'dried-thyme': 'dried thyme, thyme', 'mixed-herbs': 'mixed herbs', cajun: 'cajun seasoning, cajun spice', jerk: 'jerk seasoning', 'five-spice': 'five spice', 'ras-el-hanout': 'ras el hanout', allspice: 'allspice, all spice', nutmeg: 'nutmeg', 'fennel-seeds': 'fennel seeds', 'mustard-seeds': 'mustard seeds', 'garlic-granules': 'garlic granules, garlic powder', sumac: 'sumac', 'sichuan-pepper': 'sichuan pepper, szechuan pepper, sichuan peppercorns',
  peas: 'garden peas, petits pois, peas ! water mushy chick', edamame: 'edamame beans, soya beans, edamame, shelled edamame beans', 'broad-beans': 'broad beans', 'oven-chips': 'oven chips, straight cut chips, chunky chips',
  'gf-spaghetti': 'gluten free spaghetti, free from spaghetti', 'gf-penne': 'gluten free penne, free from penne, gluten free pasta', 'gf-flour': 'gluten free plain flour, gluten free flour, free from plain flour', 'gf-breadcrumbs': 'gluten free breadcrumbs', 'gf-wraps': 'gluten free wraps, free from wraps', 'gf-rolls': 'gluten free rolls, gluten free buns, free from rolls', 'gf-bread': 'gluten free bread, gluten free loaf, free from bread', 'gf-stock': 'gluten free vegetable stock cubes, gluten free stock cubes, gluten free stock',
  'oat-milk': 'oat milk, oat drink', 'soya-milk': 'soya milk, soya drink', 'soya-yoghurt': 'soya yogurt, soya alternative to yogurt, soya alternative to greek style yogurt', 'dairy-free-cream': 'dairy free cream, oat cream, soya cream, plant cream, alternative to cream', 'dairy-free-spread': 'dairy free spread, vegan spread, plant butter, vegan butter, sunflower spread', 'vegan-cheese': 'dairy free cheese, vegan cheese, free from cheese, vegan grated, dairy free grated', 'vegan-mayo': 'vegan mayo, vegan mayonnaise, egg free mayo',
}

/** Words on a packet that don't change what's in it. */
const SAME = new Set('fruit british english cornish scottish scotch welsh irish ireland icelandic northern uk spanish italian greek cypriot french dutch danish belgian turkish indian chinese japanese thai korean moroccan mexican canadian american norwegian zealand new jersey organic fresh freshly packed large small medium size sized sizes weight big jumbo mini baby loose bagged all rounder ripe ripened new season perfectly imperfect imperfectly wonky vine ready class pack packs twin value finest specially selected premium quality everyday essential essentials the best simply taste difference deluxe extra special free range barn lean fat less reduced low lower high no added very slightly full naturally salt salted unsalted lightly sea semi skimmed whole skinless boneless skin bone on and of a trimmed washed prepared cut sliced diced chopped grated crumbled shredded mild mature vintage strong smooth crunchy plain natural pure raw dried dry ground tinned tin can bag jar tub frozen sugar approx per kg g ml l litre pint pints ea each x style pdo traditional classic original authentic real tender succulent juicy fragrant punchy warm fruity zesty tangy earthy sweet supersweet golden fine coarse thick thin long short green red white black yellow brown coloured blanched pasteurised gluten vegetarian aberdeen angus wild farm farmed sustainable msc asc fairtrade responsibly sourced hand picked selection mixed multi multipack family single halal to eat cook cooking oven pitted stoned drained firm super fully block sheet sheets roll rolled folded fillet fillets pieces piece chunks strips halves leaf leaves bunch bunched pot potted growing living flat curly curled loch atlantic king queen pacific yellowfin skipjack pasta cheese steak steaks approximately freefrom under than'.split(' ').map((w) => stem(w)))
/** Fine for nuts and jars, but on fresh food they mean it's already cooked. */
const COOKED = new Set(['roasted', 'toasted', 'roast', 'chargrilled', 'grilled'].map((w) => stem(w)))
/** What things come in. */
const LIQUID = new Set('water juice brine oil sunflower olive spring vegetable extra virgin tomato rich natural own its salted'.split(' ').map((w) => stem(w)))
/** Imitations, which matter to someone after the real thing. */
const PRETEND = /\b(vegan|plant|plants|veggie|meatless|meat free|vegetarian|freefrom|quorn|linda mccartneys?|vivera|violife|sheese|beyond meat|this isnt|tofoo|cauldron|squeaky bean|naturli|heura|alpro|oatly|koko|no (?:beef|chicken|lamb|prawn|fish|cheese|pork))\b/

const words = (s: string) => plain(s).replace(/free from/g, 'freefrom').replace(/[!?.()]/g, ' ').split(/\s+/).filter(Boolean).map(stem)
interface Look {
  terms: string[]
  /** Each term as single words, ready to compare. */
  wants: string[][]
  /** What has to come after the "in". */
  within: string[][]
  /** Which of them are only second best. */
  less: boolean[]
  not: Set<string>
  /** Whether an imitation is what's wanted, as with oat milk. */
  pretend: boolean
}
const looks = new Map<string, Look>()
/** What to search a shop's products for. */
export function lookFor(i: Pick<Ingredient, 'id' | 'one' | 'many'>): Look {
  let l = looks.get(i.id)
  if (!l) {
    const [yes, no = ''] = (LOOK[i.id] ?? '').split('!')
    const said = yes.trim() ? yes.split(',').map((t) => t.trim()) : [...new Set([i.many, i.one].map((n) => n.replace(/^(halal|fresh|raw|dried|frozen) /, '').replace(/,.*$/, '')))]
    const terms = said.map((t) => t.replace('~', ''))
    looks.set(i.id, (l = { terms, wants: terms.map((t) => words(t.split(' in ')[0])), within: terms.map((t) => words(t.split(' in ')[1] ?? '')), less: said.map((t) => t.startsWith('~')), not: new Set(words(no)), pretend: terms.some((t) => PRETEND.test(` ${t}`) || /soya|oat/.test(t)) }))
  }
  return l
}

/** Where each of our aisles is likely to be in a shop's own list. */
const NEAR: Partial<Record<Ingredient['aisle'], string>> = { veg: 'v', meat: 'm', fish: 'f', dairy: 'd', chilled: 'rdcbz', bakery: 'b', tins: 'cswv', dry: 'cw', world: 'wsc', sauces: 'scw', spices: 's', baking: 'cn', frozen: 'z' }
const NEAR_ALSO: Record<string, string> = { garlic: 'vs', ginger: 'vs', chilli: 'vs', coriander: 'vs', parsley: 'vs', basil: 'vs', mint: 'vs', dill: 'vs', chives: 'vs', thyme: 'vs', rosemary: 'vs', lemongrass: 'vs', 'corn-tortilla': 'bw', breadcrumbs: 'bcs', 'taco-shells': 'bnw', 'tortilla-chips': 'n', kimchi: 'wvrsc', tahini: 'wscd', anchovy: 'cf', 'tuna-tin': 'cf', sardines: 'cf', jalapenos: 'wscv', 'fish-sauce': 'wscf', yeast: 'cb', 'gf-breadcrumbs': 'cb', 'beef-strips': 'mv', 'dairy-free-spread': 'dc' }
export const nearFor = (i: Pick<Ingredient, 'id' | 'aisle'>) => NEAR_ALSO[i.id] ?? NEAR[i.aisle] ?? ''

/** A name in two parts: "Chickpeas" and "in water". */
interface Name { all: Set<string>; head: string[]; tail: string[]; pretend: boolean }
const names = new Map<string, Name>()
function read(name: string): Name {
  let n = names.get(name)
  if (!n) {
    const low = plain(name).replace(/free from/g, 'freefrom')
    const at = low.search(/ (?:in|with|for|from|made) /)
    const head = words(at > 0 ? low.slice(0, at) : low), tail = at > 0 ? words(low.slice(at)).slice(1) : []
    names.set(name, (n = { all: new Set([...head, ...tail]), head, tail, pretend: PRETEND.test(low) }))
  }
  return n
}

type Wanted = Pick<Ingredient, 'id' | 'one' | 'many' | 'aisle'>
const ANIMAL = new Set<Ingredient['aisle']>(['meat', 'fish', 'dairy'])

/**
 * How far a product is from being the ingredient itself: under 1 is the plain
 * thing, under 2 has something extra about it, and more is something made with it.
 */
export function offBy(name: string, i: Wanted): number {
  const { wants, within, less, not, pretend } = lookFor(i)
  const n = read(name)
  for (const w of not) if (n.all.has(w)) return Infinity
  if (n.pretend && !pretend && ANIMAL.has(i.aisle)) return Infinity
  const raw = i.aisle === 'meat' || i.aisle === 'fish' || i.aisle === 'veg'
  const odd = (w: string) => !SAME.has(w) && !/^x?\d/.test(w) && (raw || !COOKED.has(w))
  let best = Infinity
  wants.forEach((want, k) => {
    if (!want.every((w) => n.head.includes(w)) || !within[k].every((w) => n.tail.includes(w))) return
    // "Fish sauce" isn't "fish in butter sauce", so the words have to run together.
    const at = n.head.findIndex((_, j) => want.every((w, m) => n.head[j + m] === w))
    let off = (at < 0 ? 1.5 : 0) + (less[k] ? 1 : 0)
    let same = 0
    n.head.forEach((w, j) => {
      if (want.includes(w)) return
      // The last word says what it is: rose harissa is harissa, but a harissa flatbread is a flatbread.
      if (odd(w)) off += at >= 0 && j > at ? 2 : 1
      else same++
    })
    for (const w of n.tail) if (odd(w) && !LIQUID.has(w)) off += 1
    best = Math.min(best, off + Math.min(0.9, k * 0.12 + same * 0.05))
  })
  return best
}

/** The products that could be this ingredient, the plainest first. */
export function itemsFor(list: ShopItem[], i: Wanted & Pick<Ingredient, 'unit'>, o: { halal?: boolean; most?: number } = {}): ShopItem[] {
  const near = nearFor(i)
  const hits: [number, number, ShopItem][] = []
  list.forEach((x, k) => {
    if (o.halal && x.avoid) return
    // Names from the shops have the brand in them. Ours have it separately.
    const off = x.deal ? plainEnough(x.name, i) ?? Infinity : offBy(x.name, i)
    // People scan the popular things most, and the lists come in that order.
    if (off < 2) hits.push([off + (asSold(x.name, i, 0) ? 0 : 1.2) + (near && !near.includes(x.aisle) ? 1.4 : 0) + (x.size || x.deal ? 0 : 0.3) - (x.deal ? 1 : 0) + Math.log10(1 + k / 60) * 0.5, k, x])
  })
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, o.most ?? 60).map((h) => h[2])
}

/** Whether a list shows a shop selling this. */
export const inRange = (list: ShopItem[], i: Wanted) => { const near = nearFor(i); return list.some((x) => { const off = offBy(x.name, i); return off < 1 || (off < 2 && (!near || near.includes(x.aisle))) }) }

/** Shops and their ranges, as they come out of plain(). "M&S" becomes "m s". */
const SHOPS = 'tesco,tescos,asda,sainsbury,sainsburys,by sainsburys,morrison,morrisons,aldi,lidl,waitrose,waitrose partners,waitrose and partners,m s,marks spencer,marks and spencer,co op,coop,iceland,ocado,finest,exceptional,extra special,the deli,the best,taste the difference,no1,no 1,savers,select farms,collection,duchy organic,so organic,essential,essentials,just essentials,just essentials by asda,smart price,market street,honest value,irresistible,exclusively at tesco,made without,cook with m s,our best ever'
let front: Set<string> | null = null
const bare = new Map<string, string>()
/** "Tesco Finest Basmati Rice" and "Tilda Basmati Rice" are both basmati rice, so shop and brand names come off the front. */
export function withoutBrand(name: string): string {
  const done = bare.get(name)
  if (done !== undefined) return done
  front ??= new Set([...SHOPS.split(','), ...BRANDS])
  let w = plain(name).trim().split(/\s+/)
  for (let again = true; again;) {
    again = false
    const the = w[0] === 'the' ? 1 : 0
    for (let n = Math.min(5, w.length - 1); n > 0 && !again; n--) if (front.has(w.slice(0, n).join(' ')) || (the && n > 1 && front.has(w.slice(1, n).join(' ')))) { w = w.slice(n); again = true }
  }
  const left = w.join(' ')
  bare.set(name, left)
  return left
}

/** What shops charge more for. It's the real thing, but not what it usually costs. */
const DEARER = /\b(?:pink lady|jazz|finest|exceptional|extra special|taste the difference|the best|no\.? ?1|specially selected|deluxe|duchy|organic)\b/i
/** Fish and meat that has to thaw first will do, but it's not what we'd choose. */
const FROZEN = /\bfrozen\b/i

/** For a price to be trusted: how close the name is, or null if it's something else. */
export function plainEnough(name: string, i: Wanted, brand = ''): number | null {
  // An imitation's brand can be the only thing that gives it away.
  const whole = brand ? `${brand} ${name}` : name
  if (read(whole).pretend && offBy(whole, i) === Infinity) return null
  const thaw = (i.aisle === 'meat' || i.aisle === 'fish') && i.id !== 'prawn' && FROZEN.test(whole)
  const off = Math.min(offBy(withoutBrand(name), i), offBy(name, i)) + (thaw || (DEARER.test(whole) && !lookFor(i).terms.some((t) => DEARER.test(t))) ? 1 : 0)
  return off < 1.95 ? off : null
}

const TINNED = /\b(?:tinned|canned)\b|\bin (?:\w+ ){0,2}(?:water|brine|oil|juice|vinegar|syrup|sauce)\b/i
const KEPT = /\b(?:frozen|dried|cooked|cheese|pasta|rolls?)\b/i
/** They only make spices and jars, so their coriander isn't the fresh kind. */
const SPICERS = /\b(?:rajah|east end|trs|natco|schwartz|bart|heera|fudco|ktc|laila|dunns river|island sun)\b/i
const CUT = /\b(?:sliced|slices|diced|chopped|crushed|cubed|shredded|grated|mashed|florets|chunks|batons|wedges|spirali[sz]ed)\b/i
const DRESSED = /\b(?:breaded|battered|crumbed|coated|crispy|southern fried|buttermilk|marinated|glazed|sticky|infused|stuffed|minted|peppered|poached|rotisserie|roast|cajun|teriyaki|jerk|tikka|tandoori|korma|satay|piri|peri|bbq|barbecue|chilli|garlic|honey|sauce|style|flavour\w*)\b/i
/**
 * Whether its price can stand for the plain thing. Fresh veg isn't the same buy frozen or tinned, ready cut
 * where we count it whole, or as an "orange" made of chocolate. Meat and fish can't come dressed up.
 */
export function asSold(name: string, i: Wanted & Pick<Ingredient, 'unit'>, off: number): boolean {
  const is = (r: RegExp) => r.test(name) && !lookFor(i).terms.some((t) => r.test(t))
  if (i.aisle === 'veg') return off < 1 && !is(KEPT) && !is(TINNED) && !SPICERS.test(name) && !(i.unit === 'ea' && is(CUT))
  return (i.aisle !== 'meat' && i.aisle !== 'fish') || !(is(DRESSED) || is(TINNED))
}

/** What to type into a shop's search for this, first choice first. */
export const queriesFor = (i: Pick<Ingredient, 'id' | 'one' | 'many'>) => lookFor(i).terms.slice(0, 3)
/** Words that find it at more shops at once. */
const EVERYWHERE: Record<string, string[]> = { yoghurt: ['greek style yogurt', 'natural yogurt'], bread: ['bloomer', 'crusty bread'], garlic: ['garlic', 'garlic bulb'], ginger: ['ginger', 'root ginger'], mushroom: ['closed cup mushrooms', 'mushrooms'], 'new-potato': ['baby potatoes', 'new potatoes'], pepper: ['mixed peppers', 'peppers'] }
/** The same for a search of every shop together: what to ask, and what to ask the shops that had nothing. */
export const wordsFor = (i: Pick<Ingredient, 'id' | 'one' | 'many'>) => EVERYWHERE[i.id] ?? lookFor(i).terms.slice(0, 2)

const WHOLE = /^(?:bulb|head|loaf|bunch|piece)$/
/** A pack's size in the ingredient's own unit, or null when it can't be worked out. */
export function itemSize(i: Pick<Ingredient, 'one' | 'many' | 'unit' | 'each' | 'packs' | 'aisle'>, size: string, name: string): { size: number; label: string } | null {
  const s = sizeOf(size) || sizeOf(name)
  const m = s.match(/^(\d+)(g|ml|ea)$/)
  const n = m ? Number(m[1]) : 0
  const by = m?.[2]
  const said = by === 'ea' ? (n === 1 ? 'each' : `${n} pack`) : by ? weight(n, by as 'g' | 'ml', 'metric') : ''
  if (i.unit === 'ea') {
    // "Butternut Squash Each" is one, even where its size is how many come in the shop's box.
    if (by === 'ea' && n > 1 && / each$/i.test(name.trim())) return itemSize(i, '', name)
    // Garlic comes in bulbs and celery in heads, though recipes count the cloves and sticks.
    if (by === 'ea') return { size: n * (i.packs.find((p) => WHOLE.test(p.label))?.size ?? 1), label: said }
    // Lemons don't come in litres. That's a drink.
    if (by === 'ml') return null
    if (by) return i.each ? { size: Math.max(1, Math.round(n / i.each)), label: said } : null
    // "Cucumber", "Garlic" and "Lemons Loose" have no size to read, and mean one. "Mixed Peppers" is a pack of who knows how many.
    const some = i.many !== i.one && plain(name).split(' ').includes(i.many.split(' ').at(-1)!) && !/\b(?:each|loose|single)\b/i.test(`${name} ${size}`)
    const one = some ? undefined : i.packs.find((p) => p.size === 1 || WHOLE.test(p.label))
    return one ? { size: one.size, label: one.size === 1 ? 'each' : one.label } : null
  }
  if (by === 'ea') return i.each ? { size: n * i.each, label: said } : null
  // Ginger comes in pieces.
  const one = i.packs.find((p) => WHOLE.test(p.label))
  return by ? { size: n, label: said } : one ? { size: one.size, label: one.label } : null
}
