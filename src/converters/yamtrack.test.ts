import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {yamtrackConverter} from "@/converters/yamtrack";
import {ApiProviderType, MediaType, Status} from "@/lib/mylists-schema";


describe("yamtrackConverter", () => {
    it("converts all 6 media types, merges TV seasons, parses HHh MMmin game playtime, collapses MAL anime, and skips comics", () => {
        const csv = [
            '"media_id","source","media_type","title","image","season_number","episode_number","score","progress","status","start_date","end_date","notes","progressed_at"',
            '"10494","tmdb","movie","Perfect Blue","","","","9.0","2","Completed","","2024-02-09","Great thriller.",""',
            '"1396","tmdb","tv","Breaking Bad","","","","","20","In progress","2024-01-01","","",""',
            '"1396","tmdb","season","Breaking Bad","","1","","9.0","7","Completed","","","",""',
            '"1396","tmdb","season","Breaking Bad","","2","","10.0","13","Completed","","","",""',
            '"1396","tmdb","episode","Breaking Bad","","1","1","","","","","","",""',
            '"31964","mal","anime","Boku no Hero Academia","","","","8.0","13","Completed","","","",""',
            '"33486","mal","anime","Boku no Hero Academia 2nd Season","","","","9.0","12","In progress","","","",""',
            '"2","mal","manga","Berserk","","","","10.0","376","In progress","","","Peak.",""',
            '"19562","igdb","game","Resident Evil 7: Biohazard","","","","8.5","3h 00min","Completed","","","",""',
            '"OL12345W","openlibrary","book","Dune","","","","9.5","412","In progress","","","",""',
            '"9999","comicvine","comic","Watchmen","","","","10.0","12","Completed","","","",""',
        ].join("\n");

        const result = runConverter(yamtrackConverter, [
            { name: "yamtrack.csv", path: "yamtrack.csv", content: csv },
        ]);

        expect(result.countsByMediaType).toEqual({
            [MediaType.MOVIES]: 1,
            tv: 1,
            [MediaType.ANIME]: 1,
            [MediaType.MANGA]: 1,
            [MediaType.GAMES]: 1,
            [MediaType.BOOKS]: 1,
        });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Perfect Blue",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "10494",
                status: Status.COMPLETED,
                rating: 9,
                comment: "Great thriller.",
                redo: 1,
            },
            {
                mediaType: MediaType.MANGA,
                mediaName: "Berserk",
                externalApiSource: ApiProviderType.MANGA,
                externalApiId: "2",
                status: Status.IN_PROGRESS,
                rating: 10,
                comment: "Peak.",
                currentChapter: 376,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Resident Evil 7: Biohazard",
                externalApiSource: ApiProviderType.IGDB,
                externalApiId: "19562",
                status: Status.COMPLETED,
                rating: 8.5,
                playtime: 180,
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "Dune",
                status: Status.IN_PROGRESS,
                rating: 9.5,
                actualPage: 412,
            },
            {
                mediaType: "tv",
                mediaName: "Breaking Bad",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1396",
                status: Status.IN_PROGRESS,
                firstWatchProgress: 20,
                seasons: [
                    { season: 1, redo: 0, rating: 9 },
                    { season: 2, redo: 0, rating: 10 },
                ],
            },
            {
                mediaType: MediaType.ANIME,
                mediaName: "Boku no Hero Academia",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "65930",
                status: Status.IN_PROGRESS,
                rating: 8.5,
                firstWatchProgress: 25,
                seasons: [
                    { season: 1, redo: 0, rating: 8 },
                    { season: 2, redo: 0, rating: 9 },
                ],
            },
        ]);
        expect(result.issues).toEqual([
            {
                file: "yamtrack.csv",
                row: 12,
                title: "Watchmen",
                severity: "skipped",
                reason: 'Yamtrack media type "comic" is not supported in MyLists.',
            },
        ]);
    });

    it("uses AniList IDs to identify anime films", () => {
        const content = "media_id,source,media_type,title,status\n199,anilist,anime,Spirited Away,Completed";
        const result = runConverter(yamtrackConverter, [{ name: "backup.csv", path: "backup.csv", content }]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([expect.objectContaining({ mediaType: MediaType.MOVIES, externalApiId: "129" })]);
    });
});
