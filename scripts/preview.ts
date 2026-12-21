import { readFile, writeFile } from 'node:fs/promises'
import { analyze } from '../src/engine/analyze'
import { demoProfiles } from '../src/engine/demo'

// Generate the README image from the same synthetic network as the app.
// Only coordinates, colors and aggregate counts enter the SVG.
const { nodes, groups, edges, layout } = analyze(demoProfiles())
const points = layout.similarity.map((p) => {
  if (!p) throw new Error('Missing profile in the demo layout')
  const x = Math.round(867 + p[0] * 0.708)
  const y = Math.round(275 + p[1] * 0.73)
  if (x < 504 || x > 1250 || y < 28 || y > 522) throw new Error('Demo plot exceeds bounds')
  return { x, y, xy: `${x} ${y}` }
})

// Batch subpaths to keep all the edges without repeating presentation attributes.
// Edges joining different groups get a quieter, neutral stroke.
const local = groups.map(() => '')
const shared = groups.map(() => '')
for (const [a, b] of edges) {
  const group = nodes[a].c
  const paths = group === nodes[b].c ? local : shared
  paths[group] += `M${points[a].xy} ${points[b].xy}`
}

const glows: string[] = []
const clouds: string[] = []
const links: string[] = []
const marks: string[] = []
for (const { id, color } of groups) {
  const members = nodes.filter((n) => n.c === id)
  const x = Math.round(members.reduce((acc, n) => acc + points[n.id].x, 0) / members.length)
  const y = Math.round(members.reduce((acc, n) => acc + points[n.id].y, 0) / members.length)
  const radius = Math.round(Math.sqrt(members.length) * 18)
  glows.push(
    `<radialGradient id="g${id}"><stop stop-color="${color}" stop-opacity=".18"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`,
  )
  clouds.push(`<circle cx="${x}" cy="${y}" r="${radius}" fill="url(#g${id})"/>`)
  links.push(`<path stroke="${color}" d="${local[id]}"/>`)

  // A round-capped, zero-length line is a disk. Bin diameters by PageRank percentile.
  const diameters = [5, 6.5, 8, 10]
  const bins = diameters.map(() => '')
  for (const node of members) {
    const bin = node.rank < 35 ? 0 : node.rank < 70 ? 1 : node.rank < 93 ? 2 : 3
    bins[bin] += `M${points[node.id].xy}h0`
  }
  bins.forEach((path, bin) => {
    if (!path) return
    const size = diameters[bin]
    marks.push(`<path stroke="#080e18" stroke-width="${size + 2}" d="${path}"/>`)
    marks.push(`<path stroke="${color}" stroke-width="${size}" d="${path}"/>`)
    if (bin === 3) marks.push(`<path stroke="#fff" stroke-width="3.5" d="${path}"/>`)
  })
}

// Inline the app symbol so the generated SVG needs no external assets.
const icon = await readFile(new URL('../public/mark.svg', import.meta.url), 'utf8')
const symbol = icon
  .trim()
  .replace(/^<svg[^>]*>/, '')
  .replace(/<\/svg>$/, '')
  .trim()
const counts = `${nodes.length} profiles · ${groups.length} communities`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="550" viewBox="0 0 1280 550" role="img" aria-labelledby="title desc">
<title id="title">Atlas</title>
<desc id="desc">Synthetic demo with ${nodes.length} fictional profiles grouped by employer and job title. Colors show ${groups.length} communities. Lines show profile similarities. Larger dots have higher PageRank.</desc>
<defs>
${glows.join('\n')}
</defs>
<rect width="1280" height="550" fill="#080e18"/>
${clouds.join('\n')}
<g fill="none" stroke="#b5ccf6" stroke-width=".85" stroke-opacity=".095">
${shared.map((d) => `<path d="${d}"/>`).join('\n')}
</g>
<g fill="none" stroke-width="1" stroke-opacity=".38">
${links.join('\n')}
</g>
<g fill="none" stroke-linecap="round">
${marks.join('\n')}
</g>
<g transform="translate(60 111) scale(1.5)">
${symbol}
</g>
<g font-family="Arial,sans-serif">
<text x="174" y="195" font-size="98" letter-spacing="-4" font-weight="700" fill="#f5f8ff">Atlas</text>
<g fill="#c8d5e6" font-size="24">
<text x="63" y="264">Map your LinkedIn network by role,</text>
<text x="63" y="298">employer and message activity.</text>
</g>
<path stroke="#2a384c" d="M64 349H434"/>
<text x="63" y="389" font-size="14" font-weight="600" letter-spacing="2.4" fill="#74efd5">SYNTHETIC DEMO</text>
<text x="62" y="427" font-size="24" fill="#f5f8ff">${counts}</text>
</g>
</svg>
`
await writeFile(new URL('../docs/preview.svg', import.meta.url), svg)
