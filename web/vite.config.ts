import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// /report -> report.html (and /login, /privacy) locally, like Vercel's cleanUrls in production
const cleanUrls = (req: { url?: string }, _res: unknown, next: () => void) => {
  const path = req.url?.split('?')[0]
  if (path === '/report' || path === '/login' || path === '/privacy') req.url = req.url!.replace(path, `${path}.html`)
  next()
}

export default defineConfig(({ mode }) => {
  // Where /evidence and /similar go in dev: the deployed API, or API_URL (command line or .env.local), e.g. a backend on this machine:
  // API_URL=http://127.0.0.1:8000 npm run dev
  const api = loadEnv(mode, '.', '').API_URL || 'https://api.landhorizon.eu'
  if (mode === 'development') console.log(`  /evidence, /flood-map, /similar -> ${api}`)
  return {
    plugins: [
      react(),
      tailwindcss(),
      { name: 'clean-urls', configureServer: (s) => void s.middlewares.use(cleanUrls), configurePreviewServer: (s) => void s.middlewares.use(cleanUrls) },
    ],
    // Four pages: the landing page never loads the map code
    build: {
      rollupOptions: {
        input: { main: 'index.html', report: 'report.html', login: 'login.html', privacy: 'privacy.html' },
        // The map libraries change far less often than our code: their own files stay cached across deploys
        output: { manualChunks: (id) => (id.includes('node_modules/maplibre-gl') ? 'maplibre' : id.includes('node_modules/terra-draw') ? 'terra-draw' : undefined) },
      },
    },
    worker: { format: 'es' }, // MapLibre's worker is an ES module
    // Same-origin /evidence, /flood-map and /similar: forwarded in dev (above); in production vercel.json rewrites them
    server: {
      proxy: {
        '/evidence': { target: api, changeOrigin: true },
        '/flood-map': { target: api, changeOrigin: true },
        '/similar': { target: api, changeOrigin: true },
      },
    },
  }
})
