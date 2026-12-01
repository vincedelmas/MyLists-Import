import {useEffect, useMemo, useRef, useState} from "react";
import {IssuesTable} from "@/components/IssuesTable";
import type {ConversionResult} from "@/converters/types";
import {downloadJsonFile, formatBytes} from "@/lib/download";
import {startMyListsHandoff, type HandoffState} from "@/lib/mylists-handoff";
import {
    ApiProviderType,
    type ImportMediaType,
    MEDIA_TYPE_META,
    MediaType,
    Status,
    type MyListsExportFile,
    type MyListsImportItem,
} from "@/lib/mylists-schema";
import {
    AlertCircle,
    Check,
    CheckCircle2,
    Code2,
    Copy,
    Download,
    Heart,
    Loader2,
    MessageSquareText,
    RotateCcw,
    Search,
    Send,
    Star,
    Table2,
} from "lucide-react";


const PREVIEW_PAGE_SIZE = 15;
const JSON_PREVIEW_CHAR_LIMIT = 120_000;


const PROVIDER_LABEL: Record<ApiProviderType, string> = {
    [ApiProviderType.TMDB]: "TMDB",
    [ApiProviderType.IGDB]: "IGDB",
    [ApiProviderType.BOOKS]: "Books",
    [ApiProviderType.MANGA]: "MAL",
};


const statusBadgeClass = (status: Status): string => {
    switch (status) {
        case Status.COMPLETED:
            return "border-brand/35 bg-brand/14 text-brand-text";
        case Status.IN_PROGRESS:
        case Status.MULTIPLAYER:
        case Status.ENDLESS:
        case Status.RANDOM:
            return "border-info/35 bg-info/14 text-info";
        case Status.ON_HOLD:
            return "border-warning/35 bg-warning/14 text-warning";
        case Status.DROPPED:
            return "border-destructive/35 bg-destructive/14 text-destructive";
        default:
            return "border-border-strong/70 bg-secondary text-foreground/85";
    }
};


const formatPlaytime = (minutes: number): string => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
};


const buildItemBadges = (item: MyListsImportItem): { label: string; title?: string }[] => {
    const badges: { label: string; title?: string }[] = [];

    if (item.externalApiSource && item.externalApiId) {
        badges.push({ label: `${PROVIDER_LABEL[item.externalApiSource]} #${item.externalApiId}` });
    }
    if ("imdbId" in item && item.imdbId) {
        badges.push({ label: item.imdbId });
    }
    if ("isbn" in item && item.isbn) {
        badges.push({ label: `ISBN ${item.isbn}` });
    }
    if ("steamAppId" in item && item.steamAppId) {
        badges.push({ label: `Steam #${item.steamAppId}` });
    }
    if ("platform" in item && item.platform) {
        badges.push({ label: item.platform });
    }
    if ("playtime" in item && item.playtime) {
        badges.push({ label: formatPlaytime(item.playtime) });
    }
    if ("achievementsUnlocked" in item && item.achievementsUnlocked != null && item.achievementsTotal != null) {
        badges.push({ label: `${item.achievementsUnlocked}/${item.achievementsTotal} ach.` });
    }
    if ("firstWatchProgress" in item && item.firstWatchProgress) {
        badges.push({ label: `${item.firstWatchProgress} eps` });
    }
    if ("seasons" in item && item.seasons && item.seasons.length > 0) {
        const detail = item.seasons
            .map(s => `S${s.season}${s.rating != null ? ` (${s.rating}/10)` : ""}${s.redo > 0 ? ` ×${s.redo + 1}` : ""}`)
            .join(", ");
        badges.push({
            label: `${item.seasons.length} season${item.seasons.length === 1 ? "" : "s"}`,
            title: detail,
        });
    }
    if ("currentChapter" in item && item.currentChapter) {
        badges.push({ label: `Ch. ${item.currentChapter}` });
    }
    if ("actualPage" in item && item.actualPage) {
        badges.push({ label: `p. ${item.actualPage}` });
    }
    if ("redo" in item && item.redo) {
        const verb = item.mediaType === MediaType.BOOKS || item.mediaType === MediaType.MANGA ? "re-read" : "rewatch";
        badges.push({ label: `${item.redo}× ${verb}` });
    }

    return badges;
};


const matchesQuery = (item: MyListsImportItem, needle: string): boolean => {
    if (item.mediaName?.toLowerCase().includes(needle)) return true;
    if (item.status.toLowerCase().includes(needle)) return true;
    if (item.externalApiId?.toLowerCase().includes(needle)) return true;
    if (item.comment?.toLowerCase().includes(needle)) return true;
    if ("imdbId" in item && item.imdbId?.toLowerCase().includes(needle)) return true;
    if ("isbn" in item && item.isbn?.toLowerCase().includes(needle)) return true;
    if ("steamAppId" in item && item.steamAppId?.toLowerCase().includes(needle)) return true;
    if ("platform" in item && item.platform?.toLowerCase().includes(needle)) return true;
    return false;
};


interface ConversionSummaryProps {
    result: ConversionResult;
    onReset: () => void;
}


export function ConversionSummary({ result, onReset }: ConversionSummaryProps) {
    const [page, setPage] = useState(1);
    const [query, setQuery] = useState("");
    const [typeFilter, setTypeFilter] = useState<ImportMediaType | "all">("all");
    const [viewMode, setViewMode] = useState<"table" | "json">("table");
    const [jsonPartIdx, setJsonPartIdx] = useState(0);
    const [copied, setCopied] = useState(false);
    const [handoff, setHandoff] = useState<HandoffState>({ status: "idle" });
    const cancelHandoffRef = useRef<(() => void) | null>(null);

    useEffect(() => () => {
        cancelHandoffRef.current?.();
    }, []);

    const handleSendToMyLists = (file: MyListsExportFile) => {
        cancelHandoffRef.current?.();
        cancelHandoffRef.current = startMyListsHandoff(file, setHandoff, {
            envBaseUrl: import.meta.env.VITE_MYLISTS_URL,
        });
    };

    const presentTypes = Object.keys(result.countsByMediaType) as ImportMediaType[];

    const filteredItems = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return result.items.filter((item) => {
            if (typeFilter !== "all" && item.mediaType !== typeFilter) return false;
            if (!needle) return true;
            return matchesQuery(item, needle);
        });
    }, [result.items, query, typeFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredItems.length / PREVIEW_PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const visibleItems = filteredItems.slice((currentPage - 1) * PREVIEW_PAGE_SIZE, currentPage * PREVIEW_PAGE_SIZE);

    const activeJsonFile = result.exportFiles[Math.min(jsonPartIdx, Math.max(0, result.exportFiles.length - 1))];
    const jsonPreviewTruncated = Boolean(activeJsonFile && activeJsonFile.json.length > JSON_PREVIEW_CHAR_LIMIT);
    const jsonPreviewText = activeJsonFile
        ? (jsonPreviewTruncated
            ? `${activeJsonFile.json.slice(0, JSON_PREVIEW_CHAR_LIMIT)}\n\n// … preview truncated (${formatBytes(activeJsonFile.byteSize)} total). Use Copy JSON or Download for the complete file.`
            : activeJsonFile.json)
        : "";

    const handleCopyJson = async () => {
        if (!activeJsonFile) return;
        try {
            await navigator.clipboard.writeText(activeJsonFile.json);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        }
        catch {
            // Clipboard API may be unavailable outside secure contexts.
        }
    };

    const handleDownloadAll = () => {
        for (const file of result.exportFiles) {
            downloadJsonFile(file);
        }
    };

    return (
        <div className="flex flex-col gap-5">
            {/* Result banner + download actions */}
            <div className="rounded-xl border border-brand/40 bg-brand/9 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 text-base font-semibold text-foreground">
                            <CheckCircle2 className="size-5 text-brand-text"/>
                            Ready to import — {result.items.length.toLocaleString()} item{result.items.length === 1 ? "" : "s"}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Parsed from {result.filesUsed.join(", ")}
                            {result.exportFiles.length > 1
                                ? ` · Split into ${result.exportFiles.length} files to stay within MyLists's 5,000-item / 5 MB limit.`
                                : ""}
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={onReset}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 py-1.5 text-xs font-medium text-foreground/85 transition hover:border-brand/50 hover:bg-card-hover hover:text-foreground"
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
                                className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground"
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

                {/* Primary handoff + download actions */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    {result.exportFiles.length === 1 ? (
                        <>
                            <button
                                type="button"
                                onClick={() => handleSendToMyLists(result.exportFiles[0])}
                                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm shadow-brand/20 transition hover:brightness-105"
                            >
                                {handoff.status === "waiting" ? (
                                    <Loader2 className="size-4 animate-spin"/>
                                ) : handoff.status === "sent" ? (
                                    <Check className="size-4 stroke-[2.5]"/>
                                ) : (
                                    <Send className="size-4"/>
                                )}
                                {handoff.status === "waiting"
                                    ? "Waiting for MyLists…"
                                    : handoff.status === "sent"
                                        ? "Sent to MyLists"
                                        : "Send to MyLists"}
                            </button>

                            <button
                                type="button"
                                onClick={() => downloadJsonFile(result.exportFiles[0])}
                                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border-strong/80 bg-card px-4 py-2 text-sm font-medium text-foreground transition hover:border-brand/60 hover:bg-card-hover hover:text-brand-text"
                            >
                                <Download className="size-4"/>
                                Download {result.exportFiles[0].filename}
                                <span className="text-xs text-muted-foreground">
                                    ({result.exportFiles[0].itemCount.toLocaleString()} · {formatBytes(result.exportFiles[0].byteSize)})
                                </span>
                            </button>
                        </>
                    ) : (
                        <>
                            <button
                                type="button"
                                onClick={handleDownloadAll}
                                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm shadow-brand/20 transition hover:brightness-105"
                            >
                                <Download className="size-4"/>
                                Download all ({result.exportFiles.length} files)
                            </button>

                            {result.exportFiles.map((file, idx) => {
                                const isWaitingThis = handoff.status === "waiting" && handoff.filename === file.filename;
                                const isSentThis = handoff.status === "sent" && handoff.filename === file.filename;
                                return (
                                    <div
                                        key={file.filename}
                                        className="inline-flex items-center overflow-hidden rounded-lg border border-border-strong/80 bg-card"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => handleSendToMyLists(file)}
                                            className="inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs font-medium text-brand-text transition hover:bg-brand/12"
                                        >
                                            {isWaitingThis ? (
                                                <Loader2 className="size-3.5 animate-spin"/>
                                            ) : isSentThis ? (
                                                <Check className="size-3.5"/>
                                            ) : (
                                                <Send className="size-3.5"/>
                                            )}
                                            Send Part {idx + 1}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => downloadJsonFile(file)}
                                            title={`Download ${file.filename}`}
                                            className="inline-flex cursor-pointer items-center gap-1.5 border-l border-border px-3 py-2 text-xs font-medium text-foreground transition hover:bg-card-hover"
                                        >
                                            <Download className="size-3.5"/>
                                            <span className="tabular-nums text-muted-foreground">
                                                {file.itemCount.toLocaleString()} · {formatBytes(file.byteSize)}
                                            </span>
                                        </button>
                                    </div>
                                );
                            })}
                        </>
                    )}
                </div>

                {handoff.status !== "idle" && (
                    <div
                        className={`mt-3.5 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                            handoff.status === "sent"
                                ? "border-brand/40 bg-brand/12 text-brand-text"
                                : handoff.status === "waiting"
                                    ? "border-info/35 bg-info/12 text-info"
                                    : "border-warning/40 bg-warning/12 text-warning"
                        }`}
                    >
                        {handoff.status === "sent" ? (
                            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0"/>
                        ) : handoff.status === "waiting" ? (
                            <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin"/>
                        ) : (
                            <AlertCircle className="mt-0.5 size-3.5 shrink-0"/>
                        )}
                        <span>
                            {handoff.status === "waiting" && !handoff.slow && (
                                <>Opening MyLists to load <span className="font-mono">{handoff.filename}</span> directly into the import dropzone…</>
                            )}
                            {handoff.status === "waiting" && handoff.slow && (
                                <>Still waiting for MyLists — make sure you&apos;re signed in and no other import is running, or download <span className="font-mono">{handoff.filename}</span> manually.</>
                            )}
                            {handoff.status === "sent" && (
                                <>Loaded <span className="font-mono">{handoff.filename}</span> directly into MyLists! Switch to the MyLists tab and click Start Import.</>
                            )}
                            {handoff.status === "blocked" && (
                                <>Popup blocked by your browser — allow popups for this site or download <span className="font-mono">{handoff.filename}</span> and drop it in MyLists manually.</>
                            )}
                            {handoff.status === "closed" && (
                                <>MyLists tab was closed before <span className="font-mono">{handoff.filename}</span> was received. Click Send again or download the JSON file instead.</>
                            )}
                            {handoff.status === "timeout" && (
                                <>Timed out waiting for MyLists. Ensure you&apos;re signed in on Settings → Imports with no active import, or download <span className="font-mono">{handoff.filename}</span> manually.</>
                            )}
                        </span>
                    </div>
                )}
            </div>

            <IssuesTable issues={result.issues}/>

            {/* Converted items preview (Table / JSON) */}
            {result.items.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-border bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                        <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                            <button
                                type="button"
                                onClick={() => setViewMode("table")}
                                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition ${
                                    viewMode === "table"
                                        ? "bg-primary font-semibold text-primary-foreground"
                                        : "font-medium text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <Table2 className="size-3.5"/>
                                Table ({filteredItems.length.toLocaleString()})
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("json")}
                                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition ${
                                    viewMode === "json"
                                        ? "bg-primary font-semibold text-primary-foreground"
                                        : "font-medium text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <Code2 className="size-3.5"/>
                                JSON v3
                            </button>
                        </div>

                        {viewMode === "table" ? (
                            <div className="flex flex-wrap items-center gap-2">
                                {presentTypes.length > 1 && (
                                    <div className="flex flex-wrap gap-1">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setTypeFilter("all");
                                                setPage(1);
                                            }}
                                            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs transition ${
                                                typeFilter === "all"
                                                    ? "bg-primary font-semibold text-primary-foreground"
                                                    : "bg-secondary font-medium text-foreground/80 hover:bg-card-hover hover:text-foreground"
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
                                                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs transition ${
                                                    typeFilter === type
                                                        ? "bg-primary font-semibold text-primary-foreground"
                                                        : "bg-secondary font-medium text-foreground/80 hover:bg-card-hover hover:text-foreground"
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
                                        placeholder="Filter title, ID, status…"
                                        className="h-8 w-48 rounded-lg border border-border-strong/70 bg-background pr-2.5 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
                                    />
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-wrap items-center gap-2">
                                {result.exportFiles.length > 1 && (
                                    <div className="flex flex-wrap gap-1">
                                        {result.exportFiles.map((file, idx) => (
                                            <button
                                                key={file.filename}
                                                type="button"
                                                onClick={() => setJsonPartIdx(idx)}
                                                className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-[11px] transition ${
                                                    jsonPartIdx === idx
                                                        ? "bg-primary font-semibold text-primary-foreground"
                                                        : "bg-secondary font-medium text-foreground/80 hover:text-foreground"
                                                }`}
                                            >
                                                Part {idx + 1}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={() => {
                                        void handleCopyJson();
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background px-3 py-1 text-xs font-medium text-foreground transition hover:border-brand/60 hover:text-brand-text"
                                >
                                    {copied ? <Check className="size-3.5 text-brand-text"/> : <Copy className="size-3.5"/>}
                                    {copied ? "Copied!" : "Copy JSON"}
                                </button>
                            </div>
                        )}
                    </div>

                    {viewMode === "table" ? (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-background/60 text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-2.5 font-medium">Title</th>
                                            <th className="px-4 py-2.5 font-medium">Year</th>
                                            <th className="px-4 py-2.5 font-medium">Type</th>
                                            <th className="px-4 py-2.5 font-medium">Status</th>
                                            <th className="px-4 py-2.5 font-medium">Rating</th>
                                            <th className="px-4 py-2.5 font-medium">Details</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/70">
                                        {visibleItems.map((item, idx) => {
                                            const meta = MEDIA_TYPE_META[item.mediaType];
                                            const badges = buildItemBadges(item);

                                            return (
                                                <tr
                                                    key={`${item.mediaType}-${item.mediaName ?? item.externalApiId ?? idx}-${idx}`}
                                                    className="transition hover:bg-card-hover/55"
                                                >
                                                    <td className="px-4 py-2.5 font-medium text-foreground">
                                                        <span className="inline-flex items-center gap-1.5">
                                                            {item.mediaName ?? (item.externalApiId ? `#${item.externalApiId}` : "-")}
                                                            {item.favorite && <Heart className="size-3.5 shrink-0 fill-favorite text-favorite"/>}
                                                            {item.comment && (
                                                                <span
                                                                    title={item.comment}
                                                                    className="inline-flex items-center text-muted-foreground hover:text-foreground"
                                                                >
                                                                    <MessageSquareText className="size-3.5"/>
                                                                </span>
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                                                        {item.releaseDate ?? "-"}
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-foreground/90">
                                                            <span className="size-2 rounded-full" style={{ backgroundColor: meta.colorVar }}/>
                                                            {meta.label}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                                        <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(item.status)}`}>
                                                            {item.status}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-foreground">
                                                        {item.rating != null ? (
                                                            <span className="inline-flex items-center gap-1">
                                                                <Star className="size-3 fill-rating text-rating"/>
                                                                {item.rating}/10
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted-foreground">-</span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        {badges.length > 0 ? (
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {badges.map(badge => (
                                                                    <span
                                                                        key={badge.label}
                                                                        title={badge.title}
                                                                        className="rounded-md border border-border/80 bg-background/70 px-1.5 py-0.5 font-mono text-[10.5px] text-foreground/80"
                                                                    >
                                                                        {badge.label}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <span className="text-muted-foreground">-</span>
                                                        )}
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
                                            className="cursor-pointer rounded-md border border-border-strong/70 bg-background px-2.5 py-1 text-foreground transition hover:border-brand/50 disabled:cursor-not-allowed disabled:opacity-40"
                                        >
                                            Previous
                                        </button>
                                        <button
                                            type="button"
                                            disabled={currentPage >= totalPages}
                                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                            className="cursor-pointer rounded-md border border-border-strong/70 bg-background px-2.5 py-1 text-foreground transition hover:border-brand/50 disabled:cursor-not-allowed disabled:opacity-40"
                                        >
                                            Next
                                        </button>
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <pre className="max-h-[30rem] overflow-auto bg-background p-4 font-mono text-[11.5px] leading-relaxed text-foreground/90">
                            <code>{jsonPreviewText}</code>
                        </pre>
                    )}
                </div>
            )}
        </div>
    );
}
