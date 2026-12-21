import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, runKernel } from '../src/engine/analyze'
import { demoProfiles } from '../src/engine/demo'
import { randomStream } from '../src/engine/layout'
import { atlasKernel } from '../src/engine/wasm.generated'

function graph(n: number, seed: number) {
  const rows = Array.from({ length: n }, () => new Map<number, number>())
  const rng = randomStream(seed)
  // Vary the weight distribution, create triangles and leave isolates.
  for (let i = 0; i < n - 3; i++) {
    for (let k = 0; k < 5; k++) {
      const j = (i + 1 + Math.floor(rng() * (k === 4 ? n : 12))) % (n - 3)
      if (i === j) continue
      const w = k === 4 ? 0.21 : Math.round(4000 + rng() * 6000) / 10000
      rows[i].set(j, w)
      rows[j].set(i, w)
    }
  }
  return rows
}

test('the embedded module is self-contained and does not require host imports', () => {
  const mod = new WebAssembly.Module(Buffer.from(atlasKernel, 'base64'))
  assert.deepEqual(WebAssembly.Module.imports(mod), [])
  const names = WebAssembly.Module.exports(mod).map((e) => e.name)
  for (const name of ['memory', 'prepare', 'buffer', 'run']) assert.ok(names.includes(name))
})

test('Louvain assignments and raw PageRank values exactly match JS across resolutions and sizes', () => {
  for (const n of [0, 1, 3, 14, 241, 4100]) {
    const rows = graph(n, 17)
    for (const gamma of n > 1000 ? [1] : [0.45, 1, 1.85, 3.5]) {
      const expected = runKernel(rows, gamma, 'js')
      const actual = runKernel(rows, gamma, 'wasm')
      assert.equal(expected.engine, 'js')
      assert.equal(actual.engine, 'wasm')
      assert.deepEqual(actual.labels, expected.labels)
      assert.deepEqual(actual.rank, expected.rank)
      if (n) assert.ok(Math.abs(actual.rank.reduce((a, b) => a + b, 0) - 1) < 1e-10)
    }
  }
})

test('the complete demo has matching layouts, metrics and group labels on both engines', () => {
  const profiles = demoProfiles()
  const js = analyze(profiles, 1, 'js')
  const wasm = analyze(profiles, 1, 'auto')
  assert.equal(wasm.meta.engine, 'wasm')
  assert.deepEqual(wasm, { ...js, meta: { ...js.meta, engine: 'wasm' } })
})

test('auto selects JS when WebAssembly is unavailable and a forced Wasm run fails explicitly', () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'WebAssembly')!
  const rows = graph(19, 243)
  try {
    Object.defineProperty(globalThis, 'WebAssembly', { ...saved, value: undefined })
    assert.deepEqual(runKernel(rows), runKernel(rows, 1, 'js'))
    assert.throws(() => runKernel(rows, 1, 'wasm'))
  } finally {
    Object.defineProperty(globalThis, 'WebAssembly', saved)
  }
  assert.equal(runKernel(rows).engine, 'wasm')
})

test('numeric validation rejects invalid CSR inputs before analysis', () => {
  const invalid = [new Map([[2, 1]])]
  assert.throws(() => runKernel(invalid, 1, 'wasm'), /Invalid sparse graph/)
  assert.throws(() => runKernel([new Map([[0, NaN]])], 1, 'wasm'), /Invalid sparse graph/)
})
