import { useId, useMemo, useState } from 'react'
import { arc, chord, ribbon } from 'd3'
import type { ChordGroup, ChordSubgroup, Chord } from 'd3'
import { ArrowUpRight, Orbit, Grid3X3, ChartScatter, CalendarDays } from 'lucide-react'
import { MixingMatrix, MessageCohorts } from './GroupPatterns'
import { RolePlot } from './RolePlot'
import type { Network } from '../types'
import './Patterns.css'

type Props = {
  initialTab?: number
  network: Network
  onPair: (a: number, b: number) => void
  onGroup: (id: number) => void
  onSelect: (id: number) => void
}

const fmt = (n: number) => n.toLocaleString()
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—')
const number = (id: number) => String(id + 1).padStart(2, '0')
const midpoint = (d: ChordSubgroup | ChordGroup) => (d.startAngle + d.endAngle) * 0.5
const point = (d: ChordSubgroup | ChordGroup, r: number) => [
  r * Math.sin(midpoint(d)),
  -r * Math.cos(midpoint(d)),
]
const arcShape = arc<ChordGroup>().innerRadius(158).outerRadius(172).cornerRadius(2)
const band = ribbon<Chord, ChordSubgroup>().radius(154).padAngle(0.0006)

function summarize({ nodes, groups, edges }: Network) {
  const rows = groups.map((g) => ({ ...g, people: 0, active: 0, two: 0, links: 0 }))
  const byGroup = new Map(rows.map((g) => [g.id, g]))
  const people = new Map(nodes.map((n) => [n.id, { n, other: new Set<number>(), links: 0 }]))
  const totals = new Map<string, { a: number; b: number; count: number }>()
  const years = new Map<string, { sent: number; received: number; contacts: Set<number> }>()
  let sent = 0,
    received = 0,
    active = 0,
    two = 0,
    cross = 0
  for (const n of nodes) {
    const g = byGroup.get(n.c)
    if (!g) continue
    g.people++
    if (n.sent + n.received) {
      g.active++
      active++
    }
    if (n.sent && n.received) {
      g.two++
      two++
    }
    sent += n.sent
    received += n.received
    for (const [date, s, r] of n.activity) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(date) || !(s + r)) continue
      const y = date.slice(0, 4)
      const v = years.get(y) ?? { sent: 0, received: 0, contacts: new Set<number>() }
      v.sent += s
      v.received += r
      v.contacts.add(n.id)
      years.set(y, v)
    }
  }
  for (const [u, v] of edges) {
    const p = people.get(u),
      q = people.get(v)
    if (!p || !q || p.n.c === q.n.c) continue
    const a = Math.min(p.n.c, q.n.c),
      b = Math.max(p.n.c, q.n.c)
    const am = byGroup.get(a),
      bm = byGroup.get(b)
    if (!am || !bm) continue
    cross++
    am.links++
    bm.links++
    p.links++
    q.links++
    p.other.add(q.n.c)
    q.other.add(p.n.c)
    const k = a + ':' + b
    const pair = totals.get(k) ?? { a, b, count: 0 }
    pair.count++
    totals.set(k, pair)
  }
  const pairs = [...totals.values()].sort((x, y) => y.count - x.count)
  const bridges = [...people.values()]
    .filter((p) => p.links > 0)
    .sort((x, y) => y.n.bridge - x.n.bridge || y.other.size - x.other.size || y.links - x.links)
    .slice(0, 5)
  const yearsSorted = [...years].sort(([a], [b]) => a.localeCompare(b))
  // Bound the matrix on large imports. The table and top pairs always cover every group.
  const ranked = rows.filter((g) => g.links).sort((x, y) => y.links - x.links)
  const subset = ranked.slice(0, 18)
  const ring: typeof rows = []
  while (subset.length) {
    ring.push(subset.shift()!)
    if (subset.length) ring.push(subset.pop()!)
  }
  const matrix = ring.map((g) =>
    ring.map((h) => totals.get(Math.min(g.id, h.id) + ':' + Math.max(g.id, h.id))?.count ?? 0),
  )
  const links = matrix.some((r) => r.some(Boolean))
    ? chord()
        .padAngle(0.032)
        .sortSubgroups((a, b) => b - a)(matrix)
    : null
  return {
    rows,
    byGroup,
    bridges,
    yearsSorted,
    ranked,
    ring,
    links,
    active,
    two,
    sent,
    received,
    cross,
    pairs,
  }
}

export function Patterns(props: Props) {
  const [tab, setTab] = useState(
    [0, 1, 2, 3].includes(props.initialTab ?? -1) ? props.initialTab! : 0,
  )
  const id = useId()
  const tabs = [
    { name: 'Overview', icon: Orbit },
    { name: 'Group matrix', icon: Grid3X3 },
    { name: 'Profile roles', icon: ChartScatter },
    { name: 'Cohorts', icon: CalendarDays },
  ]
  return (
    <div className="lat-pat">
      <div className="lp-tabs" role="tablist" aria-label="Network analyses">
        {tabs.map(({ name, icon: Icon }, i) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={id + 't' + i}
            aria-controls={id + 'p' + i}
            aria-selected={i === tab}
            tabIndex={i === tab ? 0 : -1}
            onClick={() => setTab(i)}
            onKeyDown={(e) => {
              const next =
                e.key === 'ArrowRight'
                  ? (i + 1) % tabs.length
                  : e.key === 'ArrowLeft'
                    ? (i + tabs.length - 1) % tabs.length
                    : e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? tabs.length - 1
                        : -1
              if (next < 0) return
              e.preventDefault()
              e.stopPropagation()
              setTab(next)
              document.getElementById(id + 't' + next)?.focus()
            }}
          >
            <Icon size={15} />
            {name}
          </button>
        ))}
      </div>
      {tabs.map(({ name }, i) => (
        <div
          key={name}
          role="tabpanel"
          hidden={i !== tab}
          id={id + 'p' + i}
          aria-labelledby={id + 't' + i}
        >
          {i === tab &&
            (tab === 0 ? (
              <Overview {...props} />
            ) : tab === 1 ? (
              <MixingMatrix {...props} />
            ) : tab === 2 ? (
              <RolePlot {...props} />
            ) : (
              <MessageCohorts {...props} />
            ))}
        </div>
      ))}
    </div>
  )
}

function Overview({ network, onPair, onGroup, onSelect }: Props) {
  const uid = 'pc' + useId().replace(/[^a-z0-9]/gi, '')
  const [focus, setFocus] = useState<number[]>([])
  const [year, setYear] = useState('')
  const data = useMemo(() => summarize(network), [network])
  const {
    rows,
    byGroup,
    bridges,
    yearsSorted,
    ranked,
    ring,
    links,
    active,
    two,
    sent,
    received,
    cross,
    pairs,
  } = data
  const hasMessages = active > 0
  const inspect = (...ids: number[]) => ({
    onPointerEnter: () => setFocus(ids),
    onPointerLeave: () => setFocus([]),
    onFocus: () => setFocus(ids),
    onBlur: () => setFocus([]),
  })
  const pairText = (a: number, b: number, count: number) =>
    (byGroup.get(a)?.name ?? '') +
    ' ↔ ' +
    (byGroup.get(b)?.name ?? '') +
    ' · ' +
    fmt(count) +
    (count === 1 ? ' link' : ' links')
  const target =
    focus.length === 2 ? pairs.find((p) => focus.includes(p.a) && focus.includes(p.b)) : null
  const group = byGroup.get(focus[0])
  const volume = (item: (typeof yearsSorted)[number]) => item[1].sent + item[1].received
  const peak = yearsSorted.length
    ? yearsSorted.reduce((a, b) => (volume(a) >= volume(b) ? a : b))
    : null
  const selected = yearsSorted.find(([y]) => y === year) ?? peak
  return (
    <div>
      <h3>Where groups overlap</h3>
      <p>
        {fmt(cross)} of {fmt(network.edges.length)} modeled links cross group boundaries. Shared
        roles or employers can explain a link. The export doesn’t show which contacts know each
        other.
      </p>
      <div className="lp-map">
        <div className="lp-graph">
          {links ? (
            <svg
              viewBox="-204 -204 408 408"
              role="group"
              aria-label="Links across groups. Select a sector or a ribbon to explore."
            >
              <defs>
                {links.map((d, i) => {
                  const [x1, y1] = point(d.source, 154),
                    [x2, y2] = point(d.target, 154)
                  return (
                    <linearGradient
                      key={i}
                      id={uid + i}
                      gradientUnits="userSpaceOnUse"
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                    >
                      <stop stopColor={ring[d.source.index].color} />
                      <stop offset={1} stopColor={ring[d.target.index].color} />
                    </linearGradient>
                  )
                })}
              </defs>
              {links.map((d, i) => {
                const a = ring[d.source.index],
                  b = ring[d.target.index]
                const match = focus.every((id) => id === a.id || id === b.id)
                return (
                  <path
                    key={i}
                    d={band(d) ?? ''}
                    fill={'url(#' + uid + i + ')'}
                    opacity={!focus.length ? 0.54 : match ? 0.98 : 0.06}
                    {...inspect(a.id, b.id)}
                    onClick={() => onPair(a.id, b.id)}
                  >
                    <title>{pairText(a.id, b.id, d.source.value)}</title>
                  </path>
                )
              })}
              {links.groups.map((d) => {
                if (!d.value) return null
                const g = ring[d.index],
                  [x, y] = point(d, 187)
                return (
                  <g
                    key={g.id}
                    opacity={!focus.length || focus.includes(g.id) ? 1 : 0.4}
                    role="button"
                    tabIndex={0}
                    aria-label={g.name + ', ' + fmt(d.value) + ' links shown'}
                    {...inspect(g.id)}
                    onClick={() => onGroup(g.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onGroup(g.id)
                      }
                    }}
                  >
                    <path fill={g.color} d={arcShape(d) ?? ''} />
                    {d.endAngle - d.startAngle > 0.038 && (
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        x={x}
                        y={y}
                        fill={g.color}
                      >
                        {number(g.id)}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
          ) : (
            <div className="lp-empty">No links between the displayed groups.</div>
          )}
          <div className="lp-caption">
            {target
              ? pairText(target.a, target.b, target.count)
              : group
                ? group.name +
                  ' · ' +
                  fmt(group.links) +
                  ' links across groups' +
                  (hasMessages ? ' · ' + group.two + ' of ' + group.people + ' two-way' : '')
                : 'Select an arc to open a group or a ribbon to compare two.'}
          </div>
          {ranked.length > ring.length && (
            <p>
              Diagram limited to links among the {ring.length} groups with the most cross-group
              links.
            </p>
          )}
        </div>
        <div className="lp-legend">
          <div className="lp-row lp-head">
            <span>Group</span>
            <span>People</span>
            <span>Links</span>
            <span>Two-way</span>
          </div>
          <div className="lp-scroll">
            {rows.map((g) => (
              <button
                className={'lp-row' + (focus.includes(g.id) ? ' lp-on' : '')}
                key={g.id}
                type="button"
                {...inspect(g.id)}
                onClick={() => onGroup(g.id)}
              >
                <span>
                  <i style={{ color: g.color }}>{number(g.id)}</i>
                  {g.name}
                </span>
                <span>{fmt(g.people)}</span>
                <span>{fmt(g.links)}</span>
                <span>{hasMessages ? pct(g.two, g.people) : '—'}</span>
              </button>
            ))}
          </div>
          <p>
            Each cross-group link counts once in each group.{' '}
            {hasMessages
              ? 'Two-way is the share of all people in the group who both sent and received a direct message.'
              : 'Two-way rates require matched direct messages.'}
          </p>
        </div>
      </div>
      {pairs.length > 0 && (
        <>
          <div className="lp-title">Most links between groups</div>
          <div className="lp-pairs">
            {pairs.slice(0, 3).map(({ a, b, count }) => (
              <button
                type="button"
                key={a + '-' + b}
                {...inspect(a, b)}
                onClick={() => onPair(a, b)}
                aria-label={pairText(a, b, count)}
              >
                <span>
                  {[a, b].map((id) => (
                    <span key={id}>
                      <i style={{ background: byGroup.get(id)?.color }} />
                      {byGroup.get(id)?.name}
                    </span>
                  ))}
                </span>
                <strong>{fmt(count)}</strong>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="lp-bottom">
        <section>
          <h3>Direct messages</h3>
          {hasMessages ? (
            <>
              <p>
                {fmt(two)} of {fmt(active)} contacts with matched messages had exchanges in both
                directions.
              </p>
              <div className="lp-key">
                <span>
                  <i />
                  {fmt(sent)} sent
                </span>
                <span>
                  <i />
                  {fmt(received)} received
                </span>
              </div>
              {peak && selected ? (
                <>
                  <div className="lp-years">
                    {yearsSorted.map((row) => {
                      const [y, v] = row
                      return (
                        <button
                          type="button"
                          key={y}
                          aria-pressed={y === selected[0]}
                          onFocus={() => setYear(y)}
                          onPointerEnter={() => setYear(y)}
                          onClick={() => setYear(y)}
                          aria-label={
                            y + ', ' + fmt(v.sent) + ' sent and ' + fmt(v.received) + ' received'
                          }
                        >
                          <i style={{ height: (100 * v.received) / volume(peak) + '%' }} />
                          <i style={{ height: (100 * v.sent) / volume(peak) + '%' }} />
                          <span>{y}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="lp-summary">
                    {selected[0]} · {fmt(selected[1].sent)} sent · {fmt(selected[1].received)}{' '}
                    received · {fmt(selected[1].contacts.size)} people
                  </div>
                  <p>
                    Only years with dated messages are shown. The first and last years may be
                    partial.
                  </p>
                </>
              ) : (
                <p>No dated messages to chart.</p>
              )}
            </>
          ) : (
            <p>No direct messages could be matched to the profiles in this network.</p>
          )}
        </section>
        <section>
          <h3>Profiles spanning groups</h3>
          <p>
            Ranked by how evenly weighted links spread across groups. Counts below exclude each
            person’s own group.
          </p>
          <div className="lp-rank">
            {bridges.map(({ n, other, links: count }) => (
              <button type="button" key={n.id} onClick={() => onSelect(n.id)}>
                <span>
                  <span>{n.name}</span>
                  <small>{n.company || byGroup.get(n.c)?.name}</small>
                </span>
                <span>
                  {other.size} other {other.size === 1 ? 'group' : 'groups'}
                  <small>
                    {fmt(count)} {count === 1 ? 'link' : 'links'}
                  </small>
                </span>
                <ArrowUpRight size={14} />
              </button>
            ))}
          </div>
          {!bridges.length && <p>No cross-group links to rank.</p>}
        </section>
      </div>
    </div>
  )
}
