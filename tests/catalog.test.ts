import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalog, blank, mapLimit, pageSize } from '../src/engine/catalog'
import { demoProfiles } from '../src/engine/demo'

test('directory paging projects minimal rows and filtered slices retain all matches', () => {
  const input = demoProfiles()
  const query = catalog(input)
  const page = query({ kind: 'list', seq: 1, scope: blank, offset: pageSize })
  assert.equal(page.kind, 'list')
  assert.equal(page.total, input.length)
  assert.equal(page.rows.length, pageSize)
  assert.deepEqual(Object.keys(page.rows[0]).sort(), ['company', 'date', 'id', 'name', 'role'])
  assert.equal(page.rows[0].id, pageSize)
  const example = input.find((n) => n.company && n.date && n.role)!
  const scope = {
    term: example.name.toUpperCase(),
    company: example.company.toUpperCase(),
    role: example.role,
    year: example.date.slice(0, 4),
  }
  const result = query({ kind: 'slice', seq: 2, scope, offset: 0 })
  assert.equal(result.kind, 'slice')
  assert.equal(result.profiles.length, 1)
  assert.deepEqual(result.profiles[0], { ...example, id: 0 })
  assert.equal(query({ kind: 'slice', seq: 3, scope, offset: 1 }).kind, 'error')
})

test('map batches have disjoint, stable boundaries and local ids', () => {
  const row = demoProfiles()[0]
  const profiles = Array.from({ length: mapLimit + 3 }, (_, id) => ({
    ...row,
    name: 'Test ' + id,
    id,
  }))
  const query = catalog(profiles)
  const a = query({ kind: 'slice', seq: 1, scope: blank, offset: 0 })
  const b = query({ kind: 'slice', seq: 2, scope: blank, offset: mapLimit })
  assert.equal(a.kind, 'slice')
  assert.equal(b.kind, 'slice')
  assert.equal(a.profiles.length, mapLimit)
  assert.equal(b.profiles[0].name, 'Test ' + mapLimit)
  assert.deepEqual(
    b.profiles.map((p) => p.id),
    [0, 1, 2],
  )
  assert.equal(profiles[mapLimit].id, mapLimit)
})
