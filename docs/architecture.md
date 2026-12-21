# Atlas architecture

Atlas is a static browser application. React manages the visible map or archive overview. Web workers parse files, compute summaries and prepare map layouts. See [How Atlas builds a network](methods.md) for definitions and limits.

## Follow an import

```mermaid
flowchart TD
  A[Selected files] --> B[Parse in worker]
  B --> C{Profile count}
  C -->|Up to 15,000| D[Build map]
  C -->|Over 15,000| E[Retain catalog worker]
  E --> F[Full network overview]
  F -->|Search and filter| E
  E -->|Selected range| G[New map worker]
  G --> D
  D --> H[Groups, scores and layouts]
  H --> I[Explorer]
```

[App](../src/main.tsx) starts with the seeded demo. A [worker](../src/engine/worker.ts) sends progress, then a map, overview or error. Completed map jobs release their workers. Changing resolution reruns analysis on the current map’s profiles without reopening the files.

For more than 15,000 profiles, the import worker stays alive and keeps the complete profile list in memory. The [overview](../src/engine/overview.ts) uses frequency tables and union-find to count exact employer and whole-title matches and connected components without allocating the pairs. It returns totals, the top 20 employers and titles, and counts by connection year.

[ArchiveView](../src/components/ArchiveView.tsx) queries the [catalog](../src/engine/catalog.ts) with a sequence number to ignore stale replies. The worker caches the latest selection and returns 32 directory rows per page. Opening a map requests up to 15,000 matching profiles in file order. IDs start at zero within each slice. A separate worker analyzes that slice while the catalog remains available for the next selection. Clearing or replacing the import, or unmounting the app, terminates the retained worker.

### What crosses the worker boundary

[The importer](../src/engine/import.ts) accepts a ZIP or loose CSVs. It checks the archive directory and inflates only the selected connections and messages entries. It decodes UTF-8, finds the header in the first 50 nonempty rows and reads CSV rows with Papa Parse. The importer accepts up to 300,000 profiles. Each CSV allows 350,000 nonempty rows including the header. Uncompressed limits are 96 MiB for connections and 80 MiB for messages.

- The [profile contract](../src/types.ts) retains a name, organization, title, canonical profile URL where available, connection date and activity summaries. File contents, email columns and message bodies stay out of the result.
- Messages require a single common account across eligible pairs. The importer joins the other endpoint by canonical URL, excludes group threads and aggregates by UTC month. If the message rows are malformed, the app can still show the connections with a warning. A rejected archive fails before this step.
- Treat all fields as untrusted. Keep error messages independent of source values. If you add a field, check the worker response, search index, visible labels and [directory export](../src/components/Directory.tsx). The exported CSV is a separate file containing identifiable information.

## Graph and computation

[Analysis](../src/engine/analyze.ts) builds one undirected similarity graph per map. A profile ID indexes the node and layout arrays. Each edge appears once for drawing and twice in the adjacency lists, once per direction. Titles and employers provide evidence for edges. Activity drives the Messages view independently.

The graph kernel computes weighted Louvain assignments and raw PageRank. TypeScript then names and combines groups, calculates displayed metrics and prepares layouts. The two implementations share the same edge order and seeds. Preserve iteration order when changing graph storage because it can affect tie breaking.

| Step     | Contract                                                                                                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prepare  | [The adapter](../src/engine/accelerate.ts) decodes the embedded module and creates a fresh instance. Rust allocates buffers through `prepare`.                                          |
| Transfer | JavaScript writes compressed sparse rows in adjacency order. Offsets and neighbor indices use 32-bit unsigned integers. Weights use 64-bit floats. No profile strings enter the kernel. |
| Compute  | [Rust](../wasm/atlas.rs) validates the graph and resolution before computing labels and ranks. The module has no host imports.                                                          |
| Return   | The adapter reads the memory buffer again after `run`, since allocation can grow memory, and copies the results into JavaScript arrays.                                                 |

Automatic selection falls back to JavaScript when WebAssembly cannot initialize or the graph exceeds kernel capacity. A rejected graph during computation raises an error. Explicit `wasm` mode also surfaces initialization and capacity failures. Check `network.meta.engine` when testing which backend ran.

## Views and rendering

[Layout](../src/engine/layout.ts) computes coordinates for all three views in the worker. For up to 1,000 profiles the similarity view uses a D3 force simulation. Larger graphs exchange positions within packed communities when a swap reduces weighted squared edge length. The employer view switches from force-based separation to circle packing at the same threshold. A missing position means that profile has no mark in that view.

[Explorer](../src/Explorer.tsx) applies [filters and path queries](../src/engine/explore.ts) to the result. Ordinary filters preserve the full layout. A date range in Messages recalculates sent and received counts from monthly activity. Other views use the connection month. The message hub uses an extra ID equal to the profile count. Keep it out of ordinary profile lookups.

[NetworkMap](../src/components/NetworkMap.tsx) creates a canvas and painter on mount. WebGL 2 uses Three.js points and line segments. If a WebGL 2 context is unavailable, Canvas 2D uses the same projection, picking and label placement. The 2D/3D view control changes the projection independently of this backend choice.

- Geometry changes rebuild buffers. Selection and path changes update styling. Camera movement uses the display transform.
- A resize observer tracks the container. The map schedules drawing through animation frames and exposes fit and zoom controls through a ref.
- On unmount, disposal disconnects the observer, cancels the frame, clears the controls and host, and releases geometries, materials and the WebGL renderer.

## Distribution

Vite bundles the worker inline. [The packaging script](../scripts/portable.mjs) keeps the hosted site in `dist/` and inlines the script, styles, icon and notices in `dist/Atlas.html`. Both production versions set a content security policy with `connect-src 'none'`. The standalone version authorizes its inline script by hash. The policy permits WebAssembly compilation and the URLs Vite uses to start the bundled worker.

The hosted site requests its own assets. External links and downloads are user actions that can take information outside the tab. For a release test, follow the [maintainer checklist](maintainers.md) with fictional data.
