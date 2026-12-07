import { useEffect, useState } from 'react'
import { ArrowUpRight, CaretLeft, CaretRight, Pause, Play, X } from '@phosphor-icons/react'
import { croplandNote, day, floodAt, pct, type Evidence, type FloodMap } from '../api/display'
import { MOCK } from '../api/evidence'
import { at } from './ui'

/** The flood map's state on the report page: off until asked for (it costs a request), then one date at a time */
export type Floods = { at: 'off' } | { at: 'loading' } | { at: 'error'; message: string } | { at: 'on'; map: FloodMap; index: number }

const hatch = 'bg-[repeating-linear-gradient(135deg,rgba(238,242,234,0.7)_0_1.5px,rgba(8,32,25,0.45)_1.5px_5px)]'
const year = (iso: string) => Number(iso.slice(0, 4))

/** The flood dates on the period line, a tick each. With onPick the ticks are buttons (the player); without, a picture */
function Timeline({ start, end, dates, index, onPick }: { start: string; end: string; dates: string[]; index?: number; onPick?: (i: number) => void }) {
  const x = (iso: string) => `${floodAt(iso, start, end) * 100}%`
  const years = Array.from({ length: year(end) - year(start) }, (_, i) => `${year(start) + i + 1}-01-01`)
  const big = onPick !== undefined
  return (
    <div className={`relative ${big ? 'h-9' : 'h-5'}`}>
      <span aria-hidden="true" className={`dots-x absolute inset-x-0 top-2.5 ${big ? 'text-green-mid/45' : 'text-on-dark-soft/50'}`} />
      {/* How far the timelapse has come */}
      {index !== undefined && (
        <span aria-hidden="true" className="absolute left-0 top-[9px] h-[3px] rounded-full bg-lime-deep transition-[width] duration-500 ease-(--ease-out-expo)" style={{ width: x(dates[index]) }} />
      )}
      {big &&
        years.map((y) => (
          <span key={y} aria-hidden="true" className="tabular absolute top-5 -translate-x-1/2 text-[0.6875rem] text-ink-mute" style={{ left: x(y) }}>
            {y.slice(0, 4)}
          </span>
        ))}
      {dates.map((d, i) => {
        const on = i === index
        const tick = <span className={`mx-auto block rounded-full ${on ? 'h-5 w-[5px] bg-water-deep ring-2 ring-lime-deep' : big ? 'h-4 w-[3px] bg-water-deep' : 'h-4 w-[3px] bg-water'}`} />
        return big ? (
          <button
            key={d}
            type="button"
            onClick={() => onPick(i)}
            aria-label={`Flood ${i + 1}: ${day(d)}`}
            aria-current={on || undefined}
            className="absolute top-0 grid h-6 w-4 -translate-x-1/2 cursor-pointer place-items-center rounded-sm hover:[&>span]:bg-forest"
            style={{ left: x(d) }}
          >
            {tick}
          </button>
        ) : (
          <span key={d} aria-hidden="true" className="absolute top-0 w-[3px] -translate-x-1/2" style={{ left: x(d) }}>{tick}</span>
        )
      })}
    </div>
  )
}

/** In the report, under the questions: what the flood map will show, and the button that puts it on the map */
export function FloodCard({ d, floods, onToggle }: { d: Evidence; floods: Floods; onToggle: () => void }) {
  const f = d.flood
  if (f.status !== 'measured' || f.flood_dates.length === 0) return null // the flood row already says why
  const n = f.flood_dates.length
  const on = floods.at === 'on' || floods.at === 'loading'
  return (
    <section style={at(260, 10)} aria-labelledby="floods-title" className="lh-in grain mt-5 rounded-[12px] bg-forest p-5 text-on-dark">
      <h2 id="floods-title" className="text-[1.5rem] leading-tight tracking-[-0.02em] text-white">See the water on your plot</h2>
      <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-on-dark-soft">
        {n === 1 ? 'One flood date' : `${n} flood dates`} from {year(f.period_start)} to {year(f.period_end)}. Play them on the map, one after another.
      </p>
      <div className="mt-4">
        <Timeline start={f.period_start} end={f.period_end} dates={f.flood_dates} />
        <p className="tabular mt-1 flex justify-between text-[0.75rem] text-on-dark-soft">
          <span>{year(f.period_start)}</span>
          <span>{year(f.period_end)}</span>
        </p>
      </div>
      {MOCK ? (
        <p className="mt-4 text-[0.8125rem] text-on-dark-soft">Mock mode has no flood map. Run the API locally to see it.</p>
      ) : (
        <button
          type="button"
          onClick={onToggle}
          disabled={floods.at === 'loading'}
          className={`group mt-4 inline-flex h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-lg pl-5 pr-1.5 font-medium transition-colors disabled:cursor-wait ${on ? 'border border-on-dark/30 text-on-dark hover:border-on-dark/70' : 'bg-lime text-forest-deep hover:bg-[#d2fa66]'}`}
        >
          {floods.at === 'loading' ? 'Loading the flood map…' : on ? 'Hide it from the map' : floods.at === 'error' ? 'Try again' : 'Play it on the map'}
          <span className={`grid size-9 place-items-center rounded-[5px] ${on ? 'text-on-dark' : 'bg-forest-deep text-lime'}`} aria-hidden="true">
            {on ? <X weight="bold" className="size-4" /> : <ArrowUpRight weight="bold" className="size-4 transition-transform duration-300 ease-(--ease-out-expo) group-hover:rotate-45" />}
          </span>
        </button>
      )}
      {floods.at === 'error' && <p role="alert" className="mt-3 text-[0.875rem] text-on-dark">{floods.message}</p>}
    </section>
  )
}

/** On the map, while the flood map is on: one date at a time, previous / next, and Play for the timelapse */
export function FloodPlayer({ fm, index, onIndex, onClose }: { fm: FloodMap; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const days = fm.floods.features
  const last = days.length - 1
  const [playing, setPlaying] = useState(false)
  // The timelapse: a date every 1.6 s, stopping on the newest
  useEffect(() => {
    if (!playing) return
    if (index >= last) return setPlaying(false)
    const t = setTimeout(() => onIndex(index + 1), 1600)
    return () => clearTimeout(t)
  }, [playing, index, last, onIndex])
  const step = (i: number) => (setPlaying(false), onIndex(Math.max(0, Math.min(last, i))))
  const p = days[index].properties
  const note = croplandNote(p.cropland_share)
  const iconBtn = 'grid size-9 cursor-pointer place-items-center rounded-lg text-forest transition-colors hover:bg-forest/[0.06] disabled:cursor-default disabled:text-forest/25 disabled:hover:bg-transparent'
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-14 z-10 flex justify-center px-28">
      <div
        role="group"
        aria-label="Flood map"
        onKeyDown={(e) => (e.key === 'ArrowLeft' ? step(index - 1) : e.key === 'ArrowRight' && step(index + 1))}
        style={at(0, 10)}
        className="lh-in pointer-events-auto w-full max-w-[640px] rounded-[14px] border border-forest/10 bg-paper/95 px-4 pb-3 pt-3 text-forest shadow-[0_8px_30px_-12px_rgba(8,32,25,0.45)]"
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center">
            <button type="button" aria-label="Previous flood" disabled={index === 0} onClick={() => step(index - 1)} className={iconBtn}>
              <CaretLeft weight="bold" className="size-4" />
            </button>
            {last > 0 && (
              <button
                type="button"
                aria-label={playing ? 'Pause' : 'Play every flood date'}
                onClick={() => (playing ? setPlaying(false) : (index >= last && onIndex(0), setPlaying(true)))}
                className="grid size-10 cursor-pointer place-items-center rounded-lg bg-forest text-lime transition-colors hover:bg-forest-deep"
              >
                {playing ? <Pause weight="fill" className="size-4" /> : <Play weight="fill" className="size-4" />}
              </button>
            )}
            <button type="button" aria-label="Next flood" disabled={index === last} onClick={() => step(index + 1)} className={iconBtn}>
              <CaretRight weight="bold" className="size-4" />
            </button>
          </div>
          <p aria-live="polite" className="min-w-0 flex-1">
            <span className="tabular block font-display text-[1.375rem] leading-tight">{day(p.date)}</span>
            <span className="block text-[0.8125rem] text-ink-mute">
              Flood {index + 1} of {days.length} · water on <span className="tabular font-medium text-forest">{pct(p.wet_fraction)}</span> of the {fm.not_seen ? 'part seen' : 'plot'}
            </span>
          </p>
          <button type="button" aria-label="Close the flood map" onClick={onClose} className={iconBtn}>
            <X weight="bold" className="size-4" />
          </button>
        </div>
        <div className="mt-2.5 px-1">
          <Timeline start={fm.period_start} end={fm.period_end} dates={days.map((f) => f.properties.date)} index={index} onPick={step} />
        </div>
        {note && <p className="mt-1 text-[0.8125rem] leading-snug text-ink-soft">{note}</p>}
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.75rem] text-ink-mute">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-water-deep" aria-hidden="true" />Water detected by radar</span>
          {fm.not_seen && <span className="inline-flex items-center gap-1.5"><span className={`size-2.5 rounded-[2px] ${hatch}`} aria-hidden="true" />Not seen by the satellite: unknown</span>}
          {fm.permanent_water && <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-water ring-1 ring-forest/15" aria-hidden="true" />Lake or river: floods not measured here</span>}
        </p>
      </div>
    </div>
  )
}
