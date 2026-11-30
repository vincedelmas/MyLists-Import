import {imdbConverter} from "@/converters/imdb";
import {letterboxdConverter} from "@/converters/letterboxd";
import type {ConversionIssue, ConversionResult, ConverterDefinition, InputFile} from "@/converters/types";
import {
    buildMyListsExportFiles,
    myListsImportItemSchema,
    type ImportMediaType,
    type MyListsImportItem,
} from "@/lib/mylists-schema";


// --- SINGLE SOURCE OF TRUTH: CONVERTER REGISTRY ---------------------------------------

export const CONVERTERS: readonly ConverterDefinition[] = [
    letterboxdConverter,
    imdbConverter,
];


export const runConverter = (converter: ConverterDefinition, inputFiles: InputFile[]): ConversionResult => {
    const raw = converter.convert(inputFiles);

    const validItems: MyListsImportItem[] = [];
    const issues: ConversionIssue[] = [...raw.issues];
    const countsByMediaType: Partial<Record<ImportMediaType, number>> = {};

    for (const candidate of raw.items) {
        const validated = myListsImportItemSchema.safeParse(candidate);
        if (!validated.success) {
            issues.push({
                file: converter.name,
                title: candidate.mediaName ?? undefined,
                severity: "error",
                reason: validated.error.issues.map(i => `${i.path.join(".") || "item"}: ${i.message}`).join("; "),
            });
            continue;
        }

        validItems.push(validated.data);
        countsByMediaType[validated.data.mediaType] = (countsByMediaType[validated.data.mediaType] ?? 0) + 1;
    }

    return {
        converterId: converter.id,
        converterName: converter.name,
        filesUsed: raw.filesUsed,
        items: validItems,
        issues,
        countsByMediaType,
        exportFiles: buildMyListsExportFiles(converter.id, validItems),
    };
};
