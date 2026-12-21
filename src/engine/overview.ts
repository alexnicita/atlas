import type { Profile } from '../types'

type Frequency = [label: string, count: number]
type Kind = 'company' | 'role'

export interface Overview {
  count: number
  links: number
  components: number
  largest: number
  isolates: number
  twoWay: number
  employers: Frequency[]
  roles: Frequency[]
  years: Frequency[]
}

const unknown =
  /^(?:n[./ ]?a\.?|none|null|unknown|not (?:applicable|available|listed|provided|specified|disclosed)|unspecified|private|redacted|undisclosed|unemployed|unlisted|self|self[ -]?employed|freelance|various|other|tbd|confidential|stealth)$/
const genericCompany =
  /\b(?:stealth|confidential|undisclosed|self[ -]?employed|freelance|unemployed|unlisted|redacted|private company)\b|^(?:independent|startup|company|student|consultant)$/

// Keep exact whole fields. Whitespace and Unicode compatibility equivalents
// compare alike, while punctuation, accents and additional words still matter.
export function affiliation(text: string, kind: Kind): string {
  const key = text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
  if (!/[\p{L}\p{N}]/u.test(key) || unknown.test(key)) return ''
  if (kind === 'company' ? genericCompany.test(key) : /^(?:title|position|role)$/.test(key))
    return ''
  return key
}

const monthLengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
function yearOf(date: string): string {
  if (!/^[1-9]\d{3}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/.test(date)) return ''
  const year = date.slice(0, 4)
  if (date.length === 10) {
    const y = Number(year)
    const month = Number(date.slice(5, 7))
    const leap = month === 2 && y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
    if (Number(date.slice(8)) > monthLengths[month - 1] + Number(leap)) return ''
  }
  return year
}

// A negative entry is a root's negated component size. All other entries are
// parents. Union by size and path halving keep updates nearly constant time.
function root(parent: Int32Array, i: number) {
  while (parent[i] >= 0) {
    const above = parent[i]
    if (parent[above] >= 0) parent[i] = parent[above]
    i = parent[i]
  }
  return i
}

function join(parent: Int32Array, i: number, j: number) {
  let a = root(parent, i),
    b = root(parent, j)
  if (a === b) return
  if (parent[a] > parent[b]) {
    const t = a
    a = b
    b = t
  }
  parent[a] += parent[b]
  parent[b] = a
}

function buckets(n: number, kind: Kind) {
  return { first: new Map<string, number>(), counts: new Uint32Array(n), kind }
}

function record(group: ReturnType<typeof buckets>, text: string, i: number, parent: Int32Array) {
  const key = affiliation(text, group.kind)
  if (!key) return -1
  const index = group.first.get(key)
  if (index === undefined) {
    group.first.set(key, i)
    group.counts[i] = 1
    return i
  }
  join(parent, i, index)
  group.counts[index]++
  return index
}

// A stable, bounded leaderboard avoids sorting every distinct label.
function top(group: ReturnType<typeof buckets>, profiles: Profile[]): Frequency[] {
  const best: Frequency[] = []
  for (const head of group.first.values()) {
    const count = group.counts[head]
    if (best.length === 20 && count <= best[19][1]) continue
    let pos = best.length
    while (pos > 0 && count > best[pos - 1][1]) pos--
    best.splice(pos, 0, [profiles[head][group.kind].trim(), count])
    if (best.length > 20) best.pop()
  }
  return best
}

/** Count the union of employer and whole-title cliques without storing pairs.
 * This is a distinct graph from the sampled title-similarity model. */
export function overview(profiles: Profile[]): Overview {
  const count = profiles.length
  const parent = new Int32Array(count).fill(-1)
  const companies = buckets(count, 'company'),
    roles = buckets(count, 'role')
  const intersections = new Map<number, number>()
  const dates = new Map<string, number>()
  let links = 0,
    twoWay = 0
  for (let i = 0; i < count; i++) {
    const p = profiles[i]
    const company = record(companies, p.company, i, parent)
    const role = record(roles, p.role, i, parent)
    // Each previously observed member of either clique contributes one edge.
    if (company >= 0) links += companies.counts[company] - 1
    if (role >= 0) links += roles.counts[role] - 1
    if (company >= 0 && role >= 0) {
      // Pair of first-row indices, exact up to the supported input limit.
      // A number (not a 32-bit integer) also keeps dense pair counts exact.
      const key = company * count + role
      const shared = intersections.get(key) ?? 0
      links -= shared
      intersections.set(key, shared + 1)
    }
    if (p.sent > 0 && p.received > 0) twoWay++
    const year = yearOf(p.date)
    if (year) dates.set(year, (dates.get(year) ?? 0) + 1)
  }
  let components = 0,
    largest = 0,
    isolates = 0
  for (const value of parent) {
    if (value >= 0) continue
    components++
    if (value === -1) isolates++
    largest = Math.max(largest, -value)
  }
  return {
    count,
    links,
    components,
    largest,
    isolates,
    twoWay,
    employers: top(companies, profiles),
    roles: top(roles, profiles),
    years: Array.from(dates).sort(([a], [b]) => Number(a) - Number(b)),
  }
}
