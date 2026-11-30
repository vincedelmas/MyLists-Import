import rawTuples from "@/data/anime-tmdb-map.json";


export interface AnimeTmdbMatch {
    tmdbId: string;
    kind: "tv" | "movie";
    /** TMDB season number (>= 1), 0 for Specials, or null if unknown / movie. */
    season: number | null;
}

type RawTuple = [malId: number, anilistId: number, tmdbId: number, kind: number, season: number];


let malIndex: Map<number, AnimeTmdbMatch> | null = null;
let anilistIndex: Map<number, AnimeTmdbMatch> | null = null;


const ensureIndexes = () => {
    if (malIndex && anilistIndex) return;
    malIndex = new Map();
    anilistIndex = new Map();

    for (const [malId, anilistId, tmdbId, kindCode, seasonCode] of rawTuples as RawTuple[]) {
        const entry: AnimeTmdbMatch = {
            tmdbId: String(tmdbId),
            kind: kindCode === 1 ? "movie" : "tv",
            season: kindCode === 1 || seasonCode < 0 ? null : seasonCode,
        };
        if (malId > 0 && !malIndex.has(malId)) malIndex.set(malId, entry);
        if (anilistId > 0 && !anilistIndex.has(anilistId)) anilistIndex.set(anilistId, entry);
    }
};


export const lookupAnimeByMalId = (malId: number | undefined | null): AnimeTmdbMatch | undefined => {
    if (!malId || !Number.isInteger(malId) || malId <= 0) return undefined;
    ensureIndexes();
    return malIndex!.get(malId);
};


export const lookupAnimeByAnilistId = (anilistId: number | undefined | null): AnimeTmdbMatch | undefined => {
    if (!anilistId || !Number.isInteger(anilistId) || anilistId <= 0) return undefined;
    ensureIndexes();
    return anilistIndex!.get(anilistId);
};
