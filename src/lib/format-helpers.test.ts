import {describe, expect, it} from "vitest";
import {
    extractYear,
    htmlToPlainText,
    mapGamePlatform,
    parseDurationMinutes,
    parseIsbn,
} from "@/lib/format-helpers";
import {GamesPlatformsEnum} from "@/lib/mylists-schema";


describe("format-helpers", () => {
    it("extractYear rejects negative BC years and extracts 4-digit calendar years cleanly", () => {
        expect(extractYear("-1200")).toBeUndefined();
        expect(extractYear("-800")).toBeUndefined();
        expect(extractYear("1965")).toBe("1965");
        expect(extractYear("2021-10-22")).toBe("2021");
        expect(extractYear("Oct 22, 2021")).toBe("2021");
    });

    it("htmlToPlainText converts HTML breaks/tags without eating <3 or math expressions", () => {
        expect(htmlToPlainText("Line 1<br/><br/>I <3 this &amp; 2 < 5 > 1 <i>nice</i>")).toBe(
            "Line 1\n\nI <3 this & 2 < 5 > 1 nice",
        );
    });

    it("parseIsbn unwraps Goodreads Excel formulas and validates ISBN-10/13", () => {
        expect(parseIsbn('="9780441172719"')).toBe("9780441172719");
        expect(parseIsbn('="054792822x"')).toBe("054792822X");
        expect(parseIsbn('=""')).toBeUndefined();
        expect(parseIsbn("sg-uid-12345")).toBeUndefined();
    });

    it("parseDurationMinutes handles HLTB/Yamtrack formats including hours, minutes, seconds, and HH:MM:SS", () => {
        expect(parseDurationMinutes("3h 00min", "minutes")).toBe(180);
        expect(parseDurationMinutes("22h 30m 15s", "hours")).toBe(1350);
        expect(parseDurationMinutes("65:30:00", "hours")).toBe(3930);
        expect(parseDurationMinutes("14.5", "hours")).toBe(870);
        expect(parseDurationMinutes("120", "minutes")).toBe(120);
        expect(parseDurationMinutes("0h 00min", "minutes")).toBeUndefined();
        expect(parseDurationMinutes("--", "hours")).toBeUndefined();
    });

    it("mapGamePlatform maps common platform aliases to canonical MyLists platforms", () => {
        expect(mapGamePlatform("PlayStation 5")).toBe(GamesPlatformsEnum.PLAYSTATION_5);
        expect(mapGamePlatform("Nintendo Switch")).toBe(GamesPlatformsEnum.NINTENDO_SWITCH);
        expect(mapGamePlatform("Xbox Series X|S")).toBe(GamesPlatformsEnum.XBOX_SERIES);
        expect(mapGamePlatform("Steam Deck")).toBe(GamesPlatformsEnum.PC);
        expect(mapGamePlatform("PC (Microsoft Windows)")).toBe(GamesPlatformsEnum.PC);
        expect(mapGamePlatform("Microsoft Windows Phone 8")).toBe(GamesPlatformsEnum.WINDOWS_PHONE);
    });
});
