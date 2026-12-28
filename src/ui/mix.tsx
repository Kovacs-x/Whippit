import { MIX } from '../lib/method.ts'

/** How to make something supermarkets don't sell. */
export function HowToMix({ id }: { id: string }) {
  const m = MIX[id]
  return m ? <><p>{m.about}</p><ul>{m.parts.map((x) => <li key={x}>{x}</li>)}</ul><p>{m.how}</p></> : null
}
