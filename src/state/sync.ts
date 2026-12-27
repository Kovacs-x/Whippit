import { useSyncExternalStore } from 'react'
import { store, type Cells } from './store.ts'
import { wipeAll } from './disk.ts'

/** What this phone remembers about the household it belongs to. */
interface Share { code: string; bits: string; since: number }
export type Status = 'off' | 'joining' | 'live' | 'waiting' | 'missing' | 'full'

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => LETTERS[b % 32]).join('')
export const showCode = (c: string) => c.match(/.{1,4}/g)?.join('-') ?? c
export const goodCode = (s: string) => { const c = s.toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 12 && [...c].every((x) => LETTERS.includes(x)) ? c : null }

const b64 = (b: Uint8Array) => { let s = ''; for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode(...b.subarray(k, k + 8192)); return btoa(s) }
const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
const enc = new TextEncoder()
const dec = new TextDecoder()

export interface Keys { room: string; lock: CryptoKey; name: CryptoKey }

/** The code never leaves the phone. The server only sees a room number and scrambled data made from it. */
export async function bitsFrom(code: string): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('whippit household v1'), iterations: 200_000 }, base, 640))
}
export async function keysFrom(bits: Uint8Array): Promise<Keys> {
  return {
    room: hex(bits.slice(0, 16)),
    lock: await crypto.subtle.importKey('raw', bits.slice(16, 48), 'AES-GCM', false, ['encrypt', 'decrypt']),
    name: await crypto.subtle.importKey('raw', bits.slice(48, 80), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  }
}

/** One change on the wire: hidden name, scrambled value, time. */
export type Sealed = [name: string, body: string, t: number]

export async function seal(keys: Keys, key: string, v: unknown, t: number): Promise<Sealed> {
  const name = hex(new Uint8Array(await crypto.subtle.sign('HMAC', keys.name, enc.encode(key))).slice(0, 16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  // The name and time are part of the seal, so the server can't mix up or backdate anything.
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${name}|${t}`) }, keys.lock, enc.encode(JSON.stringify([key, v ?? null]))))
  const all = new Uint8Array(12 + body.length)
  all.set(iv)
  all.set(body, 12)
  return [name, b64(all), t]
}
export async function unseal(keys: Keys, [name, body, t]: Sealed): Promise<[string, { v: unknown; t: number }] | null> {
  try {
    const all = un64(body)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: enc.encode(`${name}|${t}`) }, keys.lock, all.slice(12))
    const [key, v] = JSON.parse(dec.decode(plain)) as [string, unknown]
    return [key, { v, t }]
  } catch { return null }
}

let status: Status = 'off'
let people = 0
const subs = new Set<() => void>()
const say = (s: Status, n = people) => { if (s === status && n === people) return; status = s; people = n; shot = { status, people }; subs.forEach((f) => f()) }
let shot: { status: Status; people: number } = { status, people }
export const useSync = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => shot)

const share = () => store.get<Share>('~:share')
export const householdCode = () => share()?.code

let socket: WebSocket | null = null
let keys: Keys | null = null
let tries = 0
let timer: ReturnType<typeof setTimeout> | undefined
let beat: ReturnType<typeof setInterval> | undefined
let wait: ReturnType<typeof setTimeout> | undefined
let sending: Cells | null = null
let run = 0

const roomUrl = (room: string) => { const u = new URL(`${import.meta.env.BASE_URL}api/room/${room}`, location.href); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; u.hash = ''; return u.href }

async function send() {
  if (!socket || socket.readyState !== WebSocket.OPEN || !keys || sending || status !== 'live') return
  const all = Object.entries(store.unsent())
  if (!all.length) return
  // Send in modest batches, because own dinners can carry photos.
  const batch: Cells = {}
  const out: Sealed[] = []
  let size = 0
  for (const [key, c] of all) {
    const s = await seal(keys, key, c.v, c.t)
    if (out.length && size + s[1].length > 400_000) break
    out.push(s); batch[key] = c; size += s[1].length
    if (out.length === 200) break
  }
  if (socket?.readyState !== WebSocket.OPEN) return
  sending = batch
  socket.send(JSON.stringify({ t: 'put', cells: out }))
}

/** Asks the server if it's still there. Phones often drop a connection without saying so. */
function check() {
  const ws = socket
  if (!ws || ws.readyState !== WebSocket.OPEN) return
  ws.send('ping')
  clearTimeout(wait)
  wait = setTimeout(() => { if (ws === socket) { socket = null; ws.close(); lost(true) } }, 6000)
}

function lost(opened: boolean) {
  sending = null
  clearInterval(beat)
  clearTimeout(wait)
  if (!share()) return
  // Never opening at all usually means this copy of the app has no server behind it.
  say(opened || navigator.onLine === false || tries < 2 ? 'waiting' : 'missing', 0)
  clearTimeout(timer)
  timer = setTimeout(() => void connect(), Math.min(60_000, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6))
}

const seen = (seq?: number) => { const now = share(); if (now && seq !== undefined && seq > now.since) store.set('~:share', { ...now, since: seq }) }

async function connect() {
  const s = share()
  clearTimeout(timer)
  if (!s || socket) return
  const mine = ++run
  keys ??= await keysFrom(un64(s.bits))
  if (mine !== run) return
  say(status === 'live' ? 'live' : 'joining')
  let ws: WebSocket
  try { ws = new WebSocket(roomUrl(keys.room)) } catch { say('waiting'); return }
  socket = ws
  let opened = false
  let work = Promise.resolve()
  ws.onopen = () => { opened = true; tries = 0; ws.send(JSON.stringify({ t: 'hello', since: s.since })); clearInterval(beat); beat = setInterval(check, 25_000) }
  ws.onmessage = (e) => {
    if (e.data === 'pong') { clearTimeout(wait); return }
    const m = JSON.parse(e.data as string) as { t: string; cells?: Sealed[]; seq?: number; more?: boolean; n?: number }
    // One at a time, so changes land in the order they were made.
    work = work.then(async () => {
      if (ws !== socket) return
      if (m.t === 'cells') {
        const got = await Promise.all((m.cells ?? []).map((c) => unseal(keys!, c)))
        store.merge(Object.fromEntries(got.filter((x) => !!x)), 'house')
        seen(m.seq)
        if (!m.more) { say('live'); void send() }
      } else if (m.t === 'reset') { const now = share(); if (now) store.set('~:share', { ...now, since: 0 }); store.resend() } else if (m.t === 'ok') { if (sending) store.sent(sending); sending = null; seen(m.seq); void send() } else if (m.t === 'here') say(status, m.n ?? 0)
      else if (m.t === 'full') { sending = null; say('full') }
    })
  }
  ws.onclose = () => {
    if (ws !== socket) return
    socket = null
    lost(opened)
  }
}

export function startSync() {
  store.onChange((_, from) => { if (from === 'here') void send() })
  const again = () => { if (!share()) return; if (socket) check(); else { tries = 0; void connect() } }
  addEventListener('online', again)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') again() })
  void connect()
}

/** Starts sharing this phone's plan. */
export async function startHousehold(): Promise<string> {
  const code = newCode()
  const bits = await bitsFrom(code)
  keys = null
  store.set('~:share', { code, bits: b64(bits), since: 0 } satisfies Share)
  store.resend()
  tries = 0
  await connect()
  return code
}

/** Joins somebody else's household. Their plan replaces this phone's, but dinners you added come too. */
export async function joinHousehold(code: string) {
  const bits = await bitsFrom(code)
  const mine = Object.fromEntries(Object.entries(store.dump()).filter(([k]) => /^(own|fav|note):/.test(k)))
  leaveHousehold()
  await wipeAll()
  store.merge(mine, 'here')
  store.resend()
  keys = null
  store.set('~:share', { code, bits: b64(bits), since: 0 } satisfies Share)
  tries = 0
  await connect()
}

export function leaveHousehold() {
  run++
  store.set('~:share', null)
  clearTimeout(timer)
  clearInterval(beat)
  clearTimeout(wait)
  const s = socket
  socket = null
  keys = null
  sending = null
  s?.close()
  say('off', 0)
}
