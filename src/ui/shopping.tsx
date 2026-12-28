import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Amphora, ArrowLeftRight, Beef, Carrot, Check, ChevronDown, ChevronRight, Cookie, Croissant, CupSoda, ExternalLink, Fish, Info, ListChecks, Milk, Pencil, Pizza, Plus, Printer, Repeat, Search, Share2, ShoppingBasket, Snowflake, Soup, Store, Trash2, Wheat, type LucideIcon } from 'lucide-react'
import type { Aisle, Ingredient, Pack } from '../lib/types.ts'
import { amountOf, andList, facts, money, shelfName, titleCase, weight, whose } from '../lib/format.ts'
import { CHECK } from '../lib/method.ts'
import { HowToMix } from './mix.tsx'
import { hasItems, ITEM_AISLES, loadItems, searchItems, sizeText, type ShopItem } from '../lib/items.ts'
import { itemsFor, itemSize, nearFor } from '../lib/match.ts'
import { called, withDeals, type Sighting } from '../lib/deals.ts'
import { PER_KG, seenId, type Deal, type Multi } from '../lib/live.ts'
import { sizeOf } from '../lib/size.ts'
import { ANY_SIZE, canMiss, cardSaves, needsCard, packsAt, withCard, type PackChoice, type Product, type ShopPack } from '../lib/prices.ts'
import { isMeat, sells, shopBy, SHOPS, type ShopId } from '../lib/shops.ts'
import { DAYS, DAYS_SHORT, daysBetween, nearDate, weekName, weekRange, type WeekId } from '../lib/weeks.ts'
import { book, bookFor, dishesOf, findIng, listOf, shopsOf, thisWeek, todayIso, toFreeze, tripOf, tripsOf, weekBudget, type Added, type Extra, type List, type ListItem } from '../state/house.ts'
import { deals, seenAt } from '../state/live.ts'
import { lastAsked } from '../state/today.ts'
import { addExtra, alreadyGot, buyFrom, cupboard, editExtra, setPrice, setProduct, setStock, setTrip, tick, tickExtra } from '../state/actions.ts'
import { prefs } from '../state/prefs.ts'
import { Button, Card, Chip, copy, cx, Dot, Empty, HeadMore, IconButton, Meter, PageHead, Price, send, Sheet, ShopName, To, toast, Toggle, useKept, WeekArrows } from './kit.tsx'
import { CardBadge, ShopPrice } from './badges.tsx'
import { go, toTop } from './nav.ts'
import { AskShop, LivePrices, PriceNote, Sources, usePrices } from './live.tsx'

export const AISLES: [Aisle, string][] = [
  ['veg', 'Fruit and Veg'], ['meat', 'Meat'], ['fish', 'Fish'], ['dairy', 'Milk, Cheese and Eggs'], ['chilled', 'Chilled'], ['bakery', 'Bread'], ['tins', 'Tins and Jars'], ['dry', 'Rice, Pasta and Pulses'], ['world', 'World Food'], ['sauces', 'Oils, Sauces and Stock'], ['spices', 'Herbs and Spices'], ['baking', 'Baking and Nuts'], ['frozen', 'Frozen'], ['other', 'Everything Else'],
]

const plural = (w: string) => (/(x|ch)$/.test(w) ? `${w}es` : w === 'loaf' ? 'loaves' : `${w}s`)
/** "2 × 500g packs", "2 packs of 6", "1 tin", "3". */
export function packText(c: PackChoice): string {
  return c.packs.map(({ pack, count }) => (pack.label === 'loose' || pack.label === 'each' ? String(count * pack.size) : sayPack(pack, count * (pack.many ?? 1)))).filter(Boolean).join(' and ')
}
/** The exact products: "2 × Anchor Salted Butter 200g". */
const namedText = (c: PackChoice, beside?: ShopId | null): string => c.packs.map(({ pack, count }) => (pack.product ? `${count * (pack.many ?? 1) > 1 ? `${count * (pack.many ?? 1)} × ` : ''}${called(pack.product, beside)}${/^\d/.test(pack.label) && !pack.picked && !sizeOf(pack.product) ? `, ${pack.label}` : ''}` : packText({ ...c, packs: [{ pack, count }] }))).join(' and ')
/** What to pick up. A loyalty price is only for one product, so then it's named, unless that only says it again: "Onions, Onions 1kg". */
const buyText = (c: PackChoice, i: Ingredient, beside?: ShopId | null) => (c.packs.some(({ pack }) => pack.card && pack.product && !pack.picked) ? [i.many, i.one].reduce((t, n) => t.replace(new RegExp(`(^|× )${n.replace(/[^\w -]/g, '.')} (?=\\d)`, 'gi'), '$1'), namedText(c, beside)) : packText(c))
function sayPack(pack: Pack & { product?: string }, count = 1): string {
  if (pack.size >= ANY_SIZE) return ''
  // The exact product's name already says its size.
  if (pack.product && pack.label === pack.product) return count > 1 ? `${count} of these` : ''
  const of = pack.label.match(/^(\d+) pack$/)
  if (of) return count > 1 ? `${count} packs of ${of[1]}` : `pack of ${of[1]}`
  if (/^\d/.test(pack.label)) return count > 1 ? `${count} × ${pack.label}` : pack.label
  return `${count} ${count > 1 ? plural(pack.label) : pack.label}`
}
export const itemName = (i: Ingredient, halal: boolean) => { const n = shelfName(i); return titleCase(halal && isMeat(i) && !/halal/.test(n) ? `halal ${n}` : n) }
/** The exact product if you've picked one, otherwise what to look for. */
const rowName = (x: ListItem, halal: boolean) => { const p = x.choice?.packs[0].pack; return p?.picked && p.product ? titleCase(p.product) : itemName(x.ing, halal) }
const sourceText = (p: Pick<ShopPack, 'source' | 'at'>) => (p.source === 'you' ? `Your price${p.at ? `, ${nearDate(p.at)}` : ''}` : p.source === 'live' ? `Checked ${p.at ? nearDate(p.at) : 'online'}` : 'Our estimate')
const needText = (i: Ingredient, qty: number) => { const a = amountOf(i, qty, i.unit === 'ea' ? 'ea' : i.unit, prefs().units); return i.unit === 'ea' && !i.packs.length ? '' : a.amount }

/** Ticked things move to the trolley, so someone using a keyboard needs putting on the next one. */
function keepPlace(e: MouseEvent<HTMLElement>) {
  if (e.detail) return
  const all = [...document.querySelectorAll<HTMLElement>('.aisles .tick-btn')]
  const at = all.indexOf(e.currentTarget)
  const next = all[at + 1] ?? all[at - 1]
  setTimeout(() => (next?.isConnected ? next : document.querySelector<HTMLElement>('.page-head h1'))?.focus(), 50)
}

/** Ticked things stay where they are until nobody's ticked anything for a moment, then fold away together. The list never moves under a finger. */
function useHeld() {
  const [held, setHeld] = useState<{ ids: ReadonlySet<string>; going?: boolean }>({ ids: new Set() })
  const waits = useRef<ReturnType<typeof setTimeout>[]>([])
  const stop = () => waits.current.splice(0).forEach(clearTimeout)
  useEffect(() => stop, [])
  // Folding something up needs to know how tall it was.
  useLayoutEffect(() => { if (held.going) for (const e of document.querySelectorAll<HTMLElement>('.aisles .going')) e.style.setProperty('--h', `${e.offsetHeight}px`) }, [held])
  const hold = (id: string) => {
    stop()
    setHeld((h) => ({ ids: new Set(h.going ? [id] : [...h.ids, id]) }))
    waits.current = [setTimeout(() => setHeld((h) => ({ ...h, going: true })), 1100), setTimeout(() => setHeld({ ids: new Set() }), 1360)]
  }
  return { ...held, hold }
}

function Row({ x, say, going, onOpen, onTick }: { x: ListItem; /** Say which shop it's for. */ say?: boolean; going?: boolean; onOpen: () => void; onTick: () => void }) {
  const p = prefs()
  const days = [...new Set(x.uses.map((u) => Number(u.slot[0])))].sort()
  return (
    <li className={cx('buy', x.tick && 'done', x.tick && going && 'going')}>
      <button type="button" className="tick-btn" role="checkbox" aria-checked={!!x.tick} aria-label={`${x.ing.many}: ${x.tick ? 'bought' : 'not bought yet'}`} onClick={(e) => { keepPlace(e); onTick() }}><span className="tick" aria-hidden>{x.tick && <Check size={17} strokeWidth={3.2} />}</span></button>
      <button type="button" className="buy-body" onClick={onOpen}>
        <span className="grow"><b>{rowName(x, p.halal.on)}</b><span className="soft small-text block">{say && x.shop && <span className="at-shop"><Dot shop={x.shop} />{shopBy[x.shop].name} · </span>}{facts([x.short ? `${needText(x.ing, x.short)} more` : x.choice && buyText(x.choice, x.ing, say ? x.shop : null), days.length < 5 ? days.map((d) => DAYS_SHORT[d]).join(', ') : 'most nights', !x.tick && x.options.find((o) => o.shop === x.shop)?.unsure && 'may not have it'])}</span></span>
        {x.cost > 0 ? <ShopPrice n={x.cost} shop={x.shop!} card={!x.tick && needsCard(x.choice)} guess={x.choice?.packs[0].pack.source === 'estimate'} /> : <span className="soft small-text">No price</span>}
      </button>
    </li>
  )
}

function ExtraRow({ e, shop, say, going, onEdit, onTick }: { e: Added; shop: ShopId; /** Say which shop it's for. */ say?: boolean; going?: boolean; onEdit: () => void; onTick: () => void }) {
  return (
    <li className={cx('buy', e.tick && 'done', e.tick && going && 'going')}>
      <button type="button" className="tick-btn" role="checkbox" aria-checked={!!e.tick} aria-label={`${e.name}: ${e.tick ? 'bought' : 'not bought yet'}`} onClick={(ev) => { keepPlace(ev); onTick() }}><span className="tick" aria-hidden>{e.tick && <Check size={17} strokeWidth={3.2} />}</span></button>
      <button type="button" className="buy-body" onClick={onEdit}><span className="grow"><b>{e.name}</b><span className="soft small-text block">{say && <span className="at-shop"><Dot shop={shop} />{shopBy[shop].name} · </span>}{facts([e.note, e.kilo && 'price for a kilo', e.every ? 'every week' : 'you added this', e.checked && `checked ${nearDate(e.checked)}`])}</span></span>{e.price ? <ShopPrice n={e.price} shop={shop} card={e.card} /> : <span className="soft small-text">No price</span>}</button>
    </li>
  )
}

/** Searches a shop's list, with anything a check just found for it that goes by another name. */
function searchShop(items: ShopItem[], shop: ShopId, q: string, o: Parameters<typeof searchItems>[2] = {}): ShopItem[] {
  const hits = searchItems(items, q, o), got = lastAsked(shop, q)
  if (!got?.found.length) return hits
  const ids = new Set(got.found.map(seenId)), had = new Set(hits)
  return [...hits, ...items.filter((i) => i.deal && ids.has(i.deal.id) && !had.has(i) && !(o.halal && i.avoid) && !(o.halalOnly && !i.halal) && !(o.aisle && i.aisle !== o.aisle))]
}

const NONE: Sighting[] = []
/** Loads a shop's products when they're needed, with the prices we know. */
export function useItems(shop: ShopId | null) {
  const [state, set] = useState<{ shop: ShopId | null; items: ShopItem[]; bad?: boolean }>({ shop: null, items: [] })
  useEffect(() => {
    if (!shop || !hasItems(shop)) return
    let on = true
    loadItems(shop).then((items) => { if (on) set({ shop, items }) }, () => { if (on) set({ shop, items: [], bad: true }) })
    return () => { on = false }
  }, [shop])
  const seen = shop ? seenAt(shop) : NONE, by = shop ? deals() : null
  const items = useMemo(() => (by && state.shop === shop ? withDeals(state.items, seen, (f) => by.get(seenId(f))!) : []), [state, shop, seen, by])
  return { items, loading: !!shop && hasItems(shop) && state.shop !== shop, bad: state.shop === shop && !!state.bad }
}

function AddSheet({ week, shop, edit, onClose }: { week: WeekId; shop: ShopId; edit?: Added; onClose: () => void }) {
  const [name, setName] = useState(edit?.name ?? '')
  const [price, setP] = useState(edit?.price ? edit.price.toFixed(2) : '')
  const [every, setEvery] = useState(!!edit?.every)
  const [card, setCard] = useState(!!edit?.card)
  const [at, setAt] = useState<ShopId>(edit?.shop ?? shop)
  const [picked, setPicked] = useState<ShopItem | null>(null)
  const [seen, setSeen] = useState(edit?.seen)
  const { items } = useItems(hasItems(at) ? at : null)
  const deal = seen ? deals().get(seen) : undefined
  const asChecked = !!deal && Number(price) === deal.price
  const choose = (i: ShopItem) => { setName(fullName(i)); setPicked(i); setSeen(i.deal?.id); if (i.deal) { setP(i.deal.price.toFixed(2)); setCard(!!i.deal.full) } }
  /** A checked price only goes with the product it's for. */
  const forget = () => { setPicked(null); setSeen(undefined); if (asChecked) { setP(''); setCard(false) } }
  const q = useDeferredValue(name)
  const p = prefs()
  /** Something that's on the list with no price can be found again under the name it's got. */
  const same = q === edit?.name, find = !picked && !seen && !(same && edit?.price)
  const hits = useMemo(() => (q.trim().length > 1 && !picked && (!same || lastAsked(at, q)) ? searchShop(items, at, q, { halal: p.halal.on, most: 12 }) : []), [items, at, q, picked, same, p.halal.on])
  const save = (i?: ShopItem) => {
    const n = (i ? fullName(i) : name).trim()
    if (!n) return
    const code = (i ?? picked)?.code ?? edit?.code
    const e: Extra = { name: n, shop: at, week: edit?.week ?? week, ...(Number(price) > 0 && !asChecked ? { price: Number(price), ...(card && shopBy[at].card ? { card } : {}) } : {}), ...(every ? { every } : {}), ...(seen ? { seen } : code ? { code } : {}) }
    const undo = edit ? editExtra(edit.id, e) : addExtra(e)
    onClose()
    toast(edit ? 'Saved' : `${titleCase(n)} added`, undo)
  }
  return (
    <Sheet tall={!edit} title={edit ? 'Change It' : 'Add to the List'} onClose={onClose} foot={<>{edit && <Button look="danger" icon={Trash2} onClick={() => { const undo = editExtra(edit.id, null); onClose(); toast(`${edit.name} removed`, undo) }}>Remove</Button>}<Button wide icon={edit ? Check : Plus} disabled={!name.trim()} onClick={() => save()}>{edit ? 'Save' : 'Add'}</Button></>}>
      <div className="chips scroll" role="group" aria-label="Shop">{shopsOf(p).filter((s) => !shopBy[s].meatOnly).map((s) => <Chip key={s} on={at === s} onClick={() => { if (at !== s) forget(); setAt(s) }}>{shopBy[s].name}</Chip>)}</div>
      <div className="field"><label htmlFor="x-name">What Do You Need?</label><input id="x-name" value={name} autoComplete="off" placeholder="Milk, bananas, squash…" maxLength={90} onChange={(e) => { setName(e.target.value); forget() }} onKeyDown={(e) => { if (e.key === 'Enter') save() }} /></div>
      {find && <AskShop shop={at} q={q} found={hits.filter((i) => i.deal).length} />}
      {hits.length > 0 && <ul className="products" aria-label={`Sold at ${shopBy[at].name}`}>{hits.map((i) => <li key={i.code}><button type="button" onClick={() => choose(i)}><ProductText i={i} shop={at} /></button></li>)}</ul>}
      <div className="row"><div className="field grow"><label htmlFor="x-price">Price (Optional)</label><div className="pound"><span aria-hidden>£</span><input id="x-price" inputMode="decimal" value={price} placeholder="0.00" onChange={(e) => setP(e.target.value.replace(/[^\d.]/g, ''))} /></div></div></div>
      {asChecked ? <p className="soft small-text">Checked {nearDate(deal!.at)}{deal!.said === PER_KG && ', for a kilo'}. We’ll keep it up to date.<DealLine d={deal!} shop={at} /></p> : Number(price) > 0 && <CardToggle shop={at} on={card} onChange={setCard} />}
      <Toggle label="We Buy This Every Week" on={every} onChange={setEvery} />
    </Sheet>
  )
}
/** For a price somebody types in: whether it's the loyalty one. */
function CardToggle({ shop, on, onChange }: { shop: ShopId; on: boolean; onChange: (on: boolean) => void }) {
  const card = shopBy[shop].card
  return card && prefs().cards.includes(shop) ? <div className="card-toggle"><CardBadge shop={shop} quiet /><Toggle label={`That’s the ${card.name} Price`} on={on} onChange={onChange} /></div> : null
}
/** One product in a list, with its price when that's been checked. */
const ProductText = ({ i, shop }: { i: ShopItem; shop: ShopId }) => <><span className="grow"><b>{titleCase(i.name)}</b><span className="soft small-text block">{facts([i.brand, i.deal?.said === PER_KG ? 'price per kilo' : sizeText(i), i.deal && `checked ${nearDate(i.deal.at)}`])}</span>{i.deal && <DealLine d={i.deal} shop={shop} />}<ItemFlags i={i} /></span>{i.deal && <ShopPrice n={i.deal.price} shop={shop} card={!!i.deal.full} />}</>
const DealLine = ({ d, shop }: { d: Deal; shop: ShopId }) => <OfferLine shop={shop} cost={d.price} off={d.full ? d.full - d.price : 0} could={d.offer ? d.price - d.offer : 0} until={d.until} multi={d.multi} />
const fullName = (i: ShopItem) => titleCase(`${i.name}${sizeText(i) ? ` ${sizeText(i)}` : ''}`)
export const ItemFlags = ({ i }: { i: ShopItem }) => i.halal ? <span className="tag good">Halal</span> : i.avoid ? <span className="tag bad">{i.avoid === 'pork' ? 'Pork or Gelatine' : 'Contains Alcohol'}</span> : i.meat && prefs().halal.on ? <span className="tag">Check It’s Halal</span> : null

/** Picks the exact product a household buys for an ingredient. */
function ProductSheet({ ing, shop, onClose }: { ing: Ingredient; shop: ShopId; onClose: () => void }) {
  const { items, loading, bad } = useItems(shop)
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<ShopItem | null>(null)
  const [price, setP] = useState('')
  const [card, setCard] = useState(false)
  const [size, setSize] = useState('')
  const p = prefs()
  const found = useDeferredValue(q)
  const typed = found.trim().length > 1
  const hits = useMemo(() => (typed ? searchShop(items, shop, found, { halal: p.halal.on, near: nearFor(ing), most: 60 }) : itemsFor(items, ing, { halal: p.halal.on, most: 40 })), [items, shop, found, typed, ing, p.halal.on])
  const unit = ing.unit === 'ea' ? 'ea' : ing.unit
  const use = (p: Product) => { const undo = setProduct(shop, ing.id, { ...p, at: new Date().toISOString() }); onClose(); toast('We’ll use that one from now on', undo) }
  const choose = (i: ShopItem) => {
    // One with a checked price has nothing left to ask.
    const s = i.deal && itemSize(ing, i.deal.said ?? sizeText(i), i.deal.name)
    if (i.deal && s) return use({ name: fullName(i), brand: i.brand, size: s.size, seen: i.deal.id, ...(/^\d+$/.test(i.code) ? { code: i.code } : {}) })
    setPick(i); setSize(i.size && (i.unit === unit || (unit === 'g' && i.unit === 'ml') || (unit === 'ml' && i.unit === 'g')) ? String(i.size) : unit === 'ea' && i.size && i.unit === 'g' && ing.each ? String(Math.max(1, Math.round(i.size / ing.each))) : '') }
  const save = () => use({ code: pick!.code, name: fullName(pick!), brand: pick!.brand, size: Number(size), ...(Number(price) > 0 ? { price: Number(price), ...(card ? { card } : {}) } : {}) })
  return (
    <Sheet tall title={pick ? 'Is This Right?' : `${titleCase(shelfName(ing))} at ${shopBy[shop].name}`} onClose={onClose}
      head={!pick && <div className="sheet-tools"><div className="search"><Search size={19} aria-hidden /><input type="search" aria-label={`Search ${whose(shopBy[shop].name)} products`} placeholder={`Search ${whose(shopBy[shop].name)} products`} value={q} onChange={(e) => setQ(e.target.value)} /></div></div>}
      foot={pick && <><Button look="quiet" onClick={() => setPick(null)}>Back</Button><Button wide icon={Check} disabled={!(Number(size) > 0)} onClick={save}>Use This One</Button></>}>
      {pick ? (
        <>
          <p><b>{titleCase(pick.name)}</b><span className="soft block">{pick.brand}</span></p>
          <ItemFlags i={pick} />
          <div className="field"><label htmlFor="p-size">{unit === 'ea' ? 'How Many in the Pack?' : `Pack Size in ${unit === 'g' ? 'Grams' : 'ml'}`}</label><input id="p-size" inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value.replace(/[^\d.]/g, ''))} /></div>
          <div className="field"><label htmlFor="p-price">Price (Optional)</label><div className="pound"><span aria-hidden>£</span><input id="p-price" inputMode="decimal" value={price} placeholder="0.00" onChange={(e) => setP(e.target.value.replace(/[^\d.]/g, ''))} /></div></div>
          {Number(price) > 0 && <CardToggle shop={shop} on={card} onChange={setCard} />}
        </>
      ) : loading ? <p className="soft center" role="status">Fetching {whose(shopBy[shop].name)} products…</p> : bad ? <p className="warn">We couldn’t fetch the products. Check you’re online and try again.</p> : (
        <>
          {typed && <AskShop shop={shop} q={found} found={hits.filter((i) => i.deal).length} />}
          <ul className="products">{hits.map((i) => <li key={i.code}><button type="button" onClick={() => choose(i)}><ProductText i={i} shop={shop} /></button></li>)}</ul>
          {!hits.length && (typed ? <p className="soft center">Nothing matches. Try fewer words.</p> : <Empty icon={Search} title={`No ${titleCase(shelfName(ing))} Found`}><p className="soft">Our list of {whose(shopBy[shop].name)} products has gaps, so it may still sell it. Try a search, or buy it somewhere else.</p></Empty>)}
        </>
      )}
    </Sheet>
  )
}

function ItemSheet({ x, week, onClose }: { x: ListItem; week: WeekId; onClose: () => void }) {
  const p = prefs()
  const i = x.ing
  const [fix, setFix] = useState<ShopId | null>(null)
  const [product, setProductFor] = useState<ShopId | null>(null)
  const names = new Map(dishesOf(week).map((d) => [d.recipe.id, d.recipe.title]))
  const at = x.shop ?? x.options[0]?.shop
  const pinned = x.options.length > 1
  const chosen = at ? book().products.get(`${at}:${i.id}`) : undefined
  const left = x.left > 0 && x.status === 'buy' && !i.staple ? x.left : 0
  const fewer = i.unit === 'ea' && x.choice && x.choice.size < ANY_SIZE ? Math.floor(x.choice.size + x.have + 0.01) : Infinity
  return (
    <Sheet title={itemName(i, p.halal.on)} onClose={onClose}>
      <ul className="uses">{x.uses.map((u, k) => <li key={k}><b>{DAYS_SHORT[Number(u.slot[0])]}</b><To to={`/recipe/${u.recipe}/${week}/${u.slot}`} className="grow">{names.get(u.recipe)}</To><span className="soft">{needText(i, u.qty)}</span></li>)}</ul>
      {x.have > 0 && <p className="note small-text">You should have {needText(i, x.have)} already.</p>}
      {fewer < x.need - 0.2 && <p className="soft small-text">The dinners add up to {needText(i, x.need)}, but {fewer} will do.</p>}
      {left > 0 && needText(i, left) && <p className="soft small-text">About {needText(i, left)} will be left over{i.keeps >= 7 ? ', and it keeps, so next week’s dinners can use it' : i.freezes ? '. It freezes well' : ''}.</p>}
      {p.halal.on && CHECK[i.id] && <p className="note small-text"><Info size={16} aria-hidden /> {CHECK[i.id]}</p>}

      <h3>{i.homemade ? 'How to Mix It' : 'Where to Buy It'}</h3>
      {i.homemade ? <div className="mix"><HowToMix id={i.id} /></div> : x.options.length ? (
        <ul className="offers">
          {x.options.map((o) => { const s = o.choice.packs[0].pack; const here = o.shop === x.shop; return (
            <li key={o.shop} className={cx(here && 'here')}>
              <button type="button" className="offer" disabled={!pinned} aria-pressed={here} onClick={() => { const undo = buyFrom(week, i.id, o.shop); toast(`Moved to ${shopBy[o.shop].name}`, undo) }}><span className="radio" aria-hidden /><span className="grow"><ShopName shop={o.shop} /><span className="soft small-text block">{facts([namedText(o.choice, o.shop), sourceText(s)])}</span><CardLine shop={o.shop} choice={o.choice} better={withCard(packsAt(i, o.shop, bookFor(week)), o.choice, x.buy, canMiss(i, x.buy))} />{o.unsure && <span className="soft small-text block">May not have it</span>}</span>{o.choice.cost > 0 ? <ShopPrice n={o.choice.cost} shop={o.shop} card={needsCard(o.choice)} guess={s.source === 'estimate'} /> : <span className="soft">No price</span>}</button>
              <IconButton icon={Pencil} size={18} label={`Correct the price at ${shopBy[o.shop].name}`} onClick={() => setFix(fix === o.shop ? null : o.shop)} />
              {fix === o.shop && <FixPrice ing={i} shop={o.shop} onDone={() => setFix(null)} />}
            </li>
          ) })}
        </ul>
      ) : <p className="warn">{isMeat(i) && p.halal.on && !p.halal.shops.length ? <>You haven’t said where you buy halal meat. <To to="/you/shops">Choose now</To>.</> : <>None of your shops usually sell this. {SHOPS.filter((s) => sells(s, i, { on: false, shops: [] }) && !s.meatOnly).slice(0, 4).map((s) => s.name).join(', ')} do.</>}</p>}

      <LivePrices ing={i} />

      <ul className="menu">
        <li><button type="button" onClick={() => { const undo = i.staple ? cupboard(i.id, true) : alreadyGot(week, i.id, true); onClose(); toast('Off the list', undo) }}><Check aria-hidden />We’ve Already Got It</button></li>
        {at && hasItems(at) && <li><button type="button" onClick={() => setProductFor(at)}><Store aria-hidden />{chosen ? 'Change' : 'Choose'} the Exact Product at {shopBy[at].name}</button></li>}
        {at && chosen && <li><button type="button" onClick={() => { const undo = setProduct(at, i.id, null); toast('Back to any brand', undo) }}><Repeat aria-hidden />Any Brand Will Do</button></li>}
        {at && shopBy[at].search && <li><a href={x.choice?.packs[0].pack.url ?? shopBy[at].search!(i.one.replace(/^halal /, ''))} target="_blank" rel="noreferrer"><ExternalLink aria-hidden />See It on {whose(shopBy[at].name)} Website</a></li>}
      </ul>
      {product && <ProductSheet ing={i} shop={product} onClose={() => setProductFor(null)} />}
    </Sheet>
  )
}

/** What it is without the loyalty card, or what it could be with one. */
function OfferLine({ shop, cost, off, could, card, until, multi }: { shop: ShopId; cost: number; /** What the card takes off. */ off: number; /** What it would take off, if they had it. */ could: number; card?: boolean; until?: string; multi?: Multi }) {
  const need = shopBy[shop].card?.need, day = until && nearDate(until)
  if (multi) return <span className={multi.card ? 'small-text card-line' : 'soft small-text block'}>{multi.card && <CardBadge shop={shop} quiet />}{multi.n} for {money(multi.price)}{multi.card && ` with ${need}`}{day && !/20\d\d/.test(day) && ` until ${day}`}</span>
  if (!need) return null
  if (off > 0) return <span className="soft small-text block">{money(cost + off)} without {need}{day && `, offer ends ${day}`}</span>
  if (card) return <span className="soft small-text block">With {need}</span>
  return could > 0 ? <span className="small-text card-line"><CardBadge shop={shop} quiet />{money(cost - could)} with {need}{day && ` until ${day}`}</span> : null
}
function CardLine({ shop, choice, better }: { shop: ShopId; choice: PackChoice; /** The best buy there with the card, if they had it. */ better: PackChoice | null }) {
  const many = choice.packs.find((p) => p.pack.many && !p.pack.card)?.pack
  return <OfferLine shop={shop} cost={choice.cost} off={cardSaves(choice)} could={better ? choice.cost - better.cost : 0} card={needsCard(choice)} until={(better ?? choice).packs.map((p) => p.pack.until).filter(Boolean).sort()[0]} multi={many && !better ? { n: many.many!, price: many.price } : undefined} />
}

function FixPrice({ ing: i, shop, onDone }: { ing: Ingredient; shop: ShopId; onDone: () => void }) {
  const packs = packsAt(i, shop, book()).filter((k) => !k.many)
  const [card, setCard] = useState(packs.some((k) => k.card))
  const [v, setV] = useState<Record<number, string>>({})
  const save = () => {
    const undos = Object.entries(v).filter(([, t]) => Number(t) > 0).map(([size, t]) => setPrice(shop, i.id, Number(size), Math.round(Number(t) * 100) / 100, card))
    onDone()
    if (undos.length) toast('Thanks, we’ll remember that', () => undos.forEach((u) => u()))
  }
  return (
    <form className="fix" onSubmit={(e) => { e.preventDefault(); save() }}>
      {packs.map((k) => <div key={k.size} className="row"><label className="grow" htmlFor={`fix-${k.size}`}>{k.product ? called(k.product, shop) : titleCase(k.label === 'loose' ? 'Each' : sayPack(k) || i.many)}{k.source === 'you' && <button type="button" className="text-link small-text" onClick={() => { const undo = setPrice(shop, i.id, k.size, null); toast('Back to our estimate', undo) }}>Use Our Estimate</button>}</label><div className="pound"><span aria-hidden>£</span><input id={`fix-${k.size}`} inputMode="decimal" placeholder={k.price ? k.price.toFixed(2) : '0.00'} value={v[k.size] ?? ''} onChange={(e) => setV({ ...v, [k.size]: e.target.value.replace(/[^\d.]/g, '') })} /></div></div>)}
      {Object.values(v).some((t) => Number(t) > 0) && <CardToggle shop={shop} on={card} onChange={setCard} />}
      <Button small look="deep" type="submit">Save {packs.length > 1 ? 'Prices' : 'Price'}</Button>
    </form>
  )
}

function TripSheet({ week, onClose }: { week: WeekId; onClose: () => void }) {
  const p = prefs()
  const trips = tripsOf(week)
  const best = [1, 2, 3].flatMap((n) => trips.filter((t) => t.shops.filter((s) => !shopBy[s].meatOnly).length === n).slice(0, n === 1 ? 6 : 3))
  const now = listOf(week)
  const used = now.shops.filter((s) => !shopBy[s.shop].meatOnly).map((s) => s.shop).sort().join()
  const least = Math.min(...best.filter((t) => t.missing === Math.min(...best.map((b) => b.missing))).map((t) => t.total))
  const pick = (shops: ShopId[] | null) => { const undo = setTrip(week, shops); onClose(); toast(shops ? `Shopping at ${shops.map((s) => shopBy[s].name).join(' and ')}` : 'Back to our pick', undo) }
  return (
    <Sheet title="Where Shall We Shop?" onClose={onClose} foot={tripOf(week) && <Button look="quiet" wide onClick={() => pick(null)}>Let the App Choose</Button>}>
      <p className="soft">The same list, priced on different trips. More stops can cost less.{best.some((t) => t.cards.length > 0) && ' A badge means the total counts on that loyalty card.'}</p>
      <ul className="trips">
        {best.sort((a, b) => a.missing - b.missing || a.total - b.total).map((t) => { const markets = t.shops.filter((s) => !shopBy[s].meatOnly); const on = [...markets].sort().join() === used; return (
          <li key={t.shops.join()}><button type="button" className={cx('trip', on && 'on')} aria-pressed={on} onClick={() => pick(markets)}><span className="radio" aria-hidden /><span className="grow"><span className="trip-shops">{t.shops.map((s) => <span key={s} className="shop-name"><ShopName shop={s} />{t.cards.includes(s) && <CardBadge shop={s} />}</span>)}</span>{t.missing > 0 && <span className="soft small-text block">Won’t have {t.missing} {t.missing === 1 ? 'thing' : 'things'}</span>}{t.total <= least + 0.005 && !t.missing && <span className="tag good">Cheapest</span>}</span><Price n={t.total} /></button></li>
        ) })}
      </ul>
      <p className="soft small-text">{p.maxShops < 2 || p.shops.length < 2 ? 'We pick the cheapest one.' : p.minSaving ? `We only use another supermarket when it saves £${p.minSaving} or more.` : 'We use the shops you picked, and put each thing where it’s cheapest.'} <To to="/you/shops" className="text-link">Change that</To></p>
    </Sheet>
  )
}

/** What none of the household's shops have, and where to try. */
const elsewhere = (list: List) => list.items.filter((x) => (list.missing.includes(x.id) || x.status === 'make') && !x.tick)
const tryAt = (i: Ingredient) => (isMeat(i) ? 'Say where you buy halal meat' : i.homemade ? 'Mix your own, or try a Somali grocer' : `Try ${SHOPS.filter((s) => sells(s, i, { on: false, shops: [] }) && !s.meatOnly && !prefs().shops.includes(s.id)).slice(0, 3).map((s) => s.name).join(', ')}`)

export function listText(list: List, week: WeekId): string {
  const p = prefs()
  const out: string[] = [`Shopping for ${weekRange(week)}`]
  for (const s of list.shops) {
    out.push('', shopBy[s.shop].name.toUpperCase())
    for (const x of list.items) if (x.shop === s.shop && x.status === 'buy' && !x.tick) out.push(`- ${rowName(x, p.halal.on)}${x.choice && buyText(x.choice, x.ing, s.shop) ? `, ${buyText(x.choice, x.ing, s.shop)}` : ''}${needsCard(x.choice) ? ` (${shopBy[s.shop].card!.name} price)` : ''}`)
    for (const e of list.extras) if (e.shop === s.shop && !e.tick) out.push(`- ${e.name}${e.card ? ` (${shopBy[s.shop].card!.name} price)` : ''}`)
  }
  const none = elsewhere(list)
  if (none.length) out.push('', 'NOT USUALLY AT YOUR SHOPS', ...none.map((x) => `- ${itemName(x.ing, p.halal.on)}${isMeat(x.ing) ? '' : `. ${tryAt(x.ing)}`}`))
  return out.join('\n')
}

/** The list on paper, a section for each shop, so each one can be done in one trip. */
function Paper({ list, only }: { list: List; only: ShopId | 'all' }) {
  const p = prefs()
  return (
    <div className="paper" aria-hidden>
      {list.shops.filter((s) => only === 'all' || s.shop === only).map((s) => {
        const rows = list.items.filter((x) => x.shop === s.shop && x.status === 'buy' && !x.tick)
        const extras = list.extras.filter((e) => (e.shop ?? p.shops[0]) === s.shop && !e.tick)
        return rows.length + extras.length > 0 && (
          <section key={s.shop}>
            <h2>{shopBy[s.shop].name}<span>{money(s.total)}</span></h2>
            <div>
              {AISLES.map(([a, name]) => { const here = rows.filter((x) => x.ing.aisle === a); return here.length > 0 && <div key={a}><h3>{name}</h3><ul>{here.map((x) => <li key={x.id}><span className="grow"><b>{rowName(x, p.halal.on)}</b><small>{x.short ? `${needText(x.ing, x.short)} more` : x.choice && buyText(x.choice, x.ing, s.shop)}</small></span>{x.cost > 0 && <span className="shop-price">{needsCard(x.choice) && <CardBadge shop={s.shop} quiet />}{money(x.cost)}</span>}</li>)}</ul></div> })}
              {extras.length > 0 && <div><h3>Added by You</h3><ul>{extras.map((e) => <li key={e.id}><span className="grow"><b>{e.name}</b>{e.note && <small>{e.note}</small>}</span>{!!e.price && <span className="shop-price">{e.card && <CardBadge shop={s.shop} quiet />}{money(e.price)}</span>}</li>)}</ul></div>}
            </div>
          </section>
        )
      })}
      {only === 'all' && elsewhere(list).length > 0 && <section><h2>Not Usually at Your Shops</h2><div><ul>{elsewhere(list).map((x) => <li key={x.id}><span className="grow"><b>{itemName(x.ing, p.halal.on)}</b>{!isMeat(x.ing) && <small>{tryAt(x.ing)}</small>}</span></li>)}</ul></div></section>}
    </div>
  )
}

export function ShoppingPage({ week }: { week: WeekId }) {
  const list = listOf(week)
  const p = prefs()
  const [tab, setTab] = useKept<ShopId | 'all'>(`tab:${week}`, 'all')
  const [open, setOpen] = useState<string | null>(null)
  const [add, setAdd] = useState<boolean | string>(false)
  const [trip, setTrips] = useState(false)
  const [sharing, setSharing] = useState(false)
  const shown = tab !== 'all' && list.shops.some((s) => s.shop === tab) ? tab : 'all'
  const total = list.total + list.extrasTotal
  /** Anyone with more than one shop needs telling which each thing is for, even when it's all at the same one. */
  const say = shopsOf(p).length > 1
  const inTab = (s: ShopId | null | undefined) => shown === 'all' || s === shown
  const { ids: held, going, hold } = useHeld()
  const buying = list.items.filter((x) => x.status === 'buy' && x.shop && inTab(x.shop)), extras = list.extras.filter((e) => inTab(e.shop))
  const staying = (id: string, ticked: unknown) => !ticked || held.has(id)
  const todo = buying.filter((x) => staying(x.id, x.tick)), done = buying.filter((x) => !staying(x.id, x.tick))
  const added = extras.filter((e) => staying(`+${e.id}`, e.tick)), got = extras.filter((e) => !staying(`+${e.id}`, e.tick))
  const row = (y: ListItem) => <Row key={y.id} x={y} say={say} going={going} onOpen={() => setOpen(y.id)} onTick={() => { if (!y.tick) hold(y.id); tick(week, y) }} />
  const extraRow = (e: Added) => <ExtraRow key={e.id} e={e} shop={e.shop ?? p.shops[0]} say={say} going={going} onEdit={() => setAdd(e.id)} onTick={() => { if (!e.tick) hold(`+${e.id}`); tickExtra(week, e, e.shop ?? p.shops[0]) }} />
  const aisle = (key: string, name: string, rows: { tick?: unknown }[], list: ReactNode) => { const left = rows.filter((y) => !y.tick).length; return rows.length > 0 && <Card key={key} className={cx('aisle', going && !left && 'going')}><h2>{name}{left > 0 && <span>{left}</span>}</h2><ul>{list}</ul></Card> }
  const home = list.items.filter((x) => x.status !== 'buy' && x.status !== 'make')
  const missing = elsewhere(list)
  const x = open ? list.items.find((y) => y.id === open) : undefined
  const edit = typeof add === 'string' ? list.extras.find((e) => e.id === add) : undefined
  const markets = list.shops.filter((s) => !shopBy[s.shop].meatOnly).length
  // Counted over what's been ticked off as well, or the note would go halfway round and everything under it would jump.
  const off = buying.reduce((n, y) => n + cardSaves(y.choice), 0)
  const cards = [...new Set(buying.filter((y) => cardSaves(y.choice) > 0).map((y) => y.shop!))]
  const freeze = toFreeze(week).filter((x) => daysBetween(x.bought, todayIso()) <= 1)
  const empty = !list.items.length && !list.extras.length
  usePrices(list)
  const ended = useRef(false)
  useEffect(() => { if (list.count > 0 && list.done === list.count && !ended.current) { ended.current = true; toast('That’s everything. Well shopped.') } else if (list.done < list.count) ended.current = false }, [list.count, list.done])
  const share = (how: 'share' | 'copy' | 'print') => {
    setSharing(false)
    if (how === 'print') return setTimeout(() => print(), 50)
    const text = listText(list, week)
    return how === 'share' ? send({ title: 'Shopping List', text }, 'List copied') : copy(text, 'List copied')
  }
  return (
    <div className="shopping">
      <PageHead title="Shopping" sub={`${weekName(week)}${weekName(week).includes('–') ? '' : `, ${weekRange(week)}`}`} tools={<WeekArrows week={week} to="shopping" />}>
        {!empty && list.shops.length > 1 && <div className="shop-tabs scroll" role="tablist" aria-label="Shops">
          {[{ id: 'all' as const, name: 'All', n: list.count - list.done, t: 0 }, ...list.shops.map((s) => ({ id: s.shop, name: shopBy[s.shop].name, n: list.items.filter((y) => y.shop === s.shop && y.status === 'buy' && !y.tick).length + list.extras.filter((e) => e.shop === s.shop && !e.tick).length, t: s.total }))].map((t) => <button key={t.id} type="button" role="tab" aria-selected={shown === t.id} onClick={() => setTab(t.id)}>{t.id !== 'all' && <Dot shop={t.id} />}<span><b>{t.name}</b><small>{t.n ? `${t.n} left` : 'Done'}{t.id !== 'all' && `, ${money(t.t)}`}</small></span></button>)}
        </div>}
      </PageHead>
      <main id="main" className="stack">
        {!empty && <HeadMore><div className="money"><div className="row"><span className="grow"><b className="total">{money(total)}</b>{list.extrasTotal > 0 ? ` with ${money(list.extrasTotal)} of extras` : ` of £${Math.round(weekBudget(week))}`}</span><span>{list.done} of {list.count} in the trolley</span></div><Meter value={list.done} max={list.count * 1.1} label={`${list.done} of ${list.count} bought`} /></div></HeadMore>}
        {empty ? <Empty icon={ShoppingBasket} title="Nothing to Buy Yet"><p className="soft">Plan some dinners and the list writes itself.</p><Button onClick={() => go(`/plan/${week}`)}>Plan the Week</Button><Button look="quiet" icon={Plus} onClick={() => setAdd(true)}>Add Something</Button></Empty> : <>
          <div className="row tools"><Button look="deep" small icon={Plus} onClick={() => setAdd(true)}>Add</Button><Button look="quiet" small icon={ArrowLeftRight} onClick={() => setTrips(true)}>Compare Shops</Button><span className="grow" /><IconButton icon={Share2} label="Share or print the list" onClick={() => setSharing(true)} /></div>
          {markets > 1 && list.saving >= 0.5 && <p className="note">Shopping at {markets > 2 ? `all ${markets === 3 ? 'three' : markets}` : 'both'} saves you {money(list.saving)} this week.</p>}
          {off >= 0.1 && <p className="note card-note"><span className="badges">{cards.map((s) => <CardBadge key={s} shop={s} quiet />)}</span><span>You save {money(off)} with {andList(cards.map((s) => shopBy[s].card!.need))}.</span></p>}
          {missing.length > 0 && <Card className="aisle"><h2>Not Usually at Your Shops</h2><ul>{missing.map((y) => <li key={y.id} className="buy"><button type="button" className="buy-body" onClick={() => setOpen(y.id)}><span className="grow"><b>{itemName(y.ing, p.halal.on)}</b><span className="soft small-text block">{tryAt(y.ing)}</span></span><ChevronRight size={20} aria-hidden /></button></li>)}</ul></Card>}
          <Paper list={list} only={shown} />
          <div className="aisles">
            {AISLES.map(([a, name]) => { const rows = todo.filter((y) => y.ing.aisle === a); return aisle(a, name, rows, rows.map(row)) })}
            {aisle('added', 'Added by You', added, added.map(extraRow))}
          </div>
          {done.length + got.length > 0 && <details className="card aisle folded" open={list.done === list.count}><summary><h2>In the Trolley<span>{done.length + got.length}</span></h2><ChevronDown aria-hidden /></summary><ul>{done.map(row)}{got.map(extraRow)}</ul></details>}
          {freeze.length > 0 && <p className="note"><Snowflake size={17} aria-hidden /> Freeze when you get home: {andList(freeze.map((x) => `${shelfName(x.ing)} (for ${DAYS[x.night.day]})`))}.</p>}
          {home.length > 0 && <details className="card aisle folded"><summary><h2>Already at Home<span>{home.length}</span></h2><ChevronDown aria-hidden /></summary><ul>{home.map((y) => <li key={y.id} className="buy"><span className="buy-body"><span className="grow"><b>{titleCase(y.ing.many)}</b><span className="soft small-text block">{y.status === 'cupboard' ? 'In the cupboard' : needText(y.ing, y.need) ? `You need ${needText(y.ing, y.need)}` : ''}</span></span><Button look="quiet" small onClick={() => { const undo = y.status === 'cupboard' ? cupboard(y.id, false) : both(alreadyGot(week, y.id, false), setStock(y.id, null, `${week < thisWeek() ? thisWeek() : week}`)); toast(`${titleCase(y.ing.many)} is on the list`, undo) }}>We’re Out</Button></span></li>)}</ul></details>}
          {list.spare.length > 0 && <details className="card aisle folded"><summary><h2>Bought but Not on the Menu<span>{list.spare.length}</span></h2><ChevronDown aria-hidden /></summary><ul>{list.spare.map((y) => <li key={y.ing.id} className="buy"><span className="buy-body"><span className="grow"><b>{titleCase(y.ing.many)}</b><span className="soft small-text block">{weightOrCount(y.ing, y.tick.q)}</span></span><To to={`/discover?with=${y.ing.id}`} className="btn quiet small">Use It Up</To></span></li>)}</ul></details>}
          <p className="soft small-text center">{list.used > 0 && <>About {money(list.used)} of this gets eaten this week. </>}<PriceNote list={list} /><To to="/you/prices" className="text-link">How Prices Work</To></p>
        </>}
      </main>
      {x && <ItemSheet x={x} week={week} onClose={() => setOpen(null)} />}
      {add && <AddSheet week={week} shop={shown !== 'all' && !shopBy[shown].meatOnly ? shown : list.shops.find((s) => !shopBy[s.shop].meatOnly)?.shop ?? p.shops[0] ?? 'tesco'} edit={edit} onClose={() => setAdd(false)} />}
      {trip && <TripSheet week={week} onClose={() => setTrips(false)} />}
      {sharing && <Sheet title="Share the List" onClose={() => setSharing(false)}><ul className="menu">{'share' in navigator && <li><button type="button" onClick={() => void share('share')}><Share2 aria-hidden />Send It to Someone</button></li>}<li><button type="button" onClick={() => void share('copy')}><ListChecks aria-hidden />Copy as Text</button></li><li><button type="button" onClick={() => void share('print')}><Printer aria-hidden />Print It</button></li></ul></Sheet>}
    </div>
  )
}
const both = (a: () => void, b: () => void) => () => { b(); a() }
const weightOrCount = (i: Ingredient, q: number) => (i.unit === 'ea' ? `${Math.round(q)} ${q > 1 ? i.many : i.one}` : weight(q, i.unit, prefs().units))

/** Everything a shop sells, to search or browse. */
const AISLE_ICONS: Record<string, LucideIcon> = { v: Carrot, m: Beef, f: Fish, d: Milk, b: Croissant, c: Wheat, w: Soup, s: Amphora, z: Snowflake, r: Pizza, n: Cookie, k: CupSoda, o: ShoppingBasket }

const ORDER = Object.keys(ITEM_AISLES)
/** Everything we know a shop sells, by aisle or by searching. */
export function ShopPage({ shop }: { shop: ShopId }) {
  const s = shopBy[shop] ?? shopBy.tesco
  const { items, loading, bad } = useItems(s.id)
  const [q, setQ] = useKept(`shop-q:${s.id}`, '')
  const [aisle, setAisle] = useKept<string>(`shop-a:${s.id}`, '')
  const [only, setOnly] = useKept(`shop-h:${s.id}`, false)
  const [priced, setPriced] = useKept(`shop-c:${s.id}`, false)
  const [most, setMost] = useState(60)
  const p = prefs()
  const found = useDeferredValue(q)
  const counts = useMemo(() => { const n: Record<string, number> = {}; for (const i of items) if (!(p.halal.on && i.avoid)) n[i.aisle] = (n[i.aisle] ?? 0) + 1; return n }, [items, p.halal.on])
  // Loyalty prices first, then by aisle.
  const checked = useMemo(() => items.filter((i) => i.deal && !(p.halal.on && i.avoid)).sort((a, b) => Number(!!(b.deal!.full ?? b.deal!.offer)) - Number(!!(a.deal!.full ?? a.deal!.offer)) || ORDER.indexOf(a.aisle) - ORDER.indexOf(b.aisle) || a.name.localeCompare(b.name)), [items, p.halal.on])
  const hits = useMemo(() => searchShop(priced ? checked : items, s.id, found, { aisle: aisle || undefined, halal: p.halal.on, halalOnly: only, most: 1e6 }), [items, s.id, checked, priced, found, aisle, only, p.halal.on])
  const browsing = !found.trim() && !aisle && !only && !priced
  const row = (i: ShopItem) => <li key={i.code}><div className="product"><ProductText i={i} shop={s.id} /><IconButton icon={Plus} label={`Add ${titleCase(i.name)} to the list`} onClick={() => { const undo = addExtra({ name: fullName(i), shop: s.id, week, ...(i.deal ? { seen: i.deal.id } : { code: i.code }) }); toast(`${titleCase(i.name)} added`, undo) }} /></div></li>
  const week = thisWeek()
  const pick = (id: string) => { setAisle(id); setMost(60); toTop() }
  return (
    <div>
      <PageHead title={s.name} sub={items.length ? `${hits.length.toLocaleString('en-GB')} ${hits.length === 1 ? 'product' : 'products'}` : 'What they sell'} up="/shopping" />
      <main id="main" className="stack">
        <div className="search big"><Search size={20} aria-hidden /><input type="search" aria-label={`Search ${s.name}`} placeholder={`Search ${s.name}`} value={q} onChange={(e) => { setQ(e.target.value); setMost(60) }} /></div>
        <div className="chips scroll" role="group" aria-label="Show">{checked.length > 0 && <Chip on={priced} onClick={() => { setPriced(!priced); setMost(60) }}>Checked Prices</Chip>}{p.halal.on && <Chip on={only} onClick={() => { setOnly(!only); setMost(60) }}>Labelled Halal</Chip>}{Object.entries(ITEM_AISLES).filter(([id]) => (browsing ? false : counts[id] || aisle === id)).map(([id, name]) => <Chip key={id} on={aisle === id} onClick={() => pick(aisle === id ? '' : id)}>{name}</Chip>)}</div>
        {!loading && <AskShop shop={s.id} q={found} found={hits.filter((i) => i.deal).length} />}
        {loading && <p className="soft center" role="status">Fetching the list…</p>}
        {bad && <p className="warn">We couldn’t fetch the list. Check you’re online and try again.</p>}
        {browsing && items.length > 0 && <ul className="tiles-aisle">{Object.entries(ITEM_AISLES).filter(([id]) => counts[id]).map(([id, name]) => { const Icon = AISLE_ICONS[id]; return <li key={id}><button type="button" onClick={() => pick(id)}><Icon size={24} strokeWidth={1.9} aria-hidden /><b>{name}</b><span className="soft small-text">{counts[id].toLocaleString('en-GB')}</span></button></li> })}</ul>}
        {only && <p className="note">These carry a halal label or come from a halal brand. Not every {s.name} stocks them all, and labels change, so check the pack.</p>}
        {browsing && checked.length > 0 && <section><h2 className="over">Checked Prices</h2><ul className="products card">{checked.slice(0, 6).map(row)}</ul>{checked.length > 6 && <Button look="quiet" wide onClick={() => { setPriced(true); setMost(60); toTop() }}>Show All {checked.length}</Button>}</section>}
        {hits.length > 0 && <section>{browsing && <h2 className="over">Popular at {s.name}</h2>}<ul className="products card">{(browsing ? hits.filter((i) => !i.deal).slice(0, 20) : hits.slice(0, most)).map(row)}</ul></section>}
        {!browsing && hits.length > most && <Button look="quiet" wide onClick={() => setMost(most + 100)}>Show More</Button>}
        {!loading && !bad && !hits.length && <p className="soft center">Nothing matches that.</p>}
        <p className="soft small-text">From <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, where shoppers scan what’s on the shelves, so some things will be missing or out of date.{checked.some((i) => i.deal) && <> Checked prices are from <Sources />.</>}{p.halal.on && ' Anything listing pork, gelatine or alcohol is hidden. Always check the label.'}</p>
      </main>
    </div>
  )
}
export { findIng }
