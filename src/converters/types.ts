import type {ImportMediaType, MyListsExportFile, MyListsImportItem} from "@/lib/mylists-schema";


export interface InputFile {
    name: string;
    path: string;
    content: string;
}


export interface ConversionIssue {
    file: string;
    row?: number;
    title?: string;
    reason: string;
    severity: "skipped" | "warning" | "error";
}


export interface RawConversionOutput {
    filesUsed: string[];
    items: MyListsImportItem[];
    issues: ConversionIssue[];
}


export interface ConversionResult {
    converterId: string;
    converterName: string;
    filesUsed: string[];
    items: MyListsImportItem[];
    issues: ConversionIssue[];
    exportFiles: MyListsExportFile[];
    countsByMediaType: Partial<Record<ImportMediaType, number>>;
}


export interface ConverterDefinition {
    id: string;
    name: string;
    tagline: string;
    accept: string;
    multiple: boolean;
    fileHint: string;
    exportUrl?: string;
    exportLinkLabel?: string;
    supportedMediaTypes: readonly ImportMediaType[];
    instructions: readonly string[];
    notes: readonly string[];
    convert: (files: InputFile[]) => RawConversionOutput;
}
