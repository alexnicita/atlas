import { hierarchy, treemap, treemapSquarify } from 'd3'
import { Building2, BriefcaseBusiness, CalendarDays, LayoutGrid, List } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Overview } from '../engine/overview'
import './OverviewCharts.css'

type Row = [string, number]
type PickValue = (field: 'company' | 'role' | 'year', value: string) => void
type ChartProps = { rows: Row[]; pick: PickValue }
type Branch = { row?: Row; children?: Branch[] }
const tones = ['#60e8cb', '#75bdfc', '#baa0ff', '#ffb570', '#72d6ed', '#ff91b5', '#b9e778']
const count = new Intl.NumberFormat()
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const info = ([name, n]: Row) => `${name} · ${count.format(n)} ${n === 1 ? 'profile' : 'profiles'}`
const tone = (index: number) => ({ '--ov-tone': tones[index % tones.length] }) as CSSProperties

function useBounds() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState([620, 180])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth,
        h = el.clientHeight
      if (w > 0 && h > 0) setSize((prev) => (prev[0] === w && prev[1] === h ? prev : [w, h]))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, size }
}

// An alternate list keeps the smallest employers reachable even if their
// proportional treemap areas are narrower than a single pixel.
function Employers({ rows, pick }: ChartProps) {
  const {
    ref,
    size: [w, h],
  } = useBounds()
  const [asList, toggle] = useState(false)
  const [hover, highlight] = useState(-1)
  const cells = useMemo(() => {
    if (!rows.length) return []
    const tree = hierarchy<Branch>({ children: rows.map((row) => ({ row })) }).sum(
      (d) => d.row?.[1] ?? 0,
    )
    const pack = treemap<Branch>()
      .size([w, h])
      .tile(treemapSquarify.ratio(1.45))
      .paddingInner(3)
      .round(true)
    return pack(tree).leaves()
  }, [rows, w, h])
  const label = asList ? 'Show employer treemap' : 'Show employer list'
  return (
    <section className="ovc-panel ovc-employers" aria-label="Top employers">
      <div className="ovc-head">
        <h3>
          <Building2 size={15} />
          Top employers
        </h3>
        <span dir="auto">
          {rows[hover] ? info(rows[hover]) : rows.length ? `Top ${rows.length}` : ''}
        </span>
        {rows.length > 0 && (
          <button
            type="button"
            className="ovc-switch"
            title={label}
            aria-label={label}
            onClick={() => {
              highlight(-1)
              toggle(!asList)
            }}
          >
            {asList ? <LayoutGrid size={16} /> : <List size={16} />}
          </button>
        )}
      </div>
      <div
        ref={ref}
        className={'ovc-employer-body' + (asList ? ' ovc-list' : '')}
        onPointerLeave={() => highlight(-1)}
      >
        {!rows.length ? (
          <p>No employer data available.</p>
        ) : (
          cells.map(({ x0, y0, x1, y1, data }, i) => {
            const row = data.row!
            const [name, n] = row
            const width = x1 - x0,
              height = y1 - y0
            if (!asList && (!width || !height)) return null
            const roomy = width >= 64 && height >= 43
            return (
              <button
                type="button"
                key={name}
                title={info(row)}
                aria-label={'Filter by employer ' + info(row)}
                className={asList ? 'ovc-item' : 'ovc-tile' + (roomy ? ' ovc-room' : '')}
                style={asList ? tone(i) : { ...tone(i), left: x0, top: y0, width, height }}
                onPointerEnter={() => highlight(i)}
                onFocus={() => highlight(i)}
                onBlur={() => highlight(-1)}
                onClick={() => pick('company', name)}
              >
                {(asList || (width >= 34 && height >= 19)) && <span dir="auto">{name}</span>}
                {(asList || roomy) && (
                  <strong>{asList || width >= 83 ? count.format(n) : short.format(n)}</strong>
                )}
              </button>
            )
          })
        )}
      </div>
    </section>
  )
}

function Roles({ rows, pick }: ChartProps) {
  const max = rows[0]?.[1] || 1
  return (
    <section className="ovc-panel ovc-roles" aria-label="Top roles">
      <div className="ovc-head">
        <h3>
          <BriefcaseBusiness size={15} />
          Top roles
        </h3>
        <span>{rows.length ? `Top ${rows.length}` : ''}</span>
      </div>
      <div className="ovc-list">
        {!rows.length && <p>No role data available.</p>}
        {rows.map((row, i) => (
          <button
            key={row[0]}
            type="button"
            className="ovc-item"
            style={tone(i)}
            title={info(row)}
            aria-label={'Filter by role ' + info(row)}
            onClick={() => pick('role', row[0])}
          >
            <span dir="auto">{row[0]}</span>
            <strong>{count.format(row[1])}</strong>
            <i style={{ width: (row[1] / max) * 100 + '%' }} />
          </button>
        ))}
      </div>
    </section>
  )
}

function Years({ rows, pick }: ChartProps) {
  const [hover, highlight] = useState(-1)
  const peak = useMemo(
    () => rows.reduce((best, row, i) => (row[1] > rows[best][1] ? i : best), 0),
    [rows],
  )
  const current = rows[hover] ? hover : peak
  const max = rows[peak]?.[1] || 1
  return (
    <section className="ovc-panel ovc-years" aria-label="Connections by year">
      <div className="ovc-head">
        <h3>
          <CalendarDays size={15} />
          Connection year
        </h3>
        {rows[current] && (
          <span>
            {current === peak ? 'Peak · ' : ''}
            {rows[current][0]} · {count.format(rows[current][1])}
          </span>
        )}
      </div>
      <div className="ovc-timeline" onPointerLeave={() => highlight(-1)}>
        {!rows.length && <p>No dated connections available.</p>}
        {rows.map((row, i) => (
          <button
            type="button"
            key={row[0]}
            title={info(row)}
            aria-label={'Filter by year ' + info(row)}
            className={i === current ? 'ovc-active' : ''}
            onPointerEnter={() => highlight(i)}
            onFocus={() => highlight(i)}
            onBlur={() => highlight(-1)}
            onClick={() => pick('year', row[0])}
          >
            <i>
              <b style={{ height: (row[1] / max) * 100 + '%' }} />
            </i>
            <span>{row[0]}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

export function OverviewCharts({ data, pick }: { data: Overview; pick: PickValue }) {
  // The overview engine has already ranked these rows. Never rescan the
  // underlying profiles, including on hover or a container resize.
  const employers = useMemo(() => data.employers.slice(0, 20), [data.employers])
  const roles = useMemo(() => data.roles.slice(0, 12), [data.roles])
  return (
    <div className="ovc-root">
      <div className="ovc-grid">
        <Employers rows={employers} pick={pick} />
        <Roles rows={roles} pick={pick} />
        <Years rows={data.years} pick={pick} />
      </div>
    </div>
  )
}
