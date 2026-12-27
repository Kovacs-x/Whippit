import type { Ingredient } from './types.ts'
import { addWeeks, mondayOf, toDate, weekday, type WeekId } from './weeks.ts'

export interface StockEntry { qty: number; at: string }
export interface Use { day: number; qty: number }

export interface StockInput {
  find: (id: string) => Ingredient | undefined
  /** Amounts somebody typed in, with the day they did it. */
  manual: ReadonlyMap<string, StockEntry>
  /** What was ticked off as bought, by week. */
  bought: (week: WeekId) => ReadonlyMap<string, StockEntry>
  /** What the week's dinners use, by day. */
  used: (week: WeekId) => ReadonlyMap<string, Use[]>
}

const WHOLE_ONLY = new Set(['tin', 'carton', 'pouch', 'ball', 'sheet'])

/** What's left of something once it has sat around for a number of weeks. */
function carry(i: Ingredient, qty: number, weeksOld: number): number {
  if (qty <= 0 || weeksOld * 7 > i.keeps) return 0
  // An opened tin or carton won't last until next week.
  if (i.eachName && WHOLE_ONLY.has(i.eachName) && i.each) {
    const one = i.unit === 'ea' ? 1 : i.each
    return Math.floor(qty / one + 0.001) * one
  }
  return qty
}

/** What should be in the kitchen at the start of a week. */
export function stockAt(week: WeekId, s: StockInput, lookBack = 10): Map<string, number> {
  const first = addWeeks(week, -lookBack)
  const ids = new Set(s.manual.keys())
  const weeks: { w: WeekId; bought: ReadonlyMap<string, StockEntry>; used: ReadonlyMap<string, Use[]> }[] = []
  for (let w = first; w < week; w = addWeeks(w, 1)) {
    const bought = s.bought(w)
    for (const id of bought.keys()) ids.add(id)
    weeks.push({ w, bought, used: s.used(w) })
  }
  const out = new Map<string, number>()
  for (const id of ids) {
    const i = s.find(id)
    if (!i) continue
    const m = s.manual.get(id)
    const from = m ? mondayOf(m.at) : ''
    let left = 0
    let age = 0
    if (m && from < first) { left = m.qty; age = 1 }
    for (const { w, bought, used } of weeks) {
      if (m && w < from) continue
      const uses = used.get(id) ?? []
      const b = bought.get(id)
      if (m && w === from) {
        // They told us what was there mid-week, so only later days and later shopping count.
        const day = weekday(toDate(m.at))
        left = m.qty + (b && b.at > m.at ? b.qty : 0) - uses.reduce((t, u) => t + (u.day >= day ? u.qty : 0), 0)
        age = 0
      } else {
        if (b) age = 0
        left += (b?.qty ?? 0) - uses.reduce((t, u) => t + u.qty, 0)
      }
      age += 1
      left = carry(i, left, age)
    }
    if (m && from >= week) left = m.qty
    if (left > 0.01) out.set(id, left)
  }
  return out
}
