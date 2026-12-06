import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { gsap, ScrollTrigger, useGSAP } from '../lib/gsap'

/* ---------------------------------------------------------------------------------------------
 * "One plot, three grids": the hero's sample plot, cropped, with each source's real grid size on top, and a count of
 * how many of its cells fall inside the plot. The corners can be dragged (desktop); with no 100 m EGMS point inside
 * the plot, ground movement reads "Unknown", the backend's real rule (AGENTS.md section 11.1).
 * Grid sizes are roughly to scale: the sample field is assumed to be about 80 m wide (0.42 m per image pixel).
 * The reveal is CSS keyframes started by one class (styles.css, "Data tiles"), not one GSAP tween per cell.
 * ------------------------------------------------------------------------------------------- */
type Pt = [number, number]
const PLOT: Pt[] = [
  [1888, 705],
  [2075, 740],
  [1445, 1330],
  [1262, 1312],
]
const VX = 1180
const VY = 640
const VW = 980
const VH = 735
const M_PER_PX = 0.42

const inside = (poly: Pt[], [x, y]: Pt) => {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

type Cell = { x: number; y: number; s: number; cx: number; cy: number }
function gridFor(metres: number) {
  const s = metres / M_PER_PX
  const cells: Cell[] = []
  const xs: number[] = []
  const ys: number[] = []
  for (let x = VX; x < VX + VW; x += s) xs.push(x)
  for (let y = VY; y < VY + VH; y += s) ys.push(y)
  for (const x of xs) for (const y of ys) cells.push({ x, y, s, cx: x + s / 2, cy: y + s / 2 })
  return { s, cells, xs: xs.slice(1), ys: ys.slice(1) }
}
const RADAR = gridFor(20)
const DEM = gridFor(30)
const GROUND = gridFor(100)
const count = (poly: Pt[], g: { cells: Cell[] }) => g.cells.filter((c) => inside(poly, [c.cx, c.cy])).length

const ms = (n: number) => `${Math.round(n)}ms`

/*
 * Reveals are masks with ONE moving rectangle each (a soft-edged wipe), not one animation per cell or line:
 * hundreds of separately animated SVG shapes made scrolling stutter on slower laptops.
 */
const EDGE = 260 // soft edge of a wipe, in image pixels
type WipeProps = { id: string; dir: 'right' | 'up'; delay: number; duration: number; ease?: string }
function Wipe({ id, dir, delay, duration, ease = 'var(--ease-out-quart)' }: WipeProps) {
  const right = dir === 'right'
  const w = right ? VW + EDGE * 2 : VW
  const h = right ? VH : VH + EDGE * 2
  const from = right ? `translateX(${-(VW + EDGE * 2)}px)` : `translateY(${VH + EDGE * 2}px)`
  return (
    <defs>
      <linearGradient id={`${id}-g`} x1="0" y1="0" x2={right ? 1 : 0} y2={right ? 0 : 1}>
        {right ? (
          <>
            <stop offset={1 - EDGE / w} stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </>
        ) : (
          <>
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset={EDGE / h} stopColor="#fff" />
          </>
        )}
      </linearGradient>
      <mask id={id} maskUnits="userSpaceOnUse" x={VX - 10} y={VY - 10} width={VW + 20} height={VH + 20}>
        <rect
          className="dt-wipe"
          x={right ? VX - EDGE : VX}
          y={right ? VY : VY - EDGE}
          width={w}
          height={h}
          fill={`url(#${id}-g)`}
          style={{ '--from': from, '--d': ms(delay), '--dur': ms(duration), '--ease': ease } as CSSProperties}
        />
      </mask>
    </defs>
  )
}

/* Elevation: 30 m height shading over the whole crop, filling in as a wave, low ground first */
function DemLayer() {
  return (
    <>
      <Wipe id="dt-dem-cells" dir="up" delay={300} duration={1500} ease="cubic-bezier(0.33, 0, 0.2, 1)" />
      <g mask="url(#dt-dem-cells)">
        {DEM.cells.map((c, i) => {
          const t = Math.min(1, Math.max(0, ((c.cy - VY) / VH) * 0.8 + ((c.cx - VX) / VW) * 0.2))
          return (
            <rect
              key={i}
              x={c.x}
              y={c.y}
              width={c.s}
              height={c.s}
              fill={t > 0.5 ? 'var(--color-forest-deep)' : 'var(--color-lime)'}
              fillOpacity={0.05 + Math.abs(t - 0.5) * 0.6}
            />
          )
        })}
      </g>
    </>
  )
}

/* Radar: a sweep passes over the field and the plot's 20 m pixels fill in behind it; the wet ones in river blue */
const SWEEP_START = 650
const SWEEP = 1250
const SWEEP_EASE = 'cubic-bezier(0.45, 0, 0.25, 1)'
function RadarLayer({ plot }: { plot: Pt[] }) {
  return (
    <>
      <defs>
        <linearGradient id="dt-sweep-grad" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#c5f54a" stopOpacity="0" />
          <stop offset="0.85" stopColor="#c5f54a" stopOpacity="0.28" />
          <stop offset="1" stopColor="#c5f54a" stopOpacity="0.85" />
        </linearGradient>
      </defs>
      <Wipe id="dt-radar-cells" dir="right" delay={SWEEP_START} duration={SWEEP} ease={SWEEP_EASE} />
      <g mask="url(#dt-radar-cells)">
        {RADAR.cells.map((c, i) => {
          if (!inside(plot, [c.cx, c.cy])) return null
          const wet = c.cy > 1150 && c.cx < 1560
          return (
            <rect
              key={i}
              x={c.x + 2}
              y={c.y + 2}
              width={c.s - 4}
              height={c.s - 4}
              fill={wet ? 'var(--color-water-deep)' : 'var(--color-lime)'}
              fillOpacity={wet ? 0.8 : 0.26}
            />
          )
        })}
      </g>
      <rect className="dt-sweep" x={VX - 160} y={VY} width={160} height={VH} fill="url(#dt-sweep-grad)" style={{ '--d': ms(SWEEP_START) } as CSSProperties} />
    </>
  )
}

/* Ground motion: the 100 m EGMS grid, one measuring point per cell; points inside the plot "measure" with a lime ping */
function GroundLayer({ plot, dragged }: { plot: Pt[]; dragged: boolean }) {
  const on = GROUND.cells.map((c) => inside(plot, [c.cx, c.cy]))
  return (
    <>
      <Wipe id="dt-ground-lines" dir="right" delay={0} duration={900} />
      <g stroke="rgba(255,255,255,0.45)" strokeWidth={2} mask="url(#dt-ground-lines)">
        {GROUND.xs.map((x, i) => (
          <line key={`x${i}`} x1={x} y1={VY} x2={x} y2={VY + VH} />
        ))}
        {GROUND.ys.map((y, i) => (
          <line key={`y${i}`} x1={VX} y1={y} x2={VX + VW} y2={y} />
        ))}
      </g>
      {/* Pings mount when a point enters the plot, so a dragged corner that catches a point makes it ping */}
      {GROUND.cells.map((c, i) =>
        on[i] ? (
          <circle key={i} className="dt-ping" cx={c.cx} cy={c.cy} r={13} fill="none" stroke="var(--color-lime)" strokeWidth={4} style={{ '--d': ms(dragged ? 0 : 900 + i * 45) } as CSSProperties} />
        ) : null,
      )}
      {GROUND.cells.map((c, i) => (
        <circle
          key={i}
          className="dt-dot"
          cx={c.cx}
          cy={c.cy}
          r={on[i] ? 13 : 9}
          fill={on[i] ? 'var(--color-lime)' : 'none'}
          stroke={on[i] ? 'var(--color-forest-deep)' : 'rgba(255,255,255,0.7)'}
          strokeWidth={4}
          style={{ '--d': ms(500 + i * 45) } as CSSProperties}
        />
      ))}
    </>
  )
}

/** "54" rolls into place like a counter: each digit spins at least one full turn */
function Reel({ value, delay }: { value: number; delay: number }) {
  const digits = String(value).split('')
  return (
    <span className="inline-flex" aria-hidden="true">
      {digits.map((d, i) => (
        // The invisible final digit sets the slot's width
        <span key={i} className="dt-reel relative inline-block h-[1em] overflow-hidden leading-none">
          <span className="invisible">{d}</span>
          <span
            className="dt-reel-strip absolute -inset-x-[0.3em] top-0 flex flex-col text-center"
            style={{ '--to': 10 + Number(d), '--d': ms(delay + i * 70) } as CSSProperties}
          >
            {Array.from({ length: 20 }, (_, n) => (
              <span key={n} className="block h-[1em]">
                {n % 10}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  )
}

export function DataSection() {
  const root = useRef<HTMLElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [plot, setPlot] = useState(PLOT)
  const [dragged, setDragged] = useState(false)

  useGSAP(
    () => {
      gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
        const panel = root.current!.querySelector<HTMLElement>('.dt-panel')!
        panel.classList.add('dt-anim')
        const st = ScrollTrigger.create({ trigger: panel, start: 'top 70%', once: true, onEnter: () => panel.classList.add('is-in') })
        return () => {
          st.kill()
          panel.classList.remove('dt-anim', 'is-in')
        }
      })
    },
    { scope: root },
  )

  const move = (i: number) => (e: PointerEvent<SVGGElement>) => {
    const ctm = svg.current?.getScreenCTM()
    if (!ctm || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    const at: Pt = [Math.min(VX + VW - 20, Math.max(VX + 20, p.x)), Math.min(VY + VH - 20, Math.max(VY + 20, p.y))]
    setPlot((q) => q.map((c, j) => (j === i ? at : c)))
    setDragged(true)
  }

  const ground = count(plot, GROUND)
  const key = [
    {
      n: count(plot, RADAR),
      unit: 'radar pixels',
      name: 'Sentinel-1 radar',
      kind: 'flood history',
      use: 'Sees through cloud, day or night. The Copernicus flood maps made from it show where water stood.',
      swatch: <rect x={2} y={2} width={12} height={12} rx={1.5} fill="var(--color-lime)" stroke="var(--color-forest)" strokeOpacity={0.35} />,
    },
    {
      n: count(plot, DEM),
      unit: 'height cells',
      name: 'Copernicus DEM',
      kind: 'height above the nearest stream',
      use: 'Terrain height every 30 m, compared with the nearest stream or drainage channel.',
      swatch: <rect x={2} y={2} width={12} height={12} rx={1.5} fill="url(#dt-key-dem)" />,
    },
    {
      n: ground,
      unknown: !ground,
      unit: 'ground points',
      name: 'EGMS',
      kind: 'ground movement',
      use: ground
        ? 'How many millimetres a year the ground rises or sinks, one point every 100 m.'
        : 'No ground point lands inside the plot, so a report would say Unknown here.',
      swatch: ground ? (
        <circle cx={8} cy={8} r={5.5} fill="var(--color-lime)" stroke="var(--color-forest-deep)" strokeWidth={2} />
      ) : (
        <circle cx={8} cy={8} r={5} fill="none" stroke="var(--color-ink-mute)" strokeWidth={2} />
      ),
    },
  ]

  return (
    <section id="data" ref={root} aria-labelledby="data-title" className="px-3 sm:px-4 lg:px-6">
      <div className="rounded-(--radius-frame) bg-cream-soft px-5 py-20 sm:px-8 sm:py-24 lg:px-12 lg:py-12">
        <div className="dt-panel mx-auto grid max-w-[1240px] gap-y-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-center lg:gap-x-16 lg:gap-y-5">
          <div className="flex flex-col">
            <h2 id="data-title" className="text-[clamp(2.5rem,min(5.4vw,8.5svh),4.75rem)] leading-[1.02] text-forest">
              <span className="lg:block">Built on open </span>
              <span className="lg:block">European </span>
              <span className="lg:block">satellite data</span>
            </h2>
            <p className="mt-6 max-w-[27rem] text-lg leading-relaxed text-ink-soft">
              Every answer comes from Copernicus, the EU's Earth observation programme, and covers all of Romania. The key
              below counts each source's squares inside the plot.
            </p>
          </div>

          {/* Photo beside the text, the map key across the full width under both (a map sheet's legend band), so the
              whole section fits one desktop screen; the photo shrinks on short screens. .dt-panel (the grid) starts the
              reveal and the counters together */}
          <>
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-forest-deep lg:max-w-[calc((100svh-25rem)*4/3)] lg:justify-self-end">
              {/* data-plot.webp is exactly the viewBox below, cut from hero-fields.webp (CREDITS.md). A plain <img>
                  decodes off the main thread; the full photo inside an SVG <image> blocked the page three times. */}
              <img
                src="/images/data-plot.webp"
                alt=""
                width={800}
                height={600}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full object-cover"
              />
              <svg ref={svg} viewBox={`${VX} ${VY} ${VW} ${VH}`} className="absolute inset-0 size-full" aria-hidden="true">
                <rect x={VX} y={VY} width={VW} height={VH} fill="var(--color-forest-deep)" opacity={0.25} />
                <DemLayer />
                <RadarLayer plot={plot} />
                <GroundLayer plot={plot} dragged={dragged} />
                <polygon points={plot.join(' ')} fill="none" stroke="var(--color-lime)" strokeWidth={6} strokeLinejoin="round" />
                {plot.map(([x, y], i) => (
                  <g
                    key={i}
                    className="cursor-grab touch-none active:cursor-grabbing max-lg:hidden"
                    onPointerDown={(e) => {
                      e.preventDefault() // no text selection while dragging
                      e.currentTarget.setPointerCapture(e.pointerId)
                    }}
                    onPointerMove={move(i)}
                  >
                    <rect x={x - 30} y={y - 30} width={60} height={60} fill="transparent" />
                    <rect x={x - 11} y={y - 11} width={22} height={22} rx={3} fill="var(--color-paper)" stroke="var(--color-forest-deep)" strokeWidth={3} />
                  </g>
                ))}
              </svg>
              <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-paper/90 px-3 py-1 text-[0.8125rem] text-forest">
                Sample plot<span className="max-lg:hidden"> · drag a corner</span>
              </p>
            </div>

            <svg width="0" height="0" className="absolute" aria-hidden="true">
              <linearGradient id="dt-key-dem" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--color-lime)" />
                <stop offset="1" stopColor="var(--color-forest-deep)" />
              </linearGradient>
            </svg>
            <ul className="grid divide-forest/12 overflow-hidden rounded-xl bg-paper max-sm:divide-y sm:grid-cols-3 sm:divide-x lg:col-span-2">
              {key.map(({ n, unknown, unit, name, kind, use, swatch }, i) => (
                <li key={name} className="px-5 py-5">
                  <p className="flex items-center gap-2.5">
                    <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true">
                      {swatch}
                    </svg>
                    <span className="tabular font-display text-[2rem] leading-none text-forest">
                      {unknown ? (
                        'Unknown'
                      ) : (
                        <>
                          <span className="sr-only">{n}</span>
                          {dragged ? <span aria-hidden="true">{n}</span> : <Reel value={n} delay={250 + i * 120} />}
                        </>
                      )}
                    </span>
                    {!unknown && <span className="text-[0.875rem] text-ink-mute">{unit}</span>}
                  </p>
                  <h3 className="mt-3 font-sans text-[0.9375rem] font-medium text-forest">
                    {name}
                    <span className="block font-normal text-ink-mute first-letter:uppercase">{kind}</span>
                  </h3>
                  <p className="mt-1 text-[0.875rem] leading-relaxed text-ink-soft">{use}</p>
                </li>
              ))}
            </ul>
            {/* A survey line on each side, like a note at the foot of a map sheet */}
            <p className="flex items-center gap-4 text-[0.9375rem] leading-relaxed text-ink-soft lg:col-span-2">
              <span className="dots-x min-w-8 flex-1 text-forest/35" aria-hidden="true" />
              <span className="text-center lg:whitespace-nowrap">
                What it is not: a replacement for a geotechnical study or a land survey. Use it to decide which plots deserve
                one.
              </span>
              <span className="dots-x min-w-8 flex-1 text-forest/35" aria-hidden="true" />
            </p>
          </>
        </div>
      </div>
    </section>
  )
}
