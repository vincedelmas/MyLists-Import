import {parseCsvRecords} from "@/lib/csv";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {capComment, MediaType, Status, stripUndefined, type ImportMediaType, type MyListsImportItem} from "@/lib/mylists-schema";


type ImdbFileKind = "ratings" | "watchlist";


const IMDB_ID_PATTERN = /^tt\d+$/;
const YEAR_PATTERN = /^[1-9]\d{3}$/;

const MOVIE_TYPES = new Set(["movie", "tvmovie", "short", "tvshort", "tvspecial", "video"]);
const TV_TYPES = new Set(["tvseries", "tvminiseries"]);
const GAME_TYPES = new Set(["videogame"]);


const mapImdbTitleType = (rawType: string): ImportMediaType | null => {
    const normalized = rawType.trim().toLowerCase().replace(/[\s-]+/g, "");
    if (MOVIE_TYPES.has(normalized)) return MediaType.MOVIES;
    if (TV_TYPES.has(normalized)) return "tv";
    if (GAME_TYPES.has(normalized)) return MediaType.GAMES;
    return null;
};


const detectImdbFileKind = (fileName: string, headers: string[]): ImdbFileKind => {
    const set = new Set(headers);
    const hasCore = set.has("Const") && set.has("Title") && (set.has("Title Type") || set.has("Type")) && set.has("Year");
    if (!hasCore) {
        throw new Error(`"${fileName}" does not look like an IMDb CSV export (missing Const, Title, Title Type, or Year).`);
    }

    if (set.has("Position") || set.has("Created") || set.has("Date Added")) return "watchlist";
    if (set.has("Your Rating") && set.has("Date Rated")) return "ratings";

    throw new Error(`Could not detect whether "${fileName}" is an IMDb ratings or watchlist CSV export.`);
};


const parseImdbRating = (raw: string | undefined): number | null | "invalid" => {
    const trimmed = raw?.trim();
    if (!trimmed) return null;
    const value = Number(trimmed);
    if (!Number.isInteger(value) || value < 1 || value > 10) return "invalid";
    return value;
};


export const imdbConverter: ConverterDefinition = {
    id: "imdb",
    name: "IMDb",
    tagline: "Movies, TV shows (auto-routed to Series or Anime), and Games from IMDb ratings & watchlist CSVs.",
    accept: ".csv,text/csv",
    multiple: true,
    fileHint: "Drop your IMDb ratings CSV, watchlist CSV, or both together — file types are detected automatically.",
    exportUrl: "https://www.imdb.com/list/ratings",
    exportLinkLabel: "Open IMDb Ratings",
    supportedMediaTypes: [MediaType.MOVIES, "tv", MediaType.GAMES],
    instructions: [
        "On IMDb, open Your Ratings and/or Your Watchlist from your profile menu and click Export to download the CSV(s).",
        "Drop one or both CSV files below — ratings are automatically prioritized over watchlist entries.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Movies and TV shows keep their exact IMDb ID (tt…) for accurate TMDB matching.",
        "TV series and mini-series are tagged as TV (Auto), so MyLists automatically routes Japanese animation to Anime and everything else to Series.",
        "Video games are exported by title and release year for IGDB matching.",
        "Individual TV episodes, podcasts, and music videos are skipped and listed in the report below.",
    ],
    convert: (files) => {
        const csvFiles = files.filter(f => f.path.toLowerCase().endsWith(".csv"));
        if (csvFiles.length === 0) {
            throw new Error("Drop at least one IMDb ratings or watchlist .csv file.");
        }

        const parsedFiles = csvFiles.map((file) => {
            const parsed = parseCsvRecords(file.content);
            if (parsed.headers.length === 0) {
                throw new Error(`"${file.name}" is empty.`);
            }
            const kind = detectImdbFileKind(file.name, parsed.headers);
            return { file, kind, rows: parsed.rows };
        });

        // Process ratings before watchlists so rated titles stay Completed with their score.
        parsedFiles.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "ratings" ? -1 : 1));

        const seen = new Map<string, MyListsImportItem>();
        const issues: ConversionIssue[] = [];
        const filesUsed = parsedFiles.map(entry => entry.file.name);

        for (const { file, kind, rows } of parsedFiles) {
            for (const { rowNumber, values } of rows) {
                const imdbId = values.Const?.trim() ?? "";
                const title = values.Title?.trim() ?? "";
                const rawType = (values["Title Type"] ?? values.Type)?.trim() ?? "";
                const rawYear = values.Year?.trim() ?? "";

                if (!IMDB_ID_PATTERN.test(imdbId)) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || undefined,
                        severity: "skipped",
                        reason: `Invalid IMDb ID "${imdbId}".`,
                    });
                    continue;
                }

                const mediaType = mapImdbTitleType(rawType);
                if (!mediaType) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || imdbId,
                        severity: "skipped",
                        reason: `IMDb title type "${rawType || "unknown"}" is not supported.`,
                    });
                    continue;
                }

                if (!title) {
                    issues.push({ file: file.name, row: rowNumber, title: imdbId, severity: "skipped", reason: "Missing title." });
                    continue;
                }

                if (rawYear && !YEAR_PATTERN.test(rawYear)) {
                    issues.push({ file: file.name, row: rowNumber, title, severity: "skipped", reason: `Invalid release year "${rawYear}".` });
                    continue;
                }

                let rating: number | undefined;
                if ("Your Rating" in values) {
                    const parsedRating = parseImdbRating(values["Your Rating"]);
                    if (parsedRating === "invalid") {
                        issues.push({
                            file: file.name,
                            row: rowNumber,
                            title,
                            severity: "skipped",
                            reason: `Invalid IMDb rating "${values["Your Rating"]}".`,
                        });
                        continue;
                    }
                    rating = parsedRating ?? undefined;
                }

                const status = kind === "ratings" || rating !== undefined ? Status.COMPLETED : Status.PLANNED;
                const releaseDate = rawYear || undefined;
                const { value: comment, truncated } = capComment(values.Description);
                const warnIfTruncated = () => {
                    if (!truncated) return;
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "warning",
                        reason: "Description exceeded 5,000 characters and was trimmed to fit MyLists.",
                    });
                };

                const existing = seen.get(imdbId);
                if (existing) {
                    // If an earlier duplicate row was unrated Planned and this row is rated Completed, upgrade it.
                    if (existing.status === Status.PLANNED && status === Status.COMPLETED) {
                        existing.status = Status.COMPLETED;
                        if (rating !== undefined) existing.rating = rating;
                    }
                    if (!existing.comment && comment) {
                        existing.comment = comment;
                        warnIfTruncated();
                    }
                    continue;
                }

                warnIfTruncated();

                const item: MyListsImportItem = mediaType === MediaType.GAMES
                    ? stripUndefined({
                        mediaType: MediaType.GAMES,
                        mediaName: title,
                        releaseDate,
                        status,
                        rating,
                        comment,
                    })
                    : stripUndefined({
                        mediaType,
                        imdbId,
                        mediaName: title,
                        releaseDate,
                        status,
                        rating,
                        comment,
                    });

                seen.set(imdbId, item);
            }
        }

        return {
            filesUsed,
            issues,
            items: [...seen.values()],
        };
    },
};
