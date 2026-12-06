// Pure: turns the API's answer into the words the report shows. Rules (AGENTS.md section 11):
// unknown/null is "Unknown" plus a reason, never 0, "low" or "stable"; dates are radar passes, not "flooded on".
import type { components } from './schema'

export type Evidence = components['schemas']['Evidence']
export type Polygon = components['schemas']['Polygon']
/** One of the squares POST /similar returns */
export type Square = components['schemas']['SimilarSquare']

export type Answer = {
  status: 'measured' | 'unknown'
  value: string
  lines: string[]
  source: string
}

/** Galați pilot area, the only place the backend covers: [west, south, east, north] */
export const AREA_BBOX = [27.5, 45.35, 28.25, 45.85] as const

export const FARMLAND_CAVEAT =
  "On farmland, radar flood detections can include false alarms. GFM's documentation names 'certain growing conditions and agricultural practices over cropland' as a cause."

const pct = (x: number) => (x > 0 && x < 0.005 ? '<1%' : `${Math.round(x * 100)}%`) // never 0% for a little water
export const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** One decimal like the API's reasons (.1%): 0.499 reads 49.9%, never 50% where a threshold is 50% */
const pctOne = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The API's overall verdict (older saved reports have none) */
export const verdict = (e: Evidence) => e.overall as Evidence['overall'] | undefined

export const VERDICT_LABEL = { flagged: 'Flagged', not_flagged: 'Not flagged', incomplete: 'Incomplete' } as const

const waterLine = (f: Evidence['flood']) =>
  (f.water_fraction ?? 0) > 0 ? `${pctOne(f.water_fraction)} of this plot is a river or lake; flood maps leave permanent water out.` : null

/** flooded_fraction is a share of the pixels the radar could judge (permanent water is left out), not of the whole plot */
const ofPlot = (f: Evidence['flood']) => ((f.water_fraction ?? 0) > 0 || f.observed_fraction < 1 ? 'of the part of the plot the radar could judge' : 'of the plot')

export function flood(e: Evidence): Answer {
  const f = e.flood
  const source = `Flood maps from Sentinel-1 radar (Copernicus GFM), ${day(f.period_start)} to ${day(f.period_end)}`
  const water = waterLine(f)
  if (f.status === 'unknown' || f.flooded_fraction == null) {
    const lines = [`The radar could judge only ${pctOne(f.observed_fraction)} of this plot, so its flood history is unknown. We need at least half to answer.`]
    // Both can hold: a high plot with a pond. A lake sits low, so its terrain is flagged and high ground isn't named.
    if (water) lines.push(water)
    if (e.terrain.hand_m != null && verdict(e)?.terrain.status === 'not_flagged')
      lines.push(`The plot sits ${e.terrain.hand_m} m above the nearest stream. Flood maps leave out high ground, which is a common reason.`)
    return { status: 'unknown', value: 'Unknown', lines, source }
  }
  const seen = `${f.n_passes} radar passes over each spot, ${pct(f.observed_fraction)} of the plot seen.`
  const share = ofPlot(f)
  if (f.flood_dates.length === 0) {
    const none = f.flooded_fraction === 0
    return {
      status: 'measured',
      value: none ? 'No water seen' : `Water on ${pct(f.flooded_fraction)} ${share} at least once`,
      lines: [
        none
          ? 'Sentinel-1 did not see water on this plot in this period. That is not proof it never floods.'
          : `Seen only in small patches, never on 5% or more ${share} in one pass. That is not proof it never floods.`,
        seen,
        ...(water ? [water] : []),
      ],
      source,
    }
  }
  // One year: the dates fit in a sentence. Several years: count them; the card's month grid shows when
  const years = floodGrid(f)
  const wetYears = years.filter((r) => r.months.some((m) => m.state === 'wet')).length
  // The value is the share ever seen wet, not one flood's extent: the first line says so (critique 2026-11-25)
  const first =
    years.length > 1
      ? `Seen under water at least once ${period(f)}: in ${wetYears} of ${years.length} years, last on ${day([...f.flood_dates].sort().at(-1)!)}.`
      : `Seen under water at least once ${period(f)}: on ${f.flood_dates.map(day).join(', ')}.`
  return { status: 'measured', value: `Water seen on ${pct(f.flooded_fraction)} ${share}`, lines: [first, seen, ...(water ? [water] : []), FARMLAND_CAVEAT], source }
}

/** "in 2024" or "between 2015 and 2025" */
const period = (f: Evidence['flood']) =>
  f.period_start.slice(0, 4) === f.period_end.slice(0, 4) ? `in ${f.period_start.slice(0, 4)}` : `between ${f.period_start.slice(0, 4)} and ${f.period_end.slice(0, 4)}`

/** "What this means for you": what a buyer can do next with each answer. Plain steps, never a verdict or a score;
 *  the screening-tool limit is always last. Wording needs the team's OK (it is advice, not data). */
export function meaning(e: Evidence): string[] {
  const f = e.flood
  const g = e.ground
  return [
    f.status === 'unknown' || f.flooded_fraction == null
      ? 'We could not tell whether this plot floods. Ask the seller and the neighbours about past floods.'
      : f.flood_dates.length
        ? 'Radar saw standing water on part of this plot. Ask the seller and the neighbours when and how often it floods.'
        : f.flooded_fraction > 0
        ? `Radar saw water on ${pct(f.flooded_fraction)} ${ofPlot(f)} at least once ${period(f)}, but never on 5% or more in one pass. It only sees the days a satellite passed, so ask locally about older floods.`
        : `Radar saw no water here ${period(f)}. It only sees the days a satellite passed, so ask locally about older floods.`,
    g.status === 'unknown' || g.velocity_mm_yr == null
      ? 'Ground movement could not be measured here. If you plan to build, a geotechnical study is the way to know.'
      : `The ground moves ${g.velocity_mm_yr > 0 ? '+' : ''}${g.velocity_mm_yr.toFixed(1)} mm a year on average. If you plan to build, a geotechnical study tells you what that means for foundations.`,
    'LandHorizon is a screening tool, not a geotechnical study or land survey. Have the plot checked on site before you buy.',
  ]
}

export type FloodMonth = { state: 'wet' | 'clear' | 'none'; dates: string[] }
/** The flood card's month grid (the landing's "Four answers" grid): a row per year of the period, a cell per month.
 *  'none' = outside the period; 'clear' = no flood date (a month with no usable pass looks the same); a partly covered month counts as covered. */
export function floodGrid(f: Evidence['flood']): { year: number; months: FloodMonth[] }[] {
  const [from, to] = [f.period_start.slice(0, 7), f.period_end.slice(0, 7)]
  const rows = []
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    const months = Array.from({ length: 12 }, (_, m): FloodMonth => {
      const ym = `${year}-${String(m + 1).padStart(2, '0')}`
      const dates = f.flood_dates.filter((d) => d.startsWith(ym))
      return { state: ym < from || ym > to ? 'none' : dates.length ? 'wet' : 'clear', dates }
    })
    rows.push({ year, months })
  }
  return rows
}

export function terrain(e: Evidence): Answer {
  const why = (verdict(e)?.terrain.reasons ?? []).map(upper).map((r) => `${r}.`)
  const source = 'Height above the nearest stream, from the Copernicus 30 m elevation model (HAND)'
  if (e.terrain.status === 'unknown' || e.terrain.hand_m == null)
    return { status: 'unknown', value: 'Unknown', lines: why.length ? why : ['There is no elevation data under most of the plot.'], source }
  return {
    status: 'measured',
    value: `${e.terrain.hand_m} m`,
    lines: ['How high the plot sits above the nearest stream or river.', ...why],
    source,
  }
}

const NOT_GEOTECH = 'Not a geotechnical or damage assessment.'

export const ground = (e: Evidence): Answer => groundOf(e.ground)

/** Ground movement from the ground block alone: a report's or a similar square's (same Ground model) */
function groundOf(g: Evidence['ground']): Answer {
  const source = `European Ground Motion Service (EGMS), from Sentinel-1 radar, ${g.release}`
  if (g.status === 'unknown' || g.velocity_mm_yr == null) {
    const why =
      g.n_cells === 0
        ? 'Ground motion is mapped in 100 m squares, and none has its centre inside this plot.'
        : 'Too few of the 100 m squares inside this plot have a reliable measurement.'
    return {
      status: 'unknown',
      value: 'Unknown',
      lines: [why, 'No value means no reliable measurement, not stable ground.', NOT_GEOTECH],
      source,
    }
  }
  const v = g.velocity_mm_yr
  return {
    status: 'measured',
    value: `${v > 0 ? '+' : ''}${v.toFixed(1)} mm a year`,
    lines: [
      v < 0 ? 'The ground is sinking slowly.' : v > 0 ? 'The ground is rising slowly.' : 'No movement measured.',
      `Based on ${g.n_cells} measured ${g.n_cells === 1 ? 'square' : 'squares'} (100 m) inside the plot.`,
      NOT_GEOTECH,
    ],
    source,
  }
}

/** Checked before calling the API, so a plot outside the pilot area costs no request */
export function insideArea(p: Polygon): boolean {
  const [w, s, e, n] = AREA_BBOX
  return p.coordinates.every((ring) => ring.every(([lon, lat]) => lon >= w && lon <= e && lat >= s && lat <= n))
}

/** Message for a failed request. 503 is a broken server, never "Unknown" and never mock data. */
export function errorMessage(status: number, detail?: unknown): string {
  if (status === 422 && typeof detail === 'string') return 'This plot is outside the covered area. Draw it inside the Galați pilot area.'
  if (status === 422) return "The plot shape isn't valid. Draw it again with at least three corners."
  if (status === 503) return 'Server not ready: the satellite data is not loaded on the server yet. Try again later.'
  if (status === 429) return 'Too many checks in a minute. Wait a minute and try again.'
  if (status === 0) return "Can't reach the LandHorizon server right now. Check your connection and try again later."
  if (status < 300) return "The server's answer could not be read. Try again later."
  return `Something went wrong on the server (error ${status}). Try again later.`
}

/** Plot area in hectares on the sphere (same formula as turf's ringArea); holes are not drawn by our tools */
export function areaHa(ring: number[][]): number {
  const R = 6378137
  const rad = Math.PI / 180
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [lon1, lat1] = ring[i]
    const [lon2, lat2] = ring[i + 1]
    sum += (lon2 - lon1) * rad * (2 + Math.sin(lat1 * rad) + Math.sin(lat2 * rad))
  }
  return Math.abs((sum * R * R) / 2) / 10_000
}

export const formatHa = (ha: number) => (ha < 10 ? `${ha.toFixed(2)} ha` : `${Math.round(ha)} ha`)

/** One plain line before the cards: what was measured, what wasn't */
/** The report's three answers, in the order every view shows them (cards, overview row, My reports, PDF, previews) */
export const ANSWERS = [
  { id: 'flood', title: 'Flood history', short: 'Flood', preview: 'the dates radar saw water', of: flood },
  { id: 'height', title: 'Height above nearest stream', short: 'Height', preview: 'metres above the stream', of: terrain },
  { id: 'ground', title: 'Ground movement', short: 'Ground', preview: 'mm a year, or Unknown and why', of: ground },
] as const
export type AnswerId = (typeof ANSWERS)[number]['id']

export function summary(e: Evidence): string {
  const unknown = ANSWERS.filter((x) => x.of(e).status === 'unknown').map((x) => x.title.toLowerCase())
  if (unknown.length === 0) return 'All three answers were measured for this plot.'
  if (unknown.length === 3) return 'The satellites could not answer any of the three questions for this plot. The reasons are below.'
  const list = unknown.length === 1 ? unknown[0] : `${unknown[0]} and ${unknown[1]}`
  return `${3 - unknown.length} of 3 answers measured. ${list[0].toUpperCase() + list.slice(1)} ${unknown.length === 1 ? 'is' : 'are'} unknown for this plot; the reason is in ${unknown.length === 1 ? 'its card' : 'their cards'}.`
}

const year = (iso: string) => iso.slice(0, 4)

/** "Radar flood records 2024 · ground motion 2020-2025": the periods behind the answers, from the API (never hard-coded) */
export function periods(e: Evidence): string {
  const a = year(e.flood.period_start)
  const b = year(e.flood.period_end)
  return `Radar flood records ${a === b ? a : `${a} to ${b}`} · ground motion ${e.ground.release}`
}

/** Share links: the plot's corners in the URL hash, "lon,lat;lon,lat;…" to 6 decimals (about 10 cm) */
export const encodePlot = (p: Polygon) => p.coordinates[0].map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';')

/** Reads a shared plot back. Anyone can edit a URL, so anything that isn't a closed ring of real coordinates is refused. */
export function decodePlot(s: string): Polygon | null {
  try {
    s = decodeURIComponent(s)
  } catch {
    return null // a garbled %-escape
  }
  const p = { type: 'Polygon', coordinates: [s.split(';').map((pair) => pair.split(',').map(Number))] }
  return isPolygon(p) ? p : null
}

// Guards for data anyone can edit (share links, localStorage) or a server that changed its answer; they check what the
// report reads, so a bad entry is dropped instead of crashing the page. The types themselves stay generated (schema.d.ts).
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const date = (x: unknown) => typeof x === 'string' && !Number.isNaN(Date.parse(x))
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null
const status = (x: Record<string, unknown>) => x.status === 'measured' || x.status === 'unknown'

/** A closed ring of 4 to 1000 real lon/lat points */
export function isPolygon(x: unknown): x is Polygon {
  const ring = obj(x) && x.type === 'Polygon' && Array.isArray(x.coordinates) ? x.coordinates[0] : null
  return (
    Array.isArray(ring) &&
    ring.length >= 4 &&
    ring.length <= 1000 &&
    ring.every((pt) => Array.isArray(pt) && pt.length === 2 && num(pt[0]) && num(pt[1]) && Math.abs(pt[0]) <= 180 && Math.abs(pt[1]) <= 90) &&
    ring[0][0] === ring.at(-1)[0] &&
    ring[0][1] === ring.at(-1)[1]
  )
}

const strings = (x: unknown) => Array.isArray(x) && x.every((r) => typeof r === 'string')
const isVerdict = (x: unknown) => obj(x) && strings(x.reasons) && typeof x.status === 'string' && Object.hasOwn(VERDICT_LABEL, x.status)
/** Old reports have no overall; a new one must hold what the report view reads */
const isOverall = (o: unknown) => isVerdict(o) && isVerdict((o as Record<string, unknown>).flood) && isVerdict((o as Record<string, unknown>).terrain)

export function isEvidence(x: unknown): x is Evidence {
  if (!obj(x) || !obj(x.plot) || !obj(x.flood) || !obj(x.ground) || !obj(x.terrain)) return false
  const { plot, flood: f, ground: g, terrain: t } = x
  return (
    num(plot.area_ha) &&
    status(f) &&
    num(f.observed_fraction) &&
    num(f.n_passes) &&
    (f.flooded_fraction === null || num(f.flooded_fraction)) &&
    Array.isArray(f.flood_dates) &&
    f.flood_dates.every(date) &&
    date(f.period_start) &&
    date(f.period_end) &&
    status(g) &&
    (g.velocity_mm_yr === null || num(g.velocity_mm_yr)) &&
    num(g.n_cells) &&
    typeof g.release === 'string' &&
    status(t) &&
    (t.hand_m === null || num(t.hand_m)) &&
    (f.water_fraction === undefined || num(f.water_fraction)) &&
    (x.overall === undefined || isOverall(x.overall))
  )
}

// Similar plots (POST /similar): squares like the plot, but with no flood dates and higher ground (docs/architecture.md)

/** The middle of a ring: its corners' average, the closing point left out */
export function centre(ring: number[][]): [number, number] {
  const pts = ring.slice(0, -1)
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
}

/** The API's distance (km from the plot) as the card shows it */
export const formatKm = (k: number) => (k < 10 ? `${k.toFixed(1)} km` : `${Math.round(k)} km`)

/** A square's three answers in short, in the report's order. Unknown stays "Unknown", never a value. */
export function squareAnswers(s: Square): { short: string; value: string; unknown: boolean }[] {
  const f = s.flood
  const floodValue =
    f.status === 'unknown' || f.flooded_fraction == null
      ? 'Unknown'
      : f.n_flood_dates
        ? `Water on ${f.n_flood_dates} ${f.n_flood_dates === 1 ? 'date' : 'dates'}`
        : f.flooded_fraction === 0
          ? 'No water seen'
          : `Small patches (${pct(f.flooded_fraction)})` // water under 5% in every pass: not a flood date
  const t = s.terrain
  const heightValue = t.status === 'unknown' || t.hand_m == null ? 'Unknown' : `${t.hand_m} m`
  const g = groundOf(s.ground)
  return [
    { short: 'Flood', value: floodValue, unknown: floodValue === 'Unknown' },
    { short: 'Height', value: heightValue, unknown: heightValue === 'Unknown' },
    { short: 'Ground', value: g.value, unknown: g.status === 'unknown' },
  ]
}

/** What the list is, before and after the button. Never "lower risk": the site gives no risk answer, and a square is
 *  only higher with no flood date, not safer than a plot that never flooded either. */
export const SIMILAR_INTRO =
  'Places within 10 km, a little larger than this plot, higher above the stream and with no flood seen by radar.'

/** The API's largest pre-scanned size (main.SIMILAR_SIZES_HA): a plot this large or larger gets no list */
export const SIMILAR_MAX_HA = 100

/** An empty list explained: a plot with an unknown answer can't be matched, which is not an error */
export const noSimilar = (e: Evidence) =>
  e.plot.area_ha >= SIMILAR_MAX_HA
    ? `Plots of ${SIMILAR_MAX_HA} ha or more are too large to compare.`
    : e.flood.status === 'unknown' || e.flood.flooded_fraction == null || e.terrain.hand_m == null
      ? "Better plots need this plot's flood history and height to be measured, and one of them is unknown here."
      : 'No better plot within 10 km of this one.'

/** "0.2 m higher": what a square adds over the plot, the one difference the list is about. Null when either height is unknown. */
export function heightGain(s: Square, plotHand: number | null): string | null {
  if (plotHand == null || s.terrain.hand_m == null) return null
  const gain = s.terrain.hand_m - plotHand
  return gain < 0.05 ? 'slightly higher' : `${gain.toFixed(1)} m higher`
}

/** Under the list: one line instead of "Unknown" on every card (unknown matches only unknown, so it is usually all of them) */
export const groundNote = (unknown: number, total: number) =>
  `Ground movement: unknown for ${unknown === total ? `all ${total}` : `${unknown} of ${total}`}. Too few 100 m squares there have a reliable measurement, which is not the same as stable ground.`

/** The /similar answer holds what the list and the map read */
export function isSquares(x: unknown): x is Square[] {
  return (
    Array.isArray(x) &&
    x.every(
      (s) =>
        obj(s) && typeof s.id === 'string' && isPolygon(s.polygon) && num(s.area_ha) &&
        obj(s.flood) && status(s.flood) && (s.flood.flooded_fraction === null || num(s.flood.flooded_fraction)) &&
        obj(s.terrain) && status(s.terrain) && obj(s.ground) && status(s.ground) && typeof s.ground.release === 'string',
    )
  )
}
