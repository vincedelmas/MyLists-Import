import {collapseAnimeEntries, type AnimeSourceEntry, type AnimeStatus} from "@/lib/anime-collapse";
import {hasFavoriteTag, parseTagSet, parseTenPointRating} from "@/lib/format-helpers";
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


const decodeXmlText = (raw: string): string => {
    const trimmed = raw.trim();
    const cdata = trimmed.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
    if (cdata) return cdata[1].trim();

    return trimmed
        .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
};


const extractBlocks = (xml: string, tagName: string): string[] => {
    const regex = new RegExp(`<${tagName}(?:\\s[^>]*[^/])?>([\\s\\S]*?)</${tagName}>`, "gi");
    const blocks: string[] = [];
    let match = regex.exec(xml);
    while (match) {
        blocks.push(match[1]);
        match = regex.exec(xml);
    }
    return blocks;
};


const readTag = (block: string, tagName: string): string | undefined => {
    const regex = new RegExp(`<${tagName}(?:\\s[^>]*[^/])?>([\\s\\S]*?)</${tagName}>`, "i");
    const match = block.match(regex);
    if (!match) return undefined;
    const text = decodeXmlText(match[1]);
    return text || undefined;
};


const parseNonNegInt = (raw: string | undefined): number => {
    if (!raw) return 0;
    const n = Number(raw.trim());
    return Number.isInteger(n) && n > 0 ? n : 0;
};


const parsePositiveInt = (raw: string | undefined): number | undefined => {
    if (!raw) return undefined;
    const n = Number(raw.trim());
    return Number.isInteger(n) && n > 0 ? n : undefined;
};


const mapMalAnimeStatus = (raw: string | undefined): AnimeStatus | null => {
    const normalized = (raw ?? "").trim().toLowerCase();
    if (normalized === "watching" || normalized === "1") return Status.IN_PROGRESS;
    if (normalized === "completed" || normalized === "2") return Status.COMPLETED;
    if (normalized === "on-hold" || normalized === "on hold" || normalized === "3") return Status.ON_HOLD;
    if (normalized === "dropped" || normalized === "4") return Status.DROPPED;
    if (normalized === "plan to watch" || normalized === "6") return Status.PLANNED;
    return null;
};


const mapMalMangaStatus = (raw: string | undefined): MangaStatus | null => {
    const normalized = (raw ?? "").trim().toLowerCase();
    if (normalized === "reading" || normalized === "1") return Status.IN_PROGRESS;
    if (normalized === "completed" || normalized === "2") return Status.COMPLETED;
    if (normalized === "on-hold" || normalized === "on hold" || normalized === "3") return Status.ON_HOLD;
    if (normalized === "dropped" || normalized === "4") return Status.DROPPED;
    if (normalized === "plan to read" || normalized === "6") return Status.PLANNED;
    return null;
};


export const myAnimeListConverter: ConverterDefinition = {
    id: "myanimelist",
    name: "MyAnimeList",
    tagline: "Anime (auto-collapsed across seasons into single TMDB shows & movies) and Manga with exact MAL IDs.",
    accept: ".xml,.gz,.xml.gz,application/xml,text/xml,application/gzip",
    multiple: true,
    fileHint: "Drop your MyAnimeList anime list and/or manga list .xml.gz (or unzipped .xml) exports together.",
    exportUrl: "https://myanimelist.net/panel.php?go=export",
    exportLinkLabel: "Open MyAnimeList Export",
    supportedMediaTypes: [MediaType.ANIME, MediaType.MOVIES, MediaType.MANGA],
    instructions: [
        "Open MyAnimeList → Export (panel.php?go=export) and export your Anime List and/or Manga List.",
        "Drop the downloaded .xml.gz file(s) directly below — no need to decompress them.",
        "Download the generated MyLists JSON file and upload it in MyLists Settings → Imports.",
    ],
    notes: [
        "Automatically collapses multi-season MAL anime entries (e.g. My Hero Academia S1–S7 or split cours like Attack on Titan S3 Part 1 & 2) into one TMDB Anime show with per-season ratings, rewatches, and total watched episodes.",
        "Anime movies (e.g. Spirited Away) are routed automatically to Movies with their exact TMDB ID.",
        "Manga entries map 1:1 with their exact MyAnimeList ID (externalApiSource: manga), preserving chapter progress, ratings, and re-reads.",
        "TMDB Specials (Season 0) and unmapped Music/PV entries are skipped and reported cleanly.",
    ],
    convert: (files) => {
        const xmlFiles = files.filter(f => f.path.toLowerCase().endsWith(".xml"));
        if (xmlFiles.length === 0) {
            throw new Error("Drop at least one MyAnimeList .xml or .xml.gz export file.");
        }

        const animeEntries: AnimeSourceEntry[] = [];
        const mangaItems = new Map<string, MyListsImportItem>();
        const issues: ConversionIssue[] = [];
        const filesUsed: string[] = [];

        for (const file of xmlFiles) {
            const content = file.content.replace(/^\uFEFF/, "");
            if (!/<myanimelist[\s>]/i.test(content)) {
                throw new Error(`"${file.name}" does not look like a MyAnimeList XML export (missing <myanimelist> root tag).`);
            }

            const animeBlocks = extractBlocks(content, "anime");
            const mangaBlocks = extractBlocks(content, "manga");

            if (animeBlocks.length === 0 && mangaBlocks.length === 0) {
                continue;
            }
            filesUsed.push(file.name);

            animeBlocks.forEach((block, idx) => {
                const malId = parsePositiveInt(readTag(block, "series_animedb_id"));
                const title = readTag(block, "series_title");
                const format = readTag(block, "series_type");
                const rawStatus = readTag(block, "my_status");
                const status = mapMalAnimeStatus(rawStatus);

                if (!status) {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title,
                        severity: "skipped",
                        reason: `Unrecognized MAL anime status "${rawStatus ?? ""}".`,
                    });
                    return;
                }

                const rating = parseTenPointRating(readTag(block, "my_score"), { allowZeroAsUnrated: true });
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title,
                        severity: "skipped",
                        reason: `Invalid MAL score "${readTag(block, "my_score") ?? ""}".`,
                    });
                    return;
                }

                const tags = parseTagSet(readTag(block, "my_tags"));
                animeEntries.push({
                    file: file.name,
                    row: idx + 1,
                    malId,
                    title,
                    format,
                    status,
                    rating: rating ?? undefined,
                    watchedEpisodes: parseNonNegInt(readTag(block, "my_watched_episodes")),
                    rewatches: parseNonNegInt(readTag(block, "my_times_watched")),
                    comment: readTag(block, "my_comments"),
                    favorite: hasFavoriteTag(tags) ? true : undefined,
                });
            });

            mangaBlocks.forEach((block, idx) => {
                const malId = parsePositiveInt(readTag(block, "manga_mangadb_id"));
                const title = readTag(block, "manga_title");
                const rawStatus = readTag(block, "my_status");
                const status = mapMalMangaStatus(rawStatus);

                if (!malId && !title) {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        severity: "skipped",
                        reason: "Manga entry is missing both MAL ID and title.",
                    });
                    return;
                }

                if (!status) {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title,
                        severity: "skipped",
                        reason: `Unrecognized MAL manga status "${rawStatus ?? ""}".`,
                    });
                    return;
                }

                const rating = parseTenPointRating(readTag(block, "my_score"), { allowZeroAsUnrated: true });
                if (rating === "invalid") {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title,
                        severity: "skipped",
                        reason: `Invalid MAL score "${readTag(block, "my_score") ?? ""}".`,
                    });
                    return;
                }

                const chapters = parseNonNegInt(readTag(block, "my_read_chapters"));
                const rereads = parseNonNegInt(readTag(block, "my_times_read"));
                const tags = parseTagSet(readTag(block, "my_tags"));
                const { value: comment, truncated } = capComment(readTag(block, "my_comments"));
                if (truncated) {
                    issues.push({
                        file: file.name,
                        row: idx + 1,
                        title,
                        severity: "warning",
                        reason: "Manga comment exceeded 5,000 characters and was trimmed to fit MyLists.",
                    });
                }

                const key = malId ? `mal:${malId}` : `name:${title!.toLowerCase()}`;
                if (mangaItems.has(key)) return;

                mangaItems.set(key, stripUndefined({
                    mediaType: MediaType.MANGA,
                    mediaName: title,
                    externalApiSource: malId ? ApiProviderType.MANGA : undefined,
                    externalApiId: malId ? String(malId) : undefined,
                    status,
                    rating: rating ?? undefined,
                    favorite: hasFavoriteTag(tags) ? true : undefined,
                    comment,
                    currentChapter: chapters > 0 ? Math.min(chapters, PROGRESS_MAX) : undefined,
                    redo: rereads > 0 ? Math.min(rereads, REDO_MAX) : undefined,
                }));
            });
        }

        if (filesUsed.length === 0) {
            throw new Error("No <anime> or <manga> entries were found in the selected MyAnimeList XML file(s).");
        }

        const collapsed = collapseAnimeEntries(animeEntries);
        return {
            filesUsed,
            items: [...collapsed.items, ...mangaItems.values()],
            issues: [...issues, ...collapsed.issues],
        };
    },
};
