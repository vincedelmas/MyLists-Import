import {gunzipSync, unzipSync} from "fflate";
import type {InputFile} from "@/converters/types";


const decoder = new TextDecoder("utf-8");


const normalizeZipPath = (rawPath: string) => rawPath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");


const SEMANTIC_SUBDIRS = new Set([
    "likes",
    "deleted",
    "orphaned",
    "lists",
    "ratings",
    "watched",
    "watchlist",
    "history",
    "playback",
    "hidden",
    "comments",
]);


export const extractTextFilesFromZip = (bytes: Uint8Array): InputFile[] => {
    const unzipped = unzipSync(bytes);
    const entries = Object.entries(unzipped)
        .map(([rawPath, data]) => ({ path: normalizeZipPath(rawPath), data }))
        .filter(({ path, data }) => (
            path.length > 0
            && !path.endsWith("/")
            && !path.startsWith("__MACOSX/")
            && !path.split("/").some(seg => seg.startsWith("._"))
            && data.byteLength > 0
        ));

    if (entries.length === 0) return [];

    // If every file lives inside a single wrapper directory (e.g. letterboxd-user-2026/...), strip it,
    // unless that directory itself is a semantic subfolder like likes/ or ratings/.
    const firstSegments = new Set(entries.map(({ path }) => path.split("/")[0]));
    const onlySegment = firstSegments.size === 1 ? [...firstSegments][0] : "";
    const allNested = entries.every(({ path }) => path.includes("/"));
    const stripPrefix = onlySegment && allNested && !SEMANTIC_SUBDIRS.has(onlySegment.toLowerCase())
        ? `${onlySegment}/`
        : "";

    return entries.map(({ path, data }) => {
        const relativePath = stripPrefix ? path.slice(stripPrefix.length) : path;
        const name = relativePath.split("/").at(-1) ?? relativePath;
        return {
            name,
            path: relativePath.toLowerCase(),
            content: decoder.decode(data),
        };
    });
};


export const extractTextFileFromGzip = (bytes: Uint8Array, archiveName: string): InputFile => {
    const innerName = archiveName.replace(/\.gz$/i, "") || archiveName;
    const baseName = innerName.split(/[\\/]/).at(-1) ?? innerName;
    return {
        name: baseName,
        path: baseName.toLowerCase(),
        content: decoder.decode(gunzipSync(bytes)),
    };
};


export const readBrowserFiles = async (files: File[]): Promise<InputFile[]> => {
    const result: InputFile[] = [];

    for (const file of files) {
        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith(".zip") || file.type === "application/zip" || file.type === "application/x-zip-compressed") {
            const buffer = new Uint8Array(await file.arrayBuffer());
            result.push(...extractTextFilesFromZip(buffer));
        }
        else if (lowerName.endsWith(".gz") || file.type === "application/gzip" || file.type === "application/x-gzip") {
            const buffer = new Uint8Array(await file.arrayBuffer());
            result.push(extractTextFileFromGzip(buffer, file.name));
        }
        else {
            result.push({
                name: file.name,
                path: lowerName,
                content: await file.text(),
            });
        }
    }

    return result;
};
