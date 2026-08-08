import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// PART 76 — proxy /api to the backend nginx so the dev server has no CORS issues.
// In prod (PART 79), nginx on :8090 serves the SPA + API on the same origin, so
// /api hits nginx directly. Here in dev, the SPA is on :5173 and would otherwise
// trigger cross-origin fetches.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:8090',
    },
  },
})
