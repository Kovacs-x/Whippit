import { useEffect, useMemo, useState } from 'react'
import { Check, CloudOff, Copy, LogOut, RefreshCw, Share2, Users } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { goodCode, householdCode, joinHousehold, leaveHousehold, showCode, startHousehold, useSync } from '../state/sync.ts'
import { prefs } from '../state/prefs.ts'
import { store } from '../state/store.ts'
import { Button, Card, cx, PageHead, Sheet, To, toast } from './kit.tsx'
import { go } from './nav.ts'

/** A small sign on the plan showing whether the household is up to date. */
export function SyncBadge() {
  const { status, people } = useSync()
  const text = status === 'off' ? 'Share' : status === 'live' ? (people > 1 ? `${people} here` : 'Shared') : status === 'joining' ? 'Joining' : status === 'full' ? 'Full' : 'Offline'
  const Icon = status === 'off' ? Users : status === 'live' ? Check : status === 'joining' ? RefreshCw : CloudOff
  return <To to="/you/share" className={cx('badge', status)} label={status === 'off' ? 'Share with your household' : `Household: ${text}`}><Icon size={15} strokeWidth={2.6} aria-hidden />{text}</To>
}

function Qr({ text }: { text: string }) {
  const { path, n } = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); const size = q.getModuleCount(); let d = ''; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return { path: d, n: size } }, [text])
  return <svg className="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="QR code to join this household"><path fill="#fff" d={`M-2-2h${n + 4}v${n + 4}h-${n + 4}z`} /><path fill="#12241a" d={path} shapeRendering="crispEdges" /></svg>
}

const joinLink = (code: string) => `${location.origin}${location.pathname}#/join/${code}`

export function SharePage() {
  const { status, people } = useSync()
  const code = householdCode()
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const send = async (c: string) => { const url = joinLink(c); try { if (navigator.share) await navigator.share({ title: 'Join our Whippit household', url }); else { await navigator.clipboard.writeText(url); toast('Link copied') } } catch { /* They changed their mind. */ } }
  return (
    <div>
      <PageHead title="Your household" sub={code ? 'Everyone sees the same plan and list' : 'One plan and one list, on everyone’s phone'} up="/you" />
      <main id="main" className="stack">
        {code ? (
          <>
            <Card className="share-card">
              <Qr text={joinLink(code)} />
              <p>Scan this with another phone’s camera, or type the code in:</p>
              <p className="code" aria-label={`Household code ${[...code].join(' ')}`}>{showCode(code)}</p>
              <div className="row"><Button icon={Share2} onClick={() => void send(code)}>Send the link</Button><Button look="quiet" icon={Copy} onClick={() => navigator.clipboard.writeText(showCode(code)).then(() => toast('Code copied'), () => toast('Your browser wouldn’t let us copy it'))}>Copy code</Button></div>
            </Card>
            <p className="note" role="status">{status === 'live' ? (people > 1 ? `${people} phones are connected right now.` : 'Up to date. Nobody else is connected right now.') : status === 'joining' ? 'Connecting…' : status === 'full' ? 'There’s no room left for shared changes. Taking the photos off some of your own dinners will help.' : status === 'missing' ? 'This copy of the app can’t reach a sharing server, so changes are staying on this phone for now.' : 'You’re offline. Changes are saved here and will catch up later.'}</p>
            <p className="soft small-text">Anyone with this code can see and change your plan, so only give it to your household. Everything is scrambled before it leaves your phone, so the server can’t read it.</p>
            <Button look="danger" icon={LogOut} onClick={() => setLeaving(true)}>Leave the household</Button>
          </>
        ) : (
          <>
            <Card><h2>Share this plan</h2><p className="soft">You’ll get a code for the other phones. Ticking something off, swapping a dinner or fixing a price shows up on all of them, and it catches up later if someone has no signal.</p><Button icon={Users} wide disabled={busy} onClick={() => { setBusy(true); void startHousehold().catch(() => toast('Sharing only works at a secure address, one starting https')).finally(() => setBusy(false)) }}>{busy ? 'Setting it up…' : 'Start sharing'}</Button></Card>
            <Card><h2>Join someone else’s</h2><p className="soft">If they’ve already set Whippit up, use their code.</p><Button look="quiet" wide onClick={() => go('/join')}>I have a code</Button></Card>
          </>
        )}
      </main>
      {leaving && <Sheet title="Leave the household?" onClose={() => setLeaving(false)} foot={<><Button look="quiet" onClick={() => setLeaving(false)}>Stay</Button><Button look="danger" onClick={() => { setLeaving(false); leaveHousehold(); toast('This phone has its own plan now') }}>Leave</Button></>}><p>You’ll keep a copy of everything on this phone, but changes won’t be shared any more.</p></Sheet>}
    </div>
  )
}

export function JoinPage({ code }: { code?: string }) {
  const [text, setText] = useState(code ? showCode(code) : '')
  const [busy, setBusy] = useState(false)
  const { status } = useSync()
  const good = goodCode(text)
  const has = prefs().ready || store.all('meal').length > 0
  const inOne = householdCode()
  useEffect(() => { if (busy && prefs().ready) go('/plan', true) })
  const join = async () => { setBusy(true); await joinHousehold(good!) }
  return (
    <div>
      <PageHead title="Join a household" sub="Ask them to open You, then Household" up={has ? '/you/share' : '/'} />
      <main id="main" className="stack">
        {inOne && good === inOne && !busy ? <p className="note">You’re already in this household.</p> : (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); if (good && !busy) void join() }}>
            <Card className="field"><label htmlFor="code">Their code</label><input id="code" className="code-in" value={text} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD-EFGH-JKLM" maxLength={16} onChange={(e) => setText(e.target.value.toUpperCase())} /></Card>
            {has && <p className="note">Their plan, list and settings will replace the ones on this phone. Dinners you added and your favourites come with you.</p>}
            <Button wide type="submit" disabled={!good || busy}>{busy ? 'Joining…' : 'Join'}</Button>
            {busy && (status === 'waiting' || status === 'missing') && <p className="warn" role="status">We can’t reach the household yet. Check you’re online. We’ll keep trying.</p>}
            {busy && status === 'live' && !prefs().ready && <p className="warn" role="status">Nothing’s been shared under that code yet. Check it matches the one on their phone.</p>}
          </form>
        )}
      </main>
    </div>
  )
}
