import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import { distance, fromRuler, isCustom, KIND, LIMITS, locationVerdict, nudge, onRuler, TRACKS, upper, type Location, type Nearest, type Rule, type Track } from '../api/display'
import { Fold } from './Bits'

/** The limits the user may have moved, per track; LIMITS until they do */
export type Limits = Record<Track, Rule[]>

const hatch = 'bg-[repeating-linear-gradient(135deg,#e8e2d2_0_3px,transparent_3px_6px)]'
const limitText = (r: Rule) => `${r.side === 'max' ? 'within' : 'at least'} ${r.km} km`

/** Homes / Industry / Solar, drawn like the map's Satellite / Map switch. Nothing is picked until the user picks */
export function TrackSwitch({ track, onTrack, small = false }: { track: Track | null; onTrack: (t: Track) => void; small?: boolean }) {
  return (
    <div role="group" aria-label="What will you build?" className="inline-flex shrink-0 rounded-[9px] bg-cream p-0.5 text-[0.8125rem] font-medium">
      {(Object.keys(TRACKS) as Track[]).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onTrack(t)}
          aria-pressed={track === t}
          className={`cursor-pointer rounded-[7px] transition-colors ${small ? 'px-2.5 py-1' : 'px-3 py-1.5'} max-lg:min-h-11 max-lg:py-2.5 ${track === t ? 'bg-forest text-on-dark' : 'text-ink-soft hover:text-forest'}`}
        >
          {TRACKS[t]}
        </button>
      ))}
    </div>
  )
}

/** The location section's detail: the picked track's limits as rulers the user can move, the rest folded below.
 *  The question, the short answer and the verdict sit above it (Answers.tsx) */
export function LocationBody({ loc, track, limits, onTrack, onLimits }: {
  loc: Location
  track: Track | null
  limits: Limits
  onTrack: (t: Track) => void
  onLimits: (l: Limits) => void
}) {
  const t = track
  const rules = t ? limits[t] : []
  const v = t && locationVerdict(loc, t, rules)
  const custom = t !== null && isCustom(rules, t)
  const byKind = new Map(loc.nearest.map((n) => [n.kind, n]))
  const others = loc.nearest.filter((n) => !rules.some((r) => r.kind === n.kind))
  const setRule = (i: number, km: number) => t && onLimits({ ...limits, [t]: rules.map((r, j) => (j === i ? { ...r, km } : r)) })

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[0.875rem] text-ink-soft">What will you build?</span>
        <TrackSwitch track={track} onTrack={onTrack} />
      </div>
      {/* Only a flag or a gap gets words: "All limits met" is already in the menu and the card's header, and the rulers show it */}
      {(!v || v.status !== 'not_flagged') && (
        <ul className="mt-3 space-y-1 text-[0.9375rem] leading-snug text-forest">
          {!v ? <li>Pick one to see if this place fits it.</li> : v.reasons.map((r) => <li key={r}>{upper(r)}.</li>)}
        </ul>
      )}

      {t && (
        <>
          <ul className="mt-4 space-y-3.5">
            {rules.map((r, i) => (
              <li key={r.kind}>
                <Row n={byKind.get(r.kind)} kind={r.kind} searchKm={loc.search_km} />
                <Ruler n={byKind.get(r.kind)} rule={r} searchKm={loc.search_km} order={i} onLimit={(km) => setRule(i, km)} />
              </li>
            ))}
          </ul>
          <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 text-[0.8125rem] text-ink-mute">
            Drag a limit to set your own.
            {custom && (
              <button type="button" onClick={() => onLimits({ ...limits, [t]: LIMITS[t] })} className="cursor-pointer font-medium text-green-mid underline underline-offset-2 hover:text-forest">
                Back to the standard limits
              </button>
            )}
          </p>
        </>
      )}

      {/* Picked: the kinds the track doesn't judge fold away. Not picked: all seven, nothing else to show */}
      {t ? (
        <Fold label={`Also nearby (${others.length})`}>
          <Rows list={others} searchKm={loc.search_km} />
        </Fold>
      ) : (
        <div className="mt-4"><Rows list={loc.nearest} searchKm={loc.search_km} /></div>
      )}

      <span aria-hidden="true" className="dots-x mt-4 block text-green-mid/35" />
      <p className="mt-2 text-[0.75rem] text-ink-mute">
        Straight-line distances, not by road. {custom && 'Judged with your own limits, not the standard ones. '}
        Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-forest">OpenStreetMap contributors</a>
        {loc.osm_date && `, ${new Date(loc.osm_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}.
      </p>
    </>
  )
}

const Rows = ({ list, searchKm }: { list: Nearest[]; searchKm: number }) => (
  <ul className="space-y-1.5">
    {list.map((n) => <li key={n.kind}><Row n={n} kind={n.kind} searchKm={searchKm} /></li>)}
  </ul>
)

/** One kind: label and name on the left, the distance on the right */
function Row({ n, kind, searchKm }: { n: Nearest | undefined; kind: Nearest['kind']; searchKm: number }) {
  const none = n?.distance_km == null
  return (
    <p className="flex items-baseline justify-between gap-3 text-[0.875rem]">
      <span className="min-w-0 truncate">
        {KIND[kind]}
        {n?.name && <span className="text-ink-mute"> · {n.name}</span>}
      </span>
      <span className={`tabular shrink-0 ${none ? 'text-ink-mute' : 'font-medium'}`}>{n ? distance(n, searchKm) : `none mapped within ${searchKm} km`}</span>
    </p>
  )
}

/** A log ruler from 0.1 km to the search radius: the shaded side passes the limit, the dot is the plot's distance.
 *  The limit is a native range input (keyboard, touch and screen readers for free), its thumb drawn as the tick
 *  (styles.css "Location card"); its words sit under it, so "at least" (min) and "within" (max) read the right way round.
 *  While dragging, the tick follows the pointer exactly and the verdict updates with the round value; on release it
 *  settles on that value. Everything sits 4px in from each end, where the 8px thumb's centre can reach. */
function Ruler({ n, rule, searchKm, order, onLimit }: { n: Nearest | undefined; rule: Rule; searchKm: number; order: number; onLimit: (km: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null) // the pointer's place on the ruler, 0-100, while dragging
  const d = n?.distance_km ?? null
  const lim = drag ?? onRuler(rule.km, searchKm) * 100
  const dot = d === null ? null : onRuler(d, searchKm) * 100
  const broken = d !== null && (rule.side === 'max' ? d > rule.km : d < rule.km)
  const pos = (from: number, to: number) => ({ left: `${Math.min(from, to)}%`, width: `${Math.abs(to - from)}%` })
  const glide = drag === null ? 'motion-safe:transition-[left,width] motion-safe:duration-300 motion-safe:ease-(--ease-out-expo)' : ''
  const settle = () => setDrag(null)
  function key(e: KeyboardEvent) {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key] as 1 | -1 | undefined
    if (!dir) return
    e.preventDefault() // the native step is 1/1000 of the ruler; jump to the next round limit instead
    onLimit(nudge(rule.km, dir, searchKm))
  }
  return (
    <div className="relative mb-5 mt-1.5 h-5">
      <div className="absolute inset-y-0 left-1 right-1">
        <span className={`absolute inset-x-0 top-1/2 -translate-y-1/2 ${d === null ? `h-1.5 ${hatch}` : 'h-px bg-forest/20'}`} />
        <span className={`absolute top-1/2 h-2 -translate-y-1/2 rounded-[2px] bg-green-mid/20 ${glide}`} style={rule.side === 'max' ? pos(0, lim) : pos(lim, 100)} />
        {/* Past the limit: the gap between tick and dot, dashed */}
        {broken && dot !== null && <span className={`absolute top-1/2 border-t border-dashed border-forest/70 ${glide}`} style={pos(lim, dot)} />}
        {dot !== null && (
          <span
            className={`lh-dot absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${broken ? 'border-2 border-forest bg-paper' : 'bg-green-mid'}`}
            style={{ left: `${dot}%`, '--d': `${120 + order * 70}ms` } as CSSProperties}
          />
        )}
        {/* The limit in words, under its tick; kept inside the ruler at both ends */}
        <span
          aria-hidden="true"
          className={`tabular pointer-events-none absolute top-full mt-1 whitespace-nowrap text-[0.75rem] text-ink-soft ${glide}`}
          style={{ left: `${lim}%`, translate: lim < 15 ? '-4px 0' : lim > 85 ? 'calc(-100% + 4px) 0' : '-50% 0' }}
        >
          {limitText(rule)}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(lim * 10)}
        onChange={(e) => {
          const t = Number(e.target.value) / 1000
          setDrag(t * 100)
          onLimit(fromRuler(t, searchKm))
        }}
        onPointerUp={settle}
        onPointerCancel={settle}
        onBlur={settle}
        onKeyDown={key}
        aria-label={`Limit for ${KIND[rule.kind].toLowerCase()}`}
        aria-valuetext={limitText(rule)}
        className="lh-limit absolute inset-0 h-5 w-full"
      />
      <span className="sr-only">{n ? `${distance(n, searchKm)}, ${broken ? 'past' : d === null ? 'not judged against' : 'inside'} the limit` : ''}</span>
    </div>
  )
}
