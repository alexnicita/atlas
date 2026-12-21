# How Atlas builds a network

A LinkedIn export records the account’s connections. It does not reveal which contacts know each other. Atlas builds an **undirected similarity graph** from profile fields and keeps direct message history separate. A line can suggest something two profiles have in common. It cannot verify an introduction.

## Which profiles count?

Imports with up to **15,000 profiles** open directly as a map. Larger imports open **Full network**, an overview of every retained profile. Search by name, employer or title and filter by employer, whole title or connection year. If more than 15,000 match, choose a range in file order. The map analyzes just that range. Returning to the overview lets you choose another.

The [overview](../src/engine/overview.ts) counts each pair sharing an employer or an entire job title once, even when both fields match. Atlas normalizes Unicode, case and whitespace and skips blanks and common placeholders. Punctuation, accents and additional words still matter. For example, “Product Manager” and “Senior Product Manager” can match by title on a similarity map but have different whole titles in the overview.

Atlas adds the number of earlier matches for each field and subtracts the overlap. A union-find structure joins each profile to the first with the same employer or title. This yields exact component sizes and isolate counts without storing every pair. Filters narrow the list while the overview totals continue to describe the full import. **Two-way chats** counts contacts with at least one matched message in each direction.

## Three map views

| View       | What a line means                                                 | How to read the layout                                                                                       |
| ---------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Similarity | Shared employer or similar job titles                             | Color identifies a community. Depth separates points visually.                                               |
| Employers  | A retained match on the employer field                            | Clusters group contacts by employer. Solo employers have no match.                                           |
| Messages   | A direct message record between the account and a matched contact | More active contacts sit closer to the center. Depth reflects the balance of outgoing and incoming messages. |

For maps of up to 1,000 profiles, D3 refines packed communities using springs and collision avoidance. Larger maps swap positions within communities to shorten weighted links and use circle packing for employers. Filtering a map preserves positions. The timeline filters by connection month in the first two views and counts message records by UTC month in Messages.

[The importer](../src/engine/import.ts) skips unnamed connections and keeps the first profile for each valid canonical URL. Profiles without a usable URL can still appear in the similarity graph. Messages require one consistent account URL across eligible direct conversations and an exact canonical URL match to the other participant. The importer excludes group and ambiguous threads, spam and drafts. Missing history can reflect an unmatched URL. Message content never contributes to similarities.

## How map edges are built

[The graph builder](../src/engine/analyze.ts) keeps a single edge per pair. A retained employer match takes precedence over title similarity.

- **Employer.** Normalize Unicode, case and whitespace, then compare exact strings. Skip blanks and common placeholders such as “Stealth” and “Self-employed”. Assign weight 1 to every pair at firms with up to 25 profiles. For larger firms, shuffle with a fixed seed and link each member to six neighbors on each side of a ring. This preserves connectivity while limiting edge growth. Employer names alone cannot establish overlapping tenure.
- **Title.** Keep up to 12 distinct normalized terms after removing common words. A present term has weight `1 + ln((N + 1) / (df + 1))`, where `N` is the profile count and `df` counts titles containing the term. Compute cosine similarity between these weighted vectors. Consider up to 72 profiles per term using a seeded sample for common terms. Keep the union of each profile’s five strongest candidates with cosine at least 0.32. Edge weight is 0.8 times cosine. The evidence label lists up to three shared terms.

These choices trade exhaustive coverage for speed. Different spellings and abbreviations can miss matches. Generic titles can create weak associations. Reordering input rows can change sampling and tie breaks.

## Communities and metrics

Weighted Louvain repeatedly moves profiles between communities, then contracts communities into nodes. Atlas selects the highest modularity across three seeded runs, or two for 4,000 or more profiles. Higher resolution generally favors smaller groups.

Atlas shows up to 16 communities individually, retaining the four largest where available and requiring at least 1% of profiles and two members thereafter. Remaining communities appear under **Smaller groups**. Profiles without edges appear under **Isolates**. Labels use a shared employer when it covers at least 60% of a group, otherwise prominent title terms.

These metrics describe the entire current map, even while map filters are active. Opening a different range recalculates the graph, communities and scores.

- **Modularity** compares the fraction of edge weight inside displayed groups with a degree-based expectation scaled by resolution. Combining small groups can change the reported score.
- **PageRank percentile** ranks weighted random-walk centrality with damping 0.85 and average ranks for ties. It can favor larger employers.
- **Participation** is one minus the sum of squared shares of incident weight by displayed group. An even split between two groups yields 0.5. A single group or no links yields zero.

[Path tracing](../src/engine/explore.ts) runs Dijkstra’s algorithm on visible similarity edges with cost `1 / weight`. Two edges of weight 1 cost 2 together, so they outrank a single edge of weight 0.4 costing 2.5. Filtering can change or remove a route.

## Computational limits

Atlas accepts up to **300,000 profiles**. Each CSV can contain up to **350,000 nonempty rows**, including the header. The uncompressed limits are 96 MiB for connections and 80 MiB for messages. A ZIP can be up to 256 MiB. A message CSV over the row limit produces a warning and leaves the connections available. Device memory can impose a lower limit.

The overview uses linear storage. Each map stores its nodes and retained edges. A PageRank iteration or Louvain sweep scans the current graph. A binary-heap path query takes O((V + E) log V) time for V nodes and E visible edges.
