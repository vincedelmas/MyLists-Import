import {gzipSync} from "node:zlib";
import {dirname, resolve} from "node:path";
import {mkdirSync, writeFileSync} from "node:fs";


/**
 * Builds a compact offline MAL/AniList -> TMDB (+ season) lookup table from open-source
 * community mapping datasets:
 *   1. Fribb/anime-lists (anime-list-mini.json) — authoritative TMDB TV/Movie + TMDB season numbers
 *   2. PlexAniBridge-Mappings (v2/mappings.json) — fills in additional AniList/MAL -> TMDB links
 *
 * Output tuple format in src/data/anime-tmdb-map.json:
 *   [malId, anilistId, tmdbId, kind, season]
 *     - malId / anilistId: positive integer or 0 when absent
 *     - tmdbId: positive TMDB integer ID
 *     - kind: 0 = TV show, 1 = Movie
 *     - season: >= 1 for TMDB season, 0 for TMDB Specials, -1 when unknown / movie
 */

const FRIBB_URL = "https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json";
const PAB_URL = "https://raw.githubusercontent.com/eliasbenb/PlexAniBridge-Mappings/v2/mappings.json";
const OUTPUT_PATH = resolve(import.meta.dirname, "../src/data/anime-tmdb-map.json");


interface FribbEntry {
    mal_id?: number;
    anilist_id?: number;
    type?: string;
    themoviedb_id?: number | { tv?: number; movie?: number | number[] };
    season?: { tmdb?: number; tvdb?: number };
}

interface PabEntry {
    mal_id?: number | number[];
    tmdb_show_id?: number;
    tmdb_movie_id?: number | number[];
    tmdb_mappings?: Record<string, string>;
}

type CompactTuple = [malId: number, anilistId: number, tmdbId: number, kind: 0 | 1, season: number];


const positiveInt = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0);

const parseSeasonFromPabMappings = (mappings: Record<string, string> | undefined): number => {
    if (!mappings) return -1;
    const keys = Object.keys(mappings);
    const seasons = keys
        .map(k => {
            const match = k.match(/^s(\d+)$/i);
            return match ? Number(match[1]) : null;
        })
        .filter((n): n is number => n !== null);
    if (seasons.length === 0) return -1;
    const nonZero = seasons.filter(n => n >= 1);
    return nonZero.length > 0 ? Math.min(...nonZero) : 0;
};


const main = async () => {
    console.log("Fetching Fribb/anime-lists and PlexAniBridge-Mappings...");
    const [fribbRes, pabRes] = await Promise.all([fetch(FRIBB_URL), fetch(PAB_URL)]);
    if (!fribbRes.ok) throw new Error(`Failed to fetch Fribb dataset: HTTP ${fribbRes.status}`);
    if (!pabRes.ok) throw new Error(`Failed to fetch PlexAniBridge dataset: HTTP ${pabRes.status}`);

    const fribb = (await fribbRes.json()) as FribbEntry[];
    const pab = (await pabRes.json()) as Record<string, PabEntry>;

    const tuples: CompactTuple[] = [];
    const seenMal = new Set<number>();
    const seenAnilist = new Set<number>();

    // 1. Fribb first (includes explicit season.tmdb numbers)
    for (const entry of fribb) {
        const malId = positiveInt(entry.mal_id);
        const anilistId = positiveInt(entry.anilist_id);
        if (!malId && !anilistId) continue;

        let tmdbId = 0;
        let kind: 0 | 1 = 0;
        let season = -1;

        const rawTmdb = entry.themoviedb_id;
        if (typeof rawTmdb === "number") {
            tmdbId = positiveInt(rawTmdb);
            kind = entry.type?.toUpperCase() === "MOVIE" ? 1 : 0;
            if (kind === 0 && typeof entry.season?.tmdb === "number" && Number.isInteger(entry.season.tmdb)) {
                season = entry.season.tmdb;
            }
        }
        else if (rawTmdb && typeof rawTmdb === "object") {
            if (positiveInt(rawTmdb.tv)) {
                tmdbId = positiveInt(rawTmdb.tv);
                kind = 0;
                if (typeof entry.season?.tmdb === "number" && Number.isInteger(entry.season.tmdb)) {
                    season = entry.season.tmdb;
                }
            }
            else if (Array.isArray(rawTmdb.movie) && positiveInt(rawTmdb.movie[0])) {
                tmdbId = positiveInt(rawTmdb.movie[0]);
                kind = 1;
            }
            else if (positiveInt(rawTmdb.movie)) {
                tmdbId = positiveInt(rawTmdb.movie);
                kind = 1;
            }
        }

        if (!tmdbId) continue;
        tuples.push([malId, anilistId, tmdbId, kind, season]);
        if (malId) seenMal.add(malId);
        if (anilistId) seenAnilist.add(anilistId);
    }

    // 2. PlexAniBridge fills any gaps not already covered by Fribb
    for (const [key, entry] of Object.entries(pab)) {
        if (key.startsWith("$") || !entry || typeof entry !== "object") continue;
        const anilistId = positiveInt(Number(key));
        const malIds = Array.isArray(entry.mal_id)
            ? entry.mal_id.map(positiveInt).filter(Boolean)
            : [positiveInt(entry.mal_id)].filter(Boolean);

        const primaryMal = malIds[0] ?? 0;
        if (anilistId && seenAnilist.has(anilistId) && (!primaryMal || seenMal.has(primaryMal))) continue;

        let tmdbId = 0;
        let kind: 0 | 1 = 0;
        let season = -1;

        const movieId = Array.isArray(entry.tmdb_movie_id)
            ? positiveInt(entry.tmdb_movie_id[0])
            : positiveInt(entry.tmdb_movie_id);
        const showId = positiveInt(entry.tmdb_show_id);

        if (movieId) {
            tmdbId = movieId;
            kind = 1;
        }
        else if (showId) {
            tmdbId = showId;
            kind = 0;
            season = parseSeasonFromPabMappings(entry.tmdb_mappings);
        }

        if (!tmdbId) continue;

        if (malIds.length === 0) {
            if (anilistId && !seenAnilist.has(anilistId)) {
                tuples.push([0, anilistId, tmdbId, kind, season]);
                seenAnilist.add(anilistId);
            }
        }
        else {
            for (const malId of malIds) {
                const useAnilist = anilistId && !seenAnilist.has(anilistId) ? anilistId : 0;
                const useMal = !seenMal.has(malId) ? malId : 0;
                if (!useMal && !useAnilist) continue;
                tuples.push([useMal, useAnilist, tmdbId, kind, season]);
                if (useMal) seenMal.add(useMal);
                if (useAnilist) seenAnilist.add(useAnilist);
            }
        }
    }

    tuples.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]));

    mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
    const json = JSON.stringify(tuples);
    writeFileSync(OUTPUT_PATH, json, "utf-8");

    const gz = gzipSync(Buffer.from(json));
    console.log(
        `Wrote ${OUTPUT_PATH}: ${tuples.length} entries (${seenMal.size} MAL IDs, ${seenAnilist.size} AniList IDs) — `
        + `${(json.length / 1024).toFixed(1)} KB raw, ${(gz.byteLength / 1024).toFixed(1)} KB gzipped.`,
    );
};


await main();
