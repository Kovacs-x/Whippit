import { useDeferredValue, useMemo, useState } from 'react'
import { ChevronRight, Clock, Heart, Search, SlidersHorizontal } from 'lucide-react'
import type { Form, MainGroup, Recipe } from '../lib/types.ts'
import { GROUP_NAMES, GROUPS, groupOf } from '../lib/diet.ts'
import { kitchenId, money, timeText, titleCase } from '../lib/format.ts'
import { HALAL_KITCHENS, inSeason, suits } from '../lib/tastes.ts'
import type { Candidate } from '../lib/planner.ts'
import { candidates, cookable, findIng, hidden, loved, thisWeek, varietyTo } from '../state/house.ts'
import { store } from '../state/store.ts'
import type { Meal } from '../state/house.ts'
import { love } from '../state/actions.ts'
import { everyWeek, prefs } from '../state/prefs.ts'
import { Button, Card, Chip, cx, PageHead, Photo, Sheet, To, toast, Toggle, useKept } from './kit.tsx'
import { HowMany } from './panels.tsx'

export function DinnerCard({ c, wide }: { c: Candidate; wide?: boolean }) {
  const r = c.recipe
  const on = loved().has(r.id)
  const H = wide ? 'h2' : 'h3'
  return (
    <article className={cx('dinner', wide && 'wide')}>
      <To to={`/recipe/${r.id}`} className="dinner-link"><Photo recipe={r} /><H>{r.title}</H><p className="meta"><span><Clock size={14} strokeWidth={2.4} aria-hidden />{timeText(r.mins)}</span><span>{money(c.perHead)} each</span></p></To>
      <button type="button" className={cx('heart-btn', on && 'on')} aria-pressed={on} aria-label={`${on ? 'Remove' : 'Add'} ${r.title} ${on ? 'from' : 'to'} favourites`} onClick={() => toast(on ? 'Taken off your favourites' : 'Added to your favourites', love(r.id, !on))}><Heart size={18} strokeWidth={2.4} fill={on ? 'currentColor' : 'none'} aria-hidden /></button>
    </article>
  )
}

interface Shelf { id: string; name: string; kitchen?: string; test: (c: Candidate) => boolean; sort?: (a: Candidate, b: Candidate) => number }
const everEaten = () => new Set(store.all<Meal>('meal').map(([, m]) => m.r))

const kitchen = (name: string): Shelf => ({ id: kitchenId(name), name: `${name} Dinners`, kitchen: name, test: (c) => c.recipe.cuisine === name })

function shelves(): Shelf[] {
  const p = prefs()
  const weekly = Object.keys(p.weekly)
  const month = new Date().getMonth() + 1
  const eaten = everEaten()
  const cold = month >= 10 || month <= 4
  const all: (Shelf | false)[] = [
    ...weekly.map(kitchen),
    p.halal.on && { id: 'halal', name: 'From Halal Kitchens', test: (c) => HALAL_KITCHENS.has(c.recipe.cuisine) },
    !weekly.includes('Somali') && p.cuisines.Somali !== 'never' && kitchen('Somali'),
    { id: 'quick', name: 'Ready in Half an Hour', test: (c) => c.recipe.mins <= 30, sort: (a, b) => a.recipe.mins - b.recipe.mins },
    { id: 'grill', name: 'Kebabs and Grills', test: (c) => suits('grill', c.recipe, c.n) >= 1 },
    { id: 'cheap', name: 'Under £1.50 a Portion', test: (c) => c.perHead < 1.5, sort: (a, b) => a.perHead - b.perHead },
    cold ? { id: 'warm', name: 'Winter Warmers', test: (c) => c.recipe.tags.includes('cosy') || c.recipe.form === 'soup' || c.recipe.form === 'stew' } : { id: 'fresh', name: 'Light and Fresh', test: (c) => c.recipe.tags.includes('fresh') },
    p.kit.includes('air') && { id: 'air', name: 'In the Air Fryer', test: (c) => c.recipe.steps.some((s) => s.air) },
    p.kit.includes('slow') && { id: 'slow', name: 'In the Slow Cooker', test: (c) => c.recipe.steps.some((s) => s.slow) },
    { id: 'new', name: 'You Haven’t Had These', test: (c) => !eaten.has(c.recipe.id) },
    { id: 'family', name: 'Family Favourites', test: (c) => c.recipe.tags.includes('family') && c.recipe.spice < 2 },
    { id: 'veg', name: 'No Meat, No Fish', test: (c) => groupOf(c.recipe) === 'veggie' },
    { id: 'protein', name: 'Plenty of Protein', test: (c) => c.n.protein >= 40, sort: (a, b) => b.n.protein - a.n.protein },
    { id: 'season', name: 'In Season Now', test: (c) => inSeason(c.recipe, month) },
    { id: 'batch', name: 'Cook Once, Eat Twice', test: (c) => c.recipe.tags.includes('batch') },
    { id: 'treat', name: 'For the Weekend', test: (c) => c.recipe.tags.includes('treat') },
  ]
  return all.filter((s): s is Shelf => !!s)
}

/** A different order each day, so the same dinners aren't always first. */
const daily = (id: string) => { let h = new Date().getDate() * 7919; for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h }
const EACH = 10
/** Fills each shelf with dinners no shelf above it has shown, so the page isn't the same few over and over. */
function stock(list: Shelf[], all: Candidate[]) {
  const shown = new Set<string>()
  return list.flatMap((s) => {
    const rows = all.filter(s.test)
    if (rows.length < 3) return []
    const order = [...rows].sort(s.sort ?? ((a, b) => daily(s.id + a.recipe.id) - daily(s.id + b.recipe.id)))
    const fresh = order.filter((c) => !shown.has(c.recipe.id)).slice(0, EACH)
    const top = fresh.length >= 4 ? fresh : [...fresh, ...order.filter((c) => !fresh.includes(c))].slice(0, EACH)
    top.forEach((c) => shown.add(c.recipe.id))
    return [{ s, top, n: rows.length }]
  })
}

interface Filters { group: string; cuisine: string; form: string; mins: number; price: number; heat: number }
const NONE: Filters = { group: '', cuisine: '', form: '', mins: 0, price: 0, heat: -1 }
const FORMS: [Form, string][] = [['curry', 'Curry'], ['pasta', 'Pasta'], ['rice', 'Rice'], ['noodles', 'Noodles'], ['stir-fry', 'Stir-Fry'], ['soup', 'Soup'], ['stew', 'Stew'], ['bake', 'Bake'], ['pie', 'Pie'], ['traybake', 'Traybake'], ['roast', 'Roast'], ['burger', 'Burger'], ['wrap', 'Wrap'], ['pizza', 'Pizza'], ['salad', 'Salad'], ['bowl', 'Bowl'], ['grill', 'Grill'], ['pan', 'One Pan']]

export function DiscoverPage({ shelf, using }: { shelf?: string; using?: string }) {
  const [q, setQ] = useKept(`disc-q:${using ?? ''}`, '')
  const [f, setF] = useKept<Filters>('disc-f', NONE)
  const [kind, setKind] = useKept<MainGroup | ''>(`disc-g:${shelf ?? ''}`, '')
  const [open, setOpen] = useState(false)
  const [most, setMost] = useState(40)
  const words = useDeferredValue(q).trim().toLowerCase()
  const p = prefs()
  const all = useMemo(() => candidates().filter((c) => !hidden().has(c.recipe.id) && cookable(c.recipe)).sort((a, b) => daily(a.recipe.id) - daily(b.recipe.id)), [candidates(), hidden(), p])
  const list = shelves()
  const on = shelf ? list.find((s) => s.id === shelf) : undefined
  const n = Object.entries(f).filter(([k, v]) => v !== NONE[k as keyof Filters]).length
  const browsing = !words && !n && !on && !using
  const hits = useMemo(() => {
    let out = all
    if (on) { out = out.filter(on.test); if (on.sort) out = [...out].sort(on.sort) }
    if (using) out = out.filter((c) => c.recipe.lines.some((l) => l.id === using))
    if (words) out = out.filter((c) => words.split(/\s+/).every((w) => text(c.recipe).includes(w)))
    if (kind) out = out.filter((c) => groupOf(c.recipe) === kind)
    if (f.group) out = out.filter((c) => groupOf(c.recipe) === f.group)
    if (f.cuisine) out = out.filter((c) => c.recipe.cuisine === f.cuisine)
    if (f.form) out = out.filter((c) => c.recipe.form === f.form)
    if (f.mins) out = out.filter((c) => c.recipe.mins <= f.mins)
    if (f.price) out = out.filter((c) => c.perHead <= f.price)
    if (f.heat >= 0) out = out.filter((c) => c.recipe.spice === f.heat)
    return out
  }, [all, on, using, words, f, kind])
  const cuisines = useMemo(() => [...new Set(all.map((c) => c.recipe.cuisine))].sort(), [all])
  const had = new Set(varietyTo(thisWeek()).cuisines.map(([c]) => c))
  // The kitchens with most to choose from first, halal ones ahead of the rest when that matters.
  const sizeOf = (c: string) => all.filter((x) => x.recipe.cuisine === c).length + (p.halal.on && HALAL_KITCHENS.has(c) ? 100 : 0)
  const fresh = cuisines.filter((c) => !had.has(c)).sort((a, b) => sizeOf(b) - sizeOf(a))
  return (
    <div className="discover">
      <PageHead title={on ? on.name : using ? `Dinners with ${titleCase(findIng(using)?.many ?? 'that')}` : 'Discover'} sub={browsing ? `${all.length} dinners that suit you` : `${hits.length} ${hits.length === 1 ? 'dinner' : 'dinners'}`} up={on || using ? '/discover' : undefined}>
        <div className="row"><div className="search on-deep grow"><Search size={20} aria-hidden /><input type="search" aria-label="Search dinners" placeholder="Lamb, noodles, spinach…" value={q} onChange={(e) => { setQ(e.target.value); setMost(40) }} /></div><button type="button" className={cx('filter-btn', n > 0 && 'on')} onClick={() => setOpen(true)} aria-label={`Filters${n ? `, ${n} on` : ''}`}><SlidersHorizontal size={21} aria-hidden />{n > 0 && <b>{n}</b>}</button></div>
      </PageHead>
      <main id="main" className="stack">
        {browsing ? (
          <>
            {fresh.length > 0 && store.all('meal').length > 0 && <div className="chips scroll" role="group" aria-label="Kitchens you haven’t had lately"><span className="soft strong">For a Change:</span>{fresh.slice(0, 12).map((c) => <Chip key={c} onClick={() => setF({ ...NONE, cuisine: c })}>{c}</Chip>)}</div>}
            {stock(list, all).map(({ s, top, n }) => (
              <section key={s.id} className="shelf" aria-labelledby={`s-${s.id}`}>
                <div className="row"><h2 id={`s-${s.id}`} className="grow">{s.name}</h2><To to={`/discover/${s.id}`} className="text-link" label={`All ${n}: ${s.name}`}>All {n}<ChevronRight size={17} aria-hidden /></To></div>
                <div className="shelf-row scroll">{top.map((c) => <DinnerCard key={c.recipe.id} c={c} />)}</div>
              </section>
            ))}
          </>
        ) : (
          <>
            {on?.kitchen && <Card><Toggle label="Have These Every Week" about={p.weekly[on.kitchen] ? 'How many in each plan?' : 'We’ll put one or two in each plan.'} on={!!p.weekly[on.kitchen]} onChange={(v) => everyWeek(on.kitchen!, v ? [1, 2] : undefined)} /><HowMany kitchen={on.kitchen} /></Card>}
            {on?.kitchen && <div className="chips scroll" role="group" aria-label="Main ingredient"><Chip on={!kind} onClick={() => setKind('')}>All</Chip>{GROUPS.filter((g) => all.some((c) => on.test(c) && groupOf(c.recipe) === g)).map((g) => <Chip key={g} on={kind === g} onClick={() => setKind(kind === g ? '' : g)}>{GROUP_NAMES[g]}</Chip>)}</div>}
            {n > 0 && <div className="row"><span className="grow soft">{n} {n === 1 ? 'filter' : 'filters'} on</span><Button look="quiet" small onClick={() => setF(NONE)}>Clear</Button></div>}
            <div className="grid">{hits.slice(0, most).map((c) => <DinnerCard key={c.recipe.id} c={c} wide />)}</div>
            {!hits.length && <p className="soft center pad">Nothing matches. {n ? 'Try taking a filter off.' : 'Try another word.'}</p>}
            {hits.length > most && <Button look="quiet" wide onClick={() => setMost(most + 40)}>Show More</Button>}
          </>
        )}
      </main>
      {open && (
        <Sheet title="Filters" onClose={() => setOpen(false)} foot={<><Button look="quiet" onClick={() => setF(NONE)}>Clear</Button><Button wide onClick={() => setOpen(false)}>Show {hits.length}</Button></>}>
          <h3>Main Ingredient</h3><div className="chips">{GROUPS.map((g) => <Chip key={g} on={f.group === g} onClick={() => setF({ ...f, group: f.group === g ? '' : g })}>{GROUP_NAMES[g]}</Chip>)}</div>
          <h3>Ready In</h3><div className="chips">{[20, 30, 45, 60].map((m) => <Chip key={m} on={f.mins === m} onClick={() => setF({ ...f, mins: f.mins === m ? 0 : m })}>{m} min</Chip>)}</div>
          <h3>Price per Portion</h3><div className="chips">{[1, 1.5, 2, 3].map((m) => <Chip key={m} on={f.price === m} onClick={() => setF({ ...f, price: f.price === m ? 0 : m })}>Under £{m % 1 ? m.toFixed(2) : m}</Chip>)}</div>
          <h3>Heat</h3><div className="chips">{['None', 'Mild', 'Medium', 'Hot'].map((m, k) => <Chip key={m} on={f.heat === k} onClick={() => setF({ ...f, heat: f.heat === k ? -1 : k })}>{m}</Chip>)}</div>
          <h3>Kind of Dinner</h3><div className="chips">{FORMS.map(([id, name]) => <Chip key={id} on={f.form === id} onClick={() => setF({ ...f, form: f.form === id ? '' : id })}>{name}</Chip>)}</div>
          <h3>Cuisine</h3><div className="chips">{cuisines.map((c) => <Chip key={c} on={f.cuisine === c} onClick={() => setF({ ...f, cuisine: f.cuisine === c ? '' : c })}>{c}</Chip>)}</div>
        </Sheet>
      )}
    </div>
  )
}

const texts = new WeakMap<Recipe, string>()
function text(r: Recipe): string {
  let t = texts.get(r)
  if (!t) texts.set(r, (t = `${r.title} ${r.cuisine} ${r.form} ${r.main} ${r.tags.join(' ')} ${r.lines.map((l) => findIng(l.id)?.many ?? '').join(' ')}`.toLowerCase()))
  return t
}
