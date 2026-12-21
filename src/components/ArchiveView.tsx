import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  FileUp,
  LockKeyhole,
  Search,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react'
import {
  blank,
  mapLimit,
  pageSize,
  type Catalog,
  type Response,
  type Scope,
} from '../engine/catalog'
import type { Profile } from '../types'
import { OverviewCharts } from './OverviewCharts'
import './ArchiveView.css'

type Props = {
  source: Catalog
  openMap: (profiles: Profile[]) => void
  clear: () => void
  importData: () => void
}
const fmt = (n: number) => n.toLocaleString()
export function ArchiveView({ source, openMap, clear, importData }: Props) {
  const { worker, stats: s } = source
  const [scope, set] = useState<Scope>(blank)
  const [page, move] = useState(0)
  const [part, select] = useState(0)
  const [result, show] = useState<Extract<Response, { kind: 'list' }>>()
  const [waiting, pending] = useState(true)
  const [error, fail] = useState(false)
  const serial = useRef(0)
  const run = useRef(openMap)
  run.current = openMap
  const section = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const receive = ({ data }: MessageEvent<Response>) => {
      if (data.seq !== serial.current) return
      pending(false)
      if (data.kind === 'error') fail(true)
      else if (data.kind === 'slice') run.current(data.profiles)
      else show(data)
    }
    const crashed = () => {
      fail(true)
      pending(false)
    }
    worker.addEventListener('message', receive)
    worker.addEventListener('error', crashed)
    return () => {
      worker.removeEventListener('message', receive)
      worker.removeEventListener('error', crashed)
    }
  }, [worker])
  useEffect(() => {
    const seq = ++serial.current
    pending(true)
    fail(false)
    const timer = setTimeout(
      () => worker.postMessage({ kind: 'list', seq, scope, offset: page * pageSize }),
      scope.term ? 130 : 0,
    )
    return () => clearTimeout(timer)
  }, [scope, page, worker])
  const total = result?.total ?? 0
  function update(next: Scope) {
    set(next)
    move(0)
    select(0)
  }
  return (
    <div className="archive-view">
      <header className="mast">
        <div className="brand">
          <img
            width={36}
            height={36}
            alt=""
            src={document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href}
          />
          <h1>Atlas</h1>
        </div>
        <span className="archive-local">
          <LockKeyhole size={14} /> Local import
        </span>
        <nav>
          <button className="quiet" onClick={clear} aria-label="Clear data">
            <Trash2 />
            <span>Clear data</span>
          </button>
          <button className="primary" onClick={importData}>
            <FileUp /> Import
          </button>
        </nav>
      </header>
      <main>
        <h2>Full network</h2>
        <p>
          Each link counts a pair with the same listed employer or full job title. Select a chart to
          filter people below.
        </p>
        <section aria-label="Full network metrics" className="archive-metrics">
          {(
            [
              ['People', s.count],
              ['Affinity pairs', s.links],
              ['Components', s.components],
              ['Largest component', s.largest],
              ['Isolates', s.isolates],
              ['Two-way chats', s.twoWay],
            ] as const
          ).map(([label, n]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{fmt(n)}</strong>
            </div>
          ))}
        </section>
        <OverviewCharts
          data={s}
          pick={(key, value) => {
            update({ ...scope, [key]: value })
            section.current?.scrollIntoView({
              block: 'start',
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
            })
          }}
        />
        <div ref={section} className="archive-finder">
          <div className="archive-top">
            <h3 aria-live="polite">{waiting ? 'Searching…' : fmt(total) + ' matches'}</h3>
            <label className="searchbox">
              <Search size={16} />
              <input
                type="search"
                autoComplete="off"
                value={scope.term}
                onChange={(e) => update({ ...scope, term: e.target.value })}
                aria-label="Search all profiles"
                placeholder="Search all names, roles or employers"
              />
            </label>
            {total > mapLimit && (
              <select aria-label="Map range" value={part} onChange={(e) => select(+e.target.value)}>
                {Array.from({ length: Math.ceil(total / mapLimit) }, (_, i) => (
                  <option key={i} value={i}>
                    {fmt(i * mapLimit + 1)}–{fmt(Math.min(total, (i + 1) * mapLimit))}
                  </option>
                ))}
              </select>
            )}
            <button
              className="primary"
              disabled={waiting || !total || error}
              onClick={() => {
                pending(true)
                worker.postMessage({
                  kind: 'slice',
                  scope,
                  seq: ++serial.current,
                  offset: part * mapLimit,
                })
              }}
            >
              <Waypoints size={16} /> Map {fmt(Math.min(total - part * mapLimit, mapLimit))} people
            </button>
          </div>
          <div className="archive-keys">
            {(['company', 'role', 'year'] as const).map(
              (k) =>
                scope[k] && (
                  <button className="outline" key={k} onClick={() => update({ ...scope, [k]: '' })}>
                    {scope[k]} <X size={13} />
                  </button>
                ),
            )}
            {Object.values(scope).some(Boolean) && (
              <button className="text-link" onClick={() => update(blank)}>
                Clear filters
              </button>
            )}
          </div>
          <p>
            Maps use title similarity and employer matches within the selected range of up to 15,000
            people, in file order. You can return to this overview at any time.
          </p>
          {error ? (
            <p role="alert">
              This selection could not be read. Try another filter or reopen the export.
            </p>
          ) : (
            <>
              <div className="archive-rows">
                <table aria-label="Profiles matching the current filters">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Employer</th>
                      <th>Title</th>
                      <th>Connected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result?.rows.map((p) => (
                      <tr key={p.id}>
                        <td>{p.name}</td>
                        <td>{p.company || '—'}</td>
                        <td>{p.role || '—'}</td>
                        <td>{p.date || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!total && !waiting && <p>No profiles match all of these filters.</p>}
              </div>
              {total > pageSize && (
                <nav aria-label="Profile pages">
                  <button
                    className="icon"
                    aria-label="Previous page"
                    disabled={waiting || !page}
                    onClick={() => move(page - 1)}
                  >
                    <ChevronLeft />
                  </button>
                  <label>
                    Page{' '}
                    <input
                      type="number"
                      aria-label="Page"
                      min={1}
                      max={Math.ceil(total / pageSize)}
                      key={page}
                      defaultValue={page + 1}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                      onBlur={(e) => {
                        const next = Math.min(
                          Math.ceil(total / pageSize),
                          Math.max(1, Math.floor(+e.currentTarget.value)),
                        )
                        e.currentTarget.value = String(next)
                        move(next - 1)
                      }}
                    />{' '}
                    of {fmt(Math.ceil(total / pageSize))}
                  </label>
                  <button
                    className="icon"
                    aria-label="Next page"
                    disabled={waiting || (page + 1) * pageSize >= total}
                    onClick={() => move(page + 1)}
                  >
                    <ChevronRight />
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
