/** Things supermarkets sell that nobody eats. This app's only for food. */
const NOT_FOOD = new RegExp(`\\b(?:${[
  // Cleaning, and round the house
  'washing[- ]?(?:up|powder|liquid|capsules|tablets|machine)|laundry|detergent|fabric (?:softe?ners?|conditioner|fresheners?|strapping)|dishwasher|bleach|disinfectant|anti[- ]?bac(?:terial)?|multi[- ]?(?:surface|purpose)|(?:kitchen|bathroom|oven|floor|glass|drain|toilet) (?:cleaner|spray|unblocker|wipes)|unblocker|cleaner|stain remover|air fresheners?|room mist|diffuser',
  'non[- ]?bio(?:logical)?|toilet|kitchen (?:roll|towel)|paper towels?|tissues?|cloths?|scour(?:ers?|ing)|(?:freezer|sandwich|nappy|poo|food) bags|(?:bin|carrier|shopping|plastic) bags?|bin ?liners?|liners|bag for life|cling ?film|(?:tin|kitchen|aluminium|turkey) foil|foil|baking (?:paper|parchment)|parchment|greaseproof|(?:vinyl|rubber|household|disposable) gloves',
  'candles?|tea ?lights?|batter(?:y|ies)|light ?bulbs?|(?:led|halogen|filament)\\b.*\\b(?:bulb|gu10)|halogen gu10|firelighters|fire ?logs|kindling|(?:lumpwood|instant|bbq|barbecue) charcoal|charcoal (?:briquettes|toothpaste)|screen ?wash|de-?icer|tyre shine|compost|plant food|flowers|bouquet|tulips|daffodils|alstroemeria',
  'cutlery|\\d+ plates|paper plates|napkins|tumbler|waterbottle|(?:glass|brita|electric) kettle|mug hangers|duvet|mattress|hollowfibre|towels?|bath mat|costume|socks|(?:opaque|knee high|denier) tights|leggings|briefs|lingerie|cotton shorts|sleepsuits?|bare .* sheers|net of sports balls|jump rope',
  '(?:greeting|birthday|thank you|gift) cards?|gift ?(?:wrap|bag|tag)s?|magazine|newspaper|notebook|sticky notes|glue(?: stick)?|pens|crayons',
  // Looking after ourselves
  'shampoo|conditioner|hair|hair ?spray|toothpaste|toothbrush(?:es)?|mouthwash|dental|flossers?|deodorants?|anti-? ?perspirant|soap|(?:hand|body|face) ?wash|hand (?:gel|cream|sanit\\w+)|body (?:spray|lotion|butter|cream)|shower gel|bubble bath|bath (?:foam|soak|salts|bombs?)|lotion|moisturi[sz]\\w+|serum|face (?:mask|toner|cream|palette|wipes)|cleansing|(?:skin ?care|baby|make-?up)? ?wipes|cotton (?:buds|wool|pads)',
  'sun ?(?:cream|protect\\w*|kids|care)|after sun|spf ?\\d*|lip (?:balm|therapy)|nail polish|make-?up|liquid talc|talcum|razors?|shav(?:e|ing) (?:gel|foam|cream|system)|shaving|sanitary|tampons?|maternity pads|nappy|nappies',
  // Medicine
  'paracetamol|ibuprofen|tablets|cough|lozenges?|(?:sore )?throat (?:relief|lozen\\w*)|cold (?:and|&) flu|cold relief|relief|heartburn|hearburn|indigestion|antacid|nasal|decongestant|effervesc\\w+|plasters|bandages?|saline|eye (?:drops|mist)|dry eye|rehydration|probiotic capsules|glucosamine|folic acid|menopause|strength coq10|cod liver oil|(?:fish oil|omega[- ]?\\d.*) (?:capsules|supplement)|capsules (?:vitamin|omega)|muscle ease|orthofix',
  'multi-?vitamins?|vit(?:amin)? ?b[- ]?(?:12|complex)|b-complex|chewable vit(?:amin)?s?|(?:magnesium|zinc|iron) (?:\\d+|complex|tablets|capsules)|l-glutamine|creatine|whey|prowhey|protein powder|pre[- ]?workout|mass gainer|collagen (?:powder|superblend)|formula milk|follow[- ]on milk',
  // Pets
  '(?:cat|dog|puppy|kitten|pet|bird|rabbit|hamster) (?:food|treats?|litter|biscuits?|chews?|chewy|sticks?|dental|christmas)|kitten|puppy|gravy bones|pouches for cats|complete dry food|sponges scourers|gonk',
].join('|')})\\b`, 'i')
/** Whole names, for words that are part of plenty of food. */
const JUST = /^(?:(?:high strength|slow release|extra strength|epsom pharmacy|energy|daily|calcium &) )*vit(?:amin)?s?(?: ?(?:[a-ek]|d3|b12)\b)?(?:(?: (?:and|&) | )(?:zinc|[a-ek]))?(?: tablet box)?$|^(?:zinc|iron|magnesium|collagen|complete beauty collagen|electrolytes?|omega[- ]?3|(?:ultra )?magnesium(?: \w+)?|pharmacy vitamins|fred & flo|test)$/i
/** Makers who don't make food, for names that don't say what a thing is. */
const MAKERS = /\b(?:garnier|cuticura|ziaja|palmer.s|nivea|cien (?:men|sun)|la[ck]ura|formil|almat|power fou?rce|the pink stuff|sensodyne|kleenex|huggies|pampers|vaseline|andrex|persil|dettol|domestos|colgate|oral-b|gillette|always ultra|tampax|whiskas|dreamies|purina)\b/i
/** The same, where the maker's name could be part of something to eat: "Fairy Cakes". */
const MAKER = /^(?:fairy|ariel|cif|finish|dove|flash|comfort|bold|surf|pledge|always|radox|pedigree|felix|sheba)$/i
/** Names that sound like something for the house or the bathroom, but are for eating. */
const FOOD = /\b(?:candy ?floss|cotton candy|birthday cake|cake (?:candles?|decorations?)|mushrooms?|hot ?dogs?|corn ?dogs?)\b/i

export const notFood = (name: string, brand = '') => (NOT_FOOD.test(name) || JUST.test(name.trim()) || MAKERS.test(`${brand} ${name}`) || MAKER.test(brand.trim())) && !FOOD.test(name)
