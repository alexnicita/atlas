//! Weighted Louvain and PageRank on one compressed sparse row (CSR) graph.
//! The host writes numeric inputs once. Rust owns every buffer. No imports,
//! host callbacks, raw-pointer dereferences, file access or network access.

use std::cell::RefCell;

#[derive(Default)]
struct Graph {
    offsets: Vec<usize>,
    neighbors: Vec<usize>,
    weights: Vec<f64>,
}

impl Graph {
    fn n(&self) -> usize {
        self.offsets.len() - 1
    }

    fn valid(&self) -> bool {
        self.offsets[0] == 0
            && self.offsets[self.n()] == self.neighbors.len()
            && self.offsets.windows(2).all(|x| x[0] <= x[1])
            && self.neighbors.iter().all(|&x| x < self.n())
            && self.weights.iter().all(|&x| x > 0.0 && x <= 1.0)
    }

    fn rowsums(&self) -> Vec<f64> {
        self.offsets
            .windows(2)
            .map(|b| self.weights[b[0]..b[1]].iter().sum())
            .collect()
    }

    fn modularity(&self, labels: &[usize], gamma: f64) -> f64 {
        let mut totals = vec![0.0; self.n()];
        let mut inside = 0.0;
        let mut mass = 0.0;
        for i in 0..self.n() {
            let a = labels[i];
            for k in self.offsets[i]..self.offsets[i + 1] {
                let w = self.weights[k];
                if a == labels[self.neighbors[k]] {
                    inside += w;
                }
                mass += w;
                totals[a] += w;
            }
        }
        if mass == 0.0 {
            return 0.0;
        }
        let mut q = inside / mass;
        // Labels are dense in order of first occurrence.
        for t in totals {
            let share = t / mass;
            q -= gamma * (share * share);
        }
        q
    }

    fn contract(&self, labels: &[usize], count: usize) -> Graph {
        // Stable bucket sort. Retain insertion order within each new row
        // to break exact ties in the same direction as the JS Map kernel.
        let mut starts = vec![0; count + 1];
        for &c in labels {
            starts[c + 1] += 1;
        }
        for i in 1..=count {
            starts[i] += starts[i - 1];
        }
        let mut cursor = starts.clone();
        let mut members = vec![0; self.n()];
        for (i, &c) in labels.iter().enumerate() {
            members[cursor[c]] = i;
            cursor[c] += 1;
        }
        let mut next = Graph::default();
        next.offsets.push(0);
        let mut sums = vec![0.0; count];
        for row in starts.windows(2) {
            let begin = next.neighbors.len();
            for &i in &members[row[0]..row[1]] {
                for k in self.offsets[i]..self.offsets[i + 1] {
                    let j = labels[self.neighbors[k]];
                    if sums[j] == 0.0 {
                        next.neighbors.push(j);
                    }
                    // Both orientations of an internal edge contribute to
                    // the diagonal, preserving total volume on contraction.
                    sums[j] += self.weights[k];
                }
            }
            for &j in &next.neighbors[begin..] {
                next.weights.push(sums[j]);
                sums[j] = 0.0;
            }
            next.offsets.push(next.neighbors.len());
        }
        next
    }

    fn partition(&self, gamma: f64, seed: &mut u32) -> (Vec<usize>, usize) {
        let n = self.n();
        let degree = self.rowsums();
        let mass: f64 = degree.iter().sum();
        let mut part: Vec<usize> = (0..n).collect();
        if mass == 0.0 {
            return (part, n);
        }
        let mut totals = degree.clone();
        let mut order = part.clone();
        let mut empty = Vec::new();
        // Positive weights let us use zero as the "not visited" marker.
        // Only touched entries are reset. No heap allocation per move.
        let mut sums = vec![0.0; n];
        let mut touched = Vec::new();
        for _ in 0..18 {
            for i in (1..n).rev() {
                *seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                let j = ((*seed as u64) * (i + 1) as u64 >> 32) as usize;
                order.swap(i, j);
            }
            let mut moved = false;
            for &i in &order {
                if degree[i] == 0.0 {
                    continue;
                }
                let old = part[i];
                for k in self.offsets[i]..self.offsets[i + 1] {
                    let j = self.neighbors[k];
                    if i == j {
                        continue;
                    }
                    let c = part[j];
                    if sums[c] == 0.0 {
                        touched.push(c);
                    }
                    sums[c] += self.weights[k];
                }
                totals[old] -= degree[i];
                let rate = gamma * degree[i] / mass;
                let mut chosen = old;
                let mut gain = sums[old] - rate * totals[old];
                for &c in &touched {
                    let score = sums[c] - rate * totals[c];
                    sums[c] = 0.0;
                    if score > gain + 1e-10 {
                        chosen = c;
                        gain = score;
                    }
                }
                touched.clear();
                if gain < -1e-10 {
                    if let Some(c) = empty.pop() {
                        chosen = c;
                    }
                }
                if old != chosen {
                    if totals[old] < 1e-10 {
                        empty.push(old);
                    }
                    part[i] = chosen;
                    moved = true;
                }
                totals[chosen] += degree[i];
            }
            if !moved {
                break;
            }
        }
        let mut count = 0;
        let mut remap = vec![usize::MAX; n];
        for label in &mut part {
            if remap[*label] == usize::MAX {
                remap[*label] = count;
                count += 1;
            }
            *label = remap[*label];
        }
        (part, count)
    }

    fn louvain(&self, gamma: f64, mut seed: u32) -> Vec<usize> {
        let mut labels: Vec<usize> = (0..self.n()).collect();
        let mut contracted = None;
        for _ in 0..15 {
            let graph = contracted.as_ref().unwrap_or(self);
            let (local, count) = graph.partition(gamma, &mut seed);
            if count == graph.n() {
                break;
            }
            for c in &mut labels {
                *c = local[*c];
            }
            contracted = Some(graph.contract(&local, count));
        }
        labels
    }

    fn best_partition(&self, gamma: f64) -> Vec<usize> {
        let mut best = self.louvain(gamma, 883);
        let mut q = self.modularity(&best, gamma);
        let seeds: &[u32] = if self.n() < 4000 { &[940, 45] } else { &[940] };
        for &seed in seeds {
            let labels = self.louvain(gamma, seed);
            let score = self.modularity(&labels, gamma);
            if score > q {
                best = labels;
                q = score;
            }
        }
        best
    }

    fn pagerank(&self) -> Vec<f64> {
        let n = self.n();
        if n == 0 {
            return Vec::new();
        }
        let degree = self.rowsums();
        let mut rank = vec![1.0 / n as f64; n];
        let mut next = vec![0.0; n];
        for _ in 0..80 {
            let mut lost = 0.0;
            for i in 0..n {
                if degree[i] == 0.0 {
                    lost += rank[i];
                }
            }
            next.fill((0.15 + 0.85 * lost) / n as f64);
            for i in 0..n {
                if degree[i] == 0.0 {
                    continue;
                }
                let p = 0.85 * rank[i] / degree[i];
                for k in self.offsets[i]..self.offsets[i + 1] {
                    next[self.neighbors[k]] += p * self.weights[k];
                }
            }
            let mut diff = 0.0;
            for i in 0..n {
                diff += (next[i] - rank[i]).abs();
            }
            std::mem::swap(&mut rank, &mut next);
            if diff < 1e-9 {
                break;
            }
        }
        rank
    }
}

#[derive(Default)]
struct Job {
    graph: Graph,
    labels: Vec<usize>,
    rank: Vec<f64>,
}

thread_local! {
    static JOB: RefCell<Option<Job>> = const { RefCell::new(None) };
}

// wasm32 has 32-bit usize. Offsets and neighbor IDs use Uint32Array in JS.
// Each instance is single-use. Buffer addresses are valid until the next
// prepare/run call and must only be read or written between calls.
#[no_mangle]
pub extern "C" fn prepare(n: usize, nnz: usize) -> u32 {
    if n > 100_000 || nnz > 34 * n {
        return 0;
    }
    JOB.with(|slot| {
        *slot.borrow_mut() = Some(Job {
            graph: Graph {
                offsets: vec![0; n + 1],
                neighbors: vec![0; nnz],
                weights: vec![0.0; nnz],
            },
            ..Job::default()
        });
    });
    1
}

#[no_mangle]
pub extern "C" fn buffer(which: u32) -> usize {
    JOB.with(|slot| {
        let mut job = slot.borrow_mut();
        let Some(j) = job.as_mut() else { return 0 };
        match which {
            0 => j.graph.offsets.as_mut_ptr() as usize,
            1 => j.graph.neighbors.as_mut_ptr() as usize,
            2 => j.graph.weights.as_mut_ptr() as usize,
            3 => j.labels.as_mut_ptr() as usize,
            4 => j.rank.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn run(gamma: f64) -> u32 {
    JOB.with(|slot| {
        let mut job = slot.borrow_mut();
        let Some(j) = job.as_mut() else { return 0 };
        if !gamma.is_finite() || gamma <= 0.0 || !j.graph.valid() {
            return 0;
        }
        j.labels = j.graph.best_partition(gamma);
        j.rank = j.graph.pagerank();
        1
    })
}
