import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {simklConverter} from "@/converters/simkl";
import {ApiProviderType, MediaType, Status} from "@/lib/mylists-schema";


describe("simklConverter", () => {
    it("parses Simkl CSV backups with TMDB/IMDb IDs, Unrated ratings, and Memos", () => {
        const csv = [
            "SIMKL_ID,Title,Type,Year,Watchlist,LastEpWatched,WatchedDate,Rating,Memo,TVDB,TMDB,IMDB",
            '54321,Interstellar,movie,2014,completed,,2024-01-01,10,"Great sci-fi",,157336,tt0816692',
            "1234,Breaking Bad,show,2008,watching,S03E05,2024-02-01,9,,81189,1396,tt0903747",
            "98765,Attack on Titan,anime,2013,plan to watch,,,Unrated,,267440,1429,tt2560140",
        ].join("\n");

        const result = runConverter(simklConverter, [
            { name: "simkl_backup.csv", path: "simkl_backup.csv", content: csv },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({
            [MediaType.MOVIES]: 1,
            tv: 1,
            [MediaType.ANIME]: 1,
        });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Interstellar",
                releaseDate: "2014",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "157336",
                imdbId: "tt0816692",
                status: Status.COMPLETED,
                rating: 10,
                comment: "Great sci-fi",
            },
            {
                mediaType: "tv",
                mediaName: "Breaking Bad",
                releaseDate: "2008",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1396",
                imdbId: "tt0903747",
                status: Status.IN_PROGRESS,
                rating: 9,
            },
            {
                mediaType: MediaType.ANIME,
                mediaName: "Attack on Titan",
                releaseDate: "2013",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1429",
                imdbId: "tt2560140",
                status: Status.PLANNED,
            },
        ]);
    });

    it("parses Simkl JSON backups (both nested user_data and flat shapes) and collapses MAL-only anime entries", () => {
        const json = JSON.stringify({
            movies: [
                {
                    movie: { title: "Interstellar", year: 2014, ids: { simkl: 1, tmdb: "157336", imdb: "tt0816692" } },
                    user_data: { status: "completed", rating: 10, memo: "Masterpiece." },
                },
            ],
            shows: [
                {
                    show: { title: "Breaking Bad", year: 2008, ids: { simkl: 2, tmdb: 1396, imdb: "tt0903747" } },
                    user_data: { status: "completed", rating: 10 },
                    watched_episodes_count: 62,
                },
            ],
            anime: [
                { title: "Boku no Hero Academia", year: 2016, ids: { simkl: 3, mal: 31964 }, status: "completed", user_rating: 8, watched_episodes_count: 13 },
                { title: "Boku no Hero Academia 2nd Season", year: 2017, ids: { simkl: 4, mal: 33486 }, status: "watching", user_rating: 9, watched_episodes_count: 10 },
            ],
        });

        const result = runConverter(simklConverter, [
            { name: "simkl_backup.json", path: "simkl_backup.json", content: json },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Interstellar",
                releaseDate: "2014",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "157336",
                imdbId: "tt0816692",
                status: Status.COMPLETED,
                rating: 10,
                comment: "Masterpiece.",
            },
            {
                mediaType: "tv",
                mediaName: "Breaking Bad",
                releaseDate: "2008",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1396",
                imdbId: "tt0903747",
                status: Status.COMPLETED,
                rating: 10,
                firstWatchProgress: 62,
            },
            {
                mediaType: MediaType.ANIME,
                mediaName: "Boku no Hero Academia",
                releaseDate: "2016",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "65930",
                status: Status.IN_PROGRESS,
                rating: 8.5,
                firstWatchProgress: 23,
                seasons: [
                    { season: 1, redo: 0, rating: 8 },
                    { season: 2, redo: 0, rating: 9 },
                ],
            },
        ]);
    });

    it.each([
        { show: { anime_type: "movie", ids: { tmdb: 129, imdb: "tt0245429" } } },
        { show: { anime_type: "", ids: { tmdb: 129, imdb: "tt0245429" } }, anime_type: "movie" },
        { show: { anime_type: "   ", ids: { tmdb: 129, mal: 199, imdb: "tt0245429" } } },
        { show: { ids: { tmdb: 129, mal: 199, imdb: "tt0245429" } } },
        { show: { ids: { mal: 199, imdb: "tt0245429" } } },
    ])("recognizes anime films from the explicit format or offline map and retains their IDs", (entry) => {
        const content = JSON.stringify({ anime: [{ ...entry, status: "completed", user_rating: 9 }] });
        const result = runConverter(simklConverter, [{ name: "backup.json", path: "backup.json", content }]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([expect.objectContaining({
            mediaType: MediaType.MOVIES, externalApiId: "129", imdbId: "tt0245429", rating: 9,
        })]);
    });

    it("forwards anime_type as format so unmapped specials and music videos are skipped", () => {
        const content = JSON.stringify({
            anime: [
                { show: { title: "Unmapped PV", anime_type: "music", ids: { mal: 99999999 } }, status: "completed" },
            ],
        });
        const result = runConverter(simklConverter, [{ name: "backup.json", path: "backup.json", content }]);

        expect(result.items).toEqual([]);
        expect(result.issues).toEqual([expect.objectContaining({ severity: "skipped", title: "Unmapped PV" })]);
    });
});
