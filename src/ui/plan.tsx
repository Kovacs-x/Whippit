import { useMemo, useState } from 'react'
import { ArrowLeftRight, CalendarX2, ChefHat, ChevronLeft, ChevronRight, Clock, CookingPot, Ellipsis, Flame, Heart, Lock, LockOpen, Moon, Plus, RefreshCw, Save, Search, ShoppingBasket, Shuffle, Snowflake, Sparkles, ThumbsDown, Trash2, Utensils, Copy } from 'lucide-react'
import { GROUP_NAMES, GROUPS, groupOf } from '../lib/diet.ts'
import { andList, money, timeText } from '../lib/format.ts'
import { addWeeks, DAYS, DAYS_SHORT, dayDate, weekName, weekRange, type WeekId } from '../lib/weeks.ts'
import type { MainGroup } from '../lib/types.ts'
import type { Candidate } from '../lib/planner.ts'
import { candidateOf, detailsOf, firstWeek, hasPlan, listOf, loved, nightsOf, planNotes, planWeek, reasons, swapsFor, thisWeek, toThaw, varietyTo, weekBudget, type Night } from '../state/house.ts'
import { choose, clearWeek, cookDouble, cookOnce, hide, keep, love, move, nightOff, portions, remove, saveWeek, undoTo } from '../state/actions.ts'
import { prefs } from '../state/prefs.ts'
import { store } from '../state/store.ts'
import { Button, Card, Chip, cx, Dot, IconButton, Logo, Meter, Photo, Sheet, Stepper, To, toast } from './kit.tsx'
import { go } from './nav.ts'
import { shopBy } from '../lib/shops.ts'
import { SyncBadge } from './share.tsx'

let reveal = 0
/** Spins the plates the next time the plan is shown. */
export const revealNext = () => { reveal = Date.now() }

/** The week to open on: this one while it has dinners left, otherwise the next. */
export function currentWeek(): WeekId {
  const now = thisWeek()
  if (nightsOf(now).some((n) => n.recipe && !n.past)) return now
  const next = addWeeks(now, 1)
  return hasPlan(next) ? next : firstWeek()
}

export const slotName = (n: Pick<Night, 'day' | 'second'>) => DAYS[n.day] + (n.second ? ' (second dish)' : '')
export const recipePath = (n: Night) => `/recipe/${n.recipe?.id ?? n.from?.recipe?.id}/${n.week}/${n.slot}`

function Plates({ nights, spin }: { nights: Night[]; spin: number }) {
  return (
    <ol className={cx('plates', spin > 0 && 'spin')} key={spin}>
      {nights.filter((n) => !n.second).map((n) => {
        const r = n.recipe ?? n.from?.recipe
        return (
          <li key={n.slot} style={{ '--i': n.day } as React.CSSProperties} className={cx(n.today && 'today', n.past && 'past')}>
            <a href={`#night-${n.slot}`} onClick={(e) => { e.preventDefault(); (document.getElementById(`night-${n.slot}`) ?? document.getElementById('gone-h'))?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }) }}>
              <span className={cx('plate', !r && 'bare')}>{r && <Photo recipe={r} eager />}</span>
              <span className="day">{DAYS_SHORT[n.day]}</span><span className="sr">{r ? `${n.from ? 'leftover ' : ''}${r.title}` : n.meal?.off ?? 'nothing planned'}</span>
            </a>
          </li>
        )
      })}
    </ol>
  )
}

const Heat = ({ n }: { n: number }) => (n > 0 ? <span className="heat" title={['', 'Mild', 'Medium', 'Hot'][n]} aria-label={['', 'Mild', 'Medium', 'Hot'][n]} role="img">{Array.from({ length: n }, (_, k) => <Flame key={k} size={14} strokeWidth={2.4} aria-hidden />)}</span> : null)

function NightCard({ n, onSwap, onMore }: { n: Night; onSwap: () => void; onMore: () => void }) {
  const r = n.recipe
  const c = r && (candidateOf(r.id) ?? detailsOf(r.id))
  const when = n.second ? 'Also' : n.today ? 'Tonight' : `${DAYS_SHORT[n.day]} ${dayDate(n.week, n.day)}`
  if (!r) {
    const from = n.from?.recipe
    return (
      <li id={`night-${n.slot}`} className={cx('night', 'plain', n.past && 'past')}>
        <span className="plate bare small-plate">{from ? <Photo recipe={from} /> : n.meal?.off ? <Moon size={22} aria-hidden /> : <Plus size={22} aria-hidden />}</span>
        <div className="grow"><span className="when">{when}</span><h2>{from ? <To to={recipePath(n)}>Leftover {from.title.charAt(0).toLowerCase() + from.title.slice(1)}</To> : n.meal?.off ?? 'Nothing planned'}</h2>{from && <p className="meta">Made on {DAYS[n.from!.day]}</p>}</div>
        {!n.past && (n.meal ? <IconButton icon={Ellipsis} label={`Change ${slotName(n)}`} onClick={onMore} /> : <Button look="quiet" small onClick={onSwap}>Pick</Button>)}
      </li>
    )
  }
  return (
    <li id={`night-${n.slot}`} className={cx('night', n.today && !n.second && 'big', n.past && 'past', n.second && 'second')}>
      <To to={recipePath(n)} className="cover" twin><Photo recipe={r} big={n.today && !n.second} eager={n.day < 3} />{loved().has(r.id) && <span className="on-photo"><Heart size={15} fill="currentColor" aria-hidden /></span>}</To>
      <div className="night-in">
        <div className="row"><span className={cx('when', n.today && 'now')}>{when}</span>{n.meal?.lock && <Lock size={15} strokeWidth={2.4} aria-label="Stays when you shuffle" className="soft" />}</div>
        <h2><To to={recipePath(n)}>{r.title}</To>{loved().has(r.id) && <span className="sr">, a favourite</span>}</h2>
        {n.today && !n.second && r.blurb && <p className="soft blurb">{r.blurb}</p>}
        <p className="meta"><span><Clock size={14} strokeWidth={2.4} aria-hidden />{timeText(r.mins)}</span>{c && <span>{money(c.perHead)} each</span>}<Heat n={r.spice} /></p>
        {n.clash && <p className="warn small-text">Has {n.clash} in it. Swap it?</p>}
        {n.gives && <p className="meta"><CookingPot size={14} strokeWidth={2.4} aria-hidden />Enough for {DAYS[Number(n.gives[0])]} too</p>}
        {!n.past && <div className="row actions">{n.today && !n.second && <Button small icon={ChefHat} onClick={() => go(recipePath(n).replace('/recipe/', '/cook/'))}>Start cooking</Button>}<Button look="quiet" small icon={RefreshCw} onClick={onSwap} aria-label={`Swap ${r.title}`}>Swap</Button><IconButton icon={Ellipsis} label={`More for ${r.title}`} onClick={onMore} /></div>}
      </div>
    </li>
  )
}

/** A night that's been and gone: say whether to have it again. */
function GoneRow({ n }: { n: Night }) {
  const r = n.recipe ?? n.from?.recipe
  if (!r) return <li className="row gone-row"><span className="plate bare small-plate"><Moon size={20} aria-hidden /></span><span className="grow"><b>{n.meal?.off}</b><span className="soft small-text block">{DAYS[n.day]}</span></span></li>
  const liked = loved().has(r.id)
  return (
    <li className="row gone-row">
      <span className="plate small-plate"><Photo recipe={r} /></span>
      <To to={recipePath(n)} className="grow"><b>{r.title}</b><span className="soft small-text block">{DAYS[n.day]}{n.from ? ', leftovers' : ''}</span></To>
      <IconButton icon={Heart} on={liked} label={`${liked ? 'Remove' : 'Add'} ${r.title} ${liked ? 'from' : 'to'} favourites`} className="heart" onClick={() => toast(liked ? 'Taken off your favourites' : 'It’ll come up more often', love(r.id, !liked))} />
      <IconButton icon={ThumbsDown} label={`Never have ${r.title} again`} onClick={() => toast('We won’t suggest it again', hide(r.id, true))} />
    </li>
  )
}

type Filter = 'best' | 'cheap' | 'quick' | 'loved' | MainGroup
export function SwapSheet({ week, slot, onClose, first = 'best' }: { week: WeekId; slot: string; onClose: () => void; first?: Filter }) {
  const [filter, setFilter] = useState<Filter>(first)
  const [q, setQ] = useState('')
  const [most, setMost] = useState(20)
  const all = useMemo(() => swapsFor(week, slot), [week, slot])
  const now = nightsOf(week).find((n) => n.slot === slot)
  const day = Number(slot[0])
  const words = q.trim().toLowerCase()
  let list = all.flatMap((a) => { const c = candidateOf(a.recipe); return c ? [{ a, c }] : [] })
  if (words) list = list.filter(({ c }) => `${c.recipe.title} ${c.recipe.cuisine} ${c.recipe.lines.map((l) => l.id).join(' ')}`.toLowerCase().includes(words))
  if (filter === 'cheap') list = list.filter((x) => x.a.cost < 0 || !now?.recipe).sort((x, y) => x.a.cost - y.a.cost)
  else if (filter === 'quick') list = [...list].sort((x, y) => x.c.recipe.mins - y.c.recipe.mins || y.a.score - x.a.score)
  else if (filter === 'loved') list = list.filter((x) => loved().has(x.c.recipe.id))
  else if (filter !== 'best') list = list.filter((x) => groupOf(x.c.recipe) === filter)
  const pick = (id: string, name: string) => { const undo = choose(week, slot, id); onClose(); toast(`${name} is on for ${DAYS[day]}`, undo) }
  return (
    <Sheet tall title={now?.recipe ? `Instead of ${now.recipe.title.charAt(0).toLowerCase()}${now.recipe.title.slice(1)}` : `${DAYS[day]}’s dinner`} onClose={onClose} head={
      <div className="sheet-tools">
        <div className="search"><Search size={19} aria-hidden /><input type="search" aria-label="Search dinners" placeholder="Search dinners or ingredients" value={q} onChange={(e) => { setQ(e.target.value); setMost(20) }} /></div>
        <div className="chips scroll" role="group" aria-label="Show">
          {([['best', 'Best fit'], ['cheap', 'Cheaper'], ['quick', 'Quicker'], ...(loved().size ? [['loved', 'Favourites']] : []), ...GROUPS.map((g) => [g, GROUP_NAMES[g]])] as [Filter, string][]).map(([id, name]) => <Chip key={id} on={filter === id} onClick={() => { setFilter(id); setMost(20) }}>{name}</Chip>)}
        </div>
      </div>}>
      <ul className="swaps">
        {list.slice(0, most).map(({ a, c }) => (
          <li key={a.recipe}>
            <button type="button" className="swap" onClick={() => pick(c.recipe.id, c.recipe.title)}>
              <Photo recipe={c.recipe} /><span className="grow"><b>{c.recipe.title}</b><span className="meta"><span><Clock size={14} strokeWidth={2.4} aria-hidden />{timeText(c.recipe.mins)}</span><span>{c.recipe.cuisine}</span></span><span className="why">{reasons(c, week).map((x) => <span key={x}>{x}</span>)}</span></span>
              <span className={cx('diff', a.cost < -0.05 && 'less')}>{Math.abs(a.cost) < 0.05 ? 'Same' : <>{money(Math.abs(a.cost))}<small>{now?.recipe ? (a.cost < 0 ? 'less' : 'more') : ''}</small></>}</span>
            </button>
          </li>
        ))}
      </ul>
      {!list.length && <p className="soft center">{filter === 'cheap' ? 'That’s already about as cheap as it gets.' : 'Nothing matches that.'}</p>}
      {list.length > most && <Button look="quiet" wide onClick={() => setMost(most + 30)}>Show more</Button>}
    </Sheet>
  )
}

function MoreSheet({ n, onClose, onSwap, onAdd }: { n: Night; onClose: () => void; onSwap: () => void; onAdd: () => void }) {
  const [part, setPart] = useState<'main' | 'move' | 'double' | 'off'>('main')
  const r = n.recipe
  const nights = nightsOf(n.week)
  const others = nights.filter((x) => !x.second && x.slot !== n.slot && !x.past)
  const later = others.filter((x) => x.day > n.day)
  const run = (text: string, undo: () => void) => { onClose(); toast(text, undo) }
  const [eat, setEat] = useState(n.eat)
  return (
    <Sheet title={part === 'move' ? 'Swap with which night?' : part === 'double' ? 'Eat the rest on which night?' : part === 'off' ? 'Not cooking' : r?.title ?? slotName(n)} onClose={onClose}>
      {part === 'main' && (
        <ul className="menu">
          {r && <li className="line"><span className="grow strong">Portions</span><Stepper label="portions" value={eat} min={1} max={16} step={0.5} onChange={(v) => { setEat(v); portions(n.week, n.slot, v) }} /></li>}
          <li><button type="button" onClick={() => { onClose(); onSwap() }}><RefreshCw aria-hidden />{r ? 'Swap for something else' : 'Pick a dinner'}</button></li>
          {r && <li><button type="button" onClick={() => run(n.meal?.lock ? 'It can change when you shuffle' : 'It’ll stay when you shuffle', keep(n.week, n.slot, !n.meal?.lock))}>{n.meal?.lock ? <LockOpen aria-hidden /> : <Lock aria-hidden />}{n.meal?.lock ? 'Let it change when I shuffle' : 'Keep it when I shuffle'}</button></li>}
          {r && others.length > 0 && <li><button type="button" onClick={() => setPart('move')}><ArrowLeftRight aria-hidden />Move to another night</button></li>}
          {r && (n.gives ? <li><button type="button" onClick={() => run('Back to one night’s worth', cookOnce(n.week, n.slot))}><CookingPot aria-hidden />Stop cooking double</button></li> : later.length > 0 && <li><button type="button" onClick={() => setPart('double')}><CookingPot aria-hidden />Cook double and eat it again</button></li>)}
          {r && !n.second && !nights.some((x) => x.day === n.day && x.second) && <li><button type="button" onClick={() => { onClose(); onAdd() }}><Plus aria-hidden />Add a second dish</button></li>}
          {!n.second && <li><button type="button" onClick={() => setPart('off')}><Moon aria-hidden />We’re not cooking</button></li>}
          <li><button type="button" className="red" onClick={() => run('Taken off the plan', remove(n.week, n.slot))}><Trash2 aria-hidden />Clear the night</button></li>
        </ul>
      )}
      {part === 'move' && <ul className="menu">{others.map((x) => <li key={x.slot}><button type="button" onClick={() => run(`Moved to ${DAYS[x.day]}`, move(n.week, n.slot, x.slot))}><b className="menu-day">{DAYS_SHORT[x.day]}</b><span className="soft">{x.recipe?.title ?? (x.from ? 'Leftovers' : x.meal?.off ?? 'Nothing planned')}</span></button></li>)}</ul>}
      {part === 'double' && <>
        <ul className="menu">{later.map((x) => <li key={x.slot}><button type="button" onClick={() => run(`Cooking enough for ${DAYS[x.day]} too`, cookDouble(n.week, n.slot, x.slot))}><b className="menu-day">{DAYS_SHORT[x.day]}</b><span className="soft">{x.day - n.day <= 2 ? 'Keep it in the fridge' : 'Freeze it, then thaw in the fridge'}{x.recipe ? `. Replaces ${x.recipe.title.toLowerCase()}` : ''}</span></button></li>)}</ul>
        <p className="soft small-text">Chill leftovers within two hours and eat them within two days, or freeze them. Cook rice fresh on the second night.</p>
      </>}
      {part === 'off' && <ul className="menu">{['Eating out', 'Takeaway', 'Something easy', 'Away'].map((x) => <li key={x}><button type="button" onClick={() => run(`${DAYS[n.day]}: ${x.toLowerCase()}`, nightOff(n.week, n.slot, x))}><Moon aria-hidden />{x}</button></li>)}</ul>}
    </Sheet>
  )
}

function VarietyCard({ week }: { week: WeekId }) {
  const v = varietyTo(week)
  if (v.dinners < 3) return null
  const top = Math.max(...GROUPS.map((g) => v.groups[g]), 1)
  return (
    <Card className="variety">
      <h2>{v.repeats === 0 ? `No repeats in ${v.weeks === 1 ? 'the week' : `${v.weeks} weeks`}` : `${v.repeats} ${v.repeats === 1 ? 'repeat' : 'repeats'} in ${v.weeks} weeks`}</h2>
      <p className="soft">{v.dinners} dinners from {v.cuisines.length} {v.cuisines.length === 1 ? 'kitchen' : 'kitchens'}: {v.cuisines.slice(0, 4).map(([c]) => c).join(', ')}{v.cuisines.length > 4 ? ` and ${v.cuisines.length - 4} more` : ''}.</p>
      <dl className="bars">
        {GROUPS.map((g) => <div key={g}><dt>{GROUP_NAMES[g]}</dt><dd><span className={`g-${g}`} style={{ width: `${(v.groups[g] / top) * 100}%` }} aria-hidden /><b>{v.groups[g]}</b></dd></div>)}
      </dl>
      <To to="/you/variety" className="text-link tall">Change the mix</To>
    </Card>
  )
}

function WeekFood({ week }: { week: WeekId }) {
  const days = nightsOf(week).filter((n) => n.recipe)
  if (days.length < 2) return null
  const mean = (f: (c: Candidate) => number) => days.reduce((t, n) => { const c = detailsOf(n.recipe!.id); return c ? t + f(c) : t }, 0) / days.length
  const rows = [['calories', String(Math.round(mean((c) => c.n.kcal)))], ['protein', `${Math.round(mean((c) => c.n.protein))}g`], ['fibre', `${Math.round(mean((c) => c.n.fibre))}g`], ['minutes', String(Math.round(mean((c) => c.recipe.mins)))], ['a portion', money(mean((c) => c.perHead))]]
  return <Card className="facts"><h2>An average dinner</h2><dl>{rows.map(([name, v]) => <div key={name}><dd>{v}</dd><dt>{name}</dt></div>)}</dl></Card>
}

export function PlanPage({ week }: { week: WeekId }) {
  const nights = nightsOf(week)
  const list = listOf(week)
  const p = prefs()
  const budget = weekBudget(week)
  const [swap, setSwap] = useState<{ slot: string; first?: Filter } | null>(null)
  const [more, setMore] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  const [tools, setTools] = useState(false)
  const [spin, setSpin] = useState(() => (Date.now() - reveal < 3000 ? reveal : 0))
  const planned = nights.filter((n) => n.recipe).length
  const past = week < thisWeek()
  // Once the week is under way, tonight comes first and what's been eaten goes to the end.
  const gone = past ? [] : nights.filter((n) => n.past && (n.recipe || n.from || n.meal?.off))
  const ahead = past ? nights : nights.filter((n) => !n.past)
  const thaw = week === thisWeek() || week === addWeeks(thisWeek(), 1) ? toThaw() : []
  // How many places the cards take up, so the charts can fill the end of the last row.
  const cells = ahead.filter((n) => !(n.today && !n.second && n.recipe)).length
  const gaps = nights.filter((n) => !n.meal && !n.past && p.nights[n.day]?.on).length
  const bought = list.done
  const over = list.total - budget

  const run = (shape: 'shuffle' | 'fill') => {
    const { plan, before } = planWeek(week, shape)
    setSpin(Date.now())
    if (!plan.picks.length) toast(shape === 'fill' ? 'Nothing fits the gaps. Try loosening a setting.' : 'Every dinner is being kept')
    else toast(`${plan.picks.length} new ${plan.picks.length === 1 ? 'dinner' : 'dinners'}`, undoTo(before))
  }
  const dear = [...nights].filter((n) => n.recipe && !n.past).sort((a, b) => (detailsOf(b.recipe!.id)?.perHead ?? 0) * b.cook - (detailsOf(a.recipe!.id)?.perHead ?? 0) * a.cook)[0]
  const open = more ? nights.find((n) => n.slot === more) : undefined
  return (
    <div className="plan">
      <header className="page-head week-head">
        <div className="page-head-in">
          <div className="row brand"><Logo size={30} /><b>Whippit</b><span className="grow" /><SyncBadge /></div>
          <div className="row">
            <div className="grow"><h1 tabIndex={-1}>{weekName(week)}</h1><p>{weekRange(week)}</p></div>
            <IconButton icon={ChevronLeft} label="Week before" className="on-deep" size={26} onClick={() => go(`/plan/${addWeeks(week, -1)}`, true)} />
            <IconButton icon={ChevronRight} label="Week after" className="on-deep" size={26} onClick={() => go(`/plan/${addWeeks(week, 1)}`, true)} />
          </div>
          <Plates nights={nights} spin={spin} />
          {planned > 0 && (
            <div className="money">
              <div className="row"><span className="grow"><b className="total">{money(list.total)}</b> of £{Math.round(budget)}</span><span className="shops-used">{list.shops.map((s) => <span key={s.shop}><Dot shop={s.shop} />{shopBy[s.shop].name}</span>)}</span></div>
              <Meter value={list.total} max={budget} label={`${money(list.total)} of a £${Math.round(budget)} budget`} />
            </div>
          )}
          {!past && <div className="row head-actions">
            {planned === 0 ? <Button icon={Sparkles} wide onClick={() => run('fill')}>Plan {weekName(week).toLowerCase().startsWith('this') || weekName(week).startsWith('Next') ? weekName(week).toLowerCase() : 'this week'}</Button> : <>
              <Button icon={Shuffle} onClick={() => (bought ? setSure(true) : run('shuffle'))}>Shuffle</Button>
              <Button look="line" icon={ShoppingBasket} onClick={() => go(`/shopping/${week}`)}>List{list.count - list.done > 0 && <span className="count">{list.count - list.done}</span>}</Button>
              <IconButton icon={Ellipsis} label="More for this week" className="on-deep" onClick={() => setTools(true)} />
            </>}
          </div>}
        </div>
      </header>

      <main id="main" className="stack">
        {planNotes(week).map((t) => planned > 0 && <p key={t} className="note">{t}</p>)}
        {thaw.length > 0 && <p className="note"><Snowflake size={17} aria-hidden /> Take the {andList([...new Set(thaw.map((x) => x.what))])} out of the freezer tonight, ready for tomorrow’s {(thaw[0].night.recipe ?? thaw[0].night.from!.recipe)!.title.toLowerCase()}.</p>}
        {planned > 0 && over > budget * 0.02 && !past && <div className="note row"><span className="grow">{money(over)} over budget.</span>{dear && <Button look="quiet" small onClick={() => setSwap({ slot: dear.slot, first: 'cheap' })}>Find something cheaper</Button>}</div>}
        {gaps > 0 && planned > 0 && <div className="note row"><span className="grow">{gaps} {gaps === 1 ? 'night has' : 'nights have'} nothing planned.</span><Button look="quiet" small icon={Sparkles} onClick={() => run('fill')}>Fill {gaps === 1 ? 'it' : 'them'}</Button></div>}
        {planned === 0 && past ? <p className="soft center pad">Nothing was planned that week.</p> : (planned > 0 || nights.some((n) => n.meal)) && <div className="week-wrap" data-two={cells % 2 ? 'half' : 'full'} data-three={cells % 3 === 1 ? 'half' : 'full'}><ul className="week" role="list">{ahead.map((n) => <NightCard key={n.slot} n={n} onSwap={() => setSwap({ slot: n.slot })} onMore={() => setMore(n.slot)} />)}</ul><div className="pair"><VarietyCard week={week} /><WeekFood week={week} /></div></div>}
        {gone.length > 0 && <section className="gone" aria-labelledby="gone-h"><h2 id="gone-h">Earlier this week</h2><ul className="card" role="list">{gone.map((n) => <GoneRow key={n.slot} n={n} />)}</ul></section>}
        {planned === 0 && !past && <p className="soft center pad">Press the button and we’ll pick {p.nights.filter((n) => n.on).length} dinners you haven’t had lately, for around £{Math.round(budget)} or less.</p>}
      </main>

      {swap && <SwapSheet week={week} slot={swap.slot} first={swap.first} onClose={() => setSwap(null)} />}
      {open && <MoreSheet n={open} onClose={() => setMore(null)} onSwap={() => setSwap({ slot: open.slot })} onAdd={() => setSwap({ slot: `${open.day}+` })} />}
      {sure && <Sheet title="Shuffle after shopping?" onClose={() => setSure(false)} foot={<><Button look="quiet" onClick={() => setSure(false)}>Leave it</Button><Button icon={Shuffle} onClick={() => { setSure(false); run('shuffle') }}>Shuffle anyway</Button></>}><p>You’ve already bought {bought} {bought === 1 ? 'thing' : 'things'} for this week. New dinners may not use {bought === 1 ? 'it' : 'them'}.</p></Sheet>}
      {tools && <WeekTools week={week} onClose={() => setTools(false)} />}
    </div>
  )
}

function WeekTools({ week, onClose }: { week: WeekId; onClose: () => void }) {
  const [name, setName] = useState<string | null>(null)
  const next = addWeeks(week, 1)
  const copyNext = () => {
    const out: Record<string, unknown> = {}
    for (const n of nightsOf(week)) if (n.meal) { const { lock: _, ...m } = n.meal; out[`meal:${next}:${n.slot}`] = m }
    const before = store.write(out)
    onClose()
    toast(`Copied to ${weekName(next).toLowerCase()}`, undoTo(before))
  }
  return (
    <Sheet title={name === null ? weekName(week) : 'Save these dinners'} onClose={onClose} foot={name !== null && <Button wide icon={Save} disabled={!name.trim()} onClick={() => { const undo = saveWeek(week, name.trim()); onClose(); toast('Saved. Find it under Saved.', undo) }}>Save</Button>}>
      {name === null ? (
        <ul className="menu">
          <li><button type="button" onClick={() => setName(`Week of ${weekRange(week)}`)}><Save aria-hidden />Save this week to use again</button></li>
          <li><button type="button" onClick={copyNext}><Copy aria-hidden />Copy to the week after</button></li>
          <li><button type="button" onClick={() => { onClose(); go('/kitchen') }}><Utensils aria-hidden />What’s already in the kitchen</button></li>
          <li><button type="button" className="red" onClick={() => { const undo = clearWeek(week); onClose(); toast('Week cleared', undo) }}><CalendarX2 aria-hidden />Clear the week</button></li>
        </ul>
      ) : <div className="field"><label htmlFor="week-name">Name</label><input id="week-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></div>}
    </Sheet>
  )
}
