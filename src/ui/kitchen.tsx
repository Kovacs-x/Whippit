import { useDeferredValue, useState } from 'react'
import { Plus, Refrigerator, Search, X } from 'lucide-react'
import type { Ingredient } from '../lib/types.ts'
import { INGREDIENTS } from '../lib/data.ts'
import { amountOf, title } from '../lib/format.ts'
import { addWeeks } from '../lib/weeks.ts'
import { findIng, kitchenAt, thisWeek, ticksOf, todayIso } from '../state/house.ts'
import { setStock } from '../state/actions.ts'
import { prefs } from '../state/prefs.ts'
import { Button, Card, Empty, IconButton, PageHead, Sheet, Stepper, To, toast } from './kit.tsx'

const stepFor = (i: Ingredient) => (i.unit === 'ea' ? 1 : (i.each && i.eachName ? i.each : (i.packs[0]?.size ?? 500) >= 500 ? 100 : 50))
const show = (i: Ingredient, q: number) => amountOf(i, q, i.unit === 'ea' ? 'ea' : i.eachName ? 'tin' : i.unit, prefs().units).amount

export function KitchenPage() {
  const [add, setAdd] = useState(false)
  const week = thisWeek()
  // What was here on Monday, plus whatever has been bought since.
  const have = new Map(kitchenAt(week))
  for (const [id, t] of ticksOf(week)) if (!id.startsWith('+')) have.set(id, (have.get(id) ?? 0) + t.q)
  const rows = [...have].flatMap(([id, q]) => { const i = findIng(id); return i && !i.staple && q > 0 ? [{ i, q }] : [] }).sort((a, b) => a.i.keeps - b.i.keeps || a.i.many.localeCompare(b.i.many))
  const soon = rows.filter((r) => r.i.keeps <= 7)
  const later = rows.filter((r) => r.i.keeps > 7)
  const list = (name: string, some: typeof rows) => some.length > 0 && (
    <Card className="aisle"><h2>{name}</h2><ul>{some.map(({ i, q }) => <li key={i.id} className="buy"><span className="buy-body"><span className="grow"><b>{title(i.many)}</b><To to={`/discover?with=${i.id}`} className="text-link small-text">Dinners that use it</To></span><Stepper label={i.many} value={q} max={1e5} step={stepFor(i)} show={(n) => show(i, n)} onChange={(n) => setStock(i.id, Math.max(0, n), todayIso())} /><IconButton icon={X} size={18} label={`None left: ${i.many}`} onClick={() => toast(`No ${i.many} left`, setStock(i.id, null, todayIso()))} /></span></li>)}</ul></Card>
  )
  return (
    <div>
      <PageHead title="In the kitchen" sub="Counted off next week’s list" up="/you" />
      <main id="main" className="stack">
        <div className="row"><Button look="deep" small icon={Plus} onClick={() => setAdd(true)}>Add something</Button><To to="/you/cupboard" className="btn quiet small">Oils, spices and basics</To></div>
        {rows.length ? <>{list('Use soon', soon)}{list('Keeps longer', later)}</> : <Empty icon={Refrigerator} title="Nothing counted yet"><p className="soft">Tick things off as you shop and we’ll work out what’s left each week. Or add what you’ve got now.</p></Empty>}
        <p className="soft small-text">Worked out from what you’ve bought and cooked, up to {week < addWeeks(week, 1) ? 'today' : 'now'}. Correct anything that’s wrong.</p>
      </main>
      {add && <AddStock onClose={() => setAdd(false)} />}
    </div>
  )
}

function AddStock({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<Ingredient | null>(null)
  const [n, setN] = useState(0)
  const found = useDeferredValue(q).trim().toLowerCase()
  const hits = found.length > 1 ? INGREDIENTS.filter((i) => !i.staple && i.many.toLowerCase().includes(found)).slice(0, 12) : []
  return (
    <Sheet title={pick ? title(pick.many) : 'What have you got?'} onClose={onClose} foot={pick && <><Button look="quiet" onClick={() => setPick(null)}>Back</Button><Button wide disabled={n <= 0} onClick={() => { const undo = setStock(pick.id, n, todayIso()); onClose(); toast(`${title(pick.many)} added`, undo) }}>Add</Button></>}>
      {pick ? <div className="center pad"><Stepper label={pick.many} value={n} max={1e5} step={stepFor(pick)} show={(x) => (x ? show(pick, x) : 'None')} onChange={setN} /></div> : <>
        <div className="search"><Search size={19} aria-hidden /><input type="search" aria-label="Search ingredients" placeholder="Rice, carrots, chicken…" value={q} autoFocus onChange={(e) => setQ(e.target.value)} /></div>
        <ul className="menu">{hits.map((i) => <li key={i.id}><button type="button" onClick={() => { setPick(i); setN(i.packs[0]?.size ?? stepFor(i)) }}>{title(i.many)}</button></li>)}</ul>
        {found.length > 1 && !hits.length && <p className="soft">Nothing in our dinners is called that. Oils and spices are under basics.</p>}
      </>}
    </Sheet>
  )
}
