import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { offline } from './scripts/offline.ts'

export default defineConfig({
  plugins: [react(), offline()],
  base: './',
  // Nothing is tucked inside the CSS, so the page can refuse anything that isn't its own file.
  build: { target: 'es2022', chunkSizeWarningLimit: 1000, assetsInlineLimit: 0 },
  // Planning whole months takes a while on a busy computer.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
})
