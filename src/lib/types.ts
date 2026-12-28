export type Aisle =
  | 'veg' | 'meat' | 'fish' | 'dairy' | 'chilled' | 'bakery' | 'tins'
  | 'dry' | 'world' | 'sauces' | 'spices' | 'baking' | 'frozen' | 'other'

export type Allergen =
  | 'gluten' | 'crustaceans' | 'eggs' | 'fish' | 'peanuts' | 'soya' | 'milk'
  | 'nuts' | 'celery' | 'mustard' | 'sesame' | 'sulphites' | 'lupin' | 'molluscs'

export type Kind =
  | 'plant' | 'dairy' | 'egg' | 'honey' | 'beef' | 'lamb' | 'poultry' | 'fish' | 'shell'

export type Unit = 'g' | 'ml' | 'ea'
export type Carb = 'rice' | 'pasta' | 'noodle' | 'potato' | 'bread' | 'grain'

export interface Pack { size: number; label: string; price: number }
export interface Nutrition {
  kcal: number; protein: number; carbs: number; sugars: number; fat: number; fibre: number
}

export interface Ingredient {
  id: string
  one: string
  many: string
  aisle: Aisle
  unit: Unit
  /** Grams (or ml) in one piece, tin or nest. */
  each?: number
  /** What one piece is called when it is not just "one onion": tin, ball, nest, pouch. */
  eachName?: string
  /** Grams (or ml) in a level teaspoon. */
  tsp?: number
  packs: Pack[]
  n: Nutrition
  allergens: Allergen[]
  kind: Kind
  keeps: number
  staple: boolean
  matched: boolean
  rare: boolean
  freezes: boolean
  /** Supermarkets don't sell it, so nobody is sent there for it. `MIX` says how to make it. */
  homemade: boolean
  carb?: Carb
}

export type Main =
  | 'chicken' | 'beef' | 'lamb' | 'fish' | 'seafood'
  | 'eggs' | 'cheese' | 'beans' | 'tofu' | 'veg'

/** The groups people actually limit: "no more than one beef a week". */
export type MainGroup = 'chicken' | 'beef' | 'lamb' | 'fish' | 'veggie'

export type Form =
  | 'curry' | 'stir-fry' | 'noodles' | 'pasta' | 'rice' | 'soup' | 'stew' | 'bake'
  | 'pie' | 'traybake' | 'roast' | 'burger' | 'wrap' | 'pizza' | 'salad' | 'bowl' | 'grill' | 'pan'

export type Kit = 'oven' | 'hob' | 'grill' | 'air' | 'slow' | 'blender' | 'microwave'

export type RecipeTag = 'family' | 'batch' | 'onepan' | 'cosy' | 'fresh' | 'treat' | 'ahead'

export interface Line {
  id: string
  /** Set when this stands in for the ingredient the recipe was written with. */
  from?: string
  /** Amount in the ingredient's own unit, for the recipe's base servings. */
  qty: number
  /** How the recipe wrote it, so "2 tbsp" stays "2 tbsp". */
  as: 'g' | 'ml' | 'tbsp' | 'tsp' | 'ea' | 'tin'
  note?: string
  /** Own recipes keep the words they were written with, such as "large onions". */
  label?: string
  optional?: boolean
  /** Oil to fry in: most of it stays in the pan, so it counts for less in the nutrition. */
  frying?: boolean
}

export interface Step { text: string; air?: string; slow?: string }

export interface Recipe {
  id: string
  title: string
  cuisine: string
  main: Main
  form: Form
  mins: number
  /** Hands-on minutes, when most of the time is waiting. */
  active: number
  kit: Kit[]
  tags: RecipeTag[]
  spice: 0 | 1 | 2 | 3
  blurb: string
  serves: number
  lines: Line[]
  steps: Step[]
  /** Added by the household rather than built in. */
  own?: boolean
  /** Own recipes can carry their own picture as a data URL. */
  image?: string
  /** Where an own recipe came from. */
  source?: string
}
