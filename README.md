<div align="center">

[![Atlas network, colored by detected community](docs/preview.svg)](https://alexnicita.github.io/atlas/)

# Atlas

**Explore your LinkedIn network in 3D. Keep the data on your device.**

[![Checks](https://github.com/alexnicita/atlas/actions/workflows/checks.yml/badge.svg)](https://github.com/alexnicita/atlas/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/alexnicita/atlas?color=72e4cb)](https://github.com/alexnicita/atlas/releases)
[![MIT](https://img.shields.io/badge/license-MIT-a5afff)](LICENSE)

[**Open Atlas**](https://alexnicita.github.io/atlas/)　·　[**Download for offline use**](https://github.com/alexnicita/atlas/releases/latest/download/Atlas.html)　·　[Methods](docs/methods.md)　·　[Contribute](CONTRIBUTING.md)

</div>

Atlas turns an exported ZIP or CSV into a searchable network. See which job titles link communities, trace the evidence behind a path and replay the history of your connections. The whole application runs in a browser tab, including its Rust graph engine. No login, API key or database.

## Example gallery

Choose any illustration to open that view with **475 fictional profiles**. Each graphic is generated from the same seeded network used in the demo.

| [**Similarity map ↗**](https://alexnicita.github.io/atlas/#similarity)                  | [**Employer clusters ↗**](https://alexnicita.github.io/atlas/#employers)                 |
| :--------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| [![Similarity map](docs/similarity.svg)](https://alexnicita.github.io/atlas/#similarity) | [![Employer clusters](docs/employers.svg)](https://alexnicita.github.io/atlas/#employers) |
| Find communities across 3,696 modeled links.                                             | Separate people by the workplace on their profiles.                                       |

| [**Message activity ↗**](https://alexnicita.github.io/atlas/#messages)                | [**Weighted paths ↗**](https://alexnicita.github.io/atlas/#path)            |
| :------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------- |
| [![Message activity](docs/messages.svg)](https://alexnicita.github.io/atlas/#messages) | [![Weighted paths](docs/path.svg)](https://alexnicita.github.io/atlas/#path) |
| Explore 6,306 messages across 243 contacts.                                            | Inspect the evidence at every hop from Quin to Finn.                         |

| [**Community flows ↗**](https://alexnicita.github.io/atlas/#chord)             | [**Mixing matrix ↗**](https://alexnicita.github.io/atlas/#matrix)              |
| :------------------------------------------------------------------------------ | :------------------------------------------------------------------------------ |
| [![Community flows](docs/chord.svg)](https://alexnicita.github.io/atlas/#chord) | [![Mixing matrix](docs/matrix.svg)](https://alexnicita.github.io/atlas/#matrix) |
| Follow the 461 links that span communities.                                     | Compare link counts and density for any two groups.                             |

| [**Profile roles ↗**](https://alexnicita.github.io/atlas/#roles)             | [**Message cohorts ↗**](https://alexnicita.github.io/atlas/#cohorts)               |
| :---------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| [![Profile roles](docs/roles.svg)](https://alexnicita.github.io/atlas/#roles) | [![Message cohorts](docs/cohorts.svg)](https://alexnicita.github.io/atlas/#cohorts) |
| Brush the scatterplot to compare centrality and participation.                | Compare activity across connection years.                                           |

## Bring your own network

1. Open the [demo](https://alexnicita.github.io/atlas/) in a recent desktop browser, or download `Atlas.html` from [Releases](https://github.com/alexnicita/atlas/releases) and open it locally. The initial network is fictional.
2. Drop a LinkedIn export ZIP anywhere on the map. For a smaller import, select **Import data** and choose `Connections.csv` and optionally `messages.csv` together. Need files? [Request a copy from LinkedIn](https://www.linkedin.com/mypreferences/d/download-my-data).
3. Search for a familiar company, select a person, then inspect the evidence for a link. Open **Patterns** for an overview or **People** to sort and export a filtered list.

**What does a line mean?** LinkedIn’s archive doesn't tell you which of your connections know one another. Similarity and Employers show modeled associations. Messages shows matched direct activity with you. A path through the graph cannot establish a real introduction.

## Three ways to explore

| Question                                  | Try this                                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which roles span multiple communities?    | In **Similarity**, size by participation. Select a profile and trace a weighted path. Change clustering resolution to test whether the pattern holds. |
| Where do I have several contacts?         | Switch to **Employers**, then narrow the timeline to a year. Profiles stay in place as you filter.                                                    |
| Where have conversations been reciprocal? | In **Messages**, choose **Two-way only** and brush the timeline. Compare the result with all matched conversations.                                   |

Use `M` for focus mode, `/` to search, **Shift + Enter** to map all matches, `F` to fit the view, `L` to toggle labels and **Esc** to clear a selection. The People table offers a keyboard-accessible route to profiles.

## Scale and performance

Atlas supports **300,000 profiles** in its full-network overview. It counts distinct pairs with an identical employer or job title without allocating a matrix of every possible pair. Search all profiles and use an employer treemap, role bars or connection years to narrow the selection. Page through the full result set or open any consecutive range of up to **15,000 people** as a detailed map.

The detailed map builds a weighted graph, detects communities with Louvain and computes PageRank in WebAssembly. A JavaScript implementation is available when browsers block WebAssembly. Three.js renders the map with a canvas fallback.

| Synthetic profiles | Modeled links | JavaScript | Rust/WASM | Result                 |
| -----------------: | ------------: | ---------: | --------: | ---------------------- |
|              1,000 |         4,778 |     192 ms |    164 ms | Same groups and scores |
|              5,000 |        28,255 |     547 ms |    289 ms | Same groups and scores |
|             15,000 |        87,503 |   2,389 ms |    945 ms | Same groups and scores |

Measurements on macOS arm64, Node 23.10.0. Median of three alternating runs after warm-up, including graph construction and layout. The 15,000-profile graph kernel alone took 97 ms with WASM and 1,202 ms with JavaScript. File import, worker startup and browser rendering are excluded. See [the benchmark](scripts/benchmark.ts) for the workload.

In a separate [300,000-row CSV test](scripts/scale.ts), parsing and computing the overview took 1.66 seconds combined for 37.71 MiB of fictional data. Peak process memory was about 456 MiB including fixture generation. Use a desktop browser with sufficient free memory for large imports. Timing and memory use depend on the device and data.

## Privacy and compatibility

Atlas parses files in a local web worker. The production build blocks outgoing fetches with a content security policy. It has no analytics or persistent contact store. The hosted page still makes standard requests for its own assets. For a disconnected session, download the standalone HTML first.

- The graph retains names, employers, titles, profile URLs, connection dates and aggregate message counts in memory. Email addresses and message bodies are discarded. Clear the import or reload to return to the demo.
- Opening external links, saving a CSV or sharing a screenshot can reveal information. Keep real exports and derived files out of issues and pull requests.
- Use the original English column names and UTF-8 CSVs. Limits are 300,000 profiles, 350,000 nonempty rows per CSV including headers, 96 MiB of connections and 80 MiB of messages. A ZIP can be up to 256 MiB with at most 4,096 entries. If the ZIP is too large or highly compressed, extract the CSVs yourself.
- Messages require matching LinkedIn profile URLs and a consistent account across multiple direct conversations. Ambiguous records are skipped. The graph remains usable without messages.

## Develop locally

Use Node.js 22.14 or later and npm.

```sh
git clone https://github.com/alexnicita/atlas.git
cd atlas
npm ci
npm run dev
```

`npm run check` checks strict TypeScript, runs the tests, verifies formatting and produces both the static site in `dist/` and the portable `dist/Atlas.html`. Use `npm run preview` to serve that build. Run `npm run artwork` to regenerate the gallery from the seeded demo.

```sh
# Exercise the production site and offline file after building
npx playwright install chromium
npm run test:browser

# Repeat both performance tests
npm run benchmark
npm run benchmark:scale
```

The compiled kernel is included. To modify Rust, install the `wasm32-unknown-unknown` target for Rust 1.88.0 and run `npm run wasm:build`. CI verifies that the embedded module matches [its source](wasm/atlas.rs).

| Where                            | What lives there                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [src/engine](src/engine)         | CSV and ZIP parsing, TF-IDF candidate search, weighted Louvain, PageRank, D3 layouts and shortest paths |
| [src/components](src/components) | React views, Three.js rendering, canvas fallback and charts                                             |
| [tests](tests)                   | Synthetic import, graph and interaction cases                                                           |
| [scripts](scripts)               | Offline packaging, dependency notices and preview generation                                            |

## Project guides

Start with the [architecture](docs/architecture.md), [maintainer handbook](docs/maintainers.md) and [release notes](CHANGELOG.md). Read the [methods and limitations](docs/methods.md), [contribution guide](CONTRIBUTING.md) and [security policy](SECURITY.md). Improvements to accessibility, international CSV formats and graph quality are welcome. Please use fictional examples throughout.

## License

[MIT](LICENSE). Atlas is an independent project. It has no affiliation with or endorsement from LinkedIn.
