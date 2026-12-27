import { useEffect } from 'react'
import { RefreshCw } from 'lucide-react'
import { ingredientBy } from '../lib/data.ts'
import type { Ingredient } from '../lib/types.ts'
import { isoDay, longDate } from '../lib/weeks.ts'
import type { List } from '../state/house.ts'
import { canLook, livePacks, lookUp, rowOf, service, useLooking } from '../state/live.ts'
import { store } from '../state/store.ts'
import { Card, Meter } from './kit.tsx'

const on = (at: number) => longDate(isoDay(new Date(at)))
const WHY = { key: 'It turned our key down, so check the key on the server.', trouble: 'It’s having trouble just now. We’ll try again later.', spent: 'This month’s free checks are used up. They come back a month after they were used.' }

/** The dearest things first, because that's where a wrong guess matters most. */
const buying = (list: List): Ingredient[] => list.items.filter((x) => x.status === 'buy' && !x.tick && x.shop && x.choice?.packs[0].pack.source !== 'you').sort((a, b) => b.cost - a.cost).map((x) => x.ing)

/** Looks up a new list's prices by itself. Once shopping has started it leaves them be, so nothing moves to another shop halfway round. */
export function usePrices(list: List) {
  const ready = !!service()?.on && !list.done && list.count > 0
  useEffect(() => { if (ready) void lookUp(buying(list)) }, [ready, list.items.length])
}

/** Where the list's prices came from. */
export function PriceNote({ list }: { list: List }) {
  const busy = useLooking()
  const s = service()
  const rows = list.items.filter((x) => x.status === 'buy' && x.cost > 0)
  const real = rows.filter((x) => (x.choice?.packs[0].pack.source ?? 'you') !== 'estimate').length
  if (busy) return <span role="status">Checking prices, {busy.done} of {busy.of} done. </span>
  if (!s?.on || !real) return <>Prices in grey are estimates. </>
  return real === rows.length ? <>Every price here has been checked. </> : <>{real} of these {rows.length} prices have been checked. The ones in grey are estimates. </>
}

/** On one item: when its price was looked up, and a way to do it again. */
export function LivePrices({ ing }: { ing: Ingredient }) {
  const busy = useLooking()
  const s = service()
  if (!s?.on || !canLook(ing)) return null
  const row = rowOf(ing)
  const got = [...livePacks().keys()].some((k) => k.endsWith(`:${ing.id}`))
  const again = !row || row.at < Date.now() - 2 * 864e5
  return (
    <p className="row small-text">
      <span className="grow soft">{!row ? 'Not checked online yet.' : got ? `Checked with ${s.from?.name} on ${on(row.at)}.` : `Looked up on ${on(row.at)}, with no price we could be sure of.`}</span>
      {again && !s.why && <button type="button" className="text-link" disabled={!!busy} onClick={() => void lookUp([ing], true)}>{busy ? 'Checking…' : row ? 'Check again' : 'Check now'}</button>}
    </p>
  )
}

/** The part of "How prices work" about looking them up. */
export function ServiceCard() {
  const s = service()
  const known = store.all('live').filter(([id]) => ingredientBy.has(id.replace(/^halal\./, ''))).length
  return (
    <Card>
      <h2><RefreshCw size={20} aria-hidden /> Checking prices online</h2>
      {s?.on ? (
        <>
          <p>Opening a shopping list looks up its prices with <a href={s.from!.url} target="_blank" rel="noreferrer">{s.from!.name}</a>, dearest first. Each one is kept, so nothing’s looked up twice in a hurry{known > 0 && <>. {known} {known === 1 ? 'thing has' : 'things have'} been checked so far</>}.</p>
          <Meter value={(s.of ?? 0) - (s.left ?? 0)} max={s.of ?? 1} label={`${(s.of ?? 0) - (s.left ?? 0)} of ${s.of} free checks used`} />
          <p className="soft small-text">{(s.of ?? 0) - (s.left ?? 0)} of {s.of} free checks used in the last month. It stops there, so it never costs anything.{s.why && s.why !== 'spent' ? ` ${WHY[s.why]}` : ''}</p>
        </>
      ) : <p>This isn’t switched on yet, so prices are estimates until you correct them. It needs a free key from a price service, added to the server.</p>}
    </Card>
  )
}
