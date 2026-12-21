// Static, self-contained README examples drawn from the same fictional
// dataset and measures as the app's Patterns views.
import { writeFile } from 'node:fs/promises'
import { arc, chord, interpolateRgbBasis, ribbon, scaleSequentialSqrt } from 'd3'
import type { Chord, ChordGroup, ChordSubgroup } from 'd3'
import { analyze } from '../src/engine/analyze'
import { demoProfiles } from '../src/engine/demo'

const { nodes, groups, edges } = analyze(demoProfiles())
const white = '#f5f8ff',
  soft = '#c8d5e6',
  muted = '#a6b9d2',
  mint = '#74efd5'
const fmt = (n: number) => n.toLocaleString('en-US')
const num = (id: number) => String(id + 1).padStart(2, '0')
const escapeXML = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const round = (n: number) => Math.round(n * 10) / 10
function text(
  x: number,
  y: number,
  value: string | number,
  size = 20,
  color = soft,
  anchor = 'start',
  weight = 400,
  tracking = 0,
) {
  return `<text x="${round(x)}" y="${round(y)}" font-size="${size}" fill="${color}" text-anchor="${anchor}" font-weight="${weight}" letter-spacing="${tracking}">${escapeXML(String(value))}</text>`
}
function rect(x: number, y: number, w: number, h: number, fill: string, r = 0) {
  return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${fill}" rx="${r}"/>`
}
async function card(
  name: string,
  title: string,
  caption: string,
  description: string,
  art: string[],
) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500" role="img" aria-labelledby="title desc">
<title id="title">${escapeXML(title)} · Atlas synthetic demo</title>
<desc id="desc">${escapeXML(caption + ' ' + description)}</desc>
<rect width="800" height="500" fill="#080e18"/>
<g font-family="Arial,sans-serif">
${text(32, 55, title, 34, white, 'start', 700, -1)}
${text(768, 52, 'SYNTHETIC DEMO', 15, mint, 'end', 700, 2)}
${text(32, 88, caption, 21)}
${art.join('\n')}
</g>
</svg>
`
  if (/NaN|Infinity|undefined/.test(svg)) throw new Error('Invalid demo artwork')
  await writeFile(new URL('../docs/' + name + '.svg', import.meta.url), svg)
}

// Cross-group similarities count once in each group and once per ribbon.
const matrix = groups.map(() => groups.map(() => 0))
let total = 0
for (const [i, j] of edges) {
  const a = nodes[i].c,
    b = nodes[j].c
  if (a === b) continue
  matrix[a][b]++
  matrix[b][a]++
  total++
}
const ranked = groups
  .map((g) => ({ ...g, links: matrix[g.id].reduce((a, b) => a + b, 0) }))
  .sort((a, b) => b.links - a.links)
const peak = Math.max(...matrix.flat())
const ramp = interpolateRgbBasis(['#1e354d', '#285579', '#268488', '#51c9b5', '#8bf4d8'])

async function drawChord() {
  const queue = ranked.slice(),
    ring: typeof ranked = []
  while (queue.length) {
    ring.push(queue.shift()!)
    if (queue.length) ring.push(queue.pop()!)
  }
  const chords = chord()
    .padAngle(0.032)
    .sortSubgroups((a, b) => b - a)(ring.map((a) => ring.map((b) => matrix[a.id][b.id])))
  const outer = arc<ChordGroup>().innerRadius(140).outerRadius(155).cornerRadius(2)
  const band = ribbon<Chord, ChordSubgroup>().radius(136).padAngle(0.001)
  const point = (d: ChordSubgroup | ChordGroup, r: number) => {
    const angle = (d.startAngle + d.endAngle) * 0.5
    return [round(r * Math.sin(angle)), round(-r * Math.cos(angle))]
  }
  const art = ['<g transform="translate(216,292)">', '<defs>']
  for (const [i, { source, target }] of chords.entries()) {
    const [x1, y1] = point(source, 136),
      [x2, y2] = point(target, 136)
    art.push(
      `<linearGradient id="c${i}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop stop-color="${ring[source.index].color}"/><stop offset="1" stop-color="${ring[target.index].color}"/></linearGradient>`,
    )
  }
  art.push('</defs>')
  for (const [i, d] of chords.entries()) {
    const a = ring[d.source.index],
      b = ring[d.target.index]
    art.push(
      `<path d="${band(d)}" fill="url(#c${i})" opacity="${d.source.value === peak ? 0.96 : 0.56}"><title>${escapeXML(a.name)} ↔ ${escapeXML(b.name)} · ${d.source.value} links</title></path>`,
    )
  }
  for (const group of chords.groups) {
    const [x, y] = point(group, 174),
      g = ring[group.index]
    art.push(
      `<path d="${outer(group)}" fill="${g.color}"/>`,
      text(x, y + 7, num(g.id), 20, g.color, 'middle', 700),
    )
  }
  art.push(
    '</g>',
    text(433, 136, 'COMMUNITY', 16, muted, 'start', 700, 1.5),
    text(768, 136, 'LINKS', 16, muted, 'end', 700, 1.5),
  )
  for (const [i, g] of ranked.entries()) {
    const y = 171 + i * 32
    art.push(
      text(433, y, num(g.id), 20, g.color, 'start', 700),
      text(472, y, g.name, 20, white),
      rect(621, y - 11, 86, 8, '#1b2a3b', 4),
      rect(621, y - 11, (86 * g.links) / ranked[0].links, 8, g.color, 4),
      text(768, y, g.links, 20, white, 'end', 700),
    )
  }
  await card(
    'chord',
    'Community overlap',
    `${fmt(total)} of ${fmt(edges.length)} modeled links cross community boundaries.`,
    'Ribbon widths show the number of links between groups. The list counts each link at both ends.',
    art,
  )
}

async function drawMatrix() {
  const pair = ranked.find((a) => matrix[a.id].includes(peak))!
  const other = groups[matrix[pair.id].indexOf(peak)]
  const fill = scaleSequentialSqrt(ramp).domain([0, peak])
  const art = [text(32, 138, 'COMMUNITY', 16, muted, 'start', 700, 1.5)]
  const dx = 560 / ranked.length,
    dy = 320 / ranked.length
  for (const [i, g] of ranked.entries()) {
    const y = 150 + dy * i
    art.push(
      text(32, y + dy / 2 + 5, num(g.id), 19, g.color, 'start', 700),
      text(67, y + dy / 2 + 5, g.name, 19, white),
      text(210 + dx * (i + 0.5), 138, num(g.id), 20, g.color, 'middle', 700),
    )
    for (const [j, h] of ranked.entries()) {
      const x = 210 + dx * j,
        value = matrix[g.id][h.id]
      const bg = i === j ? '#0e1928' : value ? fill(value) : '#142333'
      const labelColor = i === j || !value ? '#7f97af' : value / peak > 0.32 ? '#061d28' : white
      art.push(
        rect(x, y, dx - 3, dy - 3, bg, 4),
        text(
          x + (dx - 3) / 2,
          y + dy / 2 + 5,
          i === j ? '–' : value,
          19,
          labelColor,
          'middle',
          600,
        ),
      )
    }
  }
  await card(
    'matrix',
    'Group mixing',
    `${pair.name} and ${other.name} share the most modeled links (${peak}).`,
    'Each square counts links between the two groups. Both halves mirror one another. Dashes hide within-group links.',
    art,
  )
}

async function drawRoles() {
  const x = (rank: number) => round(105 + 6.42 * rank)
  const y = (score: number) => round(407 - 279 * score)
  const art: string[] = []
  const high = nodes.reduce((a, b) => (a.bridge > b.bridge ? a : b))
  const color = groups[high.c].color
  const threshold = 0.5
  const count = nodes.filter((n) => n.bridge >= threshold).length
  // Both axes retain the full domain of the application's selection tool.
  art.push(rect(x(0), y(1), x(100) - x(0), y(threshold) - y(1), '#0e1a2b'))
  for (let i = 0; i <= 5; i++) {
    art.push(
      `<path d="M105 ${y(i / 5)}H747 M${x(i * 20)} 128V407" stroke="#27394f" stroke-width="1.5"/>`,
      text(90, y(i / 5) + 6, (i / 5).toFixed(1), 19, muted, 'end'),
      text(x(i * 20), 437, i * 20, 19, muted, 'middle'),
    )
  }
  art.push(
    `<path d="M105 ${y(threshold)}H747" stroke="#79b7bc" stroke-width="1.5" stroke-dasharray="8 6"/>`,
    text(731, y(threshold) - 11, `${count} profiles at 0.5 or above`, 19, mint, 'end', 600),
    '<g transform="translate(43,267) rotate(-90)">',
    text(0, 0, 'Participation', 21, soft, 'middle', 600),
    '</g>',
    text(426, 472, 'PageRank percentile', 21, soft, 'middle', 600),
  )
  for (const g of groups) {
    const marks = nodes
      .filter((n) => n.c === g.id)
      .map((n) => `M${x(n.rank)} ${y(n.bridge)}h0`)
      .join('')
    art.push(
      `<path d="${marks}" fill="none" stroke="${g.color}" stroke-width="9.5" stroke-linecap="round" opacity=".91"/>`,
    )
  }
  const hx = x(high.rank),
    hy = y(high.bridge)
  art.push(
    `<circle cx="${hx}" cy="${hy}" r="10" fill="none" stroke="${color}" stroke-width="2"/>`,
    `<path d="M${hx + 8} ${hy - 8}l24 -29h20" stroke="${color}" stroke-width="1.8" fill="none"/>`,
    text(
      hx + 65,
      hy - 31,
      `Peak participation  ${high.bridge.toFixed(2)}`,
      19,
      white,
      'start',
      600,
    ),
  )
  await card(
    'roles',
    'Centrality and participation',
    `${fmt(nodes.length)} profiles colored by community. Higher scores span more groups.`,
    'Horizontal position shows PageRank percentile. Vertical position shows how evenly each profile’s modeled link weights spread across groups.',
    art,
  )
}

async function drawCohorts() {
  const month = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1
  const dates = nodes.flatMap((n) =>
    n.activity.filter(([, s, r]) => s + r > 0).map(([date]) => month(date)),
  )
  const start = Math.min(...dates),
    end = Math.max(...dates)
  const years = [...new Set(nodes.map((n) => n.date.slice(0, 4)))].sort().reverse()
  const windows = [
    [0, 0],
    [1, 2],
    [3, 5],
    [6, 11],
    [12, 23],
    [24, 35],
    [36, 47],
    [48, 59],
    [60, 71],
  ]
  const fill = scaleSequentialSqrt(ramp).domain([0, 1])
  const art = [
    text(32, 135, 'YEAR', 16, muted, 'start', 700, 1.5),
    text(139, 135, 'SIZE', 16, muted, 'end', 700, 1.5),
    text(168, 135, 'MONTHS AFTER CONNECTING', 16, muted, 'start', 700, 1.5),
  ]
  const width = 603 / windows.length
  windows.forEach(([lo, hi], i) => {
    const x = 168 + width * i
    art.push(
      text(
        x + (width - 4) / 2,
        166,
        lo === hi ? String(lo) : lo + '–' + hi,
        18,
        soft,
        'middle',
        700,
      ),
    )
  })
  years.forEach((year, i) => {
    const cohort = nodes.filter((n) => n.date.startsWith(year))
    const y = 179 + i * 43
    art.push(
      text(32, y + 26, year, 21, white, 'start', 700),
      text(139, y + 26, cohort.length, 20, muted, 'end'),
    )
    windows.forEach(([lo, hi], j) => {
      // Match the full-window eligibility rule in GroupPatterns.
      const eligible = cohort.filter(
        (n) => month(n.date) + lo >= start && month(n.date) + hi <= end,
      )
      const active = eligible.filter((n) =>
        n.activity.some(([date, s, r]) => {
          const delay = month(date) - month(n.date)
          return s + r > 0 && delay >= lo && delay <= hi
        }),
      )
      const share = eligible.length ? active.length / eligible.length : 0
      const x = 168 + j * width
      const bg = !eligible.length ? '#101927' : share ? fill(share) : '#17283c'
      const label = eligible.length ? Math.round(share * 100) + '%' : '–'
      art.push(
        `<g><title>${year}, months ${lo}–${hi} · ${active.length} of ${eligible.length} eligible</title>`,
        rect(x, y, width - 4, 39, bg, 6),
        text(
          x + (width - 4) / 2,
          y + 26,
          label,
          20,
          !eligible.length ? '#62748e' : share > 0.32 ? '#061d28' : white,
          'middle',
          700,
        ),
        '</g>',
      )
    })
  })
  art.push(
    text(32, 466, 'Month 0 is the connection month. Dashes mark incomplete periods.', 19, muted),
  )
  await card(
    'cohorts',
    'Messages after connecting',
    'Share of eligible contacts with a direct message in either direction.',
    'Each row groups contacts by the year they connected. Only full time windows between the first and last observed message months count.',
    art,
  )
}

await Promise.all([drawChord(), drawMatrix(), drawRoles(), drawCohorts()])
