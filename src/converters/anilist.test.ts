import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {aniListConverter} from "@/converters/anilist";
import {ApiProviderType, MediaType, Status} from "@/lib/mylists-schema";


describe("aniListConverter", () => {
    it("parses AniList MediaListCollection JSON (POINT_100), collapses multi-season anime, routes movies, and preserves manga MAL IDs", () => {
        const payload = {
            data: {
                MediaListCollection: {
                    user: { mediaListOptions: { scoreFormat: "POINT_100" } },
                    lists: [
                        {
                            name: "Completed",
                            isCustomList: false,
                            entries: [
                                {
                                    status: "COMPLETED",
                                    score: 85,
                                    progress: 13,
                                    repeat: 1,
                                    media: {
                                        id: 21459,
                                        idMal: 31964,
                                        type: "ANIME",
                                        format: "TV",
                                        title: { english: "My Hero Academia", romaji: "Boku no Hero Academia" },
                                        startDate: { year: 2016 },
                                    },
                                },
                                {
                                    status: "COMPLETED",
                                    score: 90,
                                    progress: 25,
                                    repeat: 0,
                                    media: {
                                        id: 21856,
                                        idMal: 33486,
                                        type: "ANIME",
                                        format: "TV",
                                        title: { english: "My Hero Academia Season 2" },
                                        startDate: { year: 2017 },
                                    },
                                },
                                {
                                    status: "COMPLETED",
                                    score: 100,
                                    progress: 1,
                                    repeat: 0,
                                    media: {
                                        id: 199,
                                        idMal: 199,
                                        type: "ANIME",
                                        format: "MOVIE",
                                        title: { english: "Spirited Away" },
                                        startDate: { year: 2001 },
                                    },
                                },
                            ],
                        },
                        {
                            name: "Reading",
                            isCustomList: false,
                            entries: [
                                {
                                    status: "CURRENT",
                                    score: 95,
                                    progress: 376,
                                    repeat: 1,
                                    notes: "Masterpiece",
                                    media: {
                                        id: 30002,
                                        idMal: 2,
                                        type: "MANGA",
                                        format: "MANGA",
                                        title: { english: "Berserk" },
                                        startDate: { year: 1989 },
                                    },
                                },
                            ],
                        },
                    ],
                },
            },
        };

        const result = runConverter(aniListConverter, [
            { name: "anilist.json", path: "anilist.json", content: JSON.stringify(payload) },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({
            [MediaType.MOVIES]: 1,
            [MediaType.ANIME]: 1,
            [MediaType.MANGA]: 1,
        });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Spirited Away",
                releaseDate: "2001",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "129",
                status: Status.COMPLETED,
                rating: 10,
            },
            {
                mediaType: MediaType.ANIME,
                mediaName: "My Hero Academia",
                releaseDate: "2016",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "65930",
                status: Status.COMPLETED,
                rating: 8.8,
                firstWatchProgress: 38,
                seasons: [
                    { season: 1, redo: 1, rating: 8.5 },
                    { season: 2, redo: 0, rating: 9 },
                ],
            },
            {
                mediaType: MediaType.MANGA,
                mediaName: "Berserk",
                releaseDate: "1989",
                externalApiSource: ApiProviderType.MANGA,
                externalApiId: "2",
                status: Status.IN_PROGRESS,
                rating: 9.5,
                comment: "Masterpiece",
                currentChapter: 376,
                redo: 1,
            },
        ]);
    });

    it("resolves title-less AniList GDPR list entries purely via offline anilist_id -> TMDB mapping", () => {
        const gdpr = [
            { media_id: 151807, status: "COMPLETED", score: 80, progress: 12, repeat: 0 },
            { media_id: 176496, status: "CURRENT", score: 90, progress: 6, repeat: 0 },
        ];

        const result = runConverter(aniListConverter, [
            { name: "lists.json", path: "lists.json", content: JSON.stringify(gdpr) },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.ANIME,
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "127532",
                status: Status.IN_PROGRESS,
                rating: 8.5,
                firstWatchProgress: 18,
                seasons: [
                    { season: 1, redo: 0, rating: 8 },
                    { season: 2, redo: 0, rating: 9 },
                ],
            },
        ]);
    });

    it("supports aliased combined GraphQL exports ({ data: { anime: { lists }, manga: { lists } } })", () => {
        const aliased = {
            data: {
                anime: {
                    lists: [
                        {
                            isCustomList: false,
                            entries: [
                                {
                                    status: "PLANNING",
                                    score: 7,
                                    progress: 0,
                                    repeat: 0,
                                    media: { idMal: 44511, title: { userPreferred: "Chainsaw Man" } },
                                },
                            ],
                        },
                    ],
                },
                manga: {
                    lists: [
                        {
                            isCustomList: false,
                            entries: [
                                {
                                    status: "COMPLETED",
                                    score: 9,
                                    progress: 100,
                                    repeat: 0,
                                    media: { idMal: 2, title: { userPreferred: "Berserk" } },
                                },
                            ],
                        },
                    ],
                },
            },
        };

        const result = runConverter(aniListConverter, [
            { name: "import_anilist.json", path: "import_anilist.json", content: JSON.stringify(aliased) },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({ [MediaType.ANIME]: 1, [MediaType.MANGA]: 1 });
        expect(result.items.find(i => i.mediaType === MediaType.MANGA)).toEqual({
            mediaType: MediaType.MANGA,
            mediaName: "Berserk",
            externalApiSource: ApiProviderType.MANGA,
            externalApiId: "2",
            status: Status.COMPLETED,
            rating: 9,
            currentChapter: 100,
        });
    });

    it("imports entries visible only in custom lists and counts shared entries once", () => {
        const shared = { mediaId: 21459, status: "CURRENT", progress: 5 };
        const hidden = { media: { type: "MANGA", title: "Hidden book" }, status: "CURRENT", progress: 12 };
        const content = JSON.stringify({ lists: [
            { isCustomList: false, entries: [shared] },
            { isCustomList: true, entries: [hidden, shared] },
        ] });
        const result = runConverter(aniListConverter, [{ name: "lists.json", path: "lists.json", content }]);

        expect(result.issues).toEqual([]);
        expect(result.items).toHaveLength(2);
        expect(result.items).toContainEqual(expect.objectContaining({ mediaType: MediaType.ANIME, firstWatchProgress: 5 }));
        expect(result.items).toContainEqual(expect.objectContaining({ mediaName: "Hidden book", currentChapter: 12 }));
    });

    it("deduplicates custom-list issues and omits redo on Planned manga", () => {
        const novel = { media: { id: 9001, type: "MANGA", format: "NOVEL", title: "Light Novel" }, status: "CURRENT" };
        const plannedManga = {
            media: { id: 9002, idMal: 42, type: "MANGA", format: "MANGA", title: "Planned Manga" },
            status: "PLANNING",
            repeat: 2,
            notes: "x".repeat(5005),
        };
        const content = JSON.stringify({ lists: [
            { isCustomList: false, entries: [novel, plannedManga] },
            { isCustomList: true, entries: [novel, plannedManga] },
        ] });
        const result = runConverter(aniListConverter, [{ name: "lists.json", path: "lists.json", content }]);

        expect(result.issues).toHaveLength(2);
        expect(result.issues.map(i => i.severity)).toEqual(["skipped", "warning"]);
        expect(result.items).toEqual([{
            mediaType: MediaType.MANGA,
            mediaName: "Planned Manga",
            externalApiSource: ApiProviderType.MANGA,
            externalApiId: "42",
            status: Status.PLANNED,
            comment: "x".repeat(5000),
        }]);
    });
});
