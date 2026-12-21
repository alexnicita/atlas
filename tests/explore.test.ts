import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  defaults,
  matches,
  searchProfiles,
  shortestPath,
  sliceNetwork,
} from '../src/engine/explore.ts'
import type { Edge, Monthly, Network, Person, XYZ } from '../src/types.ts'

function person(
  id: number,
  c: number,
  company: string,
  role: string,
  date: string,
  activity: Monthly[],
): Person {
  return {
    id,
    c,
    name: 'Profile ' + id,
    company,
    role,
    date,
    activity,
    sent: activity.reduce((sum, row) => sum + row[1], 0),
    received: activity.reduce((sum, row) => sum + row[2], 0),
    last: activity.length ? activity.at(-1)![0] + '-05' : '',
    url: '',
    bridge: 0,
    rank: 0,
  }
}

function fixture(): Network {
  const nodes = [
    person(0, 0, 'Café Lab', 'Lead', '2007-12-31', [
      ['2008-01', 2, 0],
      ['2008-03', 0, 3],
    ]),
    person(1, 0, 'Cafe Lab', 'Designer', '2008-01-01', [['2008-02', 1, 0]]),
    person(2, 1, 'Cafe Lab West', 'Designer', '2008-03-31', [['2008-03', 0, 1]]),
    person(3, 1, 'West', 'Lead', '2008-04-01', []),
    person(4, 2, 'Other', '', '', []),
  ]
  const pos = nodes.map<XYZ>((node) => [node.id, 0, 0])
  return {
    nodes,
    groups: [0, 1, 2].map((id) => ({ id, name: 'Group ' + id, color: '#fff', terms: [] })),
    edges: [
      [0, 1, 0.8, 'Company · Cafe Lab'],
      [1, 2, 0.5, 'Designer'],
      [0, 3, 0.2, 'Lead'],
    ],
    layout: {
      similarity: pos,
      companies: [pos[0], pos[1], null, null, null],
      messages: [pos[0], pos[1], pos[2], null, null],
    },
    meta: { modularity: 0, isolates: 1, components: 2, largest: 4 },
  }
}

test('search folds accents and whitespace, combines fields and intersects with exact employer', () => {
  const network = fixture()
  assert.ok(matches(network.nodes[0], '   LEAD  cafe    Profile '))
  assert.ok(!matches(network.nodes[0], 'lead west'))
  const view = sliceNetwork(network, 'similarity', {
    ...defaults,
    company: '  CAFÉ  lab ',
    term: 'design',
  })
  assert.deepEqual(view.ids, [1])
  assert.deepEqual(view.edges, [])
  assert.deepEqual(view.byGroup, [1, 0, 0])
})

test('connection month bounds are inclusive, missing dates are excluded only for active ranges', () => {
  const network = fixture()
  assert.deepEqual(sliceNetwork(network, 'similarity', defaults).ids, [0, 1, 2, 3, 4])
  const view = sliceNetwork(network, 'similarity', { ...defaults, range: ['2008-01', '2008-03'] })
  assert.deepEqual(view.ids, [1, 2])
  assert.deepEqual(view.edges, [network.edges[1]])
  assert.deepEqual(view.eligible, [0, 1, 2, 3, 4])
  const none = sliceNetwork(network, 'similarity', {
    ...defaults,
    range: ['2009-01', '2009-03'],
    group: 1,
  })
  assert.deepEqual(none.ids, [])
  assert.deepEqual(none.eligible, [2, 3])
})

test('history filters distinguish unanswered, reciprocal and absent contact', () => {
  const network = fixture()
  for (const [history, expected] of [
    ['any', [0, 1, 2]],
    ['sent', [1]],
    ['received', [2]],
    ['both', [0]],
    ['none', [3, 4]],
  ] as const) {
    assert.deepEqual(sliceNetwork(network, 'similarity', { ...defaults, history }).ids, expected)
  }
})

test('weight cutoff and pair filtering prune isolated nodes and maintain group counts', () => {
  const network = fixture()
  const view = sliceNetwork(network, 'similarity', { ...defaults, weight: 0.5, hideIsolates: true })
  assert.deepEqual(view.ids, [0, 1, 2])
  assert.deepEqual(view.edges, network.edges.slice(0, 2))
  assert.deepEqual(view.byGroup, [2, 1, 0])
  const between = sliceNetwork(network, 'similarity', { ...defaults, weight: 0.5, pair: [0, 1] })
  assert.deepEqual(between.ids, [1, 2])
  assert.deepEqual(between.edges, [network.edges[1]])
  assert.deepEqual(between.byGroup, [1, 1, 0])
  assert.equal(between.messages, 2)
})

test('company view excludes unplaced profiles and non-company affinities', () => {
  const network = fixture()
  network.edges.push([0, 1, 1, 'Similar roles'])
  const view = sliceNetwork(network, 'companies', { ...defaults, weight: 1 })
  assert.deepEqual(view.ids, [0, 1])
  assert.deepEqual(view.edges, [network.edges[0]])
})

test('direct messages use activity months independently of connection dates, with a separate owner node', () => {
  const network = fixture()
  const original = structuredClone(network)
  const view = sliceNetwork(network, 'messages', { ...defaults, range: ['2008-02', '2008-03'] })
  assert.deepEqual(view.ids, [0, 1, 2])
  assert.equal(view.twoWay, 0)
  assert.equal(view.messages, 5)
  assert.deepEqual(
    view.mapNetwork.nodes.map((n) => [n.sent, n.received]),
    [
      [0, 3],
      [1, 0],
      [0, 1],
      [0, 0],
      [0, 0],
    ],
  )
  assert.deepEqual(
    view.edges.map(([owner, contact]) => [owner, contact]),
    [
      [5, 0],
      [5, 1],
      [5, 2],
    ],
  )
  assert.ok(view.edges.every(([, , weight]) => weight > 0 && weight <= 1))
  const march = sliceNetwork(network, 'messages', {
    ...defaults,
    history: 'received',
    range: ['2008-03', '2008-03'],
  })
  assert.deepEqual(march.ids, [0, 2])
  assert.deepEqual(march.eligible, [0, 1, 2])
  const full = sliceNetwork(network, 'messages', defaults)
  assert.equal(full.twoWay, 1)
  assert.equal(full.messages, 7)
  assert.deepEqual(network, original)
})

test('inverse-weight paths favor stronger indirect links, traverse either direction and honor visible edges', () => {
  const edges: Edge[] = [
    [0, 3, 0.2, 'weak'],
    [1, 0, 1, 'strong'],
    [1, 2, 1, 'strong'],
    [2, 3, 1, 'strong'],
    [1, 3, 0.4, 'medium'],
    [0, 3, 0, 'invalid'],
  ]
  assert.deepEqual(shortestPath(5, edges, 0, 3), [0, 1, 2, 3])
  assert.deepEqual(shortestPath(5, edges, 3, 0), [3, 2, 1, 0])
  assert.deepEqual(shortestPath(5, edges, 0, 0), [0])
  assert.deepEqual(shortestPath(5, edges, 0, 4), [])
  assert.deepEqual(shortestPath(5, edges, -1, 3), [])
  assert.deepEqual(shortestPath(5, edges, 0, 5), [])
  const filtered = sliceNetwork(fixture(), 'similarity', { ...defaults, weight: 0.6 })
  assert.deepEqual(shortestPath(5, filtered.edges, 0, 2), [])
})

test('the search index returns the best six matches and counts the full result set', () => {
  const items = Array.from({ length: 15 }, (_, id) => ({
    ...person(id, 0, 'Lábs', 'Lead', '', []),
    rank: id,
  }))
  items[2].name = 'Labs Two'
  const { top, count } = searchProfiles(items, 'labs')
  assert.equal(count, 15)
  assert.deepEqual(
    top.map((n) => n.id),
    [2, 14, 13, 12, 11, 10],
  )
  assert.equal(searchProfiles(items, 'labs lead 9').top[0].id, 9)
  assert.equal(searchProfiles(items, '  ').count, 0)
})

test('inter-community and centrality filters produce the expected induced subgraph', () => {
  const network = fixture()
  network.nodes.forEach((node, i) => {
    node.rank = 25 * i
  })
  const view = sliceNetwork(network, 'similarity', { ...defaults, rank: 20, crossGroup: true })
  assert.deepEqual(view.ids, [1, 2])
  assert.deepEqual(view.edges, [network.edges[1]])
  assert.deepEqual(view.byGroup, [1, 1, 0])
})
