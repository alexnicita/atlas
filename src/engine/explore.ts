import type { Edge, Mode, Network, Person } from '../types'

export type DateRange = [string, string] | null
export type Filters = {
  group: number | null
  pair: [number, number] | null
  company: string
  term: string
  history: 'all' | 'any' | 'both' | 'sent' | 'received' | 'none'
  weight: number
  crossGroup: boolean
  rank: number
  hideIsolates: boolean
  range: DateRange
}

export const defaults: Filters = {
  group: null,
  pair: null,
  company: '',
  term: '',
  history: 'all',
  weight: 0,
  crossGroup: false,
  rank: 0,
  hideIsolates: false,
  range: null,
}
export const normalize = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim().replace(/\s+/gu, ' ')
// A weak key lets imports and their normalized strings be collected together.
// Profiles are immutable for the lifetime of a network.
const textIndex = new WeakMap<Person, { name: string; company: string; all: string }>()
function fields(n: Person) {
  let item = textIndex.get(n)
  if (!item) {
    const name = normalize(n.name)
    const company = normalize(n.company)
    item = { name, company, all: [name, company, normalize(n.role)].join(' ') }
    textIndex.set(n, item)
  }
  return item
}
export function matches(n: Person, query: string) {
  if (!query) return true
  const index = fields(n).all
  return normalize(query)
    .split(' ')
    .every((term) => index.includes(term))
}

// Show just the first page without sorting all matching rows on each keystroke.
export function searchProfiles(nodes: Person[], query: string, limit = 6) {
  const q = normalize(query)
  const words = q.split(' ')
  const top: Person[] = []
  const scores: number[] = []
  let count = 0
  if (q)
    for (const n of nodes) {
      const item = fields(n)
      if (!words.every((w) => item.all.includes(w))) continue
      count++
      const score = item.name.startsWith(q) ? 2 : item.company === q ? 1 : 0
      let pos = top.length
      while (
        pos &&
        (scores[pos - 1] < score || (scores[pos - 1] === score && top[pos - 1].rank < n.rank))
      )
        pos--
      if (pos >= limit) continue
      top.splice(pos, 0, n)
      scores.splice(pos, 0, score)
      if (top.length > limit) {
        top.pop()
        scores.pop()
      }
    }
  return { top, count }
}
function inRange(value: string, range: DateRange) {
  return !range || (value >= range[0] && value <= range[1])
}
function messageMatch({ sent, received }: Person, filter: Filters['history']) {
  switch (filter) {
    case 'any':
      return sent + received > 0
    case 'both':
      return sent > 0 && received > 0
    case 'sent':
      return sent > 0 && !received
    case 'received':
      return !sent && received > 0
    case 'none':
      return !sent && !received
    case 'all':
      return true
  }
}
export function sliceNetwork(network: Network, mode: Mode, f: Filters) {
  const isDM = mode === 'messages'
  const nodes =
    isDM && f.range
      ? network.nodes.map((n) => {
          let sent = 0,
            received = 0
          for (const [month, a, b] of n.activity)
            if (inRange(month, f.range)) {
              sent += a
              received += b
            }
          return { ...n, sent, received }
        })
      : network.nodes
  const mapNetwork = nodes === network.nodes ? network : { ...network, nodes }
  const byGroup = network.groups.map(() => 0)
  const company = normalize(f.company)
  const eligible: number[] = []
  const visible = new Set<number>()
  for (const n of nodes) {
    if (
      !network.layout[mode][n.id] ||
      n.rank < f.rank ||
      !matches(n, f.term) ||
      (company && normalize(n.company) !== company)
    )
      continue
    const inGroup = (f.group === null || f.group === n.c) && (!f.pair || f.pair.includes(n.c))
    const historyOK = messageMatch(n, f.history)
    // Keep the entire time scale navigable when the active period is empty.
    if (inGroup && (isDM || historyOK)) eligible.push(n.id)
    if (!historyOK || (isDM ? n.sent + n.received === 0 : !inRange(n.date.slice(0, 7), f.range)))
      continue
    byGroup[n.c]++
    if (inGroup) visible.add(n.id)
  }
  let edges: Edge[]
  if (isDM) {
    edges = [...visible].map((i) => [
      nodes.length,
      i,
      Math.min(1, Math.log1p(nodes[i].sent + nodes[i].received) / 5),
      'Direct messages',
    ])
  } else {
    edges = network.edges.filter(
      ([a, b, w, reason]) =>
        visible.has(a) &&
        visible.has(b) &&
        (mode === 'companies' ? reason.startsWith('Company · ') : w >= f.weight) &&
        (!(f.pair || f.crossGroup) || nodes[a].c !== nodes[b].c),
    )
    if (f.pair || f.crossGroup || f.hideIsolates) {
      const linked = new Set<number>()
      for (const [a, b] of edges) {
        linked.add(a)
        linked.add(b)
      }
      byGroup.fill(0)
      for (const i of visible)
        if (!linked.has(i)) visible.delete(i)
        else byGroup[nodes[i].c]++
    }
  }
  const ids = [...visible]
  const twoWay = ids.filter((i) => nodes[i].sent && nodes[i].received).length
  const messages = ids.reduce((sum, i) => sum + nodes[i].sent + nodes[i].received, 0)
  return { ids, eligible, visible, byGroup, twoWay, messages, edges, mapNetwork }
}

// Dijkstra with a binary heap. Links have positive affinity, so a stronger
// match costs less. No direct-message or inferred social path is implied.
export function shortestPath(n: number, edges: Edge[], from: number, to: number): number[] {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= n ||
    to >= n
  )
    return []
  const adjacent = Array.from({ length: n }, () => [] as [number, number][])
  for (const [a, b, w] of edges) {
    if (
      !Number.isInteger(a) ||
      !Number.isInteger(b) ||
      a < 0 ||
      b < 0 ||
      a >= n ||
      b >= n ||
      !Number.isFinite(w) ||
      w <= 0
    )
      continue
    adjacent[a].push([b, 1 / w])
    adjacent[b].push([a, 1 / w])
  }
  const scores = new Float64Array(n).fill(Infinity)
  const prev = new Int32Array(n).fill(-1)
  scores[from] = 0
  const heap: [number, number][] = [[0, from]]
  while (heap.length) {
    const [score, at] = heap[0]
    const tail = heap.pop()!
    if (heap.length) {
      let i = 0
      while (2 * i + 1 < heap.length) {
        let child = i * 2 + 1
        if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++
        if (heap[child][0] >= tail[0]) break
        heap[i] = heap[child]
        i = child
      }
      heap[i] = tail
    }
    if (score !== scores[at]) continue
    if (at === to) {
      const path = []
      for (let i = to; i !== -1; i = prev[i]) path.push(i)
      return path.reverse()
    }
    for (const [next, cost] of adjacent[at]) {
      const candidate = score + cost
      if (candidate >= scores[next]) continue
      scores[next] = candidate
      prev[next] = at
      let i = heap.length
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (heap[parent][0] <= candidate) break
        heap[i] = heap[parent]
        i = parent
      }
      heap[i] = [candidate, next]
    }
  }
  return []
}
