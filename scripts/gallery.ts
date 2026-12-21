import { writeFile } from 'node:fs/promises'
import { analyze } from '../src/engine/analyze'
import { demoProfiles } from '../src/engine/demo'
import { defaults, shortestPath, sliceNetwork } from '../src/engine/explore'
import type { Person } from '../src/types'

// Editorial views of the built-in demo. Never read an archive or a saved session.
const network = analyze(demoProfiles())
const { nodes, edges, groups, layout } = network
const round = Math.round
const fmt = (n: number) => n.toLocaleString('en-US')
const ink = '#080e18'
const white = '#f5f8ff'
const secondary = '#c8d5e6'
const mint = '#74efd5'
const iris = '#a4afff'
const gold = '#ffce7d'
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const type = (
  x: number,
  y: number,
  s: string,
  size: number,
  color = white,
  anchor = 'start',
  weight = 400,
  spacing = 0,
) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" letter-spacing="${spacing}">${escape(s)}</text>`
const dot = (x: number, y: number, r: number, color: string, extra = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${extra}/>`
const line = (d: string, color: string, width: number, opacity = 1) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-opacity="${opacity}"/>`

function glow(id: string, x: number, y: number, r: number, color: string, alpha = 0.2) {
  return (
    `<defs><radialGradient id="${id}"><stop stop-color="${color}" stop-opacity="${alpha}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>` +
    dot(x, y, r, `url(#${id})`)
  )
}
function card(name: string, title: string, subtitle: string, description: string, body: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500" role="img" aria-labelledby="title desc">
<title id="title">${escape(title)} · Synthetic demo</title>
<desc id="desc">${escape(subtitle)}. ${escape(description)}</desc>
<rect width="800" height="500" fill="${ink}"/>
<g font-family="Arial,sans-serif">
${type(32, 55, title, 34, white, 'start', 700, -1)}
${type(768, 52, 'SYNTHETIC DEMO', 15, mint, 'end', 700, 2)}
${type(32, 88, subtitle, 21, secondary)}
${body}
</g>
</svg>
`
  return writeFile(new URL(`../docs/${name}.svg`, import.meta.url), svg)
}

// The two similarity views share the app's exact 2D projection. Batch lines and
// points into paths to keep all edges and make the README lightweight.
function similarityMap(path = false) {
  const coords = layout.similarity.map((p) => {
    if (!p) throw new Error('Expected a complete demo layout')
    const x = round(path ? 400 + p[0] * 0.69 : 267 + p[0] * 0.455)
    const y = round(path ? 248 + p[1] * 0.34 : 290 + p[1] * 0.525)
    return { x, y, xy: `${x} ${y}` }
  })
  const links = groups.map(() => '')
  const bridges = groups.map(() => '')
  for (const [a, b] of edges) {
    const id = nodes[a].c
    const bucket = nodes[b].c === id ? links : bridges
    bucket[id] += `M${coords[a].xy} ${coords[b].xy}`
  }
  let haze = '',
    wires = '',
    points = '',
    key = ''
  for (const { id, color, name } of groups) {
    const members = nodes.filter((n) => n.c === id)
    const x = round(members.reduce((s, n) => s + coords[n.id].x, 0) / members.length)
    const y = round(members.reduce((s, n) => s + coords[n.id].y, 0) / members.length)
    haze += glow('c' + id, x, y, 90, color)
    wires += line(bridges[id], '#bfd4ff', 0.85, 0.11) + line(links[id], color, 1, 0.38)
    const sizes = [3.7, 5.6, 7.8]
    const marks = sizes.map(() => '')
    for (const n of members) marks[n.rank < 50 ? 0 : n.rank < 90 ? 1 : 2] += `M${coords[n.id].xy}h0`
    marks.forEach((d, i) => {
      if (d) points += line(d, ink, sizes[i] + 1.5) + line(d, color, sizes[i])
    })
    const row = 139 + 34.5 * id
    key +=
      dot(548, row - 7, 6, color) +
      type(565, row, name, 21, secondary) +
      type(768, row, String(members.length), 21, color, 'end', 700)
  }
  const chart = `<g opacity="${path ? 0.39 : 1}">${haze}${wires}<g stroke-linecap="round">${points}</g></g>`
  return { chart, coords, key }
}

function similarity() {
  const { chart, key } = similarityMap()
  return card(
    'similarity',
    'Profile similarity',
    `${nodes.length} profiles · ${groups.length} communities · ${fmt(edges.length)} modeled links`,
    'Each dot is a profile, sized by PageRank percentile. Edges indicate a shared employer or similar title. The list gives community sizes.',
    chart + line('M520 118V467', '#233248', 1) + key,
  )
}

function employers() {
  const visible = sliceNetwork(network, 'companies', defaults)
  const firms = new Map<string, Person[]>()
  for (const id of visible.ids) {
    const p = nodes[id]
    if (!firms.has(p.company)) firms.set(p.company, [])
    firms.get(p.company)!.push(p)
  }
  // Repack the eight largest firms into circular small multiples. Each person
  // and each edge in these diagrams is an actual node or employer match.
  const largest = [...firms.values()].sort((a, b) => b.length - a.length).slice(0, 8)
  let body = ''
  largest.forEach((team, i) => {
    const x = 121 + 186 * (i % 4),
      y = 185 + 187 * Math.floor(i / 4)
    const color = groups[team[0].c].color
    const r = round(14 * Math.sqrt(team.length))
    const places = new Map<number, string>()
    let dots = ''
    team.forEach((person, j) => {
      const angle = (2 * Math.PI * j) / team.length - Math.PI / 2
      const px = round(x + r * Math.cos(angle)),
        py = round(y + r * Math.sin(angle))
      places.set(person.id, `${px} ${py}`)
      dots += dot(px, py, 5.6, groups[person.c].color, `stroke="${ink}" stroke-width="1.7"`)
    })
    let chords = ''
    for (const [a, b] of visible.edges)
      if (places.has(a) && places.has(b)) chords += `M${places.get(a)} ${places.get(b)}`
    body += glow('e' + i, x, y, r + 22, color, 0.34) + line(chords, color, 1.05, 0.48) + dots
    body += dot(x, y, 23, ink) + type(x, y + 9, String(team.length), 26, white, 'middle', 700)
    body += type(x, y + 91, team[0].company, 20, secondary, 'middle', 600, -0.4)
  })
  const total = largest.reduce((sum, team) => sum + team.length, 0)
  return card(
    'employers',
    'Shared employers',
    `${total} profiles across the top ${largest.length} of ${firms.size} employers`,
    'One dot per profile. Each circle shows contacts who list the same employer. Numbers are counts of those contacts.',
    body,
  )
}

function messages() {
  const dm = sliceNetwork(network, 'messages', defaults)
  const counts = [
    dm.twoWay,
    dm.ids.filter((id) => !nodes[id].received).length,
    dm.ids.filter((id) => !nodes[id].sent).length,
  ]
  const colors = [gold, mint, iris]
  const months = new Map<string, [number, number]>()
  const cx = 208,
    cy = 290
  let rings = glow('core', cx, cy, 177, iris, 0.17),
    links = '',
    dots = '',
    legend = ''
  for (const r of [57, 113, 170])
    rings += dot(cx, cy, r, 'none', 'stroke="#324057" stroke-dasharray="3 6"')
  for (const id of dm.ids) {
    const n = nodes[id]
    for (const [month, s, r] of n.activity) {
      const totals = months.get(month) ?? [0, 0]
      months.set(month, [totals[0] + s, totals[1] + r])
    }
    const p = layout.messages[id]!
    const x = round(cx + p[0] * 0.34),
      y = round(cy + (p[1] * 170) / 320)
    const color = colors[n.sent && n.received ? 0 : n.sent ? 1 : 2]
    const r = round(3.2 + Math.log1p(n.sent + n.received) * 0.95)
    links += `M${cx} ${cy} ${x} ${y}`
    dots += dot(x, y, r, color, 'stroke="#111c29" stroke-width="1.5"')
  }
  const labels = ['Two-way', 'Sent only', 'Received only']
  labels.forEach((s, i) => {
    const y = 149 + 39 * i
    legend +=
      dot(423, y - 7, 6, colors[i]) +
      type(441, y, s, 22, secondary) +
      type(768, y, String(counts[i]), 23, colors[i], 'end', 700)
  })
  const data = [...months.keys()].sort()
  const first = data[0],
    last = data[data.length - 1]
  const max = Math.max(...[...months.values()].flat())
  // Preserve quiet months in the mirrored monthly volume chart.
  const monthIndex = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5)) - 1
  const step = 350 / (monthIndex(last) - monthIndex(first) + 1)
  let bars = ''
  for (const date of data) {
    const values = months.get(date)!
    const x = round(418 + (monthIndex(date) - monthIndex(first)) * step)
    bars += line(`M${x} 357v-${round((66 * values[0]) / max)}`, mint, 3.5)
    bars += line(`M${x} 361v${round((66 * values[1]) / max)}`, iris, 3.5)
  }
  const body =
    rings +
    line(links, '#b8dafa', 0.8, 0.18) +
    dots +
    dot(cx, cy, 9, white) +
    legend +
    line('M416 252H768', '#29394d', 1) +
    type(416, 286, fmt(dm.ids.reduce((sum, id) => sum + nodes[id].sent, 0)) + ' sent', 20, mint) +
    type(
      768,
      286,
      fmt(dm.ids.reduce((sum, id) => sum + nodes[id].received, 0)) + ' received',
      20,
      iris,
      'end',
    ) +
    bars +
    type(416, 461, first.slice(0, 4), 19, secondary) +
    type(592, 461, 'Monthly volume', 19, secondary, 'middle') +
    type(768, 461, last.slice(0, 4), 19, secondary, 'end')
  return card(
    'messages',
    'Message activity',
    `${fmt(dm.messages)} direct messages with ${dm.ids.length} contacts`,
    'The white dot represents the account. Contacts with more messages appear closer. Gold shows conversations in both directions. Monthly sent volume rises above the baseline and received volume falls below.',
    body,
  )
}

function trace() {
  const { chart, coords } = similarityMap(true)
  const path = shortestPath(nodes.length, edges, 327, 189)
  if (path.length !== 4) throw new Error('Update gallery annotations to match the demo path')
  const polyline = 'M' + path.map((i) => coords[i].xy).join(' ')
  let body = chart + line(polyline, ink, 11) + line(polyline, white, 4)
  for (const [i, id] of path.entries()) {
    const { x, y } = coords[id]
    const n = nodes[id],
      color = groups[n.c].color
    const width = round(n.name.length * 11 + 28)
    const tx = i === 1 ? x - width / 2 - 22 : i === 2 ? x + width / 2 + 22 : x
    const ty = i === 1 || i === 2 ? y - 9 : y + 38
    body +=
      dot(x, y, 16, color, 'opacity=".24"') +
      dot(x, y, 10, color, `stroke="${ink}" stroke-width="3"`) +
      dot(x, y, 3.5, white)
    body += `<rect x="${tx - width / 2}" y="${ty - 18}" width="${width}" height="36" rx="9" fill="#101a2b" stroke="${color}"/>`
    body += type(tx, ty + 7, n.name, 20, white, 'middle', 700)
    if (i === 0) continue
    const prev = nodes[path[i - 1]]
    const firm = n.company === prev.company
    if (!firm && n.role !== prev.role) throw new Error('The trace needs an exact shared title')
    const center = 151 + (i - 1) * 249
    body += type(
      center,
      423,
      `0${i}  ${firm ? 'EMPLOYER' : 'JOB TITLE'}`,
      15,
      mint,
      'middle',
      700,
      1.5,
    )
    body += type(center, 457, firm ? n.company : n.role, 21, white, 'middle', 600, -0.3)
  }
  return card(
    'path',
    'Weighted shortest path',
    'Three profile matches connect these contacts in the model',
    'Each step joins profiles with the same title or employer. It does not establish that these people know one another.',
    body,
  )
}

await Promise.all([similarity(), employers(), messages(), trace()])
