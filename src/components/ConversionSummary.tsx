import {useMemo, useState} from "react";
import {IssuesTable} from "@/components/IssuesTable";
import type {ConversionResult} from "@/converters/types";
import {downloadJsonFile, formatBytes} from "@/lib/download";
import {type ImportMediaType, MEDIA_TYPE_META, MYLISTS_IMPORTS_URL} from "@/lib/mylists-schema";
import {CheckCircle2, Download, ExternalLink, Heart, RotateCcw, Search, Star} from "lucide-react";


const PREVIEW_PAGE_SIZE = 15;


interface ConversionSummaryProps {
    result: ConversionResult;
    onReset: () => void;
}


export function ConversionSummary({ result, onReset }: ConversionSummaryProps) {
    const [page, setPage] = useState(1);
    const [query, setQuery] = useState("");
    const [typeFilter, setTypeFilter] = useState<ImportMediaType | "all">("all");

    const presentTypes = Object.keys(result.countsByMediaType) as ImportMediaType[];

    const filteredItems = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return result.items.filter((item) => {
            if (typeFilter !== "all" && item.mediaType !== typeFilter) return false;
            if (!needle) return true;
            return (
                item.mediaName?.toLowerCase().includes(needle)
                || ("imdbId" in item && item.imdbId?.toLowerCase().includes(needle))
                || item.status.toLowerCase().includes(needle)
            );
        });
    }, [result.items, query, typeFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredItems.length / PREVIEW_PAGE_SIZE));

    const currentPage = Math.min(page, totalPages);
    const visibleItems = filteredItems.slice((currentPage - 1) * PREVIEW_PAGE_SIZE, currentPage * PREVIEW_PAGE_SIZE);

    return (
        <div className="flex flex-col gap-5">
            {/* Result banner + download actions */}
            <div className="rounded-xl border border-brand/40 bg-brand/6 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 text-base font-semibold">
                            <CheckCircle2 className="size-5 text-brand"/>
                            Ready to import — {result.items.length.toLocaleString()} item{result.items.length === 1 ? "" : "s"}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Parsed from {result.filesUsed.join(", ")}
                            {result.exportFiles.length > 1
                                ? ` · Automatically split into ${result.exportFiles.length} files to stay within MyLists's 5,000-item / 5 MB limit.`
                                : ""}
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={onReset}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5
                        text-xs font-medium text-muted-foreground transition hover:text-foreground"
                    >
                        <RotateCcw className="size-3.5"/>
                        Convert another file
                    </button>
                </div>

                {/* Media type breakdown */}
                <div className="mt-4 flex flex-wrap gap-2">
                    {presentTypes.map((type) => {
                        const meta = MEDIA_TYPE_META[type];
                        return (
                            <span
                                key={type}
                                className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
                            >
                                <span className="size-2 rounded-full" style={{ backgroundColor: meta.colorVar }}/>
                                {meta.label}
                                <span className="tabular-nums text-muted-foreground">
                                    {result.countsByMediaType[type]?.toLocaleString()}
                                </span>
                            </span>
                        );
                    })}
                </div>

                {/* Download button(s) + link to MyLists */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    {result.exportFiles.map((file) => (
                        <button
                            key={file.filename}
                            type="button"
                            onClick={() => downloadJsonFile(file)}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-xs transition hover:opacity-90"
                        >
                            <Download className="size-4"/>
                            Download {file.filename}
                            <span className="text-xs opacity-80">
                                ({file.itemCount.toLocaleString()} · {formatBytes(file.byteSize)})
                            </span>
                        </button>
                    ))}

                    <a
                        href={MYLISTS_IMPORTS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium transition hover:border-brand/60 hover:text-primary"
                    >
                        Upload on MyLists
                        <ExternalLink className="size-4"/>
                    </a>
                </div>
            </div>

            <IssuesTable issues={result.issues}/>

            {/* Converted items preview */}
            {result.items.length > 0 && (
                <div className="rounded-xl border border-border bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                        <h3 className="text-sm font-semibold">
                            Preview ({filteredItems.length.toLocaleString()})
                        </h3>
                        <div className="flex flex-wrap items-center gap-2">
                            {presentTypes.length > 1 && (
                                <div className="flex flex-wrap gap-1">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTypeFilter("all");
                                            setPage(1);
                                        }}
                                        className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                            typeFilter === "all"
                                                ? "bg-primary text-primary-foreground"
                                                : "bg-secondary text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        All
                                    </button>
                                    {presentTypes.map(type => (
                                        <button
                                            key={type}
                                            type="button"
                                            onClick={() => {
                                                setTypeFilter(type);
                                                setPage(1);
                                            }}
                                            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                                typeFilter === type
                                                    ? "bg-primary text-primary-foreground"
                                                    : "bg-secondary text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            {MEDIA_TYPE_META[type].label}
                                        </button>
                                    ))}
                                </div>
                            )}

                            <div className="relative">
                                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"/>
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(ev) => {
                                        setQuery(ev.target.value);
                                        setPage(1);
                                    }}
                                    placeholder="Filter items…"
                                    className="h-8 w-44 rounded-lg border border-border bg-background pr-2.5 pl-8 text-xs focus:border-brand focus:outline-none"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-muted/50 text-muted-foreground">
                            <tr>
                                <th className="px-4 py-2 font-medium">Title</th>
                                <th className="px-4 py-2 font-medium">Year</th>
                                <th className="px-4 py-2 font-medium">Type</th>
                                <th className="px-4 py-2 font-medium">Status</th>
                                <th className="px-4 py-2 font-medium">Rating</th>
                                <th className="px-4 py-2 font-medium">Details</th>
                            </tr>
                            </thead>
                            <tbody className="divide-y divide-border/70">
                            {visibleItems.map((item, idx) => {
                                const meta = MEDIA_TYPE_META[item.mediaType];
                                const extras: string[] = [];
                                if ("imdbId" in item && item.imdbId) extras.push(item.imdbId);
                                if ("redo" in item && item.redo) extras.push(`${item.redo}× rewatch`);
                                if (item.comment) extras.push("review");

                                return (
                                    <tr key={`${item.mediaType}-${item.mediaName ?? idx}-${item.releaseDate ?? ""}-${idx}`}>
                                        <td className="px-4 py-2 font-medium">
                                                <span className="inline-flex items-center gap-1.5">
                                                    {item.mediaName ?? "-"}
                                                    {item.favorite && <Heart className="size-3 fill-favorite text-favorite"/>}
                                                </span>
                                        </td>
                                        <td className="px-4 py-2 tabular-nums text-muted-foreground">
                                            {item.releaseDate ?? "-"}
                                        </td>
                                        <td className="px-4 py-2">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <span className="size-1.5 rounded-full" style={{ backgroundColor: meta.colorVar }}/>
                                                    {meta.label}
                                                </span>
                                        </td>
                                        <td className="px-4 py-2">{item.status}</td>
                                        <td className="px-4 py-2 tabular-nums">
                                            {item.rating != null ? (
                                                <span className="inline-flex items-center gap-1">
                                                        <Star className="size-3 fill-rating text-rating"/>
                                                    {item.rating}/10
                                                    </span>
                                            ) : (
                                                <span className="text-muted-foreground">-</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-2 font-mono text-[11px] text-muted-foreground">
                                            {extras.length > 0 ? extras.join(" · ") : "-"}
                                        </td>
                                    </tr>
                                );
                            })}
                            {visibleItems.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                                        No items match your filter.
                                    </td>
                                </tr>
                            )}
                            </tbody>
                        </table>
                    </div>

                    {totalPages > 1 && (
                        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                            <span>Page {currentPage} of {totalPages}</span>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={currentPage <= 1}
                                    onClick={() => setPage(p => Math.max(1, p - 1))}
                                    className="cursor-pointer rounded-md border border-border px-2.5 py-1 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Previous
                                </button>
                                <button
                                    type="button"
                                    disabled={currentPage >= totalPages}
                                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                    className="cursor-pointer rounded-md border border-border px-2.5 py-1 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
