import { catalog, mapLimit, type Query } from './catalog'
import { overview, type Overview } from './overview'
import { analyze } from './analyze'
import { importFiles } from './import'
import { demoProfiles } from './demo'
import type { ImportResult, Network, Profile } from '../types'

export type Request =
  | { kind: 'files'; files: File[] }
  | { kind: 'demo' }
  | { kind: 'slice'; profiles: Profile[] }
  | { kind: 'recluster'; profiles: Profile[]; resolution: number }
export type Result =
  | { network: Network; warnings: string[] }
  | { stats: Overview; warnings: string[] }
  | { error: string }
  | { progress: string }

const send = (result: Result) => self.postMessage(result)
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  let input: ImportResult
  try {
    if (data.kind === 'files') input = await importFiles(data.files)
    else input = { profiles: data.kind === 'demo' ? demoProfiles() : data.profiles, warnings: [] }
  } catch (e) {
    // The parser only propagates curated error strings, never source rows.
    send({ error: e instanceof Error ? e.message : 'Could not read the selected files.' })
    return
  }
  if (input.profiles.length > mapLimit) {
    send({ progress: 'Indexing affiliations across the full export…' })
    try {
      const stats = overview(input.profiles)
      const query = catalog(input.profiles)
      self.onmessage = ({ data }: MessageEvent<Query>) => {
        try {
          self.postMessage(query(data))
        } catch {
          self.postMessage({ seq: data.seq, kind: 'error' })
        }
      }
      send({ stats, warnings: input.warnings })
    } catch {
      send({
        error: 'Unable to index this export. Try a smaller file or a device with more memory.',
      })
    }
    return
  }
  send({ progress: 'Finding communities and arranging the map…' })
  try {
    const network = analyze(input.profiles, data.kind === 'recluster' ? data.resolution : 1)
    send({ network, warnings: input.warnings })
  } catch {
    send({ error: 'This network could not be modeled. Try a smaller Connections.csv file.' })
  }
}
