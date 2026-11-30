import {describe, expect, it} from "vitest";
import {
    ApiProviderType,
    buildMyListsExportFiles,
    capComment,
    COMMENT_MAX_LENGTH,
    MediaType,
    MYLISTS_IMPORT_VERSION,
    myListsImportItemSchema,
    Status,
    type MyListsImportItem,
} from "@/lib/mylists-schema";


describe("myListsImportItemSchema", () => {
    it("accepts valid items across movies, auto-tv, games, books, and manga", () => {
        const items: MyListsImportItem[] = [
            { mediaType: MediaType.MOVIES, imdbId: "tt1160419", mediaName: "Dune", releaseDate: "2021", status: Status.COMPLETED, rating: 9 },
            { mediaType: "tv", imdbId: "tt0903747", mediaName: "Breaking Bad", releaseDate: "2008", status: Status.COMPLETED, rating: 10 },
            { mediaType: MediaType.GAMES, mediaName: "Hades", releaseDate: "2020", status: Status.COMPLETED, playtime: 600, platform: "PC" },
            { mediaType: MediaType.BOOKS, isbn: "978-0-441-17271-9", mediaName: "Dune", status: Status.PLANNED },
            { mediaType: MediaType.MANGA, externalApiSource: ApiProviderType.MANGA, externalApiId: "2", mediaName: "Berserk", status: Status.IN_PROGRESS, currentChapter: 100 },
        ];

        for (const item of items) {
            expect(myListsImportItemSchema.safeParse(item).success).toBe(true);
        }
    });

    it("rejects mismatched statuses, missing identifiers, and invalid achievement pairs", () => {
        expect(myListsImportItemSchema.safeParse({
            mediaType: MediaType.MOVIES,
            mediaName: "Dune",
            status: Status.IN_PROGRESS,
        }).success).toBe(false);

        expect(myListsImportItemSchema.safeParse({
            mediaType: MediaType.MOVIES,
            status: Status.COMPLETED,
        }).success).toBe(false);

        expect(myListsImportItemSchema.safeParse({
            mediaType: MediaType.GAMES,
            mediaName: "Hades",
            status: Status.COMPLETED,
            achievementsUnlocked: 12,
            achievementsTotal: 10,
        }).success).toBe(false);

        expect(myListsImportItemSchema.safeParse({
            mediaType: MediaType.SERIES,
            mediaName: "Breaking Bad",
            status: Status.COMPLETED,
            seasons: [
                { season: 1, redo: 0, rating: 9 },
                { season: 1, redo: 1, rating: 10 },
            ],
        }).success).toBe(false);
    });
});


describe("buildMyListsExportFiles", () => {
    const sampleItem = (i: number): MyListsImportItem => ({
        mediaType: MediaType.MOVIES,
        mediaName: `Movie ${i}`,
        releaseDate: "2024",
        status: Status.COMPLETED,
    });

    it("produces one v3 JSON file when under item and byte limits", () => {
        const files = buildMyListsExportFiles("Letterboxd", [sampleItem(1), sampleItem(2)], {
            exportedAt: "2026-11-30T12:00:00.000Z",
        });

        expect(files).toHaveLength(1);
        expect(files[0].filename).toBe("mylists-letterboxd.json");
        expect(files[0].itemCount).toBe(2);
        expect(JSON.parse(files[0].json)).toEqual({
            formatVersion: MYLISTS_IMPORT_VERSION,
            source: "letterboxd",
            exportedAt: "2026-11-30T12:00:00.000Z",
            items: [sampleItem(1), sampleItem(2)],
        });
    });

    it("splits output into numbered parts when exceeding maxItems or maxBytes", () => {
        const byCount = buildMyListsExportFiles("imdb", [sampleItem(1), sampleItem(2), sampleItem(3)], { maxItems: 2 });
        expect(byCount.map(f => [f.filename, f.itemCount])).toEqual([
            ["mylists-imdb-part-1.json", 2],
            ["mylists-imdb-part-2.json", 1],
        ]);

        const bigItems: MyListsImportItem[] = [1, 2, 3].map(i => ({
            ...sampleItem(i),
            comment: "x".repeat(400),
        }));
        const byBytes = buildMyListsExportFiles("letterboxd", bigItems, { maxBytes: 850 });
        expect(byBytes.length).toBeGreaterThan(1);
        for (const file of byBytes) {
            expect(file.byteSize).toBeLessThanOrEqual(850);
        }
        expect(byBytes.reduce((sum, f) => sum + f.itemCount, 0)).toBe(3);
    });

    it("caps comments at COMMENT_MAX_LENGTH", () => {
        expect(capComment("   ")).toEqual({ value: undefined, truncated: false });
        const long = "a".repeat(COMMENT_MAX_LENGTH + 20);
        const capped = capComment(long);
        expect(capped.truncated).toBe(true);
        expect(capped.value?.length).toBe(COMMENT_MAX_LENGTH);
    });
});
