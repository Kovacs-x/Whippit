import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, CalendarPlus, Check, ChefHat, ChevronLeft, Clock, Ellipsis, EyeOff, Flame, Heart, Pencil, Share2, Timer as TimerIcon, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import type { Recipe } from '../lib/types.ts'
import { CREDITS, licenceOf, type Credit } from '../lib/data.ts'
import { amountOf, timeText, titleCase } from '../lib/format.ts'
import { CHECK, MIX, sayPlainly, sayStep, waysOf, type Said, type Way } from '../lib/method.ts'
import { isMeat } from '../lib/shops.ts'
import { DAYS, dayDate, weekName, type WeekId } from '../lib/weeks.ts'
import { addWeeks } from '../lib/weeks.ts'
import { notHalal } from '../lib/own.ts'
import { detailsOf, findIng, fitOf, hidden, loved, nightsOf, recipeAsWritten, thisWeek } from '../state/house.ts'
import { choose, deleteOwn, hide, love, note, portions } from '../state/actions.ts'
import { portionsFor, prefs, setPrefs } from '../state/prefs.ts'
import { store } from '../state/store.ts'
import { Button, Card, cx, Empty, IconButton, Photo, Price, Segments, send, Sheet, Stepper, To, toast, useKept } from './kit.tsx'
import { back, go, scroller } from './nav.ts'
import { startTimer } from './timers.tsx'
import { currentWeek } from './plan.tsx'
import { HowToMix } from './mix.tsx'

export const WAY_NAMES: Record<Way, string> = { usual: 'Oven or Hob', air: 'Air Fryer', slow: 'Slow Cooker' }

const Words = ({ parts, timers = true }: { parts: Said[]; timers?: boolean }) => <>{parts.map((p, k): ReactNode => p.t === 'text' ? p.v : p.t === 'timer' ? (timers ? <button key={k} type="button" className="in-timer" onClick={() => { startTimer(near(parts, k), p.secs); toast(`Timer set for ${p.label}`) }} aria-label={`Start a timer for ${p.label}`}><TimerIcon size={15} strokeWidth={2.4} aria-hidden />{p.label}</button> : p.label) : p.gone ? <s key={k} className="soft">{p.name}</s> : <span key={k}>{p.amount && <b>{p.amount} </b>}{p.amount ? p.name : <span>{p.name}</span>}</span>)}</>

/** A few words of the step, to say what a timer is for. */
const near = (parts: Said[], k: number) => { const before = sayPlainly(parts.slice(0, k).map((q) => (q.t === 'ing' ? { ...q, amount: '' } : q))).split(/[.;]\s/).at(-1)!.trim(); return titleCase(before.split(' ').slice(0, 6).join(' ').replace(/(,|\s+(for|and|then|in|the|with|a|an|on|over|to|until|of|at))+$/i, '').trim()) || 'Timer' }

/** Everything the recipe and cooking screens both need. */
function useDinner(id: string, week?: WeekId, slot?: string) {
  const night = week && slot ? nightsOf(week).find((n) => n.slot === slot) : undefined
  const cooking = night?.from ?? night
  const mine = cooking?.recipe?.id === id ? cooking : undefined
  const [own, setOwn] = useKept<number | null>(`portions:${id}`, null)
  const d = detailsOf(id)
  const written = recipeAsWritten(id)
  const p = prefs()
  const n = mine ? mine.cook : own ?? portionsFor(p)
  const setN = (v: number) => { if (mine) portions(mine.week, mine.slot, Math.max(1, v - (mine.cook - mine.eat))); else setOwn(v) }
  const ways = d ? waysOf(d.recipe) : ['usual' as Way]
  const [way, setWay] = useKept<Way>(`way:${id}`, ways.includes('air') && p.kit.includes('air') && !p.kit.includes('oven') ? 'air' : 'usual')
  return { d, written, n, setN, k: d ? n / d.recipe.serves : 1, ways, way: ways.includes(way) ? way : 'usual', setWay, night: mine, p }
}

/** The name of a photo's licence, linked to what it says. */
export function Licence({ of }: { of: Credit }) {
  const { name, url } = licenceOf(of)
  return url ? <a href={url} target="_blank" rel="noreferrer">{name}</a> : <>{name}</>
}

export function AddSheet({ r, onClose }: { r: Recipe; onClose: () => void }) {
  const weeks = [thisWeek(), addWeeks(thisWeek(), 1)]
  const [week, setWeek] = useState(currentWeek())
  const nights = nightsOf(weeks.includes(week) ? week : weeks[0]).filter((n) => !n.second && !n.past)
  const put = (slot: string) => { const undo = choose(week, slot, r.id); onClose(); toast(`On for ${DAYS[Number(slot[0])]}`, undo) }
  return (
    <Sheet title="Which Night?" onClose={onClose}>
      <Segments label="Week" value={week} onChange={setWeek} options={weeks.map((w) => ({ id: w, name: weekName(w) }))} />
      <ul className="menu">{nights.map((n) => <li key={n.slot}><button type="button" onClick={() => put(n.slot)}><b className="menu-day">{DAYS[n.day].slice(0, 3)}<small>{dayDate(week, n.day)}</small></b><span className="soft">{n.recipe ? `Instead of ${n.recipe.title}` : n.from ? 'Instead of Leftovers' : titleCase(n.meal?.off ?? 'Free')}</span></button></li>)}</ul>
    </Sheet>
  )
}

function Macros({ d }: { d: NonNullable<ReturnType<typeof detailsOf>> }) {
  const kcal = { protein: d.n.protein * 4, carbs: d.n.carbs * 4, fat: d.n.fat * 9 }
  const sum = kcal.protein + kcal.carbs + kcal.fat || 1
  const rows = [['protein', 'Protein', d.n.protein], ['carbs', 'Carbs', d.n.carbs], ['fat', 'Fat', d.n.fat]] as const
  return (
    <Card className="macros">
      <h2>In Each Portion</h2>
      <p className="soft">{Math.round(d.n.kcal)} calories, with {Math.round(d.n.fibre)}g of fibre and {Math.round(d.n.sugars)}g of sugar.</p>
      <div className="macro-bar" aria-hidden>{rows.map(([id]) => <span key={id} className={`m-${id}`} style={{ flexGrow: kcal[id] / sum }} />)}</div>
      <dl>{rows.map(([id, name, g]) => <div key={id}><dt><span className={`swatch m-${id}`} aria-hidden />{name}</dt><dd>{Math.round(g)}g</dd></div>)}</dl>
      <p className="soft small-text">Worked out from the ingredients, so treat it as a guide.</p>
    </Card>
  )
}

/** Whether something has gone up out of sight behind the bar at the top. */
function usePast(): [(el: HTMLElement | null) => (() => void) | undefined, boolean] {
  const [past, setPast] = useState(false)
  const watch = useCallback((el: HTMLElement | null) => {
    if (!el) return
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.bottom < (e.rootBounds?.bottom ?? 0) / 2), { root: scroller(), rootMargin: '-56px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return [watch, past]
}

export function RecipePage({ id, week, slot }: { id: string; week?: WeekId; slot?: string }) {
  const { d, written, n, setN, k, ways, way, setWay, night, p } = useDinner(id, week, slot)
  const [add, setAdd] = useState(false)
  const [more, setMore] = useState(false)
  const [got, setGot] = useKept<string[]>(`got:${id}`, [])
  const [title, past] = usePast()
  const saved = store.get<string>(`note:${id}`) ?? ''
  const [text, setText] = useState(saved)
  useEffect(() => setText(saved), [saved])
  if (!d || !written) return <main id="main" className="stack pad"><Empty icon={ChefHat} title="That Dinner Isn’t Here Any More"><Button onClick={() => go('/discover')}>Find Another</Button></Empty></main>
  const r = d.recipe
  const fit = fitOf(id)
  const blocked = fit && 'blocked' in fit ? fit.blocked : null
  const credit = CREDITS[id]
  const isLoved = loved().has(id)
  const checks = p.halal.on ? r.lines.filter((l) => CHECK[l.id]).map((l) => l.id) : [], mixes = r.lines.filter((l) => MIX[l.id]).map((l) => l.id)
  const haram = p.halal.on && r.own && notHalal([r.title, ...r.lines.map((l) => l.label ?? ''), ...r.steps.map((s) => s.text)].join(' '))
  const share = () => {
    const lines = r.lines.map((l) => { const a = say(l); return `- ${a.amount} ${a.name}${l.note ? `, ${l.note}` : ''}` })
    const words = `${r.title}\nFor ${n}\n\n${lines.join('\n')}\n\n${r.steps.map((s, i) => `${i + 1}. ${sayPlainly(sayStep(s, way, r, written, k, p.units, findIng))}`).join('\n')}`
    void send({ title: r.title, text: words }, 'Recipe copied')
  }
  const say = (l: Recipe['lines'][number]) => { const i = findIng(l.id); const a = i ? amountOf(i, l.qty * k, l.as, p.units) : { amount: '', name: l.label ?? l.id }; const mine = l.label && ![i?.one, i?.many].includes(l.label.toLowerCase()) ? l.label : undefined; return { amount: a.amount, name: mine ?? (p.halal.on && i && isMeat(i) ? `halal ${a.name}` : a.name) } }
  const cook = `/cook/${id}${week && slot ? `/${week}/${slot}` : ''}`
  return (
    <div className="recipe">
      <div className={cx('hero-tools', past && 'past')}><IconButton icon={ChevronLeft} label="Back" className="float" size={26} onClick={() => back('/plan')} /><b className="grow ellipsis" aria-hidden>{r.title}</b><IconButton icon={Heart} label={isLoved ? 'Remove from favourites' : 'Add to favourites'} on={isLoved} className="float heart" onClick={() => toast(isLoved ? 'Taken off your favourites' : 'Added to your favourites', love(id, !isLoved))} /><IconButton icon={Ellipsis} label="More" className="float" onClick={() => setMore(true)} /></div>
      <main id="main" className="recipe-in">
        <div className="hero"><Photo recipe={r} big eager /></div>
        <div className="recipe-top">
          <p className="kicker">{night ? `${night.today ? 'Tonight' : DAYS[night.day]}, ${r.cuisine}` : r.cuisine}</p>
          <h1 tabIndex={-1} ref={title}>{r.title}</h1>
          {r.blurb && <p className="lede">{r.blurb}</p>}
          <ul className="stats">
            <li><Clock size={18} aria-hidden /><b>{timeText(r.mins)}</b><span>{r.active < r.mins ? `${timeText(r.active)} Hands-On` : 'Start to Finish'}</span></li>
            <li><Price n={d.perHead} /><span>Per Portion</span></li>
            <li><b>{Math.round(d.n.kcal)}</b><span>Calories</span></li>
            <li>{r.spice ? <span className="heat">{Array.from({ length: r.spice }, (_, x) => <Flame key={x} size={17} aria-hidden />)}</span> : <b>None</b>}<span>{r.spice ? ['', 'Mild', 'Medium', 'Hot'][r.spice] : 'Chilli Heat'}</span></li>
          </ul>
          <div className="row cta"><Button icon={ChefHat} onClick={() => go(cook)}>Start Cooking</Button><Button look="quiet" icon={CalendarPlus} onClick={() => setAdd(true)}>{night ? 'Another Night' : 'Add to a Night'}</Button></div>
          {blocked && <p className="warn">This has {blocked} in it, which you’ve said you don’t eat.</p>}
          {haram && <p className="warn">This mentions pork or alcohol. <To to={`/own/${id}`}>Change it</To> before you cook.</p>}
          {night?.gives && <p className="note">Cooking enough for {DAYS[Number(night.gives[0])]} as well.</p>}
          {fit && 'recipe' in fit && (fit.swapped.length > 0 || fit.dropped.length > 0) && <p className="note">Changed to suit you: {[...fit.swapped.map((s) => `${findIng(s.to)?.many} instead of ${findIng(s.from)?.many}`), ...fit.dropped.map((x) => `no ${findIng(x)?.many}`)].join(', ')}.</p>}
        </div>

        <div className="ings-row"><section className="ings" aria-labelledby="ings-h">
          <div className="row"><h2 id="ings-h" className="grow">Ingredients</h2><Stepper label="portions" value={n} min={1} max={24} step={n % 1 ? 0.5 : 1} show={(x) => `${x} ${x === 1 ? 'Portion' : 'Portions'}`} onChange={setN} /></div>
          <ul>
            {r.lines.map((l) => { const a = say(l); const on = got.includes(l.id); return <li key={l.id}><button type="button" className={cx('ing', on && 'on')} aria-pressed={on} onClick={() => setGot(on ? got.filter((x) => x !== l.id) : [...got, l.id])}><span className="tick" aria-hidden>{on && <Check size={15} strokeWidth={3.2} />}</span><span><b>{a.amount}</b> {a.name}{l.note && <span className="soft">, {l.note}</span>}{l.from && <span className="soft"> (instead of {findIng(l.from)?.many})</span>}</span></button></li> })}
          </ul>
          <div className="row between"><p className="soft small-text">Plus salt, pepper and water.</p><Segments label="Measurements" value={p.units} onChange={(units) => setPrefs({ units })} options={[{ id: 'metric', name: 'g' }, { id: 'imperial', name: 'oz' }]} /></div>
          {checks.length > 0 && <details className="checks"><summary>{checks.length} {checks.length === 1 ? 'Label' : 'Labels'} to Check for Halal</summary><ul>{checks.map((x) => <li key={x}><b>{titleCase(findIng(x)?.many ?? x)}.</b> {CHECK[x]}</li>)}</ul></details>}
          {mixes.map((x) => <details key={x} className="checks mix"><summary>How to Mix {titleCase(findIng(x)?.many ?? x)}</summary><HowToMix id={x} /></details>)}
        </section></div>

        <section className="method" aria-labelledby="method-h">
          <h2 id="method-h">Method</h2>
          {ways.length > 1 && <Segments label="How are you cooking it?" value={way} onChange={setWay} options={ways.map((w) => ({ id: w, name: WAY_NAMES[w] }))} />}
          <ol>{r.steps.map((s, i) => <li key={i}><p><Words parts={sayStep(s, way, r, written, k, p.units, findIng)} /></p></li>)}</ol>
        </section>

        <div className="recipe-side">
          <Macros d={d} />
          <Card className="field"><label htmlFor="note"><h2>Your Notes</h2></label><textarea id="note" rows={3} placeholder="Less chilli next time…" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== saved) note(id, text) }} /></Card>
          {credit && !r.own && <p className="credit">Photo: <a href={credit[2]} target="_blank" rel="noreferrer">{credit[1] || 'Untitled'}</a> by {credit[0]}, <Licence of={credit} />, cropped and adjusted. It shows a dish like this one, not this exact recipe.</p>}
          {r.source && <p className="credit">From <a href={r.source} target="_blank" rel="noreferrer">{r.source.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}</a></p>}
        </div>
      </main>

      {add && <AddSheet r={r} onClose={() => setAdd(false)} />}
      {more && <Sheet title={r.title} onClose={() => setMore(false)}><ul className="menu">
        <li><button type="button" onClick={() => { setMore(false); void share() }}><Share2 aria-hidden />Share the Recipe</button></li>
        {r.own && <li><button type="button" onClick={() => go(`/own/${id}`)}><Pencil aria-hidden />Edit It</button></li>}
        <li><button type="button" onClick={() => { const on = !hidden().has(id); const undo = hide(id, on); setMore(false); toast(on ? 'We won’t suggest it again' : 'It can come up again', undo) }}><EyeOff aria-hidden />{hidden().has(id) ? 'Suggest It Again' : 'Never Suggest This'}</button></li>
        {r.own && <li><button type="button" className="red" onClick={() => { const undo = deleteOwn(id); setMore(false); go('/saved', true); toast('Dinner deleted', undo) }}><Trash2 aria-hidden />Delete It</button></li>}
      </ul></Sheet>}
    </div>
  )
}

/** One step at a time, in big type, with the screen kept on. */
export function CookPage({ id, week, slot }: { id: string; week?: WeekId; slot?: string }) {
  const { d, written, n, k, way, ways, setWay, p } = useDinner(id, week, slot)
  const [at, setAt] = useKept(`step:${id}`, 0)
  const [aloud, setAloud] = useKept('aloud', false)
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    const hold = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { lock = l }, () => {}) }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => { document.removeEventListener('visibilitychange', hold); void lock?.release(); try { speechSynthesis.cancel() } catch { /* No voice here. */ } }
  }, [])
  const steps = d?.recipe.steps ?? []
  const s = steps[Math.min(at, steps.length - 1)]
  const parts = s && written && d ? sayStep(s, way, d.recipe, written, k, p.units, findIng) : []
  const words = sayPlainly(parts)
  useEffect(() => { if (h.current) { h.current.focus({ preventScroll: true }); h.current.parentElement!.scrollTop = 0 } }, [at])
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    speechSynthesis.cancel()
    if (aloud && words) { const u = new SpeechSynthesisUtterance(words); u.lang = 'en-GB'; u.rate = 0.95; speechSynthesis.speak(u) }
  }, [aloud, words])
  const last = at >= steps.length - 1
  const move = (v: number) => setAt(Math.max(0, Math.min(steps.length - 1, v)))
  const x = useRef<number | null>(null)
  if (!d || !s) return null
  const using = [...new Map(parts.filter((q): q is Extract<Said, { t: 'ing' }> => q.t === 'ing' && !!q.amount && !q.gone).map((q) => [q.name, q])).values()]
  return (
    <main id="main" className="cook" onKeyDown={(e) => { if ((e.target as HTMLElement).closest('.segments')) return; if (e.key === 'ArrowRight') move(at + 1); if (e.key === 'ArrowLeft') move(at - 1) }}
      onPointerDown={(e) => { x.current = e.pointerType === 'touch' ? e.clientX : null }} onPointerUp={(e) => { if (x.current !== null) { const by = e.clientX - x.current; if (Math.abs(by) > 70) move(at + (by < 0 ? 1 : -1)) } x.current = null }}>
      <header><IconButton icon={X} label="Stop cooking" className="on-deep" size={26} onClick={() => back(`/recipe/${id}`)} /><div className="grow"><b className="ellipsis block">{d.recipe.title}</b><span>For {n}</span></div>{'speechSynthesis' in window && <IconButton icon={aloud ? Volume2 : VolumeX} label={aloud ? 'Stop reading aloud' : 'Read each step aloud'} className="on-deep" aria-pressed={aloud} onClick={() => setAloud(!aloud)} />}</header>
      <div className="steps" role="img" aria-label={`Step ${at + 1} of ${steps.length}`}>{steps.map((_, i) => <span key={i} className={i <= at ? 'done' : ''} />)}</div>
      <div className="cook-in">
        {ways.length > 1 && at === 0 && <Segments label="How are you cooking it?" value={way} onChange={setWay} options={ways.map((w) => ({ id: w, name: WAY_NAMES[w] }))} />}
        <h1 ref={h} tabIndex={-1}>Step {at + 1}<span> of {steps.length}</span></h1>
        <p className="say"><Words parts={parts} /></p>
        {using.length > 0 && <ul className="using" aria-label="For this step">{using.map((q) => <li key={q.name}><b>{q.amount}</b> {q.name}</li>)}</ul>}
      </div>
      <footer><Button look="line" icon={ArrowLeft} disabled={at === 0} onClick={() => move(at - 1)}>Back</Button>{last ? <Button icon={Check} onClick={() => { setAt(0); back(`/recipe/${id}`); setTimeout(() => toast('Enjoy your dinner'), 250) }}>All Done</Button> : <Button icon={ArrowRight} onClick={() => move(at + 1)}>Next</Button>}</footer>
    </main>
  )
}
