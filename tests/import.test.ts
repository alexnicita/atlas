import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { importFiles } from '../src/engine/import.ts'

const csv = (body: string, name = 'Connections.csv') => new File([body], name)
const archive = (entries: Record<string, string>) => {
  const data = zipSync(
    Object.fromEntries(Object.entries(entries).map(([key, text]) => [key, strToU8(text)])),
  )
  return new File([new Uint8Array(data)], 'example.ZIP.zip')
}
const profile = (key: string) => 'https://www.linkedin.com/in/synthetic-' + key
const header = 'First Name,Last Name,URL,Email Address,Company,Position,Connected On'
const connections = [
  '\uFEFFNotes:',
  'Metadata, not a header',
  '',
  header,
  'Test,One,' +
    profile('a') +
    '/?source=omit,hidden@example.invalid,"A, Inc.","Design\nLead",2 Mar 2008',
  'Test,Two,' + profile('b') + ',,B,"Engineer ""II""",2008-02-29',
].join('\n')

const messageHeader =
  'CONVERSATION ID,SENDER PROFILE URL,RECIPIENT PROFILE URLS,DATE,FOLDER,IS MESSAGE DRAFT,IS CONVERSATION DRAFT,CONTENT'
const message = (
  thread: string,
  from: string,
  to: string,
  date = '2008-04-01',
  flags = 'INBOX,No,No',
) => [thread, from, to, date + ' 00:01:34 UTC', flags, '"private,\nmessage test"'].join(',')
const sidecar = (...rows: string[]) => csv([messageHeader, ...rows].join('\n'), 'MESSAGES.CSV')

test('BOM and preamble, quoted multiline cells, safe URL canonicalization and duplicate handling', async () => {
  const result = await importFiles([
    csv(
      [
        connections,
        'Duplicate,One,' + profile('a') + ',,A,Design,',
        'No,Link,,,C,Support,31 Feb 2008',
        'Bad,Link,javascript:alert(0),,C,Support,',
        'Bad,Domain,https://linkedin.com.invalid/in/synthetic-a,,D,Support,',
        ',,,,,,10 Jun 2008',
        '',
      ].join('\n'),
      'cOnNeCtIoNs.CsV',
    ),
  ])
  const { profiles, warnings } = result
  assert.equal(profiles.length, 5)
  assert.deepEqual(profiles[0], {
    id: 0,
    name: 'Test One',
    company: 'A, Inc.',
    role: 'Design\nLead',
    url: profile('a'),
    date: '2008-03-02',
    sent: 0,
    received: 0,
    last: '',
    activity: [],
  })
  assert.equal(profiles[1].date, '2008-02-29')
  assert.equal(profiles[1].role, 'Engineer "II"')
  assert.equal(profiles[2].date, '')
  assert.ok(profiles.slice(2).every((p) => p.url === ''))
  assert.match(warnings.join(' '), /duplicate/)
  assert.doesNotMatch(JSON.stringify(result), /hidden@example|javascript:|source=omit/)
})

test('ZIP filters side files, recognizes subfolders, ignores macOS shadows and uses ISO timestamps', async () => {
  const owner = profile('owner')
  const result = await importFiles([
    archive({
      'nested/CONNECTIONS.csv': connections,
      '__MACOSX/Connections.csv': 'Ignore',
      'Other.csv': 'Unrelated ZIP entry',
      'Messages/Guide_Messages.csv': 'Ignore',
      'data/messages.csv': [
        messageHeader,
        message('t1', owner, profile('a')),
        message('t1', profile('a'), owner, '2008-03-31'),
        message('t1', profile('a'), owner, '2008-04-15', 'ARCHIVE,No,No'),
        message('t2', owner, profile('b')),
      ].join('\n'),
    }),
  ])
  const [one, two] = result.profiles
  assert.deepEqual(result.warnings, [])
  assert.equal(one.sent, 1)
  assert.equal(one.received, 2)
  assert.equal(one.last, '2008-04-15')
  assert.deepEqual(one.activity, [
    ['2008-03', 0, 1],
    ['2008-04', 1, 1],
  ])
  assert.deepEqual(two.activity, [['2008-04', 1, 0]])
  assert.doesNotMatch(JSON.stringify(result), /private|message test|Unrelated|synthetic-owner/)
})

test('omits spam, drafts, unknown URLs, missing endpoints, full group threads and changing participants', async () => {
  const owner = profile('owner'),
    a = profile('a'),
    b = profile('b')
  const result = await importFiles([
    csv(connections),
    sidecar(
      message('t1', a, owner),
      message('t2', owner, b),
      message('t1', owner, a, undefined, 'SPAM,No,No'),
      message('t1', owner, a, undefined, 'INBOX,Yes,No'),
      message('t1', owner, a, undefined, 'INBOX,No,Yes'),
      message('other', owner, profile('unknown')),
      message('blank', '', owner),
      message('blank', b, ''),
      message('group', owner, a),
      message('group', owner, '"' + a + ',' + b + '"'),
      message('changed', a, owner),
      message('changed', owner, b),
    ),
  ])
  assert.deepEqual(
    result.profiles.map((p) => [p.sent, p.received]),
    [
      [0, 1],
      [1, 0],
    ],
  )
})

test('ambiguous and unsupported sidecars leave the connection layer usable', async () => {
  const owner = profile('owner'),
    a = profile('a'),
    b = profile('b')
  for (const messages of [
    sidecar(message('one', owner, a), message('one', a, owner)),
    sidecar(message('one', owner, a), message('two', profile('other'), b)),
    sidecar(message('one', a, owner), message('two', a, b)),
    csv('Not,a,supported,header', 'messages.csv'),
  ]) {
    const { profiles, warnings } = await importFiles([csv(connections), messages])
    assert.ok(profiles.every((p) => !p.sent && !p.received && !p.activity.length))
    assert.match(warnings.join(' '), /connections only/i)
  }
})

test('bad inputs return actionable errors without reflecting file content', async () => {
  await assert.rejects(importFiles([]), /Missing Connections/)
  await assert.rejects(importFiles([csv('invalid')]), /UTF-8/)
  await assert.rejects(importFiles([csv(header)]), /No named connections/)
  await assert.rejects(importFiles([csv('corrupt data', 'bad.zip')]), /Extract it locally/)
  await assert.rejects(
    importFiles([archive({ 'nest/Connections.csv': connections, 'Connections.csv': connections })]),
    /multiple copies/,
  )
  await assert.rejects(importFiles([csv(connections), csv(connections)]), /multiple copies/)
  await assert.rejects(
    importFiles([archive({ 'Connections.csv': 'A'.repeat(1024 * 1024) })]),
    /Extract it locally/,
  )
})

test('retains all 300,000 named profiles and rejects an extra profile without truncation', async () => {
  const record = 'Test,Record\n'
  const full = 'First Name,Last Name\n' + record.repeat(300_000)
  const { profiles } = await importFiles([csv(full)])
  assert.equal(profiles.length, 300_000)
  assert.equal(profiles.at(-1)?.id, 299_999)
  await assert.rejects(importFiles([csv(full + record)]), /300,000 profiles/)
})

test('counts the CSV header toward the 350,000 row limit even when most rows are skipped', async () => {
  const file = 'First Name,Last Name\nTest,Record\n' + 'malformed\n'.repeat(349_998)
  const { profiles, warnings } = await importFiles([csv(file)])
  assert.equal(profiles.length, 1)
  assert.match(warnings.join(' '), /349998 malformed/)
  await assert.rejects(importFiles([csv(file + 'malformed\n')]), /350,000 nonempty rows/)
})

test('rejects oversized inputs before reading file contents', async () => {
  for (const [name, limit] of [
    ['Connections.csv', 96],
    ['messages.csv', 80],
    ['archive.zip', 256],
  ] as const) {
    const file = new File([], name)
    Object.defineProperty(file, 'size', { value: limit * 1024 * 1024 + 1 })
    await assert.rejects(importFiles([file]), new RegExp(limit + ' MiB'))
  }
})

test('a quoted multiline field can cross a parser chunk without splitting a profile', async () => {
  const prefix = header + '\r\nTest,Person,' + profile('chunk') + ',"'
  const padding = 'x'.repeat(2 * 1024 * 1024 - prefix.length - 1)
  const source = prefix + padding + '\r\nend",Studio,Designer,01 Mar 2023\r\n'
  const { profiles, warnings } = await importFiles([csv(source)])
  assert.deepEqual(warnings, [])
  assert.equal(profiles.length, 1)
  assert.equal(profiles[0].company, 'Studio')
  assert.equal(profiles[0].date, '2023-03-01')
})

test('a message row overflow discards partial counts and keeps connections usable', async () => {
  const owner = profile('owner')
  const messages = [
    messageHeader,
    message('t1', owner, profile('a')),
    message('t2', owner, profile('b')),
  ]
  const file = csv(
    messages.join('\n') + '\n' + ',,,,INBOX,No,No,x\n'.repeat(349_998),
    'messages.csv',
  )
  const { profiles, warnings } = await importFiles([csv(connections), file])
  assert.equal(profiles.length, 2)
  assert.ok(profiles.every((p) => p.sent === 0 && p.received === 0))
  assert.match(warnings.join(' '), /messages.csv exceeds 350,000/)
})
