import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Buildings, SolarPanel, Warehouse } from '@phosphor-icons/react'
import { gsap, prefersReducedMotion, useGSAP } from '../lib/gsap'

type Point = [number, number]

/*
 * `plot` is a real parcel on each photo, in image pixels: the field at the edge of the estate, the warehouse
 * footprint, a block of the solar park (its row ends and row starts are the two real edges). It draws itself when the card opens on hover
 * (desktop with a mouse). If you swap a photo, re-trace its plot.
 */
const PEOPLE = [
  {
    icon: Buildings,
    who: 'Property developers',
    use: 'residential',
    line: 'Check each plot on your shortlist for past floods and sinking ground.',
    img: '/images/residential-edge.webp',
    size: [1200, 800] as Point,
    plot: [[340, 190], [495, 215], [548, 265], [598, 395], [410, 445]] as Point[],
    alt: 'Aerial view of a housing estate at the edge of a large field, divided by a curving road',
    credit: 'Regard Vrai IDF',
  },
  {
    icon: Warehouse,
    who: 'Warehouse and road builders',
    use: 'industrial',
    line: 'See which parts of a large site have flooded or are sinking, and find similar sites nearby.',
    img: '/images/warehouse-fields.webp',
    size: [1200, 800] as Point,
    plot: [[305, 303], [485, 286], [595, 388], [597, 416], [365, 416], [300, 378]] as Point[],
    alt: 'Aerial view of a large warehouse complex and a road crossing open farmland',
    credit: 'Regard Vrai IDF',
  },
  {
    icon: SolarPanel,
    who: 'Solar park developers',
    use: 'solar',
    line: 'Panels stay for decades, so check the land has stayed dry and level.',
    img: '/images/solar-park.webp',
    size: [1200, 900] as Point,
    plot: [[365, 274], [481, 233], [740, 290], [775, 402], [607, 468]] as Point[],
    alt: 'Rows of solar panels on a grassy field beside a railway line, seen from above',
    credit: 'Andreas Gücklhorn',
  },
]

/*
 * Desktop: faint neighbouring parcels around the heading's plot, like the property lines on a land map (dotted
 * green-mid, fading out away from the heading). Boundaries in a 1240 × 440 box from the section's top edge; the
 * heading sits at about x 210–1030, y 144–290.
 */
const PARCEL_LINES = [
  '0,170 210,150 190,0',
  '1030,134 1240,120',
  '1030,134 1060,0',
  '0,300 215,290 230,440',
  '1032,282 1240,300',
  '1032,282 1010,440',
  '95,0 100,162',
  '0,232 212,225',
  '110,296 90,440',
  '615,0 612,140',
  '1031,210 1240,216',
  '1150,0 1162,124',
  '1145,292 1165,440',
  '420,0 410,145',
  '0,60 192,48',
  '1060,58 1240,70',
]

/* The same parcels carried on under the cards: a 1240 × 300 box whose top 156 px sit behind the cards' lower part,
   the rest in the section's bottom padding. Verticals stay clear of the gaps between the cards. */
const PARCEL_LINES_BOTTOM = [
  '0,196 380,206 760,198 1240,212',
  '0,262 300,272',
  '700,258 1240,250',
  '160,100 150,300',
  '330,120 345,300',
  '560,100 548,300',
  '700,110 712,258',
  '980,100 995,300',
  '1120,120 1108,300',
]

/* Beside the cards, in the page's side margins: 400 × 730 boxes the height of the heading + cards. x 400 (left) and
   x 0 (right) are the cards' outer edges, so the lines seem to come out from behind them. */
const PARCEL_LINES_LEFT = [
  '400,88 200,92 0,84',
  '400,300 260,296 0,310',
  '400,520 180,530 0,520',
  '400,690 230,700 0,690',
  '260,0 262,730',
  '120,92 110,730',
]
const PARCEL_LINES_RIGHT = [
  '0,110 200,104 400,112',
  '0,330 400,318',
  '0,560 150,570 400,560',
  '140,40 150,730',
  '290,0 280,730',
]

/* Phones and tablets (2026-11-29, Sara): the same land map behind the stacked cards, in % of the whole section (it
   stretches with it). Lines show only where nothing covers them: the strips above and below, the side gutters and
   beside the heading's plot; under the cards they run on as if behind them. */
const PARCEL_LINES_PHONE = [
  '0,3.5 34,2.6 100,4.2',
  '27,0 28.5,7',
  '71,0 70,6.5',
  '0,11.5 7,11.8',
  '93,12.5 100,12.2',
  '0,30 100,31.5',
  '0,52 100,50.5',
  '0,74 100,75',
  '0,96.5 46,97.4 100,95.8',
  '33,91 32,100',
  '79,92 80.5,100',
]

/* Dotted boundaries, green-mid, fading out through `mask` */
function Parcels({ lines, width = 1240, height, className, phone = false }: { lines: string[]; width?: number; height: number; className: string; phone?: boolean }) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`who-parcels pointer-events-none absolute ${phone ? 'lg:hidden' : 'hidden lg:block'} ${className}`}
      aria-hidden="true"
    >
      {lines.map((points) => (
        <polyline
          key={points}
          points={points}
          fill="none"
          stroke="var(--color-green-mid)"
          strokeOpacity={phone ? 0.5 : 0.7}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="0 6"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}

/* The heading's plot, in % of the heading box: uneven on purpose, like a real parcel */
const HEADING_PLOT: Point[] = [[0, 14], [96, 0], [100, 84], [3, 100]]

/*
 * Every screen size (phones since 2026-11-29, Sara): the heading sits inside a plot, outlined the way you draw one on
 * the plot page (soft lime fill, corner handles), centred. The corners can be dragged anywhere near the heading, like
 * moving a corner on the plot page (touch too: the handles have a 38 px hit area and no scrolling while dragged).
 * Its own component, so dragging re-renders only the heading.
 */
function PlotHeading() {
  const box = useRef<HTMLHeadingElement>(null)
  const [plot, setPlot] = useState(HEADING_PLOT)

  const move = (i: number) => (e: PointerEvent<HTMLSpanElement>) => {
    if (!box.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = box.current.getBoundingClientRect()
    const pct = (v: number) => Math.min(140, Math.max(-40, v)) // keeps a corner near the heading, off the cards
    const at: Point = [pct(((e.clientX - r.left) / r.width) * 100), pct(((e.clientY - r.top) / r.height) * 100)]
    setPlot((p) => p.map((q, j) => (j === i ? at : q)))
  }

  return (
    <h2
      id="who-title"
      ref={box}
      className="relative isolate mx-auto w-fit px-6 pb-6 pt-7 text-center text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[1.04] text-forest lg:px-12 lg:pb-9 lg:pt-10 lg:text-left"
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible"
        aria-hidden="true"
      >
        <polygon
          points={plot.join(' ')}
          fill="#e5f1b7" /* lime at 30 % over cream, but opaque so the parcel lines behind don't show through */
          stroke="var(--color-green-mid)"
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {plot.map(([x, y], i) => (
        <span
          key={i}
          onPointerDown={(e) => {
            e.preventDefault() // no text selection while dragging
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={move(i)}
          className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-[3px] border-2 border-green-mid bg-paper after:absolute after:-inset-3 active:cursor-grabbing"
          style={{ left: `${x}%`, top: `${y}%` }}
          aria-hidden="true"
        />
      ))}
      For developers choosing land
    </h2>
  )
}

/** Sets the parcel drift (-0.5…0.5) on the parcel layers only: on the section, every move restyled the whole section */
function drift(section: HTMLElement, px: string, py: string) {
  section.querySelectorAll<HTMLElement>('.who-parcels').forEach((el) => {
    el.style.setProperty('--px', px)
    el.style.setProperty('--py', py)
  })
}

export function Audiences() {
  const root = useRef<HTMLElement>(null)
  const pointer = useRef({ x: 0, y: 0, raf: 0 }) // the latest mouse position, applied once per frame

  useGSAP(
    () => {
      gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.who-card', {
          y: 60,
          opacity: 0,
          duration: 1.3,
          stagger: 0.14,
          ease: 'expo.out',
          scrollTrigger: { trigger: '.who-grid', start: 'top 80%' },
        })
        gsap.utils.toArray<HTMLElement>('.who-media').forEach((media) => {
          gsap.fromTo(
            media,
            { yPercent: -6 },
            { yPercent: 6, ease: 'none', scrollTrigger: { trigger: media, start: 'top bottom', end: 'bottom top', scrub: true } },
          )
        })
      })
    },
    { scope: root },
  )

  return (
    <section
      id="who"
      ref={root}
      aria-labelledby="who-title"
      // The parcel map drifts against the mouse, as if it floats under the cards (.who-parcels in styles.css)
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || prefersReducedMotion()) return
        const p = pointer.current
        const section = e.currentTarget
        p.x = e.clientX
        p.y = e.clientY
        p.raf ||= requestAnimationFrame(() => {
          p.raf = 0
          const r = section.getBoundingClientRect()
          drift(section, ((p.x - r.left) / r.width - 0.5).toFixed(3), ((p.y - r.top) / r.height - 0.5).toFixed(3))
        })
      }}
      onPointerLeave={(e) => {
        cancelAnimationFrame(pointer.current.raf)
        pointer.current.raf = 0
        drift(e.currentTarget, '0', '0')
      }}
      className="overflow-x-clip px-5 py-20 sm:px-8 sm:py-28 lg:px-12 lg:py-36">
      <div className="relative mx-auto max-w-[1240px]">
        <Parcels
          lines={PARCEL_LINES}
          height={440}
          className="inset-x-0 -top-36 h-[440px] w-full [mask-image:radial-gradient(ellipse_60%_75%_at_50%_50%,#000_45%,transparent_95%)]"
        />
        <Parcels
          lines={PARCEL_LINES_BOTTOM}
          height={300}
          className="inset-x-0 -bottom-36 h-[300px] w-full [mask-image:radial-gradient(ellipse_70%_100%_at_50%_0%,#000_45%,transparent_100%)]"
        />
        <Parcels
          lines={PARCEL_LINES_LEFT}
          width={400}
          height={730}
          className="inset-y-0 right-full w-[400px] [mask-composite:intersect] [mask-image:linear-gradient(to_left,#000_15%,transparent_90%),linear-gradient(to_bottom,transparent,#000_20%,#000_75%,transparent)]"
        />
        <Parcels
          lines={PARCEL_LINES_RIGHT}
          width={400}
          height={730}
          className="inset-y-0 left-full w-[400px] [mask-composite:intersect] [mask-image:linear-gradient(to_right,#000_15%,transparent_90%),linear-gradient(to_bottom,transparent,#000_20%,#000_75%,transparent)]"
        />
        <Parcels lines={PARCEL_LINES_PHONE} width={100} height={100} phone className="-inset-x-5 -inset-y-20 sm:-inset-x-8 sm:-inset-y-28" />
        <PlotHeading />

        {/* Desktop with a mouse: the hovered card opens wide over its neighbours (styles.css, "Audience cards") */}
        <ul className="who-grid mt-10 grid gap-4 sm:gap-5 md:grid-cols-3 lg:mt-16 lg:flex">
          {PEOPLE.map(({ icon: WhoIcon, who, use, line, img, size, plot, alt, credit }) => (
            <li
              key={who}
              // Phones: shorter cards (17 rem, was 460 px: the three took two screens); tablets and desktop as before
              className="who-card relative isolate flex min-h-[17rem] flex-col justify-end overflow-hidden rounded-xl bg-forest-deep p-5 text-on-dark sm:min-h-[520px] sm:p-6 lg:flex-1 lg:basis-0"
            >
              {/* The whole card opens the report with "What will you build?" already picked for these people */}
              <a href={`/report?use=${use}`} aria-label={`${who}: check a plot`} className="absolute inset-0 z-10 rounded-[inherit]" />
              <div className="who-media absolute inset-x-0 top-[-8%] -z-10 h-[116%]">
                <div className="who-zoom relative size-full">
                  <img
                    src={img}
                    alt={alt}
                    loading="lazy"
                    decoding="async"
                    width={size[0]}
                    height={size[1]}
                    className="size-full object-cover"
                  />
                  {/* Same box and centring as the photo (object-cover = xMidYMid slice), so the plot stays on its parcel */}
                  <svg
                    viewBox={`0 0 ${size[0]} ${size[1]}`}
                    preserveAspectRatio="xMidYMid slice"
                    className="absolute inset-0 size-full"
                    aria-hidden="true"
                  >
                    <polygon className="who-plot-fill" points={plot.join(' ')} fill="var(--color-lime)" />
                    <polygon
                      className="who-plot-line"
                      points={plot.join(' ')}
                      pathLength={1}
                      fill="none"
                      stroke="var(--color-lime)"
                      strokeWidth={4}
                      strokeLinejoin="round"
                    />
                    {plot.map(([x, y], i) => (
                      <rect
                        key={i}
                        className="who-plot-corner"
                        style={{ '--i': i } as CSSProperties}
                        x={x - 7}
                        y={y - 7}
                        width={14}
                        height={14}
                        rx={2}
                        fill="var(--color-paper)"
                        stroke="var(--color-lime)"
                        strokeWidth={4}
                      />
                    ))}
                  </svg>
                </div>
              </div>
              {/* Phones and tablets: darker, and from the top, because the text covers most of the shorter card (the warehouse
                  roofs left the title hard to read, Sara, 2026-11-29). Desktop keeps the lighter shade. */}
              <div
                className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(8,32,25,0.3)_0%,rgba(8,32,25,0.6)_45%,rgba(8,32,25,0.95)_100%)] lg:bg-[linear-gradient(180deg,rgba(8,32,25,0)_30%,rgba(8,32,25,0.55)_58%,rgba(8,32,25,0.94)_100%)]"
                aria-hidden="true"
              />
              <span className="who-tile absolute left-5 top-5 grid size-11 sm:left-6 sm:top-6 place-items-center rounded-xl bg-lime text-forest-deep">
                <WhoIcon weight="bold" className="size-5" aria-hidden="true" />
              </span>
              {/* Same legend as the hero's sample tag */}
              <span
                className="who-tag absolute right-5 top-6 flex sm:right-6 sm:top-7 items-center gap-2 text-[0.8125rem] text-white [text-shadow:0_1px_12px_rgba(8,32,25,0.7)]"
                aria-hidden="true"
              >
                <span className="h-3 w-5 -skew-x-[28deg] border-[1.5px] border-lime bg-lime/25" />
                Sample plot
              </span>
              <h3 className="text-[1.625rem] leading-tight text-white sm:text-[1.875rem]">{who}</h3>
              {/* A one-row grid, so the text can collapse to 0 height on the narrow cards (styles.css) */}
              <div className="who-more grid">
                <div className="min-h-0 overflow-hidden">
                  {/* Desktop: always three lines tall, so the titles end on one line when no card is hovered */}
                  <p className="mt-2 text-[0.9375rem] leading-relaxed text-on-dark-soft sm:mt-3 sm:text-base lg:min-h-[4.875rem]">{line}</p>
                  <p className="mt-3 text-[0.75rem] text-on-dark-soft/70 sm:mt-5">Photo: {credit}, Unsplash</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
