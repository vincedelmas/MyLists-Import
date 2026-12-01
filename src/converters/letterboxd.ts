import {parseCsvRecords} from "@/lib/csv";
import type {ConversionIssue, ConverterDefinition, InputFile} from "@/converters/types";
import {capComment, MediaType, REDO_MAX, Status, stripUndefined, type MyListsImportItem} from "@/lib/mylists-schema";


type LetterboxdKind = "watched" | "ratings" | "watchlist" | "diary" | "reviews" | "likes";

interface FilmDraft {
    name: string;
    year: string;
    status: typeof Status.COMPLETED | typeof Status.PLANNED;
    rating?: number;
    favorite?: boolean;
    comment?: string;
    reviewDate?: string;
    redo: number;
}


const YEAR_PATTERN = /^[1-9]\d{3}$/;
const IGNORED_PATH_PREFIXES = ["deleted/", "orphaned/", "lists/"];
const IGNORED_FILES = new Set(["profile.csv", "comments.csv", "likes/lists.csv", "likes/reviews.csv"]);


const isIgnoredLetterboxdPath = (path: string): boolean => {
    const lower = path.toLowerCase();
    return IGNORED_PATH_PREFIXES.some(prefix => lower.startsWith(prefix)) || IGNORED_FILES.has(lower);
};


const classifyByPath = (file: InputFile): LetterboxdKind | null => {
    const path = file.path.toLowerCase();
    const base = file.name.toLowerCase();

    if (path === "likes/films.csv" || base === "films.csv") return "likes";
    if (base === "watched.csv") return "watched";
    if (base === "ratings.csv") return "ratings";
    if (base === "watchlist.csv") return "watchlist";
    if (base === "diary.csv") return "diary";
    if (base === "reviews.csv") return "reviews";
    return null;
};


const classifyByHeaders = (file: InputFile, headers: string[]): LetterboxdKind | null => {
    // Fallback by header inspection if a user renamed an individual CSV file.
    const headerSet = new Set(headers);
    if (!headerSet.has("Name") || !headerSet.has("Year") || !headerSet.has("Letterboxd URI")) {
        return null;
    }
    if (headerSet.has("Review")) return "reviews";
    if (headerSet.has("Rewatch") && (headerSet.has("Watched Date") || headerSet.has("WatchedDate"))) return "diary";
    if (headerSet.has("Rating")) return "ratings";

    throw new Error(
        `Could not tell whether "${file.name}" is watched.csv, watchlist.csv, or likes/films.csv. `
        + "Keep the original Letterboxd filename or drop the full .zip export.",
    );
};


const parseHalfStarRating = (raw: string | undefined): number | null | "invalid" => {
    const trimmed = raw?.trim();
    if (!trimmed) return null;
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < 0.5 || value > 5 || Math.round(value * 2) !== value * 2) {
        return "invalid";
    }
    return value * 2;
};


const filmKey = (name: string, year: string) => `${name.toLowerCase()}::${year}`;


export const letterboxdConverter: ConverterDefinition = {
    id: "letterboxd",
    name: "Letterboxd",
    tagline: "Movies, ratings, watchlist, likes, rewatches, and reviews — merged from one ZIP or CSVs.",
    accept: ".zip,.csv,application/zip,text/csv",
    multiple: true,
    fileHint: "Drop your Letterboxd .zip export directly, or select any combination of ratings.csv, watched.csv, watchlist.csv, diary.csv, reviews.csv, and likes/films.csv.",
    exportUrl: "https://letterboxd.com/user/exportdata/",
    exportLinkLabel: "Open Letterboxd Data Export",
    supportedMediaTypes: [MediaType.MOVIES],
    instructions: [
        "Export your account data from Letterboxd — you will receive a single .zip archive.",
        "Drop the .zip file directly below (no need to unzip it), or drop individual CSV files together.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Star ratings (0.5–5) are automatically scaled to 1–10.",
        "Films already in watched/ratings/diary stay Completed even if they also appear in watchlist.csv.",
        "Liked films become Favorites, diary rewatches become Re-watches, and your latest review becomes your Comment.",
        "Deleted, orphaned, and custom list files inside the ZIP are ignored automatically.",
    ],
    convert: (files) => {
        const grouped: Record<LetterboxdKind, { file: InputFile; rows: ReturnType<typeof parseCsvRecords>["rows"] }[]> = {
            watched: [],
            ratings: [],
            diary: [],
            reviews: [],
            likes: [],
            watchlist: [],
        };

        const filesUsed: string[] = [];

        for (const file of files) {
            const lowerPath = file.path.toLowerCase();
            if (!lowerPath.endsWith(".csv")) continue;
            if (isIgnoredLetterboxdPath(lowerPath)) continue;

            // Letterboxd custom list CSVs start with a multi-section "Letterboxd list export v7" preamble.
            if (file.content.replace(/^\uFEFF/, "").trimStart().startsWith("Letterboxd list export")) {
                continue;
            }

            const pathKind = classifyByPath(file);
            const parsed = parseCsvRecords(file.content);
            if (parsed.headers.length === 0) continue;

            const kind = pathKind ?? classifyByHeaders(file, parsed.headers);
            if (!kind) continue;

            if (!parsed.headers.includes("Name") || !parsed.headers.includes("Year")) {
                throw new Error(`"${file.name}" does not have the expected Letterboxd columns (Name, Year).`);
            }

            grouped[kind].push({ file, rows: parsed.rows });
            filesUsed.push(file.path);
        }

        if (filesUsed.length === 0) {
            throw new Error(
                "No recognized Letterboxd CSV files found. Drop your Letterboxd .zip export or ratings.csv / watched.csv / watchlist.csv.",
            );
        }

        const films = new Map<string, FilmDraft>();
        const issues: ConversionIssue[] = [];

        const readIdentity = (fileName: string, rowNumber: number, values: Record<string, string>) => {
            const name = values.Name?.trim() ?? "";
            const year = values.Year?.trim() ?? "";

            if (!name) {
                issues.push({ file: fileName, row: rowNumber, severity: "skipped", reason: "Missing movie title." });
                return null;
            }
            if (!YEAR_PATTERN.test(year)) {
                issues.push({ file: fileName, row: rowNumber, title: name, severity: "skipped", reason: `Invalid or missing release year "${year}".` });
                return null;
            }
            return { name, year, key: filmKey(name, year) };
        };

        const ensureCompleted = (name: string, year: string, key: string): FilmDraft => {
            const existing = films.get(key);
            if (existing) {
                existing.status = Status.COMPLETED;
                return existing;
            }
            const draft: FilmDraft = { name, year, status: Status.COMPLETED, redo: 0 };
            films.set(key, draft);
            return draft;
        };

        // 1. watched.csv
        for (const { file, rows } of grouped.watched) {
            for (const { rowNumber, values } of rows) {
                const id = readIdentity(file.name, rowNumber, values);
                if (!id) continue;
                ensureCompleted(id.name, id.year, id.key);
            }
        }

        // 2. ratings.csv (authoritative current rating)
        for (const { file, rows } of grouped.ratings) {
            for (const { rowNumber, values } of rows) {
                const id = readIdentity(file.name, rowNumber, values);
                if (!id) continue;

                const rating = parseHalfStarRating(values.Rating);
                if (rating === "invalid") {
                    issues.push({ file: file.name, row: rowNumber, title: id.name, severity: "skipped", reason: `Invalid rating "${values.Rating}".` });
                    continue;
                }

                const draft = ensureCompleted(id.name, id.year, id.key);
                if (rating !== null) draft.rating = rating;
            }
        }

        // 3. diary.csv (rewatch count + fallback rating)
        for (const { file, rows } of grouped.diary) {
            for (const { rowNumber, values } of rows) {
                const id = readIdentity(file.name, rowNumber, values);
                if (!id) continue;

                const draft = ensureCompleted(id.name, id.year, id.key);
                if (values.Rewatch?.trim().toLowerCase() === "yes" && draft.redo < REDO_MAX) {
                    draft.redo += 1;
                }

                if (draft.rating === undefined) {
                    const rating = parseHalfStarRating(values.Rating);
                    if (rating !== null && rating !== "invalid") draft.rating = rating;
                }
            }
        }

        // 4. reviews.csv (latest review comment + fallback rating)
        for (const { file, rows } of grouped.reviews) {
            for (const { rowNumber, values } of rows) {
                const id = readIdentity(file.name, rowNumber, values);
                if (!id) continue;

                const draft = ensureCompleted(id.name, id.year, id.key);
                if (draft.rating === undefined) {
                    const rating = parseHalfStarRating(values.Rating);
                    if (rating !== null && rating !== "invalid") draft.rating = rating;
                }

                const { value: comment, truncated } = capComment(values.Review);
                if (comment) {
                    const reviewDate = (values["Watched Date"] || values.WatchedDate || values.Date || "").trim();
                    const shouldReplace = draft.comment === undefined
                        || !draft.reviewDate
                        || (reviewDate !== "" && reviewDate >= draft.reviewDate);
                    if (shouldReplace) {
                        draft.comment = comment;
                        draft.reviewDate = reviewDate;
                        if (truncated) {
                            issues.push({
                                file: file.name,
                                row: rowNumber,
                                title: id.name,
                                severity: "warning",
                                reason: "Review exceeded 5,000 characters and was trimmed to fit MyLists.",
                            });
                        }
                    }
                }
            }
        }

        // 5. likes/films.csv (favorites)
        const likesOnly = grouped.watched.length === 0
            && grouped.ratings.length === 0
            && grouped.diary.length === 0
            && grouped.reviews.length === 0
            && grouped.watchlist.length === 0;
        for (const { file, rows } of grouped.likes) {
            for (const { rowNumber, values } of rows) {
                const id = readIdentity(file.name, rowNumber, values);
                if (!id) continue;
                const draft = films.get(id.key);
                if (draft) draft.favorite = true;
                else films.set(id.key, {
                    name: id.name,
                    year: id.year,
                    status: likesOnly ? Status.COMPLETED : Status.PLANNED,
                    redo: 0,
                    favorite: true,
                });
            }
        }

        // 6. watchlist.csv (Planned only if not already watched/rated/logged)
        for (const { file, rows } of grouped.watchlist) {
            for (const { rowNumber, values } of rows) {
                const id = readIdentity(file.name, rowNumber, values);
                if (!id) continue;
                if (films.has(id.key)) continue;
                films.set(id.key, { name: id.name, year: id.year, status: Status.PLANNED, redo: 0 });
            }
        }

        const items: MyListsImportItem[] = [...films.values()].map(draft => stripUndefined({
            mediaType: MediaType.MOVIES,
            mediaName: draft.name,
            releaseDate: draft.year,
            status: draft.status,
            rating: draft.rating,
            favorite: draft.favorite,
            comment: draft.comment,
            redo: draft.redo > 0 ? draft.redo : undefined,
        }));

        return { filesUsed, items, issues };
    },
};
