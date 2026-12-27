import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ClipboardPaste, ImagePlus, Link2, PenLine, Plus, Trash2, X } from 'lucide-react'
import type { Main } from '../lib/types.ts'
import { INGREDIENTS } from '../lib/data.ts'
import { build, guessForm, guessMain, makeHalal, notHalal, readLine, readText, type Found, type OwnRecipe } from '../lib/own.ts'
import { amountOf, andList, money } from '../lib/format.ts'
import { costPerHead } from '../lib/nutrition.ts'
import { toRecipe } from '../lib/own.ts'
import { book, findIng, shopsOf, wordsList } from '../state/house.ts'
import { newId, saveOwn } from '../state/actions.ts'
import { prefs } from '../state/prefs.ts'
import { store } from '../state/store.ts'
import { Button, Card, Chip, cx, IconButton, PageHead, Segments, Stepper, toast } from './kit.tsx'
import { back, go } from './nav.ts'

const BLANK: OwnRecipe = { title: '', serves: 4, mins: 45, cuisine: 'Our Own', main: 'veg', form: 'pan', spice: 0, tags: [], lines: [], steps: [''] }

/** Shrinks a photo so it's quick to share between phones. */
async function shrink(f: File): Promise<string> {
  const img = await createImageBitmap(f)
  const w = Math.min(880, img.width)
  const h = Math.round(w * 0.75)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const scale = Math.max(w / img.width, h / img.height)
  c.getContext('2d')!.drawImage(img, (w - img.width * scale) / 2, (h - img.height * scale) / 2, img.width * scale, img.height * scale)
  const kind = c.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg'
  let out = ''
  // Keep it under about 200 KB whatever the photo.
  for (const q of [0.74, 0.6, 0.45, 0.3]) { out = c.toDataURL(kind, q); if (out.length < 270_000) break }
  return out
}

export function OwnPage({ id }: { id: string }) {
  const fresh = id === 'new'
  const saved = fresh ? undefined : store.get<OwnRecipe>(`own:${id}`)
  const [how, setHow] = useState<'type' | 'paste' | 'link' | null>(saved ? 'type' : null)
  const [r, setR] = useState<OwnRecipe>(saved ?? BLANK)
  const [rows, setRows] = useState((saved ?? BLANK).lines.map((l) => l.text).join('\n'))
  const [swaps, setSwaps] = useState<{ from: string; to: string }[]>([])
  const [paste, setPaste] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState('')
  const p = prefs()

  const lines = useMemo(() => rows.split('\n').map((t) => readLine(t, findIng, wordsList(), r.serves)).filter((l) => !!l), [rows, r.serves])
  const draft: OwnRecipe = { ...r, lines, main: saved && lines.length === saved.lines.length ? r.main : guessMain(lines, findIng) }
  const haram = p.halal.on && notHalal([r.title, rows, ...r.steps].join('\n'))
  const each = lines.length ? costPerHead(toRecipe('x', draft), findIng, shopsOf(p), book()) : 0

  const take = (o: OwnRecipe) => {
    const made = p.halal.on ? makeHalal(o, findIng) : { recipe: o, changes: [] }
    setR({ ...made.recipe, steps: made.recipe.steps.length ? made.recipe.steps : [''] })
    setRows(made.recipe.lines.map((l) => l.text).join('\n'))
    setSwaps(made.changes)
    setHow('type')
  }
  const fetchIt = async () => {
    setBusy(true)
    setBad('')
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/recipe?url=${encodeURIComponent(url.trim())}`)
      const got = (await res.json()) as Found & { error?: string }
      if (!res.ok || got.error || !got.ingredients?.length) throw new Error(got.error ?? 'none')
      take(build({ ...got, source: url.trim() }, findIng, wordsList()))
    } catch { setBad('We couldn’t read a recipe there. Copy the text from the page and paste it instead.') }
    setBusy(false)
  }
  const save = () => {
    const key = fresh ? `own-${newId()}` : id
    const undo = saveOwn(key, { ...draft, title: r.title.trim(), form: saved ? r.form : guessForm(r.title), steps: r.steps.map((s) => s.trim()).filter(Boolean) })
    go(`/recipe/${key}`, true)
    toast(fresh ? 'Dinner added' : 'Saved', undo)
  }
  const fixAll = () => { const made = makeHalal(draft, findIng); setR(made.recipe); setRows(made.recipe.lines.map((l) => l.text).join('\n')); setSwaps(made.changes) }
  const step = (k: number, v: string) => setR({ ...r, steps: r.steps.map((s, i) => (i === k ? v : s)) })
  const swapSteps = (a: number, b: number) => { const s = [...r.steps]; [s[a], s[b]] = [s[b], s[a]]; setR({ ...r, steps: s }) }

  if (!how) return (
    <div><PageHead title="Add a Dinner" sub="One of your own, or one you’ve found" up="/saved" />
      <main id="main" className="stack">
        <ul className="ways">
          <li><button type="button" onClick={() => setHow('type')}><PenLine aria-hidden /><b>Type It In</b><span className="soft">Start from scratch</span></button></li>
          <li><button type="button" onClick={() => setHow('paste')}><ClipboardPaste aria-hidden /><b>Paste It</b><span className="soft">From a message, a note or a website</span></button></li>
          <li><button type="button" onClick={() => setHow('link')}><Link2 aria-hidden /><b>From a Link</b><span className="soft">Works with most recipe sites</span></button></li>
        </ul>
        {p.halal.on && <p className="soft small-text">Pork and alcohol are swapped for something halal, and you’ll see what changed.</p>}
      </main></div>
  )
  if (how === 'paste') return (
    <div><PageHead title="Paste a Recipe" sub="Ingredients and method together is fine" up="/saved" />
      <main id="main" className="stack"><Card className="field"><label htmlFor="paste">Recipe Text</label><textarea id="paste" rows={14} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Chicken and rice\nServes 4\n\nIngredients\n600g chicken thighs\n300g rice\n…\n\nMethod\nBrown the chicken…'} /></Card><Button wide disabled={paste.trim().length < 20} onClick={() => take(readText(paste, findIng, wordsList()))}>Read It</Button></main></div>
  )
  if (how === 'link') return (
    <div><PageHead title="From a Link" sub="Paste the address of the recipe page" up="/saved" />
      <main id="main" className="stack"><form onSubmit={(e) => { e.preventDefault(); if (url.trim()) void fetchIt() }}><Card className="field"><label htmlFor="url">Web Address</label><input id="url" type="url" inputMode="url" value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} /></Card>{bad && <p className="warn">{bad} <button type="button" className="text-link" onClick={() => setHow('paste')}>Paste It</button></p>}<Button wide type="submit" disabled={busy || !/^https?:\/\/\S+\.\S+/.test(url.trim())}>{busy ? 'Reading the Page…' : 'Get the Recipe'}</Button></form></main></div>
  )
  return (
    <div className="editor">
      <PageHead title={fresh ? 'Your Dinner' : 'Edit Dinner'} up="/saved" />
      <main id="main" className="stack">
        {swaps.length > 0 && <div className="note"><b>Made halal.</b> We {andList([...swaps.filter((s) => s.to !== 'left out').map((s, k) => `${k ? '' : 'swapped '}${s.from} for ${s.to}`), ...swaps.filter((s) => s.to === 'left out').map((s) => `left out the ${s.from}`)])}. Read it through before you cook.</div>}
        {haram && !swaps.length && <div className="note row"><span className="grow">This mentions pork or alcohol.</span><Button look="quiet" small onClick={fixAll}>Make It Halal</Button></div>}
        <Card>
          <div className="field"><label htmlFor="o-title">Name</label><input id="o-title" value={r.title} maxLength={90} onChange={(e) => setR({ ...r, title: e.target.value })} /></div>
          <div className="photo-pick">{r.image && <img src={r.image} alt="" />}<label className="btn quiet small"><ImagePlus size={17} aria-hidden />{r.image ? 'Change Photo' : 'Add a Photo'}<input type="file" accept="image/*" className="sr" onChange={(e) => { const f = e.target.files?.[0]; if (f) shrink(f).then((image) => setR((x) => ({ ...x, image })), () => toast('That photo didn’t open')) }} /></label>{r.image && <Button look="quiet" small icon={X} onClick={() => setR({ ...r, image: undefined })}>Remove</Button>}</div>
          <div className="line"><span className="grow strong">Serves</span><Stepper label="servings" value={r.serves} min={1} max={24} onChange={(serves) => setR({ ...r, serves })} /></div>
          <div className="line"><span className="grow strong">Minutes</span><Stepper label="minutes" value={r.mins} min={5} max={600} step={5} onChange={(mins) => setR({ ...r, mins })} /></div>
          <h2 className="sub">Heat</h2><Segments label="Heat" value={r.spice} onChange={(spice) => setR({ ...r, spice })} options={(['None', 'Mild', 'Medium', 'Hot'] as const).map((name, id) => ({ id: id as OwnRecipe['spice'], name }))} />
          <div className="chips"><Chip on={r.tags.includes('family')} onClick={() => setR({ ...r, tags: r.tags.includes('family') ? r.tags.filter((t) => t !== 'family') : [...r.tags, 'family'] })}>The Children Like It</Chip><Chip on={r.tags.includes('batch')} onClick={() => setR({ ...r, tags: r.tags.includes('batch') ? r.tags.filter((t) => t !== 'batch') : [...r.tags, 'batch'] })}>Freezes Well</Chip></div>
        </Card>
        <Card>
          <div className="field"><label htmlFor="o-ings">Ingredients (One per Line)</label><textarea id="o-ings" rows={Math.max(6, rows.split('\n').length + 1)} value={rows} placeholder={'600g chicken thighs\n2 onions, sliced\n1 tin chopped tomatoes'} onChange={(e) => { setRows(e.target.value); setSwaps([]) }} /></div>
          {lines.length > 0 && <><h2 className="sub">What We’ll Buy</h2><ul className="read">{lines.map((l, k) => { const i = findIng(l.id); const known = i && INGREDIENTS.includes(i); const a = known && amountOf(i, l.qty, l.as, p.units); return <li key={k} className={cx(!known && 'soft')}>{a ? <><b>{a.amount}</b> {a.name}</> : <>{l.label} <span className="small-text">(no price yet)</span></>}</li> })}</ul>{each > 0 && <p className="soft small-text">About {money(each)} a portion. If something’s been misread, reword the line, such as “400g tin chickpeas”.</p>}</>}
        </Card>
        <Card>
          <h2>Method</h2>
          {r.steps.map((s, k) => <div key={k} className="step-edit"><label htmlFor={`o-s${k}`}>Step {k + 1}</label><textarea id={`o-s${k}`} rows={3} value={s} onChange={(e) => step(k, e.target.value)} /><div className="row"><IconButton icon={ArrowUp} size={18} label={`Move step ${k + 1} up`} disabled={k === 0} onClick={() => swapSteps(k, k - 1)} /><IconButton icon={ArrowDown} size={18} label={`Move step ${k + 1} down`} disabled={k === r.steps.length - 1} onClick={() => swapSteps(k, k + 1)} /><span className="grow" /><IconButton icon={Trash2} size={18} label={`Delete step ${k + 1}`} disabled={r.steps.length === 1} onClick={() => setR({ ...r, steps: r.steps.filter((_, i) => i !== k) })} /></div></div>)}
          <Button look="quiet" small icon={Plus} onClick={() => setR({ ...r, steps: [...r.steps, ''] })}>Add a Step</Button>
        </Card>
        <div className="row"><Button look="quiet" onClick={() => back('/saved')}>Cancel</Button><Button wide disabled={!r.title.trim() || !lines.length} onClick={save}>Save Dinner</Button></div>
      </main>
    </div>
  )
}
export type { Main }
