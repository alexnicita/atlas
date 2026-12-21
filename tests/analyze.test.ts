import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze } from '../src/engine/analyze'
import type { Network, Profile } from '../src/types'

function profile(id: number, company = '', role = '', sent = 0, received = 0): Profile {
  return {
    id,
    name: 'Example ' + id,
    company,
    role,
    url: '',
    date: '',
    sent,
    received,
    last: '',
    activity: [],
  }
}

function validate(network: Network) {
  const { groups, nodes, edges, layout } = network
  assert.equal(new Set(groups.map((g) => g.name)).size, groups.length)
  assert.equal(new Set(groups.map((g) => g.color)).size, groups.length)
  for (const [index, n] of nodes.entries()) {
    assert.equal(n.id, index)
    assert.ok(n.rank >= 0 && n.rank <= 100 && n.bridge >= 0 && n.bridge <= 1)
    assert.equal(groups[n.c].id, n.c)
    assert.ok(layout.similarity[index])
    assert.equal(Boolean(layout.messages[index]), n.sent + n.received > 0)
  }
  for (const coordinates of Object.values(layout)) {
    assert.equal(coordinates.length, nodes.length)
    for (const point of coordinates)
      if (point) {
        assert.ok(point.every(Number.isFinite))
        assert.ok(
          Math.abs(point[0]) <= 500 && Math.abs(point[1]) <= 320 && Math.abs(point[2]) <= 140,
        )
      }
  }
  const keys = new Set<string>()
  for (const [i, j, w, reason] of edges) {
    assert.ok(i >= 0 && i < j && j < nodes.length && w > 0 && w <= 1)
    assert.ok(reason.startsWith('Title · ') || reason.startsWith('Company · '))
    assert.ok(!keys.has(i + ',' + j))
    keys.add(i + ',' + j)
  }
}

test('empty, isolated and single-node networks yield valid layouts', () => {
  const empty = analyze([])
  validate(empty)
  assert.deepEqual(empty.meta, {
    engine: empty.meta.engine,
    isolates: 0,
    components: 0,
    largest: 0,
    modularity: 0,
  })
  const one = analyze([profile(31, '', '', 5)])
  validate(one)
  assert.deepEqual(one.meta, {
    engine: one.meta.engine,
    isolates: 1,
    components: 1,
    largest: 1,
    modularity: 0,
  })
  assert.equal(one.nodes[0].bridge, 0)
  assert.deepEqual(one.layout.companies, [null])
  assert.ok(one.layout.messages[0]?.some((x) => x !== 0))
  for (const invalid of [0, -1, NaN, Infinity])
    assert.throws(() => analyze([], invalid), RangeError)
})

test('two employer triangles give the known weighted modularity of 1/2', () => {
  const net = analyze(
    Array.from({ length: 6 }, (_, i) => profile(i, i < 3 ? 'Blue Studio' : 'Yellow Studio')),
  )
  validate(net)
  assert.equal(net.edges.length, 6)
  assert.equal(net.groups.length, 2)
  assert.equal(net.meta.components, 2)
  assert.equal(net.meta.largest, 3)
  assert.ok(Math.abs(net.meta.modularity - 0.5) < 1e-9)
  assert.ok(net.nodes.every((n) => n.bridge === 0 && n.rank === 50))
  assert.ok(net.layout.companies.every(Boolean))
})

test('matching uses evidence, suppresses placeholders and gives companies precedence', () => {
  const network = analyze([
    profile(0, ' Stealth Startup', 'Senior Architect'),
    profile(1, 'STEALTH startup', 'Architect'),
    profile(2, ' Paper  Labs', 'Artist'),
    profile(3, 'paper labs', 'Artist'),
    profile(4, 'Self-employed', ''),
    profile(5, 'Self-employed', ''),
    profile(6, 'N/A', ''),
    profile(7, 'N/A', ''),
  ])
  validate(network)
  assert.equal(network.edges.length, 2)
  assert.deepEqual(
    network.edges.find((e) => e[0] === 0),
    [0, 1, 0.8, 'Title · Architect'],
  )
  assert.deepEqual(
    network.edges.find((e) => e[0] === 2),
    [2, 3, 1, 'Company · Paper  Labs'],
  )
  assert.deepEqual(network.layout.companies.map(Boolean), [
    false,
    false,
    true,
    true,
    false,
    false,
    false,
    false,
  ])
  assert.equal(network.meta.isolates, 4)
})

test('repeatable results and nonzero participation at a split between affiliations', () => {
  const profiles = Array.from({ length: 12 }, (_, i) =>
    profile(i, i < 6 ? 'Orchid' : 'Clover', i === 0 || i === 6 ? 'Illustrator' : '', i % 3, 1),
  )
  const before = structuredClone(profiles)
  const a = analyze(profiles)
  validate(a)
  assert.deepEqual(a, analyze(profiles))
  assert.deepEqual(profiles, before)
  assert.ok(a.nodes[0].rank > a.nodes[1].rank)
  const expected = 1 - (5 / 5.8) ** 2 - (0.8 / 5.8) ** 2
  assert.ok(Math.abs(a.nodes[0].bridge - expected) < 1e-5)
  assert.equal(a.nodes[2].bridge, 0)
  assert.notEqual(a.nodes[0].c, a.nodes[6].c)
  assert.ok(a.layout.messages[0]![2] < 0 && a.layout.messages[2]![2] > 0)
})

test('large company edges are bounded and keep the entire firm connected', () => {
  const profiles = Array.from({ length: 320 }, (_, i) => profile(i, 'Example firm', ''))
  const result = analyze(profiles)
  validate(result)
  assert.equal(result.meta.components, 1)
  assert.ok(result.layout.companies.every(Boolean))
  assert.equal(result.edges.length, 6 * profiles.length)
  assert.ok(result.edges.every((e) => e[3].startsWith('Company · ')))
})

test('common titles never create a dense clique and small components remain visible', () => {
  const profiles = Array.from({ length: 240 }, (_, i) => profile(i, '', 'Fictional explorer'))
  for (let i = 0; i < 60; i++) profiles.push(profile(i + 240, 'Design ' + Math.floor(i / 2), ''))
  const net = analyze(profiles)
  validate(net)
  assert.ok(net.edges.length <= 5 * 240 + 30)
  assert.ok(net.meta.components >= 31)
  assert.ok(net.groups.some((g) => g.name === 'Smaller groups'))
})

test('smoothed binary TF-IDF uses the actual shared token, independent of repeated words', () => {
  const profiles = [
    profile(0, '', 'Textile Textile Artist'),
    profile(1, '', 'Textile Curator'),
    profile(2, '', 'Gardener'),
  ]
  const commonIdf = 1 + Math.log(4 / 3)
  const rareIdf = 1 + Math.log(4 / 2)
  const cosine = commonIdf ** 2 / (commonIdf ** 2 + rareIdf ** 2)
  const net = analyze(profiles)
  assert.deepEqual(net.edges, [[0, 1, Math.round(8000 * cosine) / 10000, 'Title · Textile']])
  assert.equal(net.meta.components, 2)
})

test('activity metadata affects the message star only, not inferred links', () => {
  const initial = Array.from({ length: 12 }, (_, i) =>
    profile(i, i % 2 ? 'Clover' : 'Moss', 'Illustrator'),
  )
  const after = initial.map((p, i) => ({ ...p, sent: i + 1, received: i * 2 }))
  const a = analyze(initial)
  const b = analyze(after)
  assert.deepEqual(a.edges, b.edges)
  assert.deepEqual(a.groups, b.groups)
  assert.deepEqual(a.layout.similarity, b.layout.similarity)
  assert.ok(a.layout.messages.every((p) => p === null))
  assert.ok(b.layout.messages.every(Boolean))
  const radius = (id: number) => {
    const [x, y] = b.layout.messages[id]!
    return Math.hypot(x / 500, y / 320)
  }
  assert.ok(radius(11) < radius(0))
})

test('resolution changes the optimization objective and reported modularity', () => {
  const pair = [profile(0, 'West'), profile(1, 'West')]
  const joined = analyze(pair, 0.5)
  const divided = analyze(pair, 3)
  assert.equal(joined.groups.length, 1)
  assert.equal(joined.meta.modularity, 0.5)
  assert.equal(divided.groups.length, 2)
  assert.equal(divided.meta.modularity, -1.5)
  assert.deepEqual(joined.edges, divided.edges)
})
