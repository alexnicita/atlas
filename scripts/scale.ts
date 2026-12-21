import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { demoProfiles } from '../src/engine/demo'
import { importFiles } from '../src/engine/import'
import { randomStream } from '../src/engine/layout'
import { overview } from '../src/engine/overview'

const count = 300_000
const seed = 92347
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')

// Build a File in batches to avoid retaining a second array of 300,000 rows.
// All names and employers come from the project's fictional demo.
function connections() {
  const pool = demoProfiles()
  const random = randomStream(seed)
  const chunks: BlobPart[] = [
    'Notes:\r\nSynthetic contacts for the Atlas scale benchmark\r\n\r\n',
    'First Name,Last Name,URL,Email Address,Company,Position,Connected On\r\n',
  ]
  const batch: string[] = []
  for (let id = 0; id < count; id++) {
    const p = pool[Math.floor(random() * pool.length)]
    const [first, last] = p.name.split(' ')
    const [year, month, day] = p.date.split('-')
    const key = id.toString(36).padStart(5, '0')
    const url = 'https://www.linkedin.com/in/atlas-synthetic-' + key
    const email = random() < 0.03 ? key + '@example.invalid' : ''
    // Mix individual employers, regional offices and a few high-frequency names.
    const draw = random()
    const office = draw < 0.08 ? '' : draw < 0.5 ? Math.floor(id / 1000) : key
    const company = office === '' ? p.company : p.company + ', Office ' + office
    const title = random() < 0.25 ? 'Senior ' + p.role : p.role
    const date = day + ' ' + months[Number(month) - 1] + ' ' + year
    batch.push(
      [first, last + ' ' + key, url, email, '"' + company + '"', title, date].join(',') + '\r\n',
    )
    if (batch.length === 4096 || id === count - 1) {
      chunks.push(new Blob([batch.join('')]))
      batch.length = 0
    }
  }
  return new File(chunks, 'Connections.csv')
}

const file = connections()
const start = performance.now()
const { profiles, warnings } = await importFiles([file])
const parsed = performance.now()
const summary = overview(profiles)
const finished = performance.now()
assert.deepEqual(warnings, [])
assert.equal(profiles.length, count)
assert.equal(summary.count, count)
assert.equal(
  summary.years.reduce((sum, [, n]) => sum + n, 0),
  count,
)
assert.equal(summary.twoWay, 0)
assert.ok(Number.isSafeInteger(summary.links) && summary.links > 0)
console.log('Node', process.version, process.platform, process.arch, '· synthetic CSV · seed', seed)
console.log(
  'One run. Times exclude data generation, worker transfer, detailed layout and rendering.',
)
console.table({
  'Profiles imported': summary.count,
  'CSV (MiB)': +(file.size / 2 ** 20).toFixed(2),
  'Import (ms)': Math.round(parsed - start),
  'Overview (ms)': Math.round(finished - parsed),
  'Combined (ms)': Math.round(finished - start),
  'Peak process RSS including generation (MiB)': Math.round(process.resourceUsage().maxRSS / 1024),
  'Employer or whole-title pairs': summary.links,
  'Connected components': summary.components,
  Isolates: summary.isolates,
})
