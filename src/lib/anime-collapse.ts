import {lookupAnimeByAnilistId, lookupAnimeByMalId} from "@/lib/anime-map";
import type {ConversionIssue} from "@/converters/types";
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


export type AnimeStatus = (typeof Status)[
    "IN_PROGRESS" | "COMPLETED" | "ON_HOLD" | "DROPPED" | "PLANNED"
];

export interface AnimeSourceEntry {
    file: string;
    row?: number;
    malId?: number;
    anilistId?: number;
    title?: string;
    year?: string;
    /** Raw format from MAL/AniList, e.g. "TV", "Movie", "OVA", "ONA", "Special", "Music". */
    format?: string;
    status: AnimeStatus;
    rating?: number;
    watchedEpisodes: number;
    rewatches: number;
    comment?: string;
    favorite?: boolean;
}

interface CollapsedShowGroup {
    tmdbId: string;
    entries: { entry: AnimeSourceEntry; season: number | null }[];
}


const SKIPPED_UNMAPPED_FORMATS = new Set(["music", "pv", "cm", "special", "tv_special"]);


const roundRating = (value: number) => Math.round(value * 10) / 10;


const combineShowStatus = (entries: AnimeSourceEntry[]): AnimeStatus => {
    const statuses = new Set(entries.map(e => e.status));
    if (statuses.has(Status.IN_PROGRESS)) return Status.IN_PROGRESS;
    if (statuses.has(Status.COMPLETED) && statuses.has(Status.PLANNED)) return Status.IN_PROGRESS;
    if (statuses.has(Status.ON_HOLD)) return Status.ON_HOLD;
    if (statuses.has(Status.DROPPED)) return Status.DROPPED;
    if (statuses.has(Status.COMPLETED)) return Status.COMPLETED;
    return Status.PLANNED;
};


const mapMovieStatus = (
    entry: AnimeSourceEntry,
    issues: ConversionIssue[],
): typeof Status.COMPLETED | typeof Status.PLANNED => {
    if (entry.status === Status.COMPLETED) return Status.COMPLETED;
    if (entry.status === Status.PLANNED) return Status.PLANNED;

    const resolved = entry.watchedEpisodes > 0 || entry.rating !== undefined
        ? Status.COMPLETED
        : Status.PLANNED;
    issues.push({
        file: entry.file,
        row: entry.row,
        title: entry.title,
        severity: "warning",
        reason: `Anime movie status "${entry.status}" is not supported for Movies in MyLists; mapped to ${resolved}.`,
    });
    return resolved;
};


const entryRichness = (entry: AnimeSourceEntry): number => {
    let score = entry.watchedEpisodes;
    if (entry.rating !== undefined) score += 1000;
    if (entry.comment) score += 500;
    if (entry.status !== Status.PLANNED) score += 200;
    return score;
};


const deduplicateSourceEntries = (entries: AnimeSourceEntry[]): AnimeSourceEntry[] => {
    const byId = new Map<string, AnimeSourceEntry>();
    const unkeyed: AnimeSourceEntry[] = [];

    for (const entry of entries) {
        const key = entry.malId
            ? `mal:${entry.malId}`
            : entry.anilistId
                ? `anilist:${entry.anilistId}`
                : null;
        if (!key) {
            unkeyed.push(entry);
            continue;
        }
        const existing = byId.get(key);
        if (!existing || entryRichness(entry) > entryRichness(existing)) {
            byId.set(key, entry);
        }
    }

    return [...byId.values(), ...unkeyed];
};


export const collapseAnimeEntries = (
    rawEntries: AnimeSourceEntry[],
): { items: MyListsImportItem[]; issues: ConversionIssue[] } => {
    const entries = deduplicateSourceEntries(rawEntries);
    const issues: ConversionIssue[] = [];
    const items: MyListsImportItem[] = [];
    const tvGroups = new Map<string, CollapsedShowGroup>();
    const seenMovies = new Set<string>();
    const seenUnmapped = new Set<string>();

    for (const entry of entries) {
        const mapped = lookupAnimeByMalId(entry.malId) ?? lookupAnimeByAnilistId(entry.anilistId);

        if (mapped) {
            if (mapped.kind === "movie") {
                if (seenMovies.has(mapped.tmdbId)) continue;
                seenMovies.add(mapped.tmdbId);

                const status = mapMovieStatus(entry, issues);
                const { value: comment, truncated } = capComment(entry.comment);
                if (truncated) {
                    issues.push({
                        file: entry.file,
                        row: entry.row,
                        title: entry.title,
                        severity: "warning",
                        reason: "Comment exceeded 5,000 characters and was trimmed to fit MyLists.",
                    });
                }

                items.push(stripUndefined({
                    mediaType: MediaType.MOVIES,
                    mediaName: entry.title,
                    releaseDate: entry.year,
                    externalApiSource: ApiProviderType.TMDB,
                    externalApiId: mapped.tmdbId,
                    status,
                    rating: entry.rating,
                    favorite: entry.favorite,
                    comment,
                    redo: entry.rewatches > 0 ? Math.min(entry.rewatches, REDO_MAX) : undefined,
                }));
                continue;
            }

            if (mapped.season === 0) {
                issues.push({
                    file: entry.file,
                    row: entry.row,
                    title: entry.title ?? `MAL #${entry.malId ?? entry.anilistId}`,
                    severity: "skipped",
                    reason: "Mapped to TMDB Specials (Season 0), which MyLists does not track as a separate season.",
                });
                continue;
            }

            const existing = tvGroups.get(mapped.tmdbId);
            if (existing) {
                existing.entries.push({ entry, season: mapped.season });
            }
            else {
                tvGroups.set(mapped.tmdbId, {
                    tmdbId: mapped.tmdbId,
                    entries: [{ entry, season: mapped.season }],
                });
            }
            continue;
        }

        // Unmapped entry fallback
        const normalizedFormat = (entry.format ?? "").trim().toLowerCase().replace(/\s+/g, "_");
        if (SKIPPED_UNMAPPED_FORMATS.has(normalizedFormat)) {
            issues.push({
                file: entry.file,
                row: entry.row,
                title: entry.title,
                severity: "skipped",
                reason: `Anime format "${entry.format}" is skipped when not mapped to a TMDB show or movie.`,
            });
            continue;
        }

        if (!entry.title) {
            issues.push({
                file: entry.file,
                row: entry.row,
                severity: "skipped",
                reason: `Anime ID ${entry.malId ?? entry.anilistId ?? "unknown"} is not in the offline TMDB map and has no title.`,
            });
            continue;
        }

        const unmappedKey = `${normalizedFormat === "movie" ? "movie" : "anime"}::${entry.title.toLowerCase()}`;
        if (seenUnmapped.has(unmappedKey)) continue;
        seenUnmapped.add(unmappedKey);

        const { value: comment, truncated } = capComment(entry.comment);
        if (truncated) {
            issues.push({
                file: entry.file,
                row: entry.row,
                title: entry.title,
                severity: "warning",
                reason: "Comment exceeded 5,000 characters and was trimmed to fit MyLists.",
            });
        }

        issues.push({
            file: entry.file,
            row: entry.row,
            title: entry.title,
            severity: "warning",
            reason: "Not found in the offline anime-to-TMDB map; exported by title for MyLists search.",
        });

        if (normalizedFormat === "movie") {
            const status = mapMovieStatus(entry, issues);
            items.push(stripUndefined({
                mediaType: MediaType.MOVIES,
                mediaName: entry.title,
                releaseDate: entry.year,
                status,
                rating: entry.rating,
                favorite: entry.favorite,
                comment,
                redo: entry.rewatches > 0 ? Math.min(entry.rewatches, REDO_MAX) : undefined,
            }));
        }
        else {
            items.push(stripUndefined({
                mediaType: MediaType.ANIME,
                mediaName: entry.title,
                releaseDate: entry.year,
                status: entry.status,
                rating: entry.rating,
                favorite: entry.favorite,
                comment,
                firstWatchProgress: entry.watchedEpisodes > 0 ? Math.min(entry.watchedEpisodes, PROGRESS_MAX) : undefined,
            }));
        }
    }

    // Finalize collapsed TMDB anime TV shows
    for (const group of tvGroups.values()) {
        // Order entries by season ascending (null seasons last) so Season 1 supplies canonical title/year
        const ordered = [...group.entries].sort((a, b) => (a.season ?? 9999) - (b.season ?? 9999));
        const allEntries = ordered.map(o => o.entry);

        const canonicalTitle = ordered.find(o => o.entry.title)?.entry.title;
        const years = allEntries.map(e => e.year).filter((y): y is string => Boolean(y)).sort();
        const releaseDate = years[0];
        const status = combineShowStatus(allEntries);
        const favorite = allEntries.some(e => e.favorite) ? true : undefined;

        const totalWatched = allEntries.reduce((sum, e) => sum + Math.max(0, e.watchedEpisodes), 0);
        const firstWatchProgress = totalWatched > 0 ? Math.min(totalWatched, PROGRESS_MAX) : undefined;

        // Per-season aggregation (handles split cours sharing the same TMDB season, e.g. AoT S3 Part 1 + Part 2)
        const bySeason = new Map<number, { ratings: number[]; redos: number[]; active: boolean }>();
        for (const { entry, season } of ordered) {
            if (season === null || season < 1) continue;
            const active = entry.status !== Status.PLANNED
                || entry.watchedEpisodes > 0
                || entry.rating !== undefined
                || entry.rewatches > 0;

            const bucket = bySeason.get(season) ?? { ratings: [], redos: [], active: false };
            if (active) bucket.active = true;
            if (entry.rating !== undefined) bucket.ratings.push(entry.rating);
            if (entry.rewatches > 0) bucket.redos.push(entry.rewatches);
            bySeason.set(season, bucket);
        }

        const activeSeasons = [...bySeason.entries()]
            .filter(([, bucket]) => bucket.active)
            .sort(([a], [b]) => a - b)
            .map(([season, bucket]) => ({
                season,
                redo: bucket.redos.length > 0 ? Math.min(Math.max(...bucket.redos), REDO_MAX) : 0,
                rating: bucket.ratings.length > 0
                    ? roundRating(bucket.ratings.reduce((a, b) => a + b, 0) / bucket.ratings.length)
                    : null,
            }));

        const allRatings = allEntries.map(e => e.rating).filter((r): r is number => r !== undefined);
        const avgRating = allRatings.length > 0
            ? roundRating(allRatings.reduce((a, b) => a + b, 0) / allRatings.length)
            : undefined;

        const commentParts = ordered
            .filter(o => o.entry.comment?.trim())
            .map(o => ({ season: o.season, text: o.entry.comment!.trim() }));

        const mergedCommentRaw = commentParts.length <= 1
            ? commentParts[0]?.text
            : commentParts.map(p => (p.season ? `S${p.season}: ${p.text}` : p.text)).join("\n\n");

        const { value: comment, truncated } = capComment(mergedCommentRaw);
        if (truncated) {
            issues.push({
                file: allEntries[0].file,
                title: canonicalTitle,
                severity: "warning",
                reason: "Merged season comments exceeded 5,000 characters and were trimmed to fit MyLists.",
            });
        }

        const hasMeaningfulSeasonData = activeSeasons.some(s => s.rating !== null || s.redo > 0);

        items.push(stripUndefined({
            mediaType: MediaType.ANIME,
            mediaName: canonicalTitle,
            releaseDate,
            externalApiSource: ApiProviderType.TMDB,
            externalApiId: group.tmdbId,
            status,
            rating: avgRating,
            favorite,
            comment,
            firstWatchProgress,
            seasons: hasMeaningfulSeasonData ? activeSeasons : undefined,
        }));
    }

    return { items, issues };
};
