import { useEffect, useState } from 'react'
import { CaretLeft, CaretRight, Pause, Play, X } from '@phosphor-icons/react'
import { croplandNote, day, floodAt, pct, type Evidence, type FloodMap } from '../api/display'
import { MOCK } from '../api/evidence'
import { at } from './ui'

/** The flood map's state on the report page: off until asked for (it costs a request), then one date at a time */
export type Floods = { at: 'off' } | { at: 'loading' } | { at: 'error'; message: string } | { at: 'on'; map: FloodMap; index: number }

const year = (iso: string) => Number(iso.slice(0, 4))
const dayMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const hatch = 'bg-[repeating-linear-gradient(135deg,rgba(238,242,234,0.75)_0_1.5px,rgba(8,32,25,0.5)_1.5px_5px)]'

/** The flood dates on the period line, a tick each. With onPick (the player, on the dark map) the ticks are buttons */
function Timeline({ start, end, dates, index, onPick }: { start: string; end: string; dates: string[]; index?: number; onPick?: (i: number) => void }) {
  const x = (iso: string) => `${floodAt(iso, start, end) * 100}%`
  const dark = onPick !== undefined
  const years = Array.from({ length: year(end) - year(start) }, (_, i) => `${year(start) + i + 1}-01-01`)
  return (
    <div className={`relative ${dark ? 'h-10' : 'h-4'}`}>
      <span aria-hidden="true" className={`dots-x absolute inset-x-0 top-[7px] ${dark ? 'text-on-dark/45' : 'text-green-mid/40'}`} />
      {index !== undefined && (
        <span aria-hidden="true" className="absolute left-0 top-[7px] h-[3px] rounded-full bg-lime transition-[width] duration-700 ease-(--ease-out-expo)" style={{ width: x(dates[index]) }} />
      )}
      {dark &&
        years.map((y, i) => (
          // Phones: the first and last year only, every year would pile up on the short line
          <span key={y} aria-hidden="true" className={`tabular absolute top-[22px] -translate-x-1/2 text-[0.6875rem] text-on-dark-soft ${i === 0 || i === years.length - 1 ? '' : 'max-lg:hidden'}`} style={{ left: x(y) }}>
            {y.slice(0, 4)}
          </span>
        ))}
      {dates.map((d, i) => {
        const on = i === index
        const tick = (
          <span
            className={`block rounded-full transition-[height,background-color,box-shadow] duration-300 ${
              on ? 'h-[22px] w-1 bg-lime shadow-[0_0_12px_2px_rgba(197,245,74,0.55)]' : dark ? 'h-3.5 w-[2px] bg-water' : 'h-3.5 w-[2px] bg-water-deep'
            }`}
          />
        )
        return dark ? (
          <button
            key={d}
            type="button"
            onClick={() => onPick(i)}
            aria-label={`Flood ${i + 1}: ${day(d)}`}
            aria-current={on || undefined}
            className={`absolute grid w-3 -translate-x-1/2 cursor-pointer justify-center ${on ? '-top-1 z-[1]' : 'top-0'} hover:[&>span]:bg-white`}
            style={{ left: x(d) }}
          >
            {tick}
          </button>
        ) : (
          <span key={d} aria-hidden="true" className="absolute top-0 -translate-x-1/2" style={{ left: x(d) }}>{tick}</span>
        )
      })}
    </div>
  )
}

/** Under "Has it flooded?": the flood dates at a glance, and the button that plays them on the map */
export function FloodStrip({ d, floods, onToggle }: { d: Evidence; floods: Floods; onToggle: () => void }) {
  const f = d.flood
  if (f.status !== 'measured' || f.flood_dates.length === 0) return null // the row already says why there's nothing to play
  const on = floods.at === 'on' || floods.at === 'loading'
  return (
    <div className="px-4 pb-3.5">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onToggle}
          disabled={MOCK || floods.at === 'loading'}
          title={MOCK ? 'Mock mode has no flood map. Run the API locally to see it.' : undefined}
          className={`group inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg pl-1 pr-3.5 max-lg:h-11 max-lg:pl-2 text-[0.875rem] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border border-forest/25 text-forest hover:border-forest/60' : 'bg-forest text-on-dark hover:bg-forest-deep'}`}
        >
          <span className={`grid size-7 place-items-center rounded-[5px] ${on ? 'text-forest' : 'bg-lime text-forest-deep'}`} aria-hidden="true">
            {on ? <X weight="bold" className="size-3.5" /> : <Play weight="fill" className="size-3.5" />}
          </span>
          {floods.at === 'loading' ? 'Loading…' : on ? 'Hide the water' : 'Watch it on the map'}
        </button>
        <div className="min-w-0 flex-1">
          <Timeline start={f.period_start} end={f.period_end} dates={f.flood_dates} />
          <p className="tabular mt-0.5 flex justify-between text-[0.6875rem] text-ink-mute">
            <span>{year(f.period_start)}</span>
            <span>{year(f.period_end)}</span>
          </p>
        </div>
      </div>
      {floods.at === 'error' && <p role="alert" className="mt-2 text-[0.8125rem] text-[#9b2018]">{floods.message}</p>}
    </div>
  )
}

/** A number that rolls to its new value digit by digit, like the landing's counters (transition: "Flood map" in styles.css) */
function Reel({ value }: { value: string }) {
  return (
    <>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="tabular inline-flex">
        {value.split('').map((ch, i) => (
          <span key={i} className="relative inline-block h-[1em] overflow-hidden">
            <span className="invisible">{ch}</span>
            <span className="lh-reel absolute inset-x-0 top-0 flex flex-col text-center" style={{ transform: `translateY(${-Number(ch)}em)` }}>
              {Array.from({ length: 10 }, (_, n) => <span key={n} className="block h-[1em] leading-none">{n}</span>)}
            </span>
          </span>
        ))}
      </span>
    </>
  )
}

/** On the map while the flood map is on: the date large in the top corner, the timeline along the bottom edge.
 *  One date at a time; Play is the timelapse (a date every 1.8 s, stopping on the newest). */
export function FloodPlayer({ fm, index, onIndex, onClose }: { fm: FloodMap; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const days = fm.floods.features
  const last = days.length - 1
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    if (index >= last) return setPlaying(false)
    const t = setTimeout(() => onIndex(index + 1), 1800)
    return () => clearTimeout(t)
  }, [playing, index, last, onIndex])
  const step = (i: number) => (setPlaying(false), onIndex(Math.max(0, Math.min(last, i))))
  if (!days[index]) return null // no flood dates to play (or an index past them): nothing to show, not a crash
  const p = days[index].properties
  const note = croplandNote(p.cropland_share)
  const round = 'grid cursor-pointer place-items-center rounded-full transition-colors'
  const ghost = `${round} size-9 max-lg:size-11 text-on-dark hover:bg-white/10 disabled:cursor-default disabled:text-on-dark/30 disabled:hover:bg-transparent`
  return (
    <>
      {/* Shade so the date and the timeline read on any photo */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[6] bg-[radial-gradient(ellipse_42%_38%_at_0%_0%,rgba(8,32,25,0.55),transparent),linear-gradient(0deg,rgba(8,32,25,0.8)_0%,rgba(8,32,25,0)_30%)] max-lg:bg-[linear-gradient(180deg,rgba(8,32,25,0.72)_0%,rgba(8,32,25,0.45)_24%,rgba(8,32,25,0)_40%)]" />

      <div aria-live="polite" style={at(60, 10)} className="lh-in pointer-events-none absolute left-[116px] top-6 z-[7] max-w-[290px] text-white [text-shadow:0_1px_14px_rgba(8,32,25,0.6)] max-lg:left-4 max-lg:top-[84px]">
        <p key={p.date} className="lh-fade text-[1.125rem] font-medium max-lg:text-[1rem]">{dayMonth(p.date)}</p>
        <p className="font-display text-[4.25rem] leading-none tracking-[-0.03em] max-lg:text-[2.5rem]"><Reel value={String(year(p.date))} /></p>
        <p className="mt-2.5 text-[0.9375rem] text-on-dark max-lg:mt-1.5 max-lg:text-[0.875rem]">
          Flood {index + 1} of {days.length} · water on <span className="tabular font-semibold text-white">{pct(p.wet_fraction)}</span> of the {fm.not_seen ? 'part seen' : 'plot'}
        </p>
        {note && <p className="mt-1.5 text-[0.8125rem] leading-snug text-on-dark-soft max-lg:text-[0.75rem]">{note}</p>}
      </div>

      <div
        role="group"
        aria-label="Flood map"
        onKeyDown={(e) => (e.key === 'ArrowLeft' ? step(index - 1) : e.key === 'ArrowRight' && step(index + 1))}
        style={at(140, 12)}
        className="lh-in absolute bottom-14 left-[116px] right-[76px] z-[7] text-on-dark max-lg:inset-x-3 max-lg:bottom-[calc(var(--peek,180px)+10px)] max-lg:rounded-[14px] max-lg:bg-forest-deep/85 max-lg:p-2 max-lg:pb-2.5 max-lg:shadow-[0_8px_30px_-12px_rgba(8,32,25,0.6)]"
      >
        <div className="flex items-start gap-4 max-lg:gap-2">
          <div className="flex shrink-0 items-center gap-1 max-lg:gap-0">
            <button type="button" aria-label="Previous flood" disabled={index === 0} onClick={() => step(index - 1)} className={ghost}>
              <CaretLeft weight="bold" className="size-4" />
            </button>
            <button
              type="button"
              aria-label={playing ? 'Pause' : 'Play every flood date'}
              disabled={last === 0}
              onClick={() => (playing ? setPlaying(false) : (index >= last && onIndex(0), setPlaying(true)))}
              className={`${round} size-12 bg-lime text-forest-deep hover:bg-[#d2fa66] disabled:cursor-default disabled:opacity-40`}
            >
              {playing ? <Pause weight="fill" className="size-5" /> : <Play weight="fill" className="size-5" />}
            </button>
            <button type="button" aria-label="Next flood" disabled={index === last} onClick={() => step(index + 1)} className={ghost}>
              <CaretRight weight="bold" className="size-4" />
            </button>
          </div>
          <div className="min-w-0 flex-1 pt-3">
            <Timeline start={fm.period_start} end={fm.period_end} dates={days.map((f) => f.properties.date)} index={index} onPick={step} />
          </div>
          <button type="button" aria-label="Close the flood map" onClick={onClose} className={`${ghost} mt-1.5`}>
            <X weight="bold" className="size-4" />
          </button>
        </div>
        <p className="ml-[144px] mt-1 flex max-lg:ml-1 flex-wrap items-center gap-x-4 gap-y-1 text-[0.75rem] text-on-dark-soft">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-[#3f7fb0] ring-1 ring-water/60" aria-hidden="true" />Water detected by radar</span>
          {fm.not_seen && <span className="inline-flex items-center gap-1.5"><span className={`size-2.5 rounded-[2px] ${hatch}`} aria-hidden="true" />Not seen by the satellite: unknown</span>}
          {fm.permanent_water && <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-water" aria-hidden="true" />Lake or river: floods not measured here</span>}
        </p>
      </div>
    </>
  )
}
