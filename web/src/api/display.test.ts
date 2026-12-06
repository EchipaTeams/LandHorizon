// No @types/node in this project (no new dependencies): the two Node imports are untyped on purpose
// @ts-expect-error TS2307
import { test } from 'node:test'
// @ts-expect-error TS2307
import assert from 'node:assert/strict'
import { flood, floodGrid, isEvidence, meaning, terrain, type Evidence } from './display.ts'

const ok = { status: 'not_flagged' as const, reasons: ['the plot lies a median 4 m above the nearest drainage, over 2 m'] }
const ev = (f: Partial<Evidence['flood']> = {}, hand: number | null = 4, terrainVerdict: Evidence['overall']['terrain'] = ok): Evidence => ({
  plot: { area_ha: 1, n_pixels: 100 },
  flood: {
    status: 'measured', observed_fraction: 1, water_fraction: 0, flood_dates: [], n_passes: 20, flooded_fraction: 0,
    cropland_share: [], algorithm_version: 'x', period_start: '2024-01-01', period_end: '2024-12-31', ...f,
  },
  ground: { status: 'unknown', velocity_mm_yr: null, n_cells: 0, release: '2019-2023' },
  terrain: { status: hand == null ? 'unknown' : 'measured', hand_m: hand },
  overall: { status: 'not_flagged', reasons: [], flood: ok, terrain: terrainVerdict },
  location: { search_km: 50, osm_date: null, nearest: [], residential: ok, industrial: ok },
}) as Evidence

test('flood: no water only when flooded_fraction is 0', () => {
  assert.equal(flood(ev()).value, 'No water seen')
})

test('flood: some water but no date is not "no water seen"', () => {
  const a = flood(ev({ flooded_fraction: 0.03 }))
  assert.equal(a.value, 'Water on 3% of the plot at least once')
  assert.match(a.lines[0], /never on 5% or more of the plot in one pass/)
  assert.doesNotMatch(a.lines.join(' '), /did not see water/)
})

test('flood: dates', () => {
  const a = flood(ev({ flooded_fraction: 0.4, flood_dates: ['2024-09-15'] }))
  assert.equal(a.value, 'Water seen on 40% of the plot')
  assert.match(a.lines[0], /15 Sept 2024|15 Sep 2024/)
})

test('flood: unknown shows one decimal and the high-ground line only when terrain is not_flagged', () => {
  const f = { status: 'unknown' as const, flooded_fraction: null, observed_fraction: 0.499 }
  const a = flood(ev(f))
  assert.match(a.lines[0], /only 49\.9% /)
  assert.match(a.lines[1], /Flood maps leave out high ground/)
  assert.match(flood(ev({ ...f, observed_fraction: 0.29 })).lines[0], /only 29\.0% /)
  assert.equal(flood(ev(f, 4, { status: 'incomplete', reasons: [] })).lines.length, 1)
  assert.equal(flood(ev(f, 1, { status: 'flagged', reasons: [] })).lines.length, 1)
})

test('flood: unknown with some water names the water; high ground only where the terrain says the plot is high', () => {
  const low = { status: 'flagged' as const, reasons: [] }
  const f = { status: 'unknown' as const, flooded_fraction: null, observed_fraction: 0.4, water_fraction: 0.3 }
  const a = flood(ev(f, 0.5, low))
  assert.match(a.lines[0], /only 40\.0% of this plot/)
  assert.equal(a.lines[1], '30.0% of this plot is a river or lake; flood maps leave permanent water out.')
  assert.ok(!a.lines.join(' ').includes('high ground'))
  const all = flood(ev({ ...f, observed_fraction: 0, water_fraction: 1 }, 0, low))
  assert.match(all.lines[1], /^100\.0% of this plot is a river or lake/)
  // A high plot with a small pond: the pond doesn't hide the main reason
  const pond = flood(ev({ ...f, water_fraction: 0.02 }))
  assert.match(pond.lines[1], /^2\.0% of this plot is a river or lake/)
  assert.match(pond.lines[2], /Flood maps leave out high ground/)
})

test('flood: a water line shows when water_fraction > 0, and flooded shares are of the judged part', () => {
  const b = flood(ev({ water_fraction: 0.2, observed_fraction: 0.8, flooded_fraction: 0.4, flood_dates: ['2024-09-15'] }))
  assert.ok(b.lines.includes('20.0% of this plot is a river or lake; flood maps leave permanent water out.'))
  assert.equal(b.value, 'Water seen on 40% of the part of the plot the radar could judge')
  assert.ok(!flood(ev()).lines.some((l) => l.includes('river or lake')))
})

test('floodGrid: months without a flood date are "clear", never "dry"', () => {
  const [row] = floodGrid(ev({ flood_dates: ['2024-03-02'] }).flood)
  assert.equal(row.months[2].state, 'wet')
  assert.equal(row.months[3].state, 'clear')
  const [r2] = floodGrid(ev({ period_start: '2024-03-10' }).flood)
  assert.equal(r2.months[0].state, 'none')
})

test('meaning: some water without a date quotes the number, not "no water"', () => {
  assert.match(meaning(ev({ flooded_fraction: 0.03 }))[0], /water on 3% of the plot at least once in 2024, but never on 5%/)
  assert.match(meaning(ev())[0], /no water/)
})

test('terrain: the API reasons show in the Height card', () => {
  assert.ok(terrain(ev()).lines.some((l) => l.startsWith('The plot lies a median 4 m')))
})

test('terrain: with API reasons the generic sentence is not repeated', () => {
  const e = ev(undefined, null, { status: 'incomplete', reasons: ['height above the nearest drainage is known on under 50% of the plot'] })
  assert.equal(terrain(e).lines.length, 1)
})

test('isEvidence: old reports load; a malformed overall or water_fraction is refused', () => {
  const good = ev()
  assert.ok(isEvidence(good))
  const { overall: _o, ...old } = good as Evidence & { overall?: unknown }
  assert.ok(isEvidence({ ...old, flood: { ...good.flood, water_fraction: undefined } }))
  assert.ok(!isEvidence({ ...good, overall: {} }))
  assert.ok(!isEvidence({ ...good, overall: { ...good.overall, status: 'toString' } }))
  assert.ok(!isEvidence({ ...good, overall: { ...good.overall, reasons: [1] } }))
  assert.ok(!isEvidence({ ...good, overall: { ...good.overall, terrain: { status: 'flagged' } } }))
  assert.ok(!isEvidence({ ...good, flood: { ...good.flood, water_fraction: 'x' } }))
})
