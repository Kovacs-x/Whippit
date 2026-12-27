import { useSyncExternalStore } from 'react'
import { Download, Share, SquarePlus } from 'lucide-react'
import { Button, Card } from './kit.tsx'

interface AskEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let ask: AskEvent | null = null
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as AskEvent; tell() })
addEventListener('appinstalled', () => { ask = null; tell() })

export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const onIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** How to put the app on a phone's home screen. */
export function InstallCard() {
  const can = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => ask)
  return (
    <Card>
      <h2>Put It on Your Home Screen</h2>
      {onIphone() ? (
        <>
          <ol className="how"><li><Share size={20} aria-hidden />Press Share in Safari</li><li><SquarePlus size={20} aria-hidden />Choose Add to Home Screen</li></ol>
          <p className="soft small-text">The iPhone keeps the Home Screen copy separate from Safari. Start sharing here first, then join with your code from the new icon to bring your plan across.</p>
        </>
      ) : can ? <><p className="soft">It opens like any other app and works without signal.</p><Button icon={Download} onClick={() => { void can.prompt().then(() => can.userChoice).then(() => { ask = null; tell() }) }}>Install Whippit</Button></> : <p className="soft">Open your browser’s menu and choose Install app or Add to Home screen. It works without signal, so the list is there in the shop.</p>}
    </Card>
  )
}
