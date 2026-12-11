import { useState } from 'react'
import { FilePdf, Trash } from '@phosphor-icons/react'
import { ANSWERS, formatHa, type Polygon } from '../api/display'
import type { SavedReport } from '../lib/account'
import { ArrowButton, BackLink } from './Buttons'
import { at, card } from './ui'

export type Sample = { name: string; note: string; expect: string; area_ha: number; geometry: Polygon }

// Entrances: the same wave as "Check a plot" (styles.css "Plot page"): heading 0, intro 80, content from 150 ms, each
// rising 8-10px out of a slight blur. CSS only, a handful of blocks a view (never one per card), and it plays once each time
// the view opens; reduced motion shows the final state

// public/sample-plots.geojson, grouped by its "expect" field: places that show a clear answer. The API's own 29 test plots
// (data/sample/plots.geojson) also hold known false alarms and edge cases, which are for tests, not for visitors
const GROUPS: [string, string][] = [
  ['flood_and_ground', 'Water seen and ground moving'],
  ['flood_sept_2024', 'Flooded in Sept 2024'],
  ['never_flooded', 'No water seen (control)'],
  ['unknown', 'High ground: the flood answer is Unknown'],
  ['permanent_water', 'Lake and river: permanent water, flood unknown'],
  ['probe', 'Only partly seen by the satellites'],
]

export function Samples({ samples, onPick, onBack }: { samples: Sample[]; onPick: (plot: Polygon) => void; onBack: () => void }) {
  const known = new Set(GROUPS.map(([k]) => k))
  const groups: [string, Sample[]][] = [
    ...GROUPS.map(([k, label]): [string, Sample[]] => [label, samples.filter((s) => s.expect === k)]),
    ['Other', samples.filter((s) => !known.has(s.expect))],
  ]
  return (
    <>
      <BackLink onClick={onBack} />
      <h1 className="lh-in mt-3 text-[2.5rem] leading-[1.02] tracking-[-0.02em]">Example plots</h1>
      <p style={at(80, 8)} className="lh-in mt-3 text-ink-soft">Places around Galați, grouped by what the satellite records show. Click one to check it.</p>
      {groups.filter(([, list]) => list.length > 0).map(([label, list], k) => (
        <section key={label} style={at(150 + k * 50, 10)} className="lh-in mt-6">
          <h2 className="font-sans text-[0.9375rem] font-medium tracking-normal text-ink-soft">{label}</h2>
          <ul className="mt-2 space-y-2">
            {list.map((s, i) => (
              <li key={s.name}>
                <button type="button" onClick={() => onPick(s.geometry)} className={`${card} w-full cursor-pointer !p-4 text-left transition-shadow hover:shadow-[0_24px_48px_-24px_rgba(4,20,15,0.6),0_0_0_1px_rgba(4,20,15,0.12)]`}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">Plot {i + 1}</span>
                    <span className="tabular shrink-0 text-[0.75rem] text-ink-mute">{formatHa(s.area_ha)}</span>
                  </span>
                  {/* The backend's own name and note help the team test, but read like internal tooling: dev server only */}
                  {import.meta.env.DEV && <span className="mt-1 block text-[0.8125rem] leading-snug text-ink-soft">{s.name}: {s.note}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

export function Help({ onBack }: { onBack: () => void }) {
  return (
    <>
      <BackLink onClick={onBack} />
      <h1 className="lh-in mt-3 text-[2.5rem] leading-[1.02] tracking-[-0.02em]">How it works</h1>
      <div style={at(80, 10)} className="lh-in mt-5 space-y-4 text-[0.9375rem] leading-relaxed text-ink-soft">
        <p>Press Draw on the map and outline your plot (polygon, rectangle, circle or freehand), then press Check this plot. Edit corners fixes a corner without redrawing, and notes mark things like a well or a road. Only its outline is sent to our server, which reads the satellite records for that exact shape.</p>
        <p><strong className="font-medium text-forest">Flood history:</strong> the dates Sentinel-1 radar saw standing water on the plot.</p>
        <p><strong className="font-medium text-forest">Height above the nearest stream or drainage channel:</strong> how high the plot sits above it.</p>
        <p><strong className="font-medium text-forest">Ground movement:</strong> whether the ground slowly sinks or rises, in mm a year.</p>
        <p><strong className="font-medium text-forest">Unknown</strong> means the satellites could not measure it here. Each card says why. It never means safe.</p>
        <p>Only the Galați pilot area is covered for now: the land around Galați city, about 58 by 56 km, inside the dotted line on the map. This is a screening tool, not a geotechnical study or land survey.</p>
      </div>
    </>
  )
}

/** Every report checked while logged in (demo account, this browser only): open it, print it, or delete it */
export function MyReports({ user, reports, onOpen, onPdf, onDelete, onDraw, onBack }: {
  user: string | null
  reports: SavedReport[]
  onOpen: (r: SavedReport) => void
  onPdf: (r: SavedReport) => void
  onDelete: (id: string) => void
  onDraw: () => void
  onBack: () => void
}) {
  const [confirm, setConfirm] = useState<string | null>(null) // delete asks once, in place
  const small = 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-forest/20 px-3 text-[0.8125rem] font-medium text-forest transition-colors hover:border-forest/50 hover:bg-forest/[0.04]'
  return (
    <>
      <BackLink onClick={onBack} />
      <h1 className="lh-in mt-3 text-[2.5rem] leading-[1.02] tracking-[-0.02em]">My reports</h1>
      {!user ? (
        <>
          <p style={at(80, 8)} className="lh-in mt-3 text-ink-soft">Log in to keep every plot you check, and open its report again later.</p>
          <div style={at(150, 8)} className="lh-in mt-6">
            <ArrowButton onClick={() => (location.href = '/login')}>Log in</ArrowButton>
          </div>
        </>
      ) : reports.length === 0 ? (
        <>
          <p style={at(80, 8)} className="lh-in mt-3 text-ink-soft">No saved reports yet. Every plot you check while logged in is saved here.</p>
          <div style={at(150, 8)} className="lh-in mt-6">
            <ArrowButton onClick={onDraw}>Check a plot</ArrowButton>
          </div>
        </>
      ) : (
        <>
          <p style={at(80, 8)} className="lh-in mt-3 text-ink-soft">
            {reports.length} {reports.length === 1 ? 'report' : 'reports'}, newest first. Saved in this browser only.
          </p>
          <ul style={at(150, 10)} className="lh-in mt-5 space-y-3">
            {reports.map((r) => (
              <li key={r.id} className={`${card} !p-4`}>
                <p className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{r.place ?? 'Galați pilot area'}</span>
                  {r.mock && <span className="shrink-0 text-[0.75rem] font-semibold text-[#b3261e]">MOCK</span>}
                </p>
                <p className="tabular mt-0.5 text-[0.8125rem] text-ink-mute">
                  {formatHa(r.data.plot.area_ha)} · {new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-[0.8125rem] leading-snug">
                  {ANSWERS.map(({ id, short, of }) => {
                    const a = of(r.data)
                    return (
                      <div key={id}>
                        <dt className="text-ink-mute">{short}</dt>
                        <dd className={`font-medium ${a.status === 'unknown' ? 'text-ink-mute' : ''}`}>{a.value}</dd>
                      </div>
                    )
                  })}
                </dl>
                <div className="mt-3.5 flex items-center gap-2">
                  <button type="button" onClick={() => onOpen(r)} className={small}>Open</button>
                  <button type="button" onClick={() => onPdf(r)} className={small}>
                    <FilePdf weight="bold" className="size-3.5" aria-hidden="true" />
                    Open as PDF
                  </button>
                  {confirm === r.id ? (
                    <button type="button" onClick={() => onDelete(r.id)} className={`${small} ml-auto border-[#b3261e]/40 text-[#7a1a14] hover:border-[#b3261e]`}>
                      Delete it
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirm(r.id)} aria-label="Delete this report" className="ml-auto grid size-9 cursor-pointer place-items-center rounded-md text-ink-mute hover:bg-forest/[0.06] hover:text-forest">
                      <Trash weight="bold" className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
