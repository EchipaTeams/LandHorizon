import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowBendDownLeft, ArrowDown, Check, Gauge, MagnifyingGlass, MapPin, Mountains, Waves, type Icon } from '@phosphor-icons/react'
import { gsap, prefersReducedMotion, ScrollTrigger, useGSAP } from '../lib/gsap'
import { Logo, SatelliteShape } from './Logo'

/* ---------- Sample data (synthetic, labelled as such in the UI) ---------- */

// The last ten full years (2026 isn't over yet), matching "reads ten years" in the hero and closing
const YEARS = Array.from({ length: 10 }, (_, i) => 2016 + i)
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const WET_ORDER = ['2016-3', '2021-2', '2021-3']
const WET = new Set(WET_ORDER)

// Cumulative ground movement in mm, quarterly 2016–2025, about -1.1 mm per year with seasonal wobble.
const MOVEMENT = Array.from({ length: 40 }, (_, i) => {
  const t = i / 4
  return -1.1 * t + 0.9 * Math.sin(i * 1.57) + 0.35 * Math.sin(i * 0.7)
})

/* ---------- Visuals ---------- */

function Tag() {
  return (
    <span className="sample-tag inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[3px] border border-forest/20 px-2 py-0.5 text-[0.75rem] font-medium text-ink-soft">
      <span className="size-1.5 rounded-full bg-green-mid" aria-hidden="true" />
      Sample plot
    </span>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="sample-card w-full max-w-[34rem] rounded-[4px] bg-paper p-4 text-forest shadow-[0_24px_48px_-28px_rgba(4,20,15,0.7),0_0_0_1px_rgba(4,20,15,0.08)] sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="font-medium">{title}</p>
        <Tag />
      </div>
      {children}
    </div>
  )
}

function FloodVisual() {
  return (
    <Card title="Flood history, 2016 to 2025">
      <div className="mt-5 flex items-end justify-between gap-4">
        <p className="font-display text-[1.875rem] leading-none sm:text-[2.25rem]">
          <span className="tabular">2</span> of <span className="tabular">10</span> years
        </p>
        <p className="whitespace-nowrap text-right text-[0.8125rem] leading-snug text-ink-mute">
          Last seen
          <br />
          <span className="font-medium text-forest">April 2021</span>
        </p>
      </div>
      <div className="mt-5 overflow-x-auto" role="img" aria-label="Grid of months from 2016 to 2025. Water was detected in April 2016 and in March and April 2021.">
        <FloodGrid />
      </div>
      <p className="mt-4 flex items-center gap-2 text-[0.8125rem] text-ink-mute">
        <span className="size-2.5 rounded-[1px] bg-water-deep" aria-hidden="true" /> Standing water detected
        <span className="ml-3 size-2.5 rounded-[1px] bg-cream-soft" aria-hidden="true" /> No flood date
      </p>
    </Card>
  )
}

/** The sample plot's months, 2016–2025. Also used by the report sheet in How it works. */
export function FloodGrid({ className = 'gap-1 sm:min-w-[300px] sm:grid-cols-[2.5rem_repeat(12,minmax(0,1fr))]' }: { className?: string }) {
  return (
    <div className={`flood-grid grid grid-cols-[2rem_repeat(12,minmax(0,1fr))] text-[0.6875rem] text-ink-mute ${className}`}>
      <span />
      {MONTHS.map((m, i) => (
        <span key={i} className="text-center">
          {m}
        </span>
      ))}
      {YEARS.map((y) => (
        <Row key={y} year={y} />
      ))}
    </div>
  )
}

/* The grid animates as one block (desktop: "Flood grid" in styles.css; phones: "Six answers on phones"; How it works:
   its own timeline), never one animation per cell: 132 of them froze slower laptops. --w orders the wet months. */
function Row({ year }: { year: number }) {
  return (
    <>
      <span className="tabular self-center">{year}</span>
      {MONTHS.map((_, m) => {
        const key = `${year}-${m}`
        const wet = WET.has(key)
        return (
          <span
            key={m}
            style={{ '--w': WET_ORDER.indexOf(key) } as CSSProperties}
            className={`flood-cell aspect-square rounded-[1px] ${wet ? 'flood-wet bg-water-deep' : 'bg-cream-soft'}`}
          />
        )
      })}
    </>
  )
}

function MovementVisual() {
  const W = 480
  const H = 170
  const pad = { l: 34, r: 18, t: 10, b: 22 }
  // A wide scale on purpose: on a -12..2 axis, 11 mm in ten years looked like a plunge next to the word "Stable"
  const min = -30
  const max = 5
  const x = (i: number) => pad.l + (i / (MOVEMENT.length - 1)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + ((max - v) / (max - min)) * (H - pad.t - pad.b)
  const d = MOVEMENT.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return (
    <Card title="Ground movement, 2016 to 2025">
      <div className="mt-5 flex items-end justify-between gap-4">
        <p className="font-display text-[1.875rem] leading-none sm:text-[2.25rem]">
          <span className="tabular">−1.1</span> <span className="text-[1.25rem]">mm per year</span>
        </p>
        <p className="rounded-[3px] bg-lime/60 px-2 py-0.5 text-[0.8125rem] font-medium">Stable</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full" role="img" aria-label="Line chart: the ground on the sample plot has moved down about 10 millimetres in total since 2016, roughly 1.1 millimetres a year.">
        {[0, -10, -20, -30].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#0d2e23" strokeOpacity={v === 0 ? 0.35 : 0.1} strokeDasharray={v === 0 ? '4 4' : undefined} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" className="tabular fill-ink-mute">
              {v}
            </text>
          </g>
        ))}
        {[2016, 2019, 2022, 2025].map((yr) => (
          <text key={yr} x={x((yr - 2016) * 4.33)} y={H - 4} fontSize="11" textAnchor="middle" className="tabular fill-ink-mute">
            {yr}
          </text>
        ))}
        <path className="move-line" d={d} fill="none" stroke="#186b54" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" pathLength={1} />
        <circle cx={x(MOVEMENT.length - 1)} cy={y(MOVEMENT[MOVEMENT.length - 1])} r="4.5" fill="#c5f54a" stroke="#0d2e23" strokeWidth="1.5" className="move-dot" />
      </svg>
      <p className="mt-1 text-[0.8125rem] text-ink-mute">Millimetres since 2016; below zero is down, and under 2 mm a year is stable.</p>
    </Card>
  )
}

function HeightVisual() {
  // Cross-section: stream on the left, bank rising to the plot on the right.
  const ground =
    'M0,150 C40,150 60,152 84,156 L118,156 C140,156 150,140 176,124 C214,100 250,96 290,92 C330,88 360,86 400,85 L480,84'
  return (
    <Card title="Height above the nearest stream">
      <div className="mt-5 flex items-end justify-between gap-4">
        <p className="font-display text-[1.875rem] leading-none sm:text-[2.25rem]">
          <span className="tabular">+2.4</span> <span className="text-[1.25rem]">m</span>
        </p>
        <p className="whitespace-nowrap text-right text-[0.8125rem] leading-snug text-ink-mute">
          Stream is
          <br />
          <span className="tabular font-medium text-forest">380 m</span> away
        </p>
      </div>
      <svg viewBox="0 0 480 190" className="mt-4 w-full" role="img" aria-label="Cross-section: the sample plot sits 2.4 metres above the nearest stream's normal level, 380 metres from the stream.">
        <defs>
          {/* Survey-drawing hatch for the ground, like an engineer's cross-section */}
          <pattern id="soil-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" stroke="#0d2e23" strokeOpacity="0.16" strokeWidth="1" />
          </pattern>
        </defs>
        <path d={`${ground} L480,190 L0,190 Z`} fill="#f3efe5" />
        <path d={`${ground} L480,190 L0,190 Z`} fill="url(#soil-hatch)" />
        {/* stream */}
        <path className="height-water" d="M0,132 L112,132 L118,156 C90,156 50,152 0,150 Z" fill="#9cc0da" />
        <line x1="0" x2="480" y1="132" y2="132" stroke="#3f7fb0" strokeDasharray="3 4" strokeOpacity="0.8" />
        <text x="8" y="124" fontSize="11" fill="#2b5f86">normal stream level</text>
        <path d={ground} fill="none" stroke="#0d2e23" strokeOpacity="0.55" strokeWidth="1.5" />
        {/* plot */}
        <path className="height-plot" d="M330,88 C360,86 380,85.5 420,84.8" fill="none" stroke="#9bd12a" strokeWidth="7" strokeLinecap="round" />
        <text x="372" y="72" fontSize="12" fill="#0d2e23" textAnchor="middle" fontWeight="500">your plot</text>
        {/* dimension */}
        <g className="height-dim">
          <line x1="440" x2="440" y1="132" y2="86" stroke="#0d2e23" strokeWidth="1.25" />
          <line x1="434" x2="446" y1="132" y2="132" stroke="#0d2e23" strokeWidth="1.25" />
          <line x1="434" x2="446" y1="86" y2="86" stroke="#0d2e23" strokeWidth="1.25" />
          <text x="430" y="114" fontSize="12" fill="#0d2e23" fontWeight="500" textAnchor="end">2.4 m</text>
        </g>
        <line x1="112" x2="375" y1="176" y2="176" stroke="#0d2e23" strokeOpacity="0.4" strokeDasharray="2 3" />
        <text x="244" y="172" fontSize="11" textAnchor="middle" className="fill-ink-mute">380 m</text>
      </svg>
      <p className="mt-1 text-[0.8125rem] text-ink-mute">Copernicus 30 m elevation model, not to scale.</p>
    </Card>
  )
}

const LEVELS = ['Low', 'Medium', 'High'] as const

function LikelihoodVisual() {
  const rows: { label: string; icon: Icon; level: (typeof LEVELS)[number]; note: string }[] = [
    { label: 'Flooding', icon: Waves, level: 'Medium', note: 'Water in 2 of 10 springs, low ground nearby' },
    { label: 'Ground movement', icon: ArrowDown, level: 'Low', note: 'Steady, under 2 mm a year' },
  ]
  return (
    <Card title="Likelihood it happens again">
      <ul className="mt-5 space-y-5">
        {rows.map(({ label, icon: RowIcon, level, note }) => (
          <li key={label}>
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-medium">
                <RowIcon weight="bold" className="size-4 text-green-mid" aria-hidden="true" />
                {label}
              </p>
              <p className="text-[0.8125rem] text-ink-mute">{note}</p>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-px" role="img" aria-label={`${label}: ${level} likelihood`}>
              {LEVELS.map((l) => {
                const on = l === level
                return (
                  <span
                    key={l}
                    // No transition utility here: the light-up is a CSS transition in styles.css ("Six answers" cards),
                    // and a second one on the same properties would fight it (before 2026-11-29 GSAP did it, and a CSS
                    // transition made "Medium" stay pale).
                    // The flooding level uses a slightly deeper, calmer river blue so white text reaches 5.3:1
                    // (water-deep is 4.3:1). Tuned by eye with Sara on 2026-11-24: catchy, but not too vibrant.
                    className={`like-seg flex h-10 items-center justify-center first:rounded-l-[3px] last:rounded-r-[3px] text-[0.875rem] font-medium ${
                      on
                        ? `like-on ${label === 'Flooding' ? 'bg-[#3e7095] text-white' : 'bg-lime text-forest-deep'}`
                        : 'bg-cream text-ink-mute/70'
                    }`}
                  >
                    {l}
                  </span>
                )
              })}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 border-t border-forest/10 pt-4 text-[0.8125rem] leading-relaxed text-ink-mute">
        Medium means it has happened here and could again: a likelihood, not a promise.
      </p>
    </Card>
  )
}

// The sample plot's distances, judged with the API's standard limits for homes (LIMITS.residential in api/display.ts)
const PLACES: { kind: string; name?: string; km: number; limit: number }[] = [
  { kind: 'Town of 10,000+', name: 'Galați', km: 14.2, limit: 25 },
  { kind: 'Main road', km: 1.6, limit: 3 },
  { kind: 'Food shop or market', km: 2.3, limit: 5 },
]
// The report's log ruler, 0.1 km to the 50 km search radius (onRuler in api/display.ts)
const onScale = (km: number) => (Math.log10(km / 0.1) / Math.log10(50 / 0.1)) * 100

function LocationVisual() {
  return (
    <Card title="Distances for building homes">
      {/* The switch drops under the number on phones */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <p className="whitespace-nowrap font-display text-[1.875rem] leading-none sm:text-[2.25rem]">
          <span className="tabular">3</span> <span className="text-[1.25rem]">of 3 limits met</span>
        </p>
        {/* The report's Homes / Industry / Solar switch, as a picture */}
        <p className="inline-flex shrink-0 rounded-[7px] bg-cream p-0.5 text-[0.75rem] font-medium" aria-label="Picked: homes. Also: industry, solar">
          <span className="rounded-[5px] bg-forest px-2 py-0.5 text-on-dark">Homes</span>
          <span className="px-2 py-0.5 text-ink-soft">Industry</span>
          <span className="px-2 py-0.5 text-ink-soft">Solar</span>
        </p>
      </div>
      <ul className="mt-5 space-y-2">
        {PLACES.map(({ kind, name, km, limit }, i) => (
          <li key={kind}>
            <p className="flex items-baseline justify-between gap-3 text-[0.875rem]">
              <span className="min-w-0 truncate">
                {kind}
                {name && <span className="text-ink-mute"> · {name}</span>}
              </span>
              <span className="tabular shrink-0 font-medium">{km.toFixed(1)} km</span>
            </p>
            {/* The limit as a shaded band from 0 to "within", the plot's distance as a dot inside it */}
            <div className="relative mb-5 mt-1.5 h-3" role="img" aria-label={`${km} km, inside the limit of ${limit} km`}>
              <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-forest/20" />
              <span className="absolute left-0 top-1/2 h-2 -translate-y-1/2 rounded-[2px] bg-green-mid/20" style={{ width: `${onScale(limit)}%` }} />
              <span className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-forest/60" style={{ left: `${onScale(limit)}%` }} />
              <span
                className="loc-dot absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-green-mid"
                style={{ left: `${onScale(km)}%`, '--i': i } as CSSProperties}
              />
              {/* The limit in words under its tick, kept inside the card at the right end (as in the report) */}
              <span
                aria-hidden="true"
                className="tabular absolute top-full mt-1 whitespace-nowrap text-[0.75rem] text-ink-soft"
                style={{ left: `${onScale(limit)}%`, translate: onScale(limit) > 85 ? '-100% 0' : '-50% 0' }}
              >
                within {limit} km
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[0.8125rem] text-ink-mute">Straight-line distances from OpenStreetMap. Solar also gets a check of the land&apos;s slope.</p>
    </Card>
  )
}

// Three squares near the sample plot: higher above the stream, no water seen (the report lists up to five)
const BETTER = [
  { km: 1.4, height: 4.3 },
  { km: 2.8, height: 5.5 },
  { km: 4.6, height: 3.6 },
]

function NearbyVisual() {
  return (
    <Card title="Better plots nearby">
      <div className="mt-5 flex items-end justify-between gap-4">
        <p className="font-display text-[1.875rem] leading-none sm:text-[2.25rem]">
          <span className="tabular">3</span> <span className="text-[1.25rem]">within 5 km</span>
        </p>
        <p className="whitespace-nowrap text-right text-[0.8125rem] leading-snug text-ink-mute">
          Searched
          <br />
          <span className="tabular font-medium text-forest">10 km</span> around
        </p>
      </div>
      <ol className="mt-5 space-y-2">
        {BETTER.map(({ km, height }, i) => (
          <li key={km} className="near-row rounded-[4px] border border-forest/15 px-3 py-2.5" style={{ '--i': i } as CSSProperties}>
            <p className="flex items-center gap-3">
              {/* The same numbered pin as on the report's map */}
              <span className="tabular grid size-6 shrink-0 place-items-center rounded-full border border-forest-deep text-[0.75rem] font-semibold">{i + 1}</span>
              <span className="tabular text-[0.875rem] font-medium">
                {km.toFixed(1)} km away · {(height - 2.4).toFixed(1)} m higher
              </span>
            </p>
            <p className="tabular mt-1.5 grid grid-cols-[1.4fr_1fr_1fr] gap-2 text-[0.75rem] leading-snug sm:pl-9">
              <span><span className="block text-ink-mute">Flood</span>No water seen</span>
              <span><span className="block text-ink-mute">Height</span>{height.toFixed(1)} m</span>
              <span><span className="block text-ink-mute">Ground</span>Stable</span>
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[0.8125rem] text-ink-mute">Squares of 3 ha, a little larger than the plot. Each opens its own report.</p>
    </Card>
  )
}

/* ---------- Section ---------- */

const CHECKS: {
  id: string
  icon: Icon
  nav: string
  /** Short name on the phone chips */
  chip: string
  title: string
  body: string
  points: [string, string]
  Visual: () => React.ReactElement
  /** Backdrop photo behind the sample card (credits in public/images/CREDITS.md) */
  photo: string
}[] = [
  {
    id: 'flood',
    icon: Waves,
    nav: 'Flood history',
    chip: 'Flood',
    title: 'Has this plot flooded?',
    body: 'We list every month since 2016 when radar saw standing water on your plot.',
    points: ['Radar sees through cloud', 'Dates you can check locally'],
    Visual: FloodVisual,
    photo: '/images/checks-flood.webp',
  },
  {
    id: 'movement',
    icon: ArrowDown,
    nav: 'Ground movement',
    chip: 'Ground',
    title: 'Is the ground sinking?',
    body: 'Sentinel-1 radar measures the ground rising or sinking, as one yearly rate for your plot.',
    points: ['Millimetres per year', 'The trend since 2016'],
    Visual: MovementVisual,
    photo: '/images/checks-ground.webp',
  },
  {
    id: 'height',
    icon: Mountains,
    nav: 'Height above stream',
    chip: 'Height',
    title: 'How high above the nearest stream?',
    body: 'We measure how high your plot sits above the nearest stream or drainage channel.',
    points: ['Height in metres', 'Distance to the stream'],
    Visual: HeightVisual,
    photo: '/images/checks-height.webp',
  },
  {
    id: 'future',
    icon: Gauge,
    nav: 'Future likelihood',
    chip: 'Future',
    title: 'Will it happen again?',
    body: "From the plot's history and where it sits, we estimate how likely each hazard is to come back.",
    points: ['Low, medium or high', 'The reasons for each level'],
    Visual: LikelihoodVisual,
    photo: '/images/checks-future.webp',
  },
  {
    id: 'location',
    icon: MapPin,
    nav: 'Location',
    chip: 'Location',
    title: 'Is the place right for what you build?',
    body: 'Pick homes, industry or solar, and we measure how far the plot is from towns, main roads, shops and power lines.',
    points: ['Limits for each use', 'Move a limit to set your own'],
    Visual: LocationVisual,
    photo: '/images/residential-edge.webp',
  },
  {
    id: 'nearby',
    icon: MagnifyingGlass,
    nav: 'Better plots nearby',
    chip: 'Nearby',
    title: 'Is there a better plot nearby?',
    body: 'We look within 10 km for places a little larger, higher above the stream and with no flood seen.',
    points: ['Up to five, shown on the map', 'Each opens its own report'],
    Visual: NearbyVisual,
    photo: '/images/sunset-fields.webp',
  },
]

/**
 * Phones and tablets (below lg): the six answers are one swipe row picked with these chips. The chips own the
 * "which answer" state, so a swipe re-renders six buttons, not the charts. Its scroll handler
 * also writes each slide's --p (0..1, how far it has arrived), which the slide's data follows in CSS
 * ("Six answers on phones" in styles.css).
 */
function AnswerChips({ row }: { row: React.RefObject<HTMLDivElement | null> }) {
  const [active, setActive] = useState(0)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = row.current
    if (!el) return
    const slides = [...el.children] as HTMLElement[]
    let frame = 0
    // The sample cards are on screen (the first card nearly whole): only then may a slide's data play
    let seen = false
    const update = () => {
      frame = 0
      const step = slides[1].offsetLeft - slides[0].offsetLeft
      if (!step) return // hidden (desktop): nothing to follow
      const at = el.scrollLeft / step
      // --at: where the chip highlight is (follows the thumb); --d: each slide's signed distance (-1..1), for the depth
      const strip = nav.current
      strip?.style.setProperty('--at', at.toFixed(3))
      // Six chips don't fit a phone: the strip scrolls with the swipe, keeping the highlighted chip in the middle
      const chip = strip?.querySelector('button')
      if (strip && chip && strip.scrollWidth > strip.clientWidth) {
        strip.scrollLeft = 4 + at * (chip.offsetWidth + 4) + chip.offsetWidth / 2 - strip.clientWidth / 2
      }
      slides.forEach((s, i) => {
        const d = Math.max(-1, Math.min(1, i - at))
        const p = 1 - Math.abs(d)
        s.style.setProperty('--p', p.toFixed(3))
        s.style.setProperty('--d', d.toFixed(3))
        // .is-on plays the slide's data (styles.css, "Six answers" cards; only with .ans-anim, i.e. motion allowed):
        // once it has nearly arrived, and reset once it has nearly left, so it plays again when you come back
        if (seen && p > 0.85) s.classList.add('is-on')
        else if (p < 0.15) s.classList.remove('is-on')
      })
      setActive(Math.round(at))
    }
    const onScroll = () => (frame ||= requestAnimationFrame(update))
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        seen = true
        io.disconnect()
        update()
      },
      { threshold: 0.8 },
    )
    io.observe(slides[0].querySelector('.check-visual')!)
    update()
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
      io.disconnect()
    }
  }, [row])
  const go = (i: number) => {
    const el = row.current
    if (el) el.scrollTo({ left: i * ((el.children[1] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }
  return (
    // Scrolls sideways when the chips don't fit (phones); on tablets they share the width
    <nav ref={nav} aria-label="Answers" className="sticky top-[5.5rem] z-20 overflow-x-auto rounded-[10px] bg-cream-soft p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="relative grid w-max min-w-full auto-cols-[minmax(5.25rem,1fr)] grid-flow-col gap-1">
        {/* One highlight that glides between the chips with the swipe, instead of jumping */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-[calc((100%-1.25rem)/6)] translate-x-[calc(var(--at,0)*(100%+0.25rem))] rounded-[7px] bg-forest"
        />
        {CHECKS.map(({ id, chip }, i) => (
          <button
            key={id}
            type="button"
            onClick={() => go(i)}
            aria-current={active === i ? 'true' : undefined}
            style={{ '--i': i } as CSSProperties}
            className="answer-chip relative flex h-11 items-center justify-center gap-1.5 rounded-[7px] text-[0.875rem] font-medium transition-[scale] duration-300 active:scale-[0.97]"
          >
            {active === i && <span className="size-1.5 rounded-full bg-lime" aria-hidden="true" />}
            {chip}
          </button>
        ))}
      </div>
    </nav>
  )
}

/* ---------- Desktop: a sample of the report itself ---------- */

// data-plot.webp is cut from hero-fields.webp at this box (CREDITS.md), so the hero's plot outline fits it as is
const PLOT_POINTS = '1888,705 2075,740 1445,1330 1262,1312'

/**
 * Desktop (2026-11-27): the six answers shown as the report people get, laid out like a printed sheet: header,
 * plot photo and summary, then the same cards as the report page. Two columns, the right one starting lower, so it
 * reads as a zigzag rather than a grid of six. Values are the landing's sample plot.
 */
/** How to read each card, in plain words. Shown beside the card on hover or keyboard focus ("Sample sheet notes" in styles.css) */
const NOTES: Record<string, { q: string; a: string; how: string }> = {
  flood: { q: 'Has it flooded?', a: 'Yes, twice.', how: 'Each square is one month. Blue means the radar saw standing water.' },
  movement: { q: 'Is the ground sinking?', a: 'Barely.', how: 'The ground since 2016; about 1 mm down a year is stable.' },
  height: { q: 'Is it high enough?', a: '2.4 m above the nearest stream.', how: 'A side view: the stream on the left, your plot on the right.' },
  future: { q: 'Will it happen again?', a: 'Flooding is possible.', how: 'The bar shows how likely each one is: low, medium or high.' },
  location: { q: 'Is the place right?', a: 'Yes, for homes.', how: 'Each line is a distance. The dot sits inside the shaded limit.' },
  nearby: { q: 'Is there a better plot?', a: 'Three, within 5 km.', how: 'Higher above the stream, with no flood seen. Each opens its own report.' },
}

/** A margin note: a survey line from the card, its lime dot, then the text, revealed by a lime scan */
function Note({ id, side }: { id: string; side: 'left' | 'right' }) {
  const { q, a, how } = NOTES[id]
  return (
    <div className={`sheet-note note-${side} pointer-events-none absolute top-1/2 flex w-[17.5rem] -translate-y-1/2 items-center ${side === 'left' ? 'right-full flex-row-reverse' : 'left-full'}`}>
      <span className="note-line dots-x w-12 shrink-0 text-forest/40" />
      <span className="note-dot size-2 shrink-0 rounded-full bg-lime ring-2 ring-forest/70" />
      <div className={`note-body relative min-w-0 flex-1 px-3 ${side === 'left' ? 'text-right' : ''}`}>
        <div className="note-text">
          <p className="text-[0.875rem] font-medium text-ink-mute">{q}</p>
          <p className="mt-1 font-display text-[1.625rem] leading-tight text-forest">{a}</p>
          <p className="mt-1.5 text-[0.9375rem] leading-snug text-ink-soft">{how}</p>
        </div>
        <span className="note-scan" />
      </div>
    </div>
  )
}

function SampleSheet() {
  const column = (ids: string[], side: 'left' | 'right') =>
    CHECKS.filter((c) => ids.includes(c.id)).map(({ id, Visual }) => (
      // Focusable, so the note also opens from the keyboard
      <div key={id} data-check={id} tabIndex={0} className="relative rounded-[4px]">
        <Visual />
        <Note id={id} side={side} />
      </div>
    ))
  return (
    <div className="relative mx-auto mt-16 max-w-[min(920px,calc(100%-22rem))]">
      <div className="sample-sheet rounded-[6px] border border-forest/10 bg-white p-10 text-forest shadow-[0_40px_80px_-40px_rgba(4,20,15,0.4)] [&_.sample-card]:max-w-none [&_.sample-card]:border [&_.sample-card]:border-forest/15 [&_.sample-card]:shadow-none [&_.sample-tag]:hidden">
        <header className="flex items-center justify-between border-b border-forest/15 pb-4">
          <Logo className="text-[1.05rem] text-forest" gap="gap-3" />
          <p className="text-[0.8125rem] text-ink-soft">Plot report · Sample</p>
        </header>

        <div className="mt-6 grid grid-cols-[16rem_minmax(0,1fr)] items-center gap-8">
          <figure className="relative aspect-[4/3] overflow-hidden rounded-[4px] bg-forest-deep">
            <img src="/images/data-plot.webp" alt="" width={800} height={600} loading="lazy" decoding="async" className="absolute inset-0 size-full" />
            <svg viewBox="1180 640 980 735" className="absolute inset-0 size-full" aria-hidden="true">
              <polygon points={PLOT_POINTS} fill="none" stroke="var(--color-lime)" strokeWidth="9" strokeLinejoin="round" />
            </svg>
          </figure>
          <div>
            <h3 className="font-display text-[2rem] leading-tight">Plot report</h3>
            <p className="mt-1 text-ink-soft">
              A plot of <span className="tabular font-medium text-forest">2.2 ha</span> in the Galați pilot area.
            </p>
            <p className="mt-4 max-w-[36rem] text-[1.0625rem] leading-relaxed">
              Flooded in 2 of the last 10 years. The ground is stable. The plot sits 2.4 m above the nearest stream.
            </p>
            <p className="mt-2 text-[0.8125rem] font-medium text-green-mid">Records 2016 to 2025 from Sentinel-1 radar and the EU ground and elevation maps</p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-2 items-start gap-6">
          <div className="space-y-6">{column(['flood', 'height', 'location'], 'left')}</div>
          <div className="space-y-6">
            {/* The hint fills the gap that staggers the right column (same 7 rem drop as before, with space-y-6) */}
            <p className="flex h-[5.5rem] items-center gap-3 font-display text-[1.5rem] leading-tight text-green-mid">
              <ArrowBendDownLeft weight="bold" className="size-7 shrink-0 text-forest" aria-hidden="true" />
              Hover any chart to read it in plain words
            </p>
            {column(['movement', 'future', 'nearby'], 'right')}
          </div>
        </div>

        <p className="mt-8 border-t border-forest/15 pt-4 text-[0.75rem] text-ink-mute">
          Sample report with illustrative values. LandHorizon is a screening tool, not a geotechnical study or land survey.
        </p>
      </div>
    </div>
  )
}

/* ---------- The orbit in the sheet's top-right corner (desktop) ---------- */

// One ellipse, tilted, centred near the corner, so only its lower sweep crosses the sheet (in a 760 × 420 box at the
// top right). Measured at 1440: the lower sweep runs from t = 0 (left end, beside the heading) to t ≈ 0.29 (right edge).
const ORBIT_C = [620, -30] // high enough that the lowest point (~190 px) stays above the first answer's title
const ORBIT_R = [520, 190]
const orbitPath = (rx: number, ry: number) =>
  `M${ORBIT_C[0] - rx} ${ORBIT_C[1]} A${rx} ${ry} 0 1 0 ${ORBIT_C[0] + rx} ${ORBIT_C[1]} A${rx} ${ry} 0 1 0 ${ORBIT_C[0] - rx} ${ORBIT_C[1]}`
const SAT_FROM = 0 // where the satellite is as the sheet arrives (the left end, beside the heading) and where it has
const SAT_TO = 0.2 // got to as you scroll on (past the middle of the lower sweep)

function SheetOrbit() {
  const ref = useRef<SVGSVGElement>(null)

  useGSAP(
    () => {
      const svg = ref.current!
      const path = svg.querySelector<SVGPathElement>('.co-path')!
      const sat = svg.querySelector<SVGGElement>('.co-sat')!
      const len = path.getTotalLength()
      // Places the satellite at t along the orbit, turned along its direction of travel
      const place = (t: number) => {
        const d = (((t % 1) + 1) % 1) * len
        const a = path.getPointAtLength(d)
        const b = path.getPointAtLength((d + 1) % len)
        const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
        sat.setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${angle}) scale(1.35)`)
      }
      place((SAT_FROM + SAT_TO) / 2) // still picture: reduced motion, or before the scroll trigger runs
      gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
        const at = { t: SAT_FROM }
        place(at.t)
        gsap.to(at, {
          t: SAT_TO,
          ease: 'none',
          onUpdate: () => place(at.t),
          scrollTrigger: { trigger: svg, start: 'top bottom', end: 'bottom top', scrub: 0.8 },
        })
      })
    },
    { scope: ref },
  )

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 hidden h-[420px] overflow-hidden rounded-t-(--radius-frame) lg:block" aria-hidden="true">
      <svg ref={ref} viewBox="0 0 760 420" className="absolute right-0 top-0 h-[420px] w-[760px]">
        <g transform={`rotate(-14 ${ORBIT_C[0]} ${ORBIT_C[1]})`} fill="none" strokeLinecap="round">
          <path d={orbitPath(ORBIT_R[0] - 150, ORBIT_R[1] - 62)} stroke="#186b54" strokeOpacity={0.16} strokeWidth={1.4} strokeDasharray="0.5 7" />
          <path className="co-path" d={orbitPath(ORBIT_R[0], ORBIT_R[1])} stroke="#186b54" strokeOpacity={0.28} strokeWidth={1.4} strokeDasharray="0.5 7" />
          <g className="co-sat text-green-mid" opacity={0.6}>
            <SatelliteShape />
          </g>
        </g>
      </svg>
    </div>
  )
}

export function Checks() {
  const root = useRef<HTMLElement>(null)
  const row = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      // Phones and tablets: the first slide's photo settles as the row scrolls in (--in, styles.css); each slide's data
      // plays once it has arrived and is on screen (AnswerChips adds .is-on)
      mm.add('(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)', () => {
        const el = row.current
        if (!el) return
        const slides = [...el.children] as HTMLElement[]
        el.classList.add('swipe-anim')
        slides.forEach((s) => s.classList.add('ans-anim'))
        ScrollTrigger.create({ trigger: el, start: 'top 75%', once: true, onEnter: () => el.classList.add('is-in') })
        return () => {
          el.classList.remove('swipe-anim', 'is-in')
          slides.forEach((s) => s.classList.remove('ans-anim', 'is-on'))
        }
      })
      mm.add('(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)', () => {
        // Phones: chapter change, the section rises over the previous one, which steps back behind it. Desktop (since
        // 2026-11-27) has the sample report printing out of its slot instead: the slide-over is a common template move
        const sheet = root.current
        const prev = sheet?.previousElementSibling
        // Promote both to GPU layers while the sheet moves: without this the browser repaints both whole sections on
        // every scroll frame (profiled: ~89% less raster work), which made the flood card stutter as it came in.
        // Only during the transition: kept on all the time, the sheet alone held a ~1550 x 3760 px layer (2026-11-27).
        ScrollTrigger.create({
          trigger: sheet,
          start: 'top bottom',
          end: 'top 20%',
          onToggle: ({ isActive }) => {
            gsap.set(sheet, { willChange: isActive ? 'transform' : 'auto' })
            if (prev) gsap.set(prev, { willChange: isActive ? 'transform, opacity' : 'auto' })
          },
        })
        gsap.from(sheet, {
          y: 140,
          ease: 'none',
          scrollTrigger: { trigger: sheet, start: 'top bottom', end: 'top 25%', scrub: true },
        })
        if (prev) {
          gsap.to(prev, {
            scale: 0.96,
            opacity: 0.45,
            transformOrigin: '50% 100%',
            ease: 'none',
            scrollTrigger: { trigger: sheet, start: 'top 90%', end: 'top 20%', scrub: true },
          })
        }
      })
      /* Desktop: the sample report just sits there, complete. It's the calm beat before How it works (whose L unfolds
         into the screen), so its only motion is each card playing its own data as you reach it. */
      mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
        // Page change: the curved horizon flattens as the section comes up, its lime glow fading (follows the scroll)
        const q0 = gsap.utils.selector(root)
        gsap
          .timeline({ scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'top 35%', scrub: 0.4 } })
          .fromTo(q0('.horizon-cap'), { scaleY: 1 }, { scaleY: 0, ease: 'power1.out', duration: 1 }, 0)
          .fromTo(q0('.horizon-glow'), { opacity: 1 }, { opacity: 0, ease: 'power1.in', duration: 0.8 }, 0)
        // Each card plays its own data once it is fully on screen (its middle at 70 % of the screen), as one class
        // switch: the timings live in styles.css ("Six answers" cards), shared with phones
        const cards = [...root.current!.querySelectorAll<HTMLElement>('.sample-sheet [data-check]')]
        cards.forEach((card) => {
          card.classList.add('ans-anim')
          ScrollTrigger.create({ trigger: card, start: 'center 70%', once: true, onEnter: () => card.classList.add('is-on') })
        })
        return () => cards.forEach((card) => card.classList.remove('ans-anim', 'is-on'))
      })
    },
    { scope: root },
  )

  return (
    <section
      id="checks"
      ref={root}
      aria-labelledby="checks-title"
      className="relative z-10 mx-3 -mt-16 rounded-(--radius-frame) bg-paper px-5 pb-20 shadow-[0_-30px_80px_-40px_rgba(8,32,25,0.35)] sm:mx-4 sm:px-8 sm:pb-28 lg:mx-6 lg:-mt-24 lg:px-12 lg:pb-36"
    >
      {/* Desktop: the section's top edge arrives curved like the horizon seen from orbit and flattens as it scrolls in.
          A cap in the page colour cuts the curve; GSAP squashes it (scaleY 1 → 0, compositor only). Flat by default. */}
      <svg aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none" className="horizon-cap pointer-events-none absolute inset-x-0 top-0 z-20 hidden h-60 w-full origin-top scale-y-0 overflow-visible lg:block">
        <path d="M0 0 H100 V10 A50 10 0 0 0 0 10 Z" fill="var(--color-cream)" />
        {/* The glow along the edge, like the atmosphere on the Earth's rim; fades as the horizon flattens */}
        <path className="horizon-glow" d="M100 10 A50 10 0 0 0 0 10" fill="none" stroke="var(--color-lime)" strokeWidth="2" vectorEffect="non-scaling-stroke" opacity="0" style={{ filter: 'drop-shadow(0 0 6px rgb(197 245 74 / 0.8))' }} />
      </svg>
      <SheetOrbit />
      <div className="relative mx-auto max-w-[1240px]">
        <div className="grid gap-6 pt-16 sm:pt-20 lg:grid-cols-2 lg:items-end lg:gap-20">
          <h2 id="checks-title" className="text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[1.04] text-forest">
            {/* Desktop: two lines, the second indented like a tab under the first */}
            <span className="lg:block">Six answers</span> <span className="lg:block lg:pl-[1.25em]">in every report</span>
          </h2>
        </div>

        {/* Desktop: a sample of the report itself */}
        <div className="hidden lg:block">
          <SampleSheet />
        </div>

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 lg:hidden">
          {/* Phones and tablets (Sara, 2026-11-29): the top of the desktop sample sheet, so the swipe cards below read
              as the pages of one report. Same plot photo, title and summary as SampleSheet. */}
          <div className="mb-2 rounded-[6px] border border-forest/10 bg-white p-4 text-forest shadow-[0_24px_48px_-32px_rgba(4,20,15,0.45)]">
            <p className="text-[0.75rem] text-ink-soft">Plot report · Sample</p>
            <div className="mt-3 grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <figure className="relative aspect-[4/3] overflow-hidden rounded-[4px] bg-forest-deep">
                <img src="/images/data-plot.webp" alt="" width={800} height={600} loading="lazy" decoding="async" className="absolute inset-0 size-full" />
                <svg viewBox="1180 640 980 735" className="absolute inset-0 size-full" aria-hidden="true">
                  <polygon points={PLOT_POINTS} fill="none" stroke="var(--color-lime)" strokeWidth="12" strokeLinejoin="round" />
                </svg>
              </figure>
              <div>
                <h3 className="font-display text-[1.375rem] leading-tight">Plot report</h3>
                <p className="mt-0.5 text-[0.8125rem] text-ink-soft">
                  <span className="tabular font-medium text-forest">2.2 ha</span> in the Galați pilot area
                </p>
              </div>
            </div>
            <p className="mt-3 text-[0.9375rem] leading-relaxed">
              Flooded in 2 of the last 10 years. The ground is stable. The plot sits 2.4 m above the nearest stream.
            </p>
          </div>

          <AnswerChips row={row} />

          {/* One answer at a time, swiped or picked with the chips. The slides share three grid rows (subgrid), so card,
              text and checks start at the same height on every slide, whatever its card's size. */}
          <div
            ref={row}
            className="swipe-row grid snap-x snap-mandatory auto-cols-[100%] grid-flow-col grid-rows-[repeat(3,auto)] gap-x-5 overflow-x-auto"
          >
            {CHECKS.map(({ id, title, body, points, Visual, photo }) => (
              <article
                key={id}
                id={`check-${id}`}
                aria-labelledby={`check-${id}-title`}
                className="row-span-3 grid snap-start grid-rows-subgrid scroll-mt-28"
              >
                {/* One block, so the text sits right under its title */}
                <div className="swipe-text">
                  <h3 id={`check-${id}-title`} className="mt-5 text-[clamp(1.875rem,3.4vw,2.75rem)] leading-[1.08] text-forest">
                    {title}
                  </h3>
                  <p className="mt-2 max-w-[38rem] text-base leading-relaxed text-ink-soft sm:mt-4 sm:text-lg">{body}</p>
                </div>

                {/* Real land behind each sample card, dimmed so the card stays the focus. It leads the slide, at the tallest
                    card's height (the subgrid row), with the card centred in it. */}
                <div className="check-visual relative isolate order-first flex min-h-[380px] items-center justify-center overflow-hidden rounded-xl bg-forest-deep px-2.5 py-5 sm:min-h-[440px] sm:px-10 sm:py-10">
                  <img
                    src={photo}
                    alt=""
                    width={1600}
                    height={800}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 -z-10 size-full object-cover"
                  />
                  <span aria-hidden="true" className="absolute inset-0 -z-10 bg-forest-deep/55" />
                  <Visual />
                </div>

                <ul className="swipe-checks mt-4 grid gap-x-8 gap-y-3 sm:mt-6 sm:grid-cols-2">
                  {points.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 border-t border-forest/15 pt-3 text-[0.9375rem] leading-snug text-forest">
                      <Check weight="bold" className="mt-0.5 size-4 shrink-0 text-green-mid" aria-hidden="true" />
                      {p}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
