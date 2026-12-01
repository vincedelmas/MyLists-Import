import {parseCsvRecords} from "@/lib/csv";
import {hasFavoriteTag, parseFiveStarRating, parseIsbn, parseTagSet} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {capComment, MediaType, REDO_MAX, Status, stripUndefined, type MyListsImportItem} from "@/lib/mylists-schema";


type BookStatus = (typeof Status)[
    "COMPLETED" | "IN_PROGRESS" | "ON_HOLD" | "DROPPED" | "PLANNED"
];


const mapStoryGraphStatus = (raw: string | undefined): BookStatus | null => {
    const normalized = (raw ?? "").trim().toLowerCase();
    if (normalized === "read") return Status.COMPLETED;
    if (normalized === "currently-reading") return Status.IN_PROGRESS;
    if (normalized === "to-read") return Status.PLANNED;
    if (normalized === "did-not-finish") return Status.DROPPED;
    if (normalized === "paused" || normalized === "on-hold") return Status.ON_HOLD;
    return null;
};


export const storyGraphConverter: ConverterDefinition = {
    id: "storygraph",
    name: "The StoryGraph",
    tagline: "Books, ISBNs, quarter-star ratings, reading statuses, re-reads, and reviews from StoryGraph CSV.",
    accept: ".csv,text/csv",
    multiple: false,
    fileHint: "Drop your StoryGraph library export .csv file from Manage Account → Export your StoryGraph Library.",
    exportUrl: "https://app.thestorygraph.com/user-export",
    exportLinkLabel: "Open StoryGraph Data Export",
    supportedMediaTypes: [MediaType.BOOKS],
    instructions: [
        "Open The StoryGraph → Profile → Manage Account → Export your StoryGraph Library.",
        "Download the generated CSV file.",
        "Drop it below and upload the generated MyLists JSON in MyLists Settings → Imports.",
    ],
    notes: [
        "Valid ISBN-10/13 values in ISBN/UID are kept for exact matching; StoryGraph internal UIDs fall back cleanly to book title.",
        "Quarter-star ratings (0.25–5.0) convert cleanly to MyLists's 0.5–10 scale with no rounding loss.",
        "Read Status maps read → Completed, currently-reading → In Progress, to-read → Planned, and did-not-finish → Dropped.",
        "Read Count above 1 becomes Re-reads, and books tagged 'favorites' are flagged as Favorite.",
    ],
    convert: (files) => {
        const csvFiles = files.filter(f => f.path.toLowerCase().endsWith(".csv"));
        if (csvFiles.length === 0) {
            throw new Error("Drop your StoryGraph library export .csv file.");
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
            if (!headerSet.has("Title") || !headerSet.has("Read Status") || !headerSet.has("Star Rating")) {
                throw new Error(
                    `"${file.name}" does not look like a StoryGraph CSV export (missing Title, Read Status, or Star Rating).`,
                );
            }

            filesUsed.push(file.name);

            for (const { rowNumber, values } of parsed.rows) {
                const title = values.Title?.trim() ?? "";
                const authors = values.Authors?.trim() ?? "";
                const isbn = parseIsbn(values["ISBN/UID"]);

                if (!title && !isbn) {
                    issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Missing both title and ISBN." });
                    continue;
                }

                const rating = parseFiveStarRating(values["Star Rating"], { allowZeroAsUnrated: true, step: 0.25 });
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || isbn,
                        severity: "skipped",
                        reason: `Invalid StoryGraph rating "${values["Star Rating"]}".`,
                    });
                    continue;
                }

                const rawReadCount = Number(values["Read Count"]?.trim() || "0");
                const readCount = Number.isInteger(rawReadCount) && rawReadCount > 0 ? rawReadCount : 0;

                const rawStatus = values["Read Status"]?.trim() ?? "";
                const status = mapStoryGraphStatus(rawStatus)
                    ?? (!rawStatus && (readCount > 0 || rating !== null) ? Status.COMPLETED : null);
                if (!status) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || isbn,
                        severity: "skipped",
                        reason: rawStatus
                            ? `Unrecognized StoryGraph Read Status "${rawStatus}".`
                            : "Book has no Read Status (e.g. owned-only entry).",
                    });
                    continue;
                }
                const redo = status === Status.COMPLETED
                    ? (readCount > 1 ? Math.min(readCount - 1, REDO_MAX) : undefined)
                    : status !== Status.PLANNED && readCount > 0
                        ? Math.min(readCount, REDO_MAX)
                        : undefined;

                const tags = parseTagSet(values.Tags);
                const favorite = hasFavoriteTag(tags) ? true : undefined;

                const { value: comment, truncated } = capComment(values.Review);
                if (truncated) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title: title || isbn,
                        severity: "warning",
                        reason: "Review exceeded 5,000 characters and was trimmed to fit MyLists.",
                    });
                }

                const key = isbn ?? `${title.toLowerCase()}::${authors.toLowerCase()}`;
                if (itemsByKey.has(key)) continue;

                itemsByKey.set(key, stripUndefined({
                    mediaType: MediaType.BOOKS,
                    mediaName: title || undefined,
                    isbn,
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
