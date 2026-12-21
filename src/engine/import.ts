import { unzipSync } from 'fflate'
import Papa from 'papaparse'
import type { ImportResult, Monthly, Profile } from '../types'

const MiB = 1024 * 1024
const caps = { connections: 96 * MiB, messages: 80 * MiB }
type Kind = keyof typeof caps
type Inputs = Partial<Record<Kind, Uint8Array>>
const maxProfiles = 300_000
const maxRows = 350_000
class InputError extends Error {}
const pickFiles = 'Select a LinkedIn ZIP or Connections.csv with an optional messages.csv.'
const badZip =
  'This ZIP could not be read safely. Extract it locally and select Connections.csv with an optional messages.csv.'
const csvError =
  'Could not read Connections.csv. Use the original UTF-8 LinkedIn export with first and last name columns.'
const duplicate =
  'Found multiple copies of the same CSV. Select just one Connections.csv and at most one messages.csv.'
const maxSize =
  'The CSV size limit is 96 MiB for connections and 80 MiB for messages. Select a smaller subset or omit messages.csv.'

function fileKind(path: string): Kind | undefined {
  const segments = path.toLowerCase().split(/[\\/]/)
  if (segments.includes('__macosx')) return
  switch (segments.pop()) {
    case 'connections.csv':
      return 'connections'
    case 'messages.csv':
      return 'messages'
  }
}

async function extract(files: File[]): Promise<Inputs> {
  const archives = files.filter((file) => /\.zip$/i.test(file.name))
  const inputs: Inputs = {}
  if (!archives.length) {
    for (const file of files) {
      const kind = fileKind(file.name)
      if (!kind) continue
      if (inputs[kind]) throw new InputError(duplicate)
      if (file.size > caps[kind]) throw new InputError(maxSize)
      inputs[kind] = new Uint8Array(await file.arrayBuffer())
    }
    return inputs
  }
  if (archives.length !== 1 || files.some((f) => fileKind(f.name))) throw new InputError(pickFiles)
  const archive = archives[0]!
  if (archive.size > 256 * MiB)
    throw new InputError(
      'ZIP exceeds 256 MiB. Select Connections.csv directly with an optional messages.csv.',
    )
  const bytes = new Uint8Array(await archive.arrayBuffer())
  let entries = 0
  let problem = badZip
  const declared: Partial<Record<Kind, number>> = {}
  try {
    // Filter central-directory entries BEFORE fflate allocates their output buffers.
    // Never extract to disk or inflate unrelated ZIP members.
    const selected = unzipSync(bytes, {
      filter(file) {
        if (++entries > 4096) throw new Error()
        const kind = fileKind(file.name)
        if (!kind) return false
        if (declared[kind] !== undefined) {
          problem = duplicate
          throw new Error()
        }
        const { size, originalSize, compression } = file
        if (originalSize > caps[kind]) {
          problem = maxSize
          throw new Error()
        }
        if (
          !Number.isSafeInteger(originalSize) ||
          !Number.isSafeInteger(size) ||
          originalSize < 0 ||
          size < 0 ||
          size > caps[kind] + MiB ||
          size > bytes.length ||
          (compression !== 0 && compression !== 8) ||
          (compression === 0 && size !== originalSize) ||
          originalSize > size * 256
        )
          throw new Error()
        declared[kind] = originalSize
        return originalSize > 0
      },
    })
    for (const [path, csv] of Object.entries(selected)) {
      const kind = fileKind(path)
      if (!kind || csv.byteLength !== declared[kind]) throw new Error()
      inputs[kind] = csv
    }
  } catch {
    throw new InputError(problem)
  }
  return inputs
}

function canonicalUrl(raw: string): string {
  if (!raw || raw.length > 2048 || /[\s,;\\]/.test(raw)) return ''
  try {
    const url = new URL(raw)
    if (
      !/^https?:$/.test(url.protocol) ||
      url.username ||
      url.password ||
      url.port ||
      !/^(?:(?:www|[a-z]{2})\.)?linkedin\.com$/i.test(url.hostname)
    )
      return ''
    const slug = /^\/in\/([^/]+)\/?$/i.exec(url.pathname)?.[1]
    if (!slug) return ''
    const handle = decodeURIComponent(slug).normalize('NFC').toLowerCase()
    if (!/^[\p{L}\p{M}\p{N}._-]+$/u.test(handle)) return ''
    return 'https://www.linkedin.com/in/' + encodeURIComponent(handle)
  } catch {
    return ''
  }
}

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
function day(raw: string): string {
  const words = /^(\d{1,2})[- ]([A-Za-z]{3,9})[- ](\d{4})$/.exec(raw)
  if (words) {
    const month = months.indexOf(words[2]!.slice(0, 3).toLowerCase()) + 1
    raw = words[3] + '-' + String(month).padStart(2, '0') + '-' + words[1]!.padStart(2, '0')
  }
  const iso =
    /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d:\d\d(?:\.\d+)?)(?: ?(UTC|Z|[+-]\d\d:?\d\d))?)?$/.exec(raw)
  if (!iso) return ''
  const date = new Date(iso[1] + 'T00:00:00Z')
  if (!Number.isFinite(+date) || !date.toISOString().startsWith(iso[1]!)) return ''
  if (!iso[2]) return iso[1]!
  const utc = new Date(iso[1] + 'T' + iso[2] + (iso[3] && iso[3] !== 'UTC' ? iso[3] : 'Z'))
  return Number.isFinite(+utc) ? utc.toISOString().slice(0, 10) : ''
}

type Get = (key: string) => string
function readRows(bytes: Uint8Array, required: string[], accept: (get: Get) => void) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  let columns: Map<string, number> | undefined
  let width = 0
  let seen = 0
  let malformed = 0
  Papa.parse<string[]>(text, {
    delimiter: ',',
    // Bound the temporary line arrays used by Papa Parse on unquoted exports.
    // Its string streamer carries incomplete records between chunks.
    chunkSize: 2 * MiB,
    skipEmptyLines: 'greedy',
    step({ data, errors }) {
      if (++seen > maxRows)
        throw new InputError(
          'CSV exceeds 350,000 nonempty rows including the header. Select a smaller subset.',
        )
      if (!columns) {
        if (seen > 50) throw new Error('No matching header.')
        const fields = data.map((field) =>
          field
            .trim()
            .toLowerCase()
            .replace(/[_\s]+/g, ' '),
        )
        if (!required.every((name) => fields.includes(name))) return
        columns = new Map(fields.map((name, index) => [name, index]))
        width = fields.length
        return
      }
      if (errors.length || data.length !== width) {
        malformed++
        return
      }
      const indices = columns
      accept((key) => data[indices.get(key) ?? -1]?.trim() ?? '')
    },
  })
  if (!columns) throw new Error('No matching header.')
  return malformed
}

function connections(bytes: Uint8Array, warnings: string[]) {
  const profiles: Profile[] = []
  const urls = new Set<string>()
  let blank = 0,
    duplicates = 0,
    missing = 0,
    undated = 0
  let malformed: number
  try {
    malformed = readRows(bytes, ['first name', 'last name'], (get) => {
      const name = [get('first name'), get('last name')].filter(Boolean).join(' ')
      if (!name || (get('first name') === 'First Name' && get('last name') === 'Last Name')) {
        blank++
        return
      }
      const url = canonicalUrl(get('url') || get('profile url'))
      if (url && urls.has(url)) {
        duplicates++
        return
      }
      if (profiles.length === maxProfiles)
        throw new InputError(
          'More than 300,000 profiles. Select a Connections.csv subset of up to 300,000 profiles.',
        )
      if (url) urls.add(url)
      else missing++
      const date = day(get('connected on'))
      if (!date) undated++
      profiles.push({
        id: profiles.length,
        name,
        url,
        date,
        company: get('company'),
        role: get('position') || get('title'),
        sent: 0,
        received: 0,
        last: '',
        activity: [],
      })
    })
  } catch (e) {
    if (e instanceof InputError) throw e
    throw new Error(csvError)
  }
  if (!profiles.length)
    throw new Error('No named connections found. Select a populated LinkedIn Connections.csv.')
  if (malformed || blank)
    warnings.push('Skipped ' + (malformed + blank) + ' malformed or unnamed connection rows.')
  if (duplicates)
    warnings.push('Kept the first profile for each URL. Ignored ' + duplicates + ' duplicate rows.')
  if (missing)
    warnings.push(missing + ' profiles without a valid URL cannot be matched to messages.')
  if (undated) warnings.push(undated + ' profiles have no valid connection date.')
  return profiles
}

interface Direct {
  thread: string
  from: string
  to: string
  date: string
}

function messages(bytes: Uint8Array, profiles: Profile[], warnings: string[]) {
  const network = new Map(profiles.filter((p) => p.url).map((p) => [p.url, p]))
  const exclude = new Set<string>()
  const candidates: Direct[] = []
  const required = [
    'conversation id',
    'sender profile url',
    'recipient profile urls',
    'date',
    'folder',
    'is message draft',
    'is conversation draft',
  ]
  const malformed = readRows(bytes, required, (get) => {
    const thread = get('conversation id')
    if (!thread) return
    const recipients = get('recipient profile urls')
    // Reject the entire conversation if even one record reveals multiple recipients,
    // including draft and spam rows. No message text or participant names are stored.
    if (/[,;|\r\n]/.test(recipients) || /\s+https?:/i.test(recipients)) {
      exclude.add(thread)
      return
    }
    if (
      !/^(inbox|archive)$/i.test(get('folder')) ||
      !/^(no|false|0)$/i.test(get('is message draft')) ||
      !/^(no|false|0)$/i.test(get('is conversation draft'))
    )
      return
    const from = canonicalUrl(get('sender profile url'))
    const to = canonicalUrl(recipients)
    const date = day(get('date'))
    if (!from || !to || !date || from === to) return
    candidates.push({ thread, from, to, date })
  })
  // A malformed line might be the only sign that a thread involved a third person.
  if (malformed) throw new Error('Invalid message rows.')
  const pairs = new Map<string, string>()
  for (const { thread, from, to } of candidates) {
    const pair = from < to ? from + ' ' + to : to + ' ' + from
    if (pairs.has(thread) && pairs.get(thread) !== pair) exclude.add(thread)
    else pairs.set(thread, pair)
  }
  const records = candidates.filter((m) => !exclude.has(m.thread))
  if (!records.length) {
    warnings.push('No eligible one-to-one messages found. Showing connections only.')
    return
  }
  // A star of observed pairs must have exactly one common endpoint. Never infer
  // ownership from name similarity, message volume, or one repeated conversation.
  const owners = [records[0]!.from, records[0]!.to].filter((url) =>
    records.every((m) => m.from === url || m.to === url),
  )
  const owner = owners[0]
  if (owners.length !== 1 || network.has(owner)) {
    warnings.push(
      'Could not confirm the account owner from multiple direct conversations. Showing connections only.',
    )
    return
  }
  const byPerson = new Map<Profile, Map<string, Monthly>>()
  for (const record of records) {
    const sent = record.from === owner
    const profile = network.get(sent ? record.to : record.from)
    if (!profile) continue
    const activity = byPerson.get(profile) ?? new Map<string, Monthly>()
    byPerson.set(profile, activity)
    const month = record.date.slice(0, 7)
    const counts = activity.get(month) ?? [month, 0, 0]
    counts[sent ? 1 : 2]++
    activity.set(month, counts)
    if (sent) profile.sent++
    else profile.received++
    if (record.date > profile.last) profile.last = record.date
  }
  if (!byPerson.size) warnings.push('No direct messages matched your connections by profile URL.')
  for (const [profile, activity] of byPerson) {
    profile.activity = [...activity.values()].sort(([a], [b]) => a.localeCompare(b))
  }
}

/** Parse only local inputs and return the minimum fields needed for the atlas. */
export async function importFiles(files: File[]): Promise<ImportResult> {
  let inputs: Inputs
  try {
    inputs = await extract(files)
  } catch (error) {
    if (error instanceof InputError) throw error
    throw new Error(
      'Could not read the selected files. Use a ZIP under 256 MiB or select Connections.csv directly.',
    )
  }
  if (!inputs.connections) throw new Error('Missing Connections.csv. ' + pickFiles)
  const warnings: string[] = []
  const profiles = connections(inputs.connections, warnings)
  if (inputs.messages) {
    try {
      messages(inputs.messages, profiles, warnings)
    } catch (error) {
      warnings.push(
        error instanceof InputError
          ? 'messages.csv exceeds 350,000 nonempty rows including the header. Showing connections only.'
          : 'Could not safely read messages.csv. Use the original LinkedIn messages export. Showing connections only.',
      )
    }
  }
  return { profiles, warnings }
}
