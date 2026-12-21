import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'
import { analyze, runKernel } from '../src/engine/analyze'
import { demoProfiles } from '../src/engine/demo'
import { randomStream } from '../src/engine/layout'
import type { Network, Profile } from '../src/types'

const { values } = parseArgs({
  options: {
    sizes: { type: 'string', default: '1000,5000,15000' },
    iterations: { type: 'string', default: '3' },
    help: { type: 'boolean', short: 'h' },
  },
})
if (values.help) {
  console.log('node --import tsx scripts/benchmark.ts [--sizes 1000,5000,15000] [--iterations 3]')
  process.exit(0)
}
const sizes = values.sizes.split(',').map(Number)
const iterations = Number(values.iterations)
assert(
  sizes.every((n) => Number.isInteger(n) && n >= 1 && n <= 15_000),
  'Use sizes from 1 to 15000',
)
assert(Number.isSafeInteger(iterations) && iterations > 0, 'Use a positive integer for iterations')

const seed = 74903
function synthetic(size: number): Profile[] {
  // Reuse the fictional demo's mix of occupations, dates and message histories.
  // The same seed gives nested samples. Include solo contacts, small teams,
  // large employers subject to edge caps, and missing or placeholder fields.
  const pool = demoProfiles()
  const random = randomStream(seed)
  return Array.from({ length: size }, (_, id) => {
    const p = pool[Math.floor(random() * pool.length)]
    const draw = random()
    let company = 'Studio ' + id
    if (draw < 0.04) company = ''
    else if (draw < 0.08) company = 'Stealth'
    else if (draw < 0.17) company = 'Consortium ' + Math.floor(random() * 3)
    else if (draw < 0.46) company = p.company + ' ' + Math.floor(id / 600)
    const role = random() < 0.04 ? '' : p.role
    return { ...p, id, name: 'Profile ' + id, company, role }
  })
}

type Engine = 'js' | 'wasm'

// Canonicalize labels so a simple group renumbering isn't a mismatch.
function membership(labels: ArrayLike<number>) {
  const first = new Map<number, number>()
  return Array.from(labels, (label, i) => {
    if (!first.has(label)) first.set(label, i)
    return first.get(label)
  })
}

function samePartition(a: ArrayLike<number>, b: ArrayLike<number>) {
  const groups = membership(a)
  return a.length === b.length && membership(b).every((id, i) => groups[i] === id)
}

function warmUp(input: Profile[]) {
  const js = analyze(input, 1, 'js')
  const wasm = analyze(input, 1, 'wasm')
  assert.equal(js.meta.engine, 'js')
  assert.equal(wasm.meta.engine, 'wasm')
  for (const result of [js, wasm]) {
    assert.equal(result.nodes.length, input.length)
    assert.equal(result.layout.similarity.length, input.length)
  }

  // Feed both kernels exactly the same weighted adjacency lists, preserving edge order.
  const graph = input.map(() => new Map<number, number>())
  for (const [a, b, w] of js.edges) {
    graph[a].set(b, w)
    graph[b].set(a, w)
  }
  const a = runKernel(graph, 1, 'js')
  const b = runKernel(graph, 1, 'wasm')
  assert.equal(a.engine, 'js')
  assert.equal(b.engine, 'wasm')
  let maxDelta = 0
  for (let i = 0; i < input.length; i++) {
    maxDelta = Math.max(maxDelta, Math.abs(a.rank[i] - b.rank[i]))
  }
  assert.ok(Number.isFinite(maxDelta))

  // Report algorithmic differences separately from timings. Float rounding
  // and tie breaks can change membership even when the weighted graph agrees.
  const shared = wasm.edges.filter(([i, j, w]) => graph[i].get(j) === w).length
  const labels = (network: Network) => network.nodes.map((p) => p.c)
  const changed = js.nodes.filter((p, i) => {
    const q = wasm.nodes[i]
    return p.rank !== q.rank || p.bridge !== q.bridge
  }).length
  const parity = {
    Profiles: input.length,
    'JS edges': js.edges.length,
    'WASM edges': wasm.edges.length,
    'Shared edges': shared,
    'Same groups': samePartition(labels(js), labels(wasm)),
    'Changed scores': changed,
    'Same kernel groups': samePartition(a.labels, b.labels),
    'Max rank delta': maxDelta.toExponential(2),
  }
  return { graph, parity }
}

function median(times: number[]) {
  times.sort((a, b) => a - b)
  const mid = Math.floor(times.length / 2)
  return times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2
}

function measure<T>(task: (engine: Engine) => T, backend: (result: T) => Engine | undefined) {
  const times: Record<Engine, number[]> = { js: [], wasm: [] }
  const order: Engine[] = ['js', 'wasm']
  for (let i = 0; i < iterations; i++) {
    for (const engine of order) {
      const start = performance.now()
      const result = task(engine)
      const elapsed = performance.now() - start
      assert.equal(backend(result), engine, 'Requested engine did not run')
      times[engine].push(elapsed)
    }
    order.reverse()
  }
  const js = median(times.js)
  const wasm = median(times.wasm)
  return {
    'JS median (ms)': +js.toFixed(2),
    'WASM median (ms)': +wasm.toFixed(2),
    'JS / WASM time': +(js / wasm).toFixed(2),
  }
}

function benchmark(size: number) {
  const input = synthetic(size)
  const { graph, parity } = warmUp(input)
  const full = measure(
    (engine) => analyze(input, 1, engine),
    (network) => network.meta.engine,
  )
  const kernel = measure(
    (engine) => runKernel(graph, 1, engine),
    (result) => result.engine,
  )
  const timings = [
    { Profiles: size, Stage: 'Full analysis', ...full },
    { Profiles: size, Stage: 'Kernel only', ...kernel },
  ]
  return { timings, parity }
}

console.log(
  'Node',
  process.version,
  process.platform,
  process.arch,
  '· synthetic profiles · seed',
  seed,
)
console.log(
  'One warm-up per size, engine and stage, then',
  iterations,
  iterations === 1 ? 'timed run per engine.' : 'timed runs per engine in alternating order.',
)
console.log(
  'Full analysis includes layout. Timings exclude file import, worker startup and rendering.',
)
console.log(
  'Kernel timings use a prebuilt graph and include WASM data transfer. Full timings already include this step.',
)
console.log(
  'A time ratio above 1 favors WASM. Results depend on the machine and synthetic workload.',
)
const results = sizes.map(benchmark)
console.table(results.flatMap((row) => row.timings))
console.log(
  'Warm-up results compare exact weighted edges, group membership and profiles with changed scores.',
)
console.log(
  'The final columns compare kernel partitions and maximum absolute differences in raw PageRank.',
)
console.table(results.map((row) => row.parity))
