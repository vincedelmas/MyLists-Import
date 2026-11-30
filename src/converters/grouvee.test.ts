import {describe, expect, it} from "vitest";
import {runConverter} from "@/converters/index";
import {grouveeConverter} from "@/converters/grouvee";
import {GamesPlatformsEnum, MediaType, Status} from "@/lib/mylists-schema";


describe("grouveeConverter", () => {
    it("parses Grouvee JSON-encoded shelves & platforms, ratings, release years, and favorites", () => {
        const csv = [
            "id,name,shelves,platforms,rating,review,release_date",
            '1,Hades,"[{""name"":""Played""},{""name"":""Favorites""}]","[{""name"":""PC""}]",5,"Best roguelike.",2020-09-17',
            '2,ELDEN RING,"[{""name"":""Playing""}]","[{""name"":""PlayStation 5""}]",4.5,,2022-02-25',
            '3,Hollow Knight,"[{""name"":""Backlog""}]","[{""name"":""Nintendo Switch""}]",0,,2017-02-24',
            '4,Cyberpunk 2077,"Dropped","Xbox Series X|S",2.5,"Later",2020-12-10',
        ].join("\n");

        const result = runConverter(grouveeConverter, [
            { name: "grouvee.csv", path: "grouvee.csv", content: csv },
        ]);

        expect(result.issues).toEqual([]);
        expect(result.countsByMediaType).toEqual({ [MediaType.GAMES]: 4 });
        expect(result.items).toEqual([
            {
                mediaType: MediaType.GAMES,
                mediaName: "Hades",
                releaseDate: "2020",
                platform: GamesPlatformsEnum.PC,
                status: Status.COMPLETED,
                rating: 10,
                favorite: true,
                comment: "Best roguelike.",
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "ELDEN RING",
                releaseDate: "2022",
                platform: GamesPlatformsEnum.PLAYSTATION_5,
                status: Status.IN_PROGRESS,
                rating: 9,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Hollow Knight",
                releaseDate: "2017",
                platform: GamesPlatformsEnum.NINTENDO_SWITCH,
                status: Status.PLANNED,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Cyberpunk 2077",
                releaseDate: "2020",
                platform: GamesPlatformsEnum.XBOX_SERIES,
                status: Status.DROPPED,
                rating: 5,
                comment: "Later",
            },
        ]);
    });
});
