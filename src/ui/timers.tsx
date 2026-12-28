import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { BellRing, Timer as TimerIcon, X } from 'lucide-react'
import { cx } from './kit.tsx'

export interface Timer { id: number; label: string; ends: number; rung?: boolean }
let timers: Timer[] = []
let next = 1
const subs = new Set<() => void>()
const set = (t: Timer[]) => { timers = t; try { localStorage.setItem('whippit-timers', JSON.stringify(t)) } catch { /* Fine without. */ } subs.forEach((f) => f()) }
try { timers = (JSON.parse(localStorage.getItem('whippit-timers') ?? '[]') as Timer[]).filter((t) => t.ends > Date.now() - 36e5); next = Math.max(0, ...timers.map((t) => t.id)) + 1 } catch { /* Fine without. */ }

let sound: AudioContext | null = null
export function startTimer(label: string, secs: number) {
  // Sound has to be unlocked by a tap, and this is one.
  try { sound ??= new AudioContext(); void sound.resume() } catch { /* No sound, then. */ }
  set([...timers, { id: next++, label, ends: Date.now() + secs * 1000 }])
}
export const stopTimer = (id: number) => set(timers.filter((t) => t.id !== id))
export const clearTimers = () => set([])
export const useTimers = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => timers)

function ring() {
  navigator.vibrate?.([300, 150, 300, 150, 300])
  if (!sound) return
  for (let k = 0; k < 6; k++) {
    const o = sound.createOscillator()
    const g = sound.createGain()
    const at = sound.currentTime + k * 0.32
    o.frequency.value = k % 2 ? 1175 : 880
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(0.35, at + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.28)
    o.connect(g).connect(sound.destination)
    o.start(at)
    o.stop(at + 0.3)
  }
}

export const clock = (secs: number) => { const s = Math.max(0, Math.ceil(secs)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}` }

/** Running timers, which stay on screen wherever you go in the app. */
export function Timers() {
  const list = useTimers()
  const [, tick] = useState(0)
  useEffect(() => {
    if (!list.length) return
    const t = setInterval(() => {
      const due = timers.filter((x) => !x.rung && x.ends <= Date.now())
      if (due.length) { ring(); set(timers.map((x) => (due.includes(x) ? { ...x, rung: true } : x))) }
      tick((n) => n + 1)
    }, 500)
    return () => clearInterval(t)
  }, [list.length])
  // Pages leave this much more room at the end, or the last thing on them would be stuck behind the timers.
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-timers', !!list.length); document.documentElement.style.setProperty('--timers', `${list.length * 64}px`) }, [list.length])
  if (!list.length) return null
  return (
    <div className="timers" role="group" aria-label="Timers">
      {list.map((t) => { const left = (t.ends - Date.now()) / 1000; const done = left <= 0; return (
        <div key={t.id} className={cx('timer', done && 'done')} role={done ? 'alert' : undefined}>
          {done ? <BellRing size={18} aria-hidden /> : <TimerIcon size={18} aria-hidden />}<b>{done ? 'Time’s Up' : clock(left)}</b><span className="ellipsis">{t.label}</span>
          <button type="button" aria-label={`Stop the timer for ${t.label}`} onClick={() => stopTimer(t.id)}><X size={18} aria-hidden /></button>
        </div>
      ) })}
    </div>
  )
}
