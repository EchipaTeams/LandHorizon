// The live part of the LandHorizon demo, as one real-time take (the edit in studio/ adds the OLX scene, the camera and the cuts).
// "Inspect in LandHorizon" opens the Smârdan plot's report link -> report tour (flood map, ground, likely) -> Back to home ->
// home tour -> Get report -> look around -> never-flooded-1 -> its report.
// Cursor: curved, minimum-jerk moves timed by distance, a short dwell before each click. Map: one eased zoom or drag, never
// wheel steps. Writes take/raw.webm + take/events.json:
//   seg {on|off}: the parts of the take the edit keeps (off..on gaps are page loads it cuts)
//   cam {x,y,z,dur}: where the edit's camera should frame, in page px (z 1 = the whole window)
//   click/key/scroll/drag/zoom/pop: for the sound effects
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const OUT = path.resolve('take')
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
const SITE = 'https://landhorizon.eu'
const DSF = 1 // Playwright records the page at its CSS size whatever the device pixels (it pads a bigger frame with grey)
// Smârdan (pre-scan square 5ha-158-133): water on 96% of the seen part, 15 dates; ground sinking 3.0 mm/yr
const P1 = [[27.8888234, 45.5243059], [27.8917427, 45.5242831], [27.8917751, 45.5263351], [27.8888557, 45.5263579], [27.8888234, 45.5243059]]
const P2 = { sw: [27.938987, 45.48929], ne: [27.941013, 45.49071], zoom: 16.6 } // never-flooded-1
const mid2 = [(P2.sw[0] + P2.ne[0]) / 2, (P2.sw[1] + P2.ne[1]) / 2]
const START_CURSOR = { x: 1046, y: 598 } // where the OLX scene's "Inspect in LandHorizon" leaves the pointer (studio/src/olx.tsx)

const INIT = () => {
  if (window.top !== window) return
  const css = `
    #__cur { position: fixed; inset: auto; left: 0; top: 0; margin: 0; padding: 0; border: 0; background: transparent;
             overflow: visible; pointer-events: none; width: 48px; height: 48px; will-change: transform; }
    #__cur .press { transform-origin: 6px 4px; transition: transform .12s cubic-bezier(.3,.7,.4,1); }
    #__cur.down .press { transform: scale(.84); }
    #__cur .ring { position: absolute; left: 6px; top: 4px; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
                   border: 2px solid rgb(197 245 74 / .95); opacity: 0; transform: scale(.3); }
    #__cur .ring.go { animation: __ring .5s cubic-bezier(.2,.7,.3,1) forwards; }
    @keyframes __ring { 0% { opacity: .9; transform: scale(.3) } 100% { opacity: 0; transform: scale(1.3) } }`
  const ARROW = `<svg width="48" height="48" viewBox="0 0 24 24" style="overflow:visible;display:block">
      <defs><filter id="__mb" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur id="__mbg" stdDeviation="0 0"/></filter></defs>
      <g class="press"><g filter="url(#__mb)">
        <path d="M3 2 L3 19.6 L7.7 15.4 L10.7 22.1 L13.7 20.8 L10.8 14.3 L17.1 14.3 Z" fill="#15120f" stroke="#f4efe6" stroke-width="1.35" stroke-linejoin="round"
              style="filter: drop-shadow(0 2px 3px rgb(0 0 0 / .45))"/>
      </g></g></svg><div class="ring"></div>`
  let el, blur, x, y, side = 1
  const place = () => { el.style.transform = `translate(${x - 6}px, ${y - 4}px)` }
  function mount() {
    if (document.getElementById('__cur')) return
    const st = document.createElement('style'); st.textContent = css; document.head.append(st)
    el = document.createElement('div'); el.id = '__cur'; el.popover = 'manual'; el.innerHTML = ARROW
    document.body.append(el); el.showPopover()
    blur = el.querySelector('#__mbg')
    const p = window.__CURPOS ?? { x: 960, y: 540 }
    x = p.x; y = p.y; place()
  }
  const minJerk = (t) => t * t * t * (10 - 15 * t + 6 * t * t) // the speed profile of a human reach
  // A move along a gentle arc (alternating sides), minimum-jerk in time; onStep(x, y) lets a drag or a drawing follow it
  const anim = (tx, ty, dur, onStep, arc = 0.08) => new Promise((res) => {
    const sx = x, sy = y, t0 = performance.now(); let px = x, py = y
    const d = Math.hypot(tx - sx, ty - sy); side = -side
    const cx = (sx + tx) / 2 + (-(ty - sy) / (d || 1)) * d * arc * side, cy = (sy + ty) / 2 + ((tx - sx) / (d || 1)) * d * arc * side
    const f = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = minJerk(t), u = 1 - e
      x = u * u * sx + 2 * u * e * cx + e * e * tx; y = u * u * sy + 2 * u * e * cy + e * e * ty
      const vx = Math.abs(x - px), vy = Math.abs(y - py); px = x; py = y
      blur.setAttribute('stdDeviation', `${Math.min(1.6, vx * 0.04).toFixed(2)} ${Math.min(1.6, vy * 0.04).toFixed(2)}`)
      place(); onStep?.(x, y)
      if (t < 1) requestAnimationFrame(f); else { blur.setAttribute('stdDeviation', '0 0'); res() }
    }
    requestAnimationFrame(f)
  })
  window.__cur = {
    ready: () => !!el,
    pos: () => ({ x, y }),
    move: (tx, ty, dur) => anim(tx, ty, dur),
    press(down) {
      el.classList.toggle('down', down)
      if (down) { const r = el.querySelector('.ring'); r.classList.remove('go'); void r.offsetWidth; r.classList.add('go') }
    },
    // drag the map: its own pan handler gets mousedown, mousemove along the path, mouseup
    async drag(tx, ty, dur) {
      const c = window.__map.getCanvas()
      const ev = (type, X, Y) => c.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: X, clientY: Y, button: 0, buttons: type === 'mouseup' ? 0 : 1, view: window }))
      this.press(true); ev('mousedown', x, y)
      await anim(tx, ty, dur, (X, Y) => ev('mousemove', X, Y), 0.03)
      ev('mouseup', x, y); this.press(false)
    },
    // the pointer over the map while drawing: the drawing tool's preview follows
    hover: (tx, ty, dur) => {
      const c = window.__map.getCanvas()
      return anim(tx, ty, dur, (X, Y) => {
        c.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: X, clientY: Y, pointerType: 'mouse', isPrimary: true, view: window }))
        c.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: X, clientY: Y, view: window }))
      }, 0.02)
    },
  }
  // smooth page scroll, minimum-jerk
  window.__scroll = (to, dur) => new Promise((res) => {
    const from = scrollY, t0 = performance.now()
    const f = (now) => { const t = Math.min(1, (now - t0) / dur); scrollTo(0, from + (to - from) * minJerk(t)); t < 1 ? requestAnimationFrame(f) : res() }
    requestAnimationFrame(f)
  })
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount)
}

// ---------- context ----------
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] })
const ctx = await browser.newContext({
  viewport: { width: 1920, height: 1080 }, deviceScaleFactor: DSF, locale: 'en-GB',
  recordVideo: { dir: OUT, size: { width: 1920 * DSF, height: 1080 * DSF } },
})
await ctx.addInitScript(INIT)
{ // warm the site's code and fonts in a throwaway tab
  const warm = await ctx.newPage()
  await warm.goto(SITE + '/', { waitUntil: 'networkidle' })
  await warm.goto(SITE + '/report', { waitUntil: 'networkidle' })
  await warm.close()
}
const page = await ctx.newPage()
const V0 = performance.now()

// ---------- helpers ----------
const now = () => (performance.now() - V0) / 1000
const events = []
const mark = (type, extra = {}) => events.push({ t: +now().toFixed(3), type, ...extra })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const hold = (s) => sleep(s * 1000)
let T0 = 0
const log = (label) => console.log(`${(now() - T0).toFixed(2).padStart(6)}s  ${label}`)

let cur = { ...START_CURSOR }
// a new page starts its drawn cursor where the last one left it
const carryCursor = () => page.evaluate((p) => sessionStorage.setItem('__curpos', JSON.stringify(p)), cur)
await ctx.addInitScript((p) => { window.__CURPOS = JSON.parse(sessionStorage.getItem('__curpos') || 'null') ?? p }, START_CURSOR)
async function move(x, y, dur) {
  x = Math.round(x); y = Math.round(y)
  const d = Math.hypot(x - cur.x, y - cur.y)
  dur ??= Math.round(Math.min(1050, Math.max(420, 330 + 135 * Math.log2(1 + d / 50)))) // longer for farther, like a hand
  const anim = page.evaluate(([x, y, d]) => window.__cur.move(x, y, d), [x, y, dur])
  const real = sleep(Math.max(0, dur - 120)).then(() => page.mouse.move(x, y))
  await Promise.all([anim, real])
  cur = { x, y }
}
async function box(loc) {
  await loc.waitFor({ state: 'visible' })
  await loc.scrollIntoViewIfNeeded()
  const b = await loc.boundingBox()
  if (!b) throw new Error('no box for ' + loc)
  return b
}
async function moveTo(loc, { dx = 0.5, dy = 0.5, dur } = {}) {
  const b = await box(loc)
  await move(b.x + b.width * dx, b.y + b.height * dy, dur)
}
async function click(loc, opts = {}) {
  if (loc) await moveTo(loc, opts)
  await sleep(170) // the eye lands on the target before the finger presses
  mark('click')
  await page.evaluate(() => window.__cur.press(true))
  await page.mouse.down()
  await sleep(95)
  await page.mouse.up()
  await page.evaluate(() => window.__cur.press(false)).catch(() => {}) // the click may have left the page
}
// camera: frame a point (page px) at zoom z, arriving over dur seconds; a locator frames a point of its box
async function cam(target, z, dur = 1.1, { dx = 0.5, dy = 0.5 } = {}) {
  let x = 960, y = 540
  if (target?.waitFor) { const b = await box(target); x = b.x + b.width * dx; y = b.y + b.height * dy }
  else if (target) ({ x, y } = target)
  mark('cam', { x: Math.round(x), y: Math.round(y), z, dur })
}
const segOff = () => mark('seg', { on: false })
const segOn = () => mark('seg', { on: true })

// map helpers
const grabMap = () => page.waitForFunction(() => {
  let el = document.querySelector('.maplibregl-map')
  for (let up = 0; el && up < 6; up++, el = el.parentElement) {
    const k = Object.keys(el).find((k) => k.startsWith('__reactFiber$'))
    for (let f = k && el[k]; f; f = f.return)
      for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) {
        const v = h.memoizedState?.current
        if (v && typeof v.project === 'function' && typeof v.getZoom === 'function') return !!(window.__map = v)
      }
  }
  return false
})
const settleMap = () => page.evaluate(async () => {
  const m = window.__map
  if (m.isMoving()) await new Promise((r) => m.once('moveend', r))
  for (let t = 0; t < 8 && !m.areTilesLoaded(); t++) await new Promise((r) => setTimeout(r, 50))
})
const px = (ll) => page.evaluate((ll) => {
  const m = window.__map, r = m.getCanvas().getBoundingClientRect(), p = m.project(ll)
  return { x: r.left + p.x, y: r.top + p.y, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
}, ll)
// one eased zoom with the spot under the pointer held still (a trackpad pinch, not wheel steps)
async function zoomTo(ll, z, dur) {
  const p = await px(ll)
  await move(p.x, p.y)
  await sleep(150)
  mark('zoom', { dur })
  await page.evaluate(([ll, z, dur]) => new Promise((r) => {
    const m = window.__map
    m.once('moveend', r)
    m.easeTo({ zoom: z, around: ll, duration: dur, easing: (t) => t * t * t * (10 - 15 * t + 6 * t * t) })
  }), [ll, z, dur])
  await settleMap()
}
async function dragMap(fromLL, toX, toY, dur) {
  const p = await px(fromLL)
  await move(p.x, p.y)
  await sleep(120)
  mark('drag', { dur })
  await page.evaluate(([x, y, d]) => window.__cur.drag(x, y, d), [toX, toY, dur])
  cur = { x: Math.round(toX), y: Math.round(toY) }
  await page.mouse.move(cur.x, cur.y)
  await settleMap()
}
async function settled(loc) { // until an element stops sliding in
  let prev = null
  for (let i = 0; i < 40; i++) {
    const b = await loc.boundingBox()
    if (b && prev && Math.abs(b.x - prev.x) < 0.5 && Math.abs(b.y - prev.y) < 0.5) return
    prev = b; await sleep(40)
  }
}
const tab = (name) => page.locator('button').filter({ hasText: new RegExp(`^${name}$`) })
const report = () => page.getByRole('heading', { name: 'What the satellites saw' })
const noMock = async () => { if (await page.locator('text=MOCK DATA').count()) throw new Error('MOCK label on screen') }
// the flood calendar's coloured cells (small bluish squares in the panel), in reading order
const floodCells = () => page.evaluate(() => [...document.querySelectorAll('body *')].flatMap((el) => {
  const c = getComputedStyle(el).backgroundColor.match(/\d+/g)?.map(Number), r = el.getBoundingClientRect()
  return c && c[2] > c[0] + 70 && r.left > 1400 && r.width > 15 && r.width < 50 && r.height > 15 && r.height < 50
    ? [{ x: r.left + r.width / 2, y: r.top + r.height / 2 }] : []
}))
// tiles along a route, cached in this page (tile URLs carry the page's session) while the edit cuts the time away
async function warmTiles(views) {
  const home = await page.evaluate(() => {
    const tm = window.__map.style.tileManagers.imagery
    tm._maxTileCacheSize = 1500; tm._maxTileCacheZoomLevels = 20; tm._outOfViewCache?.setMaxSize?.(1500)
    return { center: window.__map.getCenter().toArray(), zoom: window.__map.getZoom() }
  })
  for (const [c, z] of views)
    await page.evaluate(([c, z]) => new Promise((r) => { const m = window.__map; m.jumpTo({ center: c, zoom: z }); m.once('idle', r); setTimeout(r, 6000) }), [c, z])
  await page.evaluate((h) => new Promise((r) => { const m = window.__map; m.jumpTo(h); m.once('idle', r); setTimeout(r, 6000) }), home)
}

const H = { // holds (s): the pacing knobs
  water: 1.6, cells: 1.2, mapWater: 1.0, player: 4.5, ground: 2.4, likely: 2.0, homeHero: 1.4, homeStop: 1.15,
  arrive: 0.8, noWater: 1.6, ground2: 1.5, likely2: 1.6, caveat: 1.8, end: 2.0,
}

let failed = null
try {
  // ===== "Inspect in LandHorizon" opens the plot's report =====
  await page.goto('about:blank')
  T0 = now()
  segOff()
  await page.goto(`${SITE}/report#plot=${P1.map((c) => c.join(',')).join(';')}`, { waitUntil: 'commit' })
  await page.locator('header').first().waitFor()
  await page.waitForFunction(() => window.__cur?.ready() && document.fonts.status === 'loaded')
  await page.mouse.move(cur.x, cur.y)
  segOn(); cam(null, 1, 0.01) // from here the take is the video: the page as it builds, then "Reading the records…"
  log('report page painted')
  await grabMap()
  await noMock()
  await report().waitFor({ timeout: 30000 })
  mark('pop')
  log('report 1')
  await hold(0.5)

  // ===== the flooded, sinking plot =====
  const water = page.getByText(/^Water seen on \d+% of the/).last()
  await cam(water, 2.0, 1.2, { dx: 0.6, dy: 2.2 })
  await moveTo(water, { dx: 0.85, dy: 0.6 })
  await hold(H.water)
  const cells = await floodCells()
  if (cells.length) {
    const last = cells[cells.length - 1]
    await move(last.x, last.y); await hold(0.5)
    await move(cells[0].x, cells[0].y); await hold(H.cells)
  } else console.log('  (no flood cells found)')
  await click(page.getByRole('button', { name: 'Watch it on the map' }))
  mark('pop')
  await page.getByRole('button', { name: 'Close the flood map' }).waitFor({ timeout: 15000 })
  await cam({ x: 700, y: 560 }, 1.15, 1.3)
  await hold(H.mapWater)
  const play = page.getByRole('button', { name: 'Play every flood date' })
  if (await play.count()) { await click(play); await hold(H.player) } else { console.log('  (no play button)'); await hold(2) }
  log('flood map')
  await click(page.getByRole('button', { name: 'Close the flood map' }))
  await hold(0.4)
  await cam(tab('Ground'), 2.0, 1.2, { dy: 5 })
  await click(tab('Ground'))
  await moveTo(page.getByText(/mm a year/).last(), { dx: 1.1, dy: 0.5 })
  await hold(H.ground)
  log('ground')
  await click(tab('Likely'))
  await hold(H.likely)
  log('likely')
  await noMock()

  // ===== home page =====
  await cam(null, 1, 1.0)
  const back = page.getByText('Back to home').first()
  await moveTo(back)
  await carryCursor()
  await click(null)
  segOff()
  await page.waitForURL((u) => !u.pathname.startsWith('/report'))
  await page.getByRole('heading', { name: /Check the plots you/ }).waitFor()
  await page.waitForFunction(() => window.__cur?.ready() && document.fonts.status === 'loaded')
  await sleep(400)
  cur = await page.evaluate(() => window.__cur.pos())
  segOn(); cam(null, 1, 0.01)
  log('home')
  await hold(H.homeHero)
  for (const h of [/A plot can look perfect/, /Four answers in every report/, /Draw your plot/, /Built on open European/, /Check the plot before you sign/]) {
    const y = await page.getByRole('heading', { name: h }).first().evaluate((e) => e.getBoundingClientRect().top + scrollY - 140)
    const dist = Math.round(Math.abs(y - await page.evaluate(() => scrollY))), dur = Math.round(Math.min(2200, 900 + dist / 2.2))
    mark('scroll', { dist, dur })
    await page.evaluate(([y, d]) => window.__scroll(y, d), [y, dur])
    await hold(H.homeStop)
  }
  log('home end')
  const cta = page.locator('section', { has: page.getByRole('heading', { name: /Check the plot before you sign/ }) }).getByRole('link', { name: /Get report/ }).first()
  await moveTo(cta)
  await carryCursor()
  await click(null)
  segOff()
  await page.waitForURL(/\/report/)
  await grabMap()
  await settleMap()
  await page.waitForFunction(() => window.__cur?.ready())
  await warmTiles([12, 13, 14, 15, 16, 16.6, 17].map((z) => [mid2, z]))
  await sleep(300)
  cur = await page.evaluate(() => window.__cur.pos())
  segOn(); cam(null, 1, 0.01)
  log('map again')
  await noMock()

  // ===== look around: the second field =====
  await hold(H.arrive)
  console.log('  arrival zoom', (await page.evaluate(() => window.__map.getZoom())).toFixed(2))
  await zoomTo(mid2, 13.2, 1900) // halfway in on the fields south of Smârdan
  const n0 = await px(mid2)
  await dragMap(mid2, n0.cx, n0.cy, 1000) // bring the field to the middle
  await zoomTo(mid2, P2.zoom, 2200)
  log('zoomed to plot 2')
  const sw = await px(P2.sw), ne = await px(P2.ne)
  await cam({ x: (sw.x + ne.x) / 2 - 150, y: (sw.y + ne.y) / 2 - 60 }, 1.35, 1.2)
  await click(page.getByRole('button', { name: 'Rectangle, circle or freehand' }))
  const rect = page.getByRole('button', { name: 'Draw a rectangle' })
  await settled(rect)
  await click(rect)
  await page.getByText('Click one corner, then the opposite corner.').waitFor({ timeout: 3000 })
  await move(sw.x, sw.y)
  await click(null)
  await page.evaluate(([x, y]) => window.__cur.hover(x, y, 1000), [ne.x, ne.y])
  cur = { x: Math.round(ne.x), y: Math.round(ne.y) }
  await page.mouse.move(cur.x, cur.y)
  await click(null)
  const check = page.getByRole('button', { name: 'Check this plot' })
  await check.last().waitFor({ timeout: 3000 })
  const onMap = page.locator('.maplibregl-map').getByRole('button', { name: 'Check this plot' })
  await click((await onMap.count()) ? onMap : check.last())
  await cam(null, 1, 1.0)
  await report().waitFor({ timeout: 30000 })
  mark('pop')
  log('report 2')

  // ===== the safer plot =====
  const dry = page.getByText('No water seen').last()
  await cam(dry, 2.0, 1.2, { dy: 4 })
  await moveTo(dry, { dx: 0.8 })
  await hold(H.noWater)
  await click(tab('Ground'))
  await hold(H.ground2)
  await click(tab('Likely'))
  await moveTo(page.getByText('Low', { exact: true }).first(), { dy: 0.7 })
  await hold(H.likely2)
  await moveTo(page.getByText(/The plot lies only 0\.1 m above/).last(), { dx: 0.85, dy: 0.6 })
  await hold(H.caveat)
  log('caveat')
  await noMock()
  await cam(null, 1, 1.6)
  await hold(H.end)
  segOff()
  log('end')
} catch (e) {
  failed = e
  console.error('TAKE FAILED:', e.message.split('\n')[0])
  await page.screenshot({ path: path.join(OUT, 'fail.png') }).catch(() => {})
}

const videoPath = await page.video().path()
await ctx.close()
await browser.close()
fs.renameSync(videoPath, path.join(OUT, 'raw.webm'))
fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify({ dsf: DSF, events }, null, 1))
console.log(failed ? 'FAILED (video kept)' : 'done', path.join(OUT, 'raw.webm'))
