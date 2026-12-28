import { useSyncExternalStore } from 'react'

/** One saved value and when it was last changed. The newest change wins, so two phones can edit offline and still agree. */
export interface Cell { v: unknown; t: number; /** Not sent to the household yet. */ d?: 1 }
export type Cells = Record<string, Cell>
export type From = 'here' | 'tab' | 'house' | 'disk'

const cut = (key: string): [string, string] => { const n = key.indexOf(':'); return n < 0 ? [key, ''] : [key.slice(0, n), key.slice(n + 1)] }

/** Keys starting "~" belong to this device and are never shared. */
export const isLocal = (key: string) => key.startsWith('~')

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** Is the second change the one to keep? Ties are settled the same way on every device. */
export const beats = (now: Cell | undefined, next: Cell) => !now || next.t > now.t || (next.t === now.t && JSON.stringify(next.v ?? null) > JSON.stringify(now.v ?? null))

export class Store {
  private groups = new Map<string, Map<string, Cell>>()
  private revs = new Map<string, number>()
  private subs = new Set<() => void>()
  private hooks = new Set<(cells: Cells, from: From) => void>()
  private version = 0

  private cell(key: string): Cell | undefined { const [g, id] = cut(key); return this.groups.get(g)?.get(id) }

  private put(key: string, c: Cell) {
    const [g, id] = cut(key)
    let m = this.groups.get(g)
    if (!m) this.groups.set(g, (m = new Map()))
    m.set(id, c)
    this.revs.set(g, (this.revs.get(g) ?? 0) + 1)
  }

  get<T>(key: string): T | undefined { return (this.cell(key)?.v ?? undefined) as T | undefined }

  /** Everything saved under one kind of key, such as all the ticks for a week. */
  all<T>(group: string, within = ''): [id: string, value: T][] {
    const out: [string, T][] = []
    for (const [id, c] of this.groups.get(group) ?? []) if (c.v != null && id.startsWith(within)) out.push([id.slice(within.length), c.v as T])
    return out
  }

  /** Saves changes and returns what was there before, so they can be undone. */
  write(changes: Record<string, unknown>): Record<string, unknown> {
    const before: Record<string, unknown> = {}
    const cells: Cells = {}
    for (const [key, v] of Object.entries(changes)) {
      const old = this.cell(key)
      const next = v === undefined ? null : v
      if (same(old?.v ?? null, next)) continue
      before[key] = old?.v ?? null
      cells[key] = { v: next, t: Math.max(Date.now(), (old?.t ?? 0) + 1), ...(isLocal(key) ? {} : { d: 1 as const }) }
      this.put(key, cells[key])
    }
    if (Object.keys(cells).length) this.tell(cells, 'here')
    return before
  }

  set(key: string, v: unknown) { return this.write({ [key]: v }) }

  /** Takes in changes from somewhere else, keeping whichever is newer. */
  merge(cells: Cells, from: From): string[] {
    const kept: Cells = {}
    for (const [key, c] of Object.entries(cells)) {
      if (from === 'house' && isLocal(key)) continue
      if (!beats(this.cell(key), c)) continue
      kept[key] = from === 'house' ? { v: c.v, t: c.t } : c
      this.put(key, kept[key])
    }
    const keys = Object.keys(kept)
    if (keys.length) this.tell(kept, from)
    return keys
  }

  /** Changes the household hasn't got yet. */
  unsent(): Cells {
    const out: Cells = {}
    for (const [g, m] of this.groups) if (!isLocal(g)) for (const [id, c] of m) if (c.d) out[id ? `${g}:${id}` : g] = { v: c.v, t: c.t }
    return out
  }

  /** Marks changes as delivered, unless they have changed again since. */
  sent(cells: Cells) {
    const done: Cells = {}
    for (const [key, c] of Object.entries(cells)) {
      const now = this.cell(key)
      if (now?.d && now.t === c.t) { delete now.d; done[key] = now }
    }
    for (const h of this.hooks) h(done, 'disk')
  }

  /** Marks everything as needing to be sent, for when somebody joins a household. */
  resend() {
    const out: Cells = {}
    for (const [g, m] of this.groups) if (!isLocal(g)) for (const [id, c] of m) { c.d = 1; out[id ? `${g}:${id}` : g] = c }
    for (const h of this.hooks) h(out, 'disk')
  }

  /** Everything the household has set up, for a backup. Prices read online aren't in it, because by the time it's needed they'd be old. */
  dump(): Cells {
    const out: Cells = {}
    for (const [g, m] of this.groups) if (!isLocal(g) && g !== 'live') for (const [id, c] of m) if (c.v != null) out[id ? `${g}:${id}` : g] = { v: c.v, t: c.t }
    return out
  }

  clear() { for (const g of this.groups.keys()) this.revs.set(g, (this.revs.get(g) ?? 0) + 1); this.groups.clear(); this.version++; for (const f of this.subs) f() }

  private tell(cells: Cells, from: From) {
    this.version++
    for (const h of this.hooks) h(cells, from)
    for (const f of this.subs) f()
  }

  rev = (group: string) => this.revs.get(group) ?? 0
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  onChange(f: (cells: Cells, from: From) => void) { this.hooks.add(f); return () => { this.hooks.delete(f) } }
  now = () => this.version
}

export const store = new Store()

/** Redraws a component whenever anything saved changes. */
export const useStore = () => useSyncExternalStore(store.subscribe, store.now, store.now)

/** Works something out once and keeps it until what it depends on changes. */
export function memo<T>(deps: () => unknown[], make: () => T): () => T {
  let last: unknown[] | null = null
  let value: T
  return () => {
    const d = deps()
    if (!last || d.length !== last.length || d.some((x, i) => !Object.is(x, last![i]))) { value = make(); last = d }
    return value
  }
}

/** The same, kept separately for each week or id. */
export function memoBy<T>(deps: (key: string) => unknown[], make: (key: string) => T, most = 40): (key: string) => T {
  const kept = new Map<string, () => T>()
  return (key) => {
    let f = kept.get(key)
    if (!f) {
      if (kept.size >= most) kept.delete(kept.keys().next().value!)
      kept.set(key, (f = memo(() => deps(key), () => make(key))))
    }
    return f()
  }
}
