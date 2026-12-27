import type { ReactNode } from 'react'
import { shopBy, type ShopId } from '../lib/shops.ts'
import { cx, Price } from './kit.tsx'

const tile = (fill: string, inside: ReactNode) => <><rect width="24" height="24" rx="5.6" fill={fill} />{inside}<rect className="edge" x=".5" y=".5" width="23" height="23" rx="5.1" /></>
const LEAF = 'M0-3C1.9-1 1.9 1.45 0 2.9-1.9 1.45-1.9-1 0-3Z'

/** Our own small drawings of each loyalty scheme's emblem, so a price wears the badge you'd look for on the shelf. */
const EMBLEMS: Partial<Record<ShopId, ReactNode>> = {
  // The yellow and blue Clubcard Price label.
  tesco: <><path fill="#00539f" d="M0 12h24v6.4a5.6 5.6 0 0 1-5.6 5.6H5.6A5.6 5.6 0 0 1 0 18.4z" /><path fill="#ffd500" d="M0 10.8V5.6A5.6 5.6 0 0 1 5.6 0h12.8A5.6 5.6 0 0 1 24 5.6v5.2z" /><path className="line" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" d="M14.6 15.7a3.4 3.4 0 1 0 0 4.4" /></>,
  // Nectar's purple drop.
  sainsburys: <><path fill="#8022fb" d="M0 11.6C0 6.1 5 1.7 12 1.7s12 4.7 12 11c0 3.6-1.4 6.6-3 8.6-1 1.3-2.4 1.1-3.4-.3-2-3.1-4-5-7.6-5-1.4 0-3 .2-5 0C2 15.7 0 14.2 0 11.6Z" /><path className="line" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" d="M9.3 13V7.2M9.3 9.8c0-1.9 1.2-2.7 2.7-2.7s2.7.9 2.7 2.7V13" /></>,
  // Morrisons' yellow sprig, off the More Card.
  morrisons: tile('#00843d', <g fill="#ffcb05"><path d="M12 2.3c2.3 2.2 2.3 4.8 0 6.3-2.3-1.5-2.3-4.1 0-6.3Z" />{[[7.7, 8.7, -42], [16.3, 8.7, 42], [5.9, 14, -66], [18.1, 14, 66], [10.1, 13.1, -32], [13.9, 13.1, 32]].map(([x, y, turn]) => <path key={x} transform={`translate(${x} ${y}) rotate(${turn})`} d={LEAF} />)}<circle cx="12" cy="18.7" r="1.5" /></g>),
  // The Co-op's four letters, stacked.
  coop: tile('#00a1cc', <path className="line" stroke="#fff" strokeWidth="2.5" d="M11 6.9C10.9 5 9.9 4.5 8 4.5 5.9 4.5 5 5.3 5 7.4s.9 2.9 3 2.9c1.5 0 2.5-.4 2.9-1.5M16.1 4.5c2.1 0 2.9.8 2.9 2.9s-.8 2.9-2.9 2.9-2.9-.8-2.9-2.9.8-2.9 2.9-2.9ZM8 12.8c2.1 0 2.9.8 2.9 2.9s-.8 2.9-2.9 2.9-3-.8-3-2.9.9-2.9 3-2.9ZM13.2 21.2v-5.5c0-2.1.8-2.9 2.9-2.9s2.9.8 2.9 2.9-.8 2.8-2.9 2.9" />),
  // Lidl's yellow disc, with a plus.
  lidl: tile('#0050aa', <><circle cx="12" cy="12" r="8.7" fill="#fff000" stroke="#e60a14" strokeWidth="1.5" /><path stroke="#0050aa" strokeWidth="3" d="M12 7.3v9.4M7.3 12h9.4" /></>),
  iceland: tile('#cc0c30', <path className="line" stroke="#fff" strokeWidth="2.8" strokeLinejoin="round" d="M8.5 5.7h4.1a2.9 2.9 0 0 1 0 5.8H8.5ZM8.5 11.5h4.7a3.4 3.4 0 0 1 0 6.8H8.5Z" />),
  waitrose: tile('#184836', <path className="line" stroke="#cddb00" strokeWidth="3.3" strokeLinejoin="bevel" d="M2.2 4.8 7.3 18.6 12 7.2l4.7 11.4L21.8 4.8" />),
}

/** The shop's loyalty badge. It says what it is, unless there are words beside it that do. */
export function CardBadge({ shop, quiet }: { shop: ShopId; quiet?: boolean }) {
  const card = shopBy[shop].card
  if (!card || !EMBLEMS[shop]) return null
  return <svg className="card-badge" viewBox="0 0 24 24" {...(quiet ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${card.name} price` })}>{!quiet && <title>{card.name} price</title>}{EMBLEMS[shop]}</svg>
}

/** A price, with the badge when it takes that shop's loyalty card to get it. */
export const ShopPrice = ({ n, shop, card, guess }: { n: number; shop: ShopId; card?: boolean; guess?: boolean }) => <span className="shop-price">{card && <CardBadge shop={shop} />}<Price n={n} className={cx(guess && 'guess')} /></span>
