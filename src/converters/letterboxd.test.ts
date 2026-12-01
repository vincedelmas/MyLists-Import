import {zipSync} from "fflate";
import {describe, expect, it} from "vitest";
import {extractTextFilesFromZip} from "@/lib/zip";
import {runConverter} from "@/converters/index";
import {letterboxdConverter} from "@/converters/letterboxd";
import {MediaType, Status} from "@/lib/mylists-schema";


const encode = (text: string) => new TextEncoder().encode(text);


describe("letterboxdConverter", () => {
    it("merges a full Letterboxd ZIP export (watched, ratings, diary, reviews, likes, watchlist) and ignores deleted/list files", () => {
        const zipBytes = zipSync({
            "letterboxd-vince-2026/watched.csv": encode(
                "Date,Name,Year,Letterboxd URI\n"
                + "2024-01-01,Dune,2021,https://boxd.it/1\n"
                + "2024-01-02,Arrival,2016,https://boxd.it/2\n",
            ),
            "letterboxd-vince-2026/ratings.csv": encode(
                "Date,Name,Year,Letterboxd URI,Rating\n"
                + "2024-01-01,Dune,2021,https://boxd.it/1,4.5\n",
            ),
            "letterboxd-vince-2026/diary.csv": encode(
                "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n"
                + "2024-01-01,Dune,2021,https://boxd.it/d1,4.5,,sci-fi,2024-01-01\n"
                + "2024-06-01,Dune,2021,https://boxd.it/d2,4.5,Yes,,2024-06-01\n"
                + "2025-01-01,Dune,2021,https://boxd.it/d3,4.5,Yes,,2025-01-01\n",
            ),
            "letterboxd-vince-2026/reviews.csv": encode(
                "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n"
                + '2024-06-01,Dune,2021,https://boxd.it/r1,4.5,Yes,"Epic visuals, great sound.",sci-fi,2024-06-01\n',
            ),
            "letterboxd-vince-2026/likes/films.csv": encode(
                "Date,Name,Year,Letterboxd URI\n"
                + "2024-01-01,Dune,2021,https://boxd.it/1\n"
                + "2024-02-02,Blade Runner 2049,2017,https://boxd.it/3\n",
            ),
            "letterboxd-vince-2026/watchlist.csv": encode(
                "Date,Name,Year,Letterboxd URI\n"
                + "2024-02-01,Dune,2021,https://boxd.it/1\n"
                + "2024-02-02,Blade Runner 2049,2017,https://boxd.it/3\n",
            ),
            "letterboxd-vince-2026/deleted/diary.csv": encode(
                "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n"
                + "2023-01-01,Deleted Film,2020,https://boxd.it/del,5,Yes,,2023-01-01\n",
            ),
            "letterboxd-vince-2026/lists/favorites.csv": encode(
                "Letterboxd list export v7\n"
                + "Date,Name,Tags,URL,Description\n"
                + "2024-01-01,Favorites,,https://boxd.it/list1,\n\n"
                + "Position,Name,Year,URL,Description\n"
                + "1,List Film,2020,https://boxd.it/l1,\n",
            ),
            "letterboxd-vince-2026/profile.csv": encode("Date Joined,Username\n2020-01-01,vince\n"),
        });

        const files = extractTextFilesFromZip(zipBytes);
        const result = runConverter(letterboxdConverter, files);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({ [MediaType.MOVIES]: 3 });
        expect(result.exportFiles).toHaveLength(1);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Dune",
                releaseDate: "2021",
                status: Status.COMPLETED,
                rating: 9,
                favorite: true,
                comment: "Epic visuals, great sound.",
                redo: 2,
            },
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Arrival",
                releaseDate: "2016",
                status: Status.COMPLETED,
            },
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Blade Runner 2049",
                releaseDate: "2017",
                status: Status.PLANNED,
                favorite: true,
            },
        ]);
    });

    it("skips rows with missing years or invalid ratings without failing valid entries", () => {
        const result = runConverter(letterboxdConverter, [
            {
                name: "ratings.csv",
                path: "ratings.csv",
                content: [
                    "Date,Name,Year,Letterboxd URI,Rating",
                    "2024-01-01,Valid Movie,2024,https://boxd.it/1,3.5",
                    "2024-01-02,Missing Year,,https://boxd.it/2,4",
                    "2024-01-03,Bad Rating,2023,https://boxd.it/3,4.2",
                ].join("\n"),
            },
        ]);

        expect(result.items).toEqual([
            { mediaType: MediaType.MOVIES, mediaName: "Valid Movie", releaseDate: "2024", status: Status.COMPLETED, rating: 7 },
        ]);
        expect(result.issues).toHaveLength(2);
        expect(result.issues.map(i => i.title)).toEqual(["Missing Year", "Bad Rating"]);
    });

    it("keeps the latest review by date regardless of CSV row order and supports WatchedDate fallback header", () => {
        const result = runConverter(letterboxdConverter, [
            {
                name: "renamed-diary.csv",
                path: "renamed-diary.csv",
                content: [
                    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,WatchedDate",
                    "2024-01-01,Dune,2021,https://boxd.it/d1,4.5,,,2024-01-01",
                    "2025-02-15,Dune,2021,https://boxd.it/d2,4.5,Yes,,2025-02-15",
                ].join("\n"),
            },
            {
                name: "reviews.csv",
                path: "reviews.csv",
                content: [
                    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date",
                    '2025-02-15,Dune,2021,https://boxd.it/r2,4.5,Yes,"Newer review.",imax,2025-02-15',
                    '2024-01-10,Dune,2021,https://boxd.it/r1,4.5,,"Older review.",sci-fi,2024-01-10',
                ].join("\n"),
            },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Dune",
                releaseDate: "2021",
                status: Status.COMPLETED,
                rating: 9,
                comment: "Newer review.",
                redo: 1,
            },
        ]);
    });

    it("marks standalone likes/films.csv drops as Completed favorites", () => {
        const result = runConverter(letterboxdConverter, [
            {
                name: "films.csv",
                path: "likes/films.csv",
                content: "Date,Name,Year,Letterboxd URI\n2024-01-01,Dune,2021,https://boxd.it/1\n",
            },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.MOVIES,
                mediaName: "Dune",
                releaseDate: "2021",
                status: Status.COMPLETED,
                favorite: true,
            },
        ]);
    });
});
