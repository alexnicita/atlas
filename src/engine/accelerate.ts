import { atlasKernel } from './wasm.generated'

export type Engine = 'auto' | 'js' | 'wasm'
export interface KernelResult {
  labels: number[]
  rank: number[]
  engine: 'js' | 'wasm'
}
type AtlasExports = {
  memory: WebAssembly.Memory
  prepare(n: number, nnz: number): number
  buffer(which: number): number
  run(resolution: number): number
}

let compiled: WebAssembly.Module | undefined

// Cache code only. A fresh instance per analysis lets the runtime collect
// linear memory immediately after the two numeric outputs have been copied.
function instantiate(): AtlasExports {
  if (!compiled) {
    const binary = atob(atlasKernel)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    compiled = new WebAssembly.Module(bytes)
  }
  return new WebAssembly.Instance(compiled).exports as unknown as AtlasExports
}

export function accelerate(
  graph: Map<number, number>[],
  resolution: number,
  required: boolean,
): KernelResult | null {
  let wasm: AtlasExports
  try {
    wasm = instantiate()
  } catch (error) {
    // A browser may have no WebAssembly or a policy that prohibits compilation.
    // Never disguise an algorithm error as a successful fallback.
    if (required) throw error
    return null
  }
  const n = graph.length
  let nnz = 0
  for (const row of graph) nnz += row.size
  if (!wasm.prepare(n, nnz)) {
    if (required) throw new RangeError('Graph exceeds the WebAssembly capacity')
    return null
  }
  // Write directly into Rust-owned CSR storage. Preserve Map insertion order.
  const source = wasm.memory.buffer
  const offsets = new Uint32Array(source, wasm.buffer(0), n + 1)
  const neighbors = new Uint32Array(source, wasm.buffer(1), nnz)
  const weights = new Float64Array(source, wasm.buffer(2), nnz)
  let k = 0
  for (let i = 0; i < n; i++) {
    offsets[i] = k
    for (const [j, w] of graph[i]) {
      neighbors[k] = j
      weights[k++] = w
    }
  }
  offsets[n] = k
  if (!wasm.run(resolution)) throw new Error('Invalid sparse graph or resolution')
  // The allocator may have grown memory while executing the kernel.
  const out = wasm.memory.buffer
  return {
    labels: Array.from(new Uint32Array(out, wasm.buffer(3), n)),
    rank: Array.from(new Float64Array(out, wasm.buffer(4), n)),
    engine: 'wasm',
  }
}
