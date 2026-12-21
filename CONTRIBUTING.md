# Contributing to Atlas

You can help by explaining a confusing chart, improving keyboard navigation, testing an unfamiliar CSV header or fixing a bug. If you have a larger change in mind, [open an issue](https://github.com/alexnicita/atlas/issues/new/choose) so we can agree on a small first step.

Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Start with the demo

Use Node.js 22.14 or newer and npm. From the root of your local checkout, run

```sh
npm ci
npm run dev
```

Open the local address printed by the dev server. The demo uses fictional profiles and a fixed seed, so two contributors can inspect the same example without exchanging an archive. Its generator lives in [src/engine/demo.ts](src/engine/demo.ts).

## Make a safe reproduction

Keep real LinkedIn data off GitHub, including in issues, pull requests, logs, screenshots and commit history. Ignored files can still be attached by mistake. Changing a person's name alone can leave them identifiable.

1. Try to reproduce the problem in the demo first.
2. If the bug needs a file, write a tiny example from scratch. Keep only the structure that triggers it, such as a blank line before a header or a comma inside a quoted title. Invent all values, including names, dates and organizations. Use `example.invalid` for domains.
3. Share the steps, expected result and actual result. Paste synthetic rows in a code block if that helps. Inspect screenshots for private tabs, paths and notifications.

If a problem could expose data, follow the [security policy](SECURITY.md) before discussing it publicly.

## Send a change

- Keep the change focused. Include a regression test with invented inputs for a bug fix. For a chart, explain what the marks represent and how a reader could check the result.
- Keep imports local. Avoid adding telemetry, remote resources or requests that could reveal file contents.
- Run `npm run format` and then `npm run check`. The latter checks types, tests, formatting and the production build.
- For interface changes, try the demo with a keyboard and a narrow window. Describe what you tested and anything you could not verify.
- Inspect the staged diff and the file list before opening your pull request. Include the reason for the change and a short way to test it.

## Choose an area

Read the [architecture](docs/architecture.md) for an overview of the data flow, the [graph methods](docs/methods.md) for model assumptions and the [maintainer handbook](docs/maintainers.md) for release checks.

- For an engine change, run the JavaScript and WebAssembly parity suite. A Rust change also requires `npm run wasm:build` using Rust 1.88.0 and the `wasm32-unknown-unknown` target. Include the regenerated module.
- For a visual change, build first, then use `npx playwright install chromium` and `npm run test:browser`. Check keyboard and reduced-motion behavior, narrow and wide screens, and the canvas fallback.
- For a performance change, provide a reproducible comparison. Include device, runtime, dataset generator, sample size, run count and which stages you measured.
- To refresh the gallery, run `npm run artwork` and inspect each image at both desktop and mobile widths. Keep the public examples reproducible from the included generator.
