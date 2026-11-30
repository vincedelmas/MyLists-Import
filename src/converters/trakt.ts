import {extractYear, parseTenPointRating} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition, InputFile} from "@/converters/types";
import {
    ApiProviderType,
    capComment,
    MediaType,
    PROGRESS_MAX,
    REDO_MAX,
    Status,
    stripUndefined,
    type MyListsImportItem,
} from "@/lib/mylists-schema";


interface TraktIds {
    trakt?: number | null;
    slug?: string | null;
    imdb?: string | null;
    tmdb?: number | null;
    tvdb?: number | null;
}

interface TraktMediaObj {
    title?: string | null;
    year?: number | string | null;
    aired_episodes?: number | null;
    ids?: TraktIds | null;
}

interface TraktWatchedEpisode {
    number?: number;
    plays?: number;
    last_watched_at?: string;
}

interface TraktWatchedSeason {
    number?: number;
    episodes?: TraktWatchedEpisode[];
}

interface TraktEntry {
    type?: string;
    plays?: number;
    play_count?: number;
    rating?: number;
    notes?: string | null;
    comment?: string | { comment?: string | null } | null;
    section?: string;
    movie?: TraktMediaObj | null;
    show?: TraktMediaObj | null;
    season?: { number?: number; ids?: TraktIds | null } | null;
    episode?: { season?: number; number?: number } | null;
    seasons?: TraktWatchedSeason[];
}

type TraktFileKind =
    | "watched-movies"
    | "watched-shows"
    | "ratings"
    | "watchlist"
    | "history"
    | "playback"
    | "hidden"
    | "comments";

interface MovieDraft {
    key: string;
    title?: string;
    year?: string;
    tmdbId?: string;
    imdbId?: string;
    status: typeof Status.COMPLETED | typeof Status.PLANNED;
    rating?: number;
    comment?: string;
    redo: number;
}

interface ShowDraft {
    key: string;
    title?: string;
    year?: string;
    tmdbId?: string;
    imdbId?: string;
    airedEpisodes?: number;
    status: typeof Status.COMPLETED | typeof Status.IN_PROGRESS | typeof Status.DROPPED | typeof Status.PLANNED;
    explicitStatus: boolean;
    watched: boolean;
    rating?: number;
    comment?: string;
    firstWatchProgress?: number;
    seasonRedos: Map<number, number>;
    seasonRatings: Map<number, number>;
    watchedSeasons: Set<number>;
}


const IMDB_ID_PATTERN = /^tt\d+$/;


const positiveIntString = (value: unknown): string | undefined => {
    if (typeof value === "number" && Number.isInteger(value) && value > 0 && Number.isSafeInteger(value)) {
        return String(value);
    }
    if (typeof value === "string" && /^[1-9]\d*$/.test(value.trim()) && Number.isSafeInteger(Number(value.trim()))) {
        return value.trim();
    }
    return undefined;
};


const validImdbId = (value: unknown): string | undefined => {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return IMDB_ID_PATTERN.test(trimmed) ? trimmed : undefined;
};


const mediaKey = (kind: "movie" | "show", obj: TraktMediaObj): string | null => {
    const tmdb = positiveIntString(obj.ids?.tmdb);
    if (tmdb) return `${kind}:tmdb:${tmdb}`;
    const imdb = validImdbId(obj.ids?.imdb);
    if (imdb) return `${kind}:imdb:${imdb}`;
    const trakt = positiveIntString(obj.ids?.trakt);
    if (trakt) return `${kind}:trakt:${trakt}`;
    const title = obj.title?.trim();
    if (!title) return null;
    const year = extractYear(obj.year) ?? "";
    return `${kind}:name:${title.toLowerCase()}::${year}`;
};


const classifyTraktFile = (file: InputFile): TraktFileKind | null => {
    const path = file.path.toLowerCase();
    const base = file.name.toLowerCase();
    if (!path.endsWith(".json")) return null;

    if (base.startsWith("watched-movies") || path.endsWith("watched/movies.json")) return "watched-movies";
    if (base.startsWith("watched-shows") || path.endsWith("watched/shows.json")) return "watched-shows";
    if (base.startsWith("ratings") || path.includes("ratings/")) return "ratings";
    if (base.includes("watchlist") || path.includes("watchlist/")) return "watchlist";
    if (base.includes("history") || path.includes("history/")) return "history";
    if (base.startsWith("playback") || path.includes("playback/")) return "playback";
    if (base.startsWith("hidden") || path.includes("hidden/")) return "hidden";
    if (base.startsWith("comments") || path.includes("comments/")) return "comments";
    return null;
};


const parseJsonArray = (file: InputFile): TraktEntry[] | null => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(file.content.replace(/^\uFEFF/, ""));
    }
    catch {
        throw new Error(`Could not parse JSON in "${file.name}".`);
    }
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((item): item is TraktEntry => Boolean(item && typeof item === "object"));
};


export const traktConverter: ConverterDefinition = {
    id: "trakt",
    name: "Trakt",
    tagline: "Movies and TV shows with exact TMDB & IMDb IDs, episode progress, season ratings, and watchlists.",
    accept: ".zip,.json,application/zip,application/json",
    multiple: true,
    fileHint: "Drop your Trakt GDPR data export .zip archive directly, or drop individual JSON files (watched-movies.json, watched-shows.json, ratings*.json, watchlist*.json).",
    exportUrl: "https://trakt.tv/settings/data",
    exportLinkLabel: "Open Trakt Data Export",
    supportedMediaTypes: [MediaType.MOVIES, "tv"],
    instructions: [
        "Open Trakt → Settings → Data → Request a raw data export (ZIP).",
        "Drop the downloaded .zip file below (or individual JSON files from inside it).",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Preserves exact TMDB IDs (and IMDb IDs) so MyLists matches movies and shows directly without title search.",
        "TV shows are tagged as TV (Auto), so MyLists automatically routes anime to Anime and live-action shows to Series.",
        "Watched episode counts map to firstWatchProgress, and per-season ratings or full-season rewatches carry over into seasons.",
        "Hidden progress shows map to Dropped, active playback entries map to In Progress, and watchlist-only entries map to Planned.",
    ],
    convert: (files) => {
        const grouped: Record<TraktFileKind, { file: InputFile; entries: TraktEntry[] }[]> = {
            "watched-movies": [],
            "watched-shows": [],
            ratings: [],
            watchlist: [],
            history: [],
            playback: [],
            hidden: [],
            comments: [],
        };

        const filesUsed: string[] = [];

        for (const file of files) {
            const kind = classifyTraktFile(file);
            if (!kind) continue;
            const entries = parseJsonArray(file);
            if (!entries) continue;
            grouped[kind].push({ file, entries });
            filesUsed.push(file.path);
        }

        if (filesUsed.length === 0) {
            throw new Error(
                "No recognized Trakt JSON export files found. Drop your Trakt data export .zip or watched-movies.json / watched-shows.json / ratings.json / watchlist.json.",
            );
        }

        const movies = new Map<string, MovieDraft>();
        const shows = new Map<string, ShowDraft>();
        const issues: ConversionIssue[] = [];

        const upsertMovie = (
            obj: TraktMediaObj,
            status: typeof Status.COMPLETED | typeof Status.PLANNED,
            file: string,
            index: number,
        ): MovieDraft | null => {
            const key = mediaKey("movie", obj);
            if (!key) {
                issues.push({ file, row: index + 1, severity: "skipped", reason: "Movie entry is missing both title and IDs." });
                return null;
            }
            const existing = movies.get(key);
            const tmdbId = positiveIntString(obj.ids?.tmdb);
            const imdbId = validImdbId(obj.ids?.imdb);
            const title = obj.title?.trim() || undefined;
            const year = extractYear(obj.year);

            if (existing) {
                if (status === Status.COMPLETED) existing.status = Status.COMPLETED;
                if (!existing.tmdbId && tmdbId) existing.tmdbId = tmdbId;
                if (!existing.imdbId && imdbId) existing.imdbId = imdbId;
                if (!existing.title && title) existing.title = title;
                if (!existing.year && year) existing.year = year;
                return existing;
            }

            const draft: MovieDraft = { key, title, year, tmdbId, imdbId, status, redo: 0 };
            movies.set(key, draft);
            return draft;
        };

        const upsertShow = (
            obj: TraktMediaObj,
            status: ShowDraft["status"],
            file: string,
            index: number,
        ): ShowDraft | null => {
            const key = mediaKey("show", obj);
            if (!key) {
                issues.push({ file, row: index + 1, severity: "skipped", reason: "Show entry is missing both title and IDs." });
                return null;
            }
            const existing = shows.get(key);
            const tmdbId = positiveIntString(obj.ids?.tmdb);
            const imdbId = validImdbId(obj.ids?.imdb);
            const title = obj.title?.trim() || undefined;
            const year = extractYear(obj.year);
            const airedEpisodes = typeof obj.aired_episodes === "number" && Number.isInteger(obj.aired_episodes) && obj.aired_episodes > 0
                ? obj.aired_episodes
                : undefined;

            if (existing) {
                if (existing.status === Status.PLANNED && status !== Status.PLANNED) {
                    existing.status = status;
                }
                if (!existing.tmdbId && tmdbId) existing.tmdbId = tmdbId;
                if (!existing.imdbId && imdbId) existing.imdbId = imdbId;
                if (!existing.title && title) existing.title = title;
                if (!existing.year && year) existing.year = year;
                if (!existing.airedEpisodes && airedEpisodes) existing.airedEpisodes = airedEpisodes;
                return existing;
            }

            const draft: ShowDraft = {
                key,
                title,
                year,
                tmdbId,
                imdbId,
                airedEpisodes,
                status,
                explicitStatus: false,
                watched: status !== Status.PLANNED,
                seasonRedos: new Map(),
                seasonRatings: new Map(),
                watchedSeasons: new Set(),
            };
            shows.set(key, draft);
            return draft;
        };

        // 1. watched-movies.json
        for (const { file, entries } of grouped["watched-movies"]) {
            entries.forEach((entry, idx) => {
                if (!entry.movie) return;
                const draft = upsertMovie(entry.movie, Status.COMPLETED, file.name, idx);
                if (!draft) return;
                const plays = entry.plays ?? entry.play_count ?? 1;
                if (Number.isInteger(plays) && plays > 1) {
                    draft.redo = Math.min(plays - 1, REDO_MAX);
                }
            });
        }

        // 2. watched-shows.json
        for (const { file, entries } of grouped["watched-shows"]) {
            entries.forEach((entry, idx) => {
                if (!entry.show) return;
                const draft = upsertShow(entry.show, Status.COMPLETED, file.name, idx);
                if (!draft) return;
                draft.watched = true;

                if (Array.isArray(entry.seasons)) {
                    let uniqueEpisodes = 0;
                    for (const season of entry.seasons) {
                        const seasonNumber = season.number;
                        if (!Number.isInteger(seasonNumber) || (seasonNumber ?? 0) < 1) continue;
                        const episodes = Array.isArray(season.episodes) ? season.episodes : [];
                        if (episodes.length === 0) continue;

                        draft.watchedSeasons.add(seasonNumber!);
                        uniqueEpisodes += episodes.length;

                        const playCounts = episodes.map(ep => (Number.isInteger(ep.plays) && (ep.plays ?? 0) > 0 ? ep.plays! : 1));
                        const minPlays = Math.min(...playCounts);
                        if (minPlays > 1) {
                            draft.seasonRedos.set(seasonNumber!, Math.min(minPlays - 1, REDO_MAX));
                        }
                    }

                    if (uniqueEpisodes > 0) {
                        draft.firstWatchProgress = Math.min(uniqueEpisodes, PROGRESS_MAX);
                    }
                }
            });
        }

        // 3. history-*.json fallback (only used when watched-movies / watched-shows are absent)
        const hasWatchedMovies = grouped["watched-movies"].length > 0;
        const hasWatchedShows = grouped["watched-shows"].length > 0;
        if (!hasWatchedMovies || !hasWatchedShows) {
            const historyMoviePlays = new Map<string, number>();
            const historyShowSeasonPlays = new Map<string, Map<number, Map<number, number>>>();

            for (const { file, entries } of grouped.history) {
                entries.forEach((entry, idx) => {
                    if (!hasWatchedMovies && entry.movie && (entry.type === "movie" || !entry.show)) {
                        const draft = upsertMovie(entry.movie, Status.COMPLETED, file.name, idx);
                        if (!draft) return;
                        historyMoviePlays.set(draft.key, (historyMoviePlays.get(draft.key) ?? 0) + 1);
                    }
                    else if (!hasWatchedShows && entry.show && (entry.type === "episode" || entry.episode)) {
                        const draft = upsertShow(entry.show, Status.COMPLETED, file.name, idx);
                        if (!draft) return;
                        draft.watched = true;
                        const s = entry.episode?.season;
                        const e = entry.episode?.number;
                        if (Number.isInteger(s) && (s ?? 0) >= 1 && Number.isInteger(e) && (e ?? 0) >= 1) {
                            draft.watchedSeasons.add(s!);
                            const bySeason = historyShowSeasonPlays.get(draft.key) ?? new Map<number, Map<number, number>>();
                            const byEp = bySeason.get(s!) ?? new Map<number, number>();
                            byEp.set(e!, (byEp.get(e!) ?? 0) + 1);
                            bySeason.set(s!, byEp);
                            historyShowSeasonPlays.set(draft.key, bySeason);
                        }
                    }
                });
            }

            for (const [key, plays] of historyMoviePlays) {
                const draft = movies.get(key);
                if (draft && plays > 1) draft.redo = Math.min(plays - 1, REDO_MAX);
            }
            for (const [key, bySeason] of historyShowSeasonPlays) {
                const draft = shows.get(key);
                if (!draft) continue;
                let uniqueEpisodes = 0;
                for (const [seasonNum, byEp] of bySeason) {
                    uniqueEpisodes += byEp.size;
                    const minPlays = Math.min(...byEp.values());
                    if (minPlays > 1) {
                        draft.seasonRedos.set(seasonNum, Math.min(minPlays - 1, REDO_MAX));
                    }
                }
                if (uniqueEpisodes > 0) draft.firstWatchProgress = Math.min(uniqueEpisodes, PROGRESS_MAX);
            }
        }

        // 4. ratings (*.json)
        for (const { file, entries } of grouped.ratings) {
            entries.forEach((entry, idx) => {
                if (entry.type === "episode" || entry.episode) return;

                const rating = parseTenPointRating(entry.rating, { allowZeroAsUnrated: true });
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title: entry.movie?.title ?? entry.show?.title ?? undefined,
                        severity: "skipped",
                        reason: `Invalid Trakt rating "${entry.rating}".`,
                    });
                    return;
                }
                if (rating === null) return;

                if (entry.movie && (entry.type === "movie" || !entry.show)) {
                    const draft = upsertMovie(entry.movie, Status.COMPLETED, file.name, idx);
                    if (draft) draft.rating = rating;
                }
                else if (entry.show && (entry.type === "season" || entry.season)) {
                    const seasonNumber = entry.season?.number;
                    if (!Number.isInteger(seasonNumber) || (seasonNumber ?? 0) < 1) return;
                    const draft = upsertShow(entry.show, Status.COMPLETED, file.name, idx);
                    if (draft) {
                        draft.watched = true;
                        draft.watchedSeasons.add(seasonNumber!);
                        draft.seasonRatings.set(seasonNumber!, rating);
                    }
                }
                else if (entry.show) {
                    const draft = upsertShow(entry.show, Status.COMPLETED, file.name, idx);
                    if (draft) {
                        draft.watched = true;
                        draft.rating = rating;
                    }
                }
            });
        }

        // 5. playback.json (marks shows currently mid-watch as In Progress)
        for (const { file, entries } of grouped.playback) {
            entries.forEach((entry, idx) => {
                if (entry.show) {
                    const draft = upsertShow(entry.show, Status.IN_PROGRESS, file.name, idx);
                    if (draft) {
                        draft.status = Status.IN_PROGRESS;
                        draft.explicitStatus = true;
                    }
                }
            });
        }

        // 6. hidden.json (hidden from watched progress → Dropped)
        for (const { file, entries } of grouped.hidden) {
            entries.forEach((entry, idx) => {
                if (!entry.show) return;
                if (entry.section && entry.section !== "progress_watched") return;
                const draft = upsertShow(entry.show, Status.DROPPED, file.name, idx);
                if (draft) {
                    draft.status = Status.DROPPED;
                    draft.explicitStatus = true;
                }
            });
        }

        // 7. comments (*.json) — attach written Trakt reviews to matching movies & shows
        for (const { file, entries } of grouped.comments) {
            entries.forEach((entry, idx) => {
                const rawText = typeof entry.comment === "string"
                    ? entry.comment
                    : entry.comment && typeof entry.comment === "object"
                        ? entry.comment.comment
                        : undefined;
                const { value: text, truncated } = capComment(rawText);
                if (!text) return;

                if (entry.movie && (entry.type === "movie" || !entry.show)) {
                    const key = mediaKey("movie", entry.movie);
                    const draft = key ? movies.get(key) : undefined;
                    if (draft && !draft.comment) {
                        draft.comment = text;
                        if (truncated) {
                            issues.push({
                                file: file.name,
                                row: idx + 1,
                                title: draft.title,
                                severity: "warning",
                                reason: "Comment exceeded 5,000 characters and was trimmed to fit MyLists.",
                            });
                        }
                    }
                }
                else if (entry.show && entry.type !== "season" && entry.type !== "episode") {
                    const key = mediaKey("show", entry.show);
                    const draft = key ? shows.get(key) : undefined;
                    if (draft && !draft.comment) {
                        draft.comment = text;
                        if (truncated) {
                            issues.push({
                                file: file.name,
                                row: idx + 1,
                                title: draft.title,
                                severity: "warning",
                                reason: "Comment exceeded 5,000 characters and was trimmed to fit MyLists.",
                            });
                        }
                    }
                }
            });
        }

        // 7. watchlist (*.json) — Planned only if not already watched/rated
        for (const { file, entries } of grouped.watchlist) {
            entries.forEach((entry, idx) => {
                const { value: note, truncated } = capComment(entry.notes);
                if (entry.movie && (entry.type === "movie" || !entry.show)) {
                    const key = mediaKey("movie", entry.movie);
                    if (!key) return;
                    if (movies.has(key)) return;
                    const draft = upsertMovie(entry.movie, Status.PLANNED, file.name, idx);
                    if (draft && note) {
                        draft.comment = note;
                        if (truncated) {
                            issues.push({
                                file: file.name,
                                row: idx + 1,
                                title: draft.title,
                                severity: "warning",
                                reason: "Watchlist note exceeded 5,000 characters and was trimmed to fit MyLists.",
                            });
                        }
                    }
                }
                else if (entry.show && entry.type !== "season" && entry.type !== "episode") {
                    const key = mediaKey("show", entry.show);
                    if (!key) return;
                    if (shows.has(key)) return;
                    const draft = upsertShow(entry.show, Status.PLANNED, file.name, idx);
                    if (draft && note) {
                        draft.comment = note;
                        if (truncated) {
                            issues.push({
                                file: file.name,
                                row: idx + 1,
                                title: draft.title,
                                severity: "warning",
                                reason: "Watchlist note exceeded 5,000 characters and was trimmed to fit MyLists.",
                            });
                        }
                    }
                }
            });
        }

        const items: MyListsImportItem[] = [];

        for (const draft of movies.values()) {
            items.push(stripUndefined({
                mediaType: MediaType.MOVIES,
                mediaName: draft.title,
                releaseDate: draft.year,
                externalApiSource: draft.tmdbId ? ApiProviderType.TMDB : undefined,
                externalApiId: draft.tmdbId,
                imdbId: draft.imdbId,
                status: draft.status,
                rating: draft.rating,
                comment: draft.comment,
                redo: draft.redo > 0 ? draft.redo : undefined,
            }));
        }

        for (const draft of shows.values()) {
            // If Trakt reports aired_episodes and the user hasn't watched all of them yet, mark In Progress.
            const resolvedStatus = !draft.explicitStatus
                && draft.status === Status.COMPLETED
                && draft.firstWatchProgress !== undefined
                && draft.airedEpisodes !== undefined
                && draft.firstWatchProgress < draft.airedEpisodes
                ? Status.IN_PROGRESS
                : draft.status;

            const hasSeasonDetails = draft.seasonRatings.size > 0 || draft.seasonRedos.size > 0;
            let seasons: { season: number; redo: number; rating: number | null }[] | undefined;

            if (hasSeasonDetails) {
                const seasonNumbers = [...new Set([
                    ...draft.watchedSeasons,
                    ...draft.seasonRatings.keys(),
                    ...draft.seasonRedos.keys(),
                ])].sort((a, b) => a - b);

                seasons = seasonNumbers.map(season => ({
                    season,
                    redo: draft.seasonRedos.get(season) ?? 0,
                    rating: draft.seasonRatings.get(season) ?? draft.rating ?? null,
                }));
            }

            items.push(stripUndefined({
                mediaType: "tv" as const,
                mediaName: draft.title,
                releaseDate: draft.year,
                externalApiSource: draft.tmdbId ? ApiProviderType.TMDB : undefined,
                externalApiId: draft.tmdbId,
                imdbId: draft.imdbId,
                status: resolvedStatus,
                rating: draft.rating,
                comment: draft.comment,
                firstWatchProgress: draft.firstWatchProgress,
                seasons,
            }));
        }

        return { filesUsed, items, issues };
    },
};
