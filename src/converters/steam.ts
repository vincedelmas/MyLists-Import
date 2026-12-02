import {parseCsvRecords} from "@/lib/csv";
import {mapGamePlatform} from "@/lib/format-helpers";
import type {ConversionIssue, ConverterDefinition} from "@/converters/types";
import {
    GamesPlatformsEnum,
    MediaType,
    PLAYTIME_MAX_MINUTES,
    PROGRESS_MAX,
    Status,
    stripUndefined,
    type MyListsImportItem,
} from "@/lib/mylists-schema";


interface SteamGameRow {
    appid?: number | string;
    appId?: number | string;
    steam_appid?: number | string;
    name?: string | null;
    title?: string | null;
    playtime_forever?: number | string;
    playtime_minutes?: number | string;
    playtime?: number | string;
    achievements_unlocked?: number | string | null;
    achievements_total?: number | string | null;
    status?: string | null;
}


const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;


const parseSteamAppId = (raw: unknown): string | undefined => {
    if (typeof raw === "number" && Number.isInteger(raw) && raw > 0) return String(raw);
    if (typeof raw === "string" && POSITIVE_INT_PATTERN.test(raw.trim())) return raw.trim();
    return undefined;
};


const parseMinutes = (raw: unknown): number | undefined => {
    if (raw === undefined || raw === null || raw === "") return undefined;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return undefined;
    return Math.min(Math.round(value), PLAYTIME_MAX_MINUTES);
};


const parseNonNegInt = (raw: unknown): number | undefined => {
    if (raw === undefined || raw === null || raw === "") return undefined;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > PROGRESS_MAX) return undefined;
    return value;
};


const extractSteamJsonGames = (content: string, fileName: string): SteamGameRow[] => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(content.replace(/^\uFEFF/, ""));
    }
    catch {
        throw new Error(`Could not parse JSON in "${fileName}".`);
    }

    if (Array.isArray(parsed)) {
        return parsed.filter((x): x is SteamGameRow => Boolean(x && typeof x === "object"));
    }

    if (parsed && typeof parsed === "object") {
        const obj = parsed as Record<string, unknown>;
        const response = obj.response as Record<string, unknown> | undefined;
        if (response && Array.isArray(response.games)) {
            return response.games.filter((x): x is SteamGameRow => Boolean(x && typeof x === "object"));
        }
        if (Array.isArray(obj.games)) {
            return obj.games.filter((x): x is SteamGameRow => Boolean(x && typeof x === "object"));
        }
    }

    throw new Error(
        `"${fileName}" does not match Steam GetOwnedGames JSON ({ response: { games: [...] } } or an array of games).`,
    );
};


export const steamConverter: ConverterDefinition = {
    id: "steam",
    name: "Steam",
    tagline: "PC games with exact Steam App IDs and playtime in minutes from Steam JSON or CSV (plus achievements when included).",
    accept: ".json,.csv,application/json,text/csv",
    multiple: true,
    fileHint: "Drop a Steam GetOwnedGames JSON response (from Steam Web API) or a Steam library CSV with appid, name, and playtime_forever columns.",
    exportUrl: "https://steamcommunity.com/dev/apikey",
    exportLinkLabel: "Steam Web API Info",
    supportedMediaTypes: [MediaType.GAMES],
    instructions: [
        "Export your Steam library as JSON via Steam Web API (IPlayerService/GetOwnedGames/v1 with include_appinfo=true) or a Steam CSV export.",
        "Drop the .json or .csv file below.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Keeps every game's exact Steam App ID (steamAppId) so MyLists matches directly to IGDB without ambiguous title search.",
        "Steam playtime_forever is preserved in minutes and platform defaults to PC.",
        "Games with 0 minutes played default to Planned; played games default to In Progress.",
        "Steam's GetOwnedGames API does not return achievements — achievements (and marking 100% games as Completed) are only imported when your JSON or CSV already provides achievements_unlocked and achievements_total.",
    ],
    convert: (files) => {
        const supported = files.filter(f => {
            const p = f.path.toLowerCase();
            return p.endsWith(".json") || p.endsWith(".csv");
        });
        if (supported.length === 0) {
            throw new Error("Drop a Steam library .json or .csv file.");
        }

        const itemsByKey = new Map<string, MyListsImportItem>();
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        const ingestRow = (
            row: SteamGameRow,
            fileName: string,
            rowNumber: number,
            platformOverride?: string,
        ) => {
            const steamAppId = parseSteamAppId(row.appid ?? row.appId ?? row.steam_appid);
            const title = (row.name ?? row.title ?? "")?.trim() || undefined;

            if (!steamAppId && !title) {
                issues.push({ file: fileName, row: rowNumber, severity: "skipped", reason: "Missing both Steam App ID and game title." });
                return;
            }

            const playtime = parseMinutes(row.playtime_forever ?? row.playtime_minutes ?? row.playtime);
            const unlocked = parseNonNegInt(row.achievements_unlocked);
            const total = parseNonNegInt(row.achievements_total);
            const hasValidAchievements = unlocked !== undefined && total !== undefined && total >= 1 && unlocked <= total;

            let status: (typeof Status)["COMPLETED" | "IN_PROGRESS" | "PLANNED"] = playtime && playtime > 0
                ? Status.IN_PROGRESS
                : Status.PLANNED;

            if (hasValidAchievements && unlocked === total) {
                status = Status.COMPLETED;
            }

            const key = steamAppId ? `steam:${steamAppId}` : `name:${title!.toLowerCase()}`;
            if (itemsByKey.has(key)) return;

            itemsByKey.set(key, stripUndefined({
                mediaType: MediaType.GAMES,
                mediaName: title,
                steamAppId,
                platform: mapGamePlatform(platformOverride) ?? GamesPlatformsEnum.PC,
                status,
                playtime: playtime && playtime > 0 ? playtime : undefined,
                achievementsUnlocked: hasValidAchievements ? unlocked : undefined,
                achievementsTotal: hasValidAchievements ? total : undefined,
            }));
        };

        for (const file of supported) {
            const lower = file.path.toLowerCase();
            if (lower.endsWith(".json")) {
                const rows = extractSteamJsonGames(file.content, file.name);
                filesUsed.push(file.name);
                rows.forEach((row, idx) => ingestRow(row, file.name, idx + 1));
            }
            else {
                const parsed = parseCsvRecords(file.content);
                if (parsed.headers.length === 0) throw new Error(`"${file.name}" is empty.`);

                const byLower = new Map(parsed.headers.map(h => [h.toLowerCase(), h]));
                const appIdCol = byLower.get("appid") ?? byLower.get("app_id") ?? byLower.get("steam_appid") ?? byLower.get("steam app id");
                const nameCol = byLower.get("name") ?? byLower.get("title") ?? byLower.get("game");
                const playtimeCol = byLower.get("playtime_forever") ?? byLower.get("playtime_minutes") ?? byLower.get("playtime");
                const playtimeHoursCol = !playtimeCol ? (byLower.get("playtime_hours") ?? byLower.get("hours")) : undefined;
                const unlockedCol = byLower.get("achievements_unlocked") ?? byLower.get("achievements unlocked");
                const totalCol = byLower.get("achievements_total") ?? byLower.get("achievements total");
                const platformCol = byLower.get("platform");

                if (!appIdCol && !nameCol) {
                    throw new Error(`"${file.name}" does not look like a Steam CSV export (missing appid or name column).`);
                }

                filesUsed.push(file.name);
                for (const { rowNumber, values } of parsed.rows) {
                    const hoursVal = playtimeHoursCol ? Number(values[playtimeHoursCol]?.trim() || "") : Number.NaN;
                    const minutesVal = playtimeCol
                        ? values[playtimeCol]
                        : Number.isFinite(hoursVal) && hoursVal > 0
                            ? Math.round(hoursVal * 60)
                            : undefined;

                    ingestRow({
                        appid: appIdCol ? values[appIdCol] : undefined,
                        name: nameCol ? values[nameCol] : undefined,
                        playtime_forever: minutesVal,
                        achievements_unlocked: unlockedCol ? values[unlockedCol] : undefined,
                        achievements_total: totalCol ? values[totalCol] : undefined,
                    }, file.name, rowNumber, platformCol ? values[platformCol] : undefined);
                }
            }
        }

        return {
            filesUsed,
            items: [...itemsByKey.values()],
            issues,
        };
    },
};
