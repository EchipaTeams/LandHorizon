// The "Plot in Galati" listing photo: the Smârdan field from the site's own satellite layer (Esri, Maxar), no outline
import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.5 })
await p.goto('https://landhorizon.eu/report', { waitUntil: 'networkidle' })
await p.waitForFunction(() => { let el = document.querySelector('.maplibregl-map')
  for (let up = 0; el && up < 6; up++, el = el.parentElement) { const k = Object.keys(el).find((k) => k.startsWith('__reactFiber$'))
    for (let f = k && el[k]; f; f = f.return) for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) {
      const v = h.memoizedState?.current; if (v && typeof v.project === 'function' && typeof v.getZoom === 'function') return !!(window.__map = v) } } return false })
await p.evaluate(() => new Promise((r) => { const m = window.__map; m.jumpTo({ center: [27.89, 45.5253], zoom: 16.2, bearing: 0 }); m.once('idle', r); setTimeout(r, 8000) }))
await p.waitForTimeout(800)
const r = await p.evaluate(() => { const c = window.__map.getCanvas().getBoundingClientRect(); return { x: c.left + c.width / 2 - 420, y: c.top + c.height / 2 - 300 } })
await p.screenshot({ path: 'studio/public/plot-photo.jpg', quality: 90, clip: { x: r.x, y: r.y, width: 840, height: 600 } })
await b.close()
