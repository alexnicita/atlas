import { accelerate, type Engine, type KernelResult } from './accelerate'
import type { Community, Edge, Network, Person, Profile } from '../types'
import { layout, randomStream } from './layout'

type Graph = Map<number, number>[]
const colors = [
  '#58e1c5',
  '#9eacff',
  '#ffad68',
  '#ff82ad',
  '#69c6ff',
  '#cf93ff',
  '#b7eb72',
  '#ffdb6c',
  '#ff8379',
  '#6de5fa',
  '#f3abff',
  '#5fd68c',
  '#8098ff',
  '#e7c493',
  '#9ee6b4',
  '#cae3ff',
  '#b0a7bd',
  '#8d9aaa',
]
const stop = new Set(
  'a an and as at by de des en for from in of on or the to with co ii iii iv senior jr sr junior head lead chief staff global'.split(
    ' ',
  ),
)
const display = (s: string) =>
  /^(ai|ml|cto|cfo|ceo|cmo|coo|cpo|ux|ui|svp|vp|evp|hr|it|pr|vc|pe|gtm|sre)$/.test(s)
    ? s.toUpperCase()
    : s.charAt(0).toUpperCase() + s.slice(1)
const norm = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
function terms(s: string) {
  const tokens =
    norm(s)
      .slice(0, 512)
      .match(/[\p{L}][\p{L}\p{M}\d+#]*/gu) ?? []
  return [...new Set(tokens.filter((t) => t.length >= 2 && t.length <= 36 && !stop.has(t)))].slice(
    0,
    12,
  )
}

function employer(s: string) {
  const key = norm(s)
  if (
    !/[\p{L}\p{N}]/u.test(key) ||
    /\b(?:stealth|confidential|undisclosed|self[\s-]?employed|freelance|unemployed|unlisted|redacted|private company)\b/u.test(
      key,
    )
  )
    return ''
  return /^(?:n\/?a|none|independent|private|unknown|self|startup|company|student|consultant|various|null|not applicable)$/.test(
    key,
  )
    ? ''
    : key
}

function shuffle(values: number[], random: () => number) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const value = values[i]
    values[i] = values[j]
    values[j] = value
  }
}
function graph(n: number): Graph {
  return Array.from({ length: n }, () => new Map<number, number>())
}
function rowSums(g: Graph) {
  return g.map((row) => {
    let sum = 0
    for (const w of row.values()) sum += w
    return sum
  })
}
function add(row: Map<number, number>, key: number, weight: number) {
  row.set(key, (row.get(key) ?? 0) + weight)
}

// Use a shuffled inverted index so a title like “manager” cannot materialize an
// all-to-all similarity matrix. The same seed makes samples reproducible.
function build(profiles: Profile[]) {
  const n = profiles.length,
    g = graph(n),
    edges: Edge[] = []
  const firms = new Map<string, number[]>(),
    postings = new Map<string, number[]>()
  const words = profiles.map((p) => terms(p.role))
  const random = randomStream(5183)
  function insert(map: Map<string, number[]>, term: string, i: number) {
    if (!map.has(term)) map.set(term, [])
    map.get(term)!.push(i)
  }
  function connect(i: number, j: number, w: number, reason: string) {
    if (i === j || g[i].has(j)) return
    g[i].set(j, w)
    g[j].set(i, w)
    edges.push([Math.min(i, j), Math.max(i, j), w, reason])
  }
  profiles.forEach((p, i) => {
    const name = employer(p.company)
    if (name) insert(firms, name, i)
    for (const t of words[i]) insert(postings, t, i)
  })
  for (const members of firms.values()) {
    const count = members.length
    if (count > 25) shuffle(members, random)
    for (let k = 0; k < count; k++) {
      const i = members[k]
      for (let d = 1; d <= (count > 25 ? 6 : count - k - 1); d++) {
        connect(i, members[(k + d) % count], 1, 'Company · ' + profiles[i].company.trim())
      }
    }
  }
  const idf2 = new Map<string, number>()
  for (const [t, docs] of postings) {
    idf2.set(t, (1 + Math.log((n + 1) / (docs.length + 1))) ** 2)
    if (docs.length > 72) shuffle(docs, random)
  }
  const lengths = words.map((tokens) => Math.sqrt(tokens.reduce((s, t) => s + idf2.get(t)!, 0)))
  const wordSets = words.map((t) => new Set(t))
  for (let i = 0; i < n; i++) {
    const candidates = new Set<number>()
    for (const t of words[i]) {
      const docs = postings.get(t)!
      const start = docs.length > 72 ? Math.floor(random() * docs.length) : 0
      for (let k = 0; k < Math.min(72, docs.length); k++)
        candidates.add(docs[(start + k) % docs.length])
    }
    const scored: { id: number; sim: number; tie: number }[] = []
    for (const j of candidates) {
      if (j === i) continue
      let dot = 0
      for (const t of words[i]) if (wordSets[j].has(t)) dot += idf2.get(t)!
      const sim = Math.min(1, dot / (lengths[i] * lengths[j]))
      if (sim >= 0.32) scored.push({ id: j, sim, tie: random() })
    }
    scored.sort((a, b) => b.sim - a.sim || a.tie - b.tie)
    for (const { id: j, sim } of scored.slice(0, 5)) {
      const common = words[i]
        .filter((t) => wordSets[j].has(t))
        .sort((a, b) => idf2.get(b)! - idf2.get(a)!)
      connect(
        i,
        j,
        Math.round(8000 * sim) / 10000,
        'Title · ' + common.slice(0, 3).map(display).join(' + '),
      )
    }
  }
  return { g, edges, words, postings }
}

// All adjacency entries are directed copies of undirected weights. Coarsening
// preserves both copies on the diagonal, so the degree sum stays exactly 2m.
function louvain(input: Graph, gamma: number, seed: number) {
  let g = input
  let labels = g.map((_, i) => i)
  const random = randomStream(seed)
  for (let level = 0; level < 15; level++) {
    const degree = rowSums(g),
      mass = degree.reduce((a, b) => a + b, 0)
    if (!mass) break
    const totals = degree.slice(),
      order = g.map((_, i) => i),
      part = order.slice()
    const empty: number[] = []
    for (let pass = 0; pass < 18; pass++) {
      shuffle(order, random)
      let moved = 0
      for (const i of order) {
        if (!degree[i]) continue
        const old = part[i],
          sums = new Map<number, number>()
        for (const [j, w] of g[i]) if (i !== j) add(sums, part[j], w)
        totals[old] -= degree[i]
        const rate = (gamma * degree[i]) / mass
        let chosen = old,
          gain = (sums.get(old) ?? 0) - rate * totals[old]
        for (const [c, w] of sums) {
          const score = w - rate * totals[c]
          if (score > gain + 1e-10) {
            chosen = c
            gain = score
          }
        }
        if (gain < -1e-10 && empty.length) chosen = empty.pop()!
        if (chosen !== old) {
          if (totals[old] < 1e-10) empty.push(old)
          part[i] = chosen
          moved++
        }
        totals[chosen] += degree[i]
      }
      if (!moved) break
    }
    const keys = new Map<number, number>()
    const local = part.map((c) => {
      if (!keys.has(c)) keys.set(c, keys.size)
      return keys.get(c)!
    })
    if (keys.size === g.length) break
    labels = labels.map((c) => local[c])
    const next = graph(keys.size)
    g.forEach((row, i) => {
      for (const [j, w] of row) add(next[local[i]], local[j], w)
    })
    g = next
  }
  return labels
}

function modularity(g: Graph, labels: number[], gamma: number) {
  const totals = new Map<number, number>()
  let mass = 0,
    inside = 0
  g.forEach((row, i) => {
    for (const [j, w] of row) {
      if (labels[i] === labels[j]) inside += w
      mass += w
      add(totals, labels[i], w)
    }
  })
  if (!mass) return 0
  let score = inside / mass
  for (const w of totals.values()) score -= gamma * (w / mass) ** 2
  return score
}

// Only human-facing labels use these inflections. Membership, explanations
// and similarity scores come from the original normalized terms.
const labelWords = new Map([
  ['Engineer', 'Engineering'],
  ['Designer', 'Design'],
  ['Recruiter', 'Recruiting'],
  ['Consultant', 'Consulting'],
  ['Founder', 'Founders'],
  ['Partner', 'Partners'],
  ['Scientist', 'Science'],
  ['Analyst', 'Analysis'],
  ['Investor', 'Investors'],
  ['Manager', 'Management'],
  ['Advisor', 'Advisory'],
  ['Director', 'Directors'],
  ['Developer', 'Development'],
  ['Researcher', 'Research'],
  ['CEO', 'CEOs'],
])
function groupTitle(tags: string[], firm: string | undefined, taken: Set<string>) {
  const names = [...new Set(tags.map((t) => labelWords.get(t) ?? t))]
  const first = names[0] === 'Science' && names[1] === 'Data' ? 'Data science' : names[0]
  const root = firm || first || 'Community'
  if (!taken.has(root)) return root
  for (const term of names) {
    if (term === root) continue
    const candidate = root + ' · ' + term
    if (!taken.has(candidate)) return candidate
  }
  let suffix = 2
  while (taken.has(root + ' ' + suffix)) suffix++
  return root + ' ' + suffix
}

// Shared entry for the worker and benchmarks. The graph stores one entry per
// direction with positive weights. Both backends use the same order and seeds.
export function runKernel(g: Graph, gamma = 1, engine: Engine = 'auto'): KernelResult {
  if (engine !== 'js') {
    const accelerated = accelerate(g, gamma, engine === 'wasm')
    if (accelerated) return accelerated
  }
  let best = louvain(g, gamma, 883)
  let q = modularity(g, best, gamma)
  for (const seed of g.length < 4000 ? [940, 45] : [940]) {
    const alt = louvain(g, gamma, seed),
      score = modularity(g, alt, gamma)
    if (score > q) {
      best = alt
      q = score
    }
  }
  return { labels: best, rank: centrality(g), engine: 'js' }
}

function classify(
  profiles: Profile[],
  built: ReturnType<typeof build>,
  gamma: number,
  best: number[],
) {
  const { g, words, postings } = built
  const clusters = new Map<number, number[]>(),
    isolates: number[] = [],
    small: number[] = []
  best.forEach((id, i) => {
    if (!g[i].size) {
      isolates.push(i)
      return
    }
    if (!clusters.has(id)) clusters.set(id, [])
    clusters.get(id)!.push(i)
  })
  const groups: Community[] = [],
    labels: number[] = [],
    taken = new Set(['Isolates', 'Smaller groups'])
  function group(members: number[], name: string, tags: string[]) {
    const id = groups.length
    groups.push({ id, name, terms: tags, color: colors[id] })
    taken.add(name)
    for (const i of members) labels[i] = id
  }
  const ordered = [...clusters.values()].sort((a, b) => b.length - a.length)
  for (const members of ordered) {
    if (
      groups.length >= 16 ||
      (members.length < Math.max(2, Math.ceil(g.length * 0.01)) && groups.length >= 4)
    ) {
      for (const i of members) small.push(i)
      continue
    }
    const scores = new Map<string, number>()
    for (const u of members)
      for (const word of words[u]) {
        const idf = 1 + Math.log((g.length + 1) / (1 + postings.get(word)!.length))
        scores.set(word, (scores.get(word) ?? 0) + idf)
      }
    const tags = [...scores.keys()]
      .sort((a, b) => scores.get(b)! - scores.get(a)!)
      .slice(0, 5)
      .map(display)
    const counts = new Map<string, number>(),
      original = new Map<string, string>()
    for (const i of members) {
      const company = employer(profiles[i].company)
      if (company) {
        counts.set(company, 1 + (counts.get(company) ?? 0))
        original.set(company, profiles[i].company.trim())
      }
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    const firm = top && top[1] >= members.length * 0.6 ? original.get(top[0]) : ''
    group(members, groupTitle(tags, firm, taken), tags)
  }
  if (small.length) group(small, 'Smaller groups', [])
  if (isolates.length) group(isolates, 'Isolates', [])
  return { labels, groups, isolates: isolates.length, modularity: modularity(g, labels, gamma) }
}

function centrality(g: Graph) {
  const n = g.length,
    degree = rowSums(g)
  let rank = g.map(() => 1 / n)
  for (let t = 0; t < 80; t++) {
    let lost = 0
    for (let i = 0; i < n; i++) if (!degree[i]) lost += rank[i]
    const next = g.map(() => (0.15 + 0.85 * lost) / n)
    for (let i = 0; i < n; i++) {
      if (!degree[i]) continue
      const p = (0.85 * rank[i]) / degree[i]
      for (const [j, w] of g[i]) next[j] += p * w
    }
    let diff = 0
    for (let i = 0; i < n; i++) diff += Math.abs(next[i] - rank[i])
    rank = next
    if (diff < 1e-9) break
  }
  return rank
}

function percentiles(rank: number[]) {
  const n = rank.length
  const order = rank.map((_, i) => i).sort((i, j) => rank[i] - rank[j])
  const pct: number[] = []
  for (let a = 0; a < n; ) {
    let b = a + 1
    while (b < n && Math.abs(rank[order[b]] - rank[order[a]]) < 1e-12) b++
    for (let i = a; i < b; i++)
      pct[order[i]] = n === 1 ? 50 : Math.round((5000 * (a + b - 1)) / (n - 1)) / 100
    a = b
  }
  return pct
}

function components(g: Graph) {
  const seen = new Uint8Array(g.length)
  let count = 0,
    largest = 0
  for (let i = 0; i < g.length; i++) {
    if (seen[i]) continue
    count++
    const queue = [i]
    seen[i] = 1
    for (let j = 0; j < queue.length; j++)
      for (const k of g[queue[j]].keys()) {
        if (!seen[k]) {
          seen[k] = 1
          queue.push(k)
        }
      }
    largest = Math.max(largest, queue.length)
  }
  return { components: count, largest }
}

export function analyze(profiles: Profile[], resolution = 1, engine: Engine = 'auto'): Network {
  if (!Number.isFinite(resolution) || resolution <= 0)
    throw new RangeError('Resolution must be positive')
  const built = build(profiles)
  const { g, edges } = built
  const kernel = runKernel(g, resolution, engine)
  const { labels, groups, isolates, modularity } = classify(
    profiles,
    built,
    resolution,
    kernel.labels,
  )
  const pct = percentiles(kernel.rank)
  const nodes: Person[] = profiles.map((p, i) => {
    const byGroup = new Map<number, number>()
    let total = 0
    for (const [j, w] of g[i]) {
      add(byGroup, labels[j], w)
      total += w
    }
    let bridge = total ? 1 : 0
    for (const w of byGroup.values()) bridge -= (w / total) ** 2
    return {
      ...p,
      id: i,
      c: labels[i],
      rank: pct[i],
      bridge: Math.max(0, Math.round(bridge * 1e5) / 1e5),
    }
  })
  return {
    nodes,
    groups,
    edges,
    layout: layout(nodes, edges),
    meta: { modularity, isolates, ...components(g), engine: kernel.engine },
  }
}
