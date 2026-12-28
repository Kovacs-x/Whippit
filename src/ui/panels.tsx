import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Ban, ChevronDown, Heart, Search, X } from 'lucide-react'
import type { Allergen, Kit, MainGroup } from '../lib/types.ts'
import { GROUP_NAMES, GROUPS, type Diet } from '../lib/diet.ts'
import { INGREDIENTS, ingredientBy, RECIPES } from '../lib/data.ts'
import { money, roughMoney, titleCase } from '../lib/format.ts'
import { SHOPS, shopBy, type ShopId } from '../lib/shops.ts'
import { TASTES } from '../lib/tastes.ts'
import type { Weekly } from '../lib/planner.ts'
import { DAYS } from '../lib/weeks.ts'
import { candidates, inCupboard, leastFor, staples, thisWeek, typicalFor } from '../state/house.ts'
import { everyWeek, NO_LIMIT, portionsFor, prefs, setPrefs, type Prefs } from '../state/prefs.ts'
import { store } from '../state/store.ts'
import { CardBadge } from './badges.tsx'
import { Card, Chip, cx, IconButton, Segments, Stepper, Toggle } from './kit.tsx'

const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])

export function Suits() {
  const n = candidates().length
  return <p className="suits" role="status"><b>{n}</b> of our {RECIPES.length} dinners suit you{n < 60 ? '. That’s on the low side, so expect a few repeats.' : '.'}</p>
}

export function ShopsPanel() {
  const p = prefs()
  const markets = SHOPS.filter((s) => !s.meatOnly)
  const pick = (id: ShopId) => {
    const shops = flip(p.shops, id)
    setPrefs({ shops, halal: { ...p.halal, shops: p.halal.shops.filter((s) => s === 'butcher' || shops.includes(s)) } })
  }
  return (
    <>
      <div className="shop-grid" role="group" aria-label="Supermarkets">
        {markets.map((s) => (
          <button key={s.id} type="button" className={cx('shop-pick', p.shops.includes(s.id) && 'on')} aria-pressed={p.shops.includes(s.id)} onClick={() => pick(s.id)}>
            <span className="awning" style={{ '--c': s.colour } as React.CSSProperties} aria-hidden /><span>{s.name}</span>
          </button>
        ))}
      </div>
      {p.shops.some((s) => shopBy[s].card) && (
        <Card>
          <h2 className="sub">Which Loyalty Cards Have You Got?</h2>
          <div className="chips">{markets.filter((s) => s.card && p.shops.includes(s.id)).map((s) => <Chip key={s.id} on={p.cards.includes(s.id)} onClick={() => setPrefs({ cards: flip(p.cards, s.id) })}><CardBadge shop={s.id} quiet />{s.card!.name}</Chip>)}</div>
          <p className="soft small-text">We’ll use their lower prices, and put the card’s badge beside each one.</p>
        </Card>
      )}
      {p.shops.length > 1 && (
        <Card>
          <h2 className="sub">Most Supermarkets in One Week</h2>
          <Segments label="Most supermarkets in one week" value={Math.min(p.maxShops, 3, p.shops.length)} onChange={(maxShops) => setPrefs({ maxShops })} options={[1, 2, 3].filter((n) => n <= p.shops.length).map((n) => ({ id: n, name: n === 1 ? 'One' : n === 2 ? 'Two' : 'Three' }))} />
          {p.maxShops > 1 && <><h2 className="sub">Use Another One When It Saves</h2>
            <Segments label="Use another one when it saves" value={p.minSaving} onChange={(minSaving) => setPrefs({ minSaving })} options={[...new Set([0, 2, 4, 7, p.minSaving])].sort((a, b) => a - b).map((n) => ({ id: n, name: n ? `£${n}` : 'Anything' }))} />
            <p className="soft small-text">{p.minSaving ? `If it saves less than £${p.minSaving}, the whole list is for one shop.` : 'Each thing on the list goes to whichever of your shops is cheapest.'}</p></>}
        </Card>
      )}
      <Card>
        <Toggle label="We Eat Halal" about="None of our dinners have pork or alcohol either way." on={p.halal.on} onChange={(on) => setPrefs({ halal: { ...p.halal, on } })} />
        {p.halal.on && (
          <>
            <h2 className="sub">Where Do You Buy Halal Meat?</h2>
            <div className="chips">
              {(['butcher', ...p.shops] as ShopId[]).map((id) => <Chip key={id} on={p.halal.shops.includes(id)} onClick={() => setPrefs({ halal: { ...p.halal, shops: flip(p.halal.shops, id) } })}>{shopBy[id].name}</Chip>)}
            </div>
            <p className="soft small-text">Meat only goes on the list for the places you pick here. Halal ranges differ from store to store, so choose ones you know. The butcher doesn’t count as a supermarket.</p>
            {!p.halal.shops.length && <p className="warn">Pick at least one, or dinners with meat can’t be bought.</p>}
          </>
        )}
      </Card>
    </>
  )
}

const SPICE = ['None', 'Mild', 'Medium', 'Hot']
export function PeoplePanel() {
  const p = prefs()
  const n = portionsFor(p)
  return (
    <>
      <Card>
        <div className="line"><span className="grow"><b className="strong">Adults and Teenagers</b></span><Stepper label="adults and teenagers" value={p.adults} min={1} max={12} onChange={(adults) => setPrefs({ adults })} /></div>
        <div className="line"><span className="grow"><b className="strong">Younger Children</b><span className="soft small-text block">Counted as half a portion</span></span><Stepper label="younger children" value={p.kids} max={10} onChange={(kids) => setPrefs({ kids, ...(p.kids === 0 && kids > 0 ? { kidFriendly: true } : {}) })} /></div>
        <p className="soft small-text">We’ll cook {n} {n === 1 ? 'portion' : 'portions'} a night. You can change it for any dinner.</p>
      </Card>
      <Card><Toggle label="Keep It Child-Friendly" about="Leans towards familiar dinners and skips anything hot." on={p.kidFriendly} onChange={(kidFriendly) => setPrefs({ kidFriendly })} /></Card>
      <Card><h2 className="sub">How Spicy Can It Get?</h2><Segments label="How spicy can it get?" value={p.maxSpice} onChange={(maxSpice) => setPrefs({ maxSpice })} options={SPICE.map((name, id) => ({ id: id as Prefs['maxSpice'], name }))} /></Card>
    </>
  )
}

export function BudgetPanel() {
  const p = prefs()
  const [guide, setGuide] = useState<{ least: number; usual: number } | null>(null)
  const key = JSON.stringify([p.shops, p.halal, p.adults, p.kids, p.diet, p.nights, p.most, p.kit, p.maxSpice, p.avoid, p.dislikes, p.maxShops, p.minSaving])
  useEffect(() => { const t = setTimeout(() => setGuide({ least: leastFor(thisWeek()), usual: typicalFor(thisWeek()) }), 60); return () => clearTimeout(t) }, [key])
  const nights = p.nights.filter((n) => n.on).length || 1
  const each = p.budget / nights / portionsFor(p)
  const most = Math.max(200, Math.ceil(portionsFor(p) * 40 / 20) * 20)
  return (
    <>
      <Card className="budget">
        <output htmlFor="budget" className="big-number"><small>£</small>{p.budget}</output>
        <p className="soft">for {nights} {nights === 1 ? 'dinner' : 'dinners'}, or {money(each)} a portion</p>
        <input id="budget" type="range" aria-label="Weekly budget in pounds" min={20} max={most} step={5} value={p.budget} onChange={(e) => setPrefs({ budget: Number(e.target.value) })} style={{ '--at': `${((p.budget - 20) / (most - 20)) * 100}%` } as React.CSSProperties} />
        <div className="ends soft small-text"><span>£20</span><span>£{most}</span></div>
      </Card>
      <Card>
        {guide ? <><p><b>Most weeks come to about {roughMoney(guide.usual)}</b> with your shops, and the lowest we could manage is about {roughMoney(guide.least)}.</p>{p.budget < guide.least && <p className="warn">Your budget is under that, so weeks will run over. Fewer nights or more vegetarian dinners would help.</p>}</> : <p className="soft">Working out what weeks usually cost…</p>}
        <p className="soft small-text">That counts whole packs, the way you pay at the till, and assumes oil, spices and other basics are in the cupboard.</p>
      </Card>
    </>
  )
}

/** Nothing under 30: only a handful of dinners are quicker, so they'd come round too often. */
const TIMES = [30, 45, 60, 90, NO_LIMIT]
export function NightsPanel() {
  const p = prefs()
  const set = (d: number, n: Partial<Prefs['nights'][number]>) => setPrefs({ nights: p.nights.map((x, k) => (k === d ? { ...x, ...n } : x)) })
  const near = (m: number) => TIMES.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a))
  return (
    <Card className="nights">
      {DAYS.map((d, k) => (
        <div key={d} className={cx('night-row', !p.nights[k].on && 'off')}>
          <button type="button" className="toggle" role="switch" aria-checked={p.nights[k].on} aria-label={`Cook on ${d}`} onClick={() => set(k, { on: !p.nights[k].on })}><span /></button>
          <b className="strong grow">{d}</b>
          {p.nights[k].on ? <Segments label={`Time on ${d}`} value={near(p.nights[k].mins)} onChange={(mins) => set(k, { mins })} options={TIMES.map((m) => ({ id: m, name: m === NO_LIMIT ? 'Any' : <><span className="sr">up to </span>{m}<span className="sr"> minutes</span></> }))} /> : <span className="soft small-text">Not Cooking</span>}
        </div>
      ))}
      <p className="soft small-text">Minutes from start to finish. With a slow cooker, only the hands-on time counts.</p>
    </Card>
  )
}

export function TastesPanel() {
  const p = prefs()
  return (
    <div className="taste-grid" role="group" aria-label="What do you like?">
      {TASTES.map((t) => <button key={t.id} type="button" className={cx('taste', p.tastes.includes(t.id) && 'on')} aria-pressed={p.tastes.includes(t.id)} onClick={() => setPrefs({ tastes: flip(p.tastes, t.id) })}><b>{t.name}</b><span>{t.about}</span></button>)}
    </div>
  )
}

const RANGES: [name: string, range: Weekly[string]][] = [['One', [1, 1]], ['One or Two', [1, 2]], ['Two', [2, 2]], ['Three', [3, 3]]]
const rangeName = ([least, most]: Weekly[string]) => RANGES.find(([, r]) => r[0] === least && r[1] === most)?.[0] ?? `${least} to ${most}`

/** How many of a kitchen's dinners to have in every plan, once it's in them. */
export function HowMany({ kitchen }: { kitchen: string }) {
  const range = prefs().weekly[kitchen]
  return range && <Segments label={`${kitchen} dinners a week`} value={rangeName(range)} onChange={(name) => everyWeek(kitchen, RANGES.find((r) => r[0] === name)![1])} options={RANGES.map(([name]) => ({ id: name, name }))} />
}

/** Kitchens with a dinner in every plan. */
function EveryWeek({ kitchens }: { kitchens: string[] }) {
  const { weekly } = prefs()
  const on = Object.keys(weekly)
  return (
    <Card>
      <h2 className="sub">Every Week</h2>
      <p className="soft small-text">{on.length ? 'You’ll have these in every plan.' : 'Pick a kitchen you’d like in every plan.'}</p>
      {on.map((c) => (
        <div key={c} className="every">
          <div className="row"><b className="grow strong">{c}</b><IconButton icon={X} label={`Stop having ${c} every week`} onClick={() => everyWeek(c)} /></div>
          <HowMany kitchen={c} />
        </div>
      ))}
      <div className="picker"><select aria-label="Kitchen to have every week" value="" onChange={(e) => { if (e.target.value) everyWeek(e.target.value, [1, 2]) }}>
        <option value="">{on.length ? 'Add Another Kitchen' : 'Choose a Kitchen'}</option>
        {kitchens.filter((c) => !weekly[c]).map((c) => <option key={c}>{c}</option>)}
      </select><ChevronDown size={20} aria-hidden /></div>
    </Card>
  )
}

export function VarietyPanel() {
  const p = prefs()
  const cuisines = useMemo(() => { const m = new Map<string, number>(); for (const r of RECIPES) m.set(r.cuisine, (m.get(r.cuisine) ?? 0) + 1); return [...m].filter(([c]) => c !== 'European').sort((a, b) => b[1] - a[1]) }, [])
  const turn = (c: string) => { const now = p.cuisines[c]; const next = { ...p.cuisines }; if (!now) next[c] = 'more'; else if (now !== 'never') { next[c] = 'never'; if (p.weekly[c]) everyWeek(c) } else delete next[c]; setPrefs({ cuisines: next }) }
  const room = GROUPS.reduce((t, g) => t + p.most[g], 0)
  const nights = p.nights.filter((n) => n.on).length
  return (
    <>
      <Card>
        <h2 className="sub">The Most You Want in a Week</h2>
        {GROUPS.map((g) => <div key={g} className="line"><span className="grow strong"><span className={`swatch g-${g}`} aria-hidden />{GROUP_NAMES[g]}</span><Stepper label={`${GROUP_NAMES[g]} dinners a week`} value={p.most[g]} max={7} onChange={(n) => setPrefs({ most: { ...p.most, [g]: n } as Record<MainGroup, number> })} /></div>)}
        {room < nights && <p className="warn">That adds up to {room} {room === 1 ? 'dinner' : 'dinners'}, but you’re cooking {nights}. Raise one or two.</p>}
      </Card>
      <Card>
        <div className="line"><span className="grow"><b className="strong">Weeks Before a Dinner Comes Back</b><span className="soft small-text block">{p.repeatWeeks === 0 ? 'Repeats are fine' : `Nothing you’ve had in the last ${p.repeatWeeks === 1 ? 'week' : `${p.repeatWeeks} weeks`}`}</span></span><Stepper label="weeks before a dinner comes back" value={p.repeatWeeks} max={8} onChange={(repeatWeeks) => setPrefs({ repeatWeeks })} /></div>
      </Card>
      <EveryWeek kitchens={cuisines.map(([c]) => c)} />
      <Card>
        <h2 className="sub">Cuisines</h2>
        <p className="soft small-text">Tap once for more of it, twice for never.</p>
        <div className="chips">
          {cuisines.map(([c]) => { const s = p.cuisines[c]; return <button key={c} type="button" className={cx('chip', s === 'more' && 'on', s === 'never' && 'never')} aria-label={`${c}: ${s === 'more' ? 'more often' : s === 'never' ? 'never' : s === 'less' ? 'less often' : 'as it comes'}`} onClick={() => turn(c)}>{s === 'more' && <Heart size={15} strokeWidth={2.6} fill="currentColor" aria-hidden />}{s === 'never' && <Ban size={15} strokeWidth={2.6} aria-hidden />}{c}</button> })}
        </div>
      </Card>
    </>
  )
}

const DIETS: { id: Diet; name: string; about: string }[] = [
  { id: 'everything', name: 'We Eat Everything', about: 'Meat, fish and vegetarian dinners' },
  { id: 'pescatarian', name: 'Fish, No Meat', about: 'Fish and vegetarian dinners' },
  { id: 'vegetarian', name: 'Vegetarian', about: 'No meat or fish' },
  { id: 'vegan', name: 'Vegan', about: 'Nothing from animals' },
]
export const ALLERGENS: { id: Allergen; name: string }[] = [
  { id: 'gluten', name: 'Gluten' }, { id: 'milk', name: 'Milk' }, { id: 'eggs', name: 'Eggs' }, { id: 'nuts', name: 'Tree Nuts' }, { id: 'peanuts', name: 'Peanuts' }, { id: 'sesame', name: 'Sesame' }, { id: 'soya', name: 'Soya' },
  { id: 'fish', name: 'Fish' }, { id: 'crustaceans', name: 'Prawns & Crab' }, { id: 'molluscs', name: 'Molluscs' }, { id: 'celery', name: 'Celery' }, { id: 'mustard', name: 'Mustard' }, { id: 'sulphites', name: 'Sulphites' }, { id: 'lupin', name: 'Lupin' },
]

export function FoodPanel() {
  const p = prefs()
  const [q, setQ] = useState('')
  const found = useDeferredValue(q).trim().toLowerCase()
  const hits = found.length > 1 ? INGREDIENTS.filter((i) => !p.dislikes.includes(i.id) && (i.many.toLowerCase().includes(found) || i.one.toLowerCase().includes(found)) && !/^(gf|vegan|soya|oat|dairy-free)-/.test(i.id)).slice(0, 8) : []
  return (
    <>
      <Card>
        <h2 id="diet-h" className="sub">What Do You Eat?</h2>
        <div className="radio-list" role="radiogroup" aria-labelledby="diet-h">
          {DIETS.map((d) => <button key={d.id} type="button" role="radio" aria-checked={p.diet === d.id} onClick={() => setPrefs({ diet: d.id })}><span className="radio" aria-hidden /><span><b>{d.name}</b><span className="soft small-text block">{d.about}</span></span></button>)}
        </div>
        {(p.diet === 'everything' || p.diet === 'pescatarian') && <Toggle label="Do You Eat Prawns?" about="They’re the only shellfish in our dinners." on={p.prawns} onChange={(prawns) => setPrefs({ prawns })} />}
      </Card>
      <Card>
        <h2 className="sub">Allergies</h2>
        <div className="chips">{ALLERGENS.map((a) => <Chip key={a.id} on={p.avoid.includes(a.id)} onClick={() => setPrefs({ avoid: flip(p.avoid, a.id) })}>{a.name}</Chip>)}</div>
        <p className="soft small-text">We swap or leave out what we can and skip the rest. Always check the label too, because recipes and factories change.</p>
      </Card>
      <Card>
        <h2 className="sub"><label htmlFor="dislike">Anything Nobody Likes?</label></h2>
        <div className="search"><Search size={19} aria-hidden /><input id="dislike" type="search" placeholder="Mushrooms, olives…" value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { setPrefs({ dislikes: [...p.dislikes, hits[0].id] }); setQ('') } }} /></div>
        {hits.length > 0 && <div className="chips">{hits.map((i) => <Chip key={i.id} onClick={() => { setPrefs({ dislikes: [...p.dislikes, i.id] }); setQ('') }}>{titleCase(i.many)}</Chip>)}</div>}
        {found.length > 1 && !hits.length && <p className="soft small-text">Nothing in our dinners is called that.</p>}
        {p.dislikes.length > 0 && <div className="chips">{p.dislikes.map((id) => <button key={id} type="button" className="chip never" aria-label={`Stop avoiding ${ingredientBy.get(id)?.many ?? id}`} onClick={() => setPrefs({ dislikes: p.dislikes.filter((x) => x !== id) })}>{titleCase(ingredientBy.get(id)?.many ?? id)}<X size={15} strokeWidth={2.6} aria-hidden /></button>)}</div>}
      </Card>
      <Suits />
    </>
  )
}

const KITCHEN: { id: Kit; name: string; art: ReactNode }[] = [
  { id: 'hob', name: 'Hob', art: <><path className="b" d="M8 52h48v6H8z" /><path className="a" d="M14 34h30v9a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" /><path className="c" d="M44 36h14v4H44z" /><path className="l" d="M22 28c-3-4 3-6 0-10M30 28c-3-4 3-6 0-10M38 28c-3-4 3-6 0-10" /></> },
  { id: 'oven', name: 'Oven', art: <><rect className="a" x="10" y="8" width="44" height="50" rx="5" /><path className="c" d="M10 18h44v3H10z" /><rect className="g" x="16" y="27" width="32" height="23" rx="3" /><circle className="c" cx="18" cy="13" r="2.300" /><circle className="c" cx="26" cy="13" r="2.300" /><circle className="c" cx="46" cy="13" r="2.300" /></> },
  { id: 'grill', name: 'Grill', art: <><path className="a" d="M8 14h48v10H8z" /><path className="l" d="M14 24v8M22 24v8M30 24v8M38 24v8M46 24v8" /><path className="c" d="M10 46h44v4H10zM6 44h4v8H6zM54 44h4v8h-4z" /><path className="g" d="M18 38h28a3 3 0 0 1 0 8H18a4 4 0 0 1 0-8z" /></> },
  { id: 'air', name: 'Air Fryer', art: <><path className="a" d="M14 22a14 14 0 0 1 36 0v30a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" /><path className="g" d="M18 34h28v18H18z" /><rect className="c" x="26" y="39" width="12" height="5" rx="2.500" /><circle className="c" cx="32" cy="23" r="4.500" /></> },
  { id: 'slow', name: 'Slow Cooker', art: <><path className="c" d="M28 12h8v5h-8z" /><path className="g" d="M10 28a22 12 0 0 1 44 0z" /><path className="a" d="M8 28h48l-4 24a5 5 0 0 1-5 4H17a5 5 0 0 1-5-4z" /><circle className="c" cx="32" cy="43" r="5" /></> },
  { id: 'blender', name: 'Blender', art: <><path className="c" d="M24 6h16v5H24z" /><path className="g" d="M20 11h24l-4 29H24z" /><path className="b" d="M22.500 28h19L40 40H24z" /><path className="a" d="M20 40h24l3 18H17z" /><circle className="c" cx="32" cy="50" r="3.500" /></> },
]
export function KitPanel() {
  const p = prefs()
  return (
    <>
      <div className="worktop" role="group" aria-label="What’s in your kitchen?">
        {KITCHEN.map((k) => <button key={k.id} type="button" className={cx('appliance', p.kit.includes(k.id) && 'on')} aria-pressed={p.kit.includes(k.id)} onClick={() => setPrefs({ kit: flip(p.kit, k.id) })}><svg viewBox="0 0 64 64" aria-hidden>{k.art}</svg><span>{k.name}</span></button>)}
      </div>
      <p className="soft small-text">Dinners show air fryer and slow cooker steps when you have one.</p>
      <Suits />
    </>
  )
}

const SHELVES: { name: string; aisles: string[] }[] = [
  { name: 'Oils, Sauces and Stock', aisles: ['sauces', 'world', 'tins'] }, { name: 'Spices and Dried Herbs', aisles: ['spices'] }, { name: 'Baking', aisles: ['baking'] }, { name: 'Everything Else', aisles: ['dry', 'dairy', 'frozen', 'other'] },
]
export function CupboardPanel() {
  return (
    <>
      {SHELVES.map((s) => (
        <Card key={s.name}>
          <h2 className="sub">{s.name}</h2>
          <div className="chips">{staples.filter((i) => s.aisles.includes(i.aisle)).map((i) => <Chip key={i.id} on={inCupboard(i.id)} onClick={() => store.set(`cup:${i.id}`, inCupboard(i.id) ? 'out' : 'in')}>{titleCase(i.many.replace(/^halal /, ''))}</Chip>)}</div>
        </Card>
      ))}
      <p className="soft small-text">Anything not ticked goes on the list, and into the total, when a dinner needs it. Once you’ve bought it we’ll tick it here.</p>
    </>
  )
}

export function UnitsPanel() {
  const p = prefs()
  return <Card><h2 className="sub">Measurements</h2><Segments label="Measurements" value={p.units} onChange={(units) => setPrefs({ units })} options={[{ id: 'metric', name: 'Grams and ml' }, { id: 'imperial', name: 'Ounces and Pints' }]} /></Card>
}
