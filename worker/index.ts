import type { Prices } from './prices.ts'
import { recipeAt } from './recipe.ts'
import type { PriceKeys } from './sources.ts'

export { Household } from './household.ts'
export { Prices } from './prices.ts'

export interface Env extends PriceKeys {
  HOUSEHOLD: DurableObjectNamespace
  PRICES: DurableObjectNamespace<Prices>
}

const written = (body: string, status = 200, cache = 'no-store') => new Response(body, { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff' } })
const json = (body: unknown, status = 200) => written(JSON.stringify(body), status)

/** A simple brake on anyone hammering the server. */
const recent = new Map<string, { n: number; from: number }>()
function tooMany(req: Request, most: number): boolean {
  const who = req.headers.get('cf-connecting-ip') ?? 'local'
  const now = Date.now()
  const r = recent.get(who)
  if (!r || now - r.from > 60_000) { if (recent.size > 5000) recent.clear(); recent.set(who, { n: 1, from: now }); return false }
  return ++r.n > most
}

const safely = <T>(f: () => T): T | undefined => { try { return f() } catch { return undefined } }

/** Only the app itself may use this, not other websites. */
function fromApp(req: Request, url: URL): boolean {
  const origin = req.headers.get('origin')
  if (origin) try { return new URL(origin).host === url.host } catch { return false }
  const site = req.headers.get('sec-fetch-site')
  return !site || site === 'same-origin'
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url)
    if (!url.pathname.startsWith('/api/')) {
      // Files are served before this runs, so anything that gets here doesn't exist. Send people back to the start, and say no to the rest.
      return req.headers.get('sec-fetch-mode') === 'navigate' ? Response.redirect(`${url.origin}/`, 302) : new Response('Not found', { status: 404 })
    }
    if (!fromApp(req, url)) return json({ error: 'not allowed' }, 403)
    if (tooMany(req, 60)) return json({ error: 'slow down' }, 429)
    if (url.pathname === '/api/prices') {
      const prices = env.PRICES.get(env.PRICES.idFromName('uk'))
      if (req.method === 'GET') return json(await prices.news())
      if (req.method !== 'POST') return json({ error: 'not allowed' }, 405)
      const said = (await req.text()).slice(0, 2000)
      const { look, now } = safely(() => JSON.parse(said) as { look?: unknown; now?: unknown } | null) ?? {}
      return Array.isArray(look) ? json(await prices.look(look.filter((x): x is string => typeof x === 'string' && x.length < 60), now === true)) : json({ error: 'not understood' }, 400)
    }
    if (url.pathname === '/api/today' || url.pathname === '/api/find') {
      if (req.method !== 'POST') return json({ error: 'not allowed' }, 405)
      const prices = env.PRICES.get(env.PRICES.idFromName('uk')), asked = (await req.text()).slice(0, 12_000)
      const said = await (url.pathname === '/api/find' ? prices.find(asked) : prices.today(asked))
      return said ? written(said) : said === null ? json({ error: 'not understood' }, 400) : json({ error: 'turned off' }, 404)
    }
    if (req.method !== 'GET') return json({ error: 'not allowed' }, 405)

    if (url.pathname === '/api/daily.json') {
      const list = await env.PRICES.get(env.PRICES.idFromName('uk')).daily()
      return list ? written(list, 200, 'private, max-age=3600') : json({ error: 'nothing yet' }, 503)
    }
    const room = url.pathname.match(/^\/api\/room\/([0-9a-f]{32})$/)
    if (room) {
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'not allowed' }, 426)
      return env.HOUSEHOLD.get(env.HOUSEHOLD.idFromName(room[1])).fetch(req)
    }
    if (url.pathname === '/api/recipe') { const { status, body } = await recipeAt(url.searchParams.get('url') ?? ''); return json(body, status) }
    return json({ error: 'not found' }, 404)
  },
} satisfies ExportedHandler<Env>
