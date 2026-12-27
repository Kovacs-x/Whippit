# Working on Whippit

A dinner planner for one household. The README covers running, hosting and the recipe format.

## Decisions already made

- **Halal comes first.** Halal is on by default. No built-in dinner has pork, gelatine or alcohol, and the tests enforce it. Prawns are the only shellfish, and setup asks about them. Meat is only bought at shops the household has marked for halal, which starts as the butcher. Stock, vinegar, sauces and similar carry a “check the label” note (`CHECK` in `src/lib/method.ts`).
- **Variety is the point.** Weekly limits for each main ingredient, no repeats for four weeks, and a spread of cuisines. Beef is limited to one a week unless the household changes it.
- **Several shops at once.** An extra stop has to save real money (`pickShops`). The butcher doesn’t count towards the limit.
- **Whole packs.** Totals count what you’d really pay, multi-buys included. Leftovers that keep come off next week’s list.
- **Nothing costs money.** Free hosting, open data, and a price service held to its free allowance. Never read prices off the shops’ own websites, because their terms don’t allow it.
- **Prices say where they came from:** your correction, then a checked price, then an estimate in grey.
- **Loyalty prices wear their card’s badge.** They count only when the household has the card and the offer lasts until that week’s shop, and the item always says what it costs without. Asda Rewards and M&S Sparks pay back later, so they have no badge. The badges in `src/ui/badges.tsx` are our own drawings. Don’t copy the shops’ files in.
- **Keep to the price sources’ terms.** The daily list is CC BY 4.0, so its credit stays on How Prices Work. Barcodes from Grocery Stats are never kept or shown.
- **Titles look like titles.** Dinner, product and ingredient names, headings, buttons, tabs, chips and setting names are in Title Case: “Chicken Tikka Masala”, “Add to a Night”. Anything read as a sentence stays one: descriptions, hints, messages, cooking steps and ingredient lines such as “300g halal chicken breasts”. Names that come from data go through `titleCase` when they’re shown, and `facts` joins small print. `tests/titles.test.ts` checks dinners and screens.
- **This is its own app.** Never use Whipp’s name, logo, recipes, photos or wording.
- **The repository may be public.** No keys, and nothing about the household.

## How it’s put together

- `src/lib` is plain logic with no screen code: planner, basket, prices, diet, matching, stock. Tests are in `tests`.
- `src/state` keeps everything as `key: value` pairs where the newest change wins. That’s how phones agree after being offline. Keys starting `~` stay on one device.
- `src/ui` is the screens, `src/styles.css` the design. Colours are variables at the top, for light and dark.
- `worker` is the server: `household.ts` passes scrambled changes between phones, `prices.ts` looks prices up and keeps them, `sources.ts` reads what the price services send, `recipe.ts` reads a recipe from a link. Free servers get very little processing time, so phones do the heavy work.
- `src/lib/match.ts` decides whether a product is the ingredient itself. Product search, live prices and “may not have it” all use it. If a shop calls something by another name, add it to `LOOK`. `asSold` keeps prices for the plain, fresh thing: no frozen or sliced peppers, and no breaded or sweet chilli chicken.
- **Lookups are scarce**: about 50 a month for the whole household. A phone asks for one thing at one shop (`rice@aldi`), or at all of them when it needs more than three (`rice`). Finding nothing is free, so the server then tries other words. Never let a test or a script use up real ones.
- `src/lib/live.ts` turns what the price sources saw into prices. `src/lib/deals.ts` puts those prices on the shops’ product lists. A `Deal` is what one product costs this household, with the cards it has.
- `src/data/brands.json` and `ranges.json` are generated from `public/items`. Don’t edit them by hand.

## Before finishing a change

Run `npm run build`, `npm test` and `npm run check`. Run `npx tsc --noEmit -p worker` for the server. After changing the server, run its check scripts too.

Write for the person using the app: short, plain British English, no slogans. Say what happens, not how it works inside.
