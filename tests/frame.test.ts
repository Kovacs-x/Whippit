import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

describe('the frame', () => {
  it('never sizes anything by the height of the screen, which an iPhone gets wrong on the Home Screen', () => {
    expect(css.match(/[\d.]+[dsl]?v(h|b|min|max)\b/g)).toBeNull()
  })
  it('keeps the window still', () => {
    expect(css).toMatch(/html, body \{[^}]*overflow: hidden;[^}]*overscroll-behavior: none;/)
    expect(css).toMatch(/\.app \{[^}]*position: fixed; inset: 0;/)
  })
  it('scrolls the page’s own middle and never the window', () => {
    const files = readdirSync('src/ui').filter((f) => f !== 'keyboard.ts').map((f) => `src/ui/${f}`)
    for (const f of [...files, 'src/app.tsx']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/window\.scroll|\bscroll[XY]\b|(?<![.\w])scrollTo\(|(?<![.\w])scrollBy\(/)
  })
})
