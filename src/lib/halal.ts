/** Butchers and brands that only sell halal. Their packs say so, but a shop's name for one often doesn't: "Shazans Chicken Breast Fillets". */
export const HALAL_BRANDS = /\b(?:tariq halal|shazans|humza|haji ?baba|tahira|najma|jahan|haloodies|isla ?delice|kqf)\b/i
/** Whether a product's name, with its maker's on the front, says it's halal. */
export const saysHalal = (name: string) => /\bhalal\b/i.test(name) || HALAL_BRANDS.test(name)

const NOT_HALAL = /\b(pork|bacon|hams?|gammon|lard|chorizo|pancetta|prosciutto|salami|pepperoni|gelatine|beer|ale|brandy|rum|sherry|wine(?! vinegar)|cider(?! vinegar))\b/i
/** What halal makers sell their own versions of. */
const CURED = /\b(?:bacon|hams?|chorizo|salami|pepperoni)\b/gi
/** The word in a name that rules it out of a halal home, if there is one. Halal beef pepperoni is fine. */
export const notHalal = (name: string) => NOT_HALAL.exec(saysHalal(name) ? name.replace(CURED, ' ') : name)?.[0]
/** Cheeses that are always made with animal rennet. Vegetarian hard cheese isn't. */
export const RENNET = /\b(?:parmigiano|parmesan|grana padano|pecorino)\b/i
