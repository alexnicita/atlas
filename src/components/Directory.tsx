import { useId, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  LockKeyhole,
  Search,
  X,
} from 'lucide-react'
import type { Network, Person } from '../types'
import './Directory.css'

type Props = { network: Network; ids: number[]; onSelect: (id: number) => void }
type Column = 'name' | 'company' | 'community' | 'date' | 'messages'
type Row = { person: Person; community: string; color: string; search: string }
const labels: Record<Column, string> = {
  name: 'Person',
  company: 'Company & role',
  community: 'Group',
  date: 'Connected',
  messages: 'Messages',
}
const columns = Object.keys(labels) as Column[]
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
const dateFormat = new Intl.DateTimeFormat('en', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
const fmt = (n: number) => n.toLocaleString()
const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
function connected(date: string) {
  if (!date) return '—'
  const d = new Date(date)
  return Number.isFinite(d.valueOf()) ? dateFormat.format(d) : '—'
}
function compare(x: Row, y: Row, by: Column, ascending: boolean) {
  const a = x.person,
    b = y.person
  const dir = ascending ? 1 : -1
  const fallback = collator.compare(a.name, b.name) || a.id - b.id
  if (by === 'messages') return dir * (a.sent + a.received - (b.sent + b.received)) || fallback
  const left = by === 'community' ? x.community : a[by]
  const right = by === 'community' ? y.community : b[by]
  // Unknown values stay at the bottom in either direction.
  if (!left || !right) return Number(!left) - Number(!right) || fallback
  return dir * collator.compare(left, right) || fallback
}

// Quoting alone doesn't prevent a spreadsheet from interpreting a formula.
// Flatten embedded row separators, check compatibility equivalents and ignore
// leading spaces, formatting marks and controls when testing the first character.
function csvCell(value: string | number) {
  const raw = String(value)
  const text = raw.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
  const probe = raw.normalize('NFKC').replace(/^[\p{White_Space}\p{Cc}\p{Cf}]+/u, '')
  const prefix = /^[=+@−-]/u.test(probe) ? "'" : ''
  return '"' + prefix + text.replaceAll('"', '""') + '"'
}
function download(rows: Row[]) {
  const csv = [
    ['Name', 'Company', 'Role', 'Group', 'Connected on', 'Sent', 'Received', 'Profile URL']
      .map(csvCell)
      .join(','),
  ]
  for (const { person: p, community } of rows) {
    csv.push(
      [p.name, p.company, p.role, community, p.date, p.sent, p.received, p.url]
        .map(csvCell)
        .join(','),
    )
  }
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', csv.join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'network-directory.csv'
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Some browsers resolve a download after the click handler returns.
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

export function Directory({ network, ids, onSelect }: Props) {
  const [text, setText] = useState('')
  const [sort, setSort] = useState<Column>('date')
  const [asc, setAsc] = useState(false)
  const [number, setNumber] = useState(0)
  const [size, setSize] = useState(25)
  const [confirm, setConfirm] = useState(false)
  const [failed, setFailed] = useState(false)
  const grid = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const warning = useId()
  const entries = useMemo(() => {
    const selected = new Set(ids)
    const communities = new Map(network.groups.map((g) => [g.id, g]))
    return network.nodes
      .filter((p) => selected.has(p.id))
      .map((person) => {
        const g = communities.get(person.c)
        const community = g?.name ?? ''
        const search = normalize(
          [person.name, person.company, person.role, community, person.date, person.url].join(' '),
        )
        return { person, community, color: g?.color ?? '#99aabd', search }
      })
  }, [network, ids])
  const rows = useMemo(() => {
    const terms = normalize(text).trim().split(/\s+/).filter(Boolean)
    return entries
      .filter((row) => terms.every((term) => row.search.includes(term)))
      .sort((a, b) => compare(a, b, sort, asc))
  }, [entries, text, sort, asc])
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const page = Math.min(number, pages - 1)
  const first = page * size
  const end = Math.min(rows.length, first + size)
  function go(i: number) {
    setNumber(i)
    if (grid.current) grid.current.scrollTop = 0
  }
  function search(value: string) {
    setText(value)
    setConfirm(false)
    setFailed(false)
    go(0)
  }
  function order(key: Column) {
    setAsc(key === sort ? !asc : key !== 'date' && key !== 'messages')
    setSort(key)
    go(0)
  }
  const Direction = asc ? ArrowUp : ArrowDown
  const iconSize = 16
  return (
    <div className="lat-dir">
      <div className="ld-tools">
        <div className="ld-search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            ref={input}
            autoComplete="off"
            spellCheck={false}
            aria-label="Search names, roles, companies or groups"
            placeholder="Search people, companies, roles or groups"
            value={text}
            onChange={(e) => search(e.target.value)}
          />
          {text && (
            <button
              type="button"
              className="ld-icon"
              aria-label="Clear search"
              onClick={() => {
                search('')
                input.current?.focus()
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
        <span className="ld-total" role="status">
          {fmt(rows.length)} of {fmt(entries.length)} {entries.length === 1 ? 'person' : 'people'}
        </span>
        <button
          type="button"
          className="ld-export"
          aria-expanded={confirm}
          aria-controls={warning}
          disabled={!rows.length}
          onClick={() => {
            setConfirm(!confirm)
            setFailed(false)
          }}
        >
          <Download size={15} /> Export CSV
        </button>
      </div>
      <div id={warning} className="ld-warning" hidden={!confirm}>
        <LockKeyhole size={16} aria-hidden />
        <div role="status">
          {failed ? 'Download failed. Please retry. ' : ''}
          <strong>This file contains names and profile URLs.</strong> It also includes roles,
          companies, groups, connection dates and message counts. All {fmt(rows.length)}{' '}
          {rows.length === 1 ? 'match' : 'matches'} across all pages will be saved to your device.
          Keep this file private.
        </div>
        <div className="ld-decision">
          <button type="button" onClick={() => setConfirm(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="ld-export"
            disabled={!rows.length}
            onClick={() => {
              try {
                download(rows)
                setConfirm(false)
                setFailed(false)
              } catch {
                setFailed(true)
              }
            }}
          >
            Download CSV
          </button>
        </div>
      </div>
      <div className="ld-compact">
        <label>
          Sort by
          <select value={sort} onChange={(e) => order(e.target.value as Column)}>
            {columns.map((k) => (
              <option key={k} value={k}>
                {labels[k]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => order(sort)}
          aria-label={'Change to ' + (asc ? 'descending' : 'ascending') + ' order'}
        >
          <Direction size={15} />
          {asc ? 'Ascending' : 'Descending'}
        </button>
      </div>
      <div className="ld-grid" ref={grid}>
        <table aria-label="People in the current network view">
          <thead>
            <tr>
              {columns.map((k) => {
                const SortIcon = sort === k ? Direction : ChevronsUpDown
                return (
                  <th
                    scope="col"
                    key={k}
                    aria-sort={sort === k ? (asc ? 'ascending' : 'descending') : 'none'}
                  >
                    <button type="button" onClick={() => order(k)}>
                      {labels[k]}
                      <SortIcon size={13} />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.slice(first, end).map(({ person: p, community, color }) => (
              <tr key={p.id}>
                <th scope="row">
                  <button type="button" onClick={() => onSelect(p.id)} title={'Inspect ' + p.name}>
                    <span>{p.name || 'Unnamed profile'}</span>
                    <ArrowUpRight size={13} />
                  </button>
                </th>
                <td className="ld-firm">
                  <span>{p.company || '—'}</span>
                  {p.role && <small>{p.role}</small>}
                </td>
                <td className="ld-group">
                  <span>
                    <i style={{ backgroundColor: color }} />
                    {community || 'Ungrouped'}
                  </span>
                </td>
                <td className="ld-date">{connected(p.date)}</td>
                <td className="ld-msg">
                  <strong>{fmt(p.sent + p.received)}</strong>
                  <small>
                    {fmt(p.sent)} sent · {fmt(p.received)} received
                  </small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="ld-empty">
            {entries.length ? 'No matching profiles.' : 'No profiles in the current view.'}
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  search('')
                  input.current?.focus()
                }}
              >
                Clear search
              </button>
            )}
          </div>
        )}
      </div>
      <div className="ld-footer">
        <label>
          Rows per page
          <select
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value))
              go(0)
            }}
          >
            {[10, 25, 50, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <span aria-live="polite">
          {rows.length ? fmt(first + 1) + '–' + fmt(end) + ' of ' + fmt(rows.length) : '0 results'}
        </span>
        <nav aria-label="Directory pages">
          <button
            type="button"
            className="ld-icon"
            aria-label="First page"
            disabled={page === 0}
            onClick={() => go(0)}
          >
            <ChevronFirst size={iconSize} />
          </button>
          <button
            type="button"
            className="ld-icon"
            aria-label="Previous page"
            disabled={page === 0}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft size={iconSize} />
          </button>
          <span>
            {fmt(page + 1)} / {fmt(pages)}
          </span>
          <button
            type="button"
            className="ld-icon"
            aria-label="Next page"
            disabled={page === pages - 1}
            onClick={() => go(page + 1)}
          >
            <ChevronRight size={iconSize} />
          </button>
          <button
            type="button"
            className="ld-icon"
            aria-label="Last page"
            disabled={page === pages - 1}
            onClick={() => go(pages - 1)}
          >
            <ChevronLast size={iconSize} />
          </button>
        </nav>
      </div>
    </div>
  )
}
