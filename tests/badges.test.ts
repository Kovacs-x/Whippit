import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { SHOPS } from '../src/lib/shops.ts'

vi.stubGlobal('location', { hash: '' })
vi.stubGlobal('addEventListener', () => {})
const { CardBadge, ShopPrice } = await import('../src/ui/badges.tsx')

describe('loyalty badges', () => {
  it('has a badge for every shop with loyalty prices, and no others', () => {
    for (const s of SHOPS) expect(renderToStaticMarkup(createElement(CardBadge, { shop: s.id })), s.name).toMatch(s.card ? new RegExp(`aria-label="${s.card.name} price"`) : /^$/)
    expect(SHOPS.filter((s) => s.card)).toHaveLength(7)
  })
  it('is beside a price only when it takes the card', () => {
    expect(renderToStaticMarkup(createElement(ShopPrice, { n: 1.6, shop: 'sainsburys', card: true }))).toContain('Nectar price')
    expect(renderToStaticMarkup(createElement(ShopPrice, { n: 1.6, shop: 'sainsburys' }))).not.toContain('svg')
  })
})
