import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { brushX, pointer, select } from 'd3'
import type { D3BrushEvent } from 'd3'
import { Pause, Play } from 'lucide-react'
import type { Mode, Network } from '../types'
import './Timeline.css'

type Span = [string, string] | null
type Bounds = [number, number]
type Props = {
  network: Network
  mode: Mode
  ids: number[]
  range: Span
  onChange: (range: Span) => void
}

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const year = (n: number) => Math.floor(n / 12)
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
const key = (n: number) =>
  String(year(n)).padStart(4, '0') + '-' + String(1 + (n % 12)).padStart(2, '0')
const label = (n: number) => months[n % 12] + ' ' + year(n)
const period = ([a, b]: Bounds) => (a === b ? label(a) : label(a) + ' – ' + label(b))
function index(date: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])(?:-|$)/.exec(date)
  return match && +match[1] > 0 ? +match[1] * 12 + +match[2] - 1 : -1
}

function series(network: Network, messages: boolean) {
  let first = Infinity,
    last = -1
  const rows: [number, number, number][] = []
  function add(id: number, date: string, n: number) {
    const month = index(date)
    if (month < 0 || !(n > 0) || !Number.isFinite(n)) return
    first = Math.min(first, month)
    last = Math.max(last, month)
    rows.push([id, month, n])
  }
  for (const node of network.nodes) {
    if (messages) {
      for (const [month, sent, received] of node.activity) add(node.id, month, sent + received)
    } else add(node.id, node.date, 1)
  }
  return { first: rows.length ? first : 0, last, rows }
}

export function Timeline({ network, mode, ids, range, onChange }: Props) {
  const messages = mode === 'messages'
  const { first, last, rows } = useMemo(() => series(network, messages), [network, messages])
  const length = last - first + 1
  const lo = range ? clamp(index(range[0]), first, last) : first
  const hi = range ? clamp(index(range[1]), lo, last) : last
  const plot = useRef<HTMLDivElement>(null)
  const layer = useRef<SVGGElement>(null)
  const [size, setSize] = useState([0, 0])
  const [w, h] = size
  const [playing, setPlaying] = useState(false)
  const [drag, setDrag] = useState<Bounds | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const emit = useRef(onChange)
  useLayoutEffect(() => {
    emit.current = onChange
  }, [onChange])
  const a = drag?.[0] ?? lo,
    b = drag?.[1] ?? hi
  const left = 7,
    span = Math.max(1, w - 2 * left),
    bottom = Math.max(10, h - 20)
  const step = span / Math.max(1, length)
  const x = (n: number) => left + (n - first) * step
  const usable = length > 0 && w > 30 && h > 25
  const values = useMemo(() => {
    const out = new Float64Array(length)
    const allowed = new Set(ids)
    for (const [id, month, count] of rows) if (allowed.has(id)) out[month - first] += count
    return out
  }, [ids, length, first, rows])

  useLayoutEffect(() => {
    const el = plot.current
    if (!el) return
    const update = () => setSize([el.clientWidth, el.clientHeight])
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    setPlaying(false)
    setHover(null)
    setDrag(null)
  }, [mode, network])
  useEffect(() => {
    if (!playing || length < 2) return
    if (hi >= last) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => {
      const next = Math.min(last, hi + Math.ceil(length / 54))
      emit.current(lo === first && next === last ? null : [key(lo), key(next)])
      if (next === last) setPlaying(false)
    }, 245)
    return () => window.clearTimeout(timer)
  }, [playing, lo, hi, first, last, length, network, mode])

  // Keep the brush mounted while the parent re-filters or a gesture is active.
  useLayoutEffect(() => {
    const el = layer.current
    if (!el || !usable) return
    const group = select(el)
    let origin = 0
    const month = (px: number) => clamp(first + Math.floor((px - left) / step), first, last)
    const extent = (event: D3BrushEvent<unknown>): Bounds => {
      const s = event.selection as Bounds | null
      if (!s) return [origin, origin]
      const i = clamp(first + Math.round((s[0] - left) / step), first, last)
      const j = clamp(first + Math.round((s[1] - left) / step) - 1, first, last)
      const mid = month((s[0] + s[1]) / 2)
      return i <= j ? [i, j] : [mid, mid]
    }
    const change = (i: number, j: number) =>
      emit.current(i === first && j === last ? null : [key(i), key(j)])
    const brush = brushX<unknown>()
      .extent([
        [left, 4],
        [left + span, bottom],
      ])
      .handleSize(7)
      .keyModifiers(false)
      .on('start', (event: D3BrushEvent<unknown>) => {
        if (!event.sourceEvent) return
        setPlaying(false)
        setHover(null)
        const e = event.sourceEvent
        origin = month(pointer(e.changedTouches?.[0] ?? e, el)[0])
      })
      .on('brush', (event: D3BrushEvent<unknown>) => {
        if (event.sourceEvent) setDrag(extent(event))
      })
      .on('end', (event: D3BrushEvent<unknown>) => {
        if (!event.sourceEvent) return
        const [i, j] = extent(event)
        setDrag(null)
        move(i, j)
        change(i, j)
      })
    function move(i: number, j: number) {
      group.call(brush.move, [left + (i - first) * step, left + (j - first + 1) * step])
      group.select('.selection').style('pointer-events', i === first && j === last ? 'none' : 'all')
    }
    group.call(brush)
    move(lo, hi)
    for (const west of [true, false]) {
      const handle = group.select(west ? '.handle--w' : '.handle--e')
      handle
        .attr('tabindex', 0)
        .attr('role', 'slider')
        .attr('aria-label', west ? 'First month' : 'Last month')
        .attr('aria-valuemin', west ? first : lo)
        .attr('aria-valuemax', west ? hi : last)
        .attr('aria-valuenow', west ? lo : hi)
        .attr('aria-valuetext', label(west ? lo : hi))
        .on('keydown.month', (e: KeyboardEvent) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          setPlaying(false)
          const delta = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 12 : 1)
          const n = e.key === 'Home' ? first : e.key === 'End' ? last : (west ? lo : hi) + delta
          change(west ? clamp(n, first, hi) : lo, west ? hi : clamp(n, lo, last))
        })
    }
    return () => {
      group.on('.brush', null)
      group.selectAll('.handle').on('.month', null)
    }
  }, [usable, step, span, bottom, lo, hi, first, last])

  // Keep the number of rendered bars bounded even for widely separated dates.
  const stride = Math.max(1, Math.ceil(length / Math.max(1, Math.floor(span / 2))))
  const bins: { start: number; end: number; total: number }[] = []
  let peak = 1
  for (let i = 0; i < length; i += stride) {
    let total = 0
    for (let j = i; j < Math.min(i + stride, length); j++) total += values[j]
    peak = Math.max(peak, total)
    bins.push({ start: first + i, end: Math.min(last, first + i + stride - 1), total })
  }
  const ticks: { y: number; pos: number; start: number; end: number }[] = []
  const interval = Math.max(1, Math.ceil(((year(last) - year(first) + 1) * 39) / span))
  for (let y = year(first); length && y <= year(last); y += interval) {
    const start = Math.max(first, y * 12),
      end = Math.min(last, y * 12 + 11)
    const pos = clamp(x((start + end + 1) / 2), 17, w - 17)
    if (ticks.length === 0 || pos - ticks[ticks.length - 1].pos > 33)
      ticks.push({ y, pos, start, end })
  }
  const point = hover !== null && !drag ? bins[hover] : undefined
  const name = messages ? 'Direct messages' : 'New connections'
  return (
    <section className="lat-time" aria-label="Filter by month">
      <div className="lt-head">
        <button
          className="lt-play"
          disabled={length < 2}
          aria-label={playing ? 'Pause timeline' : 'Play timeline'}
          onClick={() => {
            if (!playing && hi === last) onChange([key(first), key(first)])
            setPlaying(!playing)
          }}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </button>
        <div className="lt-name">
          <strong>{name}</strong>
          <span>{length ? period([a, b]) : 'No dated activity'}</span>
        </div>
        {length > 0 && <span className="lt-help">Drag to filter by month</span>}
        <button
          className="lt-reset"
          disabled={!range && !playing}
          onClick={() => {
            setPlaying(false)
            onChange(null)
          }}
        >
          All time
        </button>
      </div>
      <div ref={plot} className="lt-plot">
        {!length && (
          <div className="lt-blank">
            {messages
              ? 'No dated message history in this network.'
              : 'No valid connection dates in this network.'}
          </div>
        )}
        {usable && (
          <svg
            role="group"
            aria-label={name + ' by month. Select a year or adjust the range handles.'}
            onPointerLeave={() => setHover(null)}
            onPointerMove={(e) => {
              const [px, py] = pointer(e.nativeEvent, e.currentTarget)
              setHover(
                py > bottom + 2 || e.pointerType === 'touch'
                  ? null
                  : clamp(Math.floor((px - left) / (step * stride)), 0, bins.length - 1),
              )
            }}
          >
            <g pointerEvents="none">
              {bins.map((bin) => {
                const height = bin.total ? Math.max(1.6, ((bottom - 7) * bin.total) / peak) : 0
                const width = step * (bin.end - bin.start + 1)
                const gap = Math.min(2, width * 0.23)
                return (
                  <rect
                    key={bin.start}
                    x={x(bin.start) + gap / 2}
                    y={bottom - height}
                    width={width - gap}
                    height={height}
                    rx={1}
                    fill={bin.end < a || bin.start > b ? '#304057' : '#61d2bd'}
                    opacity={0.6 + 0.4 * Math.sqrt(bin.total / peak)}
                  />
                )
              })}
            </g>
            <g ref={layer} />
            {ticks.map((t) => {
              const choose = () => {
                setPlaying(false)
                onChange(t.start === first && t.end === last ? null : [key(t.start), key(t.end)])
              }
              return (
                <text
                  key={t.y}
                  role="button"
                  tabIndex={0}
                  aria-label={'Select ' + t.y}
                  textAnchor="middle"
                  x={t.pos}
                  y={h - 3}
                  onClick={choose}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      choose()
                    }
                  }}
                >
                  {t.y}
                </text>
              )
            })}
          </svg>
        )}
        {point && (
          <div
            className="lt-tip"
            style={{
              left: clamp(
                x((point.start + point.end + 1) / 2),
                Math.min(w / 2, 122),
                Math.max(w / 2, w - 122),
              ),
            }}
          >
            {period([point.start, point.end])} · {point.total.toLocaleString()}{' '}
            {messages ? 'message' : 'connection'}
            {point.total === 1 ? '' : 's'}
          </div>
        )}
      </div>
    </section>
  )
}
