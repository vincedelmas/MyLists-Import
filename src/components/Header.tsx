import {ArrowRightLeft, ExternalLink, ShieldCheck} from "lucide-react";
import {resolveMyListsImportsUrl} from "@/lib/mylists-handoff";


export function Header() {
    const myListsUrl = resolveMyListsImportsUrl(window.location.href, import.meta.env.VITE_MYLISTS_URL).url;

    return (
        <header className="sticky top-0 z-20 border-b border-border/80 bg-background/80 backdrop-blur-md">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                <div className="flex items-center gap-3">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm shadow-brand/20">
                        <ArrowRightLeft className="size-4 stroke-[2.25]"/>
                    </span>
                    <div className="flex items-center gap-2 leading-tight">
                        <span className="text-[15px] font-semibold tracking-tight text-foreground">
                            MyLists Import
                        </span>
                        <span className="hidden rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground sm:inline-block">
                            JSON v3
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-2.5 sm:gap-3">
                    <span className="hidden items-center gap-1.5 rounded-full border border-brand/35 bg-brand/12 px-3 py-1 text-xs font-medium text-brand-text sm:inline-flex">
                        <ShieldCheck className="size-3.5 shrink-0"/>
                        100% in your browser
                    </span>

                    <a
                        href={myListsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-brand/60 hover:bg-card-hover hover:text-brand-text"
                    >
                        MyLists Imports
                        <ExternalLink className="size-3.5"/>
                    </a>
                </div>
            </div>
        </header>
    );
}
