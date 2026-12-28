import { titleCase } from './format.ts'

/** Weeks are named by their Monday, as "2026-12-28". */
export type WeekId = string

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const toDate = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12) }
/** 0 is Monday. */
export const weekday = (d: Date) => (d.getDay() + 6) % 7
export function addDays(iso: string, n: number): string { const d = toDate(iso); d.setDate(d.getDate() + n); return isoDay(d) }
export const mondayOf = (d: Date | string): WeekId => { const x = typeof d === 'string' ? toDate(d) : d; return addDays(isoDay(x), -weekday(x)) }
export const addWeeks = (w: WeekId, n: number): WeekId => addDays(w, n * 7)
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 864e5)
export const weeksBetween = (a: WeekId, b: WeekId) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 6048e5)

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const DAYS_SHORT = DAYS.map((d) => d.slice(0, 3))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const dayDate = (w: WeekId, day: number) => { const d = toDate(addDays(w, day)); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}` }
export function weekRange(w: WeekId): string {
  const a = toDate(w)
  const b = toDate(addDays(w, 6))
  const end = `${b.getDate()} ${MONTHS[b.getMonth()].slice(0, 3)}`
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${end}` : `${a.getDate()} ${MONTHS[a.getMonth()].slice(0, 3)} – ${end}`
}
/** "this week", "next week" or its dates, for use in a sentence. */
export function weekWords(w: WeekId, today = new Date()): string {
  const n = weeksBetween(mondayOf(today), w)
  return n === 0 ? 'this week' : n === 1 ? 'next week' : n === -1 ? 'last week' : weekRange(w)
}
/** What goes under a week's name: its dates, or how far off it is when the dates are its name already. */
export function weekSub(w: WeekId, today = new Date()): string {
  const n = weeksBetween(mondayOf(today), w)
  return Math.abs(n) < 2 ? weekRange(w) : n > 0 ? `${n} weeks away` : `${-n} weeks ago`
}
/** The same as a heading: "This Week". */
export const weekName = (w: WeekId, today = new Date()) => titleCase(weekWords(w, today))
/** "today", "yesterday" or "27 December", with the year only when it's a long way off. */
export function nearDate(iso: string, now = new Date()): string {
  const ago = daysBetween(iso, isoDay(now))
  const d = toDate(iso)
  return ({ '-1': 'tomorrow', 0: 'today', 1: 'yesterday' } as Record<number, string>)[ago] ?? `${d.getDate()} ${MONTHS[d.getMonth()]}${Math.abs(ago) > 180 ? ` ${d.getFullYear()}` : ''}`
}
export const longDate = (iso: string) => { const d = toDate(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` }
