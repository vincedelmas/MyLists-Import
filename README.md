# MyLists Import

Privacy-first, 100% client-side converter that turns exports from third-party media trackers into the all-in-one **MyLists JSON v3** format
(`formatVersion: 3`).

Nothing is uploaded to any server — all archive extraction (`.zip` / `.gz`), CSV/JSON/XML parsing, season collapsing, merging, validation,
and JSON export happen directly in your browser.

## Supported Sources

- **Yamtrack** (`.csv`) — All 6 media types (`movies`, `tv` + season ratings, `anime`, `manga`, `games`, `books`) with exact TMDB, IGDB, MAL, and Google Books IDs.
- **Letterboxd** (`.zip` / `.csv`) — Movies, ratings, watched, watchlist, likes/favorites, diary rewatches, and latest reviews.
- **IMDb** (`.csv`) — Ratings and/or watchlist CSVs with IMDb `tt…` IDs for movies, auto-routed TV (`series`/`anime`), and games.
- **Trakt** (`.zip` / `.json`) — GDPR data export with exact TMDB & IMDb IDs, episode progress, season ratings/rewatches, playback, hidden shows, and watchlists.
- **Simkl** (`.csv` / `.json` / `.zip`) — Movies, TV shows, and Anime with exact TMDB, IMDb, and MAL IDs, watched episode counts, ratings, and memos.
- **Goodreads** (`.csv`) — Books with unwrapped ISBN-10/13, exclusive shelves, ratings, re-reads, favorites, and plain-text reviews.
- **The StoryGraph** (`.csv`) — Books with ISBNs, quarter-star ratings (lossless on MyLists's 0.5–10 scale), statuses, re-reads, and reviews.
- **Steam** (`.json` / `.csv`) — PC games with exact `steamAppId`, playtime in minutes, and optional achievements.
- **Grouvee** (`.csv`) — Games with JSON-encoded shelves/platforms, ratings, release years, favorites, and reviews.
- **HowLongToBeat** (`.csv`) — Games with list flags, playtime durations, platforms, scores, and review notes.
- **MyAnimeList** (`.xml.gz` / `.xml`) — Multi-season anime collapsed into single TMDB shows + `seasons`, anime movies routed to Movies, and 1:1 Manga with exact MAL IDs.
- **AniList** (`.json` / `.zip`) — MediaListCollection and GDPR JSON with multi-season anime collapsing, movie routing, and Manga with MAL IDs.

## Adding a New Converter

1. Create `src/converters/<service>.ts` exporting a `ConverterDefinition` (and `src/converters/<service>.test.ts`).
2. Add realistic synthetic fixtures in `fixtures/<service>/`.
3. Register it in `src/converters/index.ts`.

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

# Convert local or synthetic fixtures from the CLI and cross-check against ../MyLists's real parser
bun run convert --list
bun run convert myanimelist fixtures/myanimelist --verify-mylists
bun run convert trakt fixtures/trakt --out .samples --verify-mylists

# Refresh the offline MAL/AniList -> TMDB anime mapping table (~10.7k entries)
bun run update-anime-map
```
