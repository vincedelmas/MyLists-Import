import {spawnSync} from "node:child_process";
import {existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from "node:fs";
import {basename, join, relative, resolve} from "node:path";
import {CONVERTERS, runConverter} from "@/converters/index";
import type {InputFile} from "@/converters/types";
import {myListsImportEnvelopeSchema} from "@/lib/mylists-schema";
import {extractTextFileFromGzip, extractTextFilesFromZip} from "@/lib/zip";


const printUsage = () => {
    console.log([
        "Usage:",
        "  bun run convert --list",
        "  bun run convert <converter-id> <file-or-dir...> [--out <dir>] [--summary-only] [--verify-mylists]",
        "",
        "Available converters:",
        ...CONVERTERS.map(c => `  - ${c.id.padEnd(14)} ${c.name} (${c.supportedMediaTypes.join(", ")})`),
    ].join("\n"));
};


const loadInputPath = (targetPath: string, rootDir?: string): InputFile[] => {
    const absPath = resolve(targetPath);
    const stat = statSync(absPath);

    if (stat.isDirectory()) {
        const entries = readdirSync(absPath).sort();
        const nested: InputFile[] = [];
        const baseRoot = rootDir ?? absPath;
        for (const entry of entries) {
            if (entry.startsWith(".")) continue;
            nested.push(...loadInputPath(join(absPath, entry), baseRoot));
        }
        return nested;
    }

    const name = basename(absPath);
    const lowerName = name.toLowerCase();
    const bytes = new Uint8Array(readFileSync(absPath));

    if (lowerName.endsWith(".zip")) {
        return extractTextFilesFromZip(bytes);
    }
    if (lowerName.endsWith(".gz")) {
        return [extractTextFileFromGzip(bytes, name)];
    }

    const relPath = rootDir ? relative(rootDir, absPath).replace(/\\/g, "/") : name;
    return [{
        name,
        path: relPath.toLowerCase(),
        content: new TextDecoder("utf-8").decode(bytes),
    }];
};


const verifyWithMyListsParser = (myListsDir: string, filename: string, json: string, expectedCount: number) => {
    const absMyListsDir = resolve(myListsDir);
    if (!existsSync(join(absMyListsDir, "src/lib/server/domain/imports/mylists.parser.ts"))) {
        throw new Error(`MyLists repo not found at ${absMyListsDir} (expected src/lib/server/domain/imports/mylists.parser.ts).`);
    }

    const script = [
        'import {parseMyListsJson} from "@/lib/server/domain/imports/mylists.parser";',
        "const chunks = [];",
        "for await (const chunk of Bun.stdin.stream()) chunks.push(chunk);",
        "const text = new TextDecoder().decode(Buffer.concat(chunks.map(c => Buffer.from(c))));",
        "const parsed = parseMyListsJson(text);",
        "const failed = parsed.items.filter(i => i.status === 'failed').map(i => ({ row: i.rowNumber, name: i.name, reason: i.statusReason }));",
        "console.log(JSON.stringify({ totalCount: parsed.totalCount, failedCount: parsed.failedCount, source: parsed.source, failed }));",
    ].join("\n");

    const proc = spawnSync("bun", ["-e", script], {
        cwd: absMyListsDir,
        input: json,
        encoding: "utf-8",
    });

    if (proc.status !== 0) {
        throw new Error(`MyLists parser failed on ${filename}:\n${proc.stderr || proc.stdout}`);
    }

    const report = JSON.parse(proc.stdout.trim()) as {
        totalCount: number;
        failedCount: number;
        source: string;
        failed: { row: number; name: string | null; reason: string | null }[];
    };

    if (report.failedCount > 0 || report.totalCount !== expectedCount) {
        throw new Error(
            `MyLists parser mismatch on ${filename}: totalCount=${report.totalCount} (expected ${expectedCount}), `
            + `failedCount=${report.failedCount}, details=${JSON.stringify(report.failed)}`,
        );
    }

    return report;
};


const args = process.argv.slice(2);
if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    printUsage();
    process.exit(0);
}
if (args.includes("--list")) {
    for (const c of CONVERTERS) {
        console.log(`${c.id}\t${c.name}\t[${c.supportedMediaTypes.join(", ")}]`);
    }
    process.exit(0);
}

let outDir: string | null = null;
let myListsDir = resolve(import.meta.dirname, "../../MyLists");
let summaryOnly = false;
let verifyMyLists = false;
const positional: string[] = [];

for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--out") {
        outDir = args[++i] ?? null;
        if (!outDir) throw new Error("--out requires a directory path.");
    }
    else if (arg === "--mylists-dir") {
        const next = args[++i];
        if (!next) throw new Error("--mylists-dir requires a directory path.");
        myListsDir = next;
    }
    else if (arg === "--summary-only") {
        summaryOnly = true;
    }
    else if (arg === "--verify-mylists") {
        verifyMyLists = true;
    }
    else {
        positional.push(arg);
    }
}

const [converterId, ...inputPaths] = positional;
if (!converterId || inputPaths.length === 0) {
    printUsage();
    process.exit(1);
}

const converter = CONVERTERS.find(c => c.id === converterId);
if (!converter) {
    console.error(`Unknown converter "${converterId}". Available: ${CONVERTERS.map(c => c.id).join(", ")}`);
    process.exit(1);
}

const inputFiles = inputPaths.flatMap(p => loadInputPath(p));
const result = runConverter(converter, inputFiles);

for (const file of result.exportFiles) {
    const validated = myListsImportEnvelopeSchema.safeParse(JSON.parse(file.json));
    if (!validated.success) {
        console.error(`Envelope validation failed for ${file.filename}:`, validated.error.issues);
        process.exit(1);
    }
}

console.error(`Converter: ${result.converterName} (${result.converterId})`);
console.error(`Files used: ${result.filesUsed.join(", ")}`);
console.error(`Items: ${result.items.length} (${JSON.stringify(result.countsByMediaType)})`);
console.error(`Issues: ${result.issues.length}`);
for (const issue of result.issues) {
    const loc = issue.row ? `${issue.file}:${issue.row}` : issue.file;
    const title = issue.title ? ` [${issue.title}]` : "";
    console.error(`  - (${issue.severity}) ${loc}${title}: ${issue.reason}`);
}

if (verifyMyLists) {
    for (const file of result.exportFiles) {
        const report = verifyWithMyListsParser(myListsDir, file.filename, file.json, file.itemCount);
        console.error(`MyLists parser check OK: ${file.filename} -> ${report.totalCount} queued, 0 failed (source=${report.source})`);
    }
}

if (outDir) {
    mkdirSync(outDir, { recursive: true });
    for (const file of result.exportFiles) {
        const dest = join(outDir, file.filename);
        writeFileSync(dest, file.json, "utf-8");
        console.error(`Wrote ${dest} (${file.itemCount} items, ${file.byteSize} bytes)`);
    }
}
else if (!summaryOnly) {
    for (const file of result.exportFiles) {
        if (result.exportFiles.length > 1) {
            console.log(`// --- ${file.filename} (${file.itemCount} items) ---`);
        }
        console.log(file.json);
    }
}
