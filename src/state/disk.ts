import type { Cell, Cells, Store } from './store.ts'

const NAME = 'whippit'

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(NAME, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('cells')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
    r.onblocked = () => no(new Error('blocked'))
  })
}
const finished = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error) })

interface Disk { load(): Promise<Cells>; save(c: Cells): Promise<void>; wipe(): Promise<void> }

async function indexed(): Promise<Disk> {
  const db = await open()
  return {
    async load() {
      const s = db.transaction('cells').objectStore('cells')
      const [keys, values] = await Promise.all([s.getAllKeys(), s.getAll()].map((r) => new Promise<unknown[]>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })))
      return Object.fromEntries(keys.map((k, i) => [String(k), values[i] as Cell]))
    },
    save(c) {
      const t = db.transaction('cells', 'readwrite')
      for (const [k, v] of Object.entries(c)) t.objectStore('cells').put(v, k)
      return finished(t)
    },
    wipe() { const t = db.transaction('cells', 'readwrite'); t.objectStore('cells').clear(); return finished(t) },
  }
}

/** Some private windows have no database, so fall back to simpler storage. */
function local(): Disk {
  const read = (): Cells => { try { return JSON.parse(localStorage.getItem(NAME) ?? '{}') } catch { return {} } }
  return {
    load: async () => read(),
    save: async (c) => localStorage.setItem(NAME, JSON.stringify({ ...read(), ...c })),
    wipe: async () => localStorage.removeItem(NAME),
  }
}

export let saving: 'saved' | 'unsaved' = 'saved'
let disk: Disk | null = null

/** Loads what's saved on this device, then keeps it up to date. */
export async function connect(store: Store): Promise<void> {
  try { disk = await indexed() } catch { disk = local() }
  try { store.merge(await disk.load(), 'disk') } catch { disk = local(); try { store.merge(await disk.load(), 'disk') } catch { disk = null; saving = 'unsaved' } }

  let waiting: Cells = {}
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    clearTimeout(timer)
    timer = undefined
    const c = waiting
    waiting = {}
    if (Object.keys(c).length) disk?.save(c).then(() => { saving = 'saved' }, () => { saving = 'unsaved' })
  }
  let tabs: BroadcastChannel | undefined
  try { tabs = new BroadcastChannel(NAME); tabs.onmessage = (e: MessageEvent<Cells | 'wiped'>) => { if (e.data === 'wiped') location.reload(); else store.merge(e.data, 'tab') } } catch { /* Not supported everywhere. */ }
  store.onChange((cells, from) => {
    if (from === 'tab') return
    Object.assign(waiting, cells)
    timer ??= setTimeout(flush, 60)
    if (from !== 'disk') tabs?.postMessage(cells)
  })
  addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
  wipeAll = async () => { clearTimeout(timer); waiting = {}; await disk?.wipe(); store.clear(); tabs?.postMessage('wiped') }
}

/** Deletes everything on this device. */
export let wipeAll: () => Promise<void> = async () => {}
