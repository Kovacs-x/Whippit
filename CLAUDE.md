# Working on Whippit

A dinner planner for one household. The README covers running, hosting and the recipe format.

## Decisions already made

- **Halal comes first.** Halal is on by default. No built-in dinner has pork, gelatine or alcohol, and the tests enforce it. Prawns are the only shellfish, and setup asks about them. Meat is only bought at shops the household has marked for halal, which starts as the butcher. Stock, vinegar, sauces and similar carry a “check the label” note (`CHECK` in `src/lib/method.ts`).
- **Variety is the point.** Weekly limits for each main ingredient, no repeats for four weeks, and a spread of cuisines. Beef is limited to one a week unless the household changes it.
- **A kitchen can be in every week’s plan.** `weekly` in the settings holds the fewest and most dinners for each one (`everyWeek` in `src/state/prefs.ts`). The planner treats it as nearly as firm as the weekly limits, lets a dinner back early if the kitchen has too few left, and says when nothing fits. The Plan page asks about Somali dinners once, until somebody answers.
- **Several shops at once.** The shops they pick are there to be used, so each thing goes to whichever is cheapest (`pickShops`), and every line on the list names its shop. The butcher doesn’t count towards the limit, and has to save £4 when a supermarket has the meat too, because its prices are guesses.
- **Whole packs.** Totals count what you’d really pay, multi-buys included. Leftovers that keep come off next week’s list.
- **Nothing costs money.** Free hosting, open data, and price services held to their free allowances. Never read prices off the shops’ own websites, because their terms don’t allow it.
- **Only food.** The household asked for that. `notFood` in `src/lib/food.ts` keeps everything else out of the shops’ lists, searches and what they find.
- **Prices say where they came from:** your correction, then a checked price, then an estimate in grey.
- **Loyalty prices wear their card’s badge.** They count only when the household has the card and the offer lasts until that week’s shop, and the item always says what it costs without. Asda Rewards and M&S Sparks pay back later, so they have no badge. The badges in `src/ui/badges.tsx` are our own drawings. Don’t copy the shops’ files in.
- **Keep to the price sources’ terms.** The daily list is CC BY 4.0, so its credit stays on How Prices Work. Barcodes from Grocery Stats are never kept or shown. MyGroceryPal is one person’s work and mustn’t be copied wholesale, so only ask about the food the dinners need and what somebody’s searched for, at the household’s own shops, a few at a time. Its links to products are used as given. Nothing any of them says goes in this repository.
- **Titles look like titles.** Dinner, product and ingredient names, headings, buttons, tabs, chips and setting names are in Title Case: “Chicken Tikka Masala”, “Add to a Night”. Anything read as a sentence stays one: descriptions, hints, messages, cooking steps and ingredient lines such as “300g halal chicken breasts”. Names that come from data go through `titleCase` when they’re shown, and `facts` joins small print. `tests/titles.test.ts` checks dinners and screens.
- **This is its own app.** Never use Whipp’s name, logo, recipes, photos or wording.
- **The repository may be public.** No keys, and nothing about the household.

## How it’s put together

- `src/lib` is plain logic with no screen code: planner, basket, prices, diet, matching, stock. Tests are in `tests`.
- `src/state` keeps everything as `key: value` pairs where the newest change wins. That’s how phones agree after being offline. Keys starting `~` stay on one device.
- `src/ui` is the screens, `src/styles.css` the design. Colours are variables at the top, for light and dark.
- **The page holds still and only its middle scrolls**, like any phone app. `.app` is a fixed frame, and `#main` is the only thing in it that moves: `PageHead`, the tabs and a page’s footer sit outside it. On a wide screen `.page` scrolls instead, beside the menu. `scroller()` in `src/ui/nav.ts` gives whichever it is, so never use `scrollTo` or `scrollY` on the window. A header with too much in it to hold still puts the rest in `HeadMore`. Never size anything with `vh` or its relatives: on a Home Screen an iPhone counts the strip behind the clock, and the page ends up too tall. Use a share of the frame, or `cqh`, which is a share of `.page`. `tests/frame.test.ts` checks for both.
- A phone’s keyboard covers the page and doesn’t shorten it. `src/ui/keyboard.ts` says how much it’s covering (`--kb`), and panels keep clear of it.
- `worker` is the server: `household.ts` passes scrambled changes between phones, `prices.ts` looks prices up and keeps them, `snapshot.ts` keeps up with the food the dinners need, `sources.ts` reads what the price services send, `recipe.ts` reads a recipe from a link. Free servers get very little processing time, so phones do the heavy work.
- `src/lib/match.ts` decides whether a product is the ingredient itself. Product search, live prices and “may not have it” all use it. If a shop calls something by another name, add it to `LOOK`. If it picks the wrong thing, rule that out after the `!`: the server drops anything it’s kept that doesn’t fit any more and asks that shop again another way. It also asks twice where a shop only had something close. `asSold` keeps prices for the plain, fresh thing: no frozen or sliced peppers, and no breaded or sweet chilli chicken.
- **Food the dinners need is read from MyGroceryPal** (`worker/snapshot.ts`, `src/state/today.ts`). A phone sends what’s on this week’s and next week’s lists, then what’s in five dinners or more, which comes to about a day’s questions. The server reads a list’s things on the spot, does the rest by itself, and tells each phone what’s changed since it last heard and when there’ll be more (`next`). One question covers every shop. Shops with nothing are kept as `gaps` and asked in other words later (`wordsFor` in `match.ts`), or straight away if none of them had it. Searches people type go through `find`, are kept as `live:+tesco.coconut milk`, and have a daily limit of their own. Anything they pick is followed (`toFollow`), because the app says it’ll keep it up to date. It allows 150 a day and 60 a minute, so tests must set `TODAY_URL` to a pretend one or `TODAY_LIMIT` to `0`.
- **Grocery Stats lookups are scarce**: about 50 a month for the whole household. They’re only for what MyGroceryPal has been asked about and hasn’t got. A phone asks for one thing at one shop (`rice@aldi`), or at all of them when it needs more than three (`rice`). Finding nothing is free, so the server then tries other words. Never let a test or a script use up real ones.
- Prices are shared with the household as `live:rice`, so every phone works out the same list. They’re left out of backups. New ones wait while somebody’s ticking things off, so nothing moves shop halfway round.
- Something no supermarket sells is marked `h` in `ingredients.txt`, with no packs, and needs a way to mix it at home in `MIX` (`src/lib/method.ts`). It never costs a look-up or adds to a total.
- An estimate moves by how far real prices elsewhere are from theirs (`moved` in `src/lib/prices.ts`), so correcting `ingredients.txt` only matters when it’s well out.
- `src/lib/live.ts` turns what the price sources saw into prices. `src/lib/deals.ts` puts those prices on the shops’ product lists. A `Deal` is what one product costs this household, with the cards it has.
- `src/data/brands.json` and `ranges.json` are generated from `public/items`. Don’t edit them by hand.

## Before finishing a change

Run `npm run build`, `npm test` and `npm run check`. Run `npx tsc --noEmit -p worker` for the server. After changing the server, run its check scripts too.

Phones are where it’s used, and every browser on an iPhone is Safari underneath, so try a change to the layout in WebKit as well as Chromium. On Ubuntu, `webkit2gtk-driver` has WebKit and a way to drive it. Try 393 × 793 with 34px kept clear at the bottom, which is what an iPhone gives an app on its Home Screen.

Write for the person using the app: short, plain British English, no slogans. Say what happens, not how it works inside.
