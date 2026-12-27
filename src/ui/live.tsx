import { useEffect } from 'react'
import { RefreshCw } from 'lucide-react'
import { askFor, DAY_LIST, worthwhile } from '../lib/live.ts'
import type { ShopId } from '../lib/shops.ts'
import type { Ingredient } from '../lib/types.ts'
import { isoDay, nearDate } from '../lib/weeks.ts'
import { shopsOf, type List } from '../state/house.ts'
import { canLook, dayRead, guessing, livePacks, lookUp, rowOf, service, toAsk, useLooking } from '../state/live.ts'
import { prefs } from '../state/prefs.ts'
import { store } from '../state/store.ts'
import { Card, Meter } from './kit.tsx'

/** "today", or "on 27 December". */
const on = (at: number | string) => nearDate(isoDay(new Date(at))).replace(/^(?=\d)/, 'on ')
const WHY = { key: 'It turned our key down, so check the key on the server.', trouble: 'It’s having trouble just now. We’ll try again later.' }

/** What a list is still guessing at, and the shop we'd buy it from. */
const guesses = (list: List) => list.items.filter((x) => x.status === 'buy' && !x.tick && x.shop && x.choice?.packs[0].pack.source !== 'you' && guessing(x.ing, x.shop))

/** Looks up a new list's prices by itself. Once shopping has started it leaves them be, so nothing moves to another shop halfway round. */
export function usePrices(list: List) {
  const busy = useLooking(), s = service()
  const asks = s?.on && s.left && !busy && !list.done ? worthwhile(guesses(list), s.left, s.of ?? 1).map((x): [Ingredient, ShopId[]] => [x.ing, [x.shop!]]) : []
  // A real price can move something to another shop, and then we ask that one. Nothing's asked twice, so it always comes to an end.
  const key = asks.map(([i, [shop]]) => askFor(i.id, shop)).join()
  useEffect(() => { if (key) void lookUp(asks) }, [key])
}

/** Where the list's prices came from. */
export function PriceNote({ list }: { list: List }) {
  const busy = useLooking()
  const rows = list.items.filter((x) => x.status === 'buy' && x.cost > 0)
  const real = rows.filter((x) => (x.choice?.packs[0].pack.source ?? 'you') !== 'estimate').length
  if (busy) return <span role="status">Checking prices, {busy.done} of {busy.of} done. </span>
  if (!real) return <>Prices in grey are estimates. </>
  return real === rows.length ? <>Every price here has been checked. </> : <>{real} of these {rows.length} prices {real === 1 ? 'has' : 'have'} been checked. The ones in grey are estimates. </>
}

export const Source = () => <a href={DAY_LIST.url} target="_blank" rel="noreferrer">{DAY_LIST.name}</a>

/** On one item: where its prices came from, and a way to look them up again. */
export function LivePrices({ ing }: { ing: Ingredient }) {
  const busy = useLooking()
  const s = service()
  const ours = shopsOf(prefs()).flatMap((shop) => livePacks().get(`${shop}:${ing.id}`)?.packs ?? [])
  const day = ours.some((p) => p.day)
  const asks = !!s?.on && canLook(ing)
  if (!day && !asks) return null
  const row = rowOf(ing)
  const got = ours.some((p) => !p.day)
  const shops = asks && !s.why ? toAsk(ing) : []
  return (
    <p className="small-text">
      <span className="soft">{day && <>{got ? 'Some' : 'Checked'} prices are from <Source />’s free daily list. </>}{asks && (row?.at ? got ? `Looked up with ${s.from?.name} ${on(row.at)}.` : `Looked up ${on(row.at)}, with no ${day ? 'more prices' : 'price'} we could be sure of.` : !day && 'Not checked online yet.')} </span>
      {shops.length > 0 && <button type="button" className="text-link" disabled={!!busy} onClick={() => void lookUp([[ing, shops]], true)}>{busy ? 'Checking…' : !row?.at ? 'Check Now' : shops.some((x) => row.asked?.[x]) ? 'Check Again' : 'Check Our Other Shops'}</button>}
    </p>
  )
}

/** The part of "How prices work" about reading them online. */
export function ServiceCard() {
  const s = service()
  const day = dayRead()
  const known = store.all<{ at: number }>('live').filter(([, r]) => r.at > 0).length
  const used = (s?.of ?? 0) - (s?.left ?? 0)
  return (
    <Card>
      <h2><RefreshCw size={20} aria-hidden /> Checking Prices Online</h2>
      <p><b>Everyday things.</b> Each morning, 20 kinds of staple such as milk, eggs, onions and rice are read at Tesco, Sainsbury’s, Asda and Aldi. {day ? `We last got them ${on(day)}.` : 'We’ll fetch them when you’re online.'}</p>
      <p className="soft small-text">Source: <Source />, {DAY_LIST.title}, <a href={DAY_LIST.licence} target="_blank" rel="noreferrer">CC BY 4.0</a>. We match it to the things in our dinners.</p>
      {s?.on ? (
        <>
          <p><b>Everything else.</b> Opening a shopping list looks up what we’re guessing at with <a href={s.from!.url} target="_blank" rel="noreferrer">{s.from!.name}</a>, dearest first, at the shop we’d buy it from. Cheap things stay as estimates unless you tap one and check it. Each price is kept, so nothing’s looked up twice in a hurry{known > 0 && <>. {known} {known === 1 ? 'thing has' : 'things have'} been looked up so far</>}.</p>
          <Meter value={used} max={s.of ?? 1} label={`${used} of about ${s.of} free checks used`} />
          <p className="soft small-text">{used} of about {s.of} free checks used this month. {s.why === 'spent' ? 'They start again on the 1st.' : 'It stops there, so it never costs anything.'}{s.why && s.why !== 'spent' ? ` ${WHY[s.why]}` : ''}</p>
        </>
      ) : <p><b>Everything else</b> is an estimate until you correct it. A free Grocery Stats key, added to the server, lets the app look up most of it.</p>}
    </Card>
  )
}
