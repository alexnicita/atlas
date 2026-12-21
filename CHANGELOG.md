# Changelog

## 1.0.0 · 2026-12-21

The first public release of Atlas opens on a synthetic network and runs in a modern browser.

### Explore

- Switch between 2D and 3D, compare shared employers and title similarity, and replay monthly activity. Inspect link evidence and the shortest weighted path between two profiles.
- Drill into community flows, a mixing matrix, profile roles and message cohorts. Adjust the clustering resolution, link threshold, node size and label visibility.
- Save the current map as a PNG or download filtered directory rows as CSV. These files can contain identifiers.

### Import and analysis

- Parse an export ZIP, or select Connections.csv with an optional messages.csv locally. Message bodies and email addresses are excluded from the network model.
- Analyze up to 15,000 people in a detailed map using Rust compiled to WebAssembly or the JavaScript fallback.
- For imports above 15,000 and up to 300,000 profiles, index the full network in a worker and open detailed maps by filter or range.
- Run the same explorer offline from one self-contained HTML file.

### Known limits

The importer expects English headers. Employer and title similarities describe shared attributes. LinkedIn exports do not provide contact-to-contact friendships. The full-network overview and detailed map use [different definitions of a link](docs/methods.md).
