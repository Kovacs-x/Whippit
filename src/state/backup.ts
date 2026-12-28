import { isoDay } from '../lib/weeks.ts'
import { store, type Cells } from './store.ts'

/** Saves everything the household has set up to a file. */
export function saveBackup() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'whippit', at: new Date().toISOString(), cells: store.dump() })], { type: 'application/json' }))
  a.download = `whippit-${isoDay(new Date())}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

/** Reads a backup back in. Returns a way to undo it, or null if the file isn't one of ours. */
export async function restoreBackup(f: File): Promise<(() => void) | null> {
  try {
    const d = JSON.parse(await f.text()) as { app?: string; cells?: Cells }
    if (d.app !== 'whippit' || !d.cells || typeof d.cells !== 'object') return null
    const before = store.write(Object.fromEntries(Object.entries(d.cells).filter(([k, c]) => /^(?!live:)[a-z]+(:|$)/.test(k) && c && typeof c === 'object' && 'v' in c).map(([k, c]) => [k, c.v])))
    return () => { store.write(before) }
  } catch { return null }
}
