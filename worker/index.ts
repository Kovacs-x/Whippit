import { recipeAt } from './recipe.ts'

export { Household } from './household.ts'

export interface Env {
  HOUSEHOLD: DurableObjectNamespace
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } })

/** A simple brake on anyone hammering the server. */
const recent = new Map<string, { n: number; from: number }>()
function tooMany(req: Request, most: number): boolean {
  const who = req.headers.get('cf-connecting-ip') ?? 'local'
  const now = Date.now()
  const r = recent.get(who)
  if (!r || now - r.from > 60_000) { if (recent.size > 5000) recent.clear(); recent.set(who, { n: 1, from: now }); return false }
  return ++r.n > most
}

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
    if (req.method !== 'GET') return json({ error: 'not allowed' }, 405)
    if (tooMany(req, 60)) return json({ error: 'slow down' }, 429)

    const room = url.pathname.match(/^\/api\/room\/([0-9a-f]{32})$/)
    if (room) {
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'not allowed' }, 426)
      return env.HOUSEHOLD.get(env.HOUSEHOLD.idFromName(room[1])).fetch(req)
    }
    if (url.pathname === '/api/recipe') { const { status, body } = await recipeAt(url.searchParams.get('url') ?? ''); return json(body, status) }
    return json({ error: 'not found' }, 404)
  },
} satisfies ExportedHandler<Env>
