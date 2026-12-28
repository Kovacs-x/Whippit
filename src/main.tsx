import { createRoot } from 'react-dom/client'
import '@fontsource-variable/gabarito/index.css'
import '@fontsource-variable/figtree/index.css'
import './styles.css'
import { App } from './app.tsx'
import { connect } from './state/disk.ts'
import { store } from './state/store.ts'
import { startSync } from './state/sync.ts'
import { checkDaily, checkService } from './state/live.ts'
import { checkToday, moved, outShopping } from './state/today.ts'
import { watchKeyboard } from './ui/keyboard.ts'
import { startNav } from './ui/nav.ts'
import { applyTheme } from './ui/you.tsx'
import { toast } from './ui/kit.tsx'
import './ui/install.tsx'

startNav()
await connect(store)
applyTheme()
createRoot(document.getElementById('root')!).render(<App />)
watchKeyboard()
startSync()
const checkPrices = () => { if (!document.hidden && !outShopping()) { void checkService(); void checkDaily(); void checkToday() } }
// The page comes first.
setTimeout(checkPrices, 800)
document.addEventListener('visibilitychange', checkPrices)
setInterval(checkPrices, 6e4)
// New shops and new plans have prices of their own to fetch, once whoever's choosing has finished.
let later: ReturnType<typeof setTimeout> | undefined, plans = store.rev('meal')
store.subscribe(() => { if (moved() || plans !== store.rev('meal')) { plans = store.rev('meal'); clearTimeout(later); later = setTimeout(checkPrices, 4000) } })
void navigator.storage?.persist?.().catch(() => {})
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  let had = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Whippit has been updated', () => location.reload(), 'Reload'); had = true })
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
}
