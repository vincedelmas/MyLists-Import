import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {imdbConverter} from "@/converters/imdb";
import {MediaType, Status} from "@/lib/mylists-schema";


describe("imdbConverter", () => {
    it("auto-detects ratings and watchlist CSVs, prioritizes ratings, and maps movies, auto-tv, and games", () => {
        const watchlistCsv = [
            "Position,Const,Created,Modified,Description,Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors",
            "1,tt1160419,2024-01-01,2024-01-01,,Dune,https://www.imdb.com/title/tt1160419/,Movie,8.0,155,2021,Sci-Fi,800000,2021-10-22,Denis Villeneuve",
            "2,tt0903747,2024-01-02,2024-01-02,,Breaking Bad,https://www.imdb.com/title/tt0903747/,TV Series,9.5,49,2008,Crime,2000000,2008-01-20,",
            "3,tt9999999,2024-01-03,2024-01-03,,Some Episode,https://www.imdb.com/title/tt9999999/,TV Episode,8.5,45,2020,Drama,1000,2020-01-01,",
        ].join("\n");

        const ratingsCsv = [
            "Const,Your Rating,Date Rated,Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors",
            "tt1160419,9,2024-02-01,Dune,https://www.imdb.com/title/tt1160419/,Movie,8.0,155,2021,Sci-Fi,800000,2021-10-22,Denis Villeneuve",
            "tt2560140,10,2024-02-02,Attack on Titan,https://www.imdb.com/title/tt2560140/,TV Mini Series,9.1,24,2013,Animation,500000,2013-04-07,",
            "tt13109952,8,2024-02-03,Hades,https://www.imdb.com/title/tt13109952/,Video Game,9.0,,2020,Action,5000,2020-09-17,",
        ].join("\n");

        // Deliberately pass watchlist first to confirm ratings always take precedence.
        const result = runConverter(imdbConverter, [
            { name: "watchlist.csv", path: "watchlist.csv", content: watchlistCsv },
            { name: "ratings.csv", path: "ratings.csv", content: ratingsCsv },
        ]);

        expect(result.countsByMediaType).toEqual({
            [MediaType.MOVIES]: 1,
            tv: 2,
            [MediaType.GAMES]: 1,
        });
        expect(result.items).toEqual([
            { mediaType: MediaType.MOVIES, imdbId: "tt1160419", mediaName: "Dune", releaseDate: "2021", status: Status.COMPLETED, rating: 9 },
            { mediaType: "tv", imdbId: "tt2560140", mediaName: "Attack on Titan", releaseDate: "2013", status: Status.COMPLETED, rating: 10 },
            { mediaType: MediaType.GAMES, mediaName: "Hades", releaseDate: "2020", status: Status.COMPLETED, rating: 8 },
            { mediaType: "tv", imdbId: "tt0903747", mediaName: "Breaking Bad", releaseDate: "2008", status: Status.PLANNED },
        ]);
        expect(result.issues).toEqual([
            {
                file: "watchlist.csv",
                row: 4,
                title: "Some Episode",
                severity: "skipped",
                reason: 'IMDb title type "TV Episode" is not supported.',
            },
        ]);
    });

    it("rejects non-IMDb CSV headers cleanly", () => {
        expect(() => runConverter(imdbConverter, [
            { name: "random.csv", path: "random.csv", content: "Foo,Bar\n1,2" },
        ])).toThrow("does not look like an IMDb CSV export");
    });
});
