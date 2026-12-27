import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** Writes the service worker once the app is built, listing exactly the files it needs to open without signal. */
export function offline(): Plugin {
  let out = 'dist'
  return {
    name: 'whippit-offline',
    apply: 'build',
    configResolved(c) { out = c.build.outDir },
    closeBundle() {
      const core = readdirSync(join(out, 'assets')).filter((f) => !/latin-ext|cyrillic|greek|vietnamese|extra-/.test(f)).map((f) => `assets/${f}`)
      const files = ['./', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', ...core]
      const thumbs = readdirSync(join(out, 'photos/s')).map((f) => `photos/s/${f}`)
      const hash = createHash('sha256')
      for (const f of ['index.html', 'manifest.webmanifest', ...core]) hash.update(readFileSync(join(out, f)))
      writeFileSync(join(out, 'sw.js'), readFileSync('scripts/sw.js', 'utf8').replace("'%VERSION%'", JSON.stringify(hash.digest('hex').slice(0, 12))).replace("'%FILES%'", JSON.stringify(files)).replace("'%THUMBS%'", JSON.stringify(thumbs)))
    },
  }
}
