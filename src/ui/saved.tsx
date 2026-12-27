import { useState } from 'react'
import { BookOpen, CalendarHeart, CalendarPlus, EyeOff, Heart, Plus, Trash2 } from 'lucide-react'
import { titleCase } from '../lib/format.ts'
import { addWeeks, longDate, weekName } from '../lib/weeks.ts'
import { detailsOf, hidden, library, loved, recipeAsWritten, thisWeek } from '../state/house.ts'
import { hide, reuseWeek, type SavedWeek } from '../state/actions.ts'
import { store } from '../state/store.ts'
import { Button, Card, Empty, IconButton, PageHead, Photo, Segments, Sheet, toast, useKept } from './kit.tsx'
import { DinnerCard } from './discover.tsx'
import { go } from './nav.ts'

type Tab = 'loved' | 'own' | 'weeks' | 'hidden'
export function SavedPage() {
  const [tab, setTab] = useKept<Tab>('saved-tab', 'loved')
  const [use, setUse] = useState<SavedWeek | null>(null)
  const favs = [...loved()].flatMap((id) => detailsOf(id) ?? [])
  const own = library().filter((r) => r.own).flatMap((r) => detailsOf(r.id) ?? [])
  const weeks = store.all<SavedWeek>('saved').sort((a, b) => b[1].at.localeCompare(a[1].at))
  const never = [...hidden()].flatMap((id) => recipeAsWritten(id) ?? [])
  return (
    <div>
      <PageHead title="Saved" sub="Favourites, your own dinners and weeks worth repeating">
        <Segments label="Saved" value={tab} onChange={setTab} options={[{ id: 'loved', name: 'Favourites' }, { id: 'own', name: 'Our Own' }, { id: 'weeks', name: 'Weeks' }, ...(never.length ? [{ id: 'hidden' as const, name: 'Never' }] : [])]} />
      </PageHead>
      <main id="main" className="stack">
        {tab === 'loved' && (favs.length ? <div className="grid">{favs.map((c) => <DinnerCard key={c.recipe.id} c={c} wide />)}</div> : <Empty icon={Heart} title="No Favourites Yet"><p className="soft">Tap the heart on a dinner. Favourites come up more often in your plans, but never two weeks running.</p><Button onClick={() => go('/discover')}>Look Around</Button></Empty>)}
        {tab === 'own' && (own.length ? <><Button look="deep" icon={Plus} onClick={() => go('/own/new')}>Add a Dinner</Button><div className="grid">{own.map((c) => <DinnerCard key={c.recipe.id} c={c} wide />)}</div></> : <Empty icon={BookOpen} title="Add Your Own Dinners"><p className="soft">Type one in, paste it, or bring it from a website. We’ll price it, add it to plans, and swap out any pork or alcohol.</p><Button icon={Plus} onClick={() => go('/own/new')}>Add a Dinner</Button></Empty>)}
        {tab === 'weeks' && (weeks.length ? weeks.map(([id, w]) => { const dinners = Object.values(w.meals).flatMap((m) => (m.r ? recipeAsWritten(m.r) ?? [] : [])); return (
          <Card key={id} className="saved-week"><div className="row"><div className="grow"><h2>{titleCase(w.name)}</h2><p className="soft small-text">{dinners.length} dinners, saved {longDate(w.at)}</p></div><IconButton icon={Trash2} label={`Delete ${w.name}`} onClick={() => { const before = store.set(`saved:${id}`, null); toast('Week deleted', () => { store.write(before) }) }} /></div><div className="mini-plates">{dinners.slice(0, 7).map((r, k) => <span key={k} className="plate" title={r.title}><Photo recipe={r} /></span>)}</div><Button look="quiet" small icon={CalendarPlus} onClick={() => setUse(w)}>Use It Again</Button></Card>
        ) }) : <Empty icon={CalendarHeart} title="No Saved Weeks Yet"><p className="soft">When a week goes down well, open the menu on your plan and save it to use again.</p></Empty>)}
        {tab === 'hidden' && never.map((r) => <Card key={r.id} className="row"><EyeOff size={20} aria-hidden className="soft" /><b className="grow">{r.title}</b><Button look="quiet" small onClick={() => toast(`${r.title} can come up again`, hide(r.id, false))}>Allow</Button></Card>)}
      </main>
      {use && <Sheet title="Use It for Which Week?" onClose={() => setUse(null)}><ul className="menu">{[0, 1, 2].map((n) => { const w = addWeeks(thisWeek(), n); return <li key={w}><button type="button" onClick={() => { const undo = reuseWeek(w, use); setUse(null); go(`/plan/${w}`); toast(`${use.name} is on`, undo) }}><CalendarPlus aria-hidden />{weekName(w)}</button></li> })}</ul><p className="soft small-text">It replaces whatever’s planned that week.</p></Sheet>}
    </div>
  )
}
