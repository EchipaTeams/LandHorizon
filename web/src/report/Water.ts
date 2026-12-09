import { gsap } from 'gsap'
import { MercatorCoordinate, type Map as MapLibre } from 'maplibre-gl'
import type { FloodMap, Polygon } from '../api/display'

/** The flood map's water, drawn as SVG over the map (not a map layer): blue with light ripples drifting across it, a pale
 *  shoreline, and a new flood date spreading out from its middle while the last one drains away (GSAP).
 *  Cheap on purpose: the shapes are built once per flood map in Mercator units and follow the map through one transform
 *  matrix on every move; the ripples are one 256 px tile made once, moved at 20 fps over the plot's box only, and only
 *  while the flood map is open. Reduced motion: still water, dates switch at once. Not in the PDF (the map photo is the
 *  canvas only). */

const K = 1e7 // Mercator units to path units: a 10 m pixel is ~3.5 units at Galați, a 100 ha plot ~350

/** A seamless tile of thin bright lines where two wobbly waves cancel out: caustics, the light on shallow water */
function ripples() {
  const n = 256
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d')!
  const img = g.createImageData(n, n)
  const T = (2 * Math.PI) / n // whole cycles per tile in x and y, so the tile repeats without a seam
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = Math.sin(T * (2 * x + y) + 1.3 * Math.sin(T * 3 * y))
      const b = Math.sin(T * (x - 3 * y) + 1.1 * Math.sin(T * 2 * x))
      const light = Math.max(0, 1 - Math.abs(a + b) / 0.4) ** 3 // thin, soft lines
      const i = (y * n + x) * 4
      img.data.set([234, 244, 251, Math.round(light * 95)], i)
    }
  g.putImageData(img, 0, 0)
  return c.toDataURL()
}

type Day = { d: string; cx: number; cy: number; r: number }

export function createWater(m: MapLibre, svg: SVGSVGElement) {
  svg.innerHTML = `
    <defs>
      <pattern id="lh-ripple" patternUnits="userSpaceOnUse" width="256" height="256"><image href="${ripples()}" width="256" height="256"/></pattern>
      <linearGradient id="lh-deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f93c6"/><stop offset="1" stop-color="#2c6693"/></linearGradient>
      ${[0, 1].map((i) => `
      <clipPath id="lh-wet-${i}" clipPathUnits="userSpaceOnUse"><path data-move clip-rule="evenodd"/></clipPath>
      <clipPath id="lh-spread-${i}" clipPathUnits="userSpaceOnUse"><circle data-move r="0"/></clipPath>`).join('')}
    </defs>
    ${[0, 1].map((i) => `
    <g data-day="${i}" clip-path="url(#lh-spread-${i})">
      <g clip-path="url(#lh-wet-${i})"><rect data-box fill="url(#lh-deep)" opacity="0.9"/><g data-drift><rect data-box data-ripple fill="url(#lh-ripple)"/></g></g>
      <path data-move data-shore fill="none" stroke="#e6f0f7" stroke-opacity="0.8" stroke-width="1.25" vector-effect="non-scaling-stroke"/>
    </g>`).join('')}
    <path data-move data-outline fill="none" stroke="#c5f54a" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`
  const q = <T extends Element>(s: string) => [...svg.querySelectorAll<T>(s)]
  const moving = q<SVGGraphicsElement>('[data-move]')
  const boxes = q<SVGRectElement>('[data-box]')
  const groups = q<SVGGElement>('[data-day]')
  const wet = [0, 1].map((i) => svg.querySelector<SVGPathElement>(`#lh-wet-${i} path`)!)
  const spread = [0, 1].map((i) => svg.querySelector<SVGCircleElement>(`#lh-spread-${i} circle`)!)
  const shore = q<SVGPathElement>('[data-shore]')
  const outline = svg.querySelector<SVGPathElement>('[data-outline]')!
  const drifts = q<SVGGElement>('[data-drift]')
  const still = () => !matchMedia('(prefers-reduced-motion: no-preference)').matches

  let o = new MercatorCoordinate(0, 0)
  let o0: [number, number] = [0, 0]
  let days: Day[] = []
  let box = [0, 0, 0, 0] // the plot and all its water, in path units
  let front = 0
  let shown = -1
  let raf = 0

  const pt = ([lon, lat]: number[]) => {
    const c = MercatorCoordinate.fromLngLat([lon, lat])
    return [(c.x - o.x) * K, (c.y - o.y) * K]
  }
  /** Polygons (rings of [lon, lat]) as one path, and their box */
  function path(polys: number[][][][]) {
    const b = [Infinity, Infinity, -Infinity, -Infinity]
    const d = polys
      .map((rings) =>
        rings
          .map((ring) => 'M' + ring.map((p) => {
            const [x, y] = pt(p)
            b[0] = Math.min(b[0], x)
            b[1] = Math.min(b[1], y)
            b[2] = Math.max(b[2], x)
            b[3] = Math.max(b[3], y)
            return `${x.toFixed(2)} ${y.toFixed(2)}`
          }).join('L') + 'Z')
          .join(''),
      )
      .join('')
    return { d, b }
  }

  /** Follows the map: one matrix from path units to screen pixels (pan, zoom and rotation), and the ripple boxes */
  function place() {
    const p0 = m.project(o0)
    const p1 = m.project(new MercatorCoordinate(o.x + 100 / K, o.y).toLngLat())
    const a = (p1.x - p0.x) / 100
    const b = (p1.y - p0.y) / 100
    const M = `matrix(${a} ${b} ${-b} ${a} ${p0.x} ${p0.y})`
    for (const el of moving) el.setAttribute('transform', M)
    // Screen box of the water's box (+ a margin): the ripples are painted there only
    const xs = [box[0], box[2]].flatMap((x) => [box[1], box[3]].map((y) => p0.x + a * x - b * y))
    const ys = [box[0], box[2]].flatMap((x) => [box[1], box[3]].map((y) => p0.y + b * x + a * y))
    const [x, y] = [Math.min(...xs) - 8, Math.min(...ys) - 8]
    for (const r of boxes) {
      // The ripple boxes start a tile earlier: they drift by up to a tile (drift()), so they must stay covered
      const t = r.hasAttribute('data-ripple') ? 256 : 0
      r.setAttribute('x', `${x - t}`)
      r.setAttribute('y', `${y - t}`)
      r.setAttribute('width', `${Math.max(...xs) - x + 8 + t}`)
      r.setAttribute('height', `${Math.max(...ys) - y + 8 + t}`)
    }
  }

  function drift() {
    let last = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (now - last < 50) return // 20 fps is plenty for slow ripples, and a third of the work
      last = now
      const s = (now - t0) / 1000
      // Moves the box that holds the ripples, not the pattern: a changed pattern is rebuilt on every frame
      const tr = `translate(${(s * 7) % 256} ${(s * 3 + Math.sin(s * 0.5) * 5 + 256) % 256})`
      for (const g of drifts) g.setAttribute('transform', tr)
    }
    raf = requestAnimationFrame(tick)
  }

  /** Shows one flood date: it spreads out from its middle while the one before drains away */
  function day(i: number) {
    if (i === shown || !days[i]) return
    const next = shown === -1 ? front : 1 - front
    const f = days[i]
    wet[next].setAttribute('d', f.d)
    shore[next].setAttribute('d', f.d)
    spread[next].setAttribute('cx', `${f.cx}`)
    spread[next].setAttribute('cy', `${f.cy}`)
    svg.insertBefore(groups[next], outline) // the new water on top
    gsap.killTweensOf(spread)
    if (still()) {
      spread[next].setAttribute('r', `${f.r}`)
      if (next !== front) spread[front].setAttribute('r', '0')
    } else {
      gsap.fromTo(spread[next], { attr: { r: 0 } }, { attr: { r: f.r }, duration: 1.1, ease: 'power2.out' })
      if (next !== front) gsap.to(spread[front], { attr: { r: 0 }, duration: 0.8, ease: 'power2.in' })
    }
    front = next
    shown = i
  }

  function clear() {
    gsap.killTweensOf(spread)
    cancelAnimationFrame(raf)
    m.off('move', place)
    svg.style.display = 'none'
    shown = -1
  }

  return {
    show(fm: FloodMap, plot: Polygon) {
      clear()
      o0 = plot.coordinates[0][0] as [number, number]
      o = MercatorCoordinate.fromLngLat(o0)
      const all = [path([plot.coordinates as number[][][]])]
      outline.setAttribute('d', all[0].d)
      days = fm.floods.features.map((f) => {
        const { d, b } = path(f.geometry.coordinates as number[][][][])
        all.push({ d, b })
        return { d, cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, r: Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + 2 }
      })
      box = [Math.min(...all.map((p) => p.b[0])), Math.min(...all.map((p) => p.b[1])), Math.max(...all.map((p) => p.b[2])), Math.max(...all.map((p) => p.b[3]))]
      for (const c of spread) c.setAttribute('r', '0')
      svg.style.display = ''
      place()
      m.on('move', place)
      if (!still()) drift()
      day(0) // the oldest date first
    },
    day,
    clear,
  }
}
