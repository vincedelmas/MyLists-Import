import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {steamConverter} from "@/converters/steam";
import {GamesPlatformsEnum, MediaType, Status} from "@/lib/mylists-schema";


describe("steamConverter", () => {
    it("parses Steam GetOwnedGames JSON with steamAppId, playtime, and achievements", () => {
        const json = JSON.stringify({
            response: {
                games: [
                    { appid: 1145360, name: "Hades", playtime_forever: 4320, achievements_unlocked: 49, achievements_total: 49 },
                    { appid: 1245620, name: "ELDEN RING", playtime_forever: 7800, achievements_unlocked: 30, achievements_total: 42 },
                    { appid: 367520, name: "Hollow Knight", playtime_forever: 0 },
                ],
            },
        });

        const result = runConverter(steamConverter, [
            { name: "owned_games.json", path: "owned_games.json", content: json },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({ [MediaType.GAMES]: 3 });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.GAMES,
                mediaName: "Hades",
                steamAppId: "1145360",
                platform: GamesPlatformsEnum.PC,
                status: Status.COMPLETED,
                playtime: 4320,
                achievementsUnlocked: 49,
                achievementsTotal: 49,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "ELDEN RING",
                steamAppId: "1245620",
                platform: GamesPlatformsEnum.PC,
                status: Status.IN_PROGRESS,
                playtime: 7800,
                achievementsUnlocked: 30,
                achievementsTotal: 42,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Hollow Knight",
                steamAppId: "367520",
                platform: GamesPlatformsEnum.PC,
                status: Status.PLANNED,
            },
        ]);
    });

    it("parses Steam CSV exports as well", () => {
        const csv = [
            "appid,name,playtime_forever",
            "413150,Stardew Valley,1850",
            "367520,Hollow Knight,0",
        ].join("\n");

        const result = runConverter(steamConverter, [
            { name: "steam.csv", path: "steam.csv", content: csv },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.items).toEqual([
            {
                mediaType: MediaType.GAMES,
                mediaName: "Stardew Valley",
                steamAppId: "413150",
                platform: GamesPlatformsEnum.PC,
                status: Status.IN_PROGRESS,
                playtime: 1850,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Hollow Knight",
                steamAppId: "367520",
                platform: GamesPlatformsEnum.PC,
                status: Status.PLANNED,
            },
        ]);
    });
});
