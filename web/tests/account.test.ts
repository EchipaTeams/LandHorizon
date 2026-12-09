// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterFail, lockLeft, parseReports, sha256 } from '../src/lib/account.ts'
import mock from '../src/api/mock.json' with { type: 'json' }

// The demo password itself is never written in the repo (ask the team). Check it with: DEMO_PASSWORD='…' npm test
test('sha256 matches the standard test vector, and the demo password matches the stored hash when given', async () => {
  assert.equal(await sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  if (process.env.DEMO_PASSWORD) assert.equal(await sha256(process.env.DEMO_PASSWORD), '0805a7cd1b3bba6bfa181446d9ab83fba3d728c7560bc179cb52db9f800eaaf0')
})

test('the 5th wrong try locks the form for 30 seconds, then it opens again', () => {
  let t = { n: 0, until: 0 }
  for (let i = 0; i < 4; i++) t = afterFail(t, 1000)
  assert.equal(lockLeft(t, 1000), 0)
  t = afterFail(t, 1000)
  assert.equal(lockLeft(t, 1000), 30_000)
  assert.equal(lockLeft(t, 31_000), 0)
})

test('saved reports: well-formed ones load, edited or broken ones are dropped', () => {
  const good = { id: 'a', at: '2026-11-25T10:00:00.000Z', plot: { type: 'Polygon', coordinates: [[[28, 45.5], [28.01, 45.5], [28, 45.51], [28, 45.5]]] }, data: mock, place: null, mock: true }
  const list = parseReports([good, { ...good, id: 7 }, { ...good, data: { ...mock, flood: null } }, { ...good, at: 'yesterday' }, { ...good, id: 'b', data: { ...mock, flood: { status: 'measured' } } }, { ...good, id: 'c', plot: { type: 'Polygon', coordinates: [[['x']]] } }, 'junk', null])
  assert.deepEqual(list.map((r) => r.id), ['a'])
  assert.deepEqual(parseReports('not a list'), [])
})
