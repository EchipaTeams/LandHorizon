import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown } from '@phosphor-icons/react'
import { gsap, ScrollTrigger, SplitText, useGSAP } from '../lib/gsap'
import { Button } from './Button'

/* Source photo: norbert velescu / Unsplash (msRoKthBXI0), 2400 × 1465. */
const IMG_W = 2400
const IMG_H = 1465
/* One real strip field traced in image pixels: top-left, top-right, bottom-right, bottom-left. */
const PLOT: [number, number][] = [
  [1888, 705],
  [2075, 740],
  [1445, 1330],
  [1262, 1312],
]
const PLOT_POINTS = PLOT.map((p) => p.join(',')).join(' ')
const midpoint = (p: [number, number], q: [number, number]): [number, number] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
const RIGHT_EDGE_MID = midpoint(PLOT[1], PLOT[2])
const LEFT_EDGE_MID = midpoint(PLOT[0], PLOT[3])
const CENTROID = midpoint(midpoint(PLOT[0], PLOT[2]), midpoint(PLOT[1], PLOT[3]))

type Pt = { x: number; y: number }
/** p = phone dot: the point on the plot straight above the middle of the frame (where the middle phone number sits) */
type Anchors = { b: Pt; mid: Pt; lmid: Pt; c: Pt; p: Pt; w: number; h: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** Middle of the plot along the vertical line x (image pixels); null if the line misses the plot */
function plotMiddleAt(x: number): number | null {
  const ys: number[] = []
  PLOT.forEach(([x1, y1], i) => {
    const [x2, y2] = PLOT[(i + 1) % PLOT.length]
    if ((x1 <= x && x <= x2) || (x2 <= x && x <= x1)) {
      if (x1 !== x2) ys.push(y1 + ((x - x1) / (x2 - x1)) * (y2 - y1))
    }
  })
  return ys.length >= 2 ? (Math.min(...ys) + Math.max(...ys)) / 2 : null
}

/** Crop the photo like object-fit: cover, but steer the crop toward the plot. */
function viewBoxFor(w: number, h: number) {
  const fa = w / h
  const ia = IMG_W / IMG_H
  const vw = fa > ia ? IMG_W : IMG_H * fa
  const vh = fa > ia ? IMG_W / fa : IMG_H
  const cx = fa < 1.1 ? 1668 : 1320
  const cy = 900
  const x = clamp(cx - vw / 2, 0, IMG_W - vw)
  const y = clamp(cy - vh / 2, 0, IMG_H - vh)
  return { x, y, vw, vh }
}

export function Hero() {
  const root = useRef<HTMLElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [vb, setVb] = useState(() => viewBoxFor(1440, 860))
  const [anchors, setAnchors] = useState<Anchors | null>(null)
  // Height of the phone numbers block, so the dotted line stops just above it
  const phoneStats = useRef<HTMLDivElement>(null)
  const [phoneH, setPhoneH] = useState(90)
  const measured = anchors !== null // the block only exists once the anchors are measured
  useLayoutEffect(() => {
    const el = phoneStats.current
    if (!el) return
    const ro = new ResizeObserver(() => setPhoneH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [measured])

  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const measure = () => {
      const { width: w, height: h } = el.getBoundingClientRect()
      if (!w || !h) return
      const v = viewBoxFor(w, h)
      setVb(v)
      const s = w / v.vw
      const to = ([px, py]: [number, number]): Pt => ({ x: (px - v.x) * s, y: (py - v.y) * s })
      const centreX = v.x + w / 2 / s
      const onPlot = plotMiddleAt(centreX)
      const p = onPlot === null ? to(CENTROID) : to([centreX, onPlot])
      setAnchors({ b: to(PLOT[1]), mid: to(RIGHT_EDGE_MID), lmid: to(LEFT_EDGE_MID), c: to(CENTROID), p, w, h })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (!anchors) return
        // Re-splits when the web font lands, so line breaks match the real face.
        const split = SplitText.create('.hero-title', {
          type: 'lines',
          mask: 'lines',
          autoSplit: true,
          onSplit: (self) => {
            // Room below each masked line so descenders (g, y) aren't clipped; the negative margin keeps line spacing.
            gsap.set(self.masks, { paddingBottom: '0.14em', marginBottom: '-0.14em' })
            return gsap.from(self.lines, { yPercent: 110, duration: 1.2, stagger: 0.09, ease: 'expo.out', delay: 0.25 })
          },
        })
        const height = { v: 2.4 }
        const floods = { v: 2 }
        const ground = { v: 1.1 }
        // Paused until the photo is decoded: SVG <image> decodes synchronously, and starting
        // before that spends the first seconds of the intro on blocked frames.
        const tl = gsap.timeline({ paused: true, defaults: { ease: 'expo.out' } })
        tl.from('.hero-photo', { scale: 1.14, duration: 2.2, transformOrigin: '60% 70%' }, 0)
          .from('.hero-shade', { opacity: 0, duration: 1.4, ease: 'power2.out' }, 0)
          .from('.hero-sub', { y: 18, opacity: 0, duration: 1 }, 0.55)
          .from('.hero-sub', { filter: 'blur(6px)', duration: 1.8, ease: 'power2.out' }, 0.55)
          .from('.hero-cta > *', { y: 14, opacity: 0, duration: 0.9, stagger: 0.08 }, 0.7)
          .fromTo(
            '.plot-outline',
            { strokeDasharray: 1, strokeDashoffset: 1 },
            // autoRound: false, or GSAP rounds the 1 → 0 dash values (pathLength={1}) and the outline pops in whole
            { strokeDashoffset: 0, autoRound: false, duration: 1.2, ease: 'power2.inOut' },
            0.7,
          )
          .from('.plot-lift', { opacity: 0, duration: 1.2, ease: 'power2.out' }, 1.35)
          // Starts fully left of the plot (its leftmost corner is x 1262, the bar is 220 wide): fromTo shows its start
          // values from the first frame, so a start inside the plot showed a bright wedge before the intro reached it
          .fromTo('.plot-scan', { attr: { x: 1040 } }, { attr: { x: 2150 }, duration: 1.3, ease: 'power1.inOut' }, 1.2)
          .fromTo('.plot-scan', { opacity: 1 }, { opacity: 0, duration: 0.4 }, 2.3)
          .from('.callout-dot', { scale: 0.6, opacity: 0, duration: 0.6, stagger: 0.12 }, 1.7)
          .from('.callout-line-y', { scaleY: 0, duration: 0.8, stagger: 0.12, transformOrigin: 'bottom' }, 1.8)
          .from('.callout-drop', { scaleY: 0, duration: 0.6, transformOrigin: 'top' }, 1.9)
          .from('.callout-run', { scaleX: 0, duration: 0.9 }, 2.3)
          .from('.callout-line-x', { scaleX: 0, duration: 0.9, stagger: 0.12 }, 1.9)
          .from('.callout-text', { y: 12, opacity: 0, duration: 0.9, stagger: 0.12 }, 2.0)
          .from(height, {
            v: 0,
            duration: 1.4,
            ease: 'power3.out',
            onUpdate: () => {
              root.current?.querySelectorAll('[data-count="height"]').forEach((n) => (n.textContent = height.v.toFixed(1)))
            },
          }, 2.0)
          .from(floods, {
            v: 0,
            duration: 1.4,
            ease: 'power3.out',
            onUpdate: () => {
              root.current?.querySelectorAll('[data-count="floods"]').forEach((n) => (n.textContent = String(Math.round(floods.v))))
            },
          }, 2.1)
          .from(ground, {
            v: 0,
            duration: 1.4,
            ease: 'power3.out',
            onUpdate: () => {
              root.current?.querySelectorAll('[data-count="ground"]').forEach((n) => (n.textContent = ground.v.toFixed(1)))
            },
          }, 2.2)
          .from('.hero-tag', { opacity: 0, y: 8, duration: 0.8 }, 2.3)
          // Phones/tablets (hidden on desktop, so these play unseen there): the numbers rise in as they count up, the
          // dotted line grows from them up to the plot, then the lime dot lands on it
          .from('.phone-stat', { y: 12, opacity: 0, duration: 0.9, stagger: 0.1 }, 1.9)
          .from('.phone-line', { scaleY: 0, transformOrigin: 'bottom', duration: 0.8, ease: 'power2.inOut' }, 2.0)
          .from('.phone-dot', { scale: 0.6, opacity: 0, duration: 0.5 }, 2.7)

        let alive = true
        const photo = new Image()
        photo.src = '/images/hero-fields.webp'
        Promise.race([photo.decode().catch(() => undefined), new Promise((r) => setTimeout(r, 1200))]).then(() => {
          if (alive) tl.play()
        })

        // Gentle depth as the page scrolls away from the photo. Everything drawn on the plot (callouts, dots, lines)
        // moves with the photo by the same distance, or it slides off the plot while you scroll.
        gsap.to(['.hero-photo-wrap', '.hero-pinned'], {
          y: () => frame.current!.offsetHeight * 0.09,
          ease: 'none',
          scrollTrigger: { trigger: frame.current, start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
        })
        // The photo is its own GPU layer only while the hero is on screen (the parallax), not for the rest of the page
        ScrollTrigger.create({
          trigger: frame.current,
          start: 'top bottom',
          end: 'bottom top',
          onToggle: ({ isActive }) => gsap.set('.hero-photo-wrap', { willChange: isActive ? 'transform' : 'auto' }),
        })
        return () => {
          alive = false
          split.revert()
        }
      })
    },
    { scope: root, dependencies: [anchors !== null], revertOnUpdate: true },
  )

  return (
    <section id="top" ref={root} aria-labelledby="hero-title" className="px-3 pt-3 sm:px-4 sm:pt-4 lg:px-6 lg:pt-6">
      <div
        id="hero-frame"
        ref={frame}
        className="on-dark relative isolate h-[max(640px,calc(100svh-24px))] overflow-hidden rounded-(--radius-frame) bg-forest-deep text-on-dark sm:h-[max(680px,calc(100svh-32px))] lg:h-[clamp(720px,calc(100svh-48px),1000px)]"
      >
        {/* Photo + plot, drawn in image coordinates so the outline stays locked to the real field */}
        <div className="hero-photo-wrap absolute inset-0 -z-10">
          <svg
            className="hero-photo absolute inset-0 size-full"
            viewBox={`${vb.x} ${vb.y} ${vb.vw} ${vb.vh}`}
            preserveAspectRatio="xMidYMid slice"
            role="img"
            aria-label="Aerial photo of long strip fields in Romania, with one field outlined in lime as a sample plot"
          >
            <defs>
              <clipPath id="plot-clip">
                <polygon points={PLOT_POINTS} />
              </clipPath>
              <linearGradient id="scan-grad" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor="#c5f54a" stopOpacity="0" />
                <stop offset="0.8" stopColor="#c5f54a" stopOpacity="0.55" />
                <stop offset="1" stopColor="#f4ffd6" stopOpacity="0.95" />
              </linearGradient>
            </defs>
            <image href="/images/hero-fields.webp" width={IMG_W} height={IMG_H} />
            <g clipPath="url(#plot-clip)">
              <g className="plot-lift">
                {/* Pre-rendered brightened crop (ffmpeg eq + colorbalance); a live SVG filter on the full photo stalls every frame */}
                <image href="/images/hero-plot-lift.webp" x={1250} y={695} width={840} height={650} />
                <polygon points={PLOT_POINTS} fill="#c5f54a" opacity="0.16" />
              </g>
              <rect className="plot-scan" x="2150" y="600" width="220" height="800" fill="url(#scan-grad)" opacity="0" />
            </g>
            <polygon
              className="plot-outline"
              points={PLOT_POINTS}
              pathLength={1}
              fill="none"
              stroke="#c5f54a"
              strokeWidth="2.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>

        {/* Legibility shading: left for the headline, top for the nav, bottom for the chips */}
        <div
          className="hero-shade pointer-events-none absolute inset-0 -z-[5] bg-[linear-gradient(100deg,rgba(8,32,25,0.86)_0%,rgba(8,32,25,0.62)_34%,rgba(8,32,25,0.12)_62%,rgba(8,32,25,0)_80%),linear-gradient(180deg,rgba(8,32,25,0.55)_0%,rgba(8,32,25,0)_22%,rgba(8,32,25,0)_70%,rgba(8,32,25,0.6)_100%)] max-lg:bg-[linear-gradient(180deg,rgba(8,32,25,0.88)_0%,rgba(8,32,25,0.74)_38%,rgba(8,32,25,0.08)_54%,rgba(8,32,25,0.05)_62%,rgba(8,32,25,0.72)_80%,rgba(8,32,25,0.9)_100%)]"
          aria-hidden="true"
        />

        {/* Copy. Below lg (Sara's phone hero, 2026-11-26): text and buttons at the top, the plot in the middle, the three
            sample numbers along the bottom (see the phone block further down) */}
        <div className="flex h-full flex-col px-5 pb-5 pt-28 sm:px-8 sm:pt-32 lg:px-12 lg:pb-8 lg:pt-[clamp(130px,18vh,210px)]">
          <div className="max-w-[40rem]">
            <h1
              id="hero-title"
              // Phones (< 640 px): 38 px, two lines on most phones (was 44 px, three lines at 360)
              className="hero-title text-[2.375rem] leading-[0.98] text-balance tracking-[-0.03em] text-white sm:text-[clamp(2.75rem,7.4vw,5.75rem)] sm:text-wrap"
            >
              Check the plots you're considering
            </h1>
            <p className="hero-sub mt-4 max-w-[34rem] text-base leading-relaxed text-pretty text-on-dark/85 sm:mt-6 sm:text-lg">
              {/* Shorter on phones (4 lines instead of 5–6), so the buttons and the field stay in view */}
              <span className="sm:hidden">
                Outline each plot on your shortlist. We read ten years of satellite records on floods, sinking ground and
                height, then find similar plots nearby.
              </span>
              <span className="hidden sm:inline">
                Outline each plot on your shortlist, anywhere in Romania. LandHorizon reads ten years of satellite records
                and tells you, in plain words, whether it has flooded, whether the ground is sinking, and how high it sits
                above the nearest stream or drainage channel. Then find similar plots nearby.
              </span>
            </p>
            {/* Phones: both buttons as wide as the text column, tile on the right. Desktop: one button and a link */}
            <div className="hero-cta mt-6 flex flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch sm:mt-8">
              <Button href="/report" size="lg" className="max-sm:justify-between">
                Get report
              </Button>
              <Button href="#checks" variant="glass" size="lg" className="max-sm:justify-between lg:hidden">
                What's in a report
              </Button>
              {/* Desktop: one button and a quiet link, not the usual pair of buttons */}
              <a
                href="#checks"
                className="group hidden items-center gap-2 px-2 py-3 text-[1.0625rem] font-medium text-on-dark underline-offset-[6px] hover:underline lg:inline-flex"
              >
                See a sample report
                <ArrowDown weight="bold" className="size-4 transition-transform duration-300 group-hover:translate-y-0.5" aria-hidden="true" />
              </a>
            </div>
          </div>
          {/* Sample label as a map legend, desktop only (lg: absolute against the frame, bottom-left, one line). Below lg
              the legend sits under the phone numbers instead. */}
          {anchors && (
            <p className="hero-tag pointer-events-none mt-5 flex items-center justify-center gap-3.5 text-[0.75rem] max-lg:hidden lg:justify-start lg:gap-3 lg:text-[0.8125rem] [text-shadow:0_1px_12px_rgba(8,32,25,0.7)] lg:absolute lg:bottom-4 lg:left-[55px] lg:mt-0 lg:items-center lg:[@media(min-height:820px)]:bottom-8">
              <span aria-hidden="true" className="h-[13px] w-[22px] shrink-0 -skew-x-[28deg] border-[1.5px] border-lime bg-lime/25 lg:h-3 lg:w-5" />
              <span className="flex flex-col gap-0.5 lg:flex-row lg:gap-3">
                <span className="font-medium text-white">Sample plot</span>
                {/* Phones: the short wording, so it stays on one line next to the swatch */}
                <span className="whitespace-nowrap text-on-dark-soft lg:hidden">Illustrative values, not a real report</span>
                <span className="hidden text-on-dark-soft lg:inline">Values on this photo are illustrative, not a real report</span>
              </span>
            </p>
          )}
        </div>

        {/* Survey callout, anchored to the plot's real top-right corner (desktop) */}
        {anchors && (
          <div className="hero-pinned pointer-events-none absolute inset-0 hidden lg:block">
            {(() => {
              const width = clamp(anchors.b.x - 740, 300, 470)
              return (
                <div className="absolute" style={{ left: anchors.b.x - width, top: anchors.b.y, width }}>
                  <span className="callout-dot absolute -right-[5px] -top-[5px] size-2.5 rounded-full bg-lime shadow-[0_0_0_4px_rgba(197,245,74,0.25)]" />
                  <span className="callout-line-y dots-y absolute bottom-0 right-0 h-[84px] translate-x-px text-white/80" />
                  <span className="callout-line-x dots-x absolute -top-[85px] left-0 w-full origin-right text-white/80" />
                  <div className="callout-text absolute -top-[96px] left-0 flex w-full -translate-y-full justify-between gap-6 [text-shadow:0_1px_16px_rgba(8,32,25,0.6)]">
                    <div>
                      <p className="tabular font-display text-[2.75rem] leading-none text-white">
                        +<span data-count="height">2.4</span> m
                      </p>
                      <p className="mt-2 text-[0.9375rem] text-on-dark">above the nearest stream</p>
                    </div>
                    <div className="text-right">
                      <p className="tabular font-display text-[2.75rem] leading-none text-white">
                        <span data-count="floods">2</span> floods
                      </p>
                      <p className="mt-2 text-[0.9375rem] text-on-dark">seen here since 2016</p>
                    </div>
                  </div>
                </div>
              )
            })()}

            {/* Right edge: an L-shaped line (down, then right) to the ground movement value */}
            <div
              className="absolute"
              style={{
                left: anchors.mid.x,
                top: anchors.mid.y,
                width: Math.max(anchors.w - 136 - anchors.mid.x, 240),
                height: clamp(anchors.h - 56 - anchors.mid.y, 60, 120),
              }}
            >
              <span className="callout-dot absolute -left-[5px] -top-[5px] size-2.5 rounded-full bg-lime shadow-[0_0_0_4px_rgba(197,245,74,0.25)]" />
              <span className="callout-drop dots-y absolute left-0 top-0 h-full -translate-x-px text-white/70" />
              <span className="callout-run dots-x absolute -bottom-px left-0 w-full origin-left text-white/70" />
              <div className="callout-text absolute bottom-4 right-0 text-right [text-shadow:0_1px_16px_rgba(8,32,25,0.6)]">
                <p className="tabular font-display text-[2.75rem] leading-none text-white">
                  −<span data-count="ground">1.1</span> mm
                </p>
                <p className="mt-2 text-[0.9375rem] text-on-dark">ground movement a year, stable</p>
              </div>
            </div>

          </div>
        )}

        {/* Phones and tablets (the desktop callouts don't fit): the three sample numbers along the bottom of the photo,
            a dotted line from the middle one up to the plot, and the "Sample plot" legend. Counts up with the desktop ones
            (same data-count attributes). Sara's phone hero, 2026-11-26. */}
        {anchors && (
          <div className="hero-pinned pointer-events-none absolute inset-0 lg:hidden">
            {anchors.p.y < anchors.h - phoneH - 50 && (
              <>
                <span
                  className="phone-line dots-y absolute -translate-x-1/2 text-white/80"
                  style={{ left: anchors.p.x, top: anchors.p.y, height: anchors.h - phoneH - 26 - anchors.p.y }}
                  aria-hidden="true"
                />
                <span
                  className="phone-dot absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime shadow-[0_0_0_4px_rgba(197,245,74,0.25)]"
                  style={{ left: anchors.p.x, top: anchors.p.y }}
                  aria-hidden="true"
                />
              </>
            )}
            <div
              ref={phoneStats}
              className="absolute inset-x-5 bottom-[18px] text-white [text-shadow:0_1px_14px_rgba(8,32,25,0.75)] sm:inset-x-8"
            >
              <dl className="grid grid-cols-[repeat(3,auto)] justify-between gap-2.5 border-t border-white/25 pt-3">
                {[
                  { value: <>+<span data-count="height">2.4</span> m</>, label: 'above the stream' },
                  { value: <><span data-count="floods">2</span> floods</>, label: 'since 2016' },
                  { value: <>−<span data-count="ground">1.1</span> mm</>, label: 'a year, stable' },
                ].map(({ value, label }) => (
                  <div key={label} className="phone-stat flex flex-col-reverse">
                    <dt className="mt-1 text-[0.75rem] leading-snug text-on-dark">{label}</dt>
                    <dd className="tabular whitespace-nowrap font-display text-[clamp(1.25rem,6.2vw,1.625rem)] leading-none">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="phone-stat mt-3 flex items-center justify-center gap-2 text-[0.75rem]">
                <span aria-hidden="true" className="h-2.5 w-[18px] -skew-x-[28deg] border-[1.5px] border-lime bg-lime/25" />
                <span className="font-medium">Sample plot</span>
                <span className="text-on-dark">illustrative values</span>
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
