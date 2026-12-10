// Run: npm test (Node's built-in runner; Node strips the TypeScript types itself)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flood, floodGrid, meaning, ground, terrain, insideArea, errorMessage, FARMLAND_CAVEAT } from '../src/api/display.ts'
import mock from '../src/api/mock.json' with { type: 'json' }

const unknownAll = {
  ...mock,
  flood: { ...mock.flood, status: 'unknown', flooded_fraction: null, flood_dates: [], observed_fraction: 0.3 },
  ground: { ...mock.ground, status: 'unknown', velocity_mm_yr: null, n_cells: 0 },
  terrain: { status: 'unknown', hand_m: null },
}

test('unknown layers say Unknown with a reason, never 0 or stable', () => {
  for (const a of [flood(unknownAll), ground(unknownAll), terrain(unknownAll)]) {
    assert.equal(a.status, 'unknown')
    assert.equal(a.value, 'Unknown')
    assert.ok(a.lines.length > 0)
    assert.doesNotMatch(a.value + a.lines.join(' '), /(?<![\d.])0(\.0)? ?%|0\.0 mm|low risk/i)
  }
  assert.match(flood(unknownAll).lines[0], /30\.0%/)
})

test('flood dates read as radar passes, with the farmland caveat', () => {
  const a = flood(mock)
  assert.equal(a.value, 'Water seen on 42% of the plot')
  assert.match(a.lines[0], /^Seen under water at least once in 2024: on 15 Sept? 2024\.$/)
  assert.ok(a.lines.includes(FARMLAND_CAVEAT))
  const dry = flood({ ...mock, flood: { ...mock.flood, flood_dates: [], flooded_fraction: 0 } })
  assert.equal(dry.value, 'No water seen')
  assert.ok(!dry.lines.includes(FARMLAND_CAVEAT))
})

test('a measured 0 mm/yr is a real value, not unknown', () => {
  const a = ground({ ...mock, ground: { ...mock.ground, status: 'measured', velocity_mm_yr: 0, n_cells: 3 } })
  assert.equal(a.status, 'measured')
  assert.equal(a.value, '0.0 mm a year')
})

test('plots outside the Galați box are caught before any request', () => {
  const sq = (lon: number, lat: number) => ({ type: 'Polygon' as const, coordinates: [[[lon, lat], [lon + 0.001, lat], [lon + 0.001, lat + 0.001], [lon, lat]]] })
  assert.equal(insideArea(sq(27.69, 45.68)), true)
  assert.equal(insideArea(sq(26.1, 44.43)), false)
  assert.equal(insideArea(sq(28.2495, 45.6)), false)
})

test('errors: 503 is server not ready, 422 with text is outside the area', () => {
  assert.match(errorMessage(503), /^Server not ready/)
  assert.match(errorMessage(422, 'Plot is partly or fully outside the covered area (hand.tif)'), /outside the covered area/)
  assert.match(errorMessage(422, [{ msg: 'x' }]), /isn't valid/)
  assert.match(errorMessage(0), /Can't reach/)
  assert.match(errorMessage(429), /Too many checks/)
})

test('area: a 0.001° square near Galați is about 0.87 ha', async () => {
  const { areaHa, formatHa } = await import('../src/api/display.ts')
  const ring = [[27.69, 45.68], [27.691, 45.68], [27.691, 45.681], [27.69, 45.681], [27.69, 45.68]]
  const ha = areaHa(ring)
  assert.ok(ha > 0.85 && ha < 0.89, String(ha))
  assert.equal(formatHa(ha), '0.87 ha')
  assert.equal(formatHa(23.4), '23 ha')
})

test('summary names the unknown answers', async () => {
  const { summary } = await import('../src/api/display.ts')
  assert.match(summary(mock), /^2 of 3 answers measured\. Ground movement is unknown/)
  assert.match(summary(unknownAll), /could not answer any/)
})

test('periods come from the API answer', async () => {
  const { periods } = await import('../src/api/display.ts')
  assert.equal(periods(mock), 'Radar flood records 2024 · ground motion 2019-2023')
  const longer = { ...mock, flood: { ...mock.flood, period_start: '2015-01-01', period_end: '2025-04-13' } }
  assert.match(periods(longer), /^Radar flood records 2015 to 2025/)
})

test('share links round-trip, and broken ones are refused', async () => {
  const { encodePlot, decodePlot } = await import('../src/api/display.ts')
  const plot = { type: 'Polygon' as const, coordinates: [[[27.695819, 45.688913], [27.69659, 45.688909], [27.696601, 45.689809], [27.695819, 45.688913]]] as [number, number][][] }
  assert.deepEqual(decodePlot(encodePlot(plot)), plot)
  assert.equal(decodePlot('27.69,45.68;27.70,45.68;27.70,45.69'), null) // not closed
  assert.equal(decodePlot('abc'), null)
  assert.equal(decodePlot('27.69,45.68;27.70,45.68;999,45.69;27.69,45.68'), null) // impossible longitude
})

test('flood grid: one row per year of the period, a cell per month; months outside the period are "none"', () => {
  const f = { ...mock.flood, period_start: '2015-01-01', period_end: '2025-04-13', flood_dates: ['2016-04-12', '2016-04-24', '2021-03-18', '2024-09-15'] }
  const rows = floodGrid(f)
  assert.deepEqual(rows.map((r) => r.year), [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025])
  assert.ok(rows.every((r) => r.months.length === 12))
  assert.deepEqual(rows[1].months[3], { state: 'wet', dates: ['2016-04-12', '2016-04-24'] })
  assert.equal(rows[0].months[0].state, 'clear')
  assert.equal(rows[10].months[3].state, 'clear') // April 2025 is partly covered, so it counts
  assert.equal(rows[10].months[4].state, 'none')
})

test('ten years of dates read as years, not a list of every date', () => {
  const ten = { ...mock, flood: { ...mock.flood, period_start: '2015-01-01', period_end: '2025-04-13', flood_dates: ['2016-04-12', '2016-04-24', '2021-03-18', '2024-09-15'] } }
  assert.match(flood(ten).lines[0], /^Seen under water at least once between 2015 and 2025: in 3 of 11 years, last on 15 Sept? 2024\.$/)
})

test('"what this means": plain next steps per answer, never a verdict, always the on-site check last', () => {
  const m = meaning(mock) // flood with water, ground unknown
  assert.match(m[0], /standing water on part of this plot/)
  assert.match(m[1], /could not be measured/)
  assert.match(m.at(-1)!, /checked on site/)
  assert.doesNotMatch(m.join(' '), /screening tool/) // said once, in the panel's footer
  assert.doesNotMatch(m.join(' '), /\bsafe\b|low risk|no risk/i)
  const dry = meaning({ ...mock, flood: { ...mock.flood, flood_dates: [], flooded_fraction: 0 } })
  assert.match(dry[0], /no water here in 2024/)
  assert.match(meaning(unknownAll)[0], /could not tell/)
})

test('sources and reasons in plain words, technical names only in brackets; one square is singular', () => {
  assert.match(terrain(mock).source, /^Height above the nearest stream, from the Copernicus 30 m elevation model \(HAND\)$/)
  assert.match(ground(mock).source, /^European Ground Motion Service \(EGMS\), from Sentinel-1 radar, /)
  assert.match(flood(mock).source, /^Flood maps from Sentinel-1 radar \(Copernicus GFM\), /)
  assert.match(ground(unknownAll).lines[0], /100 m squares/)
  const one = ground({ ...mock, ground: { ...mock.ground, status: 'measured', velocity_mm_yr: -4.6, n_cells: 1 } })
  assert.ok(one.lines.includes('Based on 1 measured square (100 m) inside the plot.'))
})

test('share links: a percent-encoded link still opens, a garbled one is refused instead of crashing', async () => {
  const { encodePlot, decodePlot } = await import('../src/api/display.ts')
  const plot = { type: 'Polygon' as const, coordinates: [[[27.69, 45.68], [27.7, 45.68], [27.7, 45.69], [27.69, 45.68]]] as [number, number][][] }
  assert.deepEqual(decodePlot(encodeURIComponent(encodePlot(plot))), plot)
  assert.equal(decodePlot('%E0'), null)
})

test('answers from storage or the network are checked before they render', async () => {
  const { isEvidence, isPolygon } = await import('../src/api/display.ts')
  assert.ok(isEvidence(mock))
  for (const bad of [
    null,
    'junk',
    { ...mock, flood: { status: 'measured' } }, // hand-edited: would crash the flood grid
    { ...mock, flood: { ...mock.flood, flood_dates: [7] } },
    { ...mock, flood: { ...mock.flood, period_end: 'soon' } },
    { ...mock, ground: { ...mock.ground, velocity_mm_yr: '-1' } },
    { ...mock, terrain: undefined },
    { ...mock, plot: { area_ha: NaN } },
  ])
    assert.equal(isEvidence(bad), false, JSON.stringify(bad))
  assert.ok(isPolygon({ type: 'Polygon', coordinates: [[[28, 45.5], [28.01, 45.5], [28, 45.51], [28, 45.5]]] }))
  assert.equal(isPolygon({ type: 'Polygon', coordinates: [[['a', 1]]] }), false)
  assert.equal(isPolygon({ plot: 1 }), false)
})

test('an answer the site cannot read is an error, not a crash or a stuck "Reading the records…"', () => {
  assert.match(errorMessage(200), /could not be read/)
})

test("the landing's ?use= link and the stored pick are checked: only homes, industry or solar get through, solar is never judged", async () => {
  const { isPick, judged } = await import('../src/api/display.ts')
  for (const ok of ['residential', 'industrial', 'solar']) assert.equal(isPick(ok), true)
  for (const bad of [null, '', 'farm', 'toString', '__proto__', 42]) assert.equal(isPick(bad), false)
  assert.equal(judged('solar'), null)
  assert.equal(judged('industrial'), 'industrial')
})
