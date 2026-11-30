import {readdirSync, readFileSync, statSync} from "node:fs";
import {basename, join, relative, resolve} from "node:path";
import {describe, expect, it} from "vitest";
import {CONVERTERS, runConverter} from "@/converters/index";
import type {InputFile} from "@/converters/types";
import {myListsImportEnvelopeSchema} from "@/lib/mylists-schema";


const FIXTURES_DIR = resolve(import.meta.dirname, "../../fixtures");


const loadFixtureDir = (dir: string, rootDir = dir): InputFile[] => {
    const out: InputFile[] = [];
    for (const entry of readdirSync(dir).sort()) {
        if (entry.startsWith(".")) continue;
        const abs = join(dir, entry);
        if (statSync(abs).isDirectory()) {
            out.push(...loadFixtureDir(abs, rootDir));
        }
        else {
            const rel = relative(rootDir, abs).replace(/\\/g, "/");
            out.push({
                name: basename(abs),
                path: rel.toLowerCase(),
                content: readFileSync(abs, "utf-8"),
            });
        }
    }
    return out;
};


describe("converter fixture suite", () => {
    for (const converter of CONVERTERS) {
        it(`converts fixtures/${converter.id} into valid MyLists JSON v3 envelopes with zero schema errors`, () => {
            const fixtureFiles = loadFixtureDir(join(FIXTURES_DIR, converter.id));
            expect(fixtureFiles.length).toBeGreaterThan(0);

            const result = runConverter(converter, fixtureFiles);
            expect(result.items.length).toBeGreaterThan(0);
            expect(result.exportFiles.length).toBeGreaterThan(0);
            expect(result.issues.filter(i => i.severity === "error")).toEqual([]);

            for (const file of result.exportFiles) {
                const parsed = myListsImportEnvelopeSchema.safeParse(JSON.parse(file.json));
                expect(parsed.success).toBe(true);
            }
        });
    }
});
