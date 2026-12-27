/** Halal, pork, gelatine, alcohol and meat, worked out from the label, the name and the ingredients. When unsure it leans towards caution. */
export interface Row { name: string; brands: string; cats: string; labels: string; ingredients: string; analysis: string }

const PIG = /\b(pork|porked|bacon|hams?|gammon|lard|lardons|pancetta|prosciutto|serrano|guanciale|chorizo|salami|pepperoni|'?nduja|mortadella|speck|saucisson|frankfurters?|bratwursts?|chipolatas?|black pudding|scratchings|crackling|porcine|pigs?|swine|jamon|iberico|parma ham|pigs in blankets|scotch eggs?|haslet|brawn|luncheon meat|spam|meat feast|porkpies?|sausage ?rolls?|bangers|kabanos\w*|peperami|streaky rashers|back rashers|bauchspeck|brussels pate|ardennes pate)\b/
const GELATINE = /\bgelatin(e|a)?\b/
const FAKE = /\b(no[- ](chicken|beef|pork|duck|lamb|steak|bacon|ham)|un-?chicken|vegan|vegetarian|veggie|meat[- ]?free|plant[- ]?based|plant|no meat|meatless|quorn|linda mccartney|this isn.?t|beyond|soya|tofu|gelatine[- ]free|flavou?r)\b/
const OTHER = /\b(turkey|beef|chicken|lamb|duck|salmon|halal|venison)\b/
/** "Turkey rashers" and "beef pepperoni" are fine, but "chicken bacon and lettuce" has both in it. */
const OTHER_CURED = /\b(((turkey|beef|lamb|duck|halal|halal chicken|venison|salmon|mushroom|carrot) (bacon|rashers?|hams?|pepperoni|salami|chorizo|mortadella|frankfurters?|bratwursts?|chipolatas?|luncheon meat|sausage ?rolls?|bangers|lardons|kabanos\w*|pate))|(chicken (salami|mortadella|frankfurters?|chipolatas?|luncheon meat|bratwursts?|pate|sausage ?rolls?)))\b/g
/** Everything these make is meat-free. */
const FAKE_BRANDS = /quorn|linda mccartney|^this$|\bthis\b|la vie|vivera|moving mountains|plant menu|vemondo|plant chef|plant kitchen|wicked kitchen|plant pioneers|plant revolution|plantliving|\bomv\b|squeaky bean|beyond|tofoo|\bvfc\b|naturli|richmond meat[- ]free|juicy marbles|violife|dopsu|heura|vivera|cauldron|fry'?s family/
const DRINK = /\b(wine|beer|lager|ale|ipa|stout|porter|cider|perry|vodka|gin|rum|whisk(e)?y|brandy|cognac|armagnac|calvados|tequila|mezcal|prosecco|champagne|cava|liqueurs?|sherry|vermouth|port|merlot|shiraz|malbec|sauvignon|chardonnay|pinot|cabernet|rioja|tempranillo|zinfandel|chianti|montepulciano|bourbon|mead|sake|mirin|baileys|marsala|amaretto|kirsch|limoncello|sambuca|schnapps|pimms|aperol|spritz|daiquiri|mojito|margarita cocktail|alcohol|ethanol|ethyl alcohol)\b/
const NOT_DRINK = /(red |white |rice |sherry |cider |spirit |malt |wine )*vinegars?|wine gums?|ginger (beer|ale)|root beer|port salut|bourbon (cream|creams|biscuits?)|sugar alcohols?|alcohol[- ]free|non[- ]alcoholic|0(\.0+)?% ?(alcohol|abv)?|no alcohol|dealcoholi[sz]ed|low in alcohol|ale[- ]?house|virgin (mojito|daiquiri)|mocktail/g
const MEAT = /\b(chicken|beef|lamb|mutton|turkey|duck|veal|goose|venison|rabbit|pheasant|poultry|steaks?|mince|brisket|sirloin|rump|ribeye|kebabs?|koftas?|doner|shawarma|meatballs?|burgers?|sausages?|hot dogs?|dripping|tallow|bone broth|animal fat|oxtail|liver|kidneys?|biltong|jerky|pastrami|corned beef|pate)\b/
const NOT_MEAT = /mince pies?|mincemeat|beef tomato(es)?|lamb'?s lettuce|duck eggs?|goose ?berr(y|ies)|(chicken|beef|lamb|turkey|duck|steak|bacon|meat|sausage|burger)[- ]flavou?r(ed)?|for (chicken|beef|lamb|steaks?|burgers?|meat|fish)|(hot ?dog|burger|steak|kebab|chicken|beef|kofta|meatball|mince) (rolls?|onions|buns?|sauce|relish|seasoning|rub|mix|spice|marinade|thins|baps|coating|gravy mix)|tuna steaks?|salmon steaks?|fish burgers?|bean burgers?|mushroom burgers?|pates? de fruits?|halloumi burgers?|kidney beans?/g
/** Butchers and brands that only sell halal. */
const HALAL_BRANDS = /tariq halal|shazans|humza|haji ?baba|tahira|najma|\bjahan\b|haloodies|isla ?delice|\bkqf\b/

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").replace(/_/g, '')

export function flagsOf(r: Row): string {
  const name = plain(r.name)
  const cats = r.cats.toLowerCase()
  const labels = r.labels.toLowerCase()
  const ing = plain(r.ingredients)
  const fake = (FAKE.test(name) && !/flavou?r/.test(name)) || FAKE_BRANDS.test(plain(r.brands))
  const veg = fake || /meat-(analogue|alternative)/.test(cats) || /(^|,)[a-z]{2}:(suitable-for-)?(vegetarian|vegan)|european-vegetarian|vegan-society|vegetarian-society/.test(labels) || /(^|,)en:(vegan|vegetarian)(,|$)/.test(r.analysis)
  const says = /halal/.test(labels) || /\bhalal\b/.test(name) || HALAL_BRANDS.test(plain(r.brands))
  const pigName = PIG.test(name.replace(/percy pigs?/g, '').replace(OTHER_CURED, ' ').replace(/\b(pork|bacon|ham|gammon|chorizo|pepperoni|salami|\w+ chorizo)[- ]?(and \w+ )?(flavou?r(ed)?|style|seasoning|gravy|stuffing mix)\b/g, ' '))
  const pigIn = /\b(pork|bacon|ham|gammon|lard|pancetta|prosciutto|porcine|pig)\b/.test(ing.replace(/(may contain|not suitable)[^.]*\.?/g, ''))
  const sausage = (/\bsausages?\b(?! (seasoning|casserole mix))/.test(name) || /\bhot ?dogs?\b(?! (rolls?|buns?|baps?|onions|relish|sauce|mustard))/.test(name)) && !OTHER.test(`${name} ${ing}`)
  const pigCat = /pork|[:,-]hams?\b|bacon|cured-sausage|salami|chorizo/.test(cats) && !OTHER.test(name)
  // A pack that names real pork isn't vegetarian, whatever somebody ticked.
  const pig = !fake && (pigName || pigIn || (!veg && (sausage || pigCat)))
  const jelly = GELATINE.test(ing) && !veg
  const halal = says && !pig
  if ((pig || jelly) && !halal) return 'p'
  const drink = (s: string) => DRINK.test(s.replace(NOT_DRINK, ' '))
  const boozeCat = /alcoholic-beverage|[:,](wines|beers|ciders|spirits|liqueurs|champagnes|lagers|ales)\b/.test(cats.replace(/non-alcoholic[a-z-]*/g, ''))
  if (drink(name) || drink(ing) || boozeCat) return 'a'
  if (halal) return 'h'
  const meatIn = /\b(chicken|beef|lamb|mutton|turkey|duck|veal|goose|venison|poultry|tallow|dripping|animal fat|collagen)\b/
  const meat = !veg && (MEAT.test(name.replace(NOT_MEAT, ' ')) || meatIn.test(ing.replace(NOT_MEAT, ' ')) || /[:,](meats|poultries|chickens|beef|lamb|turkeys|chicken-and-its|beef-and-its|lamb-and-its|meats-and-their|meals-with-(meat|chicken|beef|poultry))/.test(cats))
  return meat ? 'm' : ''
}
