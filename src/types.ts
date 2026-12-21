export type Monthly = [month: string, sent: number, received: number]
export interface Profile {
  id: number
  name: string
  company: string
  role: string
  url: string
  date: string
  sent: number
  received: number
  last: string
  activity: Monthly[]
}
export interface Person extends Profile {
  c: number
  rank: number
  bridge: number
}
export type Edge = [from: number, to: number, weight: number, reason: string]
export interface Community {
  id: number
  name: string
  color: string
  terms: string[]
}
export type Mode = 'similarity' | 'companies' | 'messages'
export type XYZ = [number, number, number]
export type Layout = Record<Mode, (XYZ | null)[]>
export interface Network {
  nodes: Person[]
  groups: Community[]
  edges: Edge[]
  layout: Layout
  meta: {
    modularity: number
    isolates: number
    components: number
    largest: number
    engine?: 'wasm' | 'js'
  }
}
export interface ImportResult {
  profiles: Profile[]
  warnings: string[]
}
