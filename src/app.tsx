import { useLayoutEffect } from 'react'
import { BookHeart, CalendarDays, Compass, ShoppingBasket, UserRound, type LucideIcon } from 'lucide-react'
import { useStore } from './state/store.ts'
import { prefs } from './state/prefs.ts'
import { listOf } from './state/house.ts'
import type { ShopId } from './lib/shops.ts'
import { cx, Logo, To, Toasts } from './ui/kit.tsx'
import { scroller, takeScroll, usePath } from './ui/nav.ts'
import { Timers } from './ui/timers.tsx'
import { currentWeek, PlanPage } from './ui/plan.tsx'
import { CookPage, RecipePage } from './ui/recipe.tsx'
import { ShoppingPage, ShopPage } from './ui/shopping.tsx'
import { DiscoverPage } from './ui/discover.tsx'
import { SavedPage } from './ui/saved.tsx'
import { OwnPage } from './ui/own.tsx'
import { KitchenPage } from './ui/kitchen.tsx'
import { JoinPage, SharePage } from './ui/share.tsx'
import { PhotosPage, PricesPage, SettingPage, YouPage } from './ui/you.tsx'
import { Setup, Welcome } from './ui/setup.tsx'

const TABS: { id: string; name: string; icon: LucideIcon }[] = [
  { id: 'plan', name: 'Plan', icon: CalendarDays }, { id: 'discover', name: 'Discover', icon: Compass }, { id: 'shopping', name: 'Shopping', icon: ShoppingBasket }, { id: 'saved', name: 'Saved', icon: BookHeart }, { id: 'you', name: 'You', icon: UserRound },
]
const TAB_OF: Record<string, string> = { recipe: 'plan', shop: 'shopping', own: 'saved', kitchen: 'you' }

function Page({ path }: { path: string }) {
  const [where, query = ''] = path.split('?')
  const [, page = '', a, b, c] = where.split('/').map(decodeURIComponent)
  const q = new URLSearchParams(query)
  const week = /^\d{4}-\d\d-\d\d$/.test(a ?? '') ? a : currentWeek()
  if (page === 'join') return <JoinPage key={a} code={a} />
  if (page === 'setup') return <Setup step={a} />
  if (!prefs().ready) return <Welcome />
  switch (page) {
    case 'recipe': return <RecipePage key={a} id={a} week={b} slot={c} />
    case 'cook': return <CookPage key={a} id={a} week={b} slot={c} />
    case 'discover': return <DiscoverPage key={`${a}${q.get('with')}`} shelf={a} using={q.get('with') ?? undefined} />
    case 'shopping': return <ShoppingPage key={week} week={week} />
    case 'shop': return <ShopPage key={a} shop={a as ShopId} />
    case 'saved': return <SavedPage />
    case 'own': return <OwnPage key={a} id={a} />
    case 'kitchen': return <KitchenPage />
    case 'you': return a === 'share' ? <SharePage /> : a === 'prices' ? <PricesPage /> : a === 'photos' ? <PhotosPage /> : a ? <SettingPage key={a} id={a} /> : <YouPage />
    default: return <PlanPage key={week} week={week} />
  }
}

export function App() {
  useStore()
  const path = usePath()
  const page = path.split(/[/?]/)[1] ?? ''
  const full = !prefs().ready || page === 'setup' || page === 'cook' || page === 'join'
  const tab = TAB_OF[page] ?? (TABS.some((t) => t.id === page) ? page : 'plan')
  useLayoutEffect(() => {
    const y = takeScroll(), box = scroller()
    if (y === null || !box) return
    box.scrollTop = y
    // Whatever was pressed has gone with the old page, and the arrow keys need something to scroll.
    if (document.activeElement === document.body) { box.tabIndex = -1; box.focus({ preventScroll: true }) }
  }, [path])
  const left = full ? 0 : (() => { const l = listOf(currentWeek()); return l.count - l.done })()
  return (
    <div className={cx('app', full && 'full')}>
      <a href="#main" className="skip" onClick={(e) => { e.preventDefault(); const m = document.getElementById('main'); if (m) { m.tabIndex = -1; m.focus() } }}>Skip to the page</a>
      {!full && (
        <nav className="tabs" aria-label="Main">
          <span className="tabs-brand"><Logo size={34} /><b>Whippit</b></span>
          {TABS.map((t) => <To key={t.id} tab to={`/${t.id}`} className={cx('tab', tab === t.id && 'on')}><span className="tab-icon"><t.icon size={23} strokeWidth={tab === t.id ? 2.5 : 2} aria-hidden /></span><span>{t.name}</span>{t.id === 'shopping' && left > 0 && <i>{left}<span className="sr"> to buy</span></i>}</To>)}
        </nav>
      )}
      <div className="middle"><div className="page"><Page path={path} /></div><div className="float-stack"><Toasts /><Timers /></div></div>
    </div>
  )
}
