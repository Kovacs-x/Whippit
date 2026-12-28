import { useEffect, useId, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, Minus, Plus, X, type LucideIcon } from 'lucide-react'
import type { Recipe } from '../lib/types.ts'
import { shopBy, type ShopId } from '../lib/shops.ts'
import { money } from '../lib/format.ts'
import { addWeeks, type WeekId } from '../lib/weeks.ts'
import { back, go, here, href, openLayer, scroller, usePath } from './nav.ts'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'main' | 'deep' | 'quiet' | 'line' | 'plain' | 'danger'; icon?: LucideIcon; small?: boolean; wide?: boolean }
export function Button({ look = 'main', icon: Icon, small, wide, className, children, ...rest }: BtnProps) {
  return <button type="button" {...rest} className={cx('btn', look, small && 'small', wide && 'wide', className)}>{Icon && <Icon aria-hidden size={small ? 17 : 20} strokeWidth={2.2} />}{children}</button>
}

export function IconButton({ icon: Icon, label, on, className, size = 21, ...rest }: Omit<BtnProps, 'icon' | 'look'> & { icon: LucideIcon; label: string; on?: boolean; size?: number }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={on} {...rest} className={cx('icon-btn', on && 'on', className)}><Icon aria-hidden size={size} strokeWidth={2.1} fill={on ? 'currentColor' : 'none'} /></button>
}

/** A link inside the app that still opens properly in a new tab. */
export function To({ to, className, children, label, replace, tab, twin }: { to: string; className?: string; children: ReactNode; label?: string; replace?: boolean; /** One of the tabs, which open where they were left. */ tab?: boolean; /** The same link again, on a photo, so keyboards and screen readers can pass it by. */ twin?: boolean }) {
  return <a href={href(to)} className={className} aria-label={label} tabIndex={twin ? -1 : undefined} aria-hidden={twin || undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to, replace, tab) }}>{children}</a>
}

export function Toggle({ on, onChange, label, about }: { on: boolean; onChange: (v: boolean) => void; label: string; about?: ReactNode }) {
  const id = useId()
  return (
    <div className="toggle-row">
      <span className="grow"><label htmlFor={id} className="strong">{label}</label>{about && <span className="soft small-text block" id={`${id}a`}>{about}</span>}</span>
      <button type="button" id={id} role="switch" aria-checked={on} aria-describedby={about ? `${id}a` : undefined} className="toggle" onClick={() => onChange(!on)}><span /></button>
    </div>
  )
}

export function Stepper({ value, onChange, min = 0, max = 99, step = 1, label, show }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; label: string; show?: (n: number) => string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><Minus size={18} strokeWidth={2.4} aria-hidden /></button>
      <output aria-live="polite">{show ? show(value) : value}</output>
      <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}><Plus size={18} strokeWidth={2.4} aria-hidden /></button>
    </div>
  )
}

export function Chip({ on, onClick, children, icon: Icon, className, disabled, label }: { on?: boolean; onClick: () => void; children: ReactNode; icon?: LucideIcon; className?: string; disabled?: boolean; label?: string }) {
  return <button type="button" className={cx('chip', on && 'on', className)} aria-pressed={!!on} aria-label={label} disabled={disabled} onClick={onClick}>{on ? <Check aria-hidden size={16} strokeWidth={2.8} /> : Icon && <Icon aria-hidden size={16} strokeWidth={2.2} />}{children}</button>
}

export function Segments<T extends string | number>({ value, options, onChange, label }: { value: T; options: { id: T; name: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segments" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={String(o.id)} type="button" role="radio" aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1} onClick={() => onChange(o.id)}
        onKeyDown={(e) => { const k = options.findIndex((x) => x.id === value); const n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? k + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? k - 1 : -1; if (options[n]) { e.preventDefault(); onChange(options[n].id); ((e.currentTarget.parentElement as HTMLElement).children[n] as HTMLElement).focus() } }}>{o.name}</button>)}
    </div>
  )
}

/** A panel that slides up on a phone and sits in the middle on bigger screens. */
export function Sheet({ title, onClose, children, foot, tall, head }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; tall?: boolean; head?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const shut = useRef(onClose)
  shut.current = onClose
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    const was = document.activeElement as HTMLElement | null
    d.showModal()
    const gone = openLayer(() => shut.current())
    return () => { gone(); if (d.open) d.close(); was?.focus?.({ preventScroll: true }) }
  }, [])
  const close = () => shut.current()
  return (
    <dialog ref={ref} className={cx('sheet', tall && 'tall')} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); close() }} onPointerDown={(e) => { if (e.target === ref.current) close() }}>
      <div className="sheet-in">
        <header><h2 id={id} tabIndex={-1} autoFocus>{title}</h2><IconButton icon={X} label="Close" onClick={close} /></header>
        {head}
        <div className="sheet-body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </dialog>
  )
}

/** The top of a page. It holds still while the rest of the page moves underneath. */
export function PageHead({ title, sub, children, up, tools, mark }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; up?: string; tools?: ReactNode; /** With our logo. */ mark?: boolean }) {
  return (
    <header className="page-head">
      <div className="page-head-in">
        <div className="row">
          {up && <IconButton icon={ChevronLeft} label="Back" className="on-deep" size={26} onClick={() => back(up)} />}
          {mark && <Logo size={36} />}
          <div className="grow"><h1 tabIndex={-1}>{title}</h1>{sub && <p>{sub}</p>}</div>
          {tools}
        </div>
        {children}
      </div>
    </header>
  )
}

/** More of the header, which moves with the page, for when there's too much to hold still. It goes first in main. */
export const HeadMore = ({ children }: { children: ReactNode }) => <div className="head-more"><div className="page-head-in">{children}</div></div>

export const WeekArrows = ({ week, to }: { week: WeekId; to: 'plan' | 'shopping' }) => (
  <span className="arrows">
    <IconButton icon={ChevronLeft} label="Week before" className="on-deep" size={26} onClick={() => go(`/${to}/${addWeeks(week, -1)}`, true)} />
    <IconButton icon={ChevronRight} label="Week after" className="on-deep" size={26} onClick={() => go(`/${to}/${addWeeks(week, 1)}`, true)} />
  </span>
)

/**
 * Fetches photos a screen or so before they're needed. Browsers wait until a photo shows when it's only the middle of
 * the page that scrolls, so they'd pop in. A row that goes sideways is fetched whole.
 */
const watching = new WeakMap<Element, IntersectionObserver>()
function soon(img: HTMLImageElement | null) {
  const box = img?.closest('.sheet-body') ?? scroller()
  if (!img || !box) return
  const what = img.closest('.scroll') ?? img
  let io = watching.get(box)
  if (!io) watching.set(box, (io = new IntersectionObserver((all, me) => { for (const { isIntersecting, target } of all) if (isIntersecting) { for (const i of [target, ...target.querySelectorAll('img')]) if (i instanceof HTMLImageElement) i.loading = 'eager'; me.unobserve(target) } }, { root: box, rootMargin: '800px 0px' })))
  io.observe(what)
  return () => { if (what === img) io.unobserve(img) }
}

/** Photo of a dinner. The household's own dinners without one get a plate with its first letter. */
export function Photo({ recipe, big, className, eager }: { recipe: Pick<Recipe, 'id' | 'title' | 'image' | 'own'>; big?: boolean; className?: string; eager?: boolean }) {
  const [bad, setBad] = useState(false)
  const src = recipe.image ?? (recipe.own ? null : `${import.meta.env.BASE_URL}photos/${big ? '' : 's/'}${recipe.id}.webp`)
  if (!src || bad) return <span className={cx('photo', 'blank', className)} aria-hidden><span>{recipe.title.trim().charAt(0).toUpperCase() || '?'}</span></span>
  return <img ref={eager ? undefined : soon} className={cx('photo', className)} src={src} alt="" width={big ? 880 : 320} height={big ? 660 : 240} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setBad(true)} />
}

export function Dot({ shop }: { shop: ShopId }) { return <span className="dot" style={{ background: shopBy[shop].colour }} aria-hidden /> }
export const ShopName = ({ shop }: { shop: ShopId }) => <span className="shop-name"><Dot shop={shop} />{shopBy[shop].name}</span>

/** A price the way a shelf label shows it, with small raised pence. */
export function Price({ n, className }: { n: number; className?: string }) {
  const [l, p] = Math.abs(n).toFixed(2).split('.')
  return <span className={cx('price', className)} aria-label={money(n)} role="img"><span aria-hidden>{n < 0 ? '−' : ''}{l === '0' ? <>{Number(p)}<small className="p">p</small></> : <><small>£</small>{l}<sup>{p}</sup></>}</span></span>
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const share = max ? value / max : 0
  return <div className={cx('meter', share > 1.02 ? 'over' : share > 0.92 && 'near')} role="img" aria-label={label}><span style={{ width: `${Math.min(100, share * 100)}%` }} /></div>
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return <div className="empty"><span className="empty-plate"><Icon aria-hidden size={34} strokeWidth={1.8} /></span><h2>{title}</h2>{children}</div>
}

export const Card = ({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) => <section className={cx('card', className)} style={style}>{children}</section>

// ---- Short messages at the bottom, with Undo ----

interface Toast { id: number; text: string; undo?: () => void; name: string; path: string }
let toasts: Toast[] = []
let next = 1
const listeners = new Set<() => void>()
const setToasts = (t: Toast[]) => { toasts = t; listeners.forEach((f) => f()) }
export function toast(text: string, undo?: () => void, name = 'Undo') {
  const id = next++
  setToasts([{ id, text, undo, name, path: here() }])
  setTimeout(() => setToasts(toasts.filter((t) => t.id !== id)), name !== 'Undo' ? 20_000 : undo ? 7000 : 3500)
}
/** Copies something, and says so. */
export async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast(done) } catch { toast('Your browser wouldn’t let us copy it') }
}
/** Offers the phone's own way to send something, or copies it where there isn't one. */
export async function send(what: { title: string; text?: string; url?: string }, copied: string) {
  if (navigator.share) try { return await navigator.share(what) } catch (e) { if ((e as Error).name === 'AbortError') return }
  await copy(what.url ?? what.text ?? '', copied)
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f) } }, () => toasts)
  const path = usePath()
  return (
    <div className="toasts" role="status" aria-live="polite">
      {/* An old Undo mustn't sit on top of the next page's buttons. */}
      {list.filter((t) => t.name !== 'Undo' || t.path === path).map((t) => <div key={t.id} className="toast"><span>{t.text}</span>{t.undo && <button type="button" onClick={() => { t.undo!(); setToasts(toasts.filter((x) => x.id !== t.id)) }}>{t.name}</button>}</div>)}
    </div>
  )
}

/** Remembers something for as long as the app is open, such as a filter. */
const kept = new Map<string, unknown>()
export function useKept<T>(key: string, first: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : first))
  return [v, (x) => { kept.set(key, x); set(x) }]
}

/** The mark: a balloon whisk whose wires make a W. */
export const Logo = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="logo">
    <circle cx="32" cy="32" r="32" fill="var(--lime)" />
    <g fill="none" stroke="#12382A" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 20c1.500 14 5 25 9.500 25S30 33 32 22c2 11 5 23 9.500 23S49.500 34 51 20" />
      <path d="M32 22v-9" />
    </g>
  </svg>
)
