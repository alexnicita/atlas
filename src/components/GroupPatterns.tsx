import { useMemo, useState } from 'react'
import { interpolateRgbBasis, scaleSequentialSqrt } from 'd3'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import type { Network, Person } from '../types'

type Shared = { network: Network; onSelect: (id: number) => void }
type Axis = { id: number; label: string; short: string; color?: string }
type Pair = [number, number]
type Cell = { value: number; label: string; tip: string; available: boolean }
type Comparison = {
  rows: Axis[]
  columns: Axis[]
  focus: Pair
  choose: (value: Pair) => void
  cells: Cell[][]
  title: string
  cap: string
  fixed?: boolean
}
const colorScale = interpolateRgbBasis(['#1e354d', '#285579', '#268488', '#51c9b5', '#8bf4d8'])
const fmt = (n: number) => n.toLocaleString()
const compact = Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const percent = (n: number) => (n > 0 && n < 0.005 ? '<1%' : Math.round(n * 100) + '%')
const short = (n: number) => (n >= 1000 ? compact.format(n) : String(n))

// Keyboard navigation follows the displayed order, even after sorting.
function Heatmap({ rows, columns, focus, choose, cells, title, cap, fixed }: Comparison) {
  const [hover, highlight] = useState<Pair | null>(null)
  const peak = fixed ? 1 : Math.max(Number.EPSILON, ...cells.flat().map((c) => c.value))
  const ramp = scaleSequentialSqrt(colorScale).domain([0, peak])
  const ri = rows.findIndex((row) => row.id === focus[0])
  const ci = columns.findIndex((col) => col.id === focus[1])
  const r = hover?.[0] ?? ri,
    c = hover?.[1] ?? ci
  const tip = cells[r]?.[c]?.tip ?? cells[ri]?.[ci]?.tip
  return (
    <div className="lp-heat">
      <div className="lp-heat-scale">
        <span>{title}</span>
        <span>
          0 <i /> {cap}
        </span>
      </div>
      <div className="lp-heat-scroll" onPointerLeave={() => highlight(null)}>
        <table aria-label={title} style={{ minWidth: 120 + columns.length * (fixed ? 42 : 31) }}>
          <thead>
            <tr>
              <th scope="col">{fixed ? 'Joined' : 'Group'}</th>
              {columns.map((x, j) => (
                <th
                  key={x.id}
                  scope="col"
                  className={j === c ? 'lp-hot' : ''}
                  title={x.label}
                  aria-label={x.label}
                >
                  <span style={{ color: x.color }}>{x.short}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={x.id}>
                <th scope="row" className={i === r ? 'lp-hot' : ''} title={x.label}>
                  <span>
                    {x.color && <b style={{ color: x.color }}>{x.short}</b>}
                    {x.label}
                  </span>
                </th>
                {columns.map((y, j) => {
                  const cell = cells[i][j],
                    pinned = i === ri && j === ci
                  return (
                    <td key={y.id}>
                      <button
                        type="button"
                        aria-label={cell.tip}
                        aria-pressed={pinned}
                        tabIndex={pinned ? 0 : -1}
                        className={
                          (i === r && j === c ? 'lp-target ' : '') +
                          (!cell.available ? 'lp-unavailable' : '')
                        }
                        style={{
                          backgroundColor: cell.available
                            ? cell.value
                              ? ramp(cell.value)
                              : '#142333'
                            : '#101927',
                          color:
                            cell.value / peak > 0.32
                              ? '#071924'
                              : cell.value
                                ? '#f5fbff'
                                : '#869bb0',
                        }}
                        onFocus={() => highlight([i, j])}
                        onBlur={() => highlight(null)}
                        onPointerEnter={() => highlight([i, j])}
                        onClick={() => choose([x.id, y.id])}
                        onKeyDown={(e) => {
                          const a = i + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
                          const b =
                            j + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
                          if (a === i && b === j) return
                          e.preventDefault()
                          e.stopPropagation()
                          const table = e.currentTarget.closest('table')
                          table?.tBodies[0].rows[a]?.cells[b + 1]?.querySelector('button')?.focus()
                        }}
                      >
                        {cell.label}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="lp-heat-readout" role="status">
        {tip}
      </div>
    </div>
  )
}

type Entry = { p: Person; count: number }
function Leaders({
  leaders,
  label,
  onSelect,
}: {
  leaders: Entry[]
  label: string
  onSelect: Shared['onSelect']
}) {
  if (!leaders.length) return null
  return (
    <div className="lp-list">
      <div className="lp-title">{label}</div>
      {leaders.map(({ p, count }) => (
        <button type="button" key={p.id} onClick={() => onSelect(p.id)}>
          <span>
            <strong>{p.name}</strong>
            <small>{p.company || p.role}</small>
          </span>
          <span>{fmt(count)}</span>
          <ChevronRight size={13} />
        </button>
      ))}
    </div>
  )
}
function top(people: Map<number, number>, network: Network) {
  return [...people]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 5)
    .map(([id, count]) => ({ p: network.nodes[id], count }))
}
function aggregate({ groups, nodes, edges }: Network) {
  const rows = groups.map((g) => ({
    id: g.id,
    label: g.name,
    color: g.color,
    short: String(g.id + 1).padStart(2, '0'),
    size: 0,
    cross: 0,
  }))
  const counts = new Map<
    string,
    { links: number; company: number; weight: number; people: Map<number, number> }
  >()
  const get = (a: number, b: number) => Math.min(a, b) + ':' + Math.max(a, b)
  for (const n of nodes) rows[n.c].size++
  for (const [u, v, w, reason] of edges) {
    const a = nodes[u].c,
      b = nodes[v].c
    const k = get(a, b)
    const q = counts.get(k) ?? {
      links: 0,
      company: 0,
      weight: 0,
      people: new Map<number, number>(),
    }
    q.links++
    q.weight += w
    if (reason.startsWith('Company · ')) q.company++
    if (a !== b) {
      rows[a].cross++
      rows[b].cross++
    }
    q.people.set(u, (q.people.get(u) ?? 0) + 1)
    q.people.set(v, (q.people.get(v) ?? 0) + 1)
    counts.set(k, q)
  }
  function lookup(a: number, b: number) {
    const q = counts.get(get(a, b))
    const possible = a === b ? (rows[a].size * (rows[a].size - 1)) / 2 : rows[a].size * rows[b].size
    return {
      people: q?.people,
      links: q?.links ?? 0,
      weight: q?.weight ?? 0,
      company: q?.company ?? 0,
      possible,
      ratio: possible ? (q?.links ?? 0) / possible : 0,
    }
  }
  return { rows, lookup }
}

export function MixingMatrix({
  network,
  onGroup,
  onPair,
  onSelect,
}: Shared & { onGroup: (id: number) => void; onPair: (a: number, b: number) => void }) {
  const { rows, lookup } = useMemo(() => aggregate(network), [network])
  const [sort, order] = useState('links')
  const [metric, setMetric] = useState('links')
  const [within, include] = useState(false)
  const [chosen, pin] = useState<Pair | null>(null)
  const sorted = useMemo(
    () =>
      [...rows]
        .sort((a, b) =>
          sort === 'links'
            ? b.cross - a.cross
            : sort === 'size'
              ? b.size - a.size
              : a.label.localeCompare(b.label),
        )
        .slice(0, 24),
    [rows, sort],
  )
  const showWithin = within || rows.length === 1
  let peak = 0
  let best: Pair = [sorted[0]?.id, sorted[0]?.id]
  const cells = sorted.map((a) =>
    sorted.map((b) => {
      const q = lookup(a.id, b.id)
      const hidden = a.id === b.id && !showWithin
      const available = !hidden && q.possible > 0
      const value = available ? (metric === 'density' ? q.ratio : q.links) : 0
      if (value > peak) {
        peak = value
        best = [a.id, b.id]
      }
      const name = a.id === b.id ? 'Within ' + a.label : a.label + ' ↔ ' + b.label
      return {
        value,
        available,
        label: !available
          ? '–'
          : metric === 'density'
            ? q.ratio > 0 && q.ratio < 0.095
              ? q.ratio < 0.0005
                ? '<0.1%'
                : (100 * q.ratio).toFixed(1) + '%'
              : percent(q.ratio)
            : short(q.links),
        tip:
          name +
          ' · ' +
          fmt(q.links) +
          ' of ' +
          fmt(q.possible) +
          ' possible pairs' +
          (q.possible ? ' · ' + (100 * q.ratio).toFixed(2) + '%' : ''),
      }
    }),
  )
  if (!sorted.length) return <p>No groups available.</p>
  const selected = chosen && chosen.every((id) => sorted.some((s) => s.id === id)) ? chosen : best
  const [a, b] = selected,
    q = lookup(a, b)
  const leaders = q.people ? top(q.people, network) : []
  return (
    <>
      <h3>Group mixing</h3>
      <p>
        Compare the number of modeled links or their share of all possible profile pairs. Pick a
        cell to see who contributes to it.
      </p>
      <div className="lp-toolbar">
        <div className="lp-choice">
          {[
            ['links', 'Link count'],
            ['density', 'Density'],
          ].map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === metric}
              onClick={() => {
                setMetric(v)
                pin(null)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          Order
          <select value={sort} onChange={(e) => order(e.target.value)}>
            <option value="links">Cross-group links</option>
            <option value="size">Group size</option>
            <option value="name">Name</option>
          </select>
        </label>
        {rows.length > 1 && (
          <label>
            <input
              type="checkbox"
              checked={within}
              onChange={(e) => {
                include(e.target.checked)
                pin(null)
              }}
            />
            Within groups
          </label>
        )}
      </div>
      <div className="lp-grid">
        <Heatmap
          rows={sorted}
          columns={sorted}
          focus={selected}
          choose={(ids) => {
            if (ids[0] === ids[1]) include(true)
            pin(ids)
          }}
          cells={cells}
          title={metric === 'density' ? 'Share of possible pairs' : 'Modeled links'}
          cap={metric === 'density' ? percent(peak) : fmt(peak)}
        />
        <div className="lp-detail">
          <div className="lp-title">{a === b ? 'Within one group' : 'Selected pair'}</div>
          {[...new Set(selected)].map((id) => (
            <button type="button" key={id} className="lp-goto" onClick={() => onGroup(id)}>
              <i style={{ background: rows[id].color }} />
              {rows[id].label}
              <ArrowUpRight size={14} />
            </button>
          ))}
          <div className="lp-number">
            {fmt(q.links)}{' '}
            <span>
              {q.links === 1 ? 'link' : 'links'} · {fmt(q.people?.size ?? 0)} people
            </span>
          </div>
          {q.links > 0 ? (
            <>
              <div className="lp-ratio">
                <i style={{ width: (100 * q.company) / q.links + '%' }} />
              </div>
              <div className="lp-scale-label">
                <span>{fmt(q.company)} employer</span>
                <span>{fmt(q.links - q.company)} role</span>
              </div>
              <p>Mean link weight {(q.weight / q.links).toFixed(2)}</p>
              <Leaders leaders={leaders} label="Most links in this cell" onSelect={onSelect} />
            </>
          ) : (
            <p>This cell has no modeled links.</p>
          )}
          {a !== b && q.links > 0 && (
            <button className="lp-link" type="button" onClick={() => onPair(a, b)}>
              Compare on map <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      </div>
      <p>
        The two halves mirror each other. Inside a group, each possible pair counts once. Density
        reflects the model’s limited neighbor set and can favor small groups.{' '}
        {rows.length > sorted.length &&
          'Showing the first ' + sorted.length + ' groups in this order.'}
      </p>
    </>
  )
}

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
const asMonth = (s: string) =>
  /^\d{4}-(0[1-9]|1[0-2])(?:-|$)/.test(s)
    ? Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1
    : -1
const asKey = (m: number) => Math.floor(m / 12) + '-' + String((m % 12) + 1).padStart(2, '0')
function cohorts(network: Network) {
  let start = Infinity,
    end = -1
  for (const n of network.nodes)
    for (const [date, s, r] of n.activity) {
      const month = asMonth(date)
      if (month < 0 || !(s + r)) continue
      start = Math.min(start, month)
      end = Math.max(end, month)
    }
  const groups = new Map<
    number,
    { size: number; cells: { base: number; people: Map<number, number>; volume: number }[] }
  >()
  let missing = 0
  for (const n of network.nodes) {
    const joined = asMonth(n.date)
    if (joined < 0) {
      missing++
      continue
    }
    const yr = Math.floor(joined / 12)
    const row = groups.get(yr) ?? {
      size: 0,
      cells: windows.map(() => ({ base: 0, people: new Map<number, number>(), volume: 0 })),
    }
    groups.set(yr, row)
    row.size++
    windows.forEach(([lo, hi], j) => {
      if (joined + lo >= start && joined + hi <= end) row.cells[j].base++
    })
    for (const [date, s, r] of n.activity) {
      const delta = asMonth(date) - joined
      const j = windows.findIndex(
        ([lo, hi]) => delta >= lo && delta <= hi && joined + lo >= start && joined + hi <= end,
      )
      if (j < 0 || !(s + r)) continue
      const c = row.cells[j]
      c.volume += s + r
      c.people.set(n.id, (c.people.get(n.id) ?? 0) + s + r)
    }
  }
  const rows = [...groups]
    .sort(([a], [b]) => b - a)
    .map(([year, group]) => ({
      id: year,
      label: String(year) + ' · ' + fmt(group.size),
      short: String(year),
      ...group,
    }))
    .filter((r) => r.cells.some((c) => c.base))
  const cols = windows.map(([a, b], i) => ({
    id: i,
    label: a === 0 ? 'Connection month' : 'Months ' + a + '–' + b,
    short: a === 0 ? '0' : a + '–' + b,
  }))
  return { rows, cols, start, end, missing }
}

export function MessageCohorts({ network, onSelect }: Shared) {
  const { rows, cols, start, end, missing } = useMemo(() => cohorts(network), [network])
  const [chosen, pin] = useState<Pair | null>(null)
  const shown = rows.slice(0, 36)
  let best: Pair = [shown[0]?.id, 0],
    highest = -1
  const cells = shown.map((r) =>
    r.cells.map((c, j) => {
      if (c.base && c.people.size > highest) {
        best = [r.id, j]
        highest = c.people.size
      }
      const value = c.base ? c.people.size / c.base : 0
      return {
        value,
        label: c.base ? percent(value) : '–',
        available: Boolean(c.base),
        tip:
          r.id +
          ' · ' +
          cols[j].label +
          ' · ' +
          (c.base
            ? fmt(c.people.size) + ' of ' + fmt(c.base) + ' contacts exchanged messages with you'
            : 'Outside available history'),
      }
    }),
  )
  if (!shown.length)
    return (
      <div className="lp-empty">
        This view needs dated connections and matched messages with overlapping history.
      </div>
    )
  const selected = chosen && shown.some((r) => r.id === chosen[0]) ? chosen : best
  const row = shown.find((r) => r.id === selected[0])!
  const c = row.cells[selected[1]]
  return (
    <>
      <h3>Messages after connecting</h3>
      <p>
        Each row shows the year you connected and the cohort size. Each cell shows the share of
        eligible contacts with at least one direct message in either direction. Month 0 is the
        calendar month you connected.
      </p>
      <div className="lp-grid">
        <Heatmap
          rows={shown}
          columns={cols}
          focus={selected}
          choose={pin}
          cells={cells}
          title="Months after connecting"
          cap="100%"
          fixed
        />
        <div className="lp-detail">
          <div className="lp-title">
            {row.id} cohort · {cols[selected[1]].label}
          </div>
          {c.base ? (
            <>
              <div className="lp-number">
                {percent(c.people.size / c.base)} <span>with messages</span>
              </div>
              <p>
                {fmt(c.people.size)} of {fmt(c.base)} eligible contacts · {fmt(c.volume)} direct
                messages
              </p>
              <Leaders
                leaders={top(c.people, network)}
                label="Most messages in this period"
                onSelect={onSelect}
              />
            </>
          ) : (
            <p>No contacts have a complete period in the available history.</p>
          )}
        </div>
      </div>
      <p>
        Only full month ranges between the first and last matched message months ({asKey(start)} to{' '}
        {asKey(end)}) count toward each denominator. Dashes mark periods without eligible contacts.
        History may be incomplete and longer periods give more time for activity.{' '}
        {missing > 0 && fmt(missing) + ' undated connections excluded.'}{' '}
        {rows.length > shown.length &&
          'The most recent ' + shown.length + ' eligible years are shown.'}
      </p>
    </>
  )
}
