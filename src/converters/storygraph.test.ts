import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {storyGraphConverter} from "@/converters/storygraph";
import {MediaType, Status} from "@/lib/mylists-schema";


describe("storyGraphConverter", () => {
    it("maps StoryGraph quarter-star ratings, statuses, valid ISBNs vs UIDs, favorites, and re-reads", () => {
        const csv = [
            "Title,Authors,ISBN/UID,Read Status,Read Count,Star Rating,Review,Tags",
            'Dune,Frank Herbert,9780441172719,read,2,4.75,"Incredible worldbuilding.","sci-fi, favorites"',
            "The Name of the Wind,Patrick Rothfuss,0756404746,currently-reading,1,,,fantasy",
            "Indie Story,Jane Doe,sg-uid-12345,to-read,2,,,short",
            'Dropped Book,Some Author,9780765350381,did-not-finish,2,2.25,"Stopped early.",fantasy',
        ].join("\n");

        const result = runConverter(storyGraphConverter, [
            { name: "storygraph.csv", path: "storygraph.csv", content: csv },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({ [MediaType.BOOKS]: 4 });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.BOOKS,
                mediaName: "Dune",
                isbn: "9780441172719",
                status: Status.COMPLETED,
                rating: 9.5,
                favorite: true,
                comment: "Incredible worldbuilding.",
                redo: 1,
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "The Name of the Wind",
                isbn: "0756404746",
                status: Status.IN_PROGRESS,
                redo: 1,
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "Indie Story",
                status: Status.PLANNED,
            },
            {
                mediaType: MediaType.BOOKS,
                mediaName: "Dropped Book",
                isbn: "9780765350381",
                status: Status.DROPPED,
                rating: 4.5,
                comment: "Stopped early.",
                redo: 2,
            },
        ]);
    });

    it("rejects non-StoryGraph CSV headers cleanly", () => {
        expect(() => runConverter(storyGraphConverter, [
            { name: "other.csv", path: "other.csv", content: "Title,Rating\nDune,5" },
        ])).toThrow("does not look like a StoryGraph CSV export");
    });
});
