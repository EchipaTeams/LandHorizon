import { useId } from 'react'

// The landing's "Four answers" charts (Checks.tsx), fed by the real answer. Each line draws in with CSS (.lh-line in
// styles.css, "Report charts"), behind reduced motion.

const MUTE = '#4b6359'

/** Cross-section like the landing's: river, bank, your plot, and the real height on the dimension line.
 *  The backend has no distance to the river, so unlike the landing there is no "380 m away". */
// Below this HAND the plot is drawn at stream level; see docs/flood-validation.md
const LOW_HAND_M = 1

export function HeightChart({ m }: { m: number }) {
  const hatch = useId()
  // Under 1 m the plot is drawn at stream level (y 132), not well above it.
  const low = m < LOW_HAND_M
  const ground = low
    ? 'M0,150 C40,150 60,152 84,156 L118,156 C140,156 150,140 176,132 L480,132'
    : 'M0,150 C40,150 60,152 84,156 L118,156 C140,156 150,140 176,124 C214,100 250,96 290,92 C330,88 360,86 400,85 L480,84'
  return (
    <figure className="mt-4">
      <svg viewBox="0 56 480 114" className="w-full" role="img" aria-label={`Cross-section: the plot sits ${m} metres above the nearest stream or drainage channel. Not to scale.`}>
        <defs>
          <pattern id={hatch} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" stroke="#0d2e23" strokeOpacity="0.16" strokeWidth="1" />
          </pattern>
        </defs>
        <path d={`${ground} L480,170 L0,170 Z`} fill="#f3efe5" />
        <path d={`${ground} L480,170 L0,170 Z`} fill={`url(#${hatch})`} />
        <path d="M0,132 L112,132 L118,156 C90,156 50,152 0,150 Z" fill="#9cc0da" />
        <line x1="0" x2="480" y1="132" y2="132" stroke="#3f7fb0" strokeDasharray="3 4" strokeOpacity="0.8" />
        <text x="8" y="112" fontSize="13" fill="#2b5f86">
          <tspan x="8">nearest stream or</tspan>
          <tspan x="8" dy="15">drainage channel</tspan>
        </text>
        <path d={ground} fill="none" stroke="#0d2e23" strokeOpacity="0.55" strokeWidth="1.5" />
        <path className="lh-line" d={low ? 'M330,132 L420,132' : 'M330,88 C360,86 380,85.5 420,84.8'} fill="none" stroke="#9bd12a" strokeWidth="7" strokeLinecap="round" pathLength={1} />
        <text x="372" y={low ? 118 : 72} fontSize="14" fill="#0d2e23" textAnchor="middle" fontWeight="500">your plot</text>
        {low ? (
          <text x="372" y="152" fontSize="14" fill="#0d2e23" fontWeight="500" textAnchor="middle" className="tabular">{m} m, at stream level</text>
        ) : (
          <>
            <line x1="440" x2="440" y1="132" y2="86" stroke="#0d2e23" strokeWidth="1.25" />
            <line x1="434" x2="446" y1="132" y2="132" stroke="#0d2e23" strokeWidth="1.25" />
            <line x1="434" x2="446" y1="86" y2="86" stroke="#0d2e23" strokeWidth="1.25" />
            <text x="430" y="114" fontSize="14" fill="#0d2e23" fontWeight="500" textAnchor="end" className="tabular">{m} m</text>
          </>
        )}
      </svg>
      <figcaption className="mt-1 text-[0.8125rem] text-ink-mute">Not to scale.</figcaption>
    </figure>
  )
}

/** The landing's movement chart. The backend sends one average rate (mm a year), not a history, so the line is the trend (rate x years),
 *  not measured points. Swap for the measured EGMS series when the API sends it.
 *  No rate (Unknown) = empty axes with the reason, never a flat "stable" line. */
export function GroundChart({ rate, release }: { rate: number | null; release: string }) {
  const [from, to] = (release.match(/\d{4}/g) ?? []).map(Number)
  const years = from && to && to > from ? [from, to] : [0, 1]
  const n = (years[1] - years[0]) * 4 // quarters, like the landing
  const values = rate == null ? [] : [0, rate * (years[1] - years[0])]
  const lo = Math.floor(Math.min(0, ...values) - 1)
  const hi = Math.ceil(Math.max(0, ...values) + 1)
  const step = Math.max(1, Math.ceil((hi - lo) / 3))
  const ticks = rate == null ? [0] : [0, ...Array.from({ length: 4 }, (_, k) => -(k + 1) * step).filter((t) => t >= lo), ...Array.from({ length: 4 }, (_, k) => (k + 1) * step).filter((t) => t <= hi)]
  const W = 480
  const H = 170
  const pad = { l: 34, r: 18, t: 10, b: 22 }
  const x = (i: number) => pad.l + (i / n) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i * n).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const known = rate != null && from
  return (
    <figure className="mt-4">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={known ? `Straight trend line from this plot's average rate, ${rate} millimetres a year, from ${years[0]} to ${years[1]}.` : 'No ground movement measured for this plot.'}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#0d2e23" strokeOpacity={v === 0 ? 0.35 : 0.1} strokeDasharray={v === 0 ? '4 4' : undefined} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill={MUTE} className="tabular">{v}</text>
          </g>
        ))}
        {from && [years[0], Math.round((years[0] + years[1]) / 2), years[1]].map((yr) => (
          <text key={yr} x={x((yr - years[0]) * 4)} y={H - 4} fontSize="12" fill={MUTE} textAnchor="middle" className="tabular">{yr}</text>
        ))}
        {known ? (
          <>
            <path className="lh-line" d={d} fill="none" stroke="#186b54" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" pathLength={1} />
            <circle cx={x(n)} cy={y(values[1])} r="4.5" fill="#c5f54a" stroke="#0d2e23" strokeWidth="1.5" />
          </>
        ) : (
          <text x={(W + pad.l) / 2} y={y(0) - 14} textAnchor="middle" fontSize="14" fill={MUTE}>No measurement for this plot</text>
        )}
      </svg>
      <figcaption className="mt-1 text-[0.8125rem] leading-relaxed text-ink-mute">
        {known ? (
          <>
            Millimetres, relative to {years[0]}. Below zero means the ground went down.{' '}
            <span className="rounded-[3px] border border-forest/20 px-1.5 py-px text-[0.75rem] font-medium text-ink-soft">Trend</span>{' '}
            A straight line from this plot's average rate, not the measured history.
          </>
        ) : (
          'Millimetres per year. Shown once ground motion is measured here.'
        )}
      </figcaption>
    </figure>
  )
}
