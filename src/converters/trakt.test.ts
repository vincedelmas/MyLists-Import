import {zipSync} from "fflate";
import {describe, expect, it} from "vitest";
import {extractTextFilesFromZip} from "@/lib/zip";
import {runConverter} from "@/converters/index";
import {traktConverter} from "@/converters/trakt";
import {ApiProviderType, MediaType, Status} from "@/lib/mylists-schema";


const encode = (data: unknown) => new TextEncoder().encode(JSON.stringify(data));


describe("traktConverter", () => {
    it("merges Trakt GDPR ZIP files with TMDB/IMDb IDs, season ratings/rewatches, playback, hidden, and watchlist", () => {
        const zipBytes = zipSync({
            "trakt-backup-2026/watched-movies.json": encode([
                {
                    plays: 2,
                    movie: { title: "Dune", year: 2021, ids: { trakt: 1, imdb: "tt1160419", tmdb: 438631 } },
                },
            ]),
            "trakt-backup-2026/watched-shows.json": encode([
                {
                    plays: 8,
                    show: { title: "Breaking Bad", year: 2008, ids: { trakt: 2, imdb: "tt0903747", tmdb: 1396 } },
                    seasons: [
                        { number: 0, episodes: [{ number: 1, plays: 1 }] },
                        { number: 1, aired_episodes: 2, episodes: [{ number: 1, plays: 2 }, { number: 2, plays: 2 }] },
                        { number: 2, episodes: [{ number: 1, plays: 1 }] },
                    ],
                },
                {
                    plays: 3,
                    show: { title: "Attack on Titan", year: 2013, ids: { trakt: 3, imdb: "tt2560140", tmdb: 1429 } },
                    seasons: [{ number: 1, episodes: [{ number: 1, plays: 1 }, { number: 2, plays: 1 }] }],
                },
                {
                    plays: 1,
                    show: { title: "Dropped Show", year: 2020, ids: { trakt: 4, tmdb: 999991 } },
                    seasons: [{ number: 1, episodes: [{ number: 1, plays: 1 }] }],
                },
            ]),
            "trakt-backup-2026/ratings.json": encode([
                { type: "movie", rating: 9, movie: { title: "Dune", year: 2021, ids: { tmdb: 438631 } } },
                { type: "show", rating: 10, show: { title: "Breaking Bad", year: 2008, ids: { tmdb: 1396 } } },
                { type: "season", rating: 9, season: { number: 1 }, show: { title: "Breaking Bad", year: 2008, ids: { tmdb: 1396 } } },
                { type: "episode", rating: 10, episode: { season: 1, number: 1 }, show: { title: "Breaking Bad", year: 2008, ids: { tmdb: 1396 } } },
            ]),
            "trakt-backup-2026/playback.json": encode([
                { type: "episode", show: { title: "Attack on Titan", year: 2013, ids: { tmdb: 1429 } } },
            ]),
            "trakt-backup-2026/hidden.json": encode([
                { section: "progress_watched", type: "show", show: { title: "Dropped Show", year: 2020, ids: { tmdb: 999991 } } },
            ]),
            "trakt-backup-2026/watchlist.json": encode([
                { type: "movie", notes: "See in IMAX", movie: { title: "Dune: Part Two", year: 2024, ids: { imdb: "tt15239678", tmdb: 693134 } } },
                { type: "movie", movie: { title: "Dune", year: 2021, ids: { tmdb: 438631 } } },
            ]),
        });

        const result = runConverter(traktConverter, extractTextFilesFromZip(zipBytes));

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({ [MediaType.MOVIES]: 2, tv: 3 });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Dune",
                releaseDate: "2021",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "438631",
                imdbId: "tt1160419",
                status: Status.COMPLETED,
                rating: 9,
                redo: 1,
            },
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Dune: Part Two",
                releaseDate: "2024",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "693134",
                imdbId: "tt15239678",
                status: Status.PLANNED,
                comment: "See in IMAX",
            },
            {
                mediaType: "tv",
                mediaName: "Breaking Bad",
                releaseDate: "2008",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1396",
                imdbId: "tt0903747",
                status: Status.IN_PROGRESS,
                rating: 10,
                firstWatchProgress: 3,
                seasons: [
                    { season: 1, redo: 1, rating: 9 },
                    { season: 2, redo: 0, rating: 10 },
                ],
            },
            {
                mediaType: "tv",
                mediaName: "Attack on Titan",
                releaseDate: "2013",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1429",
                imdbId: "tt2560140",
                status: Status.IN_PROGRESS,
                firstWatchProgress: 2,
            },
            {
                mediaType: "tv",
                mediaName: "Dropped Show",
                releaseDate: "2020",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "999991",
                status: Status.DROPPED,
                firstWatchProgress: 1,
            },
        ]);
    });

    it("falls back to history-*.json when watched-movies / watched-shows are not provided", () => {
        const result = runConverter(traktConverter, [
            {
                name: "history-1.json",
                path: "history-1.json",
                content: JSON.stringify([
                    { type: "movie", movie: { title: "Arrival", year: 2016, ids: { tmdb: 329865, imdb: "tt2543164" } } },
                    { type: "movie", movie: { title: "Arrival", year: 2016, ids: { tmdb: 329865, imdb: "tt2543164" } } },
                    { type: "episode", show: { title: "Chernobyl", year: 2019, ids: { tmdb: 87108 } }, episode: { season: 1, number: 1 } },
                    { type: "episode", show: { title: "Chernobyl", year: 2019, ids: { tmdb: 87108 } }, episode: { season: 1, number: 2 } },
                ]),
            },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Arrival",
                releaseDate: "2016",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "329865",
                imdbId: "tt2543164",
                status: Status.COMPLETED,
                redo: 1,
            },
            {
                mediaType: "tv",
                mediaName: "Chernobyl",
                releaseDate: "2019",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "87108",
                status: Status.IN_PROGRESS,
                firstWatchProgress: 2,
            },
        ]);
    });

    it("preserves semantic subfolders when a ZIP only contains ratings/movies.json", () => {
        const zipBytes = zipSync({
            "ratings/movies.json": encode([
                { type: "movie", rating: 9, movie: { title: "Dune", year: 2021, ids: { tmdb: 438631 } } },
            ]),
        });

        const result = runConverter(traktConverter, extractTextFilesFromZip(zipBytes));

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Dune",
                releaseDate: "2021",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "438631",
                status: Status.COMPLETED,
                rating: 9,
            },
        ]);
    });

    it("uses aired_episodes to mark partially watched shows In Progress and attaches comments-*.json", () => {
        const result = runConverter(traktConverter, [
            {
                name: "watched-history.json",
                path: "watched-history.json",
                content: JSON.stringify([
                    { type: "episode", show: { title: "Breaking Bad", year: 2008, aired_episodes: 62, ids: { tmdb: 1396 } }, episode: { season: 1, number: 1 } },
                    { type: "episode", show: { title: "Breaking Bad", year: 2008, aired_episodes: 62, ids: { tmdb: 1396 } }, episode: { season: 1, number: 2 } },
                ]),
            },
            {
                name: "comments-shows.json",
                path: "comments-shows.json",
                content: JSON.stringify([
                    { type: "show", comment: { comment: "Incredible writing." }, show: { title: "Breaking Bad", ids: { tmdb: 1396 } } },
                ]),
            },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: "tv",
                mediaName: "Breaking Bad",
                releaseDate: "2008",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1396",
                status: Status.IN_PROGRESS,
                comment: "Incredible writing.",
                firstWatchProgress: 2,
            },
        ]);
    });

    it.each(["watched-shows.json", "history.json"])("requires evidence of a complete season before counting rewatches in %s", (path) => {
        const show = { title: "Breaking Bad", ids: { tmdb: 1396 } };
        const episode = { type: "episode", show, episode: { season: 1, number: 1 } };
        const data = path === "history.json"
            ? [episode, episode]
            : [{ show, seasons: [{ number: 1, episodes: [{ number: 1, plays: 2 }] }] }];
        const result = runConverter(traktConverter, [{ name: path, path, content: JSON.stringify(data) }]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([{
            mediaType: "tv", mediaName: "Breaking Bad", externalApiSource: ApiProviderType.TMDB,
            externalApiId: "1396", status: Status.IN_PROGRESS, firstWatchProgress: 1,
        }]);
    });

    it("counts a full rewatch when history covers at least every aired episode", () => {
        const show = { title: "Two-part series", aired_episodes: 2 };
        const data = [1, 2, 3, 1, 2, 3].map(number => ({ type: "episode", show, episode: { season: 1, number } }));
        const path = "history.json";
        const result = runConverter(traktConverter, [{ name: path, path, content: JSON.stringify(data) }]);

        expect(result.issues).toEqual([]);
        expect(result.items).toMatchObject([{
            status: Status.COMPLETED, firstWatchProgress: 3, seasons: [{ season: 1, redo: 1 }],
        }]);
    });

    it("keeps season-only rated shows In Progress without marking the whole show Completed", () => {
        const content = JSON.stringify([
            { type: "season", rating: 8, season: { number: 1 }, show: { title: "Severance", ids: { tmdb: 95396 } } },
        ]);
        const result = runConverter(traktConverter, [{ name: "ratings.json", path: "ratings.json", content }]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([{
            mediaType: "tv",
            mediaName: "Severance",
            externalApiSource: ApiProviderType.TMDB,
            externalApiId: "95396",
            status: Status.IN_PROGRESS,
            seasons: [{ season: 1, redo: 0, rating: 8 }],
        }]);
    });

    it("reads watched-history-*.json episode progress when watched-shows.json has no seasons array", () => {
        const zipBytes = zipSync({
            "watched-movies.json": encode([]),
            "watched-shows.json": encode([
                {
                    plays: 3,
                    last_watched_at: "2026-04-01T11:10:00.000Z",
                    show: { title: "Mini Show", year: 2024, aired_episodes: 2, ids: { tmdb: 1001 } },
                },
                {
                    plays: 2,
                    last_watched_at: "2026-04-01T11:10:00.000Z",
                    show: { title: "Ongoing Show", year: 2024, aired_episodes: 10, ids: { tmdb: 1002 } },
                },
            ]),
            "watched-history-1.json": encode([
                { type: "movie", movie: { title: "Arrival", year: 2016, ids: { tmdb: 329865 } } },
                { type: "episode", show: { title: "Mini Show", year: 2024, aired_episodes: 2, ids: { tmdb: 1001 } }, episode: { season: 1, number: 1 } },
                { type: "episode", show: { title: "Mini Show", year: 2024, aired_episodes: 2, ids: { tmdb: 1001 } }, episode: { season: 1, number: 2 } },
                { type: "episode", show: { title: "Mini Show", year: 2024, aired_episodes: 2, ids: { tmdb: 1001 } }, episode: { season: 1, number: 1 } },
                { type: "episode", show: { title: "Ongoing Show", year: 2024, aired_episodes: 10, ids: { tmdb: 1002 } }, episode: { season: 1, number: 1 } },
                { type: "episode", show: { title: "Ongoing Show", year: 2024, aired_episodes: 10, ids: { tmdb: 1002 } }, episode: { season: 1, number: 2 } },
            ]),
        });

        const result = runConverter(traktConverter, extractTextFilesFromZip(zipBytes));

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Arrival",
                releaseDate: "2016",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "329865",
                status: Status.COMPLETED,
            },
            {
                mediaType: "tv",
                mediaName: "Mini Show",
                releaseDate: "2024",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1001",
                status: Status.COMPLETED,
                firstWatchProgress: 2,
            },
            {
                mediaType: "tv",
                mediaName: "Ongoing Show",
                releaseDate: "2024",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "1002",
                status: Status.IN_PROGRESS,
                firstWatchProgress: 2,
            },
        ]);
    });

    it("falls back to summary plays when only a seasonless watched-shows.json is provided", () => {
        const result = runConverter(traktConverter, [
            {
                name: "watched-shows.json",
                path: "watched-shows.json",
                content: JSON.stringify([
                    { plays: 12, show: { title: "Finished Show", year: 2020, aired_episodes: 10, ids: { tmdb: 2001 } } },
                    { plays: 4, show: { title: "Partial Show", year: 2021, aired_episodes: 10, ids: { tmdb: 2002 } } },
                ]),
            },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: "tv",
                mediaName: "Finished Show",
                releaseDate: "2020",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "2001",
                status: Status.COMPLETED,
                firstWatchProgress: 10,
            },
            {
                mediaType: "tv",
                mediaName: "Partial Show",
                releaseDate: "2021",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "2002",
                status: Status.IN_PROGRESS,
                firstWatchProgress: 4,
            },
        ]);
    });

    it("only maps progress-watched and dropped hidden files to Dropped and ignores custom lists with watchlist/history in their slug", () => {
        const zipBytes = zipSync({
            "watched-history-1.json": encode([
                { type: "episode", show: { title: "Dropped A", ids: { tmdb: 3001 } }, episode: { season: 1, number: 1 } },
                { type: "episode", show: { title: "Dropped B", ids: { tmdb: 3002 } }, episode: { season: 1, number: 1 } },
            ]),
            "hidden-progress-watched.json": encode([
                { type: "show", show: { title: "Dropped A", ids: { tmdb: 3001 } } },
            ]),
            "hidden-dropped.json": encode([
                { type: "show", show: { title: "Dropped B", ids: { tmdb: 3002 } } },
            ]),
            "hidden-recommendations.json": encode([
                { type: "show", show: { title: "Dismissed Rec", ids: { tmdb: 3003 } } },
            ]),
            "hidden-calendar.json": encode([
                { type: "show", show: { title: "Hidden From Calendar", ids: { tmdb: 3004 } } },
            ]),
            "lists-list-123-my-watchlist.json": encode([
                { type: "movie", movie: { title: "Custom List Movie", ids: { tmdb: 3005 } } },
            ]),
            "lists-list-456-history-docs.json": encode([
                { type: "movie", movie: { title: "Custom History Movie", ids: { tmdb: 3006 } } },
            ]),
            "lists-watchlist.json": encode([
                { type: "show", show: { title: "Real Watchlist Show", ids: { tmdb: 3007 } } },
            ]),
        });

        const result = runConverter(traktConverter, extractTextFilesFromZip(zipBytes));

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: "tv",
                mediaName: "Dropped A",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "3001",
                status: Status.DROPPED,
                firstWatchProgress: 1,
            },
            {
                mediaType: "tv",
                mediaName: "Dropped B",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "3002",
                status: Status.DROPPED,
                firstWatchProgress: 1,
            },
            {
                mediaType: "tv",
                mediaName: "Real Watchlist Show",
                externalApiSource: ApiProviderType.TMDB,
                externalApiId: "3007",
                status: Status.PLANNED,
            },
        ]);
    });
});
