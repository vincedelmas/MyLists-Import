import {parseCsvRecords} from "@/lib/csv";
import {
    mapGamePlatform,
    parseHundredPointRating,
    parseTenPointRating,
} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {
    capComment,
    MediaType,
    PLAYTIME_MAX_MINUTES,
    Status,
    stripUndefined,
    type MyListsImportItem,
} from "@/lib/mylists-schema";


type GameStatus = (typeof Status)[
    "IN_PROGRESS" | "COMPLETED" | "ENDLESS" | "MULTIPLAYER" | "ON_HOLD" | "DROPPED" | "PLANNED"
];


const isTruthyFlag = (raw: string | undefined): boolean => {
    const v = raw?.trim().toLowerCase() ?? "";
    return v !== "" && v !== "0" && v !== "false" && v !== "no" && v !== "n" && v !== "-";
};


/** Parse HLTB playtime strings ("12h 30m", "12:30:00", "12.5h", "45m", or decimal hours) into minutes. */
const parseHltbDurationMinutes = (raw: string | undefined): number | undefined => {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed === "--" || trimmed === "-") return undefined;

    // HH:MM:SS or HH:MM
    const colonMatch = trimmed.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (colonMatch) {
        const hours = Number(colonMatch[1]);
        const mins = Number(colonMatch[2]);
        const secs = Number(colonMatch[3] ?? 0);
        const total = Math.round(hours * 60 + mins + secs / 60);
        return total > 0 ? Math.min(total, PLAYTIME_MAX_MINUTES) : undefined;
    }

    // "12h 30m", "12h", "45m"
    const unitMatch = trimmed.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:ins?|inutes?)?)?$/i);
    if (unitMatch && (unitMatch[1] || unitMatch[2])) {
        const hours = Number(unitMatch[1] ?? 0);
        const mins = Number(unitMatch[2] ?? 0);
        const total = Math.round(hours * 60 + mins);
        return total > 0 ? Math.min(total, PLAYTIME_MAX_MINUTES) : undefined;
    }

    // Plain numeric hours (e.g. "12.5")
    const num = Number(trimmed);
    if (Number.isFinite(num) && num > 0) {
        return Math.min(Math.round(num * 60), PLAYTIME_MAX_MINUTES);
    }

    return undefined;
};


const parseHltbRating = (raw: string | undefined): number | null | "invalid" => {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed === "--" || trimmed === "-") return null;

    const cleanNum = Number(trimmed.replace(/%$/, "").replace(/\/10$/, "").replace(/\/100$/, ""));
    if (!Number.isFinite(cleanNum)) return "invalid";
    if (cleanNum === 0) return null;

    if (trimmed.endsWith("%") || trimmed.endsWith("/100") || cleanNum > 10) {
        return parseHundredPointRating(cleanNum, { allowZeroAsUnrated: true });
    }
    return parseTenPointRating(cleanNum, { allowZeroAsUnrated: true });
};


const mapHltbStatus = (values: Record<string, string>, cols: Map<string, string>): GameStatus => {
    const statusCol = cols.get("status") ?? cols.get("list");
    const explicit = statusCol ? (values[statusCol]?.trim().toLowerCase() ?? "") : "";

    if (explicit) {
        if (explicit.includes("playing")) return Status.IN_PROGRESS;
        if (explicit.includes("completed") || explicit.includes("beaten") || explicit.includes("replay")) return Status.COMPLETED;
        if (explicit.includes("retired") || explicit.includes("dropped")) return Status.DROPPED;
        if (explicit.includes("hold") || explicit.includes("paused")) return Status.ON_HOLD;
        if (explicit.includes("backlog") || explicit.includes("plan")) return Status.PLANNED;
    }

    const playingCol = cols.get("playing");
    const completedCol = cols.get("completed") ?? cols.get("replay") ?? cols.get("replays");
    const retiredCol = cols.get("retired");
    const backlogCol = cols.get("backlog");

    if (playingCol && isTruthyFlag(values[playingCol])) return Status.IN_PROGRESS;
    if (completedCol && isTruthyFlag(values[completedCol])) return Status.COMPLETED;
    if (retiredCol && isTruthyFlag(values[retiredCol])) return Status.DROPPED;
    if (backlogCol && isTruthyFlag(values[backlogCol])) return Status.PLANNED;

    return Status.PLANNED;
};


export const howLongToBeatConverter: ConverterDefinition = {
    id: "howlongtobeat",
    name: "HowLongToBeat",
    tagline: "Games, platforms, statuses, playtimes, review scores, and notes from your HLTB CSV export.",
    accept: ".csv,text/csv",
    multiple: false,
    fileHint: "Drop your HowLongToBeat CSV export (from Profile → Options → Export Game List).",
    exportUrl: "https://howlongtobeat.com/user",
    exportLinkLabel: "Open HowLongToBeat Profile",
    supportedMediaTypes: [MediaType.GAMES],
    instructions: [
        "Log into HowLongToBeat → open your Profile → Options → Export Game List (CSV).",
        "Drop the exported .csv file below.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Maps Playing → In Progress, Completed / Replays → Completed, Retired → Dropped, and Backlog → Planned.",
        "Converts HLTB playtimes (e.g. 12h 30m, 12:30:00, or decimal hours) from Main Story / Main + Extras / Completionist into minutes.",
        "Maps Review Score (0–100% or 1–10) to MyLists's 0–10 scale and keeps Review Notes as your Comment.",
    ],
    convert: (files) => {
        const csvFiles = files.filter(f => f.path.toLowerCase().endsWith(".csv"));
        if (csvFiles.length === 0) {
            throw new Error("Drop your HowLongToBeat exported .csv file.");
        }

        const itemsByKey = new Map<string, MyListsImportItem>();
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        for (const file of csvFiles) {
            const parsed = parseCsvRecords(file.content);
            if (parsed.headers.length === 0) throw new Error(`"${file.name}" is empty.`);

            const cols = new Map(parsed.headers.map(h => [h.toLowerCase(), h]));
            const titleCol = cols.get("title") ?? cols.get("game") ?? cols.get("name");
            const hasHltbMarker = cols.has("platform")
                || cols.has("playing")
                || cols.has("backlog")
                || cols.has("completed")
                || cols.has("retired")
                || cols.has("main story")
                || cols.has("review score");

            if (!titleCol || !hasHltbMarker) {
                throw new Error(
                    `"${file.name}" does not look like a HowLongToBeat CSV export (missing Title/Game and HLTB list/platform columns).`,
                );
            }

            filesUsed.push(file.name);

            const platformCol = cols.get("platform") ?? cols.get("platforms");
            // Official HLTB CSV puts numeric 0-100 score in "Review" and text in "Review Notes" / "General Notes".
            const scoreCol = cols.get("review score") ?? cols.get("review") ?? cols.get("score") ?? cols.get("rating");
            const notesCols = [
                cols.get("review notes"),
                cols.get("general notes"),
                cols.get("retired notes"),
                cols.get("notes"),
            ].filter((c): c is string => Boolean(c));
            const playtimeCols = [
                cols.get("completionist"),
                cols.get("main + extras"),
                cols.get("main + sides"),
                cols.get("main + extra"),
                cols.get("main story"),
                cols.get("progress"),
                cols.get("playtime"),
            ].filter((c): c is string => Boolean(c));

            for (const { rowNumber, values } of parsed.rows) {
                const title = values[titleCol]?.trim() ?? "";
                if (!title) {
                    issues.push({ file: file.name, row: rowNumber, severity: "skipped", reason: "Missing game title." });
                    continue;
                }

                const rating = scoreCol ? parseHltbRating(values[scoreCol]) : null;
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "skipped",
                        reason: `Invalid HowLongToBeat score "${scoreCol ? values[scoreCol] : ""}".`,
                    });
                    continue;
                }

                const status = mapHltbStatus(values, cols);
                const platform = platformCol ? mapGamePlatform(values[platformCol]) : undefined;

                const durations = playtimeCols
                    .map(col => parseHltbDurationMinutes(values[col]))
                    .filter((m): m is number => m !== undefined);
                const playtime = durations.length > 0 ? Math.max(...durations) : undefined;

                const rawNote = notesCols.map(c => values[c]?.trim()).find(Boolean);
                const { value: comment, truncated } = capComment(rawNote);
                if (truncated) {
                    issues.push({
                        file: file.name,
                        row: rowNumber,
                        title,
                        severity: "warning",
                        reason: "Review notes exceeded 5,000 characters and were trimmed to fit MyLists.",
                    });
                }

                const key = `${title.toLowerCase()}::${platform ?? ""}`;
                if (itemsByKey.has(key)) continue;

                itemsByKey.set(key, stripUndefined({
                    mediaType: MediaType.GAMES,
                    mediaName: title,
                    platform,
                    status,
                    rating: rating ?? undefined,
                    playtime,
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
