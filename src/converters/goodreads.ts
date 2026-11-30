import {parseCsvRecords} from "@/lib/csv";
import {
    extractYear,
    hasFavoriteTag,
    htmlToPlainText,
    parseFiveStarRating,
    parseIsbn,
    parseTagSet,
} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {capComment, MediaType, REDO_MAX, Status, stripUndefined, type MyListsImportItem} from "@/lib/mylists-schema";


type BookStatus = (typeof Status)[
    "COMPLETED" | "IN_PROGRESS" | "ON_HOLD" | "DROPPED" | "PLANNED"
];


const mapGoodreadsShelf = (
    rawShelf: string | undefined,
    readCount: number,
    hasRating: boolean,
): { status: BookStatus; customFallback: boolean } => {
    const shelf = (rawShelf ?? "").trim().toLowerCase();
    if (shelf === "read") return { status: Status.COMPLETED, customFallback: false };
    if (shelf === "currently-reading") return { status: Status.IN_PROGRESS, customFallback: false };
    if (shelf === "to-read") return { status: Status.PLANNED, customFallback: false };
    if (["dnf", "did-not-finish", "abandoned", "dropped", "unfinished"].includes(shelf)) {
        return { status: Status.DROPPED, customFallback: false };
    }
    if (["paused", "on-hold", "on hold", "hold"].includes(shelf)) {
        return { status: Status.ON_HOLD, customFallback: false };
    }
    if (!shelf) {
        return { status: readCount > 0 || hasRating ? Status.COMPLETED : Status.PLANNED, customFallback: false };
    }
    return {
        status: readCount > 0 || hasRating ? Status.COMPLETED : Status.PLANNED,
        customFallback: true,
    };
};


export const goodreadsConverter: ConverterDefinition = {
    id: "goodreads",
    name: "Goodreads",
    tagline: "Books, ISBN-10/13, shelves, star ratings, re-reads, and reviews from your Goodreads CSV export.",
    accept: ".csv,text/csv",
    multiple: false,
    fileHint: "Drop your goodreads_library_export.csv file exported from Goodreads My Books → Import and export.",
    exportUrl: "https://www.goodreads.com/review/import",
    exportLinkLabel: "Open Goodreads Library Export",
    supportedMediaTypes: [MediaType.BOOKS],
    instructions: [
        "Open Goodreads → My Books → Import and export (left sidebar) → click Export Library.",
        "Wait a few seconds for the download link to appear, then save goodreads_library_export.csv.",
        "Drop the CSV below and upload the generated MyLists JSON in MyLists Settings → Imports.",
    ],
    notes: [
        "Excel-wrapped ISBN13 / ISBN values (e.g. =\"978…\") are unwrapped automatically for accurate Google Books matching.",
        "Exclusive shelves map to Completed (read), In Progress (currently-reading), Planned (to-read), Dropped (dnf/did-not-finish), and On Hold (paused/on-hold).",
        "Ratings (1–5 stars) are scaled to 2–10; 0 is treated as unrated. Read Count above 1 becomes Re-reads.",
        "Books on a 'favorites' shelf are flagged as Favorite, and HTML breaks in reviews are converted to plain text.",
    ],
    convert: (files) => {
        const csvFiles = files.filter(f => f.path.toLowerCase().endsWith(".csv"));
        if (csvFiles.length === 0) {
            throw new Error("Drop your goodreads_library_export.csv file.");
        }

        const itemsByKey = new Map<string, MyListsImportItem>();
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        for (const file of csvFiles) {
            const parsed = parseCsvRecords(file.content);
            if (parsed.headers.length === 0) {
                throw new Error(`"${file.name}" is empty.`);
            }

            const headerSet = new Set(parsed.headers);
            if (!headerSet.has("Title") || !headerSet.has("Exclusive Shelf") || !headerSet.has("My Rating")) {
                throw new Error(
                    `"${file.name}" does not look like a Goodreads CSV export (missing Title, Exclusive Shelf, or My Rating).`,
                );
            }

            filesUsed.push(file.name);

            for (const { rowNumber, values } of parsed.rows) {
                const title = values.Title?.trim() ?? "";
                const author = values.Author?.trim() ?? "";
                const isbn = parseIsbn(values.ISBN13) ?? parseIsbn(values.ISBN);

                if (!title && !isbn) {
                    issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Missing both title and ISBN." });
                    continue;
                }

                const rating = parseFiveStarRating(values["My Rating"], { allowZeroAsUnrated: true, step: 1 });
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || isbn,
                        severity: "skipped",
                        reason: `Invalid Goodreads rating "${values["My Rating"]}".`,
                    });
                    continue;
                }

                const rawReadCount = Number(values["Read Count"]?.trim() || "0");
                const readCount = Number.isInteger(rawReadCount) && rawReadCount > 0 ? rawReadCount : 0;

                const { status, customFallback } = mapGoodreadsShelf(
                    values["Exclusive Shelf"],
                    readCount,
                    rating !== null,
                );
                if (customFallback) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || isbn,
                        severity: "warning",
                        reason: `Unknown custom exclusive shelf "${values["Exclusive Shelf"]}" mapped to ${status}.`,
                    });
                }

                const releaseDate = extractYear(values["Original Publication Year"])
                    ?? extractYear(values["Year Published"]);

                const shelves = parseTagSet(values.Bookshelves);
                const favorite = hasFavoriteTag(shelves) ? true : undefined;

                const rawComment = htmlToPlainText(values["My Review"]) ?? htmlToPlainText(values["Private Notes"]);
                const { value: comment, truncated } = capComment(rawComment);
                if (truncated) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || isbn,
                        severity: "warning",
                        reason: "Review exceeded 5,000 characters and was trimmed to fit MyLists.",
                    });
                }

                const redo = status === Status.COMPLETED && readCount > 1
                    ? Math.min(readCount - 1, REDO_MAX)
                    : undefined;

                const key = isbn ?? `${title.toLowerCase()}::${author.toLowerCase()}`;
                if (itemsByKey.has(key)) continue;

                itemsByKey.set(key, stripUndefined({
                    mediaType: MediaType.BOOKS,
                    mediaName: title || undefined,
                    isbn,
                    releaseDate,
                    status,
                    rating: rating ?? undefined,
                    favorite,
                    comment,
                    redo,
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
