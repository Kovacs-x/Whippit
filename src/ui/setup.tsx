import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronLeft, Share, Upload, Users } from 'lucide-react'
import { RECIPES } from '../lib/data.ts'
import { restoreBackup } from '../state/backup.ts'
import { firstWeek, planWeek } from '../state/house.ts'
import { prefs, setPrefs, type Prefs } from '../state/prefs.ts'
import { Button, IconButton, Logo, toast } from './kit.tsx'
import { BudgetPanel, CupboardPanel, FoodPanel, KitPanel, NightsPanel, PeoplePanel, ShopsPanel, TastesPanel, VarietyPanel } from './panels.tsx'
import { back, go } from './nav.ts'
import { installed, onIphone } from './install.tsx'
import { revealNext } from './plan.tsx'

interface Step { id: string; title: string; intro: string; short: string; Panel: () => ReactNode; ok?: (p: Prefs) => boolean; why?: string }
export const STEPS: Step[] = [
  { id: 'shops', short: 'Shops', title: 'Where Do You Shop?', intro: 'Pick every place you’d use. We price the list across all of them.', Panel: ShopsPanel, ok: (p) => p.shops.length > 0, why: 'Pick at least one shop' },
  { id: 'people', short: 'People', title: 'Who’s Eating?', intro: 'So we buy enough and nothing’s wasted.', Panel: PeoplePanel },
  { id: 'food', short: 'Diet and Allergies', title: 'What’s Off the Menu?', intro: 'Dinners you can’t eat never show up.', Panel: FoodPanel },
  { id: 'nights', short: 'Nights and Times', title: 'Which Nights Do You Cook?', intro: 'And how long you’ve got on each.', Panel: NightsPanel, ok: (p) => p.nights.some((n) => n.on), why: 'Pick at least one night' },
  { id: 'tastes', short: 'Tastes', title: 'What Do You Like?', intro: 'Pick a few, or none for a bit of everything.', Panel: TastesPanel },
  { id: 'variety', short: 'Variety', title: 'How Should It Be Mixed Up?', intro: 'Set how often each one can turn up, and how soon a dinner can come back.', Panel: VarietyPanel },
  { id: 'kitchen', short: 'Kitchen', title: 'What’s in Your Kitchen?', intro: 'We only suggest dinners you can cook.', Panel: KitPanel, ok: (p) => p.kit.includes('hob') || p.kit.includes('oven') || p.kit.includes('air'), why: 'Pick a hob, oven or air fryer' },
  { id: 'cupboard', short: 'Cupboard', title: 'What’s in the Cupboard?', intro: 'Leave ticked what you’ve already got.', Panel: CupboardPanel },
  { id: 'budget', short: 'Budget', title: 'What’s the Budget?', intro: 'For the week’s dinners.', Panel: BudgetPanel },
]

const PLATES = ['lamb-kofta', 'shakshuka', 'miso-salmon', 'chicken-shawarma', 'prawn-paella', 'halloumi-traybake', 'beef-lasagne', 'pad-thai', 'butter-chicken', 'lahmacun', 'fattoush-chicken', 'veggie-chilli']
export function Welcome() {
  const load = async (f: File) => {
    if (!(await restoreBackup(f))) return toast('That isn’t a Whippit backup')
    if (prefs().ready) go('/plan', true)
    toast('Backup restored')
  }
  const have = PLATES.filter((id) => RECIPES.some((r) => r.id === id))
  const show = [...have, ...RECIPES.map((r) => r.id).filter((id) => !have.includes(id))].slice(0, 9)
  return (
    <main className="welcome" id="main">
      <div className="table" aria-hidden>{show.map((id) => <span key={id} className="plate"><img src={`${import.meta.env.BASE_URL}photos/${id}.webp`} alt="" /></span>)}</div>
      <div className="welcome-in">
        <Logo size={56} />
        <h1>Whippit</h1>
        <p>A week of dinners that don’t repeat themselves, and one shopping list priced across your shops.</p>
        <Button icon={ArrowRight} wide onClick={() => go('/setup/shops')}>Set Up Our Kitchen</Button>
        <Button look="line" icon={Users} wide onClick={() => go('/join')}>Join Someone’s Household</Button>
        <label className="text-link restore"><Upload size={17} aria-hidden /> Restore a Backup<input type="file" accept="application/json,.json" className="sr" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = '' }} /></label>
        {onIphone() && !installed() && <p className="hint"><Share size={17} aria-hidden /> On an iPhone, add Whippit to your Home Screen first and set it up from there. Press Share, then Add to Home Screen.</p>}
      </div>
    </main>
  )
}

export function Setup({ step }: { step: string }) {
  const at = Math.max(0, STEPS.findIndex((s) => s.id === step))
  const s = STEPS[at]
  const p = prefs()
  const ok = !s.ok || s.ok(p)
  const [busy, setBusy] = useState(false)
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h.current?.focus({ preventScroll: true }) }, [at])
  const next = () => {
    if (at < STEPS.length - 1) return go(`/setup/${STEPS[at + 1].id}`)
    setBusy(true)
    // Let the button redraw before the work starts.
    setTimeout(() => { const week = firstWeek(); setPrefs({ ready: true }); planWeek(week, 'fill'); revealNext(); go(`/plan/${week}`, true) }, 60)
  }
  return (
    <div className="setup">
      <header className="setup-head">
        <div className="row"><IconButton icon={ChevronLeft} label="Back" className="on-deep" size={26} onClick={() => (at ? back(`/setup/${STEPS[at - 1].id}`) : go('/', true))} />
          <div className="steps" role="img" aria-label={`Step ${at + 1} of ${STEPS.length}`}>{STEPS.map((x, k) => <span key={x.id} className={k <= at ? 'done' : ''} />)}</div></div>
        <h1 ref={h} tabIndex={-1}>{s.title}</h1><p>{s.intro}</p>
      </header>
      <main id="main" className="stack"><s.Panel /></main>
      <footer className="setup-foot"><div>{!ok && <p className="soft small-text" role="status">{s.why}</p>}<Button wide disabled={!ok || busy} icon={at < STEPS.length - 1 ? ArrowRight : undefined} onClick={next}>{busy ? 'Picking Your Dinners…' : at < STEPS.length - 1 ? 'Next' : 'Plan Our Week'}</Button></div></footer>
    </div>
  )
}
