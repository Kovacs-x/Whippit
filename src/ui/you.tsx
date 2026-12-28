import { useRef, useState } from 'react'
import { BadgePercent, ChevronRight, Download, Image as ImageIcon, Monitor, Moon, ReceiptText, Refrigerator, RotateCcw, Store as StoreIcon, Sun, Upload, Users } from 'lucide-react'
import { CREDITS, recipeBy, RECIPES } from '../lib/data.ts'
import { title } from '../lib/format.ts'
import { GROUP_NAMES, GROUPS } from '../lib/diet.ts'
import { hasItems } from '../lib/items.ts'
import { shopBy, SHOPS } from '../lib/shops.ts'
import { TASTES } from '../lib/tastes.ts'
import { shopsOf, staples, inCupboard } from '../state/house.ts'
import { prefs, type Prefs } from '../state/prefs.ts'
import { restoreBackup, saveBackup } from '../state/backup.ts'
import { store } from '../state/store.ts'
import { saving, wipeAll } from '../state/disk.ts'
import { householdCode, leaveHousehold, useSync } from '../state/sync.ts'
import { ALLERGENS, UnitsPanel } from './panels.tsx'
import { Button, Card, Dot, PageHead, Segments, Sheet, To, toast } from './kit.tsx'
import { STEPS } from './setup.tsx'
import { InstallCard, installed } from './install.tsx'
import { service } from '../state/live.ts'
import { CardBadge } from './badges.tsx'
import { Licence } from './recipe.tsx'
import { ServiceCard } from './live.tsx'
import { go } from './nav.ts'
import { clearTimers } from './timers.tsx'

const names = (p: Prefs): Record<string, string> => ({
  shops: shopsOf(p).map((s) => shopBy[s].name).join(', '),
  people: `${p.adults} ${p.adults === 1 ? 'adult' : 'adults'}${p.kids ? `, ${p.kids} ${p.kids === 1 ? 'child' : 'children'}` : ''}`,
  food: title([p.diet === 'everything' ? '' : p.diet === 'pescatarian' ? 'fish, no meat' : p.diet, p.halal.on ? 'halal' : '', p.prawns ? '' : 'no prawns', ...p.avoid.map((a) => `no ${ALLERGENS.find((x) => x.id === a)!.name.toLowerCase()}`), p.dislikes.length ? `${p.dislikes.length} ${p.dislikes.length === 1 ? 'dislike' : 'dislikes'}` : ''].filter(Boolean).join(', ') || 'everything'),
  nights: `${p.nights.filter((n) => n.on).length} nights a week`,
  tastes: p.tastes.map((t) => TASTES.find((x) => x.id === t)!.name).join(', ') || 'A bit of everything',
  variety: [...Object.keys(p.weekly).map((c) => `${c} Every Week`), ...GROUPS.map((g) => `${GROUP_NAMES[g].split(' ')[0]} ${p.most[g]}`)].join(', '),
  kitchen: `${p.kit.length} things to cook with`,
  cupboard: `${staples.filter((i) => inCupboard(i.id)).length} of ${staples.length} basics in`,
  budget: `£${p.budget} a week`,
})

export const theme = () => store.get<string>('~:theme') ?? 'auto'
let set = false
/** On "Auto" the page is left as it was, in case whatever's showing it has a theme of its own. */
export function applyTheme() { const t = theme(); const r = document.documentElement; if (t !== 'auto') { r.dataset.theme = t; set = true } else if (set) { delete r.dataset.theme; set = false } }

function Backup() {
  const file = useRef<HTMLInputElement>(null)
  const load = async (f: File) => { const undo = await restoreBackup(f); if (undo) toast('Backup restored', undo); else toast('That isn’t a Whippit backup') }
  return <><li><button type="button" onClick={saveBackup}><Download aria-hidden /><span className="grow">Save a Backup</span></button></li><li><button type="button" onClick={() => file.current?.click()}><Upload aria-hidden /><span className="grow">Restore a Backup</span></button><input ref={file} type="file" accept="application/json,.json" className="sr" tabIndex={-1} aria-label="Backup file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = '' }} /></li></>
}

export function YouPage() {
  const p = prefs()
  const { status, people } = useSync()
  const [sure, setSure] = useState(false)
  const said = names(p)
  return (
    <div>
      <PageHead title="You" sub="Your household and how it eats" />
      <main id="main" className="stack you">
        <Card className="list"><ul className="menu"><li><To to="/you/share"><Users aria-hidden /><span className="grow"><b>Household</b><span className="soft small-text block">{!householdCode() ? 'Share the plan with other phones' : status === 'live' ? (people > 1 ? `${people} phones connected` : 'Shared and up to date') : 'Shared, offline right now'}</span></span><ChevronRight size={20} aria-hidden /></To></li><li><To to="/kitchen"><Refrigerator aria-hidden /><span className="grow"><b>In the Kitchen</b><span className="soft small-text block">What’s left from last time</span></span><ChevronRight size={20} aria-hidden /></To></li></ul></Card>
        <Card className="list"><h2>What We Plan Around</h2><ul className="menu">{STEPS.map((s) => <li key={s.id}><To to={`/you/${s.id}`}><span className="grow"><b>{s.short}</b><span className="soft small-text block clip">{said[s.id]}</span></span><ChevronRight size={20} aria-hidden /></To></li>)}</ul></Card>
        <Card className="list"><h2>What the Shops Sell</h2><ul className="menu">{shopsOf(p).filter(hasItems).map((s) => <li key={s}><To to={`/shop/${s}`}><Dot shop={s} /><span className="grow"><b>{shopBy[s].name}</b></span><ChevronRight size={20} aria-hidden /></To></li>)}</ul></Card>
        <Card><h2>Look</h2><Segments label="Look" value={theme()} onChange={(t) => { store.set('~:theme', t); applyTheme() }} options={[{ id: 'auto', name: <><Monitor size={17} aria-hidden />Auto</> }, { id: 'light', name: <><Sun size={17} aria-hidden />Light</> }, { id: 'dark', name: <><Moon size={17} aria-hidden />Dark</> }]} /></Card>
        <UnitsPanel />
        <Card className="list"><h2>Everything Else</h2><ul className="menu">
          <Backup />
          <li><To to="/you/prices"><ReceiptText aria-hidden /><span className="grow">How Prices Work</span><ChevronRight size={20} aria-hidden /></To></li>
          <li><To to="/you/photos"><ImageIcon aria-hidden /><span className="grow">Photo Credits</span><ChevronRight size={20} aria-hidden /></To></li>
          <li><button type="button" className="red" onClick={() => setSure(true)}><RotateCcw aria-hidden /><span className="grow">Start Again</span></button></li>
        </ul></Card>
        {!installed() && <InstallCard />}
        {saving === 'unsaved' && <p className="warn">This browser isn’t letting us save, so changes will be lost when you close it. Private windows often do this.</p>}
      </main>
      {sure && <Sheet title="Start Again?" onClose={() => setSure(false)} foot={<><Button look="quiet" onClick={() => setSure(false)}>Keep It</Button><Button look="danger" onClick={() => { leaveHousehold(); clearTimers(); void wipeAll().then(() => { setSure(false); applyTheme(); go('/', true) }) }}>Delete Everything</Button></>}><p>This deletes your plans, lists, prices and settings from this phone.{householdCode() ? ' The rest of the household keeps theirs.' : ' Save a backup first if you might want them.'}</p></Sheet>}
    </div>
  )
}

export function SettingPage({ id }: { id: string }) {
  const s = STEPS.find((x) => x.id === id)
  if (!s) return null
  const p = prefs()
  return <div><PageHead title={s.short} sub={s.intro} up="/you" /><main id="main" className="stack"><s.Panel />{s.ok && !s.ok(p) && <p className="warn">{s.why}.</p>}<p className="soft small-text center">Saved as you go. It applies the next time you plan or shuffle.</p></main></div>
}

export function PricesPage() {
  const p = prefs()
  return (
    <div>
      <PageHead title="How Prices Work" up="/you" />
      <main id="main" className="stack prose">
        <Card><h2><StoreIcon size={20} aria-hidden /> Where They Come From</h2>
          <p>Every price shows where it came from. We use the first of these we have:</p>
          <ol><li><b>Your price.</b> One you’ve corrected. It’s remembered for the whole household.</li><li><b>A checked price.</b> One read online, with the date.</li><li><b>Our estimate.</b> Shown in grey. It’s based on typical own-brand prices, moved up or down for each shop using Which?’s November 2026 supermarket comparison, and by what your other shops charge for the same thing now.</li></ol>
          <p>M&amp;S, Co-op and Iceland weren’t in that comparison, so theirs are rougher.</p></Card>
        <Card><h2><BadgePercent size={20} aria-hidden /> Loyalty Prices</h2>
          <p>Where a loyalty card makes something cheaper, that’s the price we use, with the card’s badge beside it. Tap the item to see what it is without the card, and when the offer ends.</p>
          <ul className="badge-key">{SHOPS.filter((s) => s.card).map((s) => <li key={s.id}><CardBadge shop={s.id} quiet />{s.card!.name}</li>)}</ul>
          <p>We find these at Tesco and Sainsbury’s{service()?.on && ', and sometimes at Morrisons'}. Anywhere else, type in the price and mark it as the card’s. Asda Rewards and M&amp;S Sparks pay you back later, so they don’t change a price. <To to="/you/shops" className="text-link">Choose your cards</To></p></Card>
        <Card><h2>Whole Packs</h2><p>You can’t buy half a tin, so the total counts whole packs, and multi-buys when you need that many. The price a portion on each dinner only counts what goes in the pan. The gap between the two is food left for next time, and we take it off next week’s list if it keeps.</p></Card>
        <Card><h2>More Than One Shop</h2><p>Each thing on the list goes to whichever of your shops is cheapest{p.maxShops > 1 && p.minSaving ? `, as long as going to another one saves £${p.minSaving} or more` : ''}. {p.maxShops > 1 ? `We use up to ${p.maxShops === 2 ? 'two' : 'three'} supermarkets in a week.` : 'You’ve asked for one supermarket a week.'} <To to="/you/shops" className="text-link">Change that</To></p></Card>
        <ServiceCard />
        <Card><h2>Making It More Accurate</h2><p>Tap anything on the list, then the pencil, and type what you paid. After a few shops the prices are your own.</p></Card>
      </main>
    </div>
  )
}

export function PhotosPage() {
  const rows = RECIPES.filter((r) => CREDITS[r.id]).map((r) => ({ r, c: CREDITS[r.id] })).sort((a, b) => a.r.title.localeCompare(b.r.title))
  return (
    <div>
      <PageHead title="Photo Credits" sub={`${rows.length} photos, free to use with thanks`} up="/you" />
      <main id="main" className="stack prose">
        <p>Thank you to the photographers. Each photo was cropped and its colours adjusted, and shows a dish like ours rather than our exact recipe. They’re shared under <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noreferrer">CC BY 2.0</a>, apart from the few that say something else.</p>
        <Card><ul className="credits">{rows.map(({ r, c }) => <li key={r.id}><b>{recipeBy.get(r.id)!.title}</b><span><a href={c[2]} target="_blank" rel="noreferrer">{shorten(c[1])}</a> by {c[0]}{c[3] && <>, <Licence of={c} /></>}</span></li>)}</ul></Card>
        <p className="soft small-text">Product lists come from Open Food Facts, under the Open Database Licence.</p>
      </main>
    </div>
  )
}
const shorten = (t: string) => (t.length > 60 ? `${t.slice(0, 57).trim()}…` : t || 'Untitled')
