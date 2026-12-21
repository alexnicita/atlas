import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Activity,
  Camera,
  Github,
  Palette,
  Cpu,
  Scan,
  ArrowLeft,
  ArrowRight,
  Building2,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  CircleHelp,
  Compass,
  FileUp,
  GitFork,
  LockKeyhole,
  Maximize,
  MessagesSquare,
  Minus,
  Orbit,
  PanelLeft,
  Plus,
  Rotate3D,
  Search,
  Settings2,
  Tags,
  Trash2,
  UsersRound,
  Waypoints,
  X,
} from 'lucide-react'
import type { Network, Mode } from './types'
import { NetworkMap, type MapControls } from './components/NetworkMap'
import { Timeline } from './components/Timeline'
import { Patterns } from './components/Patterns'
import { Directory } from './components/Directory'
import { Modal } from './components/Modal'
import { ProfilePanel } from './components/ProfilePanel'
import {
  defaults,
  searchProfiles,
  shortestPath,
  sliceNetwork,
  type Filters,
} from './engine/explore'

interface Props {
  network: Network
  back?: () => void
  demo: boolean
  resolution: number
  onResolution: (n: number) => void
  onClear: () => void
  onImport: () => void
}
type Panel = 'about' | 'patterns' | 'people' | 'filters' | null
const views = [
  [
    'similarity',
    'Similarity',
    Waypoints,
    'Modeled links from similar job titles or the same employer',
  ],
  ['companies', 'Employers', Building2, 'Shared employer names on profiles'],
  ['messages', 'Messages', MessagesSquare, 'Your direct messages with matched contacts'],
] as const
const fmt = (n: number) => n.toLocaleString()
const sizes = {
  messages: 'Message volume',
  rank: 'PageRank percentile',
  bridge: 'Participation',
  uniform: 'Uniform',
}
const historyTypes = {
  all: 'All contacts',
  any: 'With messages',
  both: 'Two-way only',
  sent: 'Sent only',
  received: 'Received only',
  none: 'No message match',
}
function Tool({
  title,
  click,
  children,
  active,
  disabled = false,
}: {
  title: string
  click: () => void
  children: ReactNode
  active?: boolean
  disabled?: boolean
}) {
  return (
    <button
      className="icon"
      aria-label={title}
      title={title}
      onClick={click}
      aria-pressed={active}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
export function Explorer({
  network,
  back,
  demo,
  resolution,
  onResolution,
  onImport,
  onClear,
}: Props) {
  const [mode, change] = useState<Mode>('similarity')
  const [filters, set] = useState<Filters>(defaults)
  const [focus, select] = useState<number | null>(null)
  const [hover, highlight] = useState<number | null>(null)
  const [path, trace] = useState<number[]>([])
  const [analysisTab, tab] = useState(0)
  const [panel, open] = useState<Panel>(null)
  const [sidebar, show] = useState(() => !matchMedia('(max-width:830px)').matches)
  const [spin, rotate] = useState(false)
  const [labels, name] = useState(true)
  const [paint, styleMap] = useState(false)
  const [scale, scaleNodes] = useState(1)
  const [opacity, setOpacity] = useState(0.55)
  const [immersive, expand] = useState(false)
  const paintBox = useRef<HTMLDivElement>(null)
  const [edges, lines] = useState(true)
  const [is3D, dimension] = useState(true)
  const [sizeBy, size] = useState<keyof typeof sizes>('messages')
  const [query, search] = useState('')
  const [cursor, move] = useState(0)
  const [granularity, tune] = useState(resolution)
  const controls = useRef<MapControls | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const view = useMemo(() => sliceNetwork(network, mode, filters), [network, mode, filters])
  const { nodes, groups, meta } = network
  const { ids, eligible, byGroup, mapNetwork, visible } = view
  const person = focus !== null && visible.has(focus) ? focus : null
  const anyHistory = useMemo(() => nodes.some((n) => n.sent + n.received > 0), [nodes])
  const noCompanies = mode === 'companies' && !network.layout.companies.some(Boolean)
  const isMessage = mode === 'messages'
  const counts = useMemo(() => {
    const bins = groups.map(() => 0)
    for (const n of nodes) bins[n.c]++
    return bins
  }, [nodes, groups])
  const max = Math.max(1, ...counts)
  const narrow = () => window.matchMedia('(max-width:830px)').matches
  const hasFilters = Object.keys(defaults).some(
    (k) => filters[k as keyof Filters] !== defaults[k as keyof Filters],
  )
  function apply(values: Partial<Filters>, reset = false) {
    set((old) => ({ ...(reset ? defaults : old), ...values }))
    select(null)
    trace([])
    highlight(null)
  }
  function choose(id: number | null) {
    if (id !== null && !visible.has(id)) {
      change('similarity')
      set(defaults)
    }
    open(null)
    search('')
    trace([])
    highlight(null)
    select(id)
    rotate(false)
    show(id !== null || !narrow())
  }
  function pickGroup(g: number) {
    apply({ group: filters.group === g ? null : g, pair: null, crossGroup: false, company: '' })
    if (narrow()) show(false)
  }
  function reset() {
    apply({}, true)
    search('')
    open(null)
    if (narrow()) show(false)
  }
  function switchMode(m: Mode) {
    if (mode === m) return
    change(m)
    reset()
    rotate(false)
  }
  const { top: results, count: matching } = useMemo(
    () => searchProfiles(nodes, query),
    [query, nodes],
  )
  function focusMap() {
    styleMap(false)
    expand(!immersive)
    show(immersive && !narrow())
  }
  function saveMap() {
    rotate(false)
    if (
      demo ||
      window.confirm(
        'This image may identify your contacts, their employers and communities. Save a PNG to this device?',
      )
    ) {
      styleMap(false)
      controls.current?.snapshot()
    }
  }
  function resetDisplay() {
    scaleNodes(1)
    setOpacity(0.55)
    lines(true)
    name(true)
    size('messages')
  }
  useEffect(() => {
    if (!paint) return
    const dismiss = (e: PointerEvent) => {
      if (e.target instanceof Node && !paintBox.current?.contains(e.target)) styleMap(false)
    }
    window.addEventListener('pointerdown', dismiss)
    return () => window.removeEventListener('pointerdown', dismiss)
  }, [paint])
  function fitSearch() {
    if (!query.trim() || !results.length) return
    change('similarity')
    apply({ term: query.trim() }, true)
    search('')
    box.current?.blur()
    if (narrow()) show(false)
  }
  useEffect(() => {
    set(defaults)
    change('similarity')
    select(null)
    trace([])
    highlight(null)
    search('')
    show(!narrow())
    styleMap(false)
    expand(false)
    open(null)
    rotate(false)
    tune(resolution)
  }, [network, resolution])
  // Public deep links select a fixed fictional example. Never put an import or
  // a search term in history, and ignore hash changes while using personal data.
  useEffect(() => {
    if (!demo || resolution !== 1) return
    const jump = () => {
      const key = window.location.hash.slice(1)
      const idx = ['chord', 'matrix', 'roles', 'cohorts'].indexOf(key)
      if (!['employers', 'messages', 'similarity', 'path'].includes(key) && idx === -1) return
      apply({}, true)
      show(!narrow())
      change(key === 'employers' ? 'companies' : key === 'messages' ? 'messages' : 'similarity')
      size(key === 'employers' ? 'uniform' : key === 'messages' ? 'messages' : 'rank')
      if (key === 'path' && network.nodes.length > 327) {
        select(327)
        trace(shortestPath(network.nodes.length, network.edges, 327, 189))
        show(true)
      }
      tab(Math.max(0, idx))
      open(idx >= 0 ? 'patterns' : null)
    }
    jump()
    window.addEventListener('hashchange', jump)
    return () => window.removeEventListener('hashchange', jump)
  }, [network, demo, resolution])
  useEffect(() => {
    const mq = matchMedia('(max-width:830px)')
    const responsive = () => show(!mq.matches)
    mq.addEventListener('change', responsive)
    return () => mq.removeEventListener('change', responsive)
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        document.querySelector('dialog[open]') ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target instanceof HTMLElement && e.target.matches('input, select, textarea'))
      )
        return
      switch (e.key.toLowerCase()) {
        case '/':
          e.preventDefault()
          if (immersive) {
            focusMap()
            requestAnimationFrame(() => box.current?.focus())
          } else box.current?.focus()
          break
        case 'm':
          focusMap()
          break
        case 'escape':
          if (paint) styleMap(false)
          else if (focus !== null) choose(null)
          else if (immersive) focusMap()
          else reset()
          break
        case 'l':
          name((v) => !v)
          break
        case 'f':
          controls.current?.fit()
          break
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function setPanel(p: Panel) {
    tab(0)
    styleMap(false)
    tune(resolution)
    open(p)
    rotate(false)
    search('')
    highlight(null)
  }
  const groupName = filters.group !== null ? groups[filters.group]?.name : ''
  const chips = [
    groupName,
    filters.company,
    filters.term,
    filters.pair?.map((i) => groups[i]?.name).join(' ↔ '),
    filters.history !== 'all' && historyTypes[filters.history],
    filters.weight > 0 && 'Weight ≥ ' + filters.weight.toFixed(2),
    filters.hideIsolates && 'Linked only',
    filters.crossGroup && 'Across communities',
    filters.rank > 0 && 'PageRank ≥ ' + filters.rank + 'th percentile',
  ].filter(Boolean)
  const caption = views.find((v) => v[0] === mode)![3]
  const groupActions = (g: number) => {
    open(null)
    change('similarity')
    apply({ group: g }, true)
    if (narrow()) show(false)
  }
  return (
    <>
      <header className="mast" hidden={immersive}>
        <div className="brand">
          {back && (
            <button
              className="icon"
              title="Back to full network"
              aria-label="Back to full network"
              onClick={back}
            >
              <ArrowLeft />
            </button>
          )}
          <img
            width={37}
            height={37}
            alt=""
            src={document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href}
          />
          <h1>Atlas</h1>
          {back ? (
            <button className="text-link back-archive" onClick={back}>
              Full network
            </button>
          ) : (
            <a
              className="source"
              href="https://github.com/alexnicita/atlas"
              target="_blank"
              rel="noreferrer"
              title="Atlas on GitHub"
              aria-label="Atlas on GitHub"
            >
              <Github size={16} />
            </a>
          )}
        </div>
        <div
          className="searchbox"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) search('')
          }}
        >
          <Search size={17} />
          <input
            type="search"
            ref={box}
            value={query}
            role="combobox"
            placeholder="Find a person, role or company"
            aria-label="Search the full network"
            aria-expanded={!!query.trim()}
            aria-controls="matches"
            aria-activedescendant={query.trim() && results.length ? 'match' + cursor : undefined}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              search(e.target.value)
              move(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                search('')
                box.current?.blur()
                return
              }
              if (!results.length) return
              const length = Math.min(6, results.length)
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                move((cursor + (e.key === 'ArrowDown' ? 1 : -1) + length) % length)
              }
              if (e.key === 'Enter') {
                if (e.shiftKey) fitSearch()
                else {
                  choose(results[cursor]?.id ?? null)
                  box.current?.blur()
                }
              }
            }}
          />
          <kbd>/</kbd>
          {!!query.trim() && (
            <div className="matches">
              <div id="matches" role="listbox" aria-label="Search results">
                {results.slice(0, 6).map((n, i) => (
                  <button
                    key={n.id}
                    id={'match' + i}
                    className="person-row"
                    role="option"
                    aria-selected={cursor === i}
                    onClick={() => choose(n.id)}
                  >
                    <i className="swatch" style={{ background: groups[n.c].color }} />
                    <span>
                      <strong>{n.name}</strong>
                      <small>
                        {[n.role, n.company].filter(Boolean).join(' · ') || 'No role listed'}
                      </small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
              {results.length ? (
                <button className="text-link map-results" onClick={fitSearch}>
                  Map all {fmt(matching)} results <ArrowRight size={15} />
                </button>
              ) : (
                <small>No profiles match this search.</small>
              )}
            </div>
          )}
        </div>
        <nav>
          <Tool click={() => setPanel('about')} title="About & keyboard shortcuts">
            <CircleHelp />
          </Tool>
          <button
            className="quiet"
            title="People in view"
            aria-label="People in view"
            onClick={() => setPanel('people')}
          >
            <UsersRound />
            <span>People</span>
          </button>
          <button
            className="quiet"
            title="Explore network patterns"
            aria-label="Explore network patterns"
            onClick={() => setPanel('patterns')}
          >
            <ChartNoAxesCombined />
            <span>Patterns</span>
          </button>
          <button className="primary" onClick={onImport}>
            <FileUp />
            Import<span> data</span>
          </button>
        </nav>
      </header>
      <main className="explorer">
        {sidebar && (
          <aside className="side">
            {person !== null ? (
              <ProfilePanel
                key={person}
                network={mapNetwork}
                mode={mode}
                id={person}
                ids={ids}
                edges={view.edges}
                select={choose}
                group={groupActions}
                company={(company) => {
                  change('similarity')
                  apply({ company }, true)
                  if (narrow()) show(false)
                }}
                path={path}
                setPath={trace}
              />
            ) : (
              <>
                <div className="summary">
                  <div className="source-row">
                    <span className={'badge ' + (demo ? 'demo' : '')}>
                      <span />
                      {demo ? 'Sample network' : back ? 'Selected range' : 'Local import'}
                    </span>
                    <button
                      className="icon side-close"
                      onClick={() => show(false)}
                      aria-label="Close sidebar"
                    >
                      <X />
                    </button>
                    {hasFilters && (
                      <button className="text-link" onClick={reset}>
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="count">
                    {fmt(ids.length)}{' '}
                    <span>
                      {ids.length !== nodes.length ? 'of ' + fmt(nodes.length) : ''}{' '}
                      {ids.length === 1 ? 'person' : 'people'}
                    </span>
                  </div>
                  <div className="metrics">
                    <div>
                      <strong>{fmt(isMessage ? view.messages : view.edges.length)}</strong>
                      <span>
                        {isMessage
                          ? 'Direct messages'
                          : mode === 'companies'
                            ? 'Employer links'
                            : 'Similarity links'}
                      </span>
                    </div>
                    <div>
                      <strong>{anyHistory ? fmt(view.twoWay) : '—'}</strong>
                      <span>Two-way chats</span>
                    </div>
                  </div>
                </div>
                <div className="community-head">
                  <h2>Communities</h2>
                  <span>{groups.length}</span>
                </div>
                <div className="communities">
                  {groups.map((g, i) => {
                    const active = filters.group === i || !!filters.pair?.includes(i)
                    return (
                      <button
                        key={g.id}
                        aria-pressed={active}
                        className="community"
                        title={g.terms.join(' · ') || g.name}
                        onClick={() => pickGroup(i)}
                      >
                        <i className="swatch" style={{ background: g.color }} />
                        <span>{g.name}</span>
                        <b>{fmt(byGroup[i])}</b>
                        <span className="stripe">
                          <i
                            style={{ background: g.color, width: (byGroup[i] * 100) / max + '%' }}
                          />
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div className="side-footer">
                  {demo ? (
                    <>
                      <span>
                        <LockKeyhole size={15} /> Private by design
                      </span>
                      <p>This demo is fictional. Open an export to explore your own network.</p>
                      <button className="text-link" onClick={onImport}>
                        Choose local files <ArrowRight size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span>
                        <LockKeyhole size={15} /> Only in this tab
                      </span>
                      <p>Reloading clears this import.</p>
                      <button className="text-link" onClick={onClear}>
                        <Trash2 size={14} /> Clear data & return to demo
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </aside>
        )}
        <section className="workspace">
          <div className="toolbar">
            <Tool click={() => show(!sidebar)} title="Toggle sidebar" active={sidebar}>
              <PanelLeft />
            </Tool>
            <div className="segment" aria-label="Network view" role="group">
              {views.map(([key, label, Icon]) => (
                <button aria-pressed={key === mode} key={key} onClick={() => switchMode(key)}>
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
            <div className="grow" />
            <button
              className="outline filters"
              onClick={() => setPanel('filters')}
              aria-label="Filters and clustering"
              title="Filters and clustering"
            >
              <Settings2 />
              <span>Filters</span>
              {hasFilters && <i />}
            </button>
            <div className="segment dimensions">
              {[false, true].map((d) => (
                <button
                  key={String(d)}
                  aria-pressed={is3D === d}
                  onClick={() => {
                    dimension(d)
                    rotate(false)
                  }}
                >
                  {d ? '3D' : '2D'}
                </button>
              ))}
            </div>
          </div>
          <div
            className="stage"
            onPointerDown={(e) => {
              if (spin && (e.target as Element).closest('.atlas-map')) rotate(false)
            }}
          >
            <NetworkMap
              network={mapNetwork}
              mode={mode}
              ids={ids}
              edges={view.edges}
              selected={person}
              path={path}
              highlight={hover}
              is3D={is3D}
              nodeScale={scale}
              edgeOpacity={opacity}
              showLabels={labels}
              showEdges={edges}
              spinning={spin}
              sizeBy={sizeBy}
              onSelect={choose}
              onGroup={pickGroup}
              onCompany={(company) => apply({ company, group: null })}
              controls={controls}
            />
            <div className="overlay-label">{caption}</div>
            {chips.length > 0 && (
              <button className="active-filter" title="Clear filters" onClick={reset}>
                <span>{chips.join(' · ')}</span>
                <X size={14} />
              </button>
            )}
            {demo && <div className="mobile-badge">Fictional demo</div>}
            {!ids.length && (
              <div className="empty">
                <Compass size={32} />
                <h2>
                  {isMessage && !anyHistory
                    ? 'No matched messages'
                    : noCompanies
                      ? 'No shared employers'
                      : 'No profiles in this view'}
                </h2>
                <p>
                  {isMessage && !anyHistory
                    ? 'Select messages.csv together with Connections.csv or use the full export.'
                    : noCompanies
                      ? 'No two profiles list the same identifiable company.'
                      : 'Try a wider date range or fewer filters.'}
                </p>
                {isMessage && !anyHistory ? (
                  <button className="primary" onClick={onImport}>
                    Choose files
                  </button>
                ) : noCompanies ? (
                  <button className="outline" onClick={() => switchMode('similarity')}>
                    Return to similarity
                  </button>
                ) : (
                  <button className="outline" onClick={reset}>
                    Reset filters
                  </button>
                )}
              </div>
            )}
            <div className="map-actions" ref={paintBox}>
              <Tool title="Focus mode (M)" active={immersive} click={focusMap}>
                <Scan />
              </Tool>
              <Tool title="Save map as PNG" disabled={!ids.length} click={saveMap}>
                <Camera />
              </Tool>
              <Tool title="Map appearance" active={paint} click={() => styleMap(!paint)}>
                <Palette />
              </Tool>
              {paint && (
                <div className="paint-box settings" role="region" aria-label="Map appearance">
                  <div className="paint-head">
                    <h3>Map appearance</h3>
                    <button className="text-link" onClick={resetDisplay}>
                      Reset
                    </button>
                    <Tool title="Close appearance" click={() => styleMap(false)}>
                      <X />
                    </Tool>
                  </div>
                  <label>
                    Size people by
                    <select
                      className="field"
                      value={sizeBy}
                      onChange={(e) => size(e.target.value as keyof typeof sizes)}
                    >
                      {Object.entries(sizes).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Node size <output>{Math.round(scale * 100)}%</output>
                    <input
                      type="range"
                      min=".5"
                      max="2"
                      step=".05"
                      value={scale}
                      onChange={(e) => scaleNodes(+e.target.value)}
                    />
                  </label>
                  <label>
                    Link intensity <output>{Math.round(opacity * 100)}%</output>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".05"
                      value={opacity}
                      onChange={(e) => {
                        setOpacity(+e.target.value)
                        lines(true)
                      }}
                    />
                  </label>
                  <div className="toggle-row">
                    <label>
                      <input
                        type="checkbox"
                        checked={edges}
                        onChange={(e) => lines(e.target.checked)}
                      />{' '}
                      Links
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={labels}
                        onChange={(e) => name(e.target.checked)}
                      />{' '}
                      Labels
                    </label>
                  </div>
                </div>
              )}
            </div>
            <div className="tools">
              <Tool title="Zoom in" click={() => controls.current?.zoom(1.35)}>
                <Plus />
              </Tool>
              <Tool title="Zoom out" click={() => controls.current?.zoom(1 / 1.35)}>
                <Minus />
              </Tool>
              <Tool title="Fit network (F)" click={() => controls.current?.fit()}>
                <Maximize />
              </Tool>
              <hr />
              <Tool
                title="Rotate automatically"
                disabled={!is3D}
                active={spin}
                click={() => rotate(!spin)}
              >
                <Rotate3D />
              </Tool>
              <Tool title="Toggle labels (L)" active={labels} click={() => name(!labels)}>
                <Tags />
              </Tool>
            </div>
            <div className="map-key">
              <span>
                <Orbit size={14} /> {is3D ? 'Drag to orbit · Shift-drag to pan' : 'Drag to pan'} ·
                Scroll to zoom
              </span>
              <span>
                <Activity size={14} /> {sizes[sizeBy]}
                {sizeBy === 'uniform' ? '' : ' · node size'}
              </span>
            </div>
          </div>
          <div className="time" hidden={immersive}>
            <Timeline
              key={mode}
              network={network}
              mode={mode}
              ids={eligible}
              range={filters.range}
              onChange={(range) => apply({ range })}
            />
          </div>
        </section>
      </main>
      {panel === 'filters' && (
        <Modal
          title="Filters & clustering"
          subtitle="Explore a subset or recompute the full model."
          close={() => open(null)}
          small
        >
          <div className="settings">
            <label>
              Message history
              <select
                className="field"
                value={filters.history}
                onChange={(e) => apply({ history: e.target.value as Filters['history'] })}
              >
                {Object.entries(historyTypes).map(([k, v]) => (
                  <option
                    value={k}
                    key={k}
                    disabled={(isMessage && k === 'none') || (!anyHistory && k !== 'all')}
                  >
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Size people by
              <select
                className="field"
                value={sizeBy}
                onChange={(e) => size(e.target.value as keyof typeof sizes)}
              >
                {Object.entries(sizes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {mode === 'similarity' && (
              <label>
                Minimum link weight <output>{filters.weight.toFixed(2)}</output>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step=".05"
                  value={filters.weight}
                  onChange={(e) => apply({ weight: Number(e.target.value) })}
                />
              </label>
            )}
            <div className="toggle-row">
              <label>
                <input type="checkbox" checked={edges} onChange={(e) => lines(e.target.checked)} />{' '}
                Show links
              </label>
              {!isMessage && (
                <label>
                  <input
                    type="checkbox"
                    checked={filters.hideIsolates}
                    onChange={(e) => apply({ hideIsolates: e.target.checked })}
                  />{' '}
                  Hide isolated people
                </label>
              )}
            </div>
            {mode === 'similarity' && (
              <>
                <div className="toggle-row">
                  <label>
                    <input
                      type="checkbox"
                      checked={filters.crossGroup}
                      onChange={(e) =>
                        apply({ crossGroup: e.target.checked, group: null, pair: null })
                      }
                    />{' '}
                    Only links across communities
                  </label>
                </div>
                <label>
                  Minimum PageRank percentile <output>{filters.rank || 'Any'}</output>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={filters.rank}
                    onChange={(e) => apply({ rank: +e.target.value })}
                  />
                </label>
              </>
            )}
            <section className="cluster">
              <h3>
                <GitFork size={16} /> Louvain resolution
              </h3>
              <p>
                Lower values favor broader groups. Higher values favor smaller ones. Rebuilding
                resets filters and keeps your import local.
              </p>
              <div className="resolution">
                {[0.6, 1, 1.6, 2.4].map((v, i) => (
                  <button
                    className="outline"
                    key={v}
                    aria-pressed={granularity === v}
                    onClick={() => tune(v)}
                  >
                    {['Broad', 'Balanced', 'Detailed', 'Fine'][i]}
                    <small>{v.toFixed(1)}</small>
                  </button>
                ))}
              </div>
              <small>
                {groups.length} displayed groups · modularity {meta.modularity.toFixed(3)} at{' '}
                {resolution.toFixed(1)}
              </small>
            </section>
            <div className="settings-end">
              <button
                className="muted-button"
                onClick={() => {
                  resetDisplay()
                  tune(resolution)
                  reset()
                }}
              >
                Reset display
              </button>
              <button
                className="primary"
                onClick={() => {
                  if (granularity !== resolution) onResolution(granularity)
                  open(null)
                }}
              >
                <Check size={15} />
                {granularity === resolution ? 'Done' : 'Rebuild map'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {panel === 'patterns' && (
        <Modal
          title="Network patterns"
          subtitle={back ? 'Selected range · all dates' : 'All profiles · full date range'}
          close={() => open(null)}
        >
          <Patterns
            initialTab={analysisTab}
            network={network}
            onSelect={(i) => {
              change('similarity')
              apply({}, true)
              choose(i)
            }}
            onGroup={groupActions}
            onPair={(a, b) => {
              change('similarity')
              apply({ pair: [a, b] }, true)
              open(null)
              if (narrow()) show(false)
            }}
          />
        </Modal>
      )}
      {panel === 'people' && (
        <Modal title="People in view" subtitle="Current map and filters" close={() => open(null)}>
          <Directory network={mapNetwork} ids={ids} onSelect={choose} />
        </Modal>
      )}
      {panel === 'about' && (
        <Modal
          title="How to read Atlas"
          subtitle={demo ? 'Fictional demo network' : 'Your local import'}
          close={() => open(null)}
          small
        >
          <div className="explainer">
            <h3>What links mean</h3>
            <p>
              The export does not reveal friendships between your contacts. Similarity uses weighted
              job title terms and employer matches. Select a person to inspect the evidence. A path
              minimizes total inverse weight. It cannot verify an introduction.
            </p>
            <h3>What changes across views</h3>
            <p>
              Employers groups people by the company listed on their profiles. Large companies show
              a subset of possible links. The timeline filters both maps by connection month.
              Undated profiles only appear at full range.
            </p>
            <p>
              Messages is centered on you. It counts matched direct records by UTC month. Spam,
              drafts, ambiguous threads and groups are excluded. “Two-way” requires messages in both
              directions. Other views show full-history message counts.
            </p>
            <h3>How the graph is built</h3>
            <p>
              Weighted Louvain groups similar profiles. Small groups may be combined. PageRank
              describes centrality on the full similarity graph. Participation measures how evenly
              weighted links span the displayed groups. Neither score measures social influence.
              Layout depth helps visually separate points.
            </p>
            <p>
              {fmt(meta.components)} components · {fmt(meta.largest)} people in the largest ·{' '}
              {fmt(meta.isolates)} isolated · {meta.modularity.toFixed(3)} modularity
            </p>
            <p className="engine-status">
              <Cpu size={16} />{' '}
              {meta.engine === 'wasm' ? 'Rust · WebAssembly' : 'JavaScript fallback'} · local worker
            </p>
            <h3>Keyboard</h3>
            <p>
              <kbd>M</kbd> Focus mode &nbsp; <kbd>/</kbd> Search &nbsp; <kbd>F</kbd> Fit &nbsp;{' '}
              <kbd>L</kbd> Labels &nbsp; <kbd>Esc</kbd> Dismiss selection. Press Shift + Enter in
              search to map all matches. Use People for a keyboard-accessible table.
            </p>
            <a href="https://github.com/alexnicita/atlas" target="_blank" rel="noreferrer">
              Source and methods <ArrowRight size={14} />
            </a>
          </div>
        </Modal>
      )}
    </>
  )
}
