import assert from 'node:assert/strict'
import test from 'node:test'
import { affiliation, overview } from '../src/engine/overview'
import type { Profile } from '../src/types'

function person(company = '', role = '', date = '', sent = 0, received = 0): Profile {
  return {
    id: 0,
    name: 'Fixture',
    company,
    role,
    date,
    sent,
    received,
    last: '',
    url: '',
    activity: [],
  }
}

test('empty and isolated profiles remain represented, including profiles with no affiliations', () => {
  assert.deepEqual(overview([]), {
    count: 0,
    links: 0,
    components: 0,
    largest: 0,
    isolates: 0,
    twoWay: 0,
    employers: [],
    roles: [],
    years: [],
  })
  const single = overview([person()])
  assert.equal(single.largest, 1)
  assert.equal(single.components, 1)
  assert.equal(single.isolates, 1)
  assert.equal(single.links, 0)
})

test('overlapping cliques contribute each pair once and transitive joins preserve components', () => {
  const data = [
    person('Frost Press', 'Curator', '2024-02-29', 2, 1),
    person(' frost   PRESS ', 'curator', '2023', 1),
    person('Frost Press', 'Copy editor', '2023-08', 2, 1),
    person('Lamp Studio', 'copy editor', '2023-02-29'),
    person('Lamp Studio', 'Driver', '2024-13'),
    person('Solo', 'Studio driver', 'unknown'),
    person('', '', '2024-02-01', 0, 5),
  ]
  assert.deepEqual(overview(data), {
    count: 7,
    links: 5,
    components: 3,
    largest: 5,
    isolates: 2,
    twoWay: 2,
    employers: [
      ['Frost Press', 3],
      ['Lamp Studio', 2],
      ['Solo', 1],
    ],
    roles: [
      ['Curator', 2],
      ['Copy editor', 2],
      ['Driver', 1],
      ['Studio driver', 1],
    ],
    years: [
      ['2023', 2],
      ['2024', 2],
    ],
  })
})

test('canonical keys ignore placeholders but preserve meaningful whole field differences', () => {
  assert.equal(affiliation('Ｆoo   BAR ', 'company'), 'foo bar')
  assert.equal(affiliation('STEALTH Company', 'company'), '')
  assert.equal(affiliation('Independent', 'company'), '')
  assert.equal(affiliation('Consultant', 'role'), 'consultant')
  assert.equal(affiliation('C++ developer', 'role'), 'c++ developer')
  assert.notEqual(affiliation('école', 'company'), affiliation('ecole', 'company'))
  const data = ['N/A', 'NONE', 'Not provided', '...', 'Confidential', 'Self-employed', ''].flatMap(
    (text) => [person(text, text), person(text, text)],
  )
  const net = overview(data)
  assert.equal(net.isolates, data.length)
  assert.deepEqual(net.employers, [])
  assert.deepEqual(net.roles, [])
})

test('bounded rankings preserve stable ties and include late leaders', () => {
  const data = Array.from({ length: 80 }, (_, i) => person('Firm ' + i, 'Role ' + i))
  for (let i = 0; i < 5; i++) data.push(person('Firm 79', 'Role 77'))
  const result = overview(data)
  assert.equal(result.employers.length, 20)
  assert.equal(result.roles.length, 20)
  assert.deepEqual(result.employers[0], ['Firm 79', 6])
  assert.deepEqual(result.employers[19], ['Firm 18', 1])
  assert.deepEqual(result.roles[0], ['Role 77', 6])
  assert.deepEqual(result.roles[19], ['Role 18', 1])
  assert.equal(result.largest, 7)
  assert.equal(result.links, 20)
})

test('implicit counts agree with explicit pair enumeration on small mixed networks', () => {
  for (let n = 1; n < 87; n += 7) {
    const profiles = Array.from({ length: n }, (_, i) =>
      person(i % 7 ? 'Org ' + (i % 8) : '', i % 3 ? 'Work ' + (i % 10) : ''),
    )
    const groups = profiles.map((_, i) => i)
    let pairs = 0
    profiles.forEach((a, i) => {
      for (let j = 0; j < i; j++) {
        const b = profiles[j]
        if (!(a.company && a.company === b.company) && !(a.role && a.role === b.role)) continue
        pairs++
        const target = groups[j]
        const old = groups[i]
        for (let k = 0; k < n; k++) if (groups[k] === old) groups[k] = target
      }
    })
    const sizes = [...new Set(groups)].map((id) => groups.filter((x) => x === id).length)
    const net = overview(profiles)
    assert.equal(net.links, pairs)
    assert.equal(net.largest, Math.max(...sizes))
    assert.equal(net.isolates, sizes.filter((s) => s === 1).length)
    assert.equal(net.components, sizes.length)
  }
})

test('300,000 rows in two identical cliques use the exact pair count beyond 32 bits', () => {
  const n = 300_000
  const profiles = Array<Profile>(n).fill(person('Common employer', 'Common title', '2020', 1, 1))
  const net = overview(profiles)
  assert.equal(net.links, (n * (n - 1)) / 2)
  assert.equal(net.components, 1)
  assert.equal(net.largest, n)
  assert.equal(net.isolates, 0)
  assert.equal(net.twoWay, n)
  assert.deepEqual(net.years, [['2020', n]])
})
