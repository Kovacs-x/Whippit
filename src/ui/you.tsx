import { useRef, useState } from 'react'
import { ChevronRight, Download, Image as ImageIcon, Monitor, Moon, ReceiptText, Refrigerator, RotateCcw, Store as StoreIcon, Sun, Upload, Users } from 'lucide-react'
import { CREDITS, recipeBy, RECIPES } from '../lib/data.ts'
import { GROUP_NAMES, GROUPS } from '../lib/diet.ts'
import { hasItems } from '../lib/items.ts'
import { shopBy } from '../lib/shops.ts'
import { TASTES } from '../lib/tastes.ts'
import { isoDay } from '../lib/weeks.ts'
import { shopsOf, staples, inCupboard } from '../state/house.ts'
import { prefs, type Prefs } from '../state/prefs.ts'
import { store, type Cells } from '../state/store.ts'
import { saving, wipeAll } from '../state/disk.ts'
import { householdCode, leaveHousehold, useSync } from '../state/sync.ts'
import { ALLERGENS, UnitsPanel } from './panels.tsx'
import { Button, Card, Dot, PageHead, Segments, Sheet, To, toast } from './kit.tsx'
import { STEPS } from './setup.tsx'
import { InstallCard, installed } from './install.tsx'
import { go } from './nav.ts'

const names = (p: Prefs): Record<string, string> => ({
  shops: shopsOf(p).map((s) => shopBy[s].name).join(', '),
  people: `${p.adults} ${p.adults === 1 ? 'adult' : 'adults'}${p.kids ? `, ${p.kids} ${p.kids === 1 ? 'child' : 'children'}` : ''}`,
  food: [p.diet === 'everything' ? '' : p.diet === 'pescatarian' ? 'Fish, no meat' : p.diet === 'vegan' ? 'Vegan' : 'Vegetarian', p.halal.on ? 'Halal' : '', p.prawns ? '' : 'No prawns', ...p.avoid.map((a) => `No ${ALLERGENS.find((x) => x.id === a)!.name.toLowerCase()}`), p.dislikes.length ? `${p.dislikes.length} ${p.dislikes.length === 1 ? 'dislike' : 'dislikes'}` : ''].filter(Boolean).join(', ') || 'Everything',
  nights: `${p.nights.filter((n) => n.on).length} nights a week`,
  tastes: p.tastes.map((t) => TASTES.find((x) => x.id === t)!.name).join(', ') || 'A bit of everything',
  variety: `${GROUPS.map((g) => `${GROUP_NAMES[g].split(' ')[0]} ${p.most[g]}`).join(', ')}`,
  kitchen: `${p.kit.length} things to cook with`,
  cupboard: `${staples.filter((i) => inCupboard(i.id)).length} of ${staples.length} basics in`,
  budget: `£${p.budget} a week`,
})

export const theme = () => store.get<string>('~:theme') ?? 'auto'
export function applyTheme() { const t = theme(); const r = document.documentElement; if (t === 'auto') delete r.dataset.theme; else r.dataset.theme = t }

function Backup() {
  const file = useRef<HTMLInputElement>(null)
  const save = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'whippit', at: new Date().toISOString(), cells: store.dump() })], { type: 'application/json' }))
    a.download = `whippit-${isoDay(new Date())}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  const load = async (f: File) => {
    try {
      const d = JSON.parse(await f.text()) as { app?: string; cells?: Cells }
      if (d.app !== 'whippit' || !d.cells || typeof d.cells !== 'object') throw new Error('other')
      const before = store.write(Object.fromEntries(Object.entries(d.cells).filter(([k, c]) => /^[a-z]+(:|$)/.test(k) && c && typeof c === 'object' && 'v' in c).map(([k, c]) => [k, c.v])))
      toast('Backup restored', () => { store.write(before) })
    } catch { toast('That isn’t a Whippit backup') }
  }
  return <><li><button type="button" onClick={save}><Download aria-hidden /><span className="grow">Save a backup</span></button></li><li><button type="button" onClick={() => file.current?.click()}><Upload aria-hidden /><span className="grow">Restore a backup</span></button><input ref={file} type="file" accept="application/json,.json" className="sr" tabIndex={-1} aria-label="Backup file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = '' }} /></li></>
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
        <Card className="list"><ul className="menu"><li><To to="/you/share"><Users aria-hidden /><span className="grow"><b>Household</b><span className="soft small-text block">{!householdCode() ? 'Share the plan with other phones' : status === 'live' ? (people > 1 ? `${people} phones connected` : 'Shared and up to date') : 'Shared, offline right now'}</span></span><ChevronRight size={20} aria-hidden /></To></li><li><To to="/kitchen"><Refrigerator aria-hidden /><span className="grow"><b>In the kitchen</b><span className="soft small-text block">What’s left from last time</span></span><ChevronRight size={20} aria-hidden /></To></li></ul></Card>
        <Card className="list"><h2>What we plan around</h2><ul className="menu">{STEPS.map((s) => <li key={s.id}><To to={`/you/${s.id}`}><span className="grow"><b>{s.short}</b><span className="soft small-text block clip">{said[s.id]}</span></span><ChevronRight size={20} aria-hidden /></To></li>)}</ul></Card>
        <Card className="list"><h2>What the shops sell</h2><ul className="menu">{shopsOf(p).filter(hasItems).map((s) => <li key={s}><To to={`/shop/${s}`}><Dot shop={s} /><span className="grow"><b>{shopBy[s].name}</b></span><ChevronRight size={20} aria-hidden /></To></li>)}</ul></Card>
        <Card><h2>Look</h2><Segments label="Look" value={theme()} onChange={(t) => { store.set('~:theme', t); applyTheme() }} options={[{ id: 'auto', name: <><Monitor size={17} aria-hidden />Auto</> }, { id: 'light', name: <><Sun size={17} aria-hidden />Light</> }, { id: 'dark', name: <><Moon size={17} aria-hidden />Dark</> }]} /></Card>
        <UnitsPanel />
        <Card className="list"><h2>Everything else</h2><ul className="menu">
          <Backup />
          <li><To to="/you/prices"><ReceiptText aria-hidden /><span className="grow">How prices work</span><ChevronRight size={20} aria-hidden /></To></li>
          <li><To to="/you/photos"><ImageIcon aria-hidden /><span className="grow">Photo credits</span><ChevronRight size={20} aria-hidden /></To></li>
          <li><button type="button" className="red" onClick={() => setSure(true)}><RotateCcw aria-hidden /><span className="grow">Start again</span></button></li>
        </ul></Card>
        {!installed() && <InstallCard />}
        {saving === 'unsaved' && <p className="warn">This browser isn’t letting us save, so changes will be lost when you close it. Private windows often do this.</p>}
      </main>
      {sure && <Sheet title="Start again?" onClose={() => setSure(false)} foot={<><Button look="quiet" onClick={() => setSure(false)}>Keep it</Button><Button look="danger" onClick={() => { leaveHousehold(); void wipeAll().then(() => { setSure(false); applyTheme(); go('/', true) }) }}>Delete everything</Button></>}><p>This deletes your plans, lists, prices and settings from this phone.{householdCode() ? ' The rest of the household keeps theirs.' : ' Save a backup first if you might want them.'}</p></Sheet>}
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
      <PageHead title="How prices work" up="/you" />
      <main id="main" className="stack prose">
        <Card><h2><StoreIcon size={20} aria-hidden /> Where they come from</h2>
          <p>Every price shows where it came from. We use the first of these we have:</p>
          <ol><li><b>Your price.</b> One you’ve corrected. It’s remembered for the whole household.</li><li><b>A checked price.</b> One looked up online, with the date.</li><li><b>Our estimate.</b> Shown in grey. It’s based on typical own-brand prices, moved up or down for each shop using Which?’s November 2026 supermarket comparison.</li></ol>
          <p>M&amp;S, Co-op and Iceland weren’t in that comparison, so theirs are rougher.</p></Card>
        <Card><h2>Whole packs</h2><p>You can’t buy half a tin, so the total counts whole packs. The price a portion on each dinner only counts what goes in the pan. The gap between the two is food left for next time, and we take it off next week’s list if it keeps.</p></Card>
        <Card><h2>More than one shop</h2><p>We price the list at every mix of your shops, up to {p.maxShops} at once, and only suggest an extra stop when it saves £{p.minSaving} or more.</p></Card>
        <Card><h2>Making it more accurate</h2><p>Tap anything on the list, then the pencil, and type what you paid. After a few shops the prices are your own.</p></Card>
      </main>
    </div>
  )
}

export function PhotosPage() {
  const rows = RECIPES.filter((r) => CREDITS[r.id]).map((r) => ({ r, c: CREDITS[r.id] })).sort((a, b) => a.r.title.localeCompare(b.r.title))
  return (
    <div>
      <PageHead title="Photo credits" sub={`${rows.length} photos, shared under CC BY 2.0`} up="/you" />
      <main id="main" className="stack prose">
        <p>Thank you to the photographers. Each photo was cropped and its colours adjusted, and shows a dish like ours rather than our exact recipe. <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noreferrer">Read the licence</a>.</p>
        <Card><ul className="credits">{rows.map(({ r, c }) => <li key={r.id}><b>{recipeBy.get(r.id)!.title}</b><span><a href={c[2]} target="_blank" rel="noreferrer">{shorten(c[1])}</a> by {c[0]}</span></li>)}</ul></Card>
        <p className="soft small-text">Product lists come from Open Food Facts, under the Open Database Licence.</p>
      </main>
    </div>
  )
}
const shorten = (t: string) => (t.length > 60 ? `${t.slice(0, 57).trim()}…` : t || 'Untitled')
