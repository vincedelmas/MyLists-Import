import {collapseAnimeEntries, type AnimeSourceEntry, type AnimeStatus} from "@/lib/anime-collapse";
import {
    extractYear,
    parseFiveStarRating,
    parseHundredPointRating,
    parseTenPointRating,
} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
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


type MangaStatus = (typeof Status)[
    "IN_PROGRESS" | "COMPLETED" | "ON_HOLD" | "DROPPED" | "PLANNED"
];

interface AniListMediaObject {
    id?: number;
    idMal?: number | null;
    type?: string;
    format?: string;
    title?: { english?: string | null; romaji?: string | null; native?: string | null; userPreferred?: string | null } | string;
    startDate?: { year?: number | null } | string | null;
}

interface AniListRawEntry {
    mediaId?: number;
    media_id?: number;
    type?: string;
    status?: string;
    score?: number | string | null;
    progress?: number | null;
    repeat?: number | null;
    notes?: string | null;
    media?: AniListMediaObject | null;
}


const positiveInt = (v: unknown): number | undefined => (
    typeof v === "number" && Number.isInteger(v) && v > 0 ? v : undefined
);

const nonNegInt = (v: unknown): number => (
    typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0
);


const mapAniListStatus = (raw: string | undefined): AnimeStatus | MangaStatus | null => {
    const normalized = (raw ?? "").trim().toUpperCase();
    if (normalized === "CURRENT" || normalized === "REPEATING") return Status.IN_PROGRESS;
    if (normalized === "COMPLETED") return Status.COMPLETED;
    if (normalized === "PAUSED") return Status.ON_HOLD;
    if (normalized === "DROPPED") return Status.DROPPED;
    if (normalized === "PLANNING") return Status.PLANNED;
    return null;
};


const readAniListTitle = (media: AniListMediaObject | null | undefined): string | undefined => {
    if (!media?.title) return undefined;
    if (typeof media.title === "string") return media.title.trim() || undefined;
    return (
        media.title.english?.trim()
        || media.title.userPreferred?.trim()
        || media.title.romaji?.trim()
        || media.title.native?.trim()
        || undefined
    );
};


const readAniListYear = (media: AniListMediaObject | null | undefined): string | undefined => {
    if (!media?.startDate) return undefined;
    if (typeof media.startDate === "string") return extractYear(media.startDate);
    return extractYear(media.startDate.year);
};


const extractEntriesFromJson = (
    parsed: unknown,
    fileName: string,
): { entries: AniListRawEntry[]; scoreFormat?: string; defaultType?: string } => {
    if (Array.isArray(parsed)) {
        const entries = parsed.filter((x): x is AniListRawEntry => Boolean(x && typeof x === "object"));
        return { entries };
    }

    if (!parsed || typeof parsed !== "object") {
        throw new Error(`"${fileName}" does not contain a valid AniList JSON object or array.`);
    }

    const root = parsed as Record<string, unknown>;
    const data = (root.data ?? root.Data) as Record<string, unknown> | undefined;
    const collection = (
        data?.MediaListCollection
        ?? root.MediaListCollection
        ?? root
    ) as Record<string, unknown>;

    const userObj = (collection.user ?? root.user) as Record<string, unknown> | undefined;
    const mediaListOptions = userObj?.mediaListOptions as Record<string, unknown> | undefined;
    const scoreFormat = typeof mediaListOptions?.scoreFormat === "string"
        ? mediaListOptions.scoreFormat
        : typeof root.scoreFormat === "string"
            ? root.scoreFormat
            : undefined;

    // MediaListCollection shape: { lists: [{ entries: [...] }] }
    if (Array.isArray(collection.lists)) {
        const lists = collection.lists as unknown[];
        // Distinguish MediaListGroup[] ({ entries: [...] }) from flat GDPR lists ([{ media_id, status, ... }])
        const hasGroupedEntries = lists.some(l => Boolean(l && typeof l === "object" && Array.isArray((l as Record<string, unknown>).entries)));
        if (hasGroupedEntries) {
            const entries: AniListRawEntry[] = [];
            for (const rawList of lists) {
                if (!rawList || typeof rawList !== "object") continue;
                const list = rawList as Record<string, unknown>;
                if (list.isCustomList === true) continue;
                if (Array.isArray(list.entries)) {
                    for (const item of list.entries) {
                        if (item && typeof item === "object") entries.push(item as AniListRawEntry);
                    }
                }
            }
            return { entries, scoreFormat };
        }
        return {
            entries: lists.filter((x): x is AniListRawEntry => Boolean(x && typeof x === "object")),
            scoreFormat,
        };
    }

    // Direct entries array: { entries: [...] }
    if (Array.isArray(collection.entries)) {
        return {
            entries: (collection.entries as unknown[]).filter((x): x is AniListRawEntry => Boolean(x && typeof x === "object")),
            scoreFormat,
        };
    }

    // Separate anime / manga arrays (some GDPR / third-party JSON backups)
    const combined: AniListRawEntry[] = [];
    if (Array.isArray(root.anime)) {
        for (const item of root.anime) {
            if (item && typeof item === "object") combined.push({ ...(item as AniListRawEntry), type: "ANIME" });
        }
    }
    if (Array.isArray(root.manga)) {
        for (const item of root.manga) {
            if (item && typeof item === "object") combined.push({ ...(item as AniListRawEntry), type: "MANGA" });
        }
    }
    if (combined.length > 0) {
        return { entries: combined, scoreFormat };
    }

    throw new Error(
        `"${fileName}" does not match AniList MediaListCollection or GDPR list JSON structure.`,
    );
};


const detectScale = (entries: AniListRawEntry[], scoreFormat?: string): "100" | "10" | "5" | "3" => {
    if (scoreFormat === "POINT_100") return "100";
    if (scoreFormat === "POINT_5") return "5";
    if (scoreFormat === "POINT_3") return "3";
    if (scoreFormat === "POINT_10" || scoreFormat === "POINT_10_DECIMAL") return "10";

    const maxScore = entries.reduce((max, e) => {
        const n = typeof e.score === "number" ? e.score : typeof e.score === "string" && e.score.trim() !== "" ? Number(e.score) : 0;
        return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    return maxScore > 10 ? "100" : "10";
};


const parseAniListScore = (raw: number | string | null | undefined, scale: "100" | "10" | "5" | "3"): number | null | "invalid" => {
    if (raw === undefined || raw === null || raw === "") return null;
    const numeric = typeof raw === "number" ? raw : Number(raw.trim());
    if (!Number.isFinite(numeric)) return "invalid";
    if (numeric === 0) return null;
    if (scale === "100") return parseHundredPointRating(numeric, { allowZeroAsUnrated: true });
    if (scale === "5") return parseFiveStarRating(numeric, { allowZeroAsUnrated: true });
    if (scale === "3") {
        if (numeric === 1) return 3;
        if (numeric === 2) return 6;
        if (numeric === 3) return 9;
        return "invalid";
    }
    return parseTenPointRating(numeric, { allowZeroAsUnrated: true });
};


export const aniListConverter: ConverterDefinition = {
    id: "anilist",
    name: "AniList",
    tagline: "Anime (auto-collapsed across seasons into single TMDB shows & movies) and Manga from AniList JSON.",
    accept: ".json,.zip,application/json,application/zip",
    multiple: true,
    fileHint: "Drop your AniList MediaListCollection JSON (anime and/or manga) or AniList GDPR list JSON export.",
    exportUrl: "https://anilist.co/settings/account",
    exportLinkLabel: "Open AniList Account Settings",
    supportedMediaTypes: [MediaType.ANIME, MediaType.MOVIES, MediaType.MANGA],
    instructions: [
        "Export your AniList list as JSON (via AniList GraphQL MediaListCollection or AniList GDPR data export).",
        "Drop one or more JSON files (or the ZIP archive) below.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Uses the offline AniList/MAL → TMDB mapping to collapse multi-season anime into single MyLists Anime entries with per-season ratings and total watched episodes.",
        "Anime movies route automatically to Movies with their exact TMDB ID.",
        "Manga entries preserve their MAL ID (when idMal is present) for exact MyLists matching, or fall back to title.",
        "Automatically handles AniList scoring systems (100-point, 10-point decimal, 10-point, 5-star, and 3-point smiley).",
    ],
    convert: (files) => {
        const jsonFiles = files.filter(f => f.path.toLowerCase().endsWith(".json"));
        if (jsonFiles.length === 0) {
            throw new Error("Drop at least one AniList .json (or .zip containing JSON) export file.");
        }

        const animeEntries: AnimeSourceEntry[] = [];
        const mangaItems = new Map<string, MyListsImportItem>();
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        const singleFile = jsonFiles.length === 1;

        for (const file of jsonFiles) {
            let parsed: unknown;
            try {
                parsed = JSON.parse(file.content.replace(/^\uFEFF/, ""));
            }
            catch {
                if (singleFile) throw new Error(`Could not parse JSON in "${file.name}".`);
                continue;
            }

            let extracted: { entries: AniListRawEntry[]; scoreFormat?: string; defaultType?: string };
            try {
                extracted = extractEntriesFromJson(parsed, file.name);
            }
            catch (err) {
                if (singleFile) throw err;
                // GDPR ZIP archives include unrelated JSON files (user.json, activities.json, etc.).
                continue;
            }

            const { entries, scoreFormat } = extracted;
            if (entries.length === 0) continue;

            filesUsed.push(file.name);
            const scale = detectScale(entries, scoreFormat);

            entries.forEach((entry, idx) => {
                const anilistId = positiveInt(entry.media?.id ?? entry.mediaId ?? entry.media_id);
                const malId = positiveInt(entry.media?.idMal);
                const title = readAniListTitle(entry.media);
                const year = readAniListYear(entry.media);
                const rawType = (entry.media?.type ?? entry.type ?? "").trim().toUpperCase();
                const format = entry.media?.format?.trim();
                const status = mapAniListStatus(entry.status);

                if (!status) {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title: title ?? (anilistId ? `AniList #${anilistId}` : undefined),
                        severity: "skipped",
                        reason: `Unrecognized AniList status "${entry.status ?? ""}".`,
                    });
                    return;
                }

                const rating = parseAniListScore(entry.score, scale);
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title,
                        severity: "skipped",
                        reason: `Invalid AniList score "${entry.score}".`,
                    });
                    return;
                }

                const progress = nonNegInt(entry.progress);
                const repeat = nonNegInt(entry.repeat);

                const isManga = rawType === "MANGA"
                    || format === "MANGA"
                    || format === "ONE_SHOT"
                    || format === "NOVEL";

                if (isManga) {
                    if (format === "NOVEL") {
                        issues.push({
                            file: file.name,
                            row: idx + 1,
                            title,
                            severity: "skipped",
                            reason: "AniList light novels (format NOVEL) are not mapped to Manga.",
                        });
                        return;
                    }

                    if (!malId && !title) {
                        issues.push({
                            file: file.name,
                            row: idx + 1,
                            severity: "skipped",
                            reason: `AniList manga #${anilistId ?? "unknown"} has neither a MAL ID nor a title.`,
                        });
                        return;
                    }

                    const { value: comment, truncated } = capComment(entry.notes);
                    if (truncated) {
                        issues.push({
                            file: file.name,
                            row: idx + 1,
                            title,
                            severity: "warning",
                            reason: "Notes exceeded 5,000 characters and were trimmed to fit MyLists.",
                        });
                    }

                    const key = malId ? `mal:${malId}` : `name:${title!.toLowerCase()}`;
                    if (mangaItems.has(key)) return;

                    mangaItems.set(key, stripUndefined({
                        mediaType: MediaType.MANGA,
                        mediaName: title,
                        releaseDate: year,
                        externalApiSource: malId ? ApiProviderType.MANGA : undefined,
                        externalApiId: malId ? String(malId) : undefined,
                        status: status as MangaStatus,
                        rating: rating ?? undefined,
                        comment,
                        currentChapter: progress > 0 ? Math.min(progress, PROGRESS_MAX) : undefined,
                        redo: repeat > 0 ? Math.min(repeat, REDO_MAX) : undefined,
                    }));
                    return;
                }

                animeEntries.push({
                    file: file.name,
                    row: idx + 1,
                    malId,
                    anilistId,
                    title,
                    year,
                    format,
                    status: status as AnimeStatus,
                    rating: rating ?? undefined,
                    watchedEpisodes: progress,
                    rewatches: repeat,
                    comment: entry.notes?.trim() || undefined,
                });
            });
        }

        if (filesUsed.length === 0) {
            throw new Error("No AniList list entries were found in the selected file(s).");
        }

        const collapsed = collapseAnimeEntries(animeEntries);
        return {
            filesUsed,
            items: [...collapsed.items, ...mangaItems.values()],
            issues: [...issues, ...collapsed.issues],
        };
    },
};
