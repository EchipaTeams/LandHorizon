import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowUpRight, MagnifyingGlass, Waves } from '@phosphor-icons/react'
import {
  ANSWERS, day, floodGrid, formatHa, formatKm, groundNote, heightGain, locationShort, locationVerdict, meaning, noSimilar, SIMILAR_INTRO,
  SIMILAR_MAX_HA, solarShort, squareAnswers, statusOf, TRACKS, upper, type Answer, type AnswerId, type Evidence, type Location,
  type Square, type Status,
} from '../api/display'
import { Fold, LABEL, StatusChip } from './Bits'
import type { Report } from '../lib/account'
import { GroundChart, HeightChart } from './Charts'
import { FloodStrip, type Floods } from './Floods'
import { LocationBody } from './Location'
import { SolarBody } from './Solar'
import type { Use } from './ReportPage'
import { at, card, outlineBtn, longDate } from './ui'
import { read, write } from '../lib/account'
import { gsap, prefersReducedMotion } from '../lib/gsap'

/** The one-line disclaimer (the PDF says the same at more length: sheet.ts) */
export const DISCLAIMER =
  "Informational demo, not professional advice, no guarantee. Not flagged doesn't mean safe. Check with the authorities or an expert before buying or building."

/** A finished check: a menu of the buyer's questions (a bookmark tab each), and the chosen question's
 *  whole answer under the menu. Flood shows first; nothing needs pressing to read an answer. */
export function ReportView({ report, saved, hint, use, floods, onFloods, onRun, onDraw, similar, browsing, phone = false, actions }: {
  report: Report
  saved: boolean
  hint: ReactNode
  use: Use
  floods: Floods
  onFloods: () => void
  onRun: () => void
  onDraw: () => void
  /** The "Better plots nearby" section (POST /similar); left out on such a square's own report */
  similar?: SimilarProps
  /** This report is one of the better plots: where it came from, and the way back */
  browsing?: Browsing
  /** The phone layout: the answers as stations on a survey line you swipe along (Transect) */
  phone?: boolean
  /** Phone: copy link, PDF and its language, which the desktop keeps under the panel; they go on the last page */
  actions?: ReactNode
}) {
  const d = report.data
  // While the flood map plays: the date on the map, so the calendar can ring its month
  const current = floods.at === 'on' ? floods.map.floods.features[floods.index].properties.date : undefined
  const stops: Stop[] = ANSWERS.map(({ id, short, question, of }) => {
    const a = of(d)
    return {
      id,
      short,
      q: question,
      answer: a.status === 'unknown' ? 'Not measured here' : a.value,
      status: statusOf(id, d, a),
      extra: id === 'flood' && <FloodStrip d={d} floods={floods} onToggle={onFloods} />,
      body: <AnswerBody a={a} visual={<AnswerVisual id={id} d={d} current={current} />} full />,
    }
  })
  // Reports saved before 6 Dec 2026 have no location
  if (d.location) stops.push(locationStop(d, d.location, use))
  // Always a tab: without likelihood (a report from before 10 Dec, or a server not yet redeployed) it says so, with no
  // chip: Unknown means the satellites couldn't see, not that the server didn't answer
  const l = d.likelihood
  stops.push({
    id: 'likely',
    short: 'Likely',
    q: 'How likely is it to happen again?',
    answer: l ? `Flooding ${l.flood.level} · ground ${l.ground.level}` : 'Not in this report',
    status: null,
    // No verdict (no chip, not in the tally), but a High level gets the "!" on its tab and station: worth a look
    alert: l?.flood.level === 'high' || l?.ground.level === 'high',
    body: l ? <LikelihoodBody l={l} /> : (
      <p className="mt-3 text-[0.9375rem] leading-relaxed text-forest">
        The server that made this report doesn't send the likelihood yet. Reports from the updated server show it here, and a saved report shows it once checked again.
      </p>
    ),
  })
  // Not on a better plot's own report
  if (similar) stops.push({ id: 'nearby', short: 'Nearby', q: 'Are there better plots nearby?', answer: nearbyShort(report, similar.state), status: null, body: <SimilarPlots report={report} {...similar} /> })
  const where = (
    <p className="text-[0.875rem] text-ink-mute">
      {browsing ? 'This square' : 'Your plot'} · <span className="tabular font-medium text-forest">{formatHa(d.plot.area_ha)}</span>
      {report.place && <> · near {report.place}</>}
      {report.mock && <span className="ml-2 font-semibold text-[#b3261e]">MOCK</span>}
    </p>
  )
  const again = saved && (
    <p className="mt-1.5 flex items-center gap-2 text-[0.875rem] text-ink-mute">
      Saved report, checked on {longDate(report.at)}
      <button type="button" onClick={onRun} className="cursor-pointer font-medium text-green-mid underline underline-offset-2 hover:text-forest max-lg:py-2">
        Check again
      </button>
    </p>
  )
  const banner = browsing && (
    <p className="mb-4 flex items-center gap-2.5 rounded-[4px] border border-forest/15 bg-paper/60 px-3 py-2 text-[0.875rem] max-lg:mb-2 max-lg:py-1">
      {/* The same numbered pin as on the map and in the list */}
      <span aria-hidden="true" className="tabular grid size-6 shrink-0 place-items-center rounded-full border border-forest-deep bg-forest-deep text-[0.75rem] font-semibold text-on-dark">
        {browsing.n}
      </span>
      <span className="font-medium">Better plot {browsing.n} of {browsing.total}</span>
      <button type="button" onClick={browsing.onBack} className="ml-auto inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-green-mid underline underline-offset-2 hover:text-forest max-lg:h-11">
        <ArrowLeft weight="bold" className="size-3.5" aria-hidden="true" />
        Back to your plot
      </button>
    </p>
  )
  const disclaimer = (
    <p className="mt-5 text-[0.8125rem] leading-relaxed text-ink-mute">
      {DISCLAIMER} <a href="/privacy" className="underline underline-offset-2 hover:text-forest">Privacy</a>
    </p>
  )

  if (phone)
    return (
      <section aria-label="Report" className="flex min-h-0 flex-1 flex-col">
        <div data-grab className="lh-in shrink-0 touch-none px-4">
          {hint}
          {banner}
          {where}
          {again}
          <h1 className="sr-only">What the satellites saw</h1>
        </div>
        <Transect
          // The flood map is playing: the sheet drops to its line of stations, so the water gets the screen
          low={floods.at === 'on'}
          stops={stops}
          summary={tally(stops)}
          end={
            <>
              <Meaning d={d} phone />
              <div className="mt-6 space-y-2.5">
                {actions}
                {!browsing && <button type="button" onClick={onDraw} className={`${outlineBtn} w-full`}>Check another plot</button>}
              </div>
              {disclaimer}
            </>
          }
        />
      </section>
    )

  return (
    <section aria-label="Report">
      {hint}
      <div className="lh-in">
      {banner}
      {where}
      {again}
      <h1 className="mt-2 text-[2.5rem] leading-[1.02] tracking-[-0.02em]">What the satellites saw</h1>
      </div>

      <Sections stops={stops} />
      <Meaning d={d} />
      {/* Not on a better plot's report: there the way on is "Back to your plot" at the top */}
      {!browsing && (
        <div style={at(300)} className="lh-fade mt-6">
          <button type="button" onClick={onDraw} className={`${outlineBtn} w-full`}>Check another plot</button>
        </div>
      )}
      {disclaimer}
    </section>
  )
}

const LEVELS = ['low', 'medium', 'high'] as const

/** The Likely tab, "Likelihood it happens again" (the API's likelihood, 10 Dec 2026): the landing's Low / Medium / High
 *  bars, lit by the level. Unknown lights none. It counts what was recorded; it is not a forecast. */
function LikelihoodBody({ l }: { l: NonNullable<Evidence['likelihood']> }) {
  const rows = [['Flooding', Waves, l.flood], ['Ground movement', ArrowDown, l.ground]] as const
  return (
    <>
      <ul className="mt-4 space-y-5">
        {rows.map(([label, Icon, { level, reasons }]) => (
          <li key={label}>
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-medium">
                <Icon weight="bold" className="size-4 text-green-mid" aria-hidden="true" />
                {label}
              </p>
              {level === 'unknown' && <StatusChip status="incomplete" />}
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-px" role="img" aria-label={level === 'unknown' ? `${label}: likelihood unknown` : `${label}: ${level} likelihood`}>
              {LEVELS.map((s) => (
                <span
                  key={s}
                  className={`flex h-10 items-center justify-center text-[0.875rem] font-medium first:rounded-l-[3px] last:rounded-r-[3px] ${
                    s === level ? (label === 'Flooding' ? 'bg-[#3e7095] text-white' : 'bg-lime text-forest-deep') : 'bg-cream text-ink-mute/70'
                  }`}
                >
                  {upper(s)}
                </span>
              ))}
            </div>
            <ul className="mt-2.5 space-y-1 text-[0.8125rem] leading-relaxed text-ink-mute">
              {reasons.map((r) => <li key={r}>{upper(r)}.</li>)}
            </ul>
          </li>
        ))}
      </ul>
      <p className="mt-5 border-t border-forest/10 pt-4 text-[0.8125rem] leading-relaxed text-ink-mute">
        This counts what was recorded. It is not a forecast.
      </p>
    </>
  )
}

function locationStop(d: Evidence, loc: Location, use: Use): Stop {
  const t = use.track
  const rules = t ? use.limits[t] : []
  return {
    id: 'location',
    short: 'Location',
    q: t ? `Is the location right for ${TRACKS[t].toLowerCase()}?` : 'Is the location right?',
    answer: locationShort(loc, t, rules),
    status: t ? locationVerdict(loc, t, rules).status : null,
    body: (
      <>
        <LocationBody loc={loc} {...use} />
        {/* Solar's land answer, under its distances: a seventh tab wouldn't fit the 480px panel. Reports and APIs from
            before 10 Dec 2026 have no solar */}
        {t === 'solar' && d.solar && (
          <>
            <h3 className="mt-6 flex items-center gap-2 font-sans text-[0.9375rem] font-medium tracking-normal">
              Is the land right for solar? <StatusChip status={d.solar.verdict.status} />
            </h3>
            <p className="mt-1 text-[0.9375rem] text-forest">{solarShort(d.solar)}</p>
            <SolarBody s={d.solar} />
          </>
        )}
      </>
    ),
  }
}

/** alert: the "!" on an answer with no verdict (Likely, when a level is High) */
type Stop = { id: string; short: string; q: string; answer: string; status: Status | null; alert?: boolean; extra?: ReactNode; body: ReactNode }

/** The report's menu, as bookmarks: a tab per question, named only (the verdict is in the card's header). Tabs not
 *  chosen float above the card as small bubbles (same rounding all round); the chosen one drops onto the card and is
 *  one piece with it (same paper, the card's border stops where the tab is), flaring outward at its foot (".lh-tab-on"
 *  in styles.css). The row is inset so the card keeps its rounded top corners, and the gap between tabs equals the
 *  flare's width, so nothing overlaps. Sticks to the top of the panel while the answer scrolls. Arrow keys, Home and
 *  End move between tabs. */
/** Each tab's width: whole pixels (a fractional edge puts the foot's rounding a pixel off), its name plus ~8px a side.
 *  All even, like the 12px gaps, so the centred row lands on whole pixels too. Six fit the 480px panel with 22px to spare
 *  each side, so the card's top corners stay in view. */
export const TAB_W: Record<string, number> = { flood: 52, height: 58, ground: 64, location: 72, likely: 52, nearby: 62 }
/** The tab row, a tab and the answer card, shared with the loading view (ReportPage) so both have the same shape */
export const tabRow = 'sticky -top-4 z-10 -mx-2 mt-4 grid items-end justify-center gap-3 bg-cream px-[calc(0.5rem+22px)] pt-1.5'
export const tabCols = (ids: string[]) => ({ gridTemplateColumns: ids.map((id) => `${TAB_W[id] ?? 64}px`).join(' ') })
export const tabLook = (on: boolean) =>
  `relative flex items-center justify-center border border-forest/15 text-[0.8125rem] leading-tight ${on ? 'lh-tab-on z-10 -mb-px h-[37px] rounded-t-[14px] border-b-0 bg-paper pb-px font-semibold text-forest' : 'mb-1 h-[30px] rounded-[14px] bg-cream-soft font-medium text-ink-soft'}`
export const answerCard = 'rounded-[14px] border border-forest/15 bg-paper text-forest shadow-[0_24px_48px_-28px_rgba(4,20,15,0.7)]'

function Sections({ stops }: { stops: Stop[] }) {
  const [id, setId] = useState(stops[0].id)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const i = Math.max(0, stops.findIndex((s) => s.id === id))
  const cur = stops[i]
  const n = stops.length
  const go = (to: number) => {
    setId(stops[to].id)
    tabs.current[to]?.focus()
  }
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    go(to)
  }
  // One box around tabs and card: the tabs stick only while their card is in view, not over the sections below it
  return (
    <div>
      <div role="tablist" aria-label="Report sections" onKeyDown={onKey} className={tabRow} style={tabCols(stops.map((s) => s.id))}>
        {stops.map((s, k) => {
          const on = k === i
          return (
            <button
              key={s.id}
              ref={(el) => { tabs.current[k] = el }}
              type="button"
              role="tab"
              id={`tab-${s.id}`}
              aria-selected={on}
              aria-controls={`answer-${s.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setId(s.id)}
              className={`${tabLook(on)} cursor-pointer motion-safe:transition-colors ${on ? '' : 'hover:bg-paper/60'}`}
            >
              {s.short}
              {/* Something found: a "!" badge on the tab's corner (inline it would widen a full row and push the open
                  tab's foot off the card's rounded corner). Flagged answers are marked, and Likely when a level is High */}
              {(s.status === 'flagged' || s.alert) && (
                <span aria-hidden="true" className="absolute -left-1.5 -top-1.5 grid size-3.5 place-items-center rounded-full bg-forest text-[0.5625rem] font-bold leading-none text-lime ring-2 ring-cream">
                  !
                </span>
              )}
              {s.status && <span className="sr-only">: {LABEL[s.status]}</span>}
              {s.alert && <span className="sr-only">: high</span>}
            </button>
          )
        })}
      </div>

      {/* Remounted on every switch: the card fades in and its numbers and charts play again */}
      <div key={cur.id} role="tabpanel" id={`answer-${cur.id}`} aria-labelledby={`tab-${cur.id}`} className="lh-swap">
        <div className={answerCard}>
          <div className="flex items-center gap-4 px-4 py-3.5">
            <h2 className="min-w-0 flex-1 font-sans text-[1rem] font-medium tracking-normal">
              <span className="block text-[0.8125rem] font-normal text-ink-mute">{cur.q}</span>
              <span className={`mt-0.5 block text-[1.0625rem] leading-snug ${cur.status === 'incomplete' ? 'text-ink-soft' : ''}`}>
                <Rolling text={cur.answer} delay={80} />
              </span>
            </h2>
            {cur.status && <StatusChip status={cur.status} />}
          </div>
          {cur.extra}
          <div className="border-t border-forest/10 px-4 pb-4 pt-1">{cur.body}</div>
        </div>
      </div>
    </div>
  )
}

/** The summary station's answer: how many answers found something, and how many the satellites couldn't measure */
function tally(stops: Stop[]) {
  const flagged = stops.filter((s) => s.status === 'flagged').length
  const unknown = stops.filter((s) => s.status === 'incomplete').length
  return [flagged && `${flagged} flagged`, unknown && `${unknown} unknown`].filter(Boolean).join(' · ') || 'Nothing flagged'
}

const hatchDot = 'bg-[repeating-linear-gradient(135deg,rgba(13,46,35,0.28)_0_1.5px,transparent_1.5px_4px)]'

type Mark = 'alert' | 'fine' | 'unknown' | 'none' | 'end'
const markOf = (s: Stop, end: boolean): Mark =>
  end ? 'end' : s.status === 'flagged' || s.alert ? 'alert' : s.status === 'incomplete' ? 'unknown' : s.status ? 'fine' : 'none'

/** A station's mark on the survey line: its status at a glance (the desktop tab's "!" when something was found). An
 *  answer with no verdict (Location with no pick, Nearby, Likely) gets a dash, not an empty ring that reads as fine.
 *  small: the legend's copy */
function StationDot({ mark, small = false }: { mark: Mark; small?: boolean }) {
  const ring = `grid place-items-center rounded-full ${small ? 'size-3.5' : 'size-[22px]'}`
  const dot = small ? 'size-1.5' : 'size-2'
  if (mark === 'alert') return <span className={`${ring} bg-forest font-bold leading-none text-lime ${small ? 'text-[0.5rem]' : 'text-[0.6875rem]'}`}>!</span>
  if (mark === 'unknown') return <span className={`${ring} bg-paper ${hatchDot} ring-1 ring-forest/30`} />
  if (mark === 'fine') return <span className={`${ring} bg-paper ring-[1.5px] ring-green-mid`}><span className={`${dot} rounded-full bg-green-mid`} /></span>
  if (mark === 'none') return <span className={`${ring} bg-paper ring-[1.5px] ring-forest/30`}><span className={`${small ? 'w-1.5' : 'w-2'} h-[1.5px] rounded-full bg-forest/45`} /></span>
  return <span className={`${ring} bg-paper ring-[1.5px] ring-forest/30`}><span className={`${dot} rounded-[1.5px] bg-forest`} /></span>
}

const LEGEND: [Mark, string][] = [['alert', 'Worth a look'], ['fine', 'Not flagged'], ['unknown', 'Unknown'], ['none', 'No verdict']]

// The phone report's first time in this browser: the marks' legend under the stations, and one nudge of the pages
const PHONE_INTRO_KEY = 'landhorizon.phone-intro'

/** Phone: the report as a transect. Every answer is a station on a dotted survey line, its status on its mark, so the
 *  whole verdict reads at once without opening anything. Under the line, one page per answer, side by side: swipe
 *  between them (native scroll-snap) or tap a station. The lime marker rides the line with the swipe itself, 1:1 with
 *  the finger (gsap.quickSetter on scroll, so it also follows a fling or a tap's glide). The last station is the summary:
 *  what it means, the PDF and the link. Arrow keys, Home and End move between stations, like the desktop tabs. */
function Transect({ stops, summary, end, low }: { stops: Stop[]; summary: string; end: ReactNode; low: boolean }) {
  const pager = useRef<HTMLDivElement>(null)
  const marker = useRef<HTMLSpanElement>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const [i, setI] = useState(0)
  // How deep the peek reaches: under the tallest page head (question, answer, the flood page's Watch button), the same on
  // every page so swiping never moves the sheet. A long answer on a narrow phone makes it deeper, never cut.
  const [depth, setDepth] = useState(120)
  const pages: Stop[] = [...stops, { id: 'summary', short: 'Summary', q: 'What this means for you', answer: summary, status: null, body: end }]
  const n = pages.length
  const [first] = useState(() => !read(PHONE_INTRO_KEY, false))

  useLayoutEffect(() => {
    const p = pager.current!
    const setX = gsap.quickSetter(marker.current, 'xPercent')
    const onScroll = () => {
      const at = p.scrollLeft / p.clientWidth
      setX(at * 100)
      setI(Math.round(at))
    }
    onScroll()
    p.addEventListener('scroll', onScroll, { passive: true })
    const heads = [...p.querySelectorAll<HTMLElement>('[data-head]')]
    const measure = () => setDepth(Math.ceil(Math.max(...heads.map((h) => h.offsetTop + h.offsetHeight))))
    const ro = new ResizeObserver(measure)
    heads.forEach((h) => ro.observe(h))
    // The swipe hint, first report only: the pages slide ~24px toward the next one and back, once, the marker with them.
    // On the pages' x, not scrollLeft, which scroll-snap would pull back. Any touch ends it at once.
    let nudge: gsap.core.Tween | undefined
    const stop = () => nudge?.progress(1)
    if (first) {
      write(PHONE_INTRO_KEY, true)
      if (!prefersReducedMotion()) {
        const kids = [...p.children]
        const shift = { x: 0 }
        nudge = gsap.to(shift, {
          x: 24, duration: 0.45, ease: 'power2.inOut', yoyo: true, repeat: 1, delay: 1,
          onUpdate: () => (gsap.set(kids, { x: -shift.x }), setX(((p.scrollLeft + shift.x) / p.clientWidth) * 100)),
          onComplete: () => (gsap.set(kids, { clearProps: 'transform' }), onScroll()),
        })
        p.addEventListener('pointerdown', stop, { once: true })
      }
    }
    return () => (p.removeEventListener('scroll', onScroll), p.removeEventListener('pointerdown', stop), stop(), ro.disconnect())
  }, [first])

  const go = (k: number, focus = false) => {
    const p = pager.current!
    p.scrollTo({ left: k * p.clientWidth, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
    if (focus) tabs.current[k]?.focus({ preventScroll: true })
  }
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowRight: Math.min(n - 1, i + 1), ArrowLeft: Math.max(0, i - 1), Home: 0, End: n - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    go(to, true)
  }

  return (
    <>
      <div data-grab role="tablist" aria-label="Report sections" onKeyDown={onKey} className="relative mt-2 grid shrink-0 touch-none px-2" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        <span aria-hidden="true" className="dots-x absolute top-[14px] text-green-mid/45" style={{ left: `calc(0.5rem + (100% - 1rem) / ${n * 2})`, right: `calc(0.5rem + (100% - 1rem) / ${n * 2})` }} />
        {/* One column wide, so xPercent 100 is exactly one station along */}
        <span ref={marker} aria-hidden="true" className="pointer-events-none absolute left-2 top-0 flex justify-center" style={{ width: `calc((100% - 1rem) / ${n})` }}>
          <span className="size-[30px] rounded-full bg-lime shadow-[0_4px_12px_-4px_rgba(122,170,20,0.7)]" />
        </span>
        {pages.map((s, k) => {
          const on = k === i
          return (
            <button
              key={s.id}
              ref={(el) => { tabs.current[k] = el }}
              type="button"
              role="tab"
              id={`station-${s.id}`}
              aria-selected={on}
              aria-controls={`page-${s.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => go(k)}
              className="relative flex h-[54px] cursor-pointer flex-col items-center gap-1 pt-1 outline-offset-[-2px]"
            >
              <StationDot mark={markOf(s, k === n - 1)} />
              <span className={`text-[clamp(0.625rem,3.05vw,0.71875rem)] leading-none tracking-[-0.01em] whitespace-nowrap transition-colors duration-200 ${on ? 'font-semibold text-forest' : 'font-medium text-ink-mute'}`}>{s.short}</span>
              {s.status && <span className="sr-only">: {LABEL[s.status]}</span>}
              {s.alert && <span className="sr-only">: high</span>}
            </button>
          )
        })}
      </div>
      {first && (
        <ul aria-label="What the marks mean" className="flex shrink-0 flex-wrap justify-center gap-x-3 gap-y-1 px-4 pb-1 text-[0.6875rem] leading-none text-ink-mute">
          {LEGEND.map(([m, label]) => (
            <li key={m} className="flex items-center gap-1"><span aria-hidden="true"><StationDot mark={m} small /></span>{label}</li>
          ))}
        </ul>
      )}

      {/* The sheet's peek ends at the same depth on every page (the flood page's Watch button fits), so swiping between
          stations never moves the sheet. The loading view puts it at the same depth, so nothing moves when answers land */}
      <div className="relative flex min-h-0 flex-1 flex-col">
      <span data-peek-end={low ? 0 : depth} aria-hidden="true" className="pointer-events-none absolute inset-x-0" style={{ top: low ? 0 : depth }} />
      <div ref={pager} className="swipe-row flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden">
        {pages.map((s, k) => (
          <div
            key={s.id}
            role="tabpanel"
            id={`page-${s.id}`}
            aria-labelledby={`station-${s.id}`}
            inert={k !== i}
            className="relative w-full shrink-0 snap-start snap-always overflow-y-hidden overscroll-y-contain px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] group-data-[open=false]/sheet:touch-pan-x group-data-[open=true]/sheet:overflow-y-auto"
          >
            <div data-head className="relative">
            <div className="mt-1 flex min-h-[78px] items-start gap-3 border-t border-forest/10 pt-3">
              <h2 className="min-w-0 flex-1 font-sans text-[1rem] font-medium tracking-normal">
                <span className="block text-[0.8125rem] font-normal text-ink-mute">{s.q}</span>
                <span className={`mt-0.5 block text-[1.0625rem] leading-snug text-pretty ${s.status === 'incomplete' ? 'text-ink-soft' : ''}`}>
                  <Rolling text={s.answer} delay={80} />
                </span>
              </h2>
              {s.status && <span className="pt-0.5"><StatusChip status={s.status} /></span>}
            </div>
            {s.extra && <div className="-mx-4">{s.extra}</div>}
            </div>
            <div className={k === n - 1 ? '' : 'border-t border-forest/10 pt-1'}>{s.body}</div>
          </div>
        ))}
      </div>
      </div>
    </>
  )
}

/** An answer's detail: the reason in ink, its chart, then "How we know" (notes + source).
 *  full: a report tab, where the whole detail shows with nothing to open */
export function AnswerBody({ a, visual, full = false }: { a: Answer; visual?: ReactNode; full?: boolean }) {
  const [reason, ...notes] = a.lines
  const lineCls = 'space-y-1.5 text-[0.8125rem] leading-relaxed text-ink-mute'
  const detail = (
    <>
      {notes.length > 0 && <ul className={lineCls}>{notes.map((l) => <li key={l}>{l}</li>)}</ul>}
      <span aria-hidden="true" className="dots-x mt-3 block text-green-mid/35" />
      <p className="mt-2 text-[0.75rem] text-ink-mute">{a.source}</p>
    </>
  )
  return (
    <>
      <ul className={`mt-3 ${lineCls}`}>
        <li className="text-[0.9375rem] text-forest">{reason}</li>
      </ul>
      {visual}
      {full ? <div className="mt-2.5">{detail}</div> : <Fold label="How we know">{detail}</Fold>}
    </>
  )
}

/** Each answer's chart, as on the landing's "Four answers": flood months, the height cross-section, the movement line */
export function AnswerVisual({ id, d, current }: { id: AnswerId; d: Evidence; current?: string }) {
  if (id === 'flood') return d.flood.status === 'measured' && d.flood.flooded_fraction != null ? <FloodGrid rows={floodGrid(d.flood)} current={current} /> : null
  if (id === 'height') return d.terrain.status === 'measured' && d.terrain.hand_m != null ? <HeightChart m={d.terrain.hand_m} /> : null
  return d.ground.status === 'measured' ? <GroundChart rate={d.ground.velocity_mm_yr} release={d.ground.release} /> : null
}

/** "What this means for you": the plain next steps after the answers (critique 2026-11-25), closing on the on-site
 *  check. The screening-tool line is in the panel's footer. Advice, not data: the wording is the team's to approve. */
function Meaning({ d, phone = false }: { d: Evidence; phone?: boolean }) {
  const lines = meaning(d)
  const last = lines.at(-1)!
  // The closing advice: serif, a step bigger, its key phrase in Gambetta italic (one per section, type-colour.md)
  const [lead, tail] = last.includes('checked on site') ? last.split('checked on site') : [last, null]
  return (
    // Phone: the summary page's own header asks the question
    <section style={at(310, 14)} className={phone ? 'pt-1' : 'lh-in pt-8'} aria-labelledby={phone ? 'station-summary' : 'meaning-title'}>
      {!phone && <h2 id="meaning-title" className="text-[1.75rem] leading-tight tracking-[-0.02em]">What this means for you</h2>}
      <ul className="mt-3 space-y-2.5 text-[0.9375rem] leading-relaxed text-ink-soft">
        {lines.slice(0, -1).map((l) => (
          <li key={l} className="flex gap-3">
            <span className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-green-mid" aria-hidden="true" />
            {l}
          </li>
        ))}
      </ul>
      <span aria-hidden="true" className="dots-x mt-6 block text-green-mid/35" />
      <p className="mx-auto mt-5 max-w-[22ch] text-center font-display text-[1.625rem] leading-[1.15] tracking-[-0.02em] text-balance text-forest">
        {lead}
        {tail !== null && <><em className="italic">checked on site</em>{tail}</>}
      </p>
    </section>
  )
}

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const hatch = 'bg-[repeating-linear-gradient(135deg,rgba(13,46,35,0.16)_0_1px,transparent_1px_4px)]'

/** The landing's "Four answers" flood grid, fed by the real answer: a row per year, a cell per month, blue = water seen.
 *  Hover a blue month for its dates. Cells pop in with CSS ("Flood grid" in styles.css).
 *  While the flood map plays (current = the date on the map): that month is ringed, with its year and month letter in
 *  bold, so the calendar follows the map. The other flood months stay as they are. */
function FloodGrid({ rows, current }: { rows: ReturnType<typeof floodGrid>; current?: string }) {
  const wet = rows.flatMap((r) => r.months.flatMap((m) => m.dates))
  const outside = rows.some((r) => r.months.some((m) => m.state === 'none'))
  const [curYear, curMonth] = current ? [Number(current.slice(0, 4)), Number(current.slice(5, 7)) - 1] : [-1, -1]
  const bold = 'font-semibold text-forest'
  return (
    <div className="lh-flood mt-4">
      <div
        role="img"
        aria-label={`Months from ${rows[0].year} to ${rows.at(-1)!.year}. ${wet.length ? `Water seen on ${wet.map(day).join(', ')}.` : 'No month with a flood date.'}`}
        className="grid grid-cols-[2.5rem_repeat(12,minmax(0,1fr))] gap-1 text-[0.6875rem] text-ink-mute"
      >
        <span />
        {MONTHS.map((m, i) => <span key={i} className={`text-center transition-colors ${i === curMonth ? bold : ''}`}>{m}</span>)}
        {rows.map((r, i) => (
          <Fragment key={r.year}>
            <span className={`tabular self-center transition-colors ${r.year === curYear ? bold : ''}`}>{r.year}</span>
            {r.months.map((m, j) => {
              const now = current !== undefined && m.dates.includes(current)
              return (
                <span
                  key={j}
                  title={m.dates.map(day).join(', ') || undefined}
                  style={{ '--d': i * 12 + j } as CSSProperties}
                  className={`flood-cell aspect-square rounded-[1px] transition-shadow ${
                    m.state === 'wet' ? 'flood-wet bg-water-deep' : m.state === 'clear' ? 'bg-cream-soft' : hatch
                  } ${now ? 'relative z-[1] shadow-[0_0_0_2px_var(--color-paper),0_0_0_4px_var(--color-forest)]' : ''}`}
                />
              )
            })}
          </Fragment>
        ))}
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-ink-mute">
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-[1px] bg-water-deep" aria-hidden="true" />Flood date (water on 5% or more in one pass)</span>
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-[1px] bg-cream-soft" aria-hidden="true" />No flood date</span>
        {outside && <span className="inline-flex items-center gap-2"><span className={`size-2.5 rounded-[1px] ${hatch}`} aria-hidden="true" />No data</span>}
        {current && <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-[1px] bg-water-deep shadow-[0_0_0_1.5px_var(--color-paper),0_0_0_3px_var(--color-forest)]" aria-hidden="true" />On the map now</span>}
      </p>
    </div>
  )
}

/** Numbers in an answer roll into place like a counter (the landing's Data section reels) */
function Rolling({ text, delay }: { text: string; delay: number }) {
  const parts = text.split(/(\d)/)
  const firstDigit = parts.map((p, i) => (/\d/.test(p) ? i : -1)).filter((i) => i >= 0)
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {parts.map((part, i) =>
          /\d/.test(part) ? (
            <span key={i} className="relative inline-block h-[1em] overflow-hidden align-[-0.12em]">
              <span className="invisible">{part}</span>
              <span
                className="lh-reel-strip absolute inset-x-0 top-0 flex flex-col text-center"
                style={{ '--to': 10 + Number(part), '--d': `${delay + firstDigit.indexOf(i) * 70}ms` } as CSSProperties}
              >
                {Array.from({ length: 20 }, (_, n) => (
                  <span key={n} className="block h-[1em] leading-none">{n % 10}</span>
                ))}
              </span>
            </span>
          ) : (
            part
          ),
        )}
      </span>
    </>
  )
}

export type SimilarState = { at: 'loading' } | { at: 'done'; squares: Square[] } | { at: 'error'; message: string } | null
export type Browsing = { n: number; total: number; onBack: () => void }
type SimilarProps = { state: SimilarState; onFind: () => void; onOpen: (square: Square) => void; onHover: (id: string | null) => void }

/** The Nearby tab's answer in a few words */
function nearbyShort(report: Report, state: SimilarState) {
  if (report.mock) return 'Not in mock mode'
  if (report.data.plot.area_ha >= SIMILAR_MAX_HA) return 'Plot too large to compare'
  if (state === null) return 'Not looked for yet'
  if (state.at === 'loading') return 'Looking…'
  if (state.at === 'error') return 'The search failed'
  const n = state.squares.length
  return n ? `${n} better ${n === 1 ? 'plot' : 'plots'} found` : 'None found'
}

/** The Nearby tab, "Better plots nearby": asked for with a button (not on every check), then up to 5 squares, also drawn on the map */
function SimilarPlots({ report, state, onFind, onOpen, onHover }: SimilarProps & { report: Report }) {
  const d = report.data
  const note = 'mt-4 rounded-[4px] border border-forest/15 px-4 py-3 text-[0.9375rem] leading-relaxed text-ink-soft'
  const heading = useRef<HTMLParagraphElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const phase = state?.at
  // The answer replaces the button: focus would fall to the page, so it moves to the intro line (which also brings the list
  // into view). Only when focus was still on the button or already lost, never pulled away from somewhere else.
  useEffect(() => {
    if (!phase || phase === 'loading') return
    const active = document.activeElement
    if (active === document.body || active === button.current || !active?.isConnected) {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }
  }, [phase])
  // Read out by screen readers; errors announce themselves (role="alert")
  const groundUnknown = state?.at === 'done' ? state.squares.filter((s) => s.ground.status === 'unknown').length : 0
  const announce =
    state?.at === 'loading'
      ? 'Looking for better plots nearby.'
      : state?.at === 'done'
        ? state.squares.length
          ? `Found ${state.squares.length} better ${state.squares.length === 1 ? 'plot' : 'plots'} nearby.`
          : noSimilar(d)
        : ''
  return (
    <>
      <p className="sr-only" aria-live="polite">{announce}</p>
      <p ref={heading} tabIndex={-1} className="mt-3 text-[0.9375rem] leading-relaxed text-forest focus:outline-none">{SIMILAR_INTRO}</p>
      {report.mock ? (
        <p className={note}>Better plots nearby are not available in mock mode.</p>
      ) : d.plot.area_ha >= SIMILAR_MAX_HA ? (
        <p className={note}>{noSimilar(d)}</p>
      ) : state === null || state.at === 'loading' ? (
        // aria-disabled, not disabled: a disabled button drops the keyboard focus
        <button
          ref={button}
          type="button"
          onClick={() => state === null && onFind()}
          aria-disabled={state !== null}
          className={`${outlineBtn} mt-4 w-full aria-disabled:cursor-wait aria-disabled:opacity-70`}
        >
          <MagnifyingGlass weight="bold" className={`size-4 ${state ? 'motion-safe:animate-pulse' : ''}`} aria-hidden="true" />
          {state ? 'Looking for better plots…' : 'Find better plots nearby'}
        </button>
      ) : state.at === 'error' ? (
        <div role="alert" className="mt-4 rounded-[4px] border border-[#b3261e]/30 bg-[#b3261e]/[0.06] px-4 py-3 text-[0.9375rem] text-[#7a1a14]">
          {state.message}{' '}
          <button type="button" onClick={onFind} className="cursor-pointer font-medium underline underline-offset-2">Try again</button>
        </div>
      ) : state.squares.length === 0 ? (
        <p className={note}>{noSimilar(d)}</p>
      ) : (
        <>
          <ol className="mt-4 space-y-2">
            {state.squares.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onOpen(s)}
                  onMouseEnter={() => onHover(s.id)}
                  onMouseLeave={() => onHover(null)}
                  onFocus={() => onHover(s.id)}
                  onBlur={() => onHover(null)}
                  className={`${card} group w-full cursor-pointer !p-4 text-left transition-shadow hover:shadow-[0_24px_48px_-24px_rgba(4,20,15,0.6),0_0_0_1px_rgba(4,20,15,0.12)]`}
                >
                  <span className="flex items-center gap-3">
                    {/* The same numbered pin as on the map */}
                    <span className="tabular grid size-7 shrink-0 place-items-center rounded-full border border-forest-deep bg-paper text-[0.8125rem] font-semibold transition-colors group-hover:bg-forest-deep group-hover:text-on-dark group-focus-visible:bg-forest-deep group-focus-visible:text-on-dark">
                      <span className="sr-only">Better plot </span>
                      {i + 1}
                    </span>
                    <span className="tabular flex-1 text-[0.9375rem] font-medium">
                      {[`${formatKm(s.distance)} away`, heightGain(s, d.terrain.hand_m)].filter(Boolean).join(' · ')}
                    </span>
                    <ArrowUpRight weight="bold" className="size-4 text-ink-mute transition-transform duration-300 ease-(--ease-out-expo) group-hover:rotate-45" aria-hidden="true" />
                  </span>
                  {/* Plain text: a button may only hold phrasing content, so no <dl> here */}
                  <span className={`mt-3 grid gap-2 text-[0.8125rem] leading-snug ${groundUnknown === state.squares.length ? 'grid-cols-2' : 'grid-cols-3'}`}>
                    {squareAnswers(s).filter((a) => !(a.short === 'Ground' && groundUnknown === state.squares.length)).map((a) => (
                      <span key={a.short}>
                        <span className="block text-ink-mute">{a.short}</span>
                        <span className={`block font-medium ${a.unknown ? 'text-ink-mute' : ''}`}>{a.value}</span>
                      </span>
                    ))}
                  </span>
                  <span className="sr-only">Opens its report.</span>
                </button>
              </li>
            ))}
          </ol>
          <ul className="mt-3 space-y-1.5 text-[0.8125rem] leading-relaxed text-ink-mute">
            {/* All squares of one answer share a size: the smallest pre-scanned one larger than the plot */}
            <li>Each is a square of {formatHa(state.squares[0].area_ha)}, a little larger than your plot.</li>
            {groundUnknown > 0 && <li>{groundNote(groundUnknown, state.squares.length)}</li>}
            <li>Opening one checks it like your plot, and Back to your plot brings you back to this list.</li>
          </ul>
        </>
      )}
    </>
  )
}
