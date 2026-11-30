import {useState} from "react";
import {AlertTriangle, ChevronDown, ChevronRight} from "lucide-react";
import type {ConversionIssue} from "@/converters/types";


const PAGE_SIZE = 20;


export function IssuesTable({ issues }: { issues: ConversionIssue[] }) {
    const [open, setOpen] = useState(issues.some(i => i.severity === "error"));
    const [page, setPage] = useState(1);

    if (issues.length === 0) return null;

    const totalPages = Math.max(1, Math.ceil(issues.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const slice = issues.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    return (
        <div className="rounded-xl border border-border bg-card">
            <button
                type="button"
                onClick={() => setOpen(v => !v)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
            >
                <span className="flex items-center gap-2 text-sm font-semibold">
                    <AlertTriangle className="size-4 text-warning"/>
                    Skipped rows &amp; notices ({issues.length})
                </span>
                {open ? <ChevronDown className="size-4 text-muted-foreground"/> : <ChevronRight className="size-4 text-muted-foreground"/>}
            </button>

            {open && (
                <div className="border-t border-border">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-muted/50 text-muted-foreground">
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
                                    <tr key={`${issue.file}-${issue.row ?? idx}-${issue.reason}`}>
                                        <td className="px-4 py-2 font-mono text-[11px] text-muted-foreground">{issue.file}</td>
                                        <td className="px-4 py-2 tabular-nums text-muted-foreground">{issue.row ?? "-"}</td>
                                        <td className="px-4 py-2 font-medium">{issue.title ?? "-"}</td>
                                        <td className="px-4 py-2">
                                            <span
                                                className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                                                    issue.severity === "error"
                                                        ? "bg-destructive/15 text-destructive"
                                                        : issue.severity === "warning"
                                                            ? "bg-warning/15 text-warning"
                                                            : "bg-secondary text-muted-foreground"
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
