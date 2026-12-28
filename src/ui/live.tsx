import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { notFood } from '../lib/food.ts'
import { andList } from '../lib/format.ts'
import { askFor, DAY_LIST, GUIDE, PAL, READ_AGAIN, searchWords, worthwhile, type LivePack } from '../lib/live.ts'
import { shopBy, type ShopId } from '../lib/shops.ts'
import type { Ingredient } from '../lib/types.ts'
import { isoDay, nearDate } from '../lib/weeks.ts'
import { shopsOf, type List } from '../state/house.ts'
import { canLook, dayRead, guessing, livePacks, lookUp, rowOf, service, toAsk, useLooking } from '../state/live.ts'
import { prefs } from '../state/prefs.ts'
import { askShop, canAsk, checkToday, coming, follow, heard, lastAsked, readNow, stale, today, toFollow, wanting } from '../state/today.ts'
import { Button, Card, Meter } from './kit.tsx'

/** "today", or "on 27 December". */
const on = (at: number | string) => nearDate(isoDay(new Date(at))).replace(/^(?=\d)/, 'on ')
const WHY = { key: 'It turned our key down, so check the key on the server.', trouble: 'It’s having trouble just now. We’ll try again later.' }

/** What a list is still guessing at, and the shop we'd buy it from. */
const guesses = (list: List) => list.items.filter((x) => x.status === 'buy' && !x.tick && x.shop && x.choice?.packs[0].pack.source !== 'you' && guessing(x.ing, x.shop))

/** Checks a list's prices by itself when it's opened. Once shopping has started it leaves them be, so nothing moves to another shop halfway round. */
export function usePrices(list: List) {
  const busy = useLooking(), s = service(), calm = !busy && !list.done, up = heard()
  const read = calm && up ? list.items.filter((x) => x.status === 'buy' && !x.tick && wanting(x.ing)).map((x) => x.ing) : []
  const picked = calm && up && !read.length ? toFollow(list) : []
  // The other service is for what that hasn't got, because it only allows a few lookups a month.
  const asks = calm && up && !read.length && !picked.length && s?.on && s.left ? worthwhile(guesses(list).filter((x) => !coming(x.ing)), s.left, s.of ?? 1).map((x): [Ingredient, ShopId[]] => [x.ing, [x.shop!]]) : []
  // A real price can move something to another shop, and then we ask that one. Nothing's asked twice, so it always comes to an end.
  const key = !calm ? '' : !up ? 'first' : read.length ? read.map((i) => i.id).join() : picked.length ? picked.map((x) => x.seen).join() : asks.map(([i, [shop]]) => askFor(i.id, shop)).join()
  useEffect(() => { if (key === 'first') void checkToday(); else if (read.length) void readNow(read); else if (picked.length) void follow(picked); else if (key) void lookUp(asks) }, [key])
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

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>
const Pal = () => <Out to={PAL.url}>{PAL.name}</Out>
const Day = () => <Out to={DAY_LIST.url}>{DAY_LIST.name}</Out>
const Stats = () => { const f = service()?.from; return f ? <Out to={f.url}>{f.name}</Out> : null }
const from = (p: Pick<LivePack, 'day' | 'url'>) => (p.day ? Day : p.url?.startsWith(PAL.url) ? Pal : Stats)
/** Who some prices came from: "MyGroceryPal and Yappman Data". */
export function Sources({ of }: { of?: Pick<LivePack, 'day' | 'url'>[] }) {
  const all = [Pal, Day, Stats].filter((X) => (of ? of.some((p) => from(p) === X) : X === Pal ? today()?.on : X === Day || service()?.on))
  return all.map((X, n) => <span key={n}>{n ? (n === all.length - 1 ? ' and ' : ', ') : ''}<X /></span>)
}

/** On one item: where its prices came from, and a way to check them again. */
export function LivePrices({ ing }: { ing: Ingredient }) {
  const busy = useLooking(), s = service(), t = today(), row = rowOf(ing)
  const at = (shop: ShopId) => livePacks().get(`${shop}:${ing.id}`)?.packs ?? []
  const ours = shopsOf(prefs()).flatMap(at)
  const old = t?.why ? [] : stale(ing, READ_AGAIN.tapped)
  const gaps = s?.on && !s.why && canLook(ing) ? toAsk(ing).filter((x) => !at(x).length) : []
  if (!ours.length && !old.length && !gaps.length && !row?.at) return null
  return (
    <p className="small-text">
      <span className="soft">{ours.length ? <>Checked prices are from <Sources of={ours} />. </> : row?.at ? `We looked ${on(row.at)} and found no price we could be sure of. ` : 'Not checked online yet. '}</span>
      {old.length + gaps.length > 0 && <button type="button" className="text-link" disabled={!!busy} onClick={() => void (old.length ? readNow([ing], true) : lookUp([[ing, gaps]], true))}>{busy ? 'Checking…' : !row?.at ? 'Check Now' : old.length ? 'Check Again' : `Try ${s!.from!.name}`}</button>}
    </p>
  )
}

const NO = { spent: 'That’s all the free checks for today. They start again at midnight.', trouble: 'We couldn’t check just now. Try again later.' }
/** Under a search: finds what the shop has that fits, at today's prices. */
export function AskShop({ shop, q, found }: { shop: ShopId; q: string; /** How many things with a checked price are showing. */ found: number }) {
  const [busy, setBusy] = useState(false)
  const [no, setNo] = useState<{ on: string; why: keyof typeof NO } | null>(null)
  const words = searchWords(q), on = `${shop} ${words}`, name = shopBy[shop].name
  if (words.length < 3 || !canAsk(shop)) return null
  if (notFood(words)) return <p className="soft small-text">We only check the price of food.</p>
  if (lastAsked(shop, q)) return <p className="soft small-text" role="status">{found ? <>{name}’s prices today, from <Pal />.</> : <><Pal /> has nothing like that at {name}.</>}</p>
  if (no?.on === on) return <p className="soft small-text" role="status">{NO[no.why]}</p>
  return <Button look="quiet" icon={RefreshCw} wide disabled={busy} onClick={async () => { setBusy(true); const why = await askShop(shop, q); setNo(why ? { on, why } : null); setBusy(false) }}>{busy ? 'Checking…' : 'Check Today’s Prices'}</Button>
}

const names = (shops: ShopId[]) => andList(shops.map((x) => shopBy[x].name))
/** The part of "How prices work" about reading them online. */
export function ServiceCard() {
  const s = service(), t = today(), p = prefs(), day = dayRead()
  const used = (s?.of ?? 0) - (s?.left ?? 0)
  const read = p.shops.filter((x) => PAL.shops.includes(x)), not = shopsOf(p).filter((x) => !PAL.shops.includes(x))
  return (
    <Card>
      <h2><RefreshCw size={20} aria-hidden /> Checking Prices Online</h2>
      {t?.on && t.of > 0 && read.length > 0 && <>
        <p><b>Food our dinners need.</b> <Pal /> reads the supermarkets every day, so we ask it what each ingredient costs at {names(read)}. Opening a shopping list checks anything on it that’s more than two days old. What our dinners use most is checked every week.</p>
        <Meter value={t.done} max={t.of} label={`${t.done} of ${t.of} ingredients checked`} />
        <p className="soft small-text">{t.done < t.of ? <>{t.done} of {t.of} ingredients checked so far. {t.why === 'trouble' ? 'It isn’t answering just now, so we’ll try again later.' : t.why === 'spent' ? 'That’s all the free checks for today, and they start again at midnight.' : `The rest will follow ${(t.next ?? 0) > 18e5 ? 'tomorrow' : 'in the next few minutes'}.`}</> : <>All {t.of} have been checked. {t.why === 'trouble' && 'It isn’t answering just now, so we’ll try again later.'}</>}</p>
      </>}
      {t?.on && read.length > 0 && <p><b>Other food.</b> Search a shop or add something to your list, then choose Check Today’s Prices. Whatever you pick is kept up to date.</p>}
      {not.length > 0 && <p>There are no prices we can read for {names(not)}, so those are estimates until you correct them.{not.filter((x) => GUIDE[x]).map((x) => ` For ${shopBy[x].name} we go by what ${shopBy[GUIDE[x]!].name} charges.`)}</p>}
      <p><b>Everyday things.</b> Each morning, 20 kinds of staple such as milk, eggs, onions and rice are read at Tesco, Sainsbury’s, Asda and Aldi, with the day each offer ends. {day ? `We last got them ${on(day)}.` : 'We’ll fetch them when you’re online.'}</p>
      <p className="soft small-text">Source: <Day />, {DAY_LIST.title}, <a href={DAY_LIST.licence} target="_blank" rel="noreferrer">CC BY 4.0</a>. We match it to the things in our dinners.</p>
      {s?.on && (
        <>
          <p><b>{t?.on ? 'Anything still missing.' : 'Everything else.'}</b> Opening a shopping list looks up what we’re still guessing at with <Stats />, dearest first, at the shop we’d buy it from.</p>
          <Meter value={used} max={s.of ?? 1} label={`${used} of about ${s.of} free checks used`} />
          <p className="soft small-text">{used} of about {s.of} free checks used this month. {s.why === 'spent' ? 'They start again on the 1st.' : 'It stops there, so it never costs anything.'}{s.why && s.why !== 'spent' ? ` ${WHY[s.why]}` : ''}</p>
        </>
      )}
      {!s?.on && !t?.on && <p><b>Everything else</b> is an estimate until you correct it.</p>}
    </Card>
  )
}
