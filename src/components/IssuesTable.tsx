import {useMemo, useState} from "react";
import {AlertTriangle, ChevronDown, ChevronRight} from "lucide-react";
import type {ConversionIssue} from "@/converters/types";


const PAGE_SIZE = 20;

type SeverityFilter = "all" | ConversionIssue["severity"];


export function IssuesTable({ issues }: { issues: ConversionIssue[] }) {
    const [open, setOpen] = useState(issues.some(i => i.severity === "error"));
    const [page, setPage] = useState(1);
    const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");

    const counts = useMemo(() => {
        const res = { error: 0, warning: 0, skipped: 0 };
        for (const issue of issues) {
            res[issue.severity] += 1;
        }
        return res;
    }, [issues]);

    const filtered = useMemo(
        () => (severityFilter === "all" ? issues : issues.filter(i => i.severity === severityFilter)),
        [issues, severityFilter],
    );

    if (issues.length === 0) return null;

    const presentSeverities = (["error", "warning", "skipped"] as const).filter(s => counts[s] > 0);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const slice = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
            <button
                type="button"
                onClick={() => setOpen(v => !v)}
                className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-card-hover/50"
            >
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    <AlertTriangle className={`size-4 ${counts.error > 0 ? "text-destructive" : "text-warning"}`}/>
                    <span>Notices &amp; skipped rows</span>
                    <span className="flex flex-wrap items-center gap-1.5 font-normal">
                        {counts.error > 0 && (
                            <span className="rounded-full border border-destructive/35 bg-destructive/14 px-2 py-0.5 text-[11px] font-medium text-destructive">
                                {counts.error} error{counts.error === 1 ? "" : "s"}
                            </span>
                        )}
                        {counts.warning > 0 && (
                            <span className="rounded-full border border-warning/35 bg-warning/14 px-2 py-0.5 text-[11px] font-medium text-warning">
                                {counts.warning} warning{counts.warning === 1 ? "" : "s"}
                            </span>
                        )}
                        {counts.skipped > 0 && (
                            <span className="rounded-full border border-border-strong/70 bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground/80">
                                {counts.skipped} skipped
                            </span>
                        )}
                    </span>
                </span>
                {open ? <ChevronDown className="size-4 text-muted-foreground"/> : <ChevronRight className="size-4 text-muted-foreground"/>}
            </button>

            {open && (
                <div className="border-t border-border">
                    {presentSeverities.length > 1 && (
                        <div className="flex flex-wrap gap-1 border-b border-border/70 px-4 py-2">
                            {(["all", ...presentSeverities] as const).map((sev) => (
                                <button
                                    key={sev}
                                    type="button"
                                    onClick={() => {
                                        setSeverityFilter(sev);
                                        setPage(1);
                                    }}
                                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs capitalize transition ${
                                        severityFilter === sev
                                            ? "bg-primary font-semibold text-primary-foreground"
                                            : "bg-secondary font-medium text-foreground/80 hover:text-foreground"
                                    }`}
                                >
                                    {sev === "all" ? `All (${issues.length})` : `${sev} (${counts[sev]})`}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-background/60 text-muted-foreground">
                                <tr>
                                    <th className="px-4 py-2 font-medium">File</th>
                                    <th className="px-4 py-2 font-medium">Row</th>
                                    <th className="px-4 py-2 font-medium">Title</th>
                                    <th className="px-4 py-2 font-medium">Type</th>
                                    <th className="px-4 py-2 font-medium">Reason</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/70">
                                {slice.map((issue, idx) => (
                                    <tr key={`${issue.file}-${issue.row ?? idx}-${issue.reason}`} className="transition hover:bg-card-hover/50">
                                        <td className="px-4 py-2 font-mono text-[11px] text-muted-foreground">{issue.file}</td>
                                        <td className="px-4 py-2 tabular-nums text-muted-foreground">{issue.row ?? "-"}</td>
                                        <td className="px-4 py-2 font-medium text-foreground">{issue.title ?? "-"}</td>
                                        <td className="px-4 py-2">
                                            <span
                                                className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                                                    issue.severity === "error"
                                                        ? "border-destructive/35 bg-destructive/14 text-destructive"
                                                        : issue.severity === "warning"
                                                            ? "border-warning/35 bg-warning/14 text-warning"
                                                            : "border-border-strong/70 bg-secondary text-foreground/80"
                                                }`}
                                            >
                                                {issue.severity}
                                            </span>
                                        </td>
                                        <td className="px-4 py-2 text-muted-foreground">{issue.reason}</td>
                                    </tr>
                                ))}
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
                </div>
            )}
        </div>
    );
}
