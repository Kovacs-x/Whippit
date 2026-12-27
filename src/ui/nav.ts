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

let scrollTo: number | null = null
export const takeScroll = () => { const y = scrollTo; scrollTo = null; return y }

export function startNav() {
  history.scrollRestoration = 'manual'
  if (!history.state) history.replaceState({ n: 0 }, '')
  addEventListener('popstate', (e) => {
    if (ours) { ours--; return }
    const top = layers.pop()
    if (top) { top(); return }
    path = read()
    scrollTo = (e.state as { y?: number } | null)?.y ?? 0
    tell()
  })
}

export function go(to: string, replace = false) {
  const open = layers.splice(0).reverse()
  open.forEach((close) => close())
  const swap = replace || open.length > 0
  if (!swap) history.replaceState({ ...(history.state as object), y: scrollY }, '')
  history[swap ? 'replaceState' : 'pushState']({ n: swap ? depth() : depth() + 1 }, '', `#${to}`)
  path = to
  scrollTo = 0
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
