// No @types/node in this project (no new dependencies): the two Node imports are untyped on purpose
// @ts-expect-error TS2307
import { test } from 'node:test'
// @ts-expect-error TS2307
import assert from 'node:assert/strict'
import { capacity, croplandNote, distance, flood, floodAt, floodGrid, formatKm, fromRuler, groundNote, heightGain, isEvidence, isFloodMap, isSquares, judge, LIMITS, locationShort, locationVerdict, MAX_HA, meaning, noSimilar, nudge, onRuler, solarShort, squareAnswers, terrain, tooLarge, type Evidence, type Nearest, type Square } from './display.ts'
import mock from './mock.json' with { type: 'json' }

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
  location: { search_km: 50, osm_date: null, nearest: [], residential: ok, industrial: ok, solar: ok },
  likelihood: { flood: { level: 'low', reasons: [] }, ground: { level: 'unknown', reasons: [] } },
  solar: { slope: { status: 'unknown', median_pct: null, steep_pct: null, facing: null }, capacity_mwp: [0.5, 1], verdict: { status: 'incomplete', reasons: [] } },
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

// The Galați sample plot edge-40, as the API answers it (handoff, 6 Dec 2026): every limit appears in a reason
const edge40 = {
  search_km: 50, osm_date: '2026-12-05',
  nearest: [
    { kind: 'town', name: 'Galați', distance_km: 6.3 }, { kind: 'settlement', name: 'Costi', distance_km: 1.6 },
    { kind: 'main_road', name: null, distance_km: 1.4 }, { kind: 'railway', name: '703', distance_km: 2.0 },
    { kind: 'station', name: 'Filești', distance_km: 4.4 }, { kind: 'power_line', name: null, distance_km: 0.2 },
    { kind: 'food', name: null, distance_km: 1.0 },
  ],
  residential: { status: 'not_flagged', reasons: [
    'the nearest town of 10,000+ (Galați) is 6.3 km away, within 25 km',
    'the nearest main road is 1.4 km away, within 3 km',
    'the nearest food shop or market is 1.0 km away, within 5 km'] },
  industrial: { status: 'not_flagged', reasons: [
    'the nearest village or town centre (Costi) is 1.6 km away, at least 0.5 km',
    'the nearest main road is 1.4 km away, within 5 km',
    'the nearest town of 10,000+ (Galați) is 6.3 km away, within 30 km'] },
  solar: { status: 'not_flagged', reasons: [
    'the nearest high-voltage line is 0.2 km away, within 5 km',
    'the nearest main road is 1.4 km away, within 5 km'] },
} as Evidence['location']

test("location: with the standard limits, judge() gives the API's exact verdicts (a changed limit in api/main.py fails here)", () => {
  for (const loc of [edge40, mock.location as Evidence['location']])
    for (const t of ['residential', 'industrial', 'solar'] as const) assert.deepEqual(judge(loc.nearest, LIMITS[t], loc.search_km), loc[t])
})

test('location: moved limits change the verdict; touching and missing distances read like the API', () => {
  const food7 = LIMITS.residential.map((r) => (r.kind === 'food' ? { ...r, km: 7 } : r))
  assert.equal(judge(mock.location.nearest as Nearest[], food7, 50).status, 'not_flagged')
  const near = edge40.nearest.map((n) => (n.kind === 'settlement' ? { ...n, distance_km: 0 } : n.kind === 'food' ? { ...n, distance_km: null } : n))
  assert.deepEqual(judge(near, LIMITS.industrial, 50).reasons, ['the nearest village or town centre (Costi) touches or crosses the plot, under 0.5 km'])
  assert.deepEqual(judge(near, LIMITS.residential, 50), { status: 'incomplete', reasons: ['no food shop or market mapped within 50 km (OpenStreetMap can be incomplete)'] })
  assert.deepEqual([0, 1, 2.0].map((d) => distance({ kind: 'food', name: null, distance_km: d }, 50)), ['touches the plot', '1.0 km', '2.0 km'])
  assert.equal(distance({ kind: 'food', name: null, distance_km: null }, 50), 'none mapped within 50 km')
})

test('location: the ruler is a log scale from 0.1 km to the search radius, and a moved limit lands on a round number', () => {
  assert.equal(onRuler(0, 50), 0)
  assert.equal(onRuler(50, 50), 1)
  assert.ok(Math.abs(onRuler(Math.sqrt(0.1 * 50), 50) - 0.5) < 1e-9)
  for (const km of [0.5, 3, 5, 25, 30]) assert.equal(fromRuler(onRuler(km, 50), 50), km)
  assert.deepEqual([nudge(0.5, 1, 50), nudge(0.9, 1, 50), nudge(1, -1, 50), nudge(9.5, 1, 50), nudge(49, 1, 50), nudge(0.1, -1, 50)], [0.6, 1, 0.9, 10, 49, 0.1])
  assert.equal(fromRuler(1, 50), 49) // a limit at the search radius could never be broken (api/main.py asserts the same)
})

test('likelihood: reports without it load, a malformed one is refused', () => {
  const good = ev()
  assert.ok(isEvidence(good) && isEvidence(mock))
  assert.ok(isEvidence({ ...good, likelihood: undefined })) // saved before 10 Dec 2026
  assert.ok(!isEvidence({ ...good, likelihood: {} }))
  assert.ok(!isEvidence({ ...good, likelihood: { ...good.likelihood, flood: { level: 'toString', reasons: [] } } }))
  assert.ok(!isEvidence({ ...good, likelihood: { ...good.likelihood, ground: { level: 'low', reasons: [1] } } }))
})

test('location: saved reports are checked like the rest of the answer', () => {
  const good = { ...(mock as unknown as Evidence) }
  assert.ok(isEvidence(good))
  assert.ok(isEvidence({ ...good, location: undefined })) // reports saved before the location card
  assert.ok(!isEvidence({ ...good, location: { ...good.location, nearest: [{ kind: 'food', name: null, distance_km: '1' }] } }))
  assert.ok(!isEvidence({ ...good, location: { ...good.location, nearest: [{ kind: 'toString', name: null, distance_km: 1 }] } }))
  assert.ok(!isEvidence({ ...good, location: { ...good.location, industrial: { status: 'flagged' } } }))
})

test('location: the one-line answer for the question list, and the verdict follows moved limits', () => {
  const loc = mock.location as Evidence['location']
  assert.equal(locationShort(loc, null, []), 'Pick homes, industry or solar')
  assert.equal(locationShort(loc, 'residential', LIMITS.residential), 'Food shop or market too far')
  assert.equal(locationShort(loc, 'industrial', LIMITS.industrial), 'All limits met')
  const near = LIMITS.industrial.map((r) => (r.kind === 'settlement' ? { ...r, km: 2 } : r))
  assert.equal(locationShort(loc, 'industrial', near), 'Village or town centre too close')
  assert.equal(locationVerdict(loc, 'industrial', LIMITS.industrial), loc.industrial) // standard limits: the API's own verdict
  const nearest = loc.nearest.map((n) => (n.kind === 'food' ? { ...n, distance_km: null } : n))
  const gap = { ...loc, nearest, residential: judge(nearest, LIMITS.residential, 50) } // as the API would answer it
  assert.equal(locationShort(gap, 'residential', LIMITS.residential), 'Not all mapped')
})

test('solar: an answer without the solar fields still loads, and its distances are judged here', () => {
  const good = { ...(mock as unknown as Evidence) }
  const { solar: _land, ...before } = good
  const { solar: _verdict, ...location } = good.location
  const old = { ...before, location }
  assert.ok(isEvidence(old)) // saved before 10 Dec 2026, or from an API not redeployed yet
  assert.deepEqual(locationVerdict(location as Evidence['location'], 'solar', LIMITS.solar), good.location.solar)
  for (const bad of [{}, { ...good.solar, capacity_mwp: [1] }, { ...good.solar, slope: { ...good.solar.slope, facing: 'toString' } }, { ...good.solar, verdict: null }])
    assert.ok(!isEvidence({ ...good, solar: bad }))
})

test('solar: the slope in words; unknown is never flat', () => {
  const s = (slope: Partial<Evidence['solar']['slope']>, capacity_mwp: [number, number] = [4, 8]) =>
    ({ ...mock.solar, capacity_mwp, slope: { status: 'measured', median_pct: 1, steep_pct: 1.5, facing: null, ...slope } }) as Evidence['solar']
  assert.equal(solarShort(s({})), 'Nearly flat')
  assert.equal(solarShort(s({ median_pct: 3.1, steep_pct: 4, facing: 'SE' })), 'Slopes 3.1%, facing south-east')
  assert.equal(solarShort(s({ median_pct: 5, steep_pct: 6 })), 'Slopes 5%, in no single direction')
  assert.equal(solarShort(s({ steep_pct: 14.2 })), 'Nearly flat, 14.2% or more in places') // why a flat plot is flagged
  assert.equal(solarShort(s({ status: 'unknown', median_pct: null, steep_pct: null })), 'Slope not measured here')
  assert.equal(solarShort(s({ median_pct: 0, steep_pct: 20, facing: 'S' })), 'Nearly flat, 20% or more in places') // one steep edge
  const flagged = (reason: string) => solarShort({ ...s({}), verdict: { status: 'flagged', reasons: [reason] } }) // the API's sentences
  assert.equal(flagged('60.0% of the plot is a lake or river, over 5%'), 'Partly lake or river')
  assert.equal(flagged('the plot is 78 ha, over the 50 ha a solar park may take on farmland outside built-up areas'), 'Too large for a solar park on farmland')
  assert.equal(capacity(s({})), 'Room for about 4 to 8 MWp of panels')
  assert.match(capacity(s({}, [0.1, 0.1])), /^Too small/)
  assert.match(capacity(s({}, [0, 0])), /^Too small/)
})

test('terrain: the reason comes first, not a definition the card title already gives', () => {
  assert.match(terrain(ev({}, 1.7, { status: 'flagged', reasons: ['the plot lies only 1.7 m above the nearest drainage'] })).lines[0], /only 1.7 m/)
})

test('plot size: over 100 ha is refused with the size and the limit in the message', () => {
  assert.equal(MAX_HA, 100)
  assert.match(tooLarge(412.3), /^This plot is 412(\.\d+)? ha\. The largest plot we check is 100 ha/)
})

// ---- Flood map (POST /flood-map): the player under the report map ----

test('flood map: a date sits on the period line by its day, start 0, end 1', () => {
  assert.equal(floodAt('2015-01-01', '2015-01-01', '2025-01-01'), 0)
  assert.equal(floodAt('2025-01-01', '2015-01-01', '2025-01-01'), 1)
  assert.ok(Math.abs(floodAt('2020-01-01', '2015-01-01', '2025-01-01') - 0.5) < 0.001)
})

test('flood map: the farmland note per date follows architecture.md, and says nothing without land cover', () => {
  assert.equal(croplandNote(0.98), 'This detection was on farmland, where radar flood detections can include false alarms.')
  assert.equal(croplandNote(0.1), "This detection was mostly not on farmland, so it doesn't look like the known farmland false alarm.")
  assert.equal(croplandNote(null), null)
})

const fm = {
  status: 'measured',
  period_start: '2015-01-01',
  period_end: '2025-04-13',
  floods: {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[[[27.7, 45.7], [27.71, 45.7], [27.71, 45.71], [27.7, 45.7]]]] }, properties: { index: 0, date: '2024-05-25', wet_fraction: 0.2, cropland_share: 0 } },
    ],
  },
  not_seen: null,
  permanent_water: null,
}

test('flood map: an answer is checked before it is drawn', () => {
  assert.ok(isFloodMap(fm))
  assert.ok(isFloodMap({ ...fm, status: 'unknown', floods: { type: 'FeatureCollection', features: [] } }))
  assert.ok(isFloodMap({ ...fm, not_seen: { type: 'MultiPolygon', coordinates: [] } }))
  assert.ok(!isFloodMap({ ...fm, status: 'dry' }))
  assert.ok(!isFloodMap({ ...fm, floods: null }))
  assert.ok(!isFloodMap({ ...fm, floods: { type: 'FeatureCollection', features: [{ ...fm.floods.features[0], properties: { date: '2024-05-25' } }] } }))
  assert.ok(!isFloodMap(null))
})

const ring = [[28, 45.5], [28.0026, 45.5], [28.0026, 45.5018], [28, 45.5018], [28, 45.5]]
const sq = (changes: Partial<Square> = {}): Square => ({
  id: '1-1', polygon: { type: 'Polygon', coordinates: [ring] }, area_ha: 4, distance: 0.1,
  flood: { status: 'measured', observed_fraction: 1, water_fraction: 0, n_passes: 300, n_flood_dates: 0, flooded_fraction: 0 },
  terrain: { status: 'measured', hand_m: 6.2 },
  ground: { status: 'unknown', velocity_mm_yr: null, n_cells: 0, release: '2020-2025' },
  land_cover: { main: 'cropland', cropland_share: 0.9 },
  ...changes,
}) as Square

test('similar: a square keeps Unknown as Unknown, never a value', () => {
  const [f, h, g] = squareAnswers(sq())
  assert.deepEqual([f.value, h.value], ['No water seen', '6.2 m'])
  assert.deepEqual([g.value, g.unknown], ['Unknown', true])
  const blind = squareAnswers(sq({ flood: { ...sq().flood, status: 'unknown', flooded_fraction: null, n_flood_dates: null } }))
  assert.equal(blind[0].value, 'Unknown')
  assert.equal(squareAnswers(sq({ flood: { ...sq().flood, flooded_fraction: 0.04 } }))[0].value, 'Small patches (4%)')
})

test('similar: an empty list is explained by an unknown answer of the plot', () => {
  assert.match(noSimilar(ev({ status: 'unknown', flooded_fraction: null })), /Better plots need this plot's flood history and height/)
  assert.match(noSimilar(ev({}, null)), /need this plot's flood history and height/)
  assert.match(noSimilar(ev()), /No better plot within 10 km/)
  assert.match(noSimilar({ ...ev(), plot: { area_ha: 120, n_pixels: 1 } }), /100 ha or more are too large/)
})

test('similar: the API distance as the card shows it', () => {
  assert.equal(formatKm(2.345), '2.3 km')
  assert.equal(formatKm(14.6), '15 km')
})

test('similar: the answer is checked before it is shown', () => {
  assert.ok(isSquares([sq()]))
  assert.ok(isSquares([]))
  assert.ok(!isSquares([{ ...sq(), polygon: null }]))
  assert.ok(!isSquares({ detail: 'x' }))
})

test('similar: the height a square adds over the plot', () => {
  assert.equal(heightGain(sq(), 4), '2.2 m higher')
  assert.equal(heightGain(sq(), 6.18), 'slightly higher')
  assert.equal(heightGain(sq(), null), null)
  assert.match(groundNote(5, 5), /^Ground movement: unknown for all 5\..*not the same as stable ground/)
})
