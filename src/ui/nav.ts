import { useSyncExternalStore } from 'react'

/** Page addresses live after the "#", so the app works from any folder. */
const read = () => { const h = location.hash.replace(/^#/, ''); return h.startsWith('/') ? h : '/' }
let path = read()
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())

/** Open sheets, so the phone's Back button closes the top one. */
const layers: (() => void)[] = []
let ours = 0
const depth = () => (history.state as { n?: number } | null)?.n ?? 0

/**
 * The part that scrolls: the middle of the page on a phone, with the header and the tabs holding still around it, and
 * everything beside the menu on a wide screen. The window itself never moves.
 */
export function scroller(): HTMLElement | null {
  const main = document.getElementById('main')
  return main && getComputedStyle(main).overflowY === 'auto' ? main : main?.closest<HTMLElement>('.page') ?? null
}
const place = () => scroller()?.scrollTop ?? 0
/** How far down each page was when it was left, so a tab opens where it was. */
const places = new Map<string, number>()
let scrollTo: number | null = null
export const takeScroll = () => { const y = scrollTo; scrollTo = null; return y }
/** Goes back up to the top of the page. */
export const toTop = (gently = false) => scroller()?.scrollTo({ top: 0, behavior: gently && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' })

export function startNav() {
  history.scrollRestoration = 'manual'
  if (!history.state) history.replaceState({ n: 0 }, '')
  addEventListener('popstate', (e) => {
    if (ours) { ours--; return }
    const top = layers.pop()
    if (top) { top(); return }
    places.set(path, place())
    path = read()
    scrollTo = (e.state as { y?: number } | null)?.y ?? 0
    tell()
  })
}

/** Opens a page at the top, or where it was left if it's a tab. Pressing the tab you're on goes back up to the top. */
export function go(to: string, replace = false, tab = false) {
  const open = layers.splice(0).reverse()
  open.forEach((close) => close())
  if (tab && to === (path === '/' ? '/plan' : path)) return toTop(true)
  const swap = replace || open.length > 0, y = place()
  places.set(path, y)
  if (!swap) history.replaceState({ ...(history.state as object), y }, '')
  history[swap ? 'replaceState' : 'pushState']({ n: swap ? depth() : depth() + 1 }, '', `#${to}`)
  path = to
  scrollTo = tab ? places.get(to) ?? 0 : 0
  tell()
}

export function back(otherwise = '/plan') { if (depth() > 0) history.back(); else go(otherwise, true) }

/** Registers a sheet. Returns what to call when it is closed by anything other than Back. */
export function openLayer(close: () => void): () => void {
  history.pushState({ n: depth() }, '')
  layers.push(close)
  return () => {
    const at = layers.indexOf(close)
    if (at < 0) return
    layers.splice(at, 1)
    ours++
    history.back()
  }
}

export const here = () => path
export const usePath = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => path, () => path)
export const href = (to: string) => `#${to}`
