# LinkedIn Atlas

**Turn your LinkedIn export into an interactive map.** Find clusters of similar people, trace the ties between them and see how your conversations have changed over time. Runs in your browser with no account, server-side analysis or API key.

[**Open the demo**](https://alexnicita.github.io/linkedin-atlas/) · [Download the offline app](https://github.com/alexnicita/linkedin-atlas/releases/latest/download/Atlas.html) · [How it works](docs/methods.md) · [Contribute](CONTRIBUTING.md)

[![Map of 475 fictional profiles, colored by detected community, with ranked groups and a timeline](docs/preview.svg)](https://alexnicita.github.io/linkedin-atlas/)

## Bring your own network

1. Open the [demo](https://alexnicita.github.io/linkedin-atlas/) in a recent desktop browser, or download `Atlas.html` from [Releases](https://github.com/alexnicita/linkedin-atlas/releases) and open it locally. The initial network is fictional.
2. Drop a LinkedIn export ZIP anywhere on the map. For a smaller import, select **Import data** and choose `Connections.csv` and optionally `messages.csv` together. Need files? [Request a copy from LinkedIn](https://www.linkedin.com/mypreferences/d/download-my-data).
3. Search for a familiar company, select a person, then inspect the evidence for a link. Open **Patterns** for an overview or **People** to sort and export a filtered list.

**What does a line mean?** LinkedIn’s archive doesn't tell you which of your connections know one another. Similarity and Employers show modeled associations. Messages shows matched direct activity with you. A path through the graph cannot establish a real introduction.

## Three ways to explore

| Question                                  | Try this                                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which roles span multiple communities?    | In **Similarity**, size by participation. Select a profile and trace a weighted path. Change clustering resolution to test whether the pattern holds. |
| Where do I have several contacts?         | Switch to **Employers**, then narrow the timeline to a year. Profiles stay in place as you filter.                                                    |
| Where have conversations been reciprocal? | In **Messages**, choose **Two-way only** and brush the timeline. Compare the result with all matched conversations.                                   |

Use `/` to search, **Shift + Enter** to map all matches, `F` to fit the view, `L` to toggle labels and **Esc** to clear a selection. The People table offers a keyboard-accessible route to profiles.

## Privacy and compatibility

Atlas parses files in a local web worker. The production build blocks outgoing fetches with a content security policy. It has no analytics or persistent contact store. The hosted page still makes standard requests for its own assets. For a disconnected session, download the standalone HTML first.

- The graph retains names, employers, titles, profile URLs, connection dates and aggregate message counts in memory. Email addresses and message bodies are discarded. Clear the import or reload to return to the demo.
- Opening external links, saving a CSV or sharing a screenshot can reveal information. Keep real exports and derived files out of issues and pull requests.
- Use the original English column names and UTF-8 CSVs. Limits are 15,000 profiles, 300,000 rows per CSV, 16 MiB of connections and 80 MiB of messages. A ZIP can be up to 256 MiB with at most 4,096 entries. If the ZIP is too large or highly compressed, extract the CSVs yourself.
- Messages require matching LinkedIn profile URLs and a consistent account across multiple direct conversations. Ambiguous records are skipped. The graph remains usable without messages.

## Develop locally

Use Node.js 22.14 or later and npm.

```sh
git clone https://github.com/alexnicita/linkedin-atlas.git
cd linkedin-atlas
npm ci
npm run dev
```

`npm run check` checks strict TypeScript, runs the tests, verifies formatting and produces both the static site in `dist/` and the portable `dist/Atlas.html`. Use `npm run preview` to serve that build. Run `npm run artwork` to regenerate the preview from the seeded demo.

| Where                            | What lives there                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [src/engine](src/engine)         | CSV and ZIP parsing, TF-IDF candidate search, weighted Louvain, PageRank, D3 layouts and shortest paths |
| [src/components](src/components) | React views, Three.js rendering, canvas fallback and charts                                             |
| [tests](tests)                   | Synthetic import, graph and interaction cases                                                           |
| [scripts](scripts)               | Offline packaging, dependency notices and preview generation                                            |

Read the [methods and limitations](docs/methods.md), [contribution guide](CONTRIBUTING.md) and [security policy](SECURITY.md). Improvements to accessibility, international CSV formats and graph quality are welcome. Please use fictional examples throughout.

## License

[MIT](LICENSE). LinkedIn Atlas is an independent project. It has no affiliation with or endorsement from LinkedIn.
