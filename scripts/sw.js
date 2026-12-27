// Keeps the app working without signal. Written out at build time by scripts/offline.ts.
const CORE = 'core-' + '%VERSION%'
const PHOTOS = 'photos-1'
const LISTS = 'lists-1'
const FILES = '%FILES%'
const THUMBS = '%THUMBS%'
const at = (path) => new URL(path, registration.scope).href

addEventListener('install', (e) => {
  e.waitUntil(caches.open(CORE).then((c) => c.addAll(FILES.map((f) => new Request(at(f), { cache: 'reload' })))).then(() => skipWaiting()))
})

addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CORE && k !== PHOTOS && k !== LISTS) await caches.delete(k)
    await clients.claim()
  })())
  // Small photos come down quietly afterwards, unless the phone is saving data.
  if (!navigator.connection?.saveData) void fillPhotos()
})

async function fillPhotos() {
  const c = await caches.open(PHOTOS)
  const have = new Set((await c.keys()).map((r) => r.url))
  const want = THUMBS.map(at).filter((u) => !have.has(u))
  for (let k = 0; k < want.length; k += 6) await Promise.all(want.slice(k, k + 6).map((u) => fetch(u).then((r) => (r.ok ? c.put(u, r) : undefined), () => undefined)))
}

async function photo(req) {
  const c = await caches.open(PHOTOS)
  const hit = await c.match(req)
  if (hit) return hit
  try {
    const r = await fetch(req)
    if (r.ok) c.put(req, r.clone())
    return r
  } catch (err) {
    // No signal and no big photo: the small one will do.
    const small = await c.match(req.url.replace(/\/photos\/(?!s\/)/, '/photos/s/'))
    if (small) return small
    throw err
  }
}

/** Shows the saved copy straight away and fetches a newer one for next time. */
async function list(req) {
  const c = await caches.open(LISTS)
  const hit = await c.match(req)
  const fresh = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r })
  if (!hit) return fresh
  fresh.catch(() => {})
  return hit
}

addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  const path = url.href.slice(registration.scope.length)
  if (!url.href.startsWith(registration.scope) || path.startsWith('api/')) return
  if (req.mode === 'navigate') return e.respondWith(caches.open(CORE).then((c) => c.match(at('./'))).then((r) => r ?? fetch(req)))
  if (path.startsWith('photos/')) return e.respondWith(photo(req))
  if (path.startsWith('items/')) return e.respondWith(list(req))
  e.respondWith(caches.open(CORE).then((c) => c.match(req)).then((r) => r ?? fetch(req)))
})
