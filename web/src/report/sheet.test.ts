// @ts-expect-error TS2307: no @types/node in this project
import assert from 'node:assert/strict'
// @ts-expect-error TS2307
import { test } from 'node:test'
import type { Evidence } from '../api/display.ts'
import mock from '../api/mock.json' with { type: 'json' }
import { corners, perimeter, sheet } from './sheet.ts'
import { stereo70 } from './stereo70.ts'

test('stereo70: within 1 cm of PROJ 9 (EPSG:4326 to EPSG:3844, via rasterio) across the pilot area and at the origin', () => {
  const proj = [ // lon, lat, east, north
    [27.5, 45.35, 695974.316, 430861.436], [28.25, 45.85, 752455.797, 488505.612], [27.9, 45.6, 726297.203, 459687.454],
    [28.05, 45.43, 738713.601, 441240.545], [25, 46, 500120.367, 500031.315],
  ]
  for (const [lon, lat, east, north] of proj) {
    const [x, y] = stereo70([lon, lat])
    assert.ok(Math.abs(x - north) < 0.01 && Math.abs(y - east) < 0.01, `${lon} ${lat}: ${x} ${y}, not ${north} ${east}`)
  }
})

const ring = [[27.9, 45.6], [27.903, 45.6], [27.903, 45.602], [27.9, 45.602], [27.9, 45.6]]
const report = (change: (d: Evidence) => void = () => {}) => {
  const data = structuredClone(mock) as unknown as Evidence
  change(data)
  return { at: '2026-12-10T12:05:00Z', plot: { type: 'Polygon' as const, coordinates: [ring] as never }, data, place: 'Pechea, Galați' }
}
const unknownAll = (d: Evidence) => {
  Object.assign(d.flood, { status: 'unknown', flood_dates: [], cropland_share: [], flooded_fraction: null, observed_fraction: 0.2 })
  Object.assign(d.terrain, { status: 'unknown', hand_m: null })
  d.overall.terrain.status = 'incomplete'
  d.likelihood.flood.level = d.likelihood.ground.level = 'unknown'
}

test('sheet: unknown is said as unknown in both languages, never as a level or a number', () => {
  for (const [lang, word, level] of [['ro', 'Necunoscut', 'Necunoscută'], ['en', 'Unknown', 'Unknown']] as const) {
    const s = sheet(report(unknownAll), lang, 'LH-1')
    assert.deepEqual(s.findings.map((f) => f.value), [word, word, word])
    assert.deepEqual(s.findings.map((f) => f.level), [level, null, level])
    assert.ok(s.requests.some((r) => r.includes('Apele Române'))) // no flood history is a reason to ask, not to skip
  }
})

test('sheet: every flood date is printed, with farmland dates starred, and Romanian counts read right', () => {
  const r = report((d) => {
    d.flood.flood_dates = ['2018-04-20', '2018-04-27', '2024-09-15']
    d.flood.cropland_share = [1, 0.5, null]
    Object.assign(d.flood, { period_start: '2015-01-01', period_end: '2025-04-13', n_passes: 245 })
  })
  const [en, ro] = [sheet(r, 'en', 'LH-1').findings[0], sheet(r, 'ro', 'LH-1').findings[0]]
  assert.equal(en.value, 'Water seen on 3 dates')
  assert.equal(en.lines[0], '2018: 20 Apr*, 27 Apr*; 2024: 15 Sept')
  assert.match(en.lines[2], /^In 2 of 11 calendar years\./)
  assert.equal(ro.value, 'Apă observată la 3 date')
  assert.ok(ro.lines[2].includes('245 de treceri ale satelitului'))
  assert.equal(sheet(report(), 'ro', 'x').findings[0].value, 'Apă observată la 1 dată')
})

test('sheet: a plot with no flood date on higher ground is not sent to the water authority; old reports print without a level or location', () => {
  const r = report((d) => {
    Object.assign(d.flood, { flood_dates: [], cropland_share: [], flooded_fraction: 0 })
    d.overall.terrain.status = 'not_flagged'
    delete (d as Partial<Evidence>).likelihood
    delete (d as Partial<Evidence>).location
  })
  const s = sheet(r, 'en', 'LH-1')
  assert.ok(!s.requests.some((x) => x.includes('Apele Române')))
  assert.deepEqual(s.findings.map((f) => f.level), [null, null, null])
  assert.equal(s.location, null)
  assert.equal(s.subject[0][1], 'near Pechea, Galați')
})

test('sheet: the top names the same village as the line of distances, not the looked-up place', () => {
  for (const [lang, top, line] of [['ro', 'la 1,8 km de Vlădești', '(Vlădești) 1,8 km'], ['en', '1.8 km from Vlădești', '(Vlădești) 1.8 km']] as const) {
    const s = sheet(report(), lang, 'LH-1')
    assert.equal(s.subject[0][1], top)
    assert.ok(s.location!.includes(line), s.location!)
  }
})

test('corners and perimeter: up to six corners as drawn, more become a centre and a box', () => {
  assert.deepEqual(corners(ring, 'ro').rows.map((x) => x[0]), ['1', '2', '3', '4'])
  const circle = Array.from({ length: 33 }, (_, i) => [27.9 + 0.001 * Math.cos((i * Math.PI) / 16), 45.6 + 0.001 * Math.sin((i * Math.PI) / 16)])
  assert.deepEqual(corners(circle, 'ro').rows.map((x) => x[0]), ['Centru', 'NV', 'NE', 'SE', 'SV'])
  assert.ok(Math.abs(perimeter(ring) - 912.6) < 1, String(perimeter(ring))) // 2 × (234.0 + 222.3) m
})
