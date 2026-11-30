import {parseCsvRecords} from "@/lib/csv";
import {
    extractYear,
    hasFavoriteTag,
    mapGamePlatform,
    parseFiveStarRating,
} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {capComment, MediaType, Status, stripUndefined, type GamesPlatform, type MyListsImportItem} from "@/lib/mylists-schema";


type GameStatus = (typeof Status)[
    "IN_PROGRESS" | "COMPLETED" | "ENDLESS" | "MULTIPLAYER" | "ON_HOLD" | "DROPPED" | "PLANNED"
];


const parseEmbeddedNames = (raw: string | undefined): string[] => {
    const trimmed = raw?.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
        try {
            const parsed: unknown = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
                return parsed
                    .map(entry => {
                        if (typeof entry === "string") return entry.trim();
                        if (entry && typeof entry === "object") {
                            const obj = entry as Record<string, unknown>;
                            const candidate = obj.name ?? obj.platform_name ?? obj.title;
                            return typeof candidate === "string" ? candidate.trim() : "";
                        }
                        return "";
                    })
                    .filter(Boolean);
            }
            if (parsed && typeof parsed === "object") {
                return Object.entries(parsed as Record<string, unknown>)
                    .filter(([, val]) => Boolean(val))
                    .map(([key]) => key.replace(/_/g, " ").trim());
            }
        }
        catch {
            // Fall back to comma-separated tokens below.
        }
    }

    return trimmed.split(",").map(token => token.trim()).filter(Boolean);
};


const mapGrouveeShelves = (shelfNames: string[], hasRating: boolean): GameStatus => {
    const lower = new Set(shelfNames.map(s => s.toLowerCase()));
    if (lower.has("playing") || lower.has("currently playing")) return Status.IN_PROGRESS;
    if (lower.has("played") || lower.has("completed") || lower.has("beaten")) return Status.COMPLETED;
    if (lower.has("dropped") || lower.has("abandoned") || lower.has("retired")) return Status.DROPPED;
    if (lower.has("on hold") || lower.has("on-hold") || lower.has("paused")) return Status.ON_HOLD;
    if (lower.has("backlog") || lower.has("wish list") || lower.has("wishlist") || lower.has("to play")) {
        return Status.PLANNED;
    }
    return hasRating ? Status.COMPLETED : Status.PLANNED;
};


const pickFirstPlatform = (platformNames: string[]): GamesPlatform | undefined => {
    for (const name of platformNames) {
        const mapped = mapGamePlatform(name);
        if (mapped) return mapped;
    }
    return undefined;
};


export const grouveeConverter: ConverterDefinition = {
    id: "grouvee",
    name: "Grouvee",
    tagline: "Games, shelves, platforms, star ratings, release years, and reviews from your Grouvee CSV export.",
    accept: ".csv,text/csv",
    multiple: false,
    fileHint: "Drop your Grouvee collection export .csv file from Settings → Export your collection to a CSV file.",
    exportUrl: "https://www.grouvee.com/export/",
    exportLinkLabel: "Open Grouvee Export",
    supportedMediaTypes: [MediaType.GAMES],
    instructions: [
        "Open Grouvee → Settings → Export your collection to a CSV file (Grouvee emails you the download link).",
        "Download the CSV file and drop it below.",
        "Upload the generated MyLists JSON file in MyLists Settings → Imports.",
    ],
    notes: [
        "Parses Grouvee's JSON-encoded shelves and platforms cells automatically.",
        "Shelves map Playing → In Progress, Played → Completed, Dropped → Dropped, On Hold → On Hold, and Backlog / Wish List → Planned.",
        "Ratings (1–5 stars) scale to 2–10, and games on a 'Favorites' shelf are flagged as Favorite.",
    ],
    convert: (files) => {
        const csvFiles = files.filter(f => f.path.toLowerCase().endsWith(".csv"));
        if (csvFiles.length === 0) {
            throw new Error("Drop your Grouvee collection export .csv file.");
        }

        const itemsByKey = new Map<string, MyListsImportItem>();
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        for (const file of csvFiles) {
            const parsed = parseCsvRecords(file.content);
            if (parsed.headers.length === 0) throw new Error(`"${file.name}" is empty.`);

            const headerSet = new Set(parsed.headers);
            if (!headerSet.has("name") || !headerSet.has("shelves")) {
                throw new Error(`"${file.name}" does not look like a Grouvee CSV export (missing name or shelves column).`);
            }

            filesUsed.push(file.name);

            for (const { rowNumber, values } of parsed.rows) {
                const title = values.name?.trim() ?? "";
                if (!title) {
                    issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Missing game title." });
                    continue;
                }

                const rating = parseFiveStarRating(values.rating, { allowZeroAsUnrated: true, step: 0.5 });
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "skipped",
                        reason: `Invalid Grouvee rating "${values.rating}".`,
                    });
                    continue;
                }

                const shelves = parseEmbeddedNames(values.shelves);
                const status = mapGrouveeShelves(shelves, rating !== null);
                const shelfSet = new Set(shelves.map(s => s.toLowerCase()));
                const favorite = hasFavoriteTag(shelfSet) ? true : undefined;

                const platforms = parseEmbeddedNames(values.platforms);
                const platform = pickFirstPlatform(platforms);
                const releaseDate = extractYear(values.release_date);

                const { value: comment, truncated } = capComment(values.review);
                if (truncated) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "warning",
                        reason: "Review exceeded 5,000 characters and was trimmed to fit MyLists.",
                    });
                }

                const key = `${title.toLowerCase()}::${releaseDate ?? ""}`;
                if (itemsByKey.has(key)) continue;

                itemsByKey.set(key, stripUndefined({
                    mediaType: MediaType.GAMES,
                    mediaName: title,
                    releaseDate,
                    platform,
                    status,
                    rating: rating ?? undefined,
                    favorite,
                    comment,
                }));
            }
        }

        return {
            filesUsed,
            items: [...itemsByKey.values()],
            issues,
        };
    },
};
