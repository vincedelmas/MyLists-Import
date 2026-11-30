import {describe, expect, it} from "vitest";
import {parseCsvRecords} from "@/lib/csv";


describe("parseCsvRecords", () => {
    it("handles UTF-8 BOM, CRLF, quoted commas, escaped quotes, and multiline values", () => {
        const csv = `\uFEFFName,Year,Review\r\n"Dune, Part Two",2024,"Amazing ""epic""\r\nSecond line"\r\n`;
        const parsed = parseCsvRecords(csv);

        expect(parsed.headers).toEqual(["Name", "Year", "Review"]);
        expect(parsed.rows).toEqual([
            {
                rowNumber: 2,
                values: {
                    Name: "Dune, Part Two",
                    Year: "2024",
                    Review: 'Amazing "epic"\r\nSecond line',
                },
            },
        ]);
    });

    it("rejects unclosed quotes and mismatched column counts", () => {
        expect(() => parseCsvRecords('Name,Year\n"Unclosed,2024')).toThrow("unclosed quoted field");
        expect(() => parseCsvRecords("Name,Year\nDune,2021,Extra")).toThrow("row 2");
    });
});
