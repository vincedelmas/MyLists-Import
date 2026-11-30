import * as z from "zod";


// --- SINGLE SOURCE OF TRUTH: MYLISTS JSON V3 CONTRACT ---------------------------------

export const MYLISTS_IMPORT_VERSION = 3;
export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_FILE_SIZE = 5 * 1024 * 1024;
export const COMMENT_MAX_LENGTH = 5000;
export const REDO_MAX = 100;
export const PROGRESS_MAX = 10_000_000;
export const PLAYTIME_MAX_MINUTES = 15000 * 60;
export const MYLISTS_IMPORTS_URL = "https://mylists.info/settings/imports";


export const MediaType = {
    MOVIES: "movies",
    SERIES: "series",
    ANIME: "anime",
    GAMES: "games",
    BOOKS: "books",
    MANGA: "manga",
} as const;
export type MediaType = (typeof MediaType)[keyof typeof MediaType];
export type ImportMediaType = MediaType | "tv";


export const ApiProviderType = {
    TMDB: "tmdb",
    IGDB: "igdb",
    BOOKS: "books",
    MANGA: "manga",
} as const;
export type ApiProviderType = (typeof ApiProviderType)[keyof typeof ApiProviderType];


export const Status = {
    PLANNED: "Planned",
    IN_PROGRESS: "In Progress",
    COMPLETED: "Completed",
    MULTIPLAYER: "Multiplayer",
    ENDLESS: "Endless",
    ON_HOLD: "On Hold",
    RANDOM: "Random",
    DROPPED: "Dropped",
} as const;
export type Status = (typeof Status)[keyof typeof Status];


export const GamesPlatformsEnum = {
    PC: "PC",
    DOS: "DOS",
    IPHONE: "Iphone",
    ANDROID: "Android",
    VISIONOS: "visionOS",
    WINDOWS_PHONE: "Windows Phone",
    PLAYSTATION_5: "Playstation 5",
    PLAYSTATION_4: "Playstation 4",
    PLAYSTATION_3: "Playstation 3",
    PLAYSTATION_2: "Playstation 2",
    PLAYSTATION: "Playstation",
    PSP: "PSP",
    PS_VITA: "PS Vita",
    PLAYSTATION_VR: "Playstation VR",
    PLAYSTATION_VR2: "Playstation VR2",
    XBOX_SERIES: "Xbox Series",
    XBOX_ONE: "Xbox One",
    XBOX_360: "Xbox 360",
    XBOX: "Xbox",
    NINTENDO_SWITCH_2: "Switch 2",
    NINTENDO_SWITCH: "Switch",
    WII_U: "Wii U",
    WII: "Wii",
    GAMECUBE: "Gamecube",
    NINTENDO_64: "Nintendo 64",
    SNES: "SNES",
    NES: "NES",
    NINTENDO_3DS: "Nintendo 3DS",
    NINTENDO_DS: "Nintendo DS",
    GAME_BOY_ADVANCE: "GB Advance",
    GAME_BOY_COLOR: "GB Color",
    GAME_BOY: "Game Boy",
    GAME_AND_WATCH: "Game & Watch",
    DREAMCAST: "Dreamcast",
    SEGA_SATURN: "Sega Saturn",
    SEGA_GENESIS: "Sega Genesis",
    SEGA_GAME_GEAR: "Sega Game Gear",
    SEGA_MASTER_SYSTEM: "Sega Master System",
    NEO_GEO: "Neo Geo",
    ATARI_2600: "Atari 2600",
    ATARI_5200: "Atari 5200",
    ATARI_7800: "Atari 7800",
    ATARI_JAGUAR: "Atari Jaguar",
    ATARI_LYNX: "Atari Lynx",
    META_QUEST: "Meta Quest",
    OCULUS: "Oculus",
    ARCADE: "Arcade",
    RETRO_COMPUTER: "Retro Computer",
    OTHER_CONSOLE: "Other Console",
    OTHER_HANDHELD: "Other Handheld",
    OTHER_MOBILE: "Other Mobile",
    OTHER_VR: "Other VR",
    OLD_SEGA_CONSOLE: "Old Sega",
    OLD_ATARI_CONSOLE: "Old Atari",
    OTHER: "Other",
} as const;
export type GamesPlatform = (typeof GamesPlatformsEnum)[keyof typeof GamesPlatformsEnum];


const TV_STATUSES = [Status.IN_PROGRESS, Status.COMPLETED, Status.ON_HOLD, Status.RANDOM, Status.DROPPED, Status.PLANNED] as const;


export const MEDIA_TYPE_META = {
    movies: {
        label: "Movies",
        provider: ApiProviderType.TMDB,
        colorVar: "var(--movies)",
        statuses: [Status.COMPLETED, Status.PLANNED] as const,
    },
    series: {
        label: "Series",
        provider: ApiProviderType.TMDB,
        colorVar: "var(--series)",
        statuses: TV_STATUSES,
    },
    anime: {
        label: "Anime",
        provider: ApiProviderType.TMDB,
        colorVar: "var(--anime)",
        statuses: TV_STATUSES,
    },
    tv: {
        label: "TV (Auto)",
        provider: ApiProviderType.TMDB,
        colorVar: "var(--tv)",
        statuses: TV_STATUSES,
    },
    games: {
        label: "Games",
        provider: ApiProviderType.IGDB,
        colorVar: "var(--games)",
        statuses: [Status.IN_PROGRESS, Status.COMPLETED, Status.ENDLESS, Status.MULTIPLAYER, Status.ON_HOLD, Status.DROPPED, Status.PLANNED] as const,
    },
    books: {
        label: "Books",
        provider: ApiProviderType.BOOKS,
        colorVar: "var(--books)",
        statuses: [Status.IN_PROGRESS, Status.COMPLETED, Status.ON_HOLD, Status.DROPPED, Status.PLANNED] as const,
    },
    manga: {
        label: "Manga",
        provider: ApiProviderType.MANGA,
        colorVar: "var(--manga)",
        statuses: [Status.IN_PROGRESS, Status.COMPLETED, Status.ON_HOLD, Status.DROPPED, Status.PLANNED] as const,
    },
} as const satisfies Record<ImportMediaType, {
    label: string;
    provider: ApiProviderType;
    colorVar: string;
    statuses: readonly Status[];
}>;


// --- VALIDATION SCHEMAS (1:1 WITH MYLISTS SERVER PARSER) ------------------------------

const optionalRatingSchema = z.number().min(0).max(10).nullable().optional();
const optionalFavoriteSchema = z.boolean().nullable().optional();
const optionalCommentSchema = z.string().max(COMMENT_MAX_LENGTH).nullable().optional();
const optionalRedoSchema = z.number().int().min(0).max(REDO_MAX).optional();
const optionalProgressSchema = z.number().int().min(0).max(PROGRESS_MAX).optional();
const optionalNullableProgressSchema = z.number().int().min(0).max(PROGRESS_MAX).nullable().optional();
const optionalPlaytimeSchema = z.number().int().min(0).max(PLAYTIME_MAX_MINUTES).optional();

const numericExternalIdSchema = z.string().trim()
    .refine(v => /^[1-9]\d*$/.test(v) && Number.isSafeInteger(Number(v)), "External ID must be a positive whole number")
    .nullable().optional();
const stringExternalIdSchema = z.string().trim().min(1).nullable().optional();
const imdbIdSchema = z.string().trim().regex(/^tt\d+$/, "IMDb ID must start with tt followed by digits").optional();
const isbnSchema = z.string().trim()
    .transform(v => v.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^(?:\d{9}[\dXx]|\d{13})$/, "ISBN must be 10 or 13 characters"))
    .optional();
const steamAppIdSchema = z.string().trim().regex(/^[1-9]\d*$/, "Steam App ID must be a positive whole number").optional();

const tvSeasonStateSchema = z.object({
    season: z.number().int().min(1).max(PROGRESS_MAX),
    redo: z.number().int().min(0).max(REDO_MAX),
    rating: z.number().min(0).max(10).nullable(),
});

const tvSeasonStatesSchema = z.array(tvSeasonStateSchema)
    .max(PROGRESS_MAX)
    .refine(seasons => new Set(seasons.map(s => s.season)).size === seasons.length, "Duplicate season numbers.");

const baseItemFields = {
    mediaName: z.string().trim().min(1).nullable().optional(),
    releaseDate: z.string().trim().min(1).nullable().optional(),
    externalApiSource: z.enum(ApiProviderType).nullable().optional(),
    rating: optionalRatingSchema,
    favorite: optionalFavoriteSchema,
    comment: optionalCommentSchema,
};

const refineIdentity = (expectedProvider: ApiProviderType) => (
    data: {
        isbn?: string;
        imdbId?: string;
        steamAppId?: string;
        mediaName?: string | null;
        externalApiId?: string | null;
        externalApiSource?: ApiProviderType | null;
    },
    ctx: z.RefinementCtx,
) => {
    if (data.externalApiId && !data.externalApiSource) {
        ctx.addIssue({ code: "custom", path: ["externalApiSource"], message: `externalApiSource must be "${expectedProvider}".` });
    }
    if (data.externalApiSource && data.externalApiSource !== expectedProvider) {
        ctx.addIssue({ code: "custom", path: ["externalApiSource"], message: `Expected externalApiSource "${expectedProvider}".` });
    }
    if (data.externalApiSource && !data.externalApiId) {
        ctx.addIssue({ code: "custom", path: ["externalApiId"], message: "externalApiId is required when externalApiSource is set." });
    }
    if (!data.externalApiId && !data.imdbId && !data.isbn && !data.steamAppId && !data.mediaName) {
        ctx.addIssue({ code: "custom", path: ["mediaName"], message: "Missing identifier (externalApiId, universal ID, or mediaName)." });
    }
};

const moviesItemSchema = z.object({
    ...baseItemFields,
    mediaType: z.literal(MediaType.MOVIES),
    status: z.enum(MEDIA_TYPE_META.movies.statuses),
    externalApiId: numericExternalIdSchema,
    imdbId: imdbIdSchema,
    redo: optionalRedoSchema,
    total: optionalProgressSchema,
}).superRefine(refineIdentity(ApiProviderType.TMDB));

const tvCommonFields = {
    ...baseItemFields,
    status: z.enum(TV_STATUSES),
    externalApiId: numericExternalIdSchema,
    imdbId: imdbIdSchema,
    firstWatchProgress: optionalProgressSchema,
    seasons: tvSeasonStatesSchema.optional(),
};

const seriesItemSchema = z.object({
    ...tvCommonFields,
    mediaType: z.literal(MediaType.SERIES),
}).superRefine(refineIdentity(ApiProviderType.TMDB));

const animeItemSchema = z.object({
    ...tvCommonFields,
    mediaType: z.literal(MediaType.ANIME),
}).superRefine(refineIdentity(ApiProviderType.TMDB));

const autoTvItemSchema = z.object({
    ...tvCommonFields,
    mediaType: z.literal("tv"),
}).superRefine(refineIdentity(ApiProviderType.TMDB));

const gamesItemSchema = z.object({
    ...baseItemFields,
    mediaType: z.literal(MediaType.GAMES),
    status: z.enum(MEDIA_TYPE_META.games.statuses),
    externalApiId: numericExternalIdSchema,
    steamAppId: steamAppIdSchema,
    playtime: optionalPlaytimeSchema,
    platform: z.enum(GamesPlatformsEnum).nullable().optional(),
    achievementsUnlocked: optionalNullableProgressSchema,
    achievementsTotal: optionalNullableProgressSchema,
}).superRefine((data, ctx) => {
    refineIdentity(ApiProviderType.IGDB)(data, ctx);

    const unlocked = data.achievementsUnlocked ?? null;
    const total = data.achievementsTotal ?? null;
    if (unlocked === null && total === null) return;

    if (unlocked === null || total === null) {
        ctx.addIssue({ code: "custom", path: ["achievementsUnlocked"], message: "Both unlocked and total achievements are required together." });
        return;
    }
    if (total < 1) {
        ctx.addIssue({ code: "custom", path: ["achievementsTotal"], message: "Total achievements must be at least 1." });
    }
    else if (unlocked > total) {
        ctx.addIssue({ code: "custom", path: ["achievementsUnlocked"], message: "Unlocked achievements cannot exceed total achievements." });
    }
});

const booksItemSchema = z.object({
    ...baseItemFields,
    mediaType: z.literal(MediaType.BOOKS),
    status: z.enum(MEDIA_TYPE_META.books.statuses),
    externalApiId: stringExternalIdSchema,
    isbn: isbnSchema,
    redo: optionalRedoSchema,
    total: optionalProgressSchema,
    actualPage: optionalNullableProgressSchema,
    customTitle: z.string().trim().nullable().optional(),
    customPages: optionalProgressSchema,
    customPublisher: z.string().trim().nullable().optional(),
    customReleaseDate: z.string().trim().nullable().optional(),
    customLanguage: z.string().trim().nullable().optional(),
}).superRefine(refineIdentity(ApiProviderType.BOOKS));

const mangaItemSchema = z.object({
    ...baseItemFields,
    mediaType: z.literal(MediaType.MANGA),
    status: z.enum(MEDIA_TYPE_META.manga.statuses),
    externalApiId: numericExternalIdSchema,
    redo: optionalRedoSchema,
    total: optionalProgressSchema,
    currentChapter: optionalProgressSchema,
}).superRefine(refineIdentity(ApiProviderType.MANGA));


export const myListsImportItemSchema = z.discriminatedUnion("mediaType", [
    moviesItemSchema,
    seriesItemSchema,
    animeItemSchema,
    autoTvItemSchema,
    gamesItemSchema,
    booksItemSchema,
    mangaItemSchema,
]);

export type MyListsImportItem = z.infer<typeof myListsImportItemSchema>;


export const myListsImportEnvelopeSchema = z.object({
    formatVersion: z.literal(MYLISTS_IMPORT_VERSION),
    source: z.string().trim().min(1).max(50).optional(),
    exportedAt: z.string().optional(),
    items: z.array(myListsImportItemSchema).min(1).max(MAX_IMPORT_ROWS),
});


export interface MyListsExportEnvelope {
    formatVersion: typeof MYLISTS_IMPORT_VERSION;
    source: string;
    exportedAt: string;
    items: MyListsImportItem[];
}

export interface MyListsExportFile {
    filename: string;
    itemCount: number;
    byteSize: number;
    json: string;
}


// --- HELPERS & EXPORT CHUNKER ---------------------------------------------------------

export const stripUndefined = <T extends Record<string, unknown>>(obj: T): T => {
    return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
};


export const capComment = (raw: string | null | undefined): { value: string | undefined; truncated: boolean } => {
    const trimmed = raw?.trim();
    if (!trimmed) return { value: undefined, truncated: false };
    if (trimmed.length <= COMMENT_MAX_LENGTH) return { value: trimmed, truncated: false };
    return { value: trimmed.slice(0, COMMENT_MAX_LENGTH), truncated: true };
};


const utf8ByteLength = (str: string) => new TextEncoder().encode(str).byteLength;


export const buildMyListsExportFiles = (
    source: string,
    items: MyListsImportItem[],
    options: { maxItems?: number; maxBytes?: number; exportedAt?: string } = {},
): MyListsExportFile[] => {
    if (items.length === 0) return [];

    const maxItems = options.maxItems ?? MAX_IMPORT_ROWS;
    const maxBytes = options.maxBytes ?? MAX_IMPORT_FILE_SIZE;
    const exportedAt = options.exportedAt ?? new Date().toISOString();
    const safeSource = source.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 50) || "mylists";

    const serialize = (chunk: MyListsImportItem[]) => {
        const envelope: MyListsExportEnvelope = {
            formatVersion: MYLISTS_IMPORT_VERSION,
            source: safeSource,
            exportedAt,
            items: chunk,
        };
        return JSON.stringify(envelope, null, 2);
    };

    const envelopeOverhead = utf8ByteLength(serialize([])) + 64;
    const chunks: MyListsImportItem[][] = [];
    let currentChunk: MyListsImportItem[] = [];
    let estimatedBytes = envelopeOverhead;

    for (const item of items) {
        const itemBytes = utf8ByteLength(JSON.stringify(item, null, 2)) + 16;

        if (currentChunk.length > 0 && (currentChunk.length >= maxItems || estimatedBytes + itemBytes > maxBytes)) {
            chunks.push(currentChunk);
            currentChunk = [];
            estimatedBytes = envelopeOverhead;
        }

        currentChunk.push(item);
        estimatedBytes += itemBytes;

        // Exact verification only when near the byte ceiling to prevent overshooting maxBytes.
        if (estimatedBytes > maxBytes * 0.92 && currentChunk.length > 1) {
            const actualBytes = utf8ByteLength(serialize(currentChunk));
            if (actualBytes > maxBytes) {
                const popped = currentChunk.pop()!;
                chunks.push(currentChunk);
                currentChunk = [popped];
                estimatedBytes = envelopeOverhead + itemBytes;
            }
            else {
                estimatedBytes = actualBytes;
            }
        }
    }

    if (currentChunk.length > 0) chunks.push(currentChunk);

    return chunks.map((chunk, idx) => {
        const json = serialize(chunk);
        const filename = chunks.length === 1
            ? `mylists-${safeSource}.json`
            : `mylists-${safeSource}-part-${idx + 1}.json`;

        return {
            filename,
            itemCount: chunk.length,
            byteSize: utf8ByteLength(json),
            json,
        };
    });
};
