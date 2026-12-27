# Whippit

A weekly dinner planner for one household. It picks seven different dinners, works out the shopping list in whole packs, and splits it across the shops you use when that saves money.

- 281 dinners, all halal-friendly, with limits on how often beef or anything else comes up and no repeats for weeks
- Several shops at once: Tesco, Sainsbury’s, Asda, Morrisons, Aldi, Lidl, Waitrose, M&S, Ocado, Co-op, Iceland and a halal butcher
- About 66,000 real products to search and pick from
- One plan shared between phones, scrambled so the server can’t read it
- Works without signal, and adds to the home screen like an app

It’s a web app with a very small server. Everything here runs on free plans.

## Put it online

The app needs somewhere to live. These steps use [Cloudflare Workers](https://workers.cloudflare.com/), whose free plan covers a household many times over.

1. Sign in to Cloudflare, open **Workers & Pages**, choose **Create**, then import this repository from GitHub.
2. Set the build command to `npm run build`. Leave the deploy command as `npx wrangler deploy`.
3. Deploy. The app appears at `https://whippit.<your-account>.workers.dev`, and updates whenever `main` changes.
4. Open it on each phone, choose **Add to home screen**, and use **You → Household** to share one plan.

From a computer, `npm ci` and `npm run deploy` do the same thing.

The files also work on any plain web host, without sharing, live prices or reading recipes from links.

## Turn on live prices

Until this is set up, prices are estimates, shown in grey. Correct one and the app remembers it.

1. Make a free account with [Grocery Stats](https://grocerystats.com/) and copy its API key.
2. In Cloudflare, open the `whippit` Worker, then **Settings → Variables and Secrets → Add**. Choose **Secret**, name it `PRICE_KEY`, paste the key and deploy.

Opening a shopping list then looks up its prices, dearest first. Every answer is kept, so nothing is looked up twice in a hurry, and lookups stop at the free monthly limit. To stop sooner, add a variable called `PRICE_LIMIT`.

The key stays on the server. Never put it in this repository.

## Work on it

Needs Node 22 or later.

```
npm ci
npm run dev          # the app on its own
npm run worker       # the app with its server: sharing, prices, recipe links
npm test             # tests
npm run check        # checks every dinner
```

`node scripts/check-household.ts <address>` tests sharing against a running server, and `node scripts/check-prices.ts` tests price lookups against a pretend price service.

### Add or change a dinner

Dinners are plain text in `src/data/recipes`. Each serves four.

```
== lamb-keema
Lamb keema peas | Pakistani | lamb | curry | 35 | hob | family batch | 2
Spiced mince with sweet peas, scooped up with warm naan.
500g lamb-mince
1 onion, finely chopped
?15g coriander, chopped
--
Fry {onion} for [8 min], until golden.
Add {lamb-mince} and brown for [6 min]. Scatter over {coriander}.
```

The second line is title, cuisine, main ingredient, type, minutes, equipment, tags and spice from 0 to 3. Ingredient names come from `src/data/ingredients.txt`, `?` marks something optional, `{name}` puts the right amount into a step and `[8 min]` makes a timer. A line starting `air:` or `slow:` replaces the step above it for an air fryer or slow cooker. `npm run check` says if anything doesn’t add up.

### Refresh what the shops sell

The product lists come from Open Food Facts. The top of `scripts/build-items.ts` says how to rebuild them. Every few months is plenty.

## Where things come from

- **Products:** [Open Food Facts](https://world.openfoodfacts.org/), under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). Shoppers scan them, so there are gaps. `public/items` is shared under the same licence.
- **Photos:** Flickr photographers, through Open Images, under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). Every one is credited beside its recipe and in **You → Photo credits**.
- **Estimated prices:** typical own-brand prices, moved up or down for each shop using Which?’s November 2026 supermarket comparison.
- **Recipes:** written for this app.

Halal labels and recipes change, so check the pack. This project has no connection with any of the shops it names.
