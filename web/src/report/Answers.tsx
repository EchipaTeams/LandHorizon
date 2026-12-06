import { Fragment, useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowUpRight, MagnifyingGlass, Waves } from '@phosphor-icons/react'
import {
  ANSWERS, day, floodGrid, formatHa, formatKm, groundNote, heightGain, meaning, noSimilar, periods, SIMILAR_INTRO, SIMILAR_MAX_HA, squareAnswers, summary, upper,
  verdict, VERDICT_LABEL, type Answer, type AnswerId, type Evidence, type Square,
} from '../api/display'
import type { Report } from '../lib/account'
import { GroundChart, HeightChart } from './Charts'
import { at, card, outlineBtn, longDate } from './ui'

/** A finished check: what the satellites saw, the three answers at a glance, then a card each */
export function ReportView({ report, saved, hint, onRun, onDraw, similar, browsing }: {
  report: Report
  saved: boolean
  hint: ReactNode
  onRun: () => void
  onDraw: () => void
  /** The "Better plots nearby" section (POST /similar); left out on such a square's own report */
  similar?: SimilarProps
  /** This report is one of the better plots: where it came from, and the way back */
  browsing?: Browsing
}) {
  const d = report.data
  return (
    <section aria-label="Report">
      {hint}
      <div className="lh-in">
      {browsing && (
        <p className="mb-4 flex items-center gap-2.5 rounded-[4px] border border-forest/15 bg-paper/60 px-3 py-2 text-[0.875rem]">
          {/* The same numbered pin as on the map and in the list */}
          <span aria-hidden="true" className="tabular grid size-6 shrink-0 place-items-center rounded-full border border-forest-deep bg-forest-deep text-[0.75rem] font-semibold text-on-dark">
            {browsing.n}
          </span>
          <span className="font-medium">Better plot {browsing.n} of {browsing.total}</span>
          <button type="button" onClick={browsing.onBack} className="ml-auto inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-green-mid underline underline-offset-2 hover:text-forest">
            <ArrowLeft weight="bold" className="size-3.5" aria-hidden="true" />
            Back to your plot
          </button>
        </p>
      )}
      <p className="text-[0.875rem] text-ink-mute">
        {browsing ? 'This square' : 'Your plot'} · <span className="tabular font-medium text-forest">{formatHa(d.plot.area_ha)}</span>
        {report.place && <> · near {report.place}</>}
        {report.mock && <span className="ml-2 font-semibold text-[#b3261e]">MOCK</span>}
      </p>
      {saved && (
        <p className="mt-1.5 flex items-center gap-2 text-[0.875rem] text-ink-mute">
          Saved report, checked on {longDate(report.at)}
          <button type="button" onClick={onRun} className="cursor-pointer font-medium text-green-mid underline underline-offset-2 hover:text-forest">
            Check again
          </button>
        </p>
      )}
      <h1 className="mt-2 text-[2.5rem] leading-[1.02] tracking-[-0.02em]">What the satellites saw</h1>
      <p className="mt-3 text-[1.0625rem] leading-relaxed text-ink-soft">{summary(d)}</p>
      <p className="mt-2 text-[0.8125rem] font-medium text-green-mid">{periods(d)}</p>
      <OverallVerdict d={d} className="mt-4" />
      </div>

      {/* All three at a glance; the cards below hold the detail */}
      <ul style={at(80, 8)} className="lh-in mt-5 grid grid-cols-3 divide-x divide-forest/10 rounded-[4px] border border-forest/10 bg-paper/60">
        {ANSWERS.map(({ id, title, short, of }) => {
          const a = of(d)
          return (
            <li key={id}>
              <a href={`#answer-${id}`} className="block h-full px-3 py-3 hover:bg-lime/15">
                <span title={title} className="flex items-center gap-1.5 text-[0.75rem] text-ink-mute">
                  <span className={`size-1.5 rounded-full ${a.status === 'unknown' ? 'border border-ink-mute' : 'bg-green-mid'}`} aria-hidden="true" />
                  {short}
                </span>
                <span className={`mt-1 block text-[0.9375rem] font-medium leading-snug ${a.status === 'unknown' ? 'text-ink-mute' : ''}`}>{a.value}</span>
              </a>
            </li>
          )
        })}
      </ul>

      <div className="mt-6 space-y-4">
        {ANSWERS.map(({ id, title, of }, i) => (
          <AnswerCard key={id} id={`answer-${id}`} title={title} a={of(d)} delay={[140, 190, 230][i]} visual={<AnswerVisual id={id} d={d} />} />
        ))}
        <LikelihoodCard />
        <Meaning d={d} />
      </div>
      {similar && <SimilarPlots report={report} {...similar} />}
      {/* Not on a better plot's report: there the way on is "Back to your plot" at the top */}
      {!browsing && (
        <div style={at(300)} className="lh-fade mt-6">
          <button type="button" onClick={onDraw} className={`${outlineBtn} w-full`}>Check another plot</button>
        </div>
      )}
    </section>
  )
}

/** The API's overall verdict and its reasons, in the API's words */
export function OverallVerdict({ d, className = '' }: { d: Evidence; className?: string }) {
  const v = verdict(d)
  if (!v) return null
  return (
    <div className={`${className} rounded-[4px] border border-forest/15 px-3 py-2.5 text-[0.875rem]`}>
      <h2 className="font-sans text-[0.875rem] font-medium tracking-normal text-forest">Overall: {VERDICT_LABEL[v.status]}</h2>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-soft">
        {v.reasons.map((r) => <li key={r}>{upper(r)}.</li>)}
      </ul>
    </div>
  )
}

export function AnswerCard({ id, title, a, delay, visual }: { id?: string; title: string; a: Answer; delay?: number; visual?: ReactNode }) {
  const unknown = a.status === 'unknown'
  const [reason, ...notes] = a.lines
  const lineCls = 'space-y-1.5 text-[0.8125rem] leading-relaxed text-ink-mute'
  return (
    <article id={id} style={delay === undefined ? undefined : at(delay, 14)} className={`${card} ${delay === undefined ? '' : 'lh-in'} scroll-mt-4 break-inside-avoid`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-sans text-[1rem] font-medium tracking-normal">{title}</h2>
        {unknown ? (
          <span className="rounded-[3px] border border-forest/20 bg-[repeating-linear-gradient(135deg,#e8e2d2_0_3px,transparent_3px_6px)] px-2 py-0.5 text-[0.75rem] font-medium text-ink-soft">
            Unknown
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-forest/20 px-2 py-0.5 text-[0.75rem] font-medium text-ink-soft">
            <span className="size-1.5 rounded-full bg-green-mid" aria-hidden="true" />
            Measured
          </span>
        )}
      </div>
      <p className={`mt-4 font-display text-[2rem] leading-none ${unknown ? 'text-ink-mute' : ''}`}>
        {delay === undefined ? a.value : <Rolling text={a.value} delay={delay + 120} />}
      </p>
      {/* Value → reason (in ink) → the landing's chart for this answer → notes (quieter) → source under the dotted line */}
      <ul className={`mt-3 ${lineCls}`}>
        <li className="text-[0.9375rem] text-forest">{reason}</li>
      </ul>
      {visual}
      <ul className={`mt-2.5 ${lineCls}`}>
        {notes.map((l) => <li key={l}>{l}</li>)}
      </ul>
      <span aria-hidden="true" className="dots-x mt-4 block text-green-mid/35" />
      <p className="mt-2 text-[0.75rem] text-ink-mute">{a.source}</p>
    </article>
  )
}

/** Each answer's chart, as on the landing's "Four answers": flood months, the height cross-section, the movement line */
export function AnswerVisual({ id, d }: { id: AnswerId; d: Evidence }) {
  if (id === 'flood') return d.flood.status === 'measured' && d.flood.flooded_fraction != null ? <FloodGrid rows={floodGrid(d.flood)} /> : null
  if (id === 'height') return d.terrain.status === 'measured' && d.terrain.hand_m != null ? <HeightChart m={d.terrain.hand_m} /> : null
  return <GroundChart rate={d.ground.status === 'measured' ? d.ground.velocity_mm_yr : null} release={d.ground.release} />
}

/** "What this means for you": the plain next steps after the cards (critique 2026-11-25), with the screening-tool
 *  limit at reading size instead of only in the footer. Advice, not data: the wording is the team's to approve. */
function Meaning({ d }: { d: Evidence }) {
  return (
    <section style={at(310, 14)} className="lh-in pt-4" aria-labelledby="meaning-title">
      <h2 id="meaning-title" className="text-[1.75rem] leading-tight tracking-[-0.02em]">What this means for you</h2>
      <ul className="mt-3 space-y-2.5 text-[0.9375rem] leading-relaxed text-ink-soft">
        {meaning(d).map((l, i, all) => (
          <li key={l} className={`flex gap-3 ${i === all.length - 1 ? 'border-t border-forest/10 pt-3 font-medium text-forest' : ''}`}>
            {i < all.length - 1 && <span className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-green-mid" aria-hidden="true" />}
            {l}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The landing's "Likelihood it happens again" card, empty: the backend's scoring rules aren't set yet (plan L6/L7).
 *  Never a level until the API sends one. */
function LikelihoodCard() {
  return (
    <article style={at(270, 14)} className={`${card} lh-in`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-sans text-[1rem] font-medium tracking-normal">Likelihood it happens again</h2>
        <span className="rounded-[3px] border border-forest/20 bg-[repeating-linear-gradient(135deg,#e8e2d2_0_3px,transparent_3px_6px)] px-2 py-0.5 text-[0.75rem] font-medium text-ink-soft">
          Not yet
        </span>
      </div>
      <ul className="mt-5 space-y-5">
        {([['Flooding', Waves], ['Ground movement', ArrowDown]] as const).map(([label, Icon]) => (
          <li key={label}>
            <p className="flex items-center gap-2 font-medium text-ink-mute">
              <Icon weight="bold" className="size-4" aria-hidden="true" />
              {label}
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-px" role="img" aria-label={`${label}: no likelihood yet`}>
              {['Low', 'Medium', 'High'].map((l) => (
                <span key={l} className="flex h-10 items-center justify-center bg-cream text-[0.875rem] font-medium text-ink-mute/70 first:rounded-l-[3px] last:rounded-r-[3px]">{l}</span>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 border-t border-forest/10 pt-4 text-[0.8125rem] leading-relaxed text-ink-mute">
        Not available yet. The rules for this answer are being set with the data team; it fills in here once they are. A
        likelihood, not a promise.
      </p>
    </article>
  )
}

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const dayMonth = (iso: string) => day(iso).replace(/ \d{4}$/, '')
const hatch = 'bg-[repeating-linear-gradient(135deg,rgba(13,46,35,0.16)_0_1px,transparent_1px_4px)]'

/** The landing's "Four answers" flood grid, fed by the real answer: a row per year, a cell per month, blue = water seen.
 *  Hover a blue month for its dates; the PDF lists them under the grid. Cells pop in with CSS ("Flood grid" in styles.css). */
function FloodGrid({ rows }: { rows: ReturnType<typeof floodGrid> }) {
  const wet = rows.flatMap((r) => r.months.flatMap((m) => m.dates))
  const outside = rows.some((r) => r.months.some((m) => m.state === 'none'))
  return (
    <div className="lh-flood mt-4">
      <div
        role="img"
        aria-label={`Months from ${rows[0].year} to ${rows.at(-1)!.year}. ${wet.length ? `Water seen on ${wet.map(day).join(', ')}.` : 'No month with a flood date.'}`}
        className="grid grid-cols-[2.5rem_repeat(12,minmax(0,1fr))] gap-1 text-[0.6875rem] text-ink-mute print:gap-[3px] print:text-[0.5625rem]"
      >
        <span />
        {MONTHS.map((m, i) => <span key={i} className="text-center">{m}</span>)}
        {rows.map((r, i) => (
          <Fragment key={r.year}>
            <span className="tabular self-center">{r.year}</span>
            {r.months.map((m, j) => (
              <span
                key={j}
                title={m.dates.map(day).join(', ') || undefined}
                style={{ '--d': i * 12 + j } as CSSProperties}
                className={`flood-cell aspect-square rounded-[1px] print:aspect-auto print:h-[8px] ${m.state === 'wet' ? 'flood-wet bg-water-deep' : m.state === 'clear' ? 'bg-cream-soft' : hatch}`}
              />
            ))}
          </Fragment>
        ))}
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-ink-mute print:mt-2 print:gap-x-3 print:text-[0.625rem]">
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-[1px] bg-water-deep" aria-hidden="true" />Flood date (water on 5% or more in one pass)</span>
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-[1px] bg-cream-soft" aria-hidden="true" />No flood date</span>
        {outside && <span className="inline-flex items-center gap-2"><span className={`size-2.5 rounded-[1px] ${hatch}`} aria-hidden="true" />No data</span>}
      </p>
      {/* Paper has no hover: the exact dates, year by year */}
      {wet.length > 0 && rows.length > 1 && (
        <p className="mt-2 hidden text-[0.6875rem] leading-relaxed text-ink-soft print:block">
          {rows.filter((r) => r.months.some((m) => m.state === 'wet')).map((r) => `${r.year}: ${r.months.flatMap((m) => m.dates).map(dayMonth).join(', ')}`).join(' · ')}
        </p>
      )}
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

/** "Better plots nearby": asked for with a button (not on every check), then up to 5 squares, also drawn on the map */
function SimilarPlots({ report, state, onFind, onOpen, onHover }: SimilarProps & { report: Report }) {
  const d = report.data
  const note = 'mt-4 rounded-[4px] border border-forest/15 px-4 py-3 text-[0.9375rem] leading-relaxed text-ink-soft'
  const heading = useRef<HTMLHeadingElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const phase = state?.at
  // The answer replaces the button: focus would fall to the page, so it moves to the heading (which also brings the list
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
    <section style={at(330, 14)} className="lh-in mt-8 border-t border-forest/10 pt-6" aria-labelledby="similar-title">
      <h2 ref={heading} tabIndex={-1} id="similar-title" className="text-[1.75rem] leading-tight tracking-[-0.02em] focus:outline-none">Better plots nearby</h2>
      <p className="sr-only" aria-live="polite">{announce}</p>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-soft">{SIMILAR_INTRO}</p>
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
    </section>
  )
}
