import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowsVertical,
  ArrowUpRight,
  Broadcast,
  Check,
  FilePdf,
  Mountains,
  Polygon,
  Stack,
  type Icon,
} from '@phosphor-icons/react'
import Snap from 'lenis/snap'
import { gsap, ScrollTrigger, useGSAP } from '../lib/gsap'
import { getLenis } from '../lib/lenis'
import { ToolRail } from '../report/Toolbar'
import { Button } from './Button'
import { FloodGrid } from './Checks'

const STEPS = [
  {
    icon: Polygon,
    title: 'Outline your plot',
    body: 'Find the land on the map and click around its edges. Any shape works, from a single building lot to a whole solar park site.',
    short: 'Press Draw and click the corners of your land. Any shape works.',
  },
  {
    icon: Stack,
    title: 'We read the records',
    body: 'LandHorizon reads the radar flood records, ground movement and terrain height for exactly that shape.',
    short: 'Radar flood records, ground movement and terrain height, for exactly that shape.',
  },
  {
    icon: FilePdf,
    title: 'Read your summary',
    body: 'Four plain answers with their sources and dates. Save it as a PDF for your partners, bank or design team.',
    short: 'Plain answers with their sources and dates. Save it as a PDF.',
  },
]

/* ---------------------------------------------------------------------------------------------
 * The hero photo (hero-fields.webp, 2400 × 1465) and the same sample plot, drawn in image pixels.
 * ------------------------------------------------------------------------------------------- */
const PHOTO_W = 2400
const PHOTO_H = 1465
const PLOT: [number, number][] = [
  [1888, 705],
  [2075, 740],
  [1445, 1330],
  [1262, 1312],
]
const PLOT_POINTS = PLOT.map((p) => p.join(',')).join(' ')
const PLOT_HA = '2.2 ha' // the polygon's area at the landing's 0.42 m per photo pixel (DataSection M_PER_PX)

/* Data layers, bottom to top. Water keeps the river blue. */
const LAYERS: { lift: number; fill: string; opacity: number; label: string; icon: Icon }[] = [
  { lift: 75, fill: 'var(--color-green-mid)', opacity: 0.55, label: 'Terrain height', icon: Mountains },
  { lift: 150, fill: 'var(--color-on-dark-soft)', opacity: 0.4, label: 'Ground movement', icon: ArrowsVertical },
  { lift: 225, fill: 'var(--color-water-deep)', opacity: 0.55, label: 'Flood records', icon: Broadcast },
]
const LABEL_LINE_START = 1880 // just left of each layer's top-left corner
const LABEL_LINE_END = 1640

const SEGMENTS = PLOT.map((p, i) => Math.hypot(PLOT[(i + 1) % 4][0] - p[0], PLOT[(i + 1) % 4][1] - p[1]))
const PERIMETER = SEGMENTS.reduce((a, b) => a + b, 0)

function DotLine({ x1, y1, x2, y2, className = '' }: { x1: number; y1: number; x2: number; y2: number; className?: string }) {
  return <line className={className} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.8)" strokeWidth={4} strokeLinecap="round" strokeDasharray="0 12" />
}

function LimeDot({ x, y, className = '' }: { x: number; y: number; className?: string }) {
  return (
    <g className={className}>
      <circle cx={x} cy={y} r={16} fill="rgba(197,245,74,0.25)" />
      <circle cx={x} cy={y} r={9} fill="var(--color-lime)" />
    </g>
  )
}

const CURSOR_PATH = 'M0 0 L0 46 L12 34 L22 56 L30 52 L20 31 L36 31 Z'

/* =============================================================================================
 * Phones and reduced motion: three still pictures, one per step.
 * Overlays are laid out on an 820 px design frame and scaled with the frame.
 * ============================================================================================= */
const VX = 1040
const VW = 1300
const VH = 935
const CAM_A = 540
const CAM_B = 420
const DW = 820
const DH = (DW * VH) / VW
const dx = (x: number) => ((x - VX) / VW) * DW
const dy = (y: number, cam: number) => ((y - cam) / VH) * DH
const LINK_FROM: [number, number] = [1900, 900]
const LINK_CORNER: [number, number] = [2010, 900]
const CARD_TOP = 1040
const CARD_LEFT = 1800

function useDesignScale() {
  const ref = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(1)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setK(e.contentRect.width / DW))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return { ref, k }
}

function LayerLabel({ layer }: { layer: (typeof LAYERS)[number] }) {
  const LayerIcon = layer.icon
  return (
    <div className="absolute -translate-x-full -translate-y-1/2 pr-2.5" style={{ left: dx(LABEL_LINE_END), top: dy(PLOT[0][1] - layer.lift, CAM_B) }}>
      <div className="flex items-center gap-2.5 whitespace-nowrap [text-shadow:0_1px_16px_rgba(8,32,25,0.7)]">
        <span className="text-[14px] font-medium text-white">{layer.label}</span>
        <span className="grid size-[30px] place-items-center rounded-full bg-forest text-lime ring-2 ring-cream/90">
          <LayerIcon weight="regular" className="size-4" />
        </span>
      </div>
    </div>
  )
}

function ReadyCard() {
  return (
    <div className="absolute w-[280px]" style={{ left: dx(CARD_LEFT), top: dy(CARD_TOP, CAM_A) }}>
      <div className="rounded-lg bg-paper p-4 shadow-[0_24px_50px_-20px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-lime text-forest-deep">
            <Check weight="bold" className="size-5" />
          </span>
          <span className="leading-tight">
            <span className="block font-display text-[1.25rem] text-forest">Your report is ready</span>
            <span className="text-[0.8125rem] text-ink-mute">Sample plot · just now</span>
          </span>
        </div>
        <span className="mt-3.5 inline-flex h-10 items-center gap-2.5 rounded-lg bg-forest pl-3.5 pr-1.5 text-[0.875rem] font-medium text-on-dark">
          Open report
          <span className="grid size-7 place-items-center rounded-[5px] bg-lime text-forest-deep">
            <ArrowUpRight weight="bold" className="size-3.5" />
          </span>
        </span>
      </div>
    </div>
  )
}

function PlotStill({ state }: { state: 1 | 2 | 3 }) {
  const { ref, k } = useDesignScale()
  const cam = state === 2 ? CAM_B : CAM_A
  const [c0, c1, c2] = PLOT

  return (
    <div ref={ref} className="relative aspect-[1300/935] overflow-hidden rounded-xl bg-forest-deep" aria-hidden="true">
      <svg viewBox={`${VX} ${cam} ${VW} ${VH}`} className="absolute inset-0 size-full">
        <image href="/images/hero-fields.webp" width={PHOTO_W} height={PHOTO_H} />
        <rect width={PHOTO_W} height={PHOTO_H} fill="var(--color-forest-deep)" opacity={state === 2 ? 0.15 : 0} />
        {state === 2 &&
          LAYERS.map((l) => (
            <polygon
              key={l.label}
              points={PLOT_POINTS}
              transform={`translate(0 ${-l.lift})`}
              style={{ fill: l.fill, fillOpacity: l.opacity }}
              stroke="rgba(250,248,242,0.85)"
              strokeWidth={3}
              strokeLinejoin="round"
            />
          ))}
        {state === 2 &&
          LAYERS.map((l) => <DotLine key={l.label} x1={LABEL_LINE_START} y1={PLOT[0][1] - l.lift} x2={LABEL_LINE_END} y2={PLOT[0][1] - l.lift} />)}
        {state === 1 ? (
          <>
            <polyline points={[c0, c1, c2].map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--color-lime)" strokeWidth={7} strokeLinejoin="round" />
            <line x1={c2[0]} y1={c2[1]} x2={1300} y2={1250} stroke="var(--color-lime)" strokeWidth={6} strokeDasharray="16 12" />
            {PLOT.slice(0, 3).map(([x, y], i) => (
              <rect key={i} x={x - 11} y={y - 11} width={22} height={22} rx={3} fill="var(--color-paper)" stroke="var(--color-lime)" strokeWidth={6} />
            ))}
            <path d={CURSOR_PATH} transform="translate(1300 1250)" fill="#fff" stroke="var(--color-forest-deep)" strokeWidth={3} strokeLinejoin="round" />
          </>
        ) : (
          <>
            <polygon points={PLOT_POINTS} fill="rgba(197,245,74,0.08)" />
            <polygon points={PLOT_POINTS} fill="none" stroke="var(--color-lime)" strokeWidth={7} strokeLinejoin="round" />
          </>
        )}
        {state === 3 && (
          <g>
            <DotLine x1={LINK_FROM[0]} y1={LINK_FROM[1]} x2={LINK_CORNER[0]} y2={LINK_CORNER[1]} />
            <DotLine x1={LINK_CORNER[0]} y1={LINK_CORNER[1]} x2={LINK_CORNER[0]} y2={CARD_TOP} />
            <LimeDot x={LINK_FROM[0]} y={LINK_FROM[1]} />
          </g>
        )}
      </svg>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: DW, height: DH, transform: `scale(${k})` }}>
        {state === 2 && LAYERS.map((l) => <LayerLabel key={l.label} layer={l} />)}
        {state === 3 && <ReadyCard />}
      </div>
    </div>
  )
}

/* =============================================================================================
 * Phones and tablets with motion (Sara, 2026-11-29): one photo frame that acts out the three steps on a loop, the
 * step list under it lighting up in time (the phone-sized version of the desktop demo). The camera never moves: the
 * CAM_B view fits the plot and its lifted layers. Labels and the ready card are real-size HTML over the photo (the
 * desktop overlays scaled down to ~6 px text on a phone). Plays while on screen, pauses off it, restarts from step 1
 * when you come back. Reduced motion keeps the three stills.
 * ============================================================================================= */
const PCY = (y: number) => `${(((y - CAM_B) / VH) * 100).toFixed(2)}%`

function PhoneDemo() {
  const ref = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      gsap.matchMedia().add('(max-width: 1023px) and (prefers-reduced-motion: no-preference)', () => {
        const q = gsap.utils.selector(ref)
        const rows = q('.pd-step')
        const corners = q('.pd-corner')
        const layers = q('.pd-layer')
        gsap.set(rows, { opacity: (i) => (i === 0 ? 1 : 0.4) })
        gsap.set(q('.pd-fill'), { scaleY: 0, transformOrigin: 'top' })
        gsap.set(q('.pd-outline'), { strokeDasharray: PERIMETER, strokeDashoffset: PERIMETER })
        gsap.set(corners, { opacity: 0 })
        gsap.set(q('.pd-cursor'), { x: PLOT[0][0], y: PLOT[0][1], opacity: 0 })
        gsap.set([...q('.pd-plotfill'), ...layers, ...q('.pd-legend'), ...q('.pd-link'), ...q('.pd-card')], { opacity: 0 })
        gsap.set(q('.pd-card'), { y: 10 })

        const tl = gsap.timeline({
          defaults: { ease: 'power2.out' },
          repeat: -1,
          scrollTrigger: { trigger: ref.current, start: 'top 80%', end: 'bottom top', toggleActions: 'restart pause restart pause' },
        })
        // 1 · the pointer clicks the four corners and the outline follows it
        tl.to(q('.pd-cursor'), { opacity: 1, duration: 0.2 }, 0).to(corners[0], { opacity: 1, duration: 0.15 }, 0.1)
        let at = 0.3
        let drawn = 0
        PLOT.forEach((_, i) => {
          const [nx, ny] = PLOT[(i + 1) % 4]
          drawn += SEGMENTS[i]
          tl.to(q('.pd-cursor'), { x: nx, y: ny, duration: 0.55, ease: 'power1.inOut' }, at).to(
            q('.pd-outline'),
            { strokeDashoffset: PERIMETER - drawn, autoRound: false, duration: 0.55, ease: 'power1.inOut' },
            at,
          )
          if (i < 3) tl.to(corners[i + 1], { opacity: 1, duration: 0.15 }, at + 0.5)
          at += 0.6
        })
        tl.to(q('.pd-cursor'), { opacity: 0, duration: 0.2 }, at).to(q('.pd-plotfill'), { opacity: 1, duration: 0.3 }, at)
        // 2 · the plot lifts into its three data layers, named in the legend
        tl.addLabel('records', 3.9)
          .to(q('.pd-fill')[0], { scaleY: 1, duration: 0.5, ease: 'power2.inOut' }, 'records-=0.3')
          .to(rows[0], { opacity: 0.55, duration: 0.4 }, 'records')
          .to(rows[1], { opacity: 1, duration: 0.4 }, 'records')
          .to(corners, { opacity: 0, duration: 0.3 }, 'records')
          .to(layers, { opacity: 1, duration: 0.3, stagger: 0.12 }, 'records+=0.1')
          .to(layers, { y: (i) => -LAYERS[i].lift, duration: 0.9, stagger: 0.12 }, 'records+=0.1')
          .to(q('.pd-legend'), { opacity: 1, duration: 0.4 }, 'records+=0.8')
        // 3 · the layers settle back and the report is ready
        tl.addLabel('ready', 7.4)
          .to(q('.pd-fill')[1], { scaleY: 1, duration: 0.5, ease: 'power2.inOut' }, 'ready-=0.3')
          .to(rows[1], { opacity: 0.55, duration: 0.4 }, 'ready')
          .to(rows[2], { opacity: 1, duration: 0.4 }, 'ready')
          .to(q('.pd-legend'), { opacity: 0, duration: 0.25 }, 'ready')
          .to(layers, { y: 0, opacity: 0, duration: 0.6, ease: 'power2.inOut' }, 'ready')
          .to(q('.pd-link'), { opacity: 1, duration: 0.3 }, 'ready+=0.6')
          .to(q('.pd-card'), { opacity: 1, y: 0, duration: 0.5 }, 'ready+=0.7')
        // hold on "ready", then clear the picture and start again
        tl.addLabel('reset', 11.6)
          .to([...q('.pd-card'), ...q('.pd-link'), ...q('.pd-outline'), ...q('.pd-plotfill')], { opacity: 0, duration: 0.6, ease: 'power2.inOut' }, 'reset')
          .to(q('.pd-fill'), { scaleY: 0, duration: 0.6, ease: 'power2.inOut' }, 'reset')
          .to(rows, { opacity: (i) => (i === 0 ? 1 : 0.4), duration: 0.6 }, 'reset')
          .set(q('.pd-outline'), { opacity: 1, strokeDashoffset: PERIMETER }, 'reset+=0.6')
          .to({}, { duration: 0.6 })
      })
    },
    { scope: ref },
  )

  return (
    <div ref={ref} className="mt-12 hidden motion-safe:block lg:motion-safe:hidden">
      <div className="relative aspect-[1300/935] overflow-hidden rounded-xl bg-forest-deep" aria-hidden="true">
        <svg viewBox={`${VX} ${CAM_B} ${VW} ${VH}`} className="absolute inset-0 size-full">
          <image href="/images/hero-fields.webp" width={PHOTO_W} height={PHOTO_H} />
          {LAYERS.map((l) => (
            <polygon
              key={l.label}
              className="pd-layer"
              points={PLOT_POINTS}
              style={{ fill: l.fill, fillOpacity: l.opacity }}
              stroke="rgba(250,248,242,0.85)"
              strokeWidth={3}
              strokeLinejoin="round"
            />
          ))}
          <polygon className="pd-plotfill" points={PLOT_POINTS} fill="rgba(197,245,74,0.08)" />
          <polygon className="pd-outline" points={PLOT_POINTS} fill="none" stroke="var(--color-lime)" strokeWidth={7} strokeLinejoin="round" />
          {PLOT.map(([x, y], i) => (
            <rect key={i} className="pd-corner" x={x - 11} y={y - 11} width={22} height={22} rx={3} fill="var(--color-paper)" stroke="var(--color-lime)" strokeWidth={6} />
          ))}
          <g className="pd-link">
            <DotLine x1={LINK_FROM[0]} y1={LINK_FROM[1]} x2={LINK_CORNER[0]} y2={LINK_FROM[1]} />
            <DotLine x1={LINK_CORNER[0]} y1={LINK_FROM[1]} x2={LINK_CORNER[0]} y2={1010} />
            <LimeDot x={LINK_FROM[0]} y={LINK_FROM[1]} />
          </g>
          <path className="pd-cursor" d={CURSOR_PATH} fill="#fff" stroke="var(--color-forest-deep)" strokeWidth={3} strokeLinejoin="round" />
        </svg>
        {/* Step 2: what the three layers are (real-size text). Bottom right: the plot and its lifted layers run from the
            bottom left to the top right, so that corner of the photo stays empty. */}
        <ul className="pd-legend absolute bottom-2 right-2 flex flex-col gap-0.5 rounded-[5px] bg-forest-deep/75 px-2 py-1.5 text-[0.6875rem] font-medium leading-snug text-white">
          {[...LAYERS].reverse().map((l) => (
            <li key={l.label} className="flex items-center gap-2">
              <span className="size-2 rounded-[2px] ring-1 ring-white/70" style={{ background: l.fill, opacity: 0.9 }} />
              {l.label}
            </li>
          ))}
        </ul>
        {/* Step 3: the ready card, tied to the plot by the dotted elbow */}
        {/* Anchored to the photo's right edge (a fixed left overflowed narrow phones); the dotted elbow lands on its top */}
        <div className="pd-card absolute right-2.5 w-[11.5rem] rounded-lg bg-paper p-2.5 shadow-[0_16px_36px_-16px_rgba(0,0,0,0.6)]" style={{ top: PCY(1010) }}>
          <div className="flex items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-lime text-forest-deep">
              <Check weight="bold" className="size-4" />
            </span>
            <span className="leading-tight">
              <span className="block font-display text-[0.9375rem] text-forest">Your report is ready</span>
              <span className="text-[0.6875rem] text-ink-mute">Sample plot · just now</span>
            </span>
          </div>
        </div>
      </div>

      <ol className="mt-6">
        {STEPS.map((step, i) => (
          <li key={step.title} className={`pd-step relative flex gap-4 ${i < 2 ? 'pb-5' : ''}`}>
            {i < 2 && (
              <span className="absolute bottom-0 left-[21px] top-11 w-0.5 bg-white/15" aria-hidden="true">
                <span className="pd-fill absolute inset-0 bg-lime" />
              </span>
            )}
            <StepNode icon={step.icon} />
            <div>
              <span className="tabular text-[0.8125rem] text-on-dark-soft">Step {i + 1} of 3</span>
              <h3 className="text-[1.375rem] leading-tight text-white">{step.title}</h3>
              <p className="mt-1 text-[0.9375rem] leading-relaxed text-on-dark-soft">{step.short}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

function StepNode({ icon: StepIcon }: { icon: Icon }) {
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-lime text-forest-deep">
      <StepIcon weight="bold" className="size-5" aria-hidden="true" />
    </span>
  )
}

function StepText({ i, children }: { i: number; children?: ReactNode }) {
  const step = STEPS[i]
  return (
    <div>
      <span className="tabular text-[0.875rem] text-on-dark-soft">Step {i + 1} of 3</span>
      <h3 className="mt-1 text-[1.75rem] leading-tight text-white">{step.title}</h3>
      <p className="mt-3 max-w-[24rem] leading-relaxed text-on-dark-soft">{step.body}</p>
      {children}
    </div>
  )
}

/* =============================================================================================
 * Desktop with motion: the photo frame grows to the full screen while it scrolls in (scrubbed, never pinned),
 * then the plot page's own controls arrive and a pointer goes through the three steps on the sample plot:
 * presses Draw, clicks the corners, presses Check this plot; the plot lifts into its data layers; a report
 * sheet slides in. Each step's caption sits next to the part of the screen it explains.
 *
 * The photo and everything drawn on it live in one layer (.hw-cam) that is only ever transformed, so the 2400 px
 * photo is never re-rasterised per frame (an SVG viewBox tween did that; Brave showed blurry, half-drawn tiles).
 * ============================================================================================= */
// [x, y, w, h] in photo pixels, and where to keep the view when a wide screen crops it top and bottom (0 top, 0.5 middle)
type Cam = readonly [x: number, y: number, w: number, h: number, anchorY: number]
const CAMS = {
  draw: [700, 420, 1700, 1062.5, 0.5], // the plot centred, room for the rail and caption on the left
  layers: [600, 280, 1700, 1062.5, 0], // panned up (and the plot a little right, clear of the caption) so the lifted layers fit; top-aligned so they stay below the nav
  report: [560, 400, 1700, 1062.5, 0], // plot moved right, clear of the report sheet on the left; top-aligned so short screens keep it below the caption
} satisfies Record<string, Cam>
const CHECK_AT: [number, number] = [2290, 828] // the middle of "Check this plot", photo pixels
// The logo's L-shaped plot (Logo.tsx, 100-unit box): top-left, stem top-right, inner corner, foot top-right (the corner
// marker), bottom-right, bottom-left
const LOGO_L: [number, number][] = [
  [18, 8],
  [46, 12],
  [42, 62],
  [84, 68],
  [80, 92],
  [14, 86],
]

/** Photo pixels → the transform that fills the stage with that camera (like object-fit: cover). Clamped so the photo
    always covers the whole stage: a camera never shows past the photo's edge, on any screen shape. */
function camTransform(stage: Element, [cx, cy, cw, ch, anchorY]: Cam) {
  const { width: w, height: h } = stage.getBoundingClientRect()
  const s = Math.max(w / cw, h / ch)
  const x = gsap.utils.clamp(w - PHOTO_W * s, 0, (w - cw * s) / 2 - cx * s)
  const y = gsap.utils.clamp(h - PHOTO_H * s, 0, (h - ch * s) * anchorY - cy * s)
  return { x, y, scale: s }
}
function photoToStage(stage: Element, [x, y]: [number, number], cam: Cam) {
  const t = camTransform(stage, cam)
  return { x: t.x + x * t.scale, y: t.y + y * t.scale }
}
function centreIn(stage: Element, el: Element) {
  const a = el.getBoundingClientRect()
  const r = stage.getBoundingClientRect()
  return { x: a.left - r.left + a.width / 2, y: a.top - r.top + a.height / 2 }
}

const noop = () => {}

function Caption({ i, className, style }: { i: number; className: string; style: React.CSSProperties }) {
  return (
    // A soft shade sits behind each caption only, so it stays readable over bright fields without darkening the photo
    <div
      className={`absolute isolate w-[470px] text-white [text-shadow:0_1px_18px_rgba(8,32,25,0.65)] before:absolute before:-inset-x-20 before:-inset-y-14 before:-z-10 before:bg-[radial-gradient(closest-side,rgba(8,32,25,0.55),rgba(8,32,25,0))] ${className}`}
      style={style}
    >
      <p className="font-display text-[2.75rem] leading-[1.02] tracking-[-0.02em]">{STEPS[i].title}</p>
      <p className="mt-3 max-w-[340px] text-[1.125rem] leading-normal text-on-dark">{STEPS[i].short}</p>
    </div>
  )
}

function SampleReport() {
  const cell = 'px-3 pb-3.5 pt-3 text-[0.8125rem] text-ink-mute'
  const value = 'mt-1 block text-[1.125rem] font-medium text-forest tabular'
  const card = 'mt-3.5 rounded-[4px] bg-paper p-[18px] text-forest shadow-[0_0_0_1px_rgba(4,20,15,0.08)]'
  return (
    <div className="hw-sheet absolute left-[140px] top-28 max-h-[calc(100%-144px)] w-[440px] overflow-hidden rounded-[14px] bg-cream p-[26px] text-forest shadow-[0_30px_60px_-24px_rgba(0,0,0,0.6)]">
      <p className="flex items-center gap-2 text-[0.875rem] text-ink-mute">
        Sample plot · <b className="font-medium text-forest">{PLOT_HA}</b>
        <span className="rounded-[3px] border border-forest/20 px-2 py-0.5 text-[0.75rem] font-medium text-ink-soft">Illustrative values</span>
      </p>
      <p className="mt-2 font-display text-[2.25rem] leading-[1.05] tracking-[-0.02em]">What the satellites saw</p>
      <p className="mt-2.5 text-[0.8125rem] font-medium text-green-mid">Radar flood records · ground movement · terrain height</p>
      <div className="mt-[18px] grid grid-cols-3 divide-x divide-forest/12 rounded-[4px] border border-forest/12 bg-paper">
        <p className={cell}>
          Flood
          <span className={value}>
            <span className="hw-roll" data-to="2">2</span> of 10 years
          </span>
        </p>
        <p className={cell}>
          Height
          <span className={value}>
            +<span className="hw-roll" data-to="2.4" data-dp="1">2.4</span> m
          </span>
        </p>
        <p className={cell}>
          Ground
          <span className={value}>
            −<span className="hw-roll" data-to="1.1" data-dp="1">1.1</span> mm/yr
          </span>
        </p>
      </div>
      <div className={card}>
        <p className="font-medium">Flood history</p>
        <p className="mt-3 font-display text-[1.875rem] leading-[1.08]">Flooded in 2 of 10 years</p>
        <p className="mt-1.5 text-[0.9375rem]">Standing water in April 2016 and in March and April 2021.</p>
        <FloodGrid className="mt-3.5 gap-[3px]" />
      </div>
    </div>
  )
}

function DemoStage() {
  const ref = useRef<HTMLDivElement>(null)
  const [tool, setTool] = useState<'polygon' | null>(null)
  const [hasPlot, setHasPlot] = useState(false)
  const jump = useRef<((step: number) => void) | null>(null)

  useGSAP(
    () => {
      gsap.matchMedia().add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
        const wrap = ref.current!
        const stage = wrap.querySelector<HTMLElement>('.hw-stage')!
        const q = gsap.utils.selector(stage)
        const corners = q('.hw-corner')
        const layers = q('.hw-layer')
        const bars = wrap.querySelectorAll('.hw-bar')
        const progress = wrap.querySelector('.hw-progress')
        const caps = q('.hw-cap')
        const cursor = q('.hw-cursor')
        const sheet = q('.hw-sheet')[0]

        /* 1. The logo unfolds into the screen. While the stage scrolls in, the photo shows only through the logo's
              L-shaped plot (outlined in lime, with its corner marker), centred on the stage; its corners are pulled out
              to the screen's corners until the L is the whole screen. One scrubbed value drives the clip, the outline
              and the marker, so they can never drift apart. */
        const unfold = wrap.querySelector<SVGSVGElement>('.hw-unfold')!
        const edge = unfold.querySelector('polygon')!
        const marker = unfold.querySelector('circle')!
        let from: { x: number; y: number }[] = []
        let fromLow: { x: number; y: number }[] = []
        let to: { x: number; y: number }[] = []
        const measure = () => {
          const { width: w, height: h } = stage.getBoundingClientRect()
          // The L is a third of the stage tall, in its upper part, so all of it is on screen before it starts to open
          const k = (h * 0.33) / 84 // its points span 84 units
          from = LOGO_L.map(([x, y]) => ({ x: w / 2 + (x - 49) * k, y: h * 0.27 + (y - 50) * k }))
          // Folding back on the way out, the stage is leaving at the top: the L closes in its lower part, still on screen
          fromLow = LOGO_L.map(([x, y]) => ({ x: w / 2 + (x - 49) * k, y: h * 0.73 + (y - 50) * k }))
          // Each corner goes to the nearest screen corner; the inner corner and the foot's top slide onto the right edge
          to = [
            { x: 0, y: 0 },
            { x: w, y: 0 },
            { x: w, y: h * 0.6 },
            { x: w, y: h * 0.6 },
            { x: w, y: h },
            { x: 0, y: h },
          ]
        }
        const paint = (p: number, base: { x: number; y: number }[]) => {
          const pts = base.map((a, i) => ({ x: a.x + (to[i].x - a.x) * p, y: a.y + (to[i].y - a.y) * p }))
          stage.style.clipPath = `polygon(${pts.map((c) => `${c.x}px ${c.y}px`).join(', ')})`
          edge.setAttribute('points', pts.map((c) => `${c.x},${c.y}`).join(' '))
          marker.setAttribute('transform', `translate(${pts[3].x} ${pts[3].y})`)
          unfold.style.opacity = String(1 - gsap.utils.clamp(0, 1, (p - 0.78) / 0.2)) // the outline lets go as it reaches the edges
        }
        const open = { p: 0 }
        const shut = { p: 0 } // the same unfold in reverse as the stage scrolls away at the top
        const render = () => (shut.p > 0 ? paint(1 - shut.p, fromLow) : paint(open.p, from))
        measure()
        render()
        gsap.to(open, {
          p: 1,
          ease: 'power2.out', // already opening as the L comes into view, not after it has sat there whole
          onUpdate: render,
          scrollTrigger: { trigger: wrap, start: 'top 80%', end: 'top top', scrub: 0.6, onRefresh: () => (measure(), render()) },
        })
        // Mirror of the opening: starts just past the snap point (3 %, so a resting trackpad doesn't close it), same length
        gsap.to(shut, {
          p: 1,
          ease: 'power2.inOut',
          onUpdate: render,
          scrollTrigger: { trigger: stage, start: 'top -3%', end: 'top -55%', scrub: 0.6, onRefresh: () => (measure(), render()) },
        })

        /* 2. A soft snap: let the wheel rest within ~20 % of a screen from the stage and the page glides so the stage
              fills the screen exactly. Proximity only, never a lock: keep scrolling and you leave. Lenis starts after
              this effect (App's effect runs later), hence the frame of delay. */
        let snap: Snap | null = null
        const snapFrame = requestAnimationFrame(() => {
          const lenis = getLenis()
          if (!lenis) return
          snap = new Snap(lenis, { type: 'proximity', distanceThreshold: '20%', debounce: 260, duration: 1.1, easing: (t) => 1 - Math.pow(1 - t, 4) })
          snap.addElement(wrap, { align: ['start'] })
        })

        /* Start states. The timeline records these, so every repeat starts from here. */
        gsap.set(q('.hw-cam'), camTransform(stage, CAMS.draw))
        gsap.set(q('.hw-rail'), { opacity: 0, x: -24 })
        gsap.set([...caps, ...q('.hw-line1, .hw-dot1, .hw-line3, .hw-dot3, .hw-legend, .hw-callout, .hw-plot-fill, .hw-dim')], { opacity: 0 })
        gsap.set(caps[0], { x: -10 })
        gsap.set([caps[1], caps[2]], { y: 14 })
        gsap.set(q('.hw-line1'), { scaleX: 0, transformOrigin: 'left' })
        gsap.set(q('.hw-line3'), { scaleX: 0, transformOrigin: 'right' }) // drawn from the caption back to the sheet
        gsap.set(q('.hw-outline'), { strokeDashoffset: PERIMETER })
        gsap.set(corners, { opacity: 0, scale: 0.5, transformOrigin: '50% 50%' })
        gsap.set(q('.hw-scan'), { opacity: 0, attr: { x: 1150 } })
        gsap.set(layers, { opacity: 0, y: 0 })
        gsap.set(q('.hw-label-line, .hw-label'), { opacity: 0 })
        gsap.set(sheet, { opacity: 0, y: 40 })
        gsap.set(cursor, { opacity: 0, x: 640, y: 520 })
        gsap.set(bars, { scaleX: 0 })
        gsap.set(q('.hw-sheet .flood-grid'), { clipPath: 'inset(0% 0% 100% 0%)' })
        gsap.set(q('.hw-sheet .flood-wet'), { backgroundColor: '#e8e2d2' }) // cream-soft until the wet months turn water-deep

        // Positions are read when each tween first plays (the rail has arrived by then) and again after a resize
        const camTo = (cam: Cam) => ({ x: () => camTransform(stage, cam).x, y: () => camTransform(stage, cam).y, scale: () => camTransform(stage, cam).scale })
        const drawBtn = () => centreIn(stage, q('[aria-label="Draw a polygon"]')[0])
        const corner = (i: number) => () => photoToStage(stage, PLOT[i], CAMS.draw)
        const moveTo = (at: number, p: () => { x: number; y: number }, d: number, ease = 'power2.inOut') =>
          tl.to(cursor, { x: () => p().x - 2, y: () => p().y - 2, duration: d, ease }, at)
        const press = (target: gsap.TweenTarget, at: number) =>
          tl.to(target, { scale: 0.93, duration: 0.1, transformOrigin: '50% 50%', ease: 'power1.out' }, at).to(target, { scale: 1, duration: 0.25, ease: 'power2.out' }, at + 0.1)

        const tl = gsap.timeline({ defaults: { ease: 'power2.out' }, repeat: -1, paused: true })

        /* The tool rail arrives around the map */
        tl.call(() => (setTool(null), setHasPlot(false)), undefined, 0)
          .to(q('.hw-rail'), { opacity: 1, x: 0, duration: 0.9, ease: 'expo.out' }, 0)
          .to(q('.hw-legend'), { opacity: 1, duration: 0.5 }, 0.2)
          .to(q('.hw-dot1'), { opacity: 1, duration: 0.3 }, 0.3)
          .to(q('.hw-line1'), { opacity: 1, scaleX: 1, duration: 0.45, ease: 'power2.inOut' }, 0.35)
          .to(caps[0], { opacity: 1, x: 0, duration: 0.8, ease: 'expo.out' }, 0.4)

        /* Step 1: press Draw, click the four corners (the outline follows), then press Check this plot */
        tl.to(cursor, { opacity: 1, duration: 0.2 }, 0.7)
        moveTo(0.75, drawBtn, 0.6)
        press(q('[aria-label="Draw a polygon"]'), 1.4)
        tl.call(() => setTool('polygon'), undefined, 1.45)
          .to(q('.hw-line1, .hw-dot1'), { opacity: 0, duration: 0.3 }, 1.5)
        moveTo(1.5, corner(0), 0.6)
        tl.to(corners[0], { opacity: 1, scale: 1, duration: 0.2 }, 2.1)
        let at = 2.15
        let drawn = 0
        PLOT.forEach((_, i) => {
          drawn += SEGMENTS[i]
          moveTo(at, corner((i + 1) % 4), 0.4, 'power1.inOut')
          tl.to(q('.hw-outline'), { strokeDashoffset: PERIMETER - drawn, duration: 0.4, ease: 'power1.inOut' }, at)
          if (i < 3) tl.to(corners[i + 1], { opacity: 1, scale: 1, duration: 0.15 }, at + 0.36)
          at += 0.45
        })
        tl.to(q('.hw-plot-fill'), { opacity: 1, duration: 0.3 }, at)
          .call(() => (setTool(null), setHasPlot(true)), undefined, at)
          .to(q('.hw-callout'), { opacity: 1, duration: 0.35 }, at + 0.1)
        // A beat on the finished plot and its area before the pointer goes for Check this plot, so it isn't rushed
        moveTo(at + 0.7, () => photoToStage(stage, CHECK_AT, CAMS.draw), 0.7)
        press(q('.hw-check'), at + 1.55)
        tl.to(cursor, { opacity: 0, duration: 0.2 }, at + 1.8)

        /* Step 2: the lime scan sweeps the plot, the camera pans up, the plot lifts into three data layers and holds */
        const REC = at + 1.95
        tl.to(caps[0], { opacity: 0, x: -10, duration: 0.4, ease: 'power2.inOut' }, REC)
          .to([...q('.hw-callout'), ...corners], { opacity: 0, duration: 0.3 }, REC)
          .to(caps[1], { opacity: 1, y: 0, duration: 0.8, ease: 'expo.out' }, REC + 0.25)
          .to(q('.hw-scan'), { opacity: 1, duration: 0.15 }, REC)
          .to(q('.hw-scan'), { attr: { x: 2100 }, duration: 1.1, ease: 'power1.inOut' }, REC)
          .to(q('.hw-scan'), { opacity: 0, duration: 0.2 }, REC + 1)
          .to(q('.hw-cam'), { ...camTo(CAMS.layers), duration: 1.2, ease: 'power3.inOut' }, REC + 0.8)
          .to(q('.hw-dim'), { opacity: 0.2, duration: 1.2, ease: 'power3.inOut' }, REC + 0.8)
          .to(layers, { opacity: 1, duration: 0.3, stagger: 0.12 }, REC + 1.1)
          .to(layers, { y: (i) => -LAYERS[i].lift, duration: 0.9, stagger: 0.12 }, REC + 1.1)
          .to(q('.hw-label-line'), { opacity: 1, duration: 0.35, stagger: -0.1 }, REC + 1.8)
          .to(q('.hw-label').reverse(), { opacity: 1, duration: 0.45, stagger: 0.1 }, REC + 1.85)

        /* Step 3: the layers settle, the plot moves right, the report sheet rises in on the left and fills */
        const READY = REC + 4.2 // the layers hold, fully named, for about 2 s
        tl.to(caps[1], { opacity: 0, y: -10, duration: 0.4, ease: 'power2.inOut' }, READY)
          .to(q('.hw-label-line, .hw-label'), { opacity: 0, duration: 0.25 }, READY)
          .to(layers, { y: 0, opacity: 0, duration: 0.6, ease: 'power2.inOut' }, READY)
          .to(q('.hw-dim'), { opacity: 0, duration: 0.8 }, READY + 0.1)
          .to(q('.hw-cam'), { ...camTo(CAMS.report), duration: 1.3, ease: 'power3.inOut' }, READY + 0.1)
          .to(sheet, { opacity: 1, y: 0, duration: 1.1, ease: 'expo.out' }, READY + 0.5)
          .to(caps[2], { opacity: 1, y: 0, duration: 0.8, ease: 'expo.out' }, READY + 0.7)
          .to(q('.hw-line3'), { opacity: 1, scaleX: 1, duration: 0.5, ease: 'power2.inOut' }, READY + 1)
          .to(q('.hw-dot3'), { opacity: 1, duration: 0.3 }, READY + 1.4)
          // One wipe for the whole grid, then the three wet months turn blue (one tween each, never one per cell)
          .to(q('.hw-sheet .flood-grid'), { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.6, ease: 'expo.out' }, READY + 1)
          .to(q('.hw-sheet .flood-wet'), { backgroundColor: '#3f7fb0', duration: 0.5, stagger: 0.25, ease: 'power1.inOut' }, READY + 1.6)
        ;(q('.hw-roll') as HTMLElement[]).forEach((el, i) => {
          const to = Number(el.dataset.to)
          const dp = Number(el.dataset.dp ?? 0)
          const n = { v: 0 }
          tl.fromTo(n, { v: 0 }, { v: to, duration: 1.2, ease: 'expo.out', onUpdate: () => void (el.textContent = n.v.toFixed(dp)) }, READY + 1 + i * 0.08)
        })

        /* Hold on the report, then clear calmly and go again */
        const RESET = READY + 3.4
        tl.to(sheet, { opacity: 0, y: 24, duration: 0.8, ease: 'power3.inOut' }, RESET)
          .to([caps[2], ...q('.hw-line3, .hw-dot3, .hw-outline, .hw-plot-fill')], { opacity: 0, duration: 0.6 }, RESET)
          .to({}, { duration: 0.5 })

        /* The progress bars fill across each step and are buttons: a click jumps to that step */
        tl.to(bars[0], { scaleX: 1, duration: REC - 0.2, ease: 'none' }, 0.2)
          .to(bars[1], { scaleX: 1, duration: READY - REC, ease: 'none' }, REC)
          .to(bars[2], { scaleX: 1, duration: RESET - READY, ease: 'none' }, READY)
        jump.current = (step) => {
          setTool(null)
          setHasPlot(step > 0)
          tl.play([0, REC, READY][step])
        }

        /* Plays once the screen is (nearly) filled; coming back restarts it; leaving rewinds it to the start. No pin. */
        let inView = false
        let rewind: gsap.core.Tween | null = null
        ScrollTrigger.create({
          trigger: stage,
          start: 'top 12%', // the parcel has (nearly) unfolded; the rail arrives with its last stretch
          end: 'top -3%', // where the fold back into the L begins
          onToggle: (self) => {
            inView = self.isActive
            rewind?.kill()
            gsap.to(progress, { autoAlpha: inView ? 1 : 0, duration: 0.4 })
            if (inView) tl.restart()
            // Leaving downwards: play the demo quickly back to its clean first frame while the screen folds into the L
            else if (self.direction > 0)
              rewind = tl.tweenTo(0, { duration: 0.7, ease: 'power2.inOut', onComplete: () => (tl.pause(0), setTool(null), setHasPlot(false)) })
            else tl.pause(0) // rewind: scrolling back up shows the clean photo in the L, never a frozen mid-step frame
          },
        })

        // A new window size changes every camera and pointer position: rewind, re-measure, carry on
        const onResize = () => {
          measure()
          render()
          rewind?.kill()
          tl.pause(0).invalidate()
          gsap.set(q('.hw-cam'), camTransform(stage, CAMS.draw))
          if (inView) tl.play()
        }
        window.addEventListener('resize', onResize)
        return () => {
          window.removeEventListener('resize', onResize)
          cancelAnimationFrame(snapFrame)
          jump.current = null
          snap?.destroy()
          stage.style.clipPath = ''
        }
      })
    },
    { scope: ref },
  )

  // A picture of the plot page, not a working copy: nothing inside can be focused or clicked
  return (
    <div ref={ref} className="relative mt-14 hidden lg:motion-safe:block">
      <div
        className="hw-stage relative h-svh overflow-hidden bg-forest-deep"
        role="img"
        aria-label="The plot page on the sample field: Draw is pressed and the plot's corners are clicked, the plot is checked and lifts into three data layers (flood records, ground movement, terrain height), then a sample report slides in."
      >
        <div inert aria-hidden="true">
          <div className="absolute inset-0">
            <div className="hw-cam absolute left-0 top-0 origin-top-left" style={{ width: PHOTO_W, height: PHOTO_H }}>
              <img src="/images/hero-fields.webp" width={PHOTO_W} height={PHOTO_H} alt="" decoding="async" className="absolute inset-0 size-full max-w-none" />
              <svg viewBox={`0 0 ${PHOTO_W} ${PHOTO_H}`} className="absolute inset-0 size-full overflow-visible">
                <rect className="hw-dim" width={PHOTO_W} height={PHOTO_H} fill="var(--color-forest-deep)" />
                {LAYERS.map((l) => (
                  <polygon
                    key={l.label}
                    className="hw-layer"
                    points={PLOT_POINTS}
                    style={{ fill: l.fill, fillOpacity: l.opacity }}
                    stroke="rgba(250,248,242,0.85)"
                    strokeWidth={3}
                    strokeLinejoin="round"
                  />
                ))}
                {LAYERS.map((l) => (
                  <DotLine key={l.label} className="hw-label-line" x1={LABEL_LINE_START} y1={PLOT[0][1] - l.lift} x2={LABEL_LINE_END} y2={PLOT[0][1] - l.lift} />
                ))}
                <polygon className="hw-plot-fill" points={PLOT_POINTS} fill="rgba(197,245,74,0.1)" />
                <clipPath id="hw-plot-clip">
                  <polygon points={PLOT_POINTS} />
                </clipPath>
                <defs>
                  <linearGradient id="hw-scan-fill">
                    <stop offset="0" stopColor="#c5f54a" stopOpacity="0" />
                    <stop offset="0.8" stopColor="#c5f54a" stopOpacity="0.55" />
                    <stop offset="1" stopColor="#c5f54a" stopOpacity="0.95" />
                  </linearGradient>
                </defs>
                <g clipPath="url(#hw-plot-clip)">
                  <rect className="hw-scan" x={0} y={600} width={160} height={900} fill="url(#hw-scan-fill)" />
                </g>
                <polygon className="hw-outline" points={PLOT_POINTS} fill="none" stroke="var(--color-lime)" strokeWidth={6} strokeLinejoin="round" strokeDasharray={PERIMETER} />
                {PLOT.map(([x, y], i) => (
                  <rect key={i} className="hw-corner" x={x - 12} y={y - 12} width={24} height={24} rx={3} fill="var(--color-paper)" stroke="var(--color-lime)" strokeWidth={6} />
                ))}
                <g className="hw-callout">
                  <DotLine x1={PLOT[1][0]} y1={PLOT[1][1]} x2={2140} y2={PLOT[1][1]} />
                  <LimeDot x={PLOT[1][0]} y={PLOT[1][1]} />
                </g>
              </svg>
              {/* Overlays in photo pixels (they scale with the camera, about 0.85 at 1440 × 900) */}
              <div className="hw-callout absolute flex flex-col items-start gap-3" style={{ left: 2150, top: 690 }}>
                <span className="rounded-lg bg-paper px-4 py-2.5 text-forest shadow-[0_10px_30px_-12px_rgba(0,0,0,0.5)]">
                  <span className="block text-[15px] text-ink-mute">Sample plot</span>
                  <span className="tabular font-display text-[30px] leading-tight">{PLOT_HA}</span>
                </span>
                <span className="hw-check inline-flex h-[54px] items-center gap-3 rounded-lg bg-forest pl-[18px] pr-[7px] text-[17px] font-medium text-on-dark shadow-[0_10px_30px_-12px_rgba(0,0,0,0.5)]">
                  Check this plot
                  <span className="grid size-10 place-items-center rounded-[5px] bg-lime text-forest-deep">
                    <ArrowUpRight weight="bold" className="size-4" />
                  </span>
                </span>
              </div>
              {LAYERS.map((l) => {
                const LayerIcon = l.icon
                return (
                  <div key={l.label} className="absolute -translate-x-full -translate-y-1/2 pr-3" style={{ left: LABEL_LINE_END, top: PLOT[0][1] - l.lift }}>
                    <div className="hw-label flex items-center gap-3 whitespace-nowrap text-[20px] font-medium text-white [text-shadow:0_1px_16px_rgba(8,32,25,0.7)]">
                      {l.label}
                      <span className="grid size-10 place-items-center rounded-full bg-forest text-lime ring-2 ring-cream/90">
                        <LayerIcon className="size-5" />
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Darker left and bottom edges for the captions, like the hero */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(8,32,25,0.55),rgba(8,32,25,0)_38%),linear-gradient(0deg,rgba(8,32,25,0.6),rgba(8,32,25,0)_30%),linear-gradient(180deg,rgba(8,32,25,0.45),rgba(8,32,25,0)_22%)]" />

          {/* The plot page's tool rail, placed below the floating nav (96 px), as on /report */}
          <div className="hw-rail absolute left-4 top-24">
            <ToolRail tool={tool} hasPlot={hasPlot} recent={[]} history={{ undo: hasPlot, redo: false }} onTool={noop} onUndo={noop} onRedo={noop} onClear={noop} onLocate={noop} onRecent={noop} />
          </div>

          <Caption i={0} className="hw-cap" style={{ left: 150, top: 130 }} />
          <Caption i={1} className="hw-cap" style={{ left: 150, bottom: 120 }} />
          <Caption i={2} className="hw-cap" style={{ left: 668, top: 130 }} />
          {/* Dotted survey lines tie step 1 to the Draw button and step 3 to the report's edge */}
          <span className="hw-line1 absolute left-[118px] top-[144px] h-0 w-[24px] border-t-[3px] border-dotted border-white/85" />
          <span className="hw-dot1 absolute left-[118px] top-[145px] size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime shadow-[0_0_0_6px_rgba(197,245,74,0.25)]" />
          <span className="hw-line3 absolute left-[584px] top-[152px] h-0 w-[68px] border-t-[3px] border-dotted border-white/85" />
          <span className="hw-dot3 absolute left-[580px] top-[153px] size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime shadow-[0_0_0_6px_rgba(197,245,74,0.25)]" />

          <p className="hw-legend absolute bottom-[84px] right-12 flex items-center gap-2.5 text-[0.875rem] text-on-dark">
            <span className="h-3 w-5 -skew-x-[14deg] border-2 border-lime bg-lime/25" />
            Sample plot, illustrative values
          </p>

          <SampleReport />

          <svg className="hw-cursor absolute left-0 top-0" width={38} height={58} viewBox="-2 -2 40 62">
            <path d={CURSOR_PATH} fill="#fff" stroke="var(--color-forest-deep)" strokeWidth={3} strokeLinejoin="round" />
          </svg>
        </div>
      </div>
      {/* The unfolding L's outline and corner marker, outside the clip so the stroke isn't cut in half */}
      <svg className="hw-unfold pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <polygon fill="none" stroke="var(--color-lime)" strokeWidth={5} strokeLinejoin="round" />
        <circle r={12} fill="var(--color-lime)" />
      </svg>
      {/* Where the demo is, and a way to jump to a step (outside the inert picture, so these can be clicked) */}
      <div className="hw-progress invisible absolute bottom-7 right-12 flex gap-4">
        {STEPS.map((s, i) => (
          <button
            key={s.title}
            type="button"
            onClick={() => jump.current?.(i)}
            aria-label={`Show step ${i + 1}: ${s.title}`}
            className="flex h-11 w-[168px] cursor-pointer flex-col justify-center gap-2 text-left text-[0.8125rem] font-medium text-on-dark-soft transition-colors hover:text-white"
          >
            <span className="h-[3px] w-full overflow-hidden rounded-full bg-white/20">
              <span className="hw-bar block h-full origin-left bg-lime" />
            </span>
            {s.title}
          </button>
        ))}
      </div>
    </div>
  )
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="on-dark grain bg-forest py-20 text-on-dark sm:py-28 lg:py-32 lg:motion-safe:pb-0">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8 lg:box-content lg:px-12">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between lg:motion-safe:flex-col lg:motion-safe:items-center lg:motion-safe:text-center">
          {/* One line on desktop with motion (centred over the L); wraps on phones */}
          <h2
            id="how-title"
            className="max-w-[40rem] text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[1.04] text-white lg:motion-safe:max-w-none lg:motion-safe:whitespace-nowrap lg:motion-safe:text-[clamp(2.5rem,3.9vw,3.5rem)]"
          >
            Draw your plot. Read what the satellites saw.
          </h2>
          <Button href="/report" size="lg" className="self-start max-sm:w-full max-sm:justify-between lg:self-auto lg:motion-safe:hidden">
            Get report
          </Button>
        </div>

        {/* Desktop with motion: the steps as text for screen readers (the stage is a picture) */}
        <ol className="sr-only hidden lg:motion-safe:block">
          {STEPS.map((s) => (
            <li key={s.title}>
              {s.title}. {s.body}
            </li>
          ))}
        </ol>

        {/* Phones and tablets with motion: one frame that plays the three steps (desktop has DemoStage) */}
        <PhoneDemo />

        {/* Reduced motion (any screen): each step with its own still picture */}
        <ol className="mt-14 grid gap-14 motion-safe:hidden lg:mt-20">
          {STEPS.map((step, i) => (
            <li key={step.title} className="grid items-center gap-6 md:grid-cols-[7fr_5fr] md:gap-10">
              <PlotStill state={(i + 1) as 1 | 2 | 3} />
              <div className="flex gap-5">
                <StepNode icon={step.icon} />
                <StepText i={i} />
              </div>
            </li>
          ))}
        </ol>
      </div>

      <DemoStage />
    </section>
  )
}
