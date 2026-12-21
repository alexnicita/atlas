import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  AlertCircle,
  Database,
  FileArchive,
  FileUp,
  LoaderCircle,
  LockKeyhole,
  X,
} from 'lucide-react'
import GraphWorker from './engine/worker?worker&inline'
import type { Request, Result } from './engine/worker'
import type { Network } from './types'
import type { Catalog } from './engine/catalog'
import { ArchiveView } from './components/ArchiveView'
import { Explorer } from './Explorer'
import { Modal } from './components/Modal'
import './style.css'

type Loaded = { network: Network; demo: boolean; resolution: number; warnings: string[] }
export function App() {
  const archiveId = useRef(0)
  const [archive, store] = useState<Catalog | null>(null)
  useEffect(() => () => archive?.worker.terminate(), [archive?.worker])
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const [drag, setDrag] = useState(false)
  const active = useRef<Worker | null>(null)
  const input = useRef<HTMLInputElement>(null)
  function cancel() {
    active.current?.terminate()
    active.current = null
    setBusy('')
  }
  function launch(request: Request) {
    cancel()
    setError('')
    setImporting(false)
    setBusy(request.kind === 'files' ? 'Reading the export locally…' : 'Building your map…')
    const fail = (message: string) => {
      cancel()
      setError(message)
    }
    try {
      const worker = new GraphWorker()
      active.current = worker
      worker.onerror = (e) => {
        e.preventDefault()
        if (active.current === worker)
          fail('The analysis worker stopped. Retry in a recent browser, or choose a smaller CSV.')
      }
      worker.onmessage = ({ data }: MessageEvent<Result>) => {
        if (active.current !== worker) return
        if ('progress' in data) {
          setBusy(data.progress)
          return
        }
        if ('error' in data) {
          fail(data.error)
          return
        }
        if ('stats' in data) {
          active.current = null
          worker.onmessage = null
          worker.onerror = null
          archiveId.current++
          store({ worker, stats: data.stats, warnings: data.warnings })
          setLoaded(null)
          setBusy('')
          return
        }
        cancel()
        if (request.kind === 'demo' || request.kind === 'files') store(null)
        const re = request.kind === 'recluster'
        setLoaded({
          network: data.network,
          demo: re ? !!loaded?.demo : request.kind === 'demo',
          warnings: re ? (loaded?.warnings ?? []) : data.warnings,
          resolution: re ? request.resolution : 1,
        })
      }
      worker.postMessage(request)
    } catch {
      fail('This browser blocked local analysis. Allow web workers or try the hosted version.')
    }
  }
  useEffect(() => {
    launch({ kind: 'demo' })
    return () => active.current?.terminate()
  }, [])
  function files(list: FileList | null) {
    if (list?.length) launch({ kind: 'files', files: Array.from(list) })
  }
  function clear() {
    cancel()
    setLoaded(null)
    store(null)
    launch({ kind: 'demo' })
  }
  const notices = loaded?.warnings ?? archive?.warnings ?? []
  let overlay: ReactNode = null
  if (busy)
    overlay = (
      <div className="veil">
        <div className="loading" role="status">
          <LoaderCircle className="turn" />
          <strong>{busy}</strong>
          <span>Everything stays in this tab.</span>
          <button className="muted-button" onClick={cancel}>
            Cancel
          </button>
        </div>
      </div>
    )
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        files(e.dataTransfer.files)
      }}
    >
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept=".zip,.csv"
        aria-label="Select LinkedIn export"
        onChange={(e) => {
          files(e.currentTarget.files)
          e.currentTarget.value = ''
        }}
      />
      {archive && (
        <div hidden={!!loaded} className="archive-container">
          <ArchiveView
            key={archiveId.current}
            source={archive}
            clear={clear}
            importData={() => setImporting(true)}
            openMap={(profiles) => launch({ kind: 'slice', profiles })}
          />
        </div>
      )}
      {loaded ? (
        <Explorer
          {...loaded}
          back={archive ? () => setLoaded(null) : undefined}
          onImport={() => setImporting(true)}
          onClear={clear}
          onResolution={(resolution) =>
            launch({ kind: 'recluster', profiles: loaded.network.nodes, resolution })
          }
        />
      ) : archive ? null : (
        <div className="welcome">
          <Database />
          <h1>Atlas</h1>
          <button className="primary" onClick={() => setImporting(true)}>
            Open an export
          </button>
          <button className="outline" onClick={clear}>
            Try the demo
          </button>
        </div>
      )}
      {overlay}
      {drag && (
        <div className="drop-cover">
          <FileArchive size={40} />
          Drop your export here
        </div>
      )}
      {importing && (
        <Modal
          title="Map your LinkedIn network"
          subtitle="Choose an export from this device."
          close={() => setImporting(false)}
          small
        >
          <button className="dropzone" onClick={() => input.current?.click()}>
            <FileUp size={32} />
            <strong>Drop a ZIP or choose files</strong>
            <span>Complete archive, or Connections.csv with optional messages.csv</span>
            <span className="primary">Choose files</span>
          </button>
          <div className="explainer">
            <h3>
              <LockKeyhole size={16} /> Your files stay here
            </h3>
            <p>
              Atlas processes the selected files in memory in this tab. It keeps names, roles,
              employers, profile URLs, dates and message counts in the map. It discards email
              addresses and message text. Clear the map or reload to start over.
            </p>
            <p>
              Up to 300,000 profiles. Above 15,000, start with a searchable overview and open
              smaller maps. ZIP up to 256 MiB, connections up to 96 MiB and messages up to 80 MiB.
              The importer expects English column names. For a larger export, unzip it first and
              select the CSVs together.
            </p>
            <a
              href="https://www.linkedin.com/mypreferences/d/download-my-data"
              target="_blank"
              rel="noreferrer"
            >
              Request your export from LinkedIn <ArrowUpRight size={14} />
            </a>
          </div>
        </Modal>
      )}
      {error && (
        <Modal
          title="Couldn't open this network"
          subtitle="Your previous map is unchanged."
          small
          close={() => setError('')}
        >
          <div className="explainer">
            <AlertCircle />
            <p role="alert">{error}</p>
            <button
              className="primary"
              onClick={() => {
                setError('')
                setImporting(true)
              }}
            >
              Choose another file
            </button>
          </div>
        </Modal>
      )}
      {notices.length ? (
        <div className="notice" role="status">
          <AlertCircle size={18} />
          <div>
            {notices.map((s) => (
              <p key={s}>{s}</p>
            ))}
          </div>
          <button
            className="icon"
            aria-label="Dismiss import notes"
            onClick={() =>
              loaded
                ? setLoaded({ ...loaded, warnings: [] })
                : archive && store({ ...archive, warnings: [] })
            }
          >
            <X size={16} />
          </button>
        </div>
      ) : null}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
