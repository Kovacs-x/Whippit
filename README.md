# Whippit

A weekly dinner planner for one household. It picks seven different dinners, works out the shopping list in whole packs, and puts each thing on it at whichever of your shops is cheapest.

- 323 dinners, all halal-friendly, with limits on how often beef or anything else comes up and no repeats for weeks
- A favourite kitchen in every week’s plan if you like, such as one or two of the 42 Somali dinners
- Several shops at once: Tesco, Sainsbury’s, Asda, Morrisons, Aldi, Lidl, Waitrose, M&S, Ocado, Co-op, Iceland and a halal butcher
- About 65,000 real food products to search and pick from
- Clubcard, Nectar and other loyalty prices, each marked with its card’s badge
- One plan shared between phones, scrambled so the server can’t read it
- Works without signal, and adds to the home screen like an app

It’s a web app with a very small server. Everything here runs on free plans.

## Put it online

The app needs somewhere to live. These steps use [Cloudflare Workers](https://workers.cloudflare.com/), whose free plan covers a household many times over.

1. Sign in to Cloudflare, open **Workers & Pages**, choose **Create**, then import this repository from GitHub. If it isn’t listed, choose **Configure** next to Cloudflare’s app in [your GitHub settings](https://github.com/settings/installations) and add it there. Don’t have Cloudflare clone it from its web address: that makes a separate copy, which changes here don’t reach.
2. Set the build command to `npm run build`. Leave the deploy command as `npx wrangler deploy`.
3. Deploy. The app appears at `https://whippit.<your-account>.workers.dev`, and updates whenever `main` changes.
4. Open it on each phone, choose **Add to Home Screen**, and use **You → Household** to share one plan.

If it’s online but doesn’t update, check both ends. In the `whippit` Worker, **Settings → Builds** should show this repository and `main`. On GitHub, Cloudflare’s app must be allowed to see this repository: choose **Configure** next to it in [your GitHub settings](https://github.com/settings/installations). The next change to `main` then updates the app. Don’t delete the Worker, because your price key and shared plan are kept there.

From a computer, `npm ci` and `npm run deploy` do the same thing.

The files also work on any plain web host, without sharing, live prices or reading recipes from links.

## Prices

Real prices come from three free places. Only the last needs setting up.

1. **Food the dinners need.** [MyGroceryPal](https://mygrocerypal.co.uk/) reads the supermarkets every day, and the server asks it what each ingredient costs at the shops you use. What’s on this week’s list and next week’s comes first. Then it works through what the dinners use most. That takes about ten minutes the first time, and any gaps are filled that day or the next. After that it checks them every week, and opening a shopping list checks anything on it that’s more than two days old. Rarer things, and ones that are usually in the cupboard, are checked when they’re on a list.
2. **Everyday things.** About 20 kinds of staple, such as milk, eggs, onions and rice, arrive each morning from Tesco, Sainsbury’s, Asda and Aldi, with the day each offer ends.
3. **Anything still missing.** With a free key, Grocery Stats fills some of the gaps.

For other food, search a shop or add something to the list, then choose **Check Today’s Prices**. Whatever you pick is kept up to date, and exact products you’ve chosen for a dinner are too. You can add things that aren’t food to the list, but their prices aren’t checked.

Prices show on the shopping list and on each shop’s own page, and multi-buys count when you need that many. Everything else is an estimate, shown in grey, which moves with what your other shops charge for the same thing. Correct one and the app remembers it.

Nobody has free prices for Lidl, M&S or butchers. Lidl’s estimates go by Aldi, and M&S’s by the M&S food Ocado sells.

MyGroceryPal is one person’s work, for shoppers. It allows 150 questions a day and asks people not to copy it wholesale, so the app only asks about the food your dinners need and what you search for, at your shops, while somebody’s using the app, and never more than 140 times a day. To ask less, add a variable called `TODAY_LIMIT` to the Worker. `0` turns it off.

### Filling the gaps

To look up some of what’s left, at Tesco, Sainsbury’s, Asda, Morrisons, Aldi, Waitrose and Ocado:

1. Make a free account with [Grocery Stats](https://grocerystats.com/signin) and create an API key. It doesn’t ask for a bank card.
2. In Cloudflare, open the `whippit` Worker, then **Settings → Variables and Secrets → Add**. Choose **Secret**, name it `PRICE_KEY`, paste the key and deploy.

Opening a shopping list then looks up what the others didn’t have, dearest first, at the shop you’d buy it from. Cheap things stay as estimates unless you tap one and check it, and the fewer lookups are left, the dearer something has to be. Every answer is kept, so nothing is looked up twice in a hurry. The free allowance is about 50 lookups a month, and lookups stop when it’s used up, so there’s never a charge. To stop sooner, add a variable called `PRICE_LIMIT`.

The key stays on the server. Never put it in this repository. The free account is for private use, so take out a paid one before opening the app to other people.

### Loyalty cards

The app assumes you have the card for each shop you use. Change that under **You → Shops**. Loyalty prices are found by themselves at Tesco and Sainsbury’s, and sometimes at Morrisons with a key. Anywhere else, type in the price and mark it as the card’s. Asda Rewards and M&S Sparks pay you back later, so they don’t change a price.

## Work on it

Needs Node 22 or later.

```
npm ci
npm run dev          # the app on its own
npm run worker       # the app with its server: sharing, prices, recipe links
npm test             # tests
npm run check        # checks every dinner
```

`node scripts/check-household.ts <address>` tests sharing against a running server, and `node scripts/check-prices.ts` tests everything about prices against pretend price services.

### Add or change a dinner

Dinners are plain text in `src/data/recipes`. Each serves four.

```
== lamb-keema
Lamb Keema Peas | Pakistani | lamb | curry | 35 | hob | family batch | 2
Spiced mince with sweet peas, scooped up with warm naan.
500g lamb-mince
1 onion, finely chopped
?15g coriander, chopped
--
Fry {onion} for [8 min], until golden.
Add {lamb-mince} and brown for [6 min]. Scatter over {coriander}.
```

The second line is title, cuisine, main ingredient, type, minutes, equipment, tags and spice from 0 to 3. Write the title with a capital on each main word, as in “Chicken Tikka Masala” or “Sea Bass with Lemon & Herbs”. Ingredient names come from `src/data/ingredients.txt`, `?` marks something optional, `{name}` puts the right amount into a step and `[8 min]` makes a timer. A line starting `air:` or `slow:` replaces the step above it for an air fryer or slow cooker. `npm run check` says if anything doesn’t add up.

### Refresh what the shops sell

The product lists come from Open Food Facts. The top of `scripts/build-items.ts` says how to rebuild them. Every few months is plenty.

## Where things come from

- **Products:** [Open Food Facts](https://world.openfoodfacts.org/), under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). Shoppers scan them, so there are gaps. `public/items` is shared under the same licence.
- **Photos:** Flickr photographers, through Open Images, under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), and a few from [Wikimedia Commons](https://commons.wikimedia.org/) under the licence named with them. Every one is credited beside its recipe and in **You → Photo Credits**. Some show a similar dish.
- **Prices for what the dinners use:** [MyGroceryPal](https://mygrocerypal.co.uk/), asked as you go. They’re never copied into this repository.
- **Daily prices:** [Yappman Data](https://data.yappman.com/), UK Supermarket Prices: Daily 212-Item Basket, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app matches them to the things in its dinners.
- **Looked-up prices:** [Grocery Stats](https://grocerystats.com/), with your own key.
- **Estimated prices:** typical own-brand prices, moved up or down for each shop using Which?’s November 2026 supermarket comparison, and by what other shops charge for the same thing.
- **Recipes:** written for this app.
- **Loyalty badges:** small drawings made for this app, so each card is easy to spot. The cards belong to their shops.

Halal labels and recipes change, so check the pack. This project has no connection with any of the shops it names.
