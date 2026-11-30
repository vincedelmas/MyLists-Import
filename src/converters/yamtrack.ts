import {collapseAnimeEntries, type AnimeSourceEntry, type AnimeStatus} from "@/lib/anime-collapse";
import {parseCsvRecords} from "@/lib/csv";
import {parseTenPointRating} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {
    ApiProviderType,
    capComment,
    MediaType,
    PLAYTIME_MAX_MINUTES,
    PROGRESS_MAX,
    REDO_MAX,
    Status,
    stripUndefined,
    type MyListsImportItem,
} from "@/lib/mylists-schema";


type CommonStatus = (typeof Status)[
    "COMPLETED" | "IN_PROGRESS" | "PLANNED" | "ON_HOLD" | "DROPPED"
];

interface TvDraft {
    key: string;
    title?: string;
    tmdbId?: string;
    status: CommonStatus;
    rating?: number;
    comment?: string;
    firstWatchProgress?: number;
    seasonRatings: Map<number, number>;
    watchedSeasons: Set<number>;
    episodeSet: Set<string>;
}


const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;


const parsePositiveIntString = (raw: string | undefined): string | undefined => {
    const trimmed = raw?.trim();
    if (!trimmed || !POSITIVE_INT_PATTERN.test(trimmed)) return undefined;
    const n = Number(trimmed);
    return Number.isSafeInteger(n) ? trimmed : undefined;
};


const parseNonNegInt = (raw: string | undefined): number | undefined => {
    const trimmed = raw?.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isInteger(n) && n >= 0 ? n : undefined;
};


/** Parse Yamtrack game playtime ("3h 00min", "12h 30m", "03:00", or integer minutes) into minutes. */
const parseYamtrackPlaytimeMinutes = (raw: string | undefined): number | undefined => {
    const trimmed = raw?.trim();
    if (!trimmed) return undefined;

    const unitMatch = trimmed.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:s|utes?)?)?)?$/i);
    if (unitMatch && (unitMatch[1] || unitMatch[2])) {
        const hours = Number(unitMatch[1] ?? 0);
        const mins = Number(unitMatch[2] ?? 0);
        const total = Math.round(hours * 60 + mins);
        return total > 0 ? Math.min(total, PLAYTIME_MAX_MINUTES) : undefined;
    }

    const colonMatch = trimmed.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (colonMatch) {
        const hours = Number(colonMatch[1]);
        const mins = Number(colonMatch[2]);
        const secs = Number(colonMatch[3] ?? 0);
        const total = Math.round(hours * 60 + mins + secs / 60);
        return total > 0 ? Math.min(total, PLAYTIME_MAX_MINUTES) : undefined;
    }

    const plain = Number(trimmed);
    if (Number.isFinite(plain) && plain > 0) {
        return Math.min(Math.round(plain), PLAYTIME_MAX_MINUTES);
    }

    return undefined;
};


const mapYamtrackStatus = (raw: string | undefined): CommonStatus | null => {
    const normalized = (raw ?? "").trim().toLowerCase();
    if (normalized === "completed") return Status.COMPLETED;
    if (normalized === "in progress" || normalized === "in_progress") return Status.IN_PROGRESS;
    if (normalized === "planning" || normalized === "planned") return Status.PLANNED;
    if (normalized === "paused" || normalized === "on hold" || normalized === "on-hold") return Status.ON_HOLD;
    if (normalized === "dropped") return Status.DROPPED;
    return null;
};


export const yamtrackConverter: ConverterDefinition = {
    id: "yamtrack",
    name: "Yamtrack",
    tagline: "All 6 media types (movies, TV + season ratings, anime, manga, games, books) with exact provider IDs.",
    accept: ".csv,text/csv",
    multiple: false,
    fileHint: "Drop your Yamtrack CSV export from Settings → Data → Export to CSV.",
    exportUrl: "https://github.com/FuzzyGrim/Yamtrack",
    exportLinkLabel: "Yamtrack Docs",
    supportedMediaTypes: [MediaType.MOVIES, "tv", MediaType.ANIME, MediaType.MANGA, MediaType.GAMES, MediaType.BOOKS],
    instructions: [
        "In Yamtrack, go to Settings → Export Data and download your CSV backup.",
        "Drop the exported .csv file below.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Preserves exact provider IDs: TMDB for movies/TV/anime, IGDB for games, MAL for manga, and Google Books for books.",
        "TV season rows merge their per-season scores into the parent TV show, and episode rows are folded cleanly into watch progress.",
        "MAL-sourced anime entries run through the offline anime-to-TMDB season collapser automatically.",
        "Game playtime strings (e.g. '3h 00min') convert to minutes; Comics are skipped since MyLists does not have a Comics category.",
    ],
    convert: (files) => {
        const csvFiles = files.filter(f => f.path.toLowerCase().endsWith(".csv"));
        if (csvFiles.length === 0) {
            throw new Error("Drop your Yamtrack exported .csv file.");
        }

        const directItems = new Map<string, MyListsImportItem>();
        const tvShows = new Map<string, TvDraft>();
        const malAnimeEntries: AnimeSourceEntry[] = [];
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        const upsertTv = (
            key: string,
            init: { title?: string; tmdbId?: string; status?: CommonStatus },
        ): TvDraft => {
            const existing = tvShows.get(key);
            if (existing) {
                if (!existing.title && init.title) existing.title = init.title;
                if (!existing.tmdbId && init.tmdbId) existing.tmdbId = init.tmdbId;
                return existing;
            }
            const draft: TvDraft = {
                key,
                title: init.title,
                tmdbId: init.tmdbId,
                status: init.status ?? Status.IN_PROGRESS,
                seasonRatings: new Map(),
                watchedSeasons: new Set(),
                episodeSet: new Set(),
            };
            tvShows.set(key, draft);
            return draft;
        };

        for (const file of csvFiles) {
            const parsed = parseCsvRecords(file.content);
            if (parsed.headers.length === 0) throw new Error(`"${file.name}" is empty.`);

            const headerSet = new Set(parsed.headers);
            if (!headerSet.has("media_id") || !headerSet.has("source") || !headerSet.has("media_type")) {
                throw new Error(
                    `"${file.name}" does not look like a Yamtrack CSV export (missing media_id, source, or media_type).`,
                );
            }

            filesUsed.push(file.name);

            for (const { rowNumber, values } of parsed.rows) {
                const mediaType = (values.media_type ?? "").trim().toLowerCase();
                const source = (values.source ?? "").trim().toLowerCase();
                const rawMediaId = values.media_id?.trim() ?? "";
                const title = values.title?.trim() || undefined;
                const rawScore = values.score?.trim();
                const rawProgress = values.progress?.trim();
                const rawNotes = values.notes?.trim();

                const rating = parseTenPointRating(rawScore, { allowZeroAsUnrated: true });
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "skipped",
                        reason: `Invalid Yamtrack score "${rawScore ?? ""}".`,
                    });
                    continue;
                }

                // Child rows for TV shows: season & episode
                if (mediaType === "season" || mediaType === "episode") {
                    const tmdbId = source === "tmdb" ? parsePositiveIntString(rawMediaId) : undefined;
                    const tvKey = tmdbId
                        ? `tv:tmdb:${tmdbId}`
                        : rawMediaId
                            ? `tv:${source}:${rawMediaId}`
                            : title
                                ? `tv:name:${title.toLowerCase()}`
                                : null;
                    if (!tvKey) continue;

                    const seasonNum = parseNonNegInt(values.season_number);
                    if (mediaType === "season") {
                        if (!seasonNum || seasonNum < 1) continue;
                        const draft = upsertTv(tvKey, { title, tmdbId });
                        const seasonStatus = mapYamtrackStatus(values.status);
                        if (seasonStatus !== Status.PLANNED || rating !== null || (parseNonNegInt(rawProgress) ?? 0) > 0) {
                            draft.watchedSeasons.add(seasonNum);
                        }
                        if (rating !== null) {
                            draft.seasonRatings.set(seasonNum, rating);
                        }
                    }
                    else {
                        const epNum = parseNonNegInt(values.episode_number);
                        if (seasonNum && seasonNum >= 1 && epNum && epNum >= 1) {
                            const draft = upsertTv(tvKey, { title, tmdbId });
                            draft.watchedSeasons.add(seasonNum);
                            draft.episodeSet.add(`${seasonNum}:${epNum}`);
                        }
                    }
                    continue;
                }

                if (mediaType === "comic") {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "skipped",
                        reason: "Yamtrack media type \"comic\" is not supported in MyLists.",
                    });
                    continue;
                }

                const status = mapYamtrackStatus(values.status);
                if (!status) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "skipped",
                        reason: `Unrecognized Yamtrack status "${values.status ?? ""}".`,
                    });
                    continue;
                }

                const { value: comment, truncated } = capComment(rawNotes);
                if (truncated) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "warning",
                        reason: "Notes exceeded 5,000 characters and was trimmed to fit MyLists.",
                    });
                }

                if (mediaType === "movie") {
                    const tmdbId = source === "tmdb" ? parsePositiveIntString(rawMediaId) : undefined;
                    if (!tmdbId && !title) {
                        issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Movie row is missing both TMDB ID and title." });
                        continue;
                    }

                    const watchCount = parseNonNegInt(rawProgress) ?? 0;
                    let movieStatus: typeof Status.COMPLETED | typeof Status.PLANNED;
                    if (status === Status.COMPLETED) {
                        movieStatus = Status.COMPLETED;
                    }
                    else if (status === Status.PLANNED) {
                        movieStatus = Status.PLANNED;
                    }
                    else {
                        movieStatus = watchCount > 0 || rating !== null ? Status.COMPLETED : Status.PLANNED;
                        issues.push({
                            file: file.name,
                            row: rowNumber,
                            title,
                            severity: "warning",
                            reason: `Movie status "${status}" is not supported for Movies in MyLists; mapped to ${movieStatus}.`,
                        });
                    }

                    const key = tmdbId ? `movie:tmdb:${tmdbId}` : `movie:name:${title!.toLowerCase()}`;
                    if (directItems.has(key)) continue;

                    directItems.set(key, stripUndefined({
                        mediaType: MediaType.MOVIES,
                        mediaName: title,
                        externalApiSource: tmdbId ? ApiProviderType.TMDB : undefined,
                        externalApiId: tmdbId,
                        status: movieStatus,
                        rating: rating ?? undefined,
                        comment,
                        redo: watchCount > 1 ? Math.min(watchCount - 1, REDO_MAX) : undefined,
                    }));
                    continue;
                }

                if (mediaType === "tv") {
                    const tmdbId = source === "tmdb" ? parsePositiveIntString(rawMediaId) : undefined;
                    if (!tmdbId && !title) {
                        issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "TV row is missing both TMDB ID and title." });
                        continue;
                    }

                    const tvKey = tmdbId
                        ? `tv:tmdb:${tmdbId}`
                        : rawMediaId
                            ? `tv:${source}:${rawMediaId}`
                            : `tv:name:${title!.toLowerCase()}`;
                    const draft = upsertTv(tvKey, { title, tmdbId, status });
                    draft.status = status;
                    if (rating !== null) draft.rating = rating;
                    if (comment) draft.comment = comment;

                    const watched = parseNonNegInt(rawProgress);
                    if (watched && watched > 0) {
                        draft.firstWatchProgress = Math.min(watched, PROGRESS_MAX);
                    }
                    continue;
                }

                if (mediaType === "anime") {
                    if (source === "mal") {
                        const malId = parsePositiveIntString(rawMediaId);
                        malAnimeEntries.push({
                            file: file.name,
                            row: rowNumber,
                            malId: malId ? Number(malId) : undefined,
                            title,
                            status: status as AnimeStatus,
                            rating: rating ?? undefined,
                            watchedEpisodes: parseNonNegInt(rawProgress) ?? 0,
                            rewatches: 0,
                            comment,
                        });
                        continue;
                    }

                    const tmdbId = source === "tmdb" ? parsePositiveIntString(rawMediaId) : undefined;
                    if (!tmdbId && !title) {
                        issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Anime row is missing both ID and title." });
                        continue;
                    }
                    const key = tmdbId ? `anime:tmdb:${tmdbId}` : `anime:name:${title!.toLowerCase()}`;
                    if (directItems.has(key)) continue;

                    const watched = parseNonNegInt(rawProgress);
                    directItems.set(key, stripUndefined({
                        mediaType: MediaType.ANIME,
                        mediaName: title,
                        externalApiSource: tmdbId ? ApiProviderType.TMDB : undefined,
                        externalApiId: tmdbId,
                        status,
                        rating: rating ?? undefined,
                        comment,
                        firstWatchProgress: watched && watched > 0 ? Math.min(watched, PROGRESS_MAX) : undefined,
                    }));
                    continue;
                }

                if (mediaType === "manga") {
                    const malId = source === "mal" ? parsePositiveIntString(rawMediaId) : undefined;
                    if (!malId && !title) {
                        issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Manga row is missing both MAL ID and title." });
                        continue;
                    }
                    const key = malId ? `manga:mal:${malId}` : `manga:name:${title!.toLowerCase()}`;
                    if (directItems.has(key)) continue;

                    const chapters = parseNonNegInt(rawProgress);
                    directItems.set(key, stripUndefined({
                        mediaType: MediaType.MANGA,
                        mediaName: title,
                        externalApiSource: malId ? ApiProviderType.MANGA : undefined,
                        externalApiId: malId,
                        status,
                        rating: rating ?? undefined,
                        comment,
                        currentChapter: chapters && chapters > 0 ? Math.min(chapters, PROGRESS_MAX) : undefined,
                    }));
                    continue;
                }

                if (mediaType === "game") {
                    const igdbId = source === "igdb" ? parsePositiveIntString(rawMediaId) : undefined;
                    if (!igdbId && !title) {
                        issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Game row is missing both IGDB ID and title." });
                        continue;
                    }
                    const key = igdbId ? `game:igdb:${igdbId}` : `game:name:${title!.toLowerCase()}`;
                    if (directItems.has(key)) continue;

                    const playtime = parseYamtrackPlaytimeMinutes(rawProgress);
                    directItems.set(key, stripUndefined({
                        mediaType: MediaType.GAMES,
                        mediaName: title,
                        externalApiSource: igdbId ? ApiProviderType.IGDB : undefined,
                        externalApiId: igdbId,
                        status,
                        rating: rating ?? undefined,
                        comment,
                        playtime,
                    }));
                    continue;
                }

                if (mediaType === "book") {
                    const googleBooksId = source === "google_books" && rawMediaId ? rawMediaId : undefined;
                    if (!googleBooksId && !title) {
                        issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Book row is missing both Google Books ID and title." });
                        continue;
                    }
                    const key = googleBooksId ? `book:gb:${googleBooksId}` : `book:name:${title!.toLowerCase()}`;
                    if (directItems.has(key)) continue;

                    const pages = parseNonNegInt(rawProgress);
                    directItems.set(key, stripUndefined({
                        mediaType: MediaType.BOOKS,
                        mediaName: title,
                        externalApiSource: googleBooksId ? ApiProviderType.BOOKS : undefined,
                        externalApiId: googleBooksId,
                        status,
                        rating: rating ?? undefined,
                        comment,
                        actualPage: pages && pages > 0 ? Math.min(pages, PROGRESS_MAX) : undefined,
                    }));
                    continue;
                }

                issues.push({
                    file: file.name,
                    row: rowNumber,
                    title,
                    severity: "skipped",
                    reason: `Unsupported Yamtrack media_type "${values.media_type ?? ""}".`,
                });
            }
        }

        const tvItems: MyListsImportItem[] = [];
        for (const draft of tvShows.values()) {
            const firstWatchProgress = draft.firstWatchProgress
                ?? (draft.episodeSet.size > 0 ? Math.min(draft.episodeSet.size, PROGRESS_MAX) : undefined);

            let seasons: { season: number; redo: number; rating: number | null }[] | undefined;
            if (draft.seasonRatings.size > 0) {
                const seasonNumbers = [...new Set([
                    ...draft.watchedSeasons,
                    ...draft.seasonRatings.keys(),
                ])].sort((a, b) => a - b);

                seasons = seasonNumbers.map(season => ({
                    season,
                    redo: 0,
                    rating: draft.seasonRatings.get(season) ?? draft.rating ?? null,
                }));
            }

            tvItems.push(stripUndefined({
                mediaType: "tv" as const,
                mediaName: draft.title,
                externalApiSource: draft.tmdbId ? ApiProviderType.TMDB : undefined,
                externalApiId: draft.tmdbId,
                status: draft.status,
                rating: draft.rating,
                comment: draft.comment,
                firstWatchProgress,
                seasons,
            }));
        }

        const collapsedAnime = collapseAnimeEntries(malAnimeEntries);

        return {
            filesUsed,
            items: [...directItems.values(), ...tvItems, ...collapsedAnime.items],
            issues: [...issues, ...collapsedAnime.issues],
        };
    },
};
