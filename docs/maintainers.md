# Maintaining Atlas

Use the [contributor guide](../CONTRIBUTING.md) for local setup and the [architecture guide](architecture.md) to locate the relevant code. The public repository is [alexnicita/atlas](https://github.com/alexnicita/atlas).

## Triage an issue

Start with the release or commit, browser and operating system, expected behavior and shortest reproduction. Ask for a demo interaction or **entirely invented rows**. Replacing names in a real export can leave identifying URLs, companies, dates or conversations.

| Symptom                            | First check                                                                                                                                                                 |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing profiles or message counts | Compare a tiny loose CSV with the same rows inside a ZIP. Check headers, URL normalization, warnings and whether two distinct direct conversations identify the same owner. |
| Surprising group or path           | Record the resolution and active filters. Check edge evidence and distinguish similarity from direct activity. A modeled path cannot establish an introduction.             |
| Blank, slow or misaligned map      | Record the viewport, approximate synthetic graph size, renderer availability and steps to reproduce. Compare the People table with the visible map.                         |
| Possible data exposure             | Use the [private reporting procedure](../SECURITY.md). Keep details and attachments out of public discussion.                                                               |

If someone posts private material, limit its visibility where possible and ask for a synthetic replacement. Avoid quoting it in replies, logs or commits. Follow the [code of conduct](../CODE_OF_CONDUCT.md) for conduct concerns.

## Review a change

1. Reproduce the issue with the seeded demo or a small regression fixture. Use invented values throughout and `example.invalid` for example domains.
2. Inspect changed files, generated assets and attachments. Watch for real profiles, message text, local paths and secrets. Check new dependencies, lockfile sources and license notices.
3. Trace imported values through worker replies, error paths, rendering and downloads. Preserve archive limits, URL validation, text escaping and CSV formula protection. Check that no new storage, telemetry or remote resource is required.
4. Match the verification to the change. Import, analysis, layout, exploration and kernel tests live in [tests](../tests). For a visual change, try a narrow viewport, keyboard navigation and the People table. Include a synthetic before/after example when it clarifies the behavior.
5. Update [the README](../README.md) for usage or compatibility changes, [methods](methods.md) for graph semantics and [architecture](architecture.md) for changed interfaces. Regenerate [the preview](preview.svg) with `npm run artwork` if the demo or preview changes. Inspect the resulting SVG and its alt text.

## Reproduce the checks

Use Node.js 22.14 or later. Run the following from the repository root.

```sh
npm ci
npm run check
```

The check runs TypeScript, tests, Prettier and the production build. Use `npm run format` to apply formatting locally and inspect the resulting diff. The checked-in kernel supports normal development without a Rust toolchain.

[CI](../.github/workflows/checks.yml) also rebuilds the embedded module and checks it byte for byte. To reproduce that step with rustup in a POSIX shell, run

```sh
rustup toolchain install 1.88.0 --profile minimal --target wasm32-unknown-unknown
RUSTUP_TOOLCHAIN=1.88.0 npm run wasm:check
```

After editing [the Rust source](../wasm/atlas.rs), run `RUSTUP_TOOLCHAIN=1.88.0 npm run wasm:build` to regenerate the embedded module. Review the Rust and TypeScript buffer contracts together, include the generated file, then repeat both checks. [Kernel tests](../tests/wasm.test.ts) cover labels, raw PageRank, invalid input and fallback behavior. Investigate any mismatch before changing expectations.

## Evaluate a performance claim

Use the same machine, runtime and options on both commits. Run a quick smoke test first, then the default comparison.

```sh
npm run benchmark -- --sizes 1000 --iterations 1
npm run benchmark
```

[The benchmark](../scripts/benchmark.ts) uses seeded synthetic inputs of 1,000, 5,000 and 15,000 profiles. Each engine gets a warm-up before three timed runs per stage. Run order alternates. A ratio above one means the JavaScript median was higher.

- **Full analysis** measures graph construction through layout. It excludes file parsing, worker startup and browser rendering.
- **Kernel only** measures community detection and PageRank on the same prebuilt adjacency lists, including WebAssembly transfer overhead. This work is already part of full analysis.
- **Agreement** compares the warm-up outputs. Check edge counts, weighted matches, group membership, changed profile scores and raw PageRank differences. Forced engine checks prevent a silent fallback from counting as a WebAssembly result.

Report both medians, profile count, iteration count, runtime, hardware and any differences. Repeat noisy measurements. A single run checks execution. A kernel ratio alone gives no measure of end-to-end browser latency.

## Check and release a build

[Checks](../.github/workflows/checks.yml) runs for pull requests, pushes to `main` and manual dispatches. The build uploads the `atlas-offline` artifact. Only a successful non-PR run on the upstream `main` branch can deploy `dist/` to GitHub Pages. Publishing a versioned release is a separate manual step.

1. Choose the exact reviewed commit with passing checks. Confirm the intended version, package metadata and release notes. Mention changes to import compatibility, graph interpretation or limits.
2. Run `npm run preview` after the build. Test the hosted layout and open `dist/Atlas.html` directly with networking disabled. Use fictional data to check the demo, import, cancellation, invalid files, resolution changes, Messages timeline, directory download and clear action. Confirm a failed import preserves the previous network.
3. Check the production network log after initial load. Import and filtering should issue no outbound requests. Check the standalone build for missing assets or policy violations. Confirm license notices are included.
4. Create a draft [GitHub release](https://github.com/alexnicita/atlas/releases) with a version tag pointing at the tested commit. Attach **`Atlas.html`** from that build or extract it from the matching CI artifact. Keep the filename exact so the README download link works. Compare the attached file with the tested build before publishing.
5. After publication, verify the [demo](https://alexnicita.github.io/atlas/) and the [latest stable download](https://github.com/alexnicita/atlas/releases/latest/download/Atlas.html) separately. For a prerelease, check its own asset link. Record any browser or platform checks still outstanding.
