import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layout, randomStream } from '../src/engine/layout.ts'
import type { Edge, Person, XYZ } from '../src/types.ts'

function profiles(count: number): Person[] {
  const random = randomStream(236)
  return Array.from({ length: count }, (_, id) => ({
    id,
    c: Math.floor(id / 120),
    rank: random() * 100,
    bridge: 0,
    name: 'Profile ' + id,
    company: '',
    role: '',
    date: '',
    url: '',
    last: '',
    sent: 0,
    received: 0,
    activity: [],
  }))
}

test('large graphs preserve spacing, improve weighted edge length and repeat exactly', () => {
  const nodes = profiles(2040)
  const edges: Edge[] = []
  for (const { id } of nodes) {
    // Several densely connected teams in each display community.
    for (let a = id - (id % 12); a < id; a++) edges.push([a, id, 0.8, 'Title · Synthetic'])
    if (id > 11 && id % 3 === 0) edges.push([id - 11, id, 0.5, 'Title · Synthetic'])
  }
  const before = layout(nodes, [])
  const after = layout(nodes, edges)
  const energy = (points: (XYZ | null)[]) =>
    edges.reduce((sum, [a, b, w]) => {
      const [x, y] = points[a]!,
        [u, v] = points[b]!
      return sum + w * ((x - u) ** 2 + (y - v) ** 2)
    }, 0)
  assert.ok(energy(after.similarity) < energy(before.similarity) * 0.5)
  assert.deepEqual(after, layout(nodes, edges))
  assert.ok(after.companies.every((p) => !p))
  assert.ok(after.messages.every((p) => !p))
  const occupied = new Set<string>()
  for (const p of after.similarity) {
    assert.ok(p && p.every(Number.isFinite))
    const [x, y, z] = p
    assert.ok(Math.abs(x) <= 499 && Math.abs(y) <= 319 && Math.abs(z) <= 133)
    occupied.add(Math.round(x) + ',' + Math.round(y))
  }
  assert.equal(occupied.size, nodes.length)
})

test('the large employer packing keeps company components intact and unlinked people absent', () => {
  const nodes = profiles(1501)
  const edges: Edge[] = []
  for (let i = 1; i < nodes.length; i += 2) edges.push([i - 1, i, 1, 'Company · Synthetic'])
  edges.push([0, 1500, 0.8, 'Title · Synthetic'])
  const { companies } = layout(nodes, edges)
  assert.equal(companies[1500], null)
  for (let i = 1; i < nodes.length; i += 2) {
    const [x, y] = companies[i - 1]!,
      [u, v] = companies[i]!
    assert.ok(Math.hypot(x - u, y - v) < 15)
  }
})
