import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { quadtree, scaleLinear, interpolateRgbBasis } from 'd3'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import type { Network, Person } from '../types'

type Point = { x: number; y: number; n: Person }
type Rect = { l: number; r: number; top: number; bottom: number }
type Props = { network: Network; onSelect: (id: number) => void }
const box = (x: number, y: number, x1: number, y1: number): Rect => ({
  l: Math.min(x, x1),
  r: Math.max(x, x1),
  top: Math.min(y, y1),
  bottom: Math.max(y, y1),
})
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const fmt = (n: number) => n.toLocaleString()

// The fixed grid keeps the same score intervals while resizing or filtering.
const columns = 25,
  bands = 20
function binAt(rank: number, participation: number) {
  return (
    Math.min(bands - 1, Math.floor(participation * bands)) * columns +
    Math.min(columns - 1, Math.floor((rank * columns) / 100))
  )
}
function binBounds(i: number): Rect {
  const col = i % columns,
    row = Math.floor(i / columns)
  // Half-open bins; the final one includes the maximum score. Scores in
  // the graph have at most five decimal places.
  return {
    l: (100 * col) / columns,
    r: col === columns - 1 ? 100 : (100 * (col + 1)) / columns - 1e-8,
    top: row / bands,
    bottom: row === bands - 1 ? 1 : (row + 1) / bands - 1e-8,
  }
}
const intensity = interpolateRgbBasis(['#345373', '#6f7ee5', '#43d8c1', '#ffdd78'])

export function RolePlot({ network, onSelect }: Props) {
  const { nodes, groups } = network
  const frame = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const anchor = useRef<[number, number] | null>(null)
  const [density, setDensity] = useState(nodes.length > 5500)
  const [bin, inspect] = useState<number | null>(null)
  const [width, resize] = useState(560)
  const [group, filter] = useState(-1)
  const [sort, order] = useState('bridge')
  const [page, turn] = useState(0)
  const [hover, highlight] = useState<Point | null>(null)
  const [selection, select] = useState<Rect | null>(null)
  const [drag, draw] = useState<Rect | null>(null)
  const [preset, choose] = useState('all')
  const pageSize = 7
  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const update = () => {
      resize(Math.max(120, el.clientWidth))
      highlight(null)
    }
    const observer = new ResizeObserver(update)
    update()
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const groupNodes = useMemo(
    () => (group < 0 ? nodes : nodes.filter((n) => n.c === group)),
    [nodes, group],
  )
  const { points, tree, lookup, x, y, xs, ys, w, h } = useMemo(() => {
    const w = width,
      h = width < 450 ? 270 : 340
    const x = scaleLinear()
      .domain([0, 100])
      .range([36, w - 20])
    const y = scaleLinear()
      .domain([0, 1])
      .range([h - 30, 15])
    const points = groupNodes.map((n) => ({ x: x(n.rank), y: y(n.bridge), n }))
    const tree = quadtree<Point>()
      .x((p) => p.x)
      .y((p) => p.y)
      .addAll(points)
    const lookup = new Map(points.map((p) => [p.n.id, p]))
    return { points, tree, lookup, x, y, xs: x.ticks(w < 380 ? 4 : 8), ys: y.ticks(5), w, h }
  }, [groupNodes, width])
  const ranked = useMemo(() => {
    const eligible = points.filter(
      ({ n }) =>
        !selection ||
        (n.rank >= selection.l &&
          n.rank <= selection.r &&
          n.bridge >= selection.top &&
          n.bridge <= selection.bottom),
    )
    return eligible.sort((a, b) =>
      sort === 'rank'
        ? b.n.rank - a.n.rank || b.n.bridge - a.n.bridge
        : sort === 'messages'
          ? b.n.sent + b.n.received - a.n.sent - a.n.received || b.n.rank - a.n.rank
          : b.n.bridge - a.n.bridge || b.n.rank - a.n.rank,
    )
  }, [points, selection, sort])
  const { buckets, peak } = useMemo(() => {
    const buckets = new Uint32Array(columns * bands)
    if (density) for (const { n } of points) buckets[binAt(n.rank, n.bridge)]++
    return { buckets, peak: Math.max(1, ...buckets) }
  }, [density, points])
  const inside = useMemo(() => new Set(ranked.map((p) => p.n.id)), [ranked])
  const cell = bin !== null && density ? binBounds(bin) : null
  const maxPage = Math.max(0, Math.ceil(ranked.length / pageSize) - 1)
  const current = Math.min(page, maxPage)
  const screen = selection
    ? box(x(selection.l), y(selection.top), x(selection.r), y(selection.bottom))
    : null
  const windowBox = drag ?? screen
  const active = hover && lookup.get(hover.n.id)

  // Keep pointer feedback in SVG. Canvas redraws only on resize or a filter change.
  useLayoutEffect(() => {
    const el = canvas.current
    if (!el) return
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    el.width = Math.ceil(w * scale)
    el.height = Math.ceil(h * scale)
    const ctx = el.getContext('2d')
    if (!ctx) return
    ctx.scale(scale, scale)
    if (density) {
      const depth = Math.log(Math.max(2, peak))
      buckets.forEach((count, i) => {
        if (!count) return
        const item = binBounds(i),
          left = x(item.l),
          top = y(item.bottom)
        ctx.globalAlpha =
          selection &&
          (item.r < selection.l ||
            item.l > selection.r ||
            item.bottom < selection.top ||
            item.top > selection.bottom)
            ? 0.26
            : 1
        ctx.fillStyle = intensity(Math.log(count) / depth)
        ctx.fillRect(left + 0.5, top + 0.5, x(item.r) - left - 1, y(item.top) - top - 1)
      })
      return
    }
    const radius = points.length > 5000 ? 1.65 : points.length > 1300 ? 2.2 : 3.1
    const opacity = points.length > 5000 ? 0.38 : points.length > 1300 ? 0.59 : 0.84

    for (const p of points) {
      ctx.globalAlpha = inside.has(p.n.id) ? opacity : 0.09
      ctx.fillStyle = groups[p.n.c].color
      ctx.beginPath()
      ctx.arc(p.x, p.y, radius, 0, 2 * Math.PI)
      ctx.fill()
    }
  }, [points, groups, w, h, inside, buckets, peak, density, x, y, selection])
  function locate(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return [
      clamp(((e.clientX - rect.left) * w) / rect.width, x(0), x(100)),
      clamp(((e.clientY - rect.top) * h) / rect.height, y(1), y(0)),
    ] as const
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const [px, py] = locate(e)
    if (anchor.current) {
      draw(box(...anchor.current, px, py))
    } else if (density) {
      inspect(binAt(x.invert(px), y.invert(py)))
    } else {
      const p = tree.find(px, py, 11) ?? null
      highlight(p)
    }
  }
  function release(e: PointerEvent<SVGSVGElement>) {
    if (!anchor.current) return
    const [px, py] = locate(e)
    const [ax, ay] = anchor.current
    anchor.current = null
    draw(null)
    highlight(null)
    if (Math.hypot(px - ax, py - ay) < 5) {
      if (density) {
        select(binBounds(binAt(x.invert(px), y.invert(py))))
        choose('custom')
        turn(0)
        return
      }
      const p = tree.find(px, py, 11)
      if (p) onSelect(p.n.id)
      return
    }
    const b = box(ax, ay, px, py)
    select(
      box(
        x.invert(Math.max(x(0), b.l - 1)),
        y.invert(Math.max(y(1), b.top - 1)),
        x.invert(Math.min(x(100), b.r + 1)),
        y.invert(Math.min(y(0), b.bottom + 1)),
      ),
    )
    choose('custom')
    turn(0)
  }
  function apply(value: string) {
    choose(value)
    turn(0)
    highlight(null)
    select(
      value === 'high' ? box(90, 0.5, 100, 1) : value === 'cluster' ? box(90, 0, 100, 0.1) : null,
    )
  }
  const d = active?.n
  return (
    <>
      <h3>Centrality and participation</h3>
      <p>
        PageRank measures prominence in the modeled graph. Participation rises when a profile’s link
        weight spreads across multiple groups. Both scores use the full graph.
      </p>
      <div className="lp-toolbar">
        <div className="lp-choice">
          {[
            ['all', 'All roles'],
            ['high', 'High in both'],
            ['cluster', 'Group hubs'],
          ].map(([v, label]) => (
            <button type="button" key={v} onClick={() => apply(v)} aria-pressed={preset === v}>
              {label}
            </button>
          ))}
        </div>
        <label>
          Group
          <select
            value={group}
            onChange={(e) => {
              filter(Number(e.target.value))
              turn(0)
              highlight(null)
            }}
          >
            <option value={-1}>All groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <div className="lp-choice">
          <button
            type="button"
            aria-pressed={!density}
            onClick={() => {
              setDensity(false)
              inspect(null)
            }}
          >
            Points
          </button>
          <button
            type="button"
            aria-pressed={density}
            onClick={() => {
              setDensity(true)
              highlight(null)
            }}
          >
            Density
          </button>
        </div>
        {selection && (
          <button type="button" className="lp-clear" onClick={() => apply('all')}>
            <RotateCcw size={13} />
            Clear area
          </button>
        )}
      </div>
      <div className="lp-grid">
        <div>
          <div className="lp-scale-label">
            <span>Participation ↑</span>
            <span>{fmt(points.length)} profiles</span>
          </div>
          <div className="lp-plot" ref={frame} style={{ height: h }}>
            <svg aria-hidden height={h} width={w}>
              {ys.map((t) => (
                <g key={t}>
                  <path d={'M' + x(0) + ',' + y(t) + 'H' + x(100)} />
                  <text x={x(0) - 8} y={y(t) + 4} textAnchor="end">
                    {t.toFixed(1)}
                  </text>
                </g>
              ))}
              {xs.map((t) => (
                <g key={t}>
                  <path d={'M' + x(t) + ',' + y(0) + 'V' + y(1)} />
                  <text x={x(t)} y={y(0) + 20} textAnchor="middle">
                    {t}
                  </text>
                </g>
              ))}
            </svg>
            <canvas aria-hidden ref={canvas} style={{ width: w, height: h }} />
            <svg
              className="lp-select"
              role="img"
              aria-label="Profiles by PageRank percentile and participation. Use the preset areas and ranking controls for keyboard access."
              width={w}
              height={h}
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary) return
                e.currentTarget.setPointerCapture(e.pointerId)
                const [px, py] = locate(e)
                anchor.current = [px, py]
                inspect(null)
                highlight(null)
              }}
              onPointerMove={move}
              onPointerLeave={() => {
                highlight(null)
                inspect(null)
              }}
              onPointerUp={release}
              onPointerCancel={() => {
                anchor.current = null
                draw(null)
              }}
            >
              {windowBox && (
                <rect
                  x={windowBox.l}
                  y={windowBox.top}
                  width={windowBox.r - windowBox.l}
                  height={windowBox.bottom - windowBox.top}
                  fill="#67e7c515"
                  stroke="#67e7c5"
                  rx={2}
                />
              )}
              {cell && (
                <rect
                  x={x(cell.l)}
                  y={y(cell.bottom)}
                  width={x(cell.r) - x(cell.l)}
                  height={y(cell.top) - y(cell.bottom)}
                  stroke="#ffffff"
                  fill="#ffffff10"
                />
              )}
              {active && (
                <circle
                  cx={active.x}
                  cy={active.y}
                  r={6}
                  fill={groups[active.n.c].color}
                  stroke="white"
                  strokeWidth={1.6}
                />
              )}
            </svg>
            {cell && bin !== null && (
              <div
                className="lp-fly"
                style={{
                  left: clamp(x(cell.l) - 108, 0, Math.max(0, w - 216)),
                  top: y(cell.bottom) > 112 ? y(cell.bottom) - 8 : y(cell.top) + 8,
                  transform: y(cell.bottom) > 112 ? 'translateY(-100%)' : undefined,
                }}
              >
                <strong>
                  {fmt(buckets[bin])} {buckets[bin] === 1 ? 'profile' : 'profiles'}
                </strong>
                <small>
                  PageRank {cell.l}–{cell.r.toFixed(0)} · Participation {cell.top.toFixed(2)}–
                  {cell.bottom.toFixed(2)}
                </small>
              </div>
            )}
            {d && active && (
              <div
                className="lp-fly"
                style={{
                  left: clamp(active.x - 108, 0, Math.max(0, w - 216)),
                  top: active.y > 124 ? active.y - 10 : active.y + 12,
                  transform: active.y > 124 ? 'translateY(-100%)' : undefined,
                }}
              >
                <strong>{d.name}</strong>
                <small style={{ color: groups[d.c].color }}>{groups[d.c].name}</small>
                <small>
                  PageRank {d.rank.toFixed(1)} · Participation {d.bridge.toFixed(2)}
                </small>
              </div>
            )}
          </div>
          <div className="lp-scale-label">
            {density ? (
              <span className="lp-density">
                1 <i /> {fmt(peak)} profiles · log scale
              </span>
            ) : (
              <span>Color by group</span>
            )}
            <span>PageRank percentile →</span>
          </div>
          <div className="lp-plot-note">
            <p>
              Drag a box to filter the ranked list.{' '}
              {density
                ? 'Select a cell to compare profiles with similar scores.'
                : 'Select a point to open a profile. Switch to density to reveal overlapping scores.'}
            </p>
            {selection && (
              <p>
                PageRank {selection.l.toFixed(1)}–{selection.r.toFixed(1)} · Participation{' '}
                {selection.top.toFixed(2)}–{selection.bottom.toFixed(2)}
              </p>
            )}
          </div>
        </div>
        <div className="lp-detail">
          <div className="lp-profile-controls">
            <strong role="status">{fmt(ranked.length)} matches</strong>
            <select
              aria-label="Rank matching profiles by"
              value={sort}
              onChange={(e) => {
                order(e.target.value)
                turn(0)
              }}
            >
              <option value="bridge">Participation</option>
              <option value="rank">PageRank</option>
              <option value="messages">Messages</option>
            </select>
          </div>
          <div className="lp-list">
            {ranked.slice(current * pageSize, (current + 1) * pageSize).map((p) => (
              <button
                type="button"
                key={p.n.id}
                onClick={() => onSelect(p.n.id)}
                onPointerEnter={() => highlight(p)}
                onPointerLeave={() => highlight(null)}
                onFocus={() => highlight(p)}
                onBlur={() => highlight(null)}
                className={active === p ? 'lp-on' : ''}
              >
                <span>
                  <strong>{p.n.name}</strong>
                  <small style={{ color: groups[p.n.c].color }}>{groups[p.n.c].name}</small>
                </span>
                <span>
                  {sort === 'bridge'
                    ? p.n.bridge.toFixed(2)
                    : sort === 'rank'
                      ? p.n.rank.toFixed(1)
                      : fmt(p.n.sent + p.n.received)}
                </span>
                <ChevronRight size={13} />
              </button>
            ))}
            {!ranked.length && <p>No profiles here. Try a wider area or another group.</p>}
          </div>
          {maxPage > 0 && (
            <div className="lp-pages">
              <button
                type="button"
                disabled={!current}
                onClick={() => turn(current - 1)}
                aria-label="Previous matching profiles"
              >
                <ChevronLeft size={16} />
              </button>
              <span>
                {fmt(current + 1)} / {fmt(maxPage + 1)}
              </span>
              <button
                type="button"
                disabled={current === maxPage}
                onClick={() => turn(current + 1)}
                aria-label="Next matching profiles"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
