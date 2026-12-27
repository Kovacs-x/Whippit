import { createRoot } from 'react-dom/client'
import '@fontsource-variable/gabarito/index.css'
import '@fontsource-variable/figtree/index.css'
import './styles.css'
import { App } from './app.tsx'
import { connect } from './state/disk.ts'
import { store } from './state/store.ts'
import { startSync } from './state/sync.ts'
import { startNav } from './ui/nav.ts'
import { applyTheme } from './ui/you.tsx'

startNav()
await connect(store)
applyTheme()
createRoot(document.getElementById('root')!).render(<App />)
startSync()
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}) })
