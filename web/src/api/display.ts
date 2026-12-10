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

export const pct = (x: number) => (x > 0 && x < 0.005 ? '<1%' : `${Math.round(x * 100)}%`) // never 0% for a little water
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
    'Before you buy, have the plot checked on site.', // the screening-tool line is in the panel's footer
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
    lines: why.length ? why : ['How high the plot sits above the nearest stream or drainage channel.'], // old reports have no reasons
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

/** The largest plot a check accepts (mibu, 6 Dec 2026): a plot, not a district.
 *  shortcut: the API has no size cap yet (Matei's plan task 5); set this to his number when it lands */
export const MAX_HA = 100
export const tooLarge = (ha: number) => `This plot is ${formatHa(ha)}. The largest plot we check is ${MAX_HA} ha: zoom in and draw just your plot.`

/** One plain line before the cards: what was measured, what wasn't */
/** The report's three satellite answers, in the order every view shows them (shelves, step 3, My reports, PDF) */
export const ANSWERS = [
  // question: what the buyer asks, the card's title on screen; title: the PDF's plainer heading
  { id: 'flood', title: 'Flood history', question: 'Has it flooded?', short: 'Flood', of: flood },
  { id: 'height', title: 'Height above nearest stream', question: 'How high above the nearest stream?', short: 'Height', of: terrain },
  { id: 'ground', title: 'Ground movement', question: 'Is the ground sinking?', short: 'Ground', of: ground },
] as const
export type AnswerId = (typeof ANSWERS)[number]['id']

/** One status vocabulary for the question list and the cards: the API's verdict where it judges (flood, height),
 *  else Measured; any unknown answer is incomplete, shown as Unknown */
export type Status = 'flagged' | 'not_flagged' | 'incomplete' | 'measured'
export function statusOf(id: AnswerId, e: Evidence, a: Answer): Status {
  if (a.status === 'unknown') return 'incomplete'
  const v = id === 'flood' ? e.overall?.flood : id === 'height' ? e.overall?.terrain : undefined // old reports have no overall
  return v?.status ?? 'measured'
}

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

const isLevel = (l: unknown) => obj(l) && strings(l.reasons) && (l.level === 'low' || l.level === 'medium' || l.level === 'high' || l.level === 'unknown')
const isLikelihood = (l: unknown) => obj(l) && isLevel(l.flood) && isLevel(l.ground)

const isNearest = (n: unknown) =>
  obj(n) && typeof n.kind === 'string' && Object.hasOwn(KIND, n.kind) && (n.name === null || typeof n.name === 'string') && (n.distance_km === null || num(n.distance_km))
const isLocation = (l: unknown) =>
  obj(l) && num(l.search_km) && Array.isArray(l.nearest) && l.nearest.every(isNearest) && isVerdict(l.residential) && isVerdict(l.industrial) && (l.solar === undefined || isVerdict(l.solar))

const pctOrNull = (x: unknown) => x === null || num(x)
const isSolar = (s: unknown) =>
  obj(s) && isVerdict(s.verdict) && Array.isArray(s.capacity_mwp) && s.capacity_mwp.length === 2 && s.capacity_mwp.every(num) &&
  obj(s.slope) && status(s.slope) && pctOrNull(s.slope.median_pct) && pctOrNull(s.slope.steep_pct) &&
  (s.slope.facing === null || (typeof s.slope.facing === 'string' && Object.hasOwn(FACING, s.slope.facing)))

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
    (x.overall === undefined || isOverall(x.overall)) &&
    (x.location === undefined || isLocation(x.location)) && // reports saved before 6 Dec 2026 have no location
    (x.likelihood === undefined || isLikelihood(x.likelihood)) && // and those saved before 10 Dec 2026 have no likelihood
    (x.solar === undefined || isSolar(x.solar)) // nor solar
  )
}

// ---- Location card: straight-line distances from OpenStreetMap, judged for what the user will build ----

export type Location = Evidence['location']
export type Nearest = Location['nearest'][number]
export type Kind = Nearest['kind']
export type Track = 'residential' | 'industrial' | 'solar'
type Verdict = Location['residential']
/** max: the limit is the farthest it may be; min: the nearest it may be */
export type Rule = { kind: Kind; km: number; side: 'max' | 'min' }

/** What the user picks, before the check or on the card; the API judges them all, so switching needs no new check */
export const TRACKS: Record<Track, string> = { residential: 'Homes', industrial: 'Industry', solar: 'Solar' }

/** The API's standard limits (RESIDENTIAL_*, INDUSTRIAL_* and SOLAR_* in api/main.py), in the API's order.
 *  shortcut: a copy of the API's constants (Matei OK'd it for the demo, 6 Dec 2026). The test runs judge() with these against
 *  the API's own verdicts, so a limit changed in api/main.py fails npm test once mock.json is regenerated. */
export const LIMITS: Record<Track, Rule[]> = {
  residential: [{ kind: 'town', km: 25, side: 'max' }, { kind: 'main_road', km: 3, side: 'max' }, { kind: 'food', km: 5, side: 'max' }],
  industrial: [{ kind: 'settlement', km: 0.5, side: 'min' }, { kind: 'main_road', km: 5, side: 'max' }, { kind: 'town', km: 30, side: 'max' }],
  solar: [{ kind: 'power_line', km: 5, side: 'max' }, { kind: 'main_road', km: 5, side: 'max' }],
}

/** Card labels. "Centre": OSM maps a settlement as one point, so a plot inside a town can still be 1-2 km from it */
export const KIND: Record<Kind, string> = {
  town: 'Town of 10,000+', settlement: 'Village or town centre', main_road: 'Main road', railway: 'Railway line',
  station: 'Railway station', power_line: 'High-voltage line', food: 'Food shop or market',
}
const lower = (k: Kind) => KIND[k].toLowerCase() // the API's words in its reasons

const km = (d: number) => `${d.toFixed(1)} km` // the API rounds to 0.1 and writes "1.0 km", so do we

/** "6.3 km", "touches the plot" (0.0), or "none mapped within 50 km" (null: nothing in OSM, not a measured absence) */
export const distance = (n: Nearest, searchKm: number) =>
  n.distance_km === null ? `none mapped within ${searchKm} km` : n.distance_km === 0 ? 'touches the plot' : km(n.distance_km)

/** The API's judge_distances(), for limits the user moved; with LIMITS it gives the API's verdicts word for word (tested) */
export function judge(nearest: Nearest[], rules: Rule[], searchKm: number): Verdict {
  const got = new Map(nearest.map((n) => [n.kind, n]))
  const missing = rules.filter((r) => got.get(r.kind)?.distance_km == null)
  if (missing.length)
    return { status: 'incomplete', reasons: missing.map((r) => `no ${lower(r.kind)} mapped within ${searchKm} km (OpenStreetMap can be incomplete)`) }
  const flagged: string[] = []
  const fine: string[] = []
  for (const r of rules) {
    const n = got.get(r.kind)!
    const d = n.distance_km!
    const what = `the nearest ${lower(r.kind)}${n.name ? ` (${n.name})` : ''}${d === 0 ? ' touches or crosses the plot' : ` is ${km(d)} away`}`
    if (r.side === 'max' ? d > r.km : d < r.km) flagged.push(`${what}, ${r.side === 'max' ? 'over' : 'under'} ${r.km} km`)
    else fine.push(d === 0 ? what : `${what}, ${r.side === 'max' ? 'within' : 'at least'} ${r.km} km`)
  }
  return flagged.length ? { status: 'flagged', reasons: flagged } : { status: 'not_flagged', reasons: fine }
}

const isCustom = (rules: Rule[], t: Track) => rules.some((r, i) => r.km !== LIMITS[t][i].km)

/** The verdict for the picked track: the API's own while the limits are standard, ours (same rule, tested) once moved */
export function locationVerdict(loc: Location, t: Track, rules: Rule[]): Verdict {
  // Reports saved before 10 Dec 2026, and an API not redeployed since, have the distances but no solar verdict
  const given = loc[t] as Verdict | undefined
  return isCustom(rules, t) || !given ? judge(loc.nearest, rules, loc.search_km) : given
}
export { isCustom }

/** The location's answer in the report's question list: which limit fails, in a few words */
export function locationShort(loc: Location, t: Track | null, rules: Rule[]) {
  if (!t) return 'Pick homes, industry or solar'
  const v = locationVerdict(loc, t, rules)
  if (v.status === 'incomplete') return 'Not all mapped'
  if (v.status === 'not_flagged') return 'All limits met'
  const got = new Map(loc.nearest.map((n) => [n.kind, n.distance_km]))
  return rules
    .filter((r) => { const d = got.get(r.kind); return d != null && (r.side === 'max' ? d > r.km : d < r.km) })
    .map((r) => `${KIND[r.kind]} too ${r.side === 'max' ? 'far' : 'close'}`)
    .join(', ')
}

// ---- Solar: does the land itself suit a solar park? (the distances are the location card's) ----

export type Solar = Evidence['solar']
const FACING = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' } as const

/** The land's one-line answer: its slope in words; the chip beside it says whether that is flagged */
export function solarShort(s: Solar): string {
  const { median_pct: m, steep_pct: steep, facing } = s.slope
  if (s.slope.status === 'unknown' || m === null || steep === null) return 'Slope not measured here'
  const broken = s.verdict.status === 'flagged' ? s.verdict.reasons.join(' ') : ''
  if (broken.includes('lake or river')) return 'Partly lake or river' // the elevation model is flat on water
  if (broken.includes('ha, over')) return 'Too large for a solar park on farmland'
  const lie = m < 2 ? 'Nearly flat' : facing ? `Slopes ${m}%, facing ${FACING[facing]}` : `Slopes ${m}%, in no single direction`
  return steep - m >= 3 ? `${lie}, ${steep}% or more in places` : lie // the steep part is what flags a plot
}

/** "Room for about 4 to 8 MWp of panels": from the plot's area alone */
export const capacity = (s: Solar) =>
  s.capacity_mwp[1] < 0.2 ? 'Too small for a solar park: room for under 0.2 MWp of panels' : `Room for about ${s.capacity_mwp[0]} to ${s.capacity_mwp[1]} MWp of panels`

const LO = 0.1 // the ruler's left end; 0.0 (touching) sits there too
/** Where a distance sits on the card's ruler, 0 to 1: a log scale from 0.1 km to the search radius, so 0.5 km and 30 km both read */
export const onRuler = (d: number, searchKm: number) => Math.min(1, Math.max(0, Math.log(Math.max(d, LO) / LO) / Math.log(searchKm / LO)))

/** A ruler position back to a limit the user can read: 0.1 km steps under 1 km, 0.5 under 10, then whole km.
 *  Below the search radius, as in api/main.py: a limit at the radius could never be broken. */
export function fromRuler(t: number, searchKm: number) {
  const d = LO * (searchKm / LO) ** t
  const step = d < 1 ? 0.1 : d < 10 ? 0.5 : 1
  return Math.min(searchKm - 1, Math.max(LO, Number((Math.round(d / step) * step).toFixed(1)))) // toFixed: 3 × 0.1 is 0.30000000000000004
}

/** The arrow keys on a limit: the next round value up or down (the same steps as fromRuler) */
export function nudge(d: number, dir: 1 | -1, searchKm: number) {
  const nice = [...Array.from({ length: 9 }, (_, i) => (i + 1) / 10), ...Array.from({ length: 18 }, (_, i) => (i + 2) / 2), ...Array.from({ length: 40 }, (_, i) => i + 10)].filter((v) => v < searchKm)
  return dir === 1 ? (nice.find((v) => v > d) ?? d) : (nice.filter((v) => v < d).at(-1) ?? d)
}

// ---- Flood map (POST /flood-map): where on the plot water was seen, date by date ----

export type FloodMap = components['schemas']['FloodMap']
export type FloodDay = FloodMap['floods']['features'][number]

/** Where a date sits on the period line, 0 (start) to 1 (end) */
export const floodAt = (iso: string, start: string, end: string) =>
  (Date.parse(iso) - Date.parse(start)) / (Date.parse(end) - Date.parse(start))

/** The land-cover note for one flood date, in architecture.md's words; nothing when there's no land-cover data.
 *  shortcut: "high" is half or more cropland; the docs give no cut-off, ask the lead if one is agreed */
export function croplandNote(share: number | null): string | null {
  if (share === null) return null
  return share >= 0.5
    ? 'This detection was on farmland, where radar flood detections can include false alarms.'
    : "This detection was mostly not on farmland, so it doesn't look like the known farmland false alarm."
}

const isMulti = (g: unknown) => g === null || (obj(g) && g.type === 'MultiPolygon' && Array.isArray(g.coordinates))
const isFloodDay = (f: unknown) =>
  obj(f) && obj(f.properties) && isMulti(f.geometry) && f.geometry !== null && num(f.properties.index) && date(f.properties.date) &&
  num(f.properties.wet_fraction) && (f.properties.cropland_share === null || num(f.properties.cropland_share))

export function isFloodMap(x: unknown): x is FloodMap {
  return (
    obj(x) && status(x) && date(x.period_start) && date(x.period_end) &&
    obj(x.floods) && Array.isArray(x.floods.features) && x.floods.features.every(isFloodDay) &&
    isMulti(x.not_seen) && isMulti(x.permanent_water)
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
