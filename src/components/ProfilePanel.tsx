import { useState } from 'react'
import { ArrowUpRight, ArrowLeft, ChevronRight, Route, X } from 'lucide-react'
import type { Edge, Mode, Network } from '../types'
import { matches, shortestPath } from '../engine/explore'

type Props = {
  network: Network
  id: number
  ids: number[]
  mode: Mode
  edges: Edge[]
  select: (id: number | null) => void
  path: number[]
  setPath: (ids: number[]) => void
  group: (id: number) => void
  company: (name: string) => void
}
export function ProfilePanel({
  network,
  id,
  ids,
  mode,
  edges,
  select,
  path,
  setPath,
  group,
  company,
}: Props) {
  const { nodes, groups } = network,
    n = nodes[id],
    g = groups[n.c]
  const [target, ask] = useState('')
  const [missing, miss] = useState(false)
  const neighbors = edges.filter((e) => e[0] === id || e[1] === id).sort((a, b) => b[2] - a[2])
  const suggestions = target.trim()
    ? ids.filter((i) => i !== id && matches(nodes[i], target)).slice(0, 7)
    : []
  function trace(other: number) {
    const p = shortestPath(nodes.length, edges, id, other)
    setPath(p)
    miss(!p.length)
    ask('')
  }
  function row(i: number, why: string, click = () => select(i)) {
    return (
      <button className="person-row" key={i} onClick={click}>
        <span className="swatch" style={{ background: groups[nodes[i].c].color }} />
        <span>
          <strong>{nodes[i].name}</strong>
          <small title={why}>{why}</small>
        </span>
        <ChevronRight size={15} />
      </button>
    )
  }
  return (
    <section className="profile" aria-label="Selected profile">
      <div className="panel-top">
        <button className="muted-button" onClick={() => select(null)}>
          <ArrowLeft size={15} />
          Overview
        </button>
        <button className="icon" aria-label="Close profile" onClick={() => select(null)}>
          <X size={17} />
        </button>
      </div>
      <div className="bio">
        <div className="avatar" style={{ color: g.color }}>
          {n.name
            .split(/\s+/)
            .slice(0, 2)
            .map((x) => Array.from(x)[0])
            .join('')
            .toUpperCase()}
        </div>
        <h2>{n.name}</h2>
        <p>{n.role || 'Role unavailable'}</p>
        {n.company && (
          <button className="text-link" onClick={() => company(n.company)}>
            {n.company}
          </button>
        )}
        <div className="bio-links">
          <button className="subtle" onClick={() => group(g.id)}>
            <i className="swatch" style={{ background: g.color }} />
            {g.name}
          </button>
          {n.url && (
            <a href={n.url} rel="noreferrer" target="_blank">
              Profile <ArrowUpRight size={14} />
            </a>
          )}
        </div>
      </div>
      <section className="slice">
        <h3>Contact history</h3>
        <dl>
          <dt>Connected</dt>
          <dd>{n.date || 'Unknown'}</dd>
          <dt>Sent / received{mode === 'messages' ? ' in view' : ''}</dt>
          <dd>
            {n.sent} / {n.received}
          </dd>
          <dt>Last message overall</dt>
          <dd>{n.last || 'No match'}</dd>
        </dl>
      </section>
      <section className="slice">
        <h3>Full similarity graph</h3>
        <dl>
          <dt>PageRank percentile</dt>
          <dd>{n.rank.toFixed(1)}</dd>
          <dt>Participation</dt>
          <dd>{n.bridge.toFixed(2)}</dd>
        </dl>
      </section>
      {mode === 'similarity' && neighbors.length > 0 && (
        <section className="slice">
          <h3>
            <Route size={15} /> Trace a similarity path
          </h3>
          <input
            className="field"
            value={target}
            onChange={(e) => {
              ask(e.target.value)
              miss(false)
            }}
            placeholder="Find another person in view"
            aria-label="Path destination"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && suggestions.length) trace(suggestions[0])
            }}
            autoComplete="off"
            spellCheck={false}
          />
          {suggestions.map((i) => row(i, nodes[i].company, () => trace(i)))}
          {target.trim() && !suggestions.length && <small>No matching profile in view.</small>}
          {missing && <small>No path in this view. Try widening your filters.</small>}
          {!!path.length && (
            <div className="path">
              <button className="text-link" onClick={() => setPath([])}>
                Clear path
              </button>
              {path.map((i, k) => {
                const previous = path[k - 1]
                const edge =
                  k &&
                  edges.find(([a, b]) => (a === i && b === previous) || (b === i && a === previous))
                return (
                  <div key={i}>
                    {edge ? (
                      <div className="reason">
                        {edge[3]} · {edge[2].toFixed(2)}
                      </div>
                    ) : null}
                    {row(i, nodes[i].company)}
                  </div>
                )
              })}
              <small>
                This chain follows profile similarities. It does not establish who knows whom.
              </small>
            </div>
          )}
        </section>
      )}
      {mode !== 'messages' && (
        <section className="slice">
          <h3>Neighbors in view · {neighbors.length}</h3>
          {neighbors
            .slice(0, 100)
            .map(([a, b, w, reason]) => row(a === id ? b : a, reason + ' · ' + w.toFixed(2)))}
          {neighbors.length > 100 && <small>Showing the 100 strongest links.</small>}
        </section>
      )}
    </section>
  )
}
