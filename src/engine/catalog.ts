import { affiliation, type Overview } from './overview'
import type { Profile } from '../types'

export const mapLimit = 15_000
export const pageSize = 32
export type Scope = { company: string; role: string; year: string; term: string }
export const blank: Scope = { company: '', role: '', year: '', term: '' }
export type Query = { kind: 'list' | 'slice'; seq: number; scope: Scope; offset: number }
export type Response =
  | {
      seq: number
      kind: 'list'
      total: number
      rows: Pick<Profile, 'name' | 'date' | 'role' | 'company' | 'id'>[]
    }
  | { seq: number; kind: 'slice'; profiles: Profile[] }
  | { seq: number; kind: 'error' }
export type Catalog = { worker: Worker; stats: Overview; warnings: string[] }
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()

// Keep one active selection in the worker. Paging or opening another slice
// does not normalize or rescan the entire import.
export function catalog(profiles: Profile[]) {
  let previous: string | undefined
  let matches = profiles
  const text = new Array<string>(profiles.length)
  return function query({ seq, scope, kind, offset }: Query): Response {
    const key = JSON.stringify(scope)
    if (key !== previous) {
      const terms = fold(scope.term).split(/\s+/).filter(Boolean)
      const firm = affiliation(scope.company, 'company'),
        role = affiliation(scope.role, 'role')
      matches = Object.values(scope).some(Boolean)
        ? profiles.filter((p, i) => {
            if (scope.year && !p.date.startsWith(scope.year)) return false
            if (firm && affiliation(p.company, 'company') !== firm) return false
            if (role && affiliation(p.role, 'role') !== role) return false
            if (!terms.length) return true
            const fields = (text[i] ??= fold([p.name, p.company, p.role].join(' ')))
            return terms.every((t) => fields.includes(t))
          })
        : profiles
      previous = key
    }
    const start = Math.max(0, Math.trunc(offset))
    if (kind === 'slice') {
      const subset = matches.slice(start, start + mapLimit)
      if (!subset.length) return { kind: 'error', seq }
      return { kind, seq, profiles: subset.map((p, id) => ({ ...p, id })) }
    }
    const rows = matches
      .slice(start, start + pageSize)
      .map(({ name, date, role, company, id }) => ({ name, date, role, company, id }))
    return { kind, seq, total: matches.length, rows }
  }
}
