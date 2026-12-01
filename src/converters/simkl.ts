import {lookupAnimeByAnilistId, lookupAnimeByMalId} from "@/lib/anime-map";
import {collapseAnimeEntries, type AnimeSourceEntry, type AnimeStatus} from "@/lib/anime-collapse";
import {parseCsvRecords} from "@/lib/csv";
import {extractYear, parseTenPointRating} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {
    ApiProviderType,
    capComment,
    MediaType,
    PROGRESS_MAX,
    Status,
    stripUndefined,
    type MyListsImportItem,
} from "@/lib/mylists-schema";


type TvStatus = (typeof Status)[
    "IN_PROGRESS" | "COMPLETED" | "ON_HOLD" | "DROPPED" | "PLANNED"
];

interface SimklIds {
    simkl?: number | string | null;
    tmdb?: number | string | null;
    imdb?: string | null;
    mal?: number | string | null;
    anilist?: number | string | null;
    tvdb?: number | string | null;
}

interface SimklMediaBody {
    anime_type?: string | null;
    title?: string | null;
    year?: number | string | null;
    ids?: SimklIds | null;
}

interface SimklJsonItem extends SimklMediaBody {
    movie?: SimklMediaBody | null;
    show?: SimklMediaBody | null;
    anime?: SimklMediaBody | null;
    status?: string | null;
    user_rating?: number | string | null;
    rating?: number | string | null;
    memo?: string | null;
    watched_episodes_count?: number | null;
    episodes?: unknown[];
    seasons?: { number?: number; episodes?: unknown[] }[];
    user_data?: {
        status?: string | null;
        rating?: number | string | null;
        user_rating?: number | string | null;
        memo?: string | null;
    } | null;
}


const IMDB_ID_PATTERN = /^tt\d+$/;
const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;


const parsePositiveIntString = (raw: unknown): string | undefined => {
    if (typeof raw === "number" && Number.isInteger(raw) && raw > 0 && Number.isSafeInteger(raw)) return String(raw);
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (POSITIVE_INT_PATTERN.test(trimmed) && Number.isSafeInteger(Number(trimmed))) return trimmed;
    }
    return undefined;
};


const parseValidImdbId = (raw: unknown): string | undefined => {
    if (typeof raw !== "string") return undefined;
    const trimmed = raw.trim();
    return IMDB_ID_PATTERN.test(trimmed) ? trimmed : undefined;
};


const parseSimklRating = (raw: unknown): number | null | "invalid" => {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== "number" && typeof raw !== "string") return "invalid";
    const trimmed = String(raw).trim();
    if (!trimmed || trimmed.toLowerCase() === "unrated" || trimmed === "-") return null;
    return parseTenPointRating(trimmed, { allowZeroAsUnrated: true });
};


const mapSimklStatus = (raw: string | undefined | null): TvStatus | null => {
    const normalized = (raw ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
    if (normalized === "completed") return Status.COMPLETED;
    if (normalized === "watching") return Status.IN_PROGRESS;
    if (normalized === "plantowatch" || normalized === "planned") return Status.PLANNED;
    if (normalized === "hold" || normalized === "onhold") return Status.ON_HOLD;
    if (normalized === "dropped" || normalized === "notinteresting") return Status.DROPPED;
    return null;
};


const countWatchedEpisodes = (entry: SimklJsonItem): number | undefined => {
    if (typeof entry.watched_episodes_count === "number" && Number.isInteger(entry.watched_episodes_count) && entry.watched_episodes_count > 0) {
        return Math.min(entry.watched_episodes_count, PROGRESS_MAX);
    }
    if (Array.isArray(entry.seasons)) {
        let count = 0;
        for (const s of entry.seasons) {
            if (typeof s.number === "number" && s.number < 1) continue;
            if (Array.isArray(s.episodes)) count += s.episodes.length;
        }
        if (count > 0) return Math.min(count, PROGRESS_MAX);
    }
    if (Array.isArray(entry.episodes) && entry.episodes.length > 0) {
        return Math.min(entry.episodes.length, PROGRESS_MAX);
    }
    return undefined;
};


export const simklConverter: ConverterDefinition = {
    id: "simkl",
    name: "Simkl",
    tagline: "Movies, TV shows, and Anime with exact TMDB, IMDb, and MAL IDs from Simkl CSV or JSON backups.",
    accept: ".csv,.json,.zip,text/csv,application/json,application/zip",
    multiple: true,
    fileHint: "Drop your Simkl CSV backup or JSON/ZIP backup exported from Simkl Apps → Export → Backup.",
    exportUrl: "https://simkl.com/apps/import/",
    exportLinkLabel: "Open Simkl Backup & Export",
    supportedMediaTypes: [MediaType.MOVIES, "tv", MediaType.ANIME],
    instructions: [
        "Open Simkl → Settings / Apps → Export → Backup and download either your CSV or JSON/ZIP backup.",
        "Drop the .csv, .json, or .zip file below.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Preserves exact TMDB and IMDb IDs for movies, TV shows, and anime.",
        "TV shows export as TV (Auto) so MyLists routes animation cleanly, while Simkl's anime list maps directly to Anime (using the offline MAL/AniList → TMDB map when a TMDB ID is missing).",
        "Preserves watched episode counts from Simkl JSON backups, personal ratings (1–10), and Memos as Comments.",
    ],
    convert: (files) => {
        const supported = files.filter(f => {
            const p = f.path.toLowerCase();
            return p.endsWith(".csv") || p.endsWith(".json");
        });
        if (supported.length === 0) {
            throw new Error("Drop a Simkl .csv, .json, or .zip backup file.");
        }

        const directItems = new Map<string, MyListsImportItem>();
        const unmappedAnime: AnimeSourceEntry[] = [];
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        const pushItem = (params: {
            kind: "movie" | "show" | "anime";
            title?: string;
            year?: string;
            tmdbId?: string;
            imdbId?: string;
            malId?: string;
            anilistId?: string;
            animeType?: string | null;
            rawStatus?: string | null;
            rawRating?: unknown;
            rawMemo?: string | null;
            watchedEpisodes?: number;
            fileName: string;
            row: number;
        }) => {
            const status = mapSimklStatus(params.rawStatus);
            if (!status) {
                issues.push({
                    file: params.fileName,
                    row: params.row,
                    title: params.title,
                    severity: "skipped",
                    reason: `Unrecognized Simkl status "${params.rawStatus ?? ""}".`,
                });
                return;
            }

            const rating = parseSimklRating(params.rawRating);
            if (rating === "invalid") {
                issues.push({
                    file: params.fileName,
                    row: params.row,
                    title: params.title,
                    severity: "skipped",
                    reason: `Invalid Simkl rating "${String(params.rawRating)}".`,
                });
                return;
            }

            const { value: comment, truncated } = capComment(params.rawMemo);
            if (truncated) {
                issues.push({
                    file: params.fileName,
                    row: params.row,
                    title: params.title,
                    severity: "warning",
                    reason: "Memo exceeded 5,000 characters and was trimmed to fit MyLists.",
                });
            }

            const animeType = params.animeType?.trim().toLowerCase() || undefined;
            const animeMatch = params.kind === "anime"
                ? lookupAnimeByMalId(Number(params.malId)) ?? lookupAnimeByAnilistId(Number(params.anilistId))
                : undefined;
            const mappedMovieId = animeMatch?.kind === "movie" ? animeMatch.tmdbId : undefined;
            const isAnimeMovie = params.kind === "anime" && (animeType
                ? animeType === "movie"
                : mappedMovieId !== undefined && (!params.tmdbId || params.tmdbId === mappedMovieId));

            if (params.kind === "movie" || isAnimeMovie) {
                const movieTmdbId = params.tmdbId ?? mappedMovieId;
                if (!movieTmdbId && !params.imdbId && !params.title) {
                    issues.push({ file: params.fileName, row: params.row, severity: "skipped", reason: "Movie entry is missing IDs and title." });
                    return;
                }

                let movieStatus: typeof Status.COMPLETED | typeof Status.PLANNED;
                if (status === Status.COMPLETED) movieStatus = Status.COMPLETED;
                else if (status === Status.PLANNED) movieStatus = Status.PLANNED;
                else {
                    movieStatus = rating !== null || (params.watchedEpisodes ?? 0) > 0 ? Status.COMPLETED : Status.PLANNED;
                    issues.push({
                        file: params.fileName,
                        row: params.row,
                        title: params.title,
                        severity: "warning",
                        reason: `Movie status "${status}" is not supported for Movies in MyLists; mapped to ${movieStatus}.`,
                    });
                }

                const key = movieTmdbId
                    ? `movie:tmdb:${movieTmdbId}`
                    : params.imdbId
                        ? `movie:imdb:${params.imdbId}`
                        : `movie:name:${params.title!.toLowerCase()}::${params.year ?? ""}`;
                if (directItems.has(key)) return;

                directItems.set(key, stripUndefined({
                    mediaType: MediaType.MOVIES,
                    mediaName: params.title,
                    releaseDate: params.year,
                    externalApiSource: movieTmdbId ? ApiProviderType.TMDB : undefined,
                    externalApiId: movieTmdbId,
                    imdbId: params.imdbId,
                    status: movieStatus,
                    rating: rating ?? undefined,
                    comment,
                }));
                return;
            }

            // Anime without TMDB ID but with MAL or AniList ID -> collapse through offline anime-to-TMDB map!
            if (params.kind === "anime" && !params.tmdbId && (params.malId || params.anilistId)) {
                unmappedAnime.push({
                    file: params.fileName,
                    row: params.row,
                    malId: params.malId ? Number(params.malId) : undefined,
                    anilistId: params.anilistId ? Number(params.anilistId) : undefined,
                    title: params.title,
                    year: params.year,
                    format: animeType,
                    status: status as AnimeStatus,
                    rating: rating ?? undefined,
                    watchedEpisodes: params.watchedEpisodes ?? 0,
                    rewatches: 0,
                    comment,
                });
                return;
            }

            if (!params.tmdbId && !params.imdbId && !params.title) {
                issues.push({ file: params.fileName, row: params.row, severity: "skipped", reason: "Entry is missing IDs and title." });
                return;
            }

            const mediaType = params.kind === "anime" ? MediaType.ANIME : ("tv" as const);
            const key = params.tmdbId
                ? `${mediaType}:tmdb:${params.tmdbId}`
                : params.imdbId
                    ? `${mediaType}:imdb:${params.imdbId}`
                    : `${mediaType}:name:${params.title!.toLowerCase()}::${params.year ?? ""}`;
            if (directItems.has(key)) return;

            directItems.set(key, stripUndefined({
                mediaType,
                mediaName: params.title,
                releaseDate: params.year,
                externalApiSource: params.tmdbId ? ApiProviderType.TMDB : undefined,
                externalApiId: params.tmdbId,
                imdbId: params.imdbId,
                status,
                rating: rating ?? undefined,
                comment,
                firstWatchProgress: params.watchedEpisodes,
            }));
        };

        const singleFile = supported.length === 1;

        for (const file of supported) {
            const lower = file.path.toLowerCase();

            if (lower.endsWith(".csv")) {
                const parsed = parseCsvRecords(file.content);
                if (parsed.headers.length === 0) {
                    if (singleFile) throw new Error(`"${file.name}" is empty.`);
                    continue;
                }

                const cols = new Map(parsed.headers.map(h => [h.toLowerCase(), h]));
                const titleCol = cols.get("title");
                const typeCol = cols.get("type");
                const statusCol = cols.get("watchlist") ?? cols.get("watchlist status") ?? cols.get("status");
                const hasSimklId = cols.has("simkl_id") || cols.has("simkl id");

                if (!titleCol || !typeCol || !statusCol || !hasSimklId) {
                    if (singleFile) {
                        throw new Error(
                            `"${file.name}" does not look like a Simkl CSV backup (expected SIMKL_ID, Title, Type, and Watchlist columns).`,
                        );
                    }
                    continue;
                }

                const yearCol = cols.get("year");
                const ratingCol = cols.get("rating");
                const memoCol = cols.get("memo") ?? cols.get("notes");
                const tmdbCol = cols.get("tmdb") ?? cols.get("tmdb_id") ?? cols.get("tmdb id");
                const imdbCol = cols.get("imdb") ?? cols.get("imdb_id") ?? cols.get("imdb id");
                const malCol = cols.get("mal") ?? cols.get("mal_id") ?? cols.get("mal id");

                const animeTypeCol = cols.get("anime_type") ?? cols.get("anime type");
                const anilistCol = cols.get("anilist_id") ?? cols.get("anilist id") ?? cols.get("anilist");

                filesUsed.push(file.name);

                for (const { rowNumber, values } of parsed.rows) {
                    const rawType = (values[typeCol] ?? "").trim().toLowerCase();
                    const kind = rawType === "movie" || rawType === "movies"
                        ? "movie"
                        : rawType === "anime"
                            ? "anime"
                            : rawType === "show" || rawType === "shows" || rawType === "tv"
                                ? "show"
                                : null;

                    if (!kind) {
                        issues.push({
                            file: file.name,
                            row: rowNumber,
                            title: values[titleCol]?.trim() || undefined,
                            severity: "skipped",
                            reason: `Unsupported Simkl type "${values[typeCol] ?? ""}".`,
                        });
                        continue;
                    }

                    pushItem({
                        kind,
                        title: values[titleCol]?.trim() || undefined,
                        year: yearCol ? extractYear(values[yearCol]) : undefined,
                        tmdbId: tmdbCol ? parsePositiveIntString(values[tmdbCol]) : undefined,
                        imdbId: imdbCol ? parseValidImdbId(values[imdbCol]) : undefined,
                        malId: malCol ? parsePositiveIntString(values[malCol]) : undefined,
                        animeType: animeTypeCol ? values[animeTypeCol] : undefined,
                        anilistId: anilistCol ? parsePositiveIntString(values[anilistCol]) : undefined,
                        rawStatus: values[statusCol],
                        rawRating: ratingCol ? values[ratingCol] : undefined,
                        rawMemo: memoCol ? values[memoCol] : undefined,
                        fileName: file.name,
                        row: rowNumber,
                    });
                }
                continue;
            }

            // JSON backup
            let parsed: unknown;
            try {
                parsed = JSON.parse(file.content.replace(/^\uFEFF/, ""));
            }
            catch {
                if (singleFile) throw new Error(`Could not parse JSON in "${file.name}".`);
                continue;
            }

            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
                if (singleFile) {
                    throw new Error(`"${file.name}" does not look like a Simkl JSON backup (expected an object with movies, shows, or anime arrays).`);
                }
                continue;
            }

            const root = parsed as Record<string, unknown>;
            const sections: { key: "movies" | "shows" | "anime"; kind: "movie" | "show" | "anime" }[] = [
                { key: "movies", kind: "movie" },
                { key: "shows", kind: "show" },
                { key: "anime", kind: "anime" },
            ];

            const presentSections = sections.filter(s => Array.isArray(root[s.key]));
            if (presentSections.length === 0) {
                if (singleFile) {
                    throw new Error(`"${file.name}" does not contain any Simkl movies, shows, or anime arrays.`);
                }
                continue;
            }

            filesUsed.push(file.name);

            for (const { key, kind } of presentSections) {
                const entries = (root[key] as unknown[]).filter((x): x is SimklJsonItem => Boolean(x && typeof x === "object"));
                entries.forEach((entry, idx) => {
                    const body = entry.movie ?? entry.show ?? entry.anime ?? entry;
                    const ids = body.ids ?? entry.ids;
                    const user = entry.user_data;

                    pushItem({
                        kind,
                        title: body.title?.trim() || undefined,
                        year: extractYear(body.year),
                        tmdbId: parsePositiveIntString(ids?.tmdb),
                        imdbId: parseValidImdbId(ids?.imdb),
                        malId: parsePositiveIntString(ids?.mal),
                        anilistId: parsePositiveIntString(ids?.anilist),
                        animeType: body.anime_type?.trim() || entry.anime_type?.trim() || undefined,
                        rawStatus: user?.status ?? entry.status,
                        rawRating: user?.user_rating ?? user?.rating ?? entry.user_rating ?? entry.rating,
                        rawMemo: user?.memo ?? entry.memo,
                        watchedEpisodes: kind === "movie" ? undefined : countWatchedEpisodes(entry),
                        fileName: file.name,
                        row: idx + 1,
                    });
                });
            }
        }

        if (filesUsed.length === 0) {
            throw new Error("No recognized Simkl CSV or JSON backup files were found.");
        }

        const collapsedAnime = collapseAnimeEntries(unmappedAnime);

        return {
            filesUsed,
            items: [...directItems.values(), ...collapsedAnime.items],
            issues: [...issues, ...collapsedAnime.issues],
        };
    },
};
