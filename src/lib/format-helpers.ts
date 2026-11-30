import {GamesPlatformsEnum, PLAYTIME_MAX_MINUTES, type GamesPlatform} from "@/lib/mylists-schema";


const ISBN_PATTERN = /^(?:\d{9}[\dXx]|\d{13})$/;
const LEADING_YEAR_PATTERN = /^([12]\d{3})(?:\D|$)/;
const YEAR_PREFIX_PATTERN = /(?:^|[^-\d])([12]\d{3})(?:\D|$)/;
const STRICT_YEAR_PATTERN = /^[12]\d{3}$/;


/** Strip Excel formula wrapper (`="978..."`) and separators, returning a valid ISBN-10/13 or undefined. */
export const parseIsbn = (raw: string | undefined | null): string | undefined => {
    if (!raw) return undefined;
    let cleaned = raw.trim();
    const formulaMatch = cleaned.match(/^="?([^"]*)"?$/);
    if (formulaMatch) {
        cleaned = formulaMatch[1].trim();
    }
    cleaned = cleaned.replace(/[\s-]/g, "");
    if (!ISBN_PATTERN.test(cleaned)) return undefined;
    return cleaned.toUpperCase();
};


/** Extract a valid 4-digit calendar year (1000–2999) from a year or date string. Ignores negative/BC years. */
export const extractYear = (raw: string | number | undefined | null): string | undefined => {
    if (raw === undefined || raw === null) return undefined;
    const trimmed = String(raw).trim();
    if (!trimmed || trimmed.startsWith("-")) return undefined;
    if (STRICT_YEAR_PATTERN.test(trimmed)) return trimmed;
    const leading = trimmed.match(LEADING_YEAR_PATTERN);
    if (leading) return leading[1];
    const match = trimmed.match(YEAR_PREFIX_PATTERN);
    return match ? match[1] : undefined;
};


/** Convert simple HTML breaks and tags found in exports (e.g. Goodreads) into plain text without eating `<3` etc. */
export const htmlToPlainText = (raw: string | undefined | null): string | undefined => {
    if (!raw) return undefined;
    const text = raw
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
        .replace(/<\/?[a-zA-Z][^>]*>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .trim();
    return text || undefined;
};


/** Parse a comma-separated list of tags/shelves into a lowercase Set. */
export const parseTagSet = (raw: string | undefined | null): Set<string> => {
    if (!raw) return new Set();
    return new Set(
        raw.split(",")
            .map(token => token.trim().toLowerCase())
            .filter(Boolean),
    );
};


/** Check whether a tag/shelf set indicates a favorite. */
export const hasFavoriteTag = (tags: Set<string>): boolean => {
    return tags.has("favorite") || tags.has("favorites") || tags.has("favourite") || tags.has("favourites");
};


/** Parse a 0–5 star score (supports quarter/half stars) into MyLists's 0–10 scale. Returns null for empty/0. */
export const parseFiveStarRating = (
    raw: string | number | undefined | null,
    options: { allowZeroAsUnrated?: boolean; step?: number } = {},
): number | null | "invalid" => {
    if (raw === undefined || raw === null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;

    const value = Number(trimmed);
    if (!Number.isFinite(value)) return "invalid";
    if (value === 0 && options.allowZeroAsUnrated) return null;
    if (value < 0 || value > 5) return "invalid";

    if (options.step) {
        const scaled = value / options.step;
        if (Math.abs(scaled - Math.round(scaled)) > 1e-6) return "invalid";
    }

    return Math.round(value * 2 * 100) / 100;
};


/** Parse a 0–10 score into MyLists's 0–10 scale. Returns null for empty/0 (when allowZeroAsUnrated). */
export const parseTenPointRating = (
    raw: string | number | undefined | null,
    options: { allowZeroAsUnrated?: boolean; integerOnly?: boolean } = {},
): number | null | "invalid" => {
    if (raw === undefined || raw === null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;

    const value = Number(trimmed);
    if (!Number.isFinite(value)) return "invalid";
    if (value === 0 && options.allowZeroAsUnrated) return null;
    if (value < 0 || value > 10) return "invalid";
    if (options.integerOnly && !Number.isInteger(value)) return "invalid";

    return Math.round(value * 100) / 100;
};


/** Parse a 0–100 score (e.g. AniList POINT_100, HLTB percentage) into MyLists's 0–10 scale. */
export const parseHundredPointRating = (
    raw: string | number | undefined | null,
    options: { allowZeroAsUnrated?: boolean } = {},
): number | null | "invalid" => {
    if (raw === undefined || raw === null) return null;
    const trimmed = String(raw).trim().replace(/%$/, "");
    if (!trimmed) return null;

    const value = Number(trimmed);
    if (!Number.isFinite(value)) return "invalid";
    if (value === 0 && options.allowZeroAsUnrated) return null;
    if (value < 0 || value > 100) return "invalid";

    // Round to nearest 0.5 on the 0–10 scale (or 0.1 precision: 85 -> 8.5, 92 -> 9.2)
    return Math.round((value / 10) * 10) / 10;
};


const PLATFORM_EXACT_MAP = new Map<string, GamesPlatform>(
    Object.values(GamesPlatformsEnum).map(p => [p.toLowerCase(), p]),
);

const PLATFORM_ALIASES: [RegExp, GamesPlatform][] = [
    [/\bwindows\s*phone\b/i, GamesPlatformsEnum.WINDOWS_PHONE],
    [/\b(pc|windows|mac|macos|os x|linux|steam|steam deck|gog|epic|browser|web)\b/i, GamesPlatformsEnum.PC],
    [/\bdos\b|ms-dos/i, GamesPlatformsEnum.DOS],
    [/\b(ps5|playstation\s*5)\b/i, GamesPlatformsEnum.PLAYSTATION_5],
    [/\b(ps4|playstation\s*4)\b/i, GamesPlatformsEnum.PLAYSTATION_4],
    [/\b(ps3|playstation\s*3)\b/i, GamesPlatformsEnum.PLAYSTATION_3],
    [/\b(ps2|playstation\s*2)\b/i, GamesPlatformsEnum.PLAYSTATION_2],
    [/\b(psvr\s*2|playstation\s*vr\s*2)\b/i, GamesPlatformsEnum.PLAYSTATION_VR2],
    [/\b(psvr|playstation\s*vr)\b/i, GamesPlatformsEnum.PLAYSTATION_VR],
    [/\b(ps\s*vita|playstation\s*vita|vita)\b/i, GamesPlatformsEnum.PS_VITA],
    [/\b(psp|playstation\s*portable)\b/i, GamesPlatformsEnum.PSP],
    [/\b(ps1|psx|playstation(\s*1)?)\b/i, GamesPlatformsEnum.PLAYSTATION],
    [/\b(xbox\s*series|xsx|xss)\b/i, GamesPlatformsEnum.XBOX_SERIES],
    [/\b(xbox\s*one|xbone|xbo)\b/i, GamesPlatformsEnum.XBOX_ONE],
    [/\b(xbox\s*360|x360)\b/i, GamesPlatformsEnum.XBOX_360],
    [/\bxbox\b/i, GamesPlatformsEnum.XBOX],
    [/\b(nintendo\s*)?switch\s*2\b/i, GamesPlatformsEnum.NINTENDO_SWITCH_2],
    [/\b(nintendo\s*)?switch\b/i, GamesPlatformsEnum.NINTENDO_SWITCH],
    [/\bwii\s*u\b/i, GamesPlatformsEnum.WII_U],
    [/\bwii\b/i, GamesPlatformsEnum.WII],
    [/\b(gamecube|ngc|gcn)\b/i, GamesPlatformsEnum.GAMECUBE],
    [/\b(nintendo\s*64|n64)\b/i, GamesPlatformsEnum.NINTENDO_64],
    [/\b(snes|super\s*nintendo|super\s*famicom)\b/i, GamesPlatformsEnum.SNES],
    [/\b(nes|famicom|nintendo\s*entertainment\s*system)\b/i, GamesPlatformsEnum.NES],
    [/\b(new\s*)?(nintendo\s*)?3ds\b/i, GamesPlatformsEnum.NINTENDO_3DS],
    [/\b(nintendo\s*)?ds(i)?\b/i, GamesPlatformsEnum.NINTENDO_DS],
    [/\b(gba|game\s*boy\s*advance)\b/i, GamesPlatformsEnum.GAME_BOY_ADVANCE],
    [/\b(gbc|game\s*boy\s*color)\b/i, GamesPlatformsEnum.GAME_BOY_COLOR],
    [/\b(gb|game\s*boy)\b/i, GamesPlatformsEnum.GAME_BOY],
    [/\bgame\s*(&|and)\s*watch\b/i, GamesPlatformsEnum.GAME_AND_WATCH],
    [/\bdreamcast\b/i, GamesPlatformsEnum.DREAMCAST],
    [/\b(sega\s*)?saturn\b/i, GamesPlatformsEnum.SEGA_SATURN],
    [/\b(sega\s*)?(genesis|mega\s*drive)\b/i, GamesPlatformsEnum.SEGA_GENESIS],
    [/\b(sega\s*)?game\s*gear\b/i, GamesPlatformsEnum.SEGA_GAME_GEAR],
    [/\b(sega\s*)?master\s*system\b/i, GamesPlatformsEnum.SEGA_MASTER_SYSTEM],
    [/\bneo\s*geo\b/i, GamesPlatformsEnum.NEO_GEO],
    [/\b(iphone|ipad|ios|apple\s*arcade)\b/i, GamesPlatformsEnum.IPHONE],
    [/\bandroid\b/i, GamesPlatformsEnum.ANDROID],
    [/\b(meta\s*quest|oculus\s*quest|quest\s*[123])\b/i, GamesPlatformsEnum.META_QUEST],
    [/\boculus\b/i, GamesPlatformsEnum.OCULUS],
    [/\barcade\b/i, GamesPlatformsEnum.ARCADE],
];


/** Map a free-text platform name (e.g. "PlayStation 5", "Nintendo Switch", "PC") to MyLists's canonical GamesPlatform. */
export const mapGamePlatform = (raw: string | undefined | null): GamesPlatform | undefined => {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;

    const exact = PLATFORM_EXACT_MAP.get(trimmed.toLowerCase());
    if (exact) return exact;

    for (const [pattern, platform] of PLATFORM_ALIASES) {
        if (pattern.test(trimmed)) return platform;
    }
    return undefined;
};


/**
 * Parse playtime strings ("12h 30m", "3h 00min", "22h 30m 15s", "12:30:00", "03:00", or plain numbers) into minutes.
 * `plainUnit` controls how bare numeric strings (e.g. "14.5") are interpreted.
 */
export const parseDurationMinutes = (
    raw: string | undefined | null,
    plainUnit: "hours" | "minutes",
): number | undefined => {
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

    // "12h 30m", "3h 00min", "22h 30m 15s", "45m"
    const unitMatch = trimmed.match(
        /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:s|utes?)?)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:s|onds?)?)?)?$/i,
    );
    if (unitMatch && (unitMatch[1] || unitMatch[2] || unitMatch[3])) {
        const hours = Number(unitMatch[1] ?? 0);
        const mins = Number(unitMatch[2] ?? 0);
        const secs = Number(unitMatch[3] ?? 0);
        const total = Math.round(hours * 60 + mins + secs / 60);
        return total > 0 ? Math.min(total, PLAYTIME_MAX_MINUTES) : undefined;
    }

    const num = Number(trimmed);
    if (Number.isFinite(num) && num > 0) {
        const total = plainUnit === "hours" ? Math.round(num * 60) : Math.round(num);
        return total > 0 ? Math.min(total, PLAYTIME_MAX_MINUTES) : undefined;
    }

    return undefined;
};

