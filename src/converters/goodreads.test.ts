import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {goodreadsConverter} from "@/converters/goodreads";
import {MediaType, Status} from "@/lib/mylists-schema";


describe("goodreadsConverter", () => {
    it("unwraps Excel ISBNs, maps exclusive shelves, scales 1-5 ratings, cleans HTML reviews, and computes re-reads", () => {
        const csv = [
            "Book Id,Title,Author,ISBN,ISBN13,My Rating,Year Published,Original Publication Year,Bookshelves,Exclusive Shelf,My Review,Private Notes,Read Count",
            '1,Dune,Frank Herbert,="0441172717",="9780441172719",5,1990,1965,"sci-fi, favorites",read,"Great book.<br/>Must read.",,2',
            '2,The Hobbit,J.R.R. Tolkien,="054792822X",="",4,2012,1937,fantasy,read,,"Private note fallback",1',
            '3,The Name of the Wind,Patrick Rothfuss,="",="",0,2008,2007,currently-reading,currently-reading,,,2',
            '4,Mistborn,Brandon Sanderson,="",="9780765350381",0,2007,2006,to-read,to-read,,,2',
            '5,Dropped Book,Some Author,="",="",2,2020,2020,dnf,dnf,"Not for me",,0',
            '6,Custom Shelf Book,Jane Doe,="",="",0,2022,2022,wishlist,wishlist,,,0',
        ].join("\n");

        const result = runConverter(goodreadsConverter, [
            { name: "goodreads_library_export.csv", path: "goodreads_library_export.csv", content: csv },
        ]);

        expect(result.countsByMediaType).toEqual({ [MediaType.BOOKS]: 6 });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.BOOKS,
                mediaName: "Dune",
                isbn: "9780441172719",
                releaseDate: "1965",
                status: Status.COMPLETED,
                rating: 10,
                favorite: true,
                comment: "Great book.\nMust read.",
                redo: 1,
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "The Hobbit",
                isbn: "054792822X",
                releaseDate: "1937",
                status: Status.COMPLETED,
                rating: 8,
                comment: "Private note fallback",
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "The Name of the Wind",
                releaseDate: "2007",
                status: Status.IN_PROGRESS,
                redo: 1,
            },
            {
                mediaType: MediaType.BOOKS,
                isbn: "9780765350381",
                mediaName: "Mistborn",
                releaseDate: "2006",
                status: Status.PLANNED,
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "Dropped Book",
                releaseDate: "2020",
                status: Status.DROPPED,
                rating: 4,
                comment: "Not for me",
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "Custom Shelf Book",
                releaseDate: "2022",
                status: Status.PLANNED,
            },
        ]);
        expect(result.issues).toEqual([
            {
                file: "goodreads_library_export.csv",
                row: 7,
                title: "Custom Shelf Book",
                severity: "warning",
                reason: 'Unknown custom exclusive shelf "wishlist" mapped to Planned.',
            },
        ]);
    });

    it("rejects non-Goodreads CSV headers cleanly", () => {
        expect(() => runConverter(goodreadsConverter, [
            { name: "other.csv", path: "other.csv", content: "Title,Author\nDune,Frank Herbert" },
        ])).toThrow("does not look like a Goodreads CSV export");
    });
});
