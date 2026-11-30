# MyLists Import (`import.mylists.info`)

Privacy-first, 100% client-side converter that turns exports from third-party media trackers into the all-in-one **MyLists JSON v3** format
(`formatVersion: 3`).

Nothing is uploaded to any server — all ZIP extraction, CSV parsing, merging, validation, and JSON export happen directly in your browser.

## Supported Sources

- **Letterboxd** — Drop your full `.zip` export (or individual `ratings.csv`, `watched.csv`, `watchlist.csv`, `reviews.csv`, `diary.csv`,
  `likes/films.csv`). Merges ratings, watched status, watchlist, favorites, rewatches, and reviews into one JSON file.
- **IMDb** — Drop your ratings and/or watchlist `.csv` exports together. Auto-detects file types, merges ratings over watchlist, and exports
  movies, TV shows (`tv` auto-routed by MyLists into `series`/`anime`), and games.

## Adding a New Converter

1. Create `src/converters/<service>.ts` exporting a `ConverterDefinition` (and `src/converters/<service>.test.ts`).
2. Register it in `src/converters/index.ts`.

All UI cards, instructions, file dropzone rules, schema validation, preview tables, issue reporting, and auto-chunking (5,000 items / 5 MB)
work automatically.

## Development

```bash
bun install
bun run dev
bun run test
bun run typecheck
bun run lint
bun run build
```
