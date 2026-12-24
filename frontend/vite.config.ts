import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const api = process.env.API_URL ?? 'http://127.0.0.1:8010'

export default defineConfig({
  plugins: [react()],
  server: { port: 5181, strictPort: true, proxy: { '/api': api, '/admin': api, '/static': api } },
  test: { environment: 'jsdom', globals: true, setupFiles: './src/test/setup.ts' },
})
