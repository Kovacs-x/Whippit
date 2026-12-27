/** Reads the recipe a web page describes for search engines. Nothing else from the page is passed on. */
export interface PageRecipe { title: string; serves?: number; mins?: number; ingredients: string[]; steps: string[] }

const BIGGEST = 4_000_000

export function safeUrl(text: string): URL | null {
  let u: URL
  try { u = new URL(text) } catch { return null }
  const h = u.hostname.toLowerCase()
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.port) return null
  // Public names only: no addresses, no local machines.
  if (!/^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/.test(h) || /\.(local|localhost|internal|lan|home|arpa|test|invalid|example|onion)$/.test(h)) return null
  return u
}

const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(Math.min(0x10ffff, parseInt(h, 16))))
  .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Math.min(0x10ffff, Number(d))))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&(apos|rsquo|lsquo);/g, '’').replace(/&(ndash|mdash);/g, '–').replace(/&frac12;/g, '½').replace(/&frac14;/g, '¼').replace(/&frac34;/g, '¾').replace(/&deg;/g, '°').replace(/&eacute;/g, 'é').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const plain = (v: unknown): string => (typeof v === 'string' ? decode(decode(v).replace(/<\/?(p|br|li|div)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ')
  // One popular recipe plugin writes "yoghurt (, full fat)" and "chicken ((boneless))".
  .replace(/\(\s*,\s*/g, '(').replace(/\(\(([^()]*)\)\)/g, '($1)').replace(/\s*\(\s*\)/g, '').trim() : '')

type Json = Record<string, unknown>
const isRecipe = (o: Json) => { const t = o['@type']; return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe')) }

function findRecipe(v: unknown, deep = 0): Json | null {
  if (!v || typeof v !== 'object' || deep > 6) return null
  if (Array.isArray(v)) { for (const x of v) { const r = findRecipe(x, deep + 1); if (r) return r } return null }
  const o = v as Json
  if (isRecipe(o)) return o
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) { const r = findRecipe(o[k], deep + 1); if (r) return r }
  return null
}

/** "PT1H30M" to 90. */
export function minutes(v: unknown): number | undefined {
  const m = typeof v === 'string' ? v.match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i) : null
  if (!m) return undefined
  const n = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
  return n > 0 && n < 3000 ? Math.round(n) : undefined
}

function stepsOf(v: unknown): string[] {
  if (typeof v === 'string') {
    const list = decode(v).split(/<\/(?:p|li|div)>|<br\s*\/?>|\n+/i).map(plain).filter(Boolean)
    return list.length > 1 ? list : plain(v).split(/(?<=[.!])\s+(?=[A-Z])/).reduce<string[]>((a, s) => { if (a.length && a[a.length - 1].length < 90) a[a.length - 1] += ` ${s}`; else a.push(s); return a }, []).filter(Boolean)
  }
  if (Array.isArray(v)) return v.flatMap(stepsOf)
  if (v && typeof v === 'object') { const o = v as Json; return o.itemListElement ? stepsOf(o.itemListElement) : [plain(o.text) || plain(o.name)].filter(Boolean) }
  return []
}

export function readPage(html: string): PageRecipe | null {
  for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown
    // Some sites leave raw line breaks inside their text.
    try { data = JSON.parse(m[1].trim()) } catch { try { data = JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, ' ').trim()) } catch { continue } }
    const r = findRecipe(data)
    if (!r) continue
    const list = Array.isArray(r.recipeIngredient) ? r.recipeIngredient : Array.isArray(r.ingredients) ? r.ingredients : typeof r.recipeIngredient === 'string' ? r.recipeIngredient.split(/\n+/) : []
    const ingredients = list.map(plain).filter(Boolean).slice(0, 80)
    if (!ingredients.length) continue
    const serves = [r.recipeYield].flat().map((y) => Number(String(y ?? '').match(/\d+/)?.[0])).find((n) => n >= 1 && n <= 24)
    return { title: plain(r.name).slice(0, 120) || 'Untitled', serves, mins: minutes(r.totalTime) ?? ((minutes(r.prepTime) ?? 0) + (minutes(r.cookTime) ?? 0) || undefined), ingredients: ingredients.map((x) => x.slice(0, 200)), steps: stepsOf(r.recipeInstructions).slice(0, 60).map((x) => x.slice(0, 1500)) }
  }
  return null
}

async function text(res: Response): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return ''
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > BIGGEST) { await reader.cancel(); break }
    parts.push(value)
  }
  const all = new Uint8Array(Math.min(size, BIGGEST))
  let at = 0
  for (const p of parts) { all.set(p.subarray(0, all.length - at), at); at += p.length }
  return new TextDecoder().decode(all)
}

export async function recipeAt(link: string): Promise<{ status: number; body: PageRecipe | { error: string } }> {
  let url = safeUrl(link)
  if (!url) return { status: 400, body: { error: 'address' } }
  try {
    // Follow a few redirects by hand, checking each address on the way.
    for (let hop = 0; hop < 5; hop++) {
      const res: Response = await fetch(url.href, { redirect: 'manual', signal: AbortSignal.timeout(12_000), headers: { accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-GB,en;q=0.8', 'user-agent': 'Mozilla/5.0 (compatible; recipe reader)' } })
      const to = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
      if (to) { url = safeUrl(new URL(to, url).href); await res.body?.cancel(); if (!url) return { status: 400, body: { error: 'address' } }; continue }
      if (!res.ok) { await res.body?.cancel(); return { status: 502, body: { error: 'page' } } }
      const found = readPage(await text(res))
      return found ? { status: 200, body: found } : { status: 404, body: { error: 'none' } }
    }
  } catch { /* Too slow, or not there. */ }
  return { status: 502, body: { error: 'page' } }
}
