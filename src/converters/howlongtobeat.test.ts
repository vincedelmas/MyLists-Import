import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {howLongToBeatConverter} from "@/converters/howlongtobeat";
import {GamesPlatformsEnum, MediaType, Status} from "@/lib/mylists-schema";


describe("howLongToBeatConverter", () => {
    it("parses HLTB list flags, durations (h/m, HH:MM:SS, decimal hours), platforms, and scores", () => {
        const csv = [
            "Title,Platform,Playing,Backlog,Completed,Retired,Main Story,Main + Extras,Completionist,Review Score,Review Notes",
            'Hades,PC,,,1,,22h 30m,48h 15m,92h 0m,95%,"Incredible combat."',
            "ELDEN RING,PlayStation 5,1,,,,,65:30:00,,90,Still exploring.",
            "Hollow Knight,Nintendo Switch,,1,,,,,,,",
            "Cyberpunk 2077,Xbox Series X|S,,,,1,14.5,,,6,Stopped in Act 2.",
        ].join("\n");

        const result = runConverter(howLongToBeatConverter, [
            { name: "hltb.csv", path: "hltb.csv", content: csv },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({ [MediaType.GAMES]: 4 });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.GAMES,
                mediaName: "Hades",
                platform: GamesPlatformsEnum.PC,
                status: Status.COMPLETED,
                rating: 9.5,
                playtime: 5520,
                comment: "Incredible combat.",
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "ELDEN RING",
                platform: GamesPlatformsEnum.PLAYSTATION_5,
                status: Status.IN_PROGRESS,
                rating: 9,
                playtime: 3930,
                comment: "Still exploring.",
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Hollow Knight",
                platform: GamesPlatformsEnum.NINTENDO_SWITCH,
                status: Status.PLANNED,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Cyberpunk 2077",
                platform: GamesPlatformsEnum.XBOX_SERIES,
                status: Status.DROPPED,
                rating: 6,
                playtime: 870,
                comment: "Stopped in Act 2.",
            },
        ]);
    });

    it("parses official 33-column HLTB exports where Review holds the numeric score and Progress holds HH:MM:SS", () => {
        const csv = [
            '"Title","Platform","Playing","Backlog","Replay","Completed","Retired","Retired Notes","Playthrough","Progress","Main Story","General Notes","Review","Review Notes"',
            '"Resident Evil 7: Biohazard","PC","","","","X","","","First-Play","3:00:00","3:00:00","Great atmosphere.","70",""',
        ].join("\n");

        const result = runConverter(howLongToBeatConverter, [
            { name: "hltb_official.csv", path: "hltb_official.csv", content: csv },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.GAMES,
                mediaName: "Resident Evil 7: Biohazard",
                platform: GamesPlatformsEnum.PC,
                status: Status.COMPLETED,
                rating: 7,
                playtime: 180,
                comment: "Great atmosphere.",
            },
        ]);
    });

    it("uses the official Review scale for low scores and checks Replay independently of Completed", () => {
        const content = "Title,Platform,Completed,Replay,Review\nHades,PC,,X,10\nCeleste,PC,X,,5";
        const result = runConverter(howLongToBeatConverter, [{ name: "export.csv", path: "export.csv", content }]);

        expect(result.issues).toEqual([]);
        expect(result.items).toMatchObject([
            { mediaName: "Hades", status: Status.COMPLETED, rating: 1 },
            { mediaName: "Celeste", status: Status.COMPLETED, rating: 0.5 },
        ]);
    });
});
