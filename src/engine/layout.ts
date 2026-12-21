import { forceCollide, forceLink, forceSimulation, forceX, forceY, packSiblings } from 'd3'
import type { SimulationNodeDatum } from 'd3'
import type { Edge, Layout, Person, XYZ } from '../types'

export function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const turn = Math.PI * (3 - Math.sqrt(5))
type Point = SimulationNodeDatum & { x: number; y: number; cx: number; cy: number; depth: number }
type Center = SimulationNodeDatum & { x: number; y: number; r: number; members: number[] }
type Positions = (XYZ | null)[]

function centerAndFit(points: Positions) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (const p of points)
    if (p)
      for (let d = 0; d < 3; d++) {
        min[d] = Math.min(min[d], p[d])
        max[d] = Math.max(max[d], p[d])
      }
  const range = max.map((v, d) => Math.max(10, v - min[d]))
  const scale = [996 / range[0], 636 / range[1], 265 / Math.max(range[2], 30)]
  for (const p of points)
    if (p)
      for (let d = 0; d < 3; d++) {
        p[d] = (p[d] - (min[d] + max[d]) / 2) * scale[d]
      }
  return points
}

const forceLimit = 1000

// Keep the packing's minimum separation on large graphs. A sweep considers
// one random partner per vertex within its own community. Only swaps that
// decrease weighted squared edge length are accepted. Every adjacency entry
// is visited at most once per sweep, even for hubs.
function exchangeSlots(nodes: Person[], edges: Edge[], groups: number[][], points: Point[]) {
  if (!edges.length) return
  const n = nodes.length
  const offsets = new Uint32Array(n + 1)
  for (const [a, b] of edges) {
    offsets[a + 1]++
    offsets[b + 1]++
  }
  for (let i = 0; i < n; i++) offsets[i + 1] += offsets[i]
  const cursor = offsets.slice()
  const neighbor = new Uint32Array(edges.length * 2)
  const weight = new Float32Array(edges.length * 2)
  for (const [a, b, w] of edges) {
    const i = cursor[a]++,
      j = cursor[b]++
    neighbor[i] = b
    neighbor[j] = a
    weight[i] = weight[j] = nodes[a].c === nodes[b].c ? w : w / 35
  }

  // The gain for moving from i to j is twice the weighted projection
  // of i's neighbors onto that displacement about the midpoint. The tie
  // between the pair has constant length under a swap, so skip it.
  function gain(i: number, j: number) {
    const a = points[i],
      b = points[j]
    const dx = b.x - a.x,
      dy = b.y - a.y
    const mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2
    let delta = 0
    for (let k = offsets[i]; k < offsets[i + 1]; k++) {
      if (neighbor[k] === j) continue
      const other = points[neighbor[k]]
      delta += weight[k] * ((other.x - mx) * dx + (other.y - my) * dy)
    }
    return delta
  }

  const random = randomStream(2851)
  const passes = Math.max(10, Math.min(48, Math.floor(2_000_000 / (n + edges.length))))
  for (let pass = 0; pass < passes; pass++) {
    let changes = 0
    for (const group of groups) {
      for (let i = group.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        const tmp = group[i]
        group[i] = group[j]
        group[j] = tmp
      }
      for (let i = 1; i < group.length; i += 2) {
        const a = group[i - 1],
          b = group[i]
        if (gain(a, b) + gain(b, a) <= 0) continue
        const x = points[a].x,
          y = points[a].y
        points[a].x = points[b].x
        points[a].y = points[b].y
        points[b].x = x
        points[b].y = y
        changes++
      }
    }
    if (!changes) break
  }

  // A bounded pull toward each barycenter softens the spiral without
  // making the center collapse on densely interlinked networks.
  const x = points.map((p) => p.x),
    y = points.map((p) => p.y)
  for (let i = 0; i < n; i++) {
    let dx = 0,
      dy = 0,
      mass = 0
    for (let k = offsets[i]; k < offsets[i + 1]; k++) {
      dx += weight[k] * (x[neighbor[k]] - x[i])
      dy += weight[k] * (y[neighbor[k]] - y[i])
      mass += weight[k]
    }
    const shift = Math.min(0.16 / Math.max(1, mass), 0.88 / Math.max(1, Math.hypot(dx, dy)))
    points[i].x += dx * shift
    points[i].y += dy * shift
  }
}

// Pack communities first, then refine the rank-ordered starting positions.
function similarity(nodes: Person[], edges: Edge[]): Positions {
  if (!nodes.length) return []
  const random = randomStream(47)
  const byGroup: number[][] = []
  for (const node of nodes) (byGroup[node.c] ??= []).push(node.id)
  const centers: Center[] = byGroup.map((members) => ({
    members,
    r: Math.sqrt(members.length) * 2.55 + 2,
    x: 0,
    y: 0,
  }))
  packSiblings(centers)
  const points: Point[] = []
  centers.forEach(({ x, y, r, members }, index) => {
    const z = centers.length <= 1 ? 0 : 7 * Math.sin(index * turn)
    members.sort((a, b) => nodes[b].rank - nodes[a].rank)
    members.forEach((id, k) => {
      const radius = (r - 2) * Math.sqrt((k + 0.2) / members.length)
      const angle = turn * k + index
      points[id] = {
        x: x + radius * Math.cos(angle),
        y: y + radius * Math.sin(angle),
        cx: x,
        cy: y,
        depth: z + (random() - 0.5) * 12,
      }
    })
  })
  if (nodes.length > forceLimit) {
    exchangeSlots(nodes, edges, byGroup, points)
    return centerAndFit(points.map((p) => [p.x, p.y, p.depth]))
  }
  const links = edges.map(([source, target, weight]) => ({
    source,
    target,
    weight,
    same: nodes[source].c === nodes[target].c,
  }))
  const ticks = 72
  const spring = forceLink<Point, (typeof links)[number]>(links)
    .strength((e) => (e.same ? 0.14 * e.weight : 0.004 * e.weight))
    .distance((e) => (e.same ? 5 + 5 * (1 - e.weight) : 14))
  const sim = forceSimulation(points)
    .stop()
    .randomSource(random)
    .force('x', forceX<Point>((p) => p.cx).strength(0.045))
    .force('y', forceY<Point>((p) => p.cy).strength(0.045))
    .force('edges', spring)
    .force('spacing', forceCollide<Point>(1.78).strength(0.9))
    .alphaDecay(1 - Math.pow(0.02, 1 / ticks))
  sim.tick(ticks)
  return centerAndFit(points.map((p) => [p.x, p.y, p.depth]))
}

// The connected components of company-only edges reconstruct the exact
// affiliations even when large-company edges were sparsified.
function companies(nodes: Person[], edges: Edge[]): Positions {
  const positions: Positions = nodes.map(() => null)
  const adj: number[][] = nodes.map(() => [])
  for (const [i, j, , reason] of edges) {
    if (!reason.startsWith('Company · ')) continue
    adj[i].push(j)
    adj[j].push(i)
  }
  const seen = new Set<number>(),
    circles: Center[] = []
  for (const { id } of nodes) {
    if (seen.has(id) || adj[id].length === 0) continue
    const members = [id]
    seen.add(id)
    for (let k = 0; k < members.length; k++)
      for (const j of adj[members[k]]) {
        if (!seen.has(j)) {
          seen.add(j)
          members.push(j)
        }
      }
    circles.push({ members, r: Math.sqrt(members.length) + 1.5, x: 0, y: 0 })
  }
  circles.sort((a, b) => b.r - a.r)
  // Large imports can contain thousands of small firms. A single D3
  // front-chain packing replaces repeated collision and quadtree passes.
  if (nodes.length > forceLimit) {
    packSiblings(circles)
  } else if (circles.length) {
    circles.forEach((p, i) => {
      p.x = 6 * Math.sqrt(i) * Math.cos(i * turn)
      p.y = 4 * Math.sqrt(i) * Math.sin(i * turn)
    })
    forceSimulation(circles)
      .stop()
      .randomSource(randomStream(234))
      .force('separate', forceCollide<Center>((c) => c.r).iterations(2))
      .force('x', forceX().strength(0.018))
      .force('y', forceY().strength(0.02))
      .tick(35)
  }
  circles.forEach(({ members, x, y }, c) => {
    members.forEach((id, i) => {
      const a = i * turn + c * 2.1,
        r = Math.sqrt(i + 0.6)
      positions[id] = [
        x + r * Math.cos(a),
        y + r * Math.sin(a),
        Math.sin(c * turn) * 10 + 3 * Math.sin(i * 2),
      ]
    })
  })
  return centerAndFit(positions)
}

function messages(nodes: Person[]): Positions {
  const positions: Positions = nodes.map(() => null)
  const active = nodes
    .filter((n) => n.sent + n.received > 0)
    .sort((a, b) => b.sent + b.received - a.sent - a.received || a.id - b.id)
  active.forEach(({ id, sent, received }, i) => {
    const angle = i * turn + 0.4
    const radius = 0.115 + 0.88 * Math.sqrt((i + 0.5) / active.length)
    // Most active ties sit closest to the origin. Depth encodes direction.
    positions[id] = [
      500 * radius * Math.cos(angle),
      320 * radius * Math.sin(angle),
      (125 * (sent - received)) / (sent + received),
    ]
  })
  return positions
}

export function layout(nodes: Person[], edges: Edge[]): Layout {
  return {
    similarity: similarity(nodes, edges),
    companies: companies(nodes, edges),
    messages: messages(nodes),
  }
}
