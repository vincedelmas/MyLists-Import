import {useState} from "react";
import {ArrowRightLeft, ExternalLink, Moon, ShieldCheck, Sun} from "lucide-react";
import {MYLISTS_IMPORTS_URL} from "@/lib/mylists-schema";


export function Header() {
    const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

    const toggleTheme = () => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("mylists-import-theme", next ? "dark" : "light");
    };

    return (
        <header className="sticky top-0 z-20 border-b border-border/80 bg-background/85 backdrop-blur-md">
            <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
                <div className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-white shadow-xs">
                        <ArrowRightLeft className="size-4"/>
                    </span>
                    <div className="leading-tight">
                        <span className="font-semibold tracking-tight">MyLists Import</span>
                        <span className="ml-2 hidden rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-block">
                            JSON v3
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-3">
                    <span className="hidden items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs font-medium text-primary sm:inline-flex">
                        <ShieldCheck className="size-3.5"/>
                        100% in your browser
                    </span>

                    <a
                        href={MYLISTS_IMPORTS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium transition hover:border-brand/60 hover:text-primary"
                    >
                        MyLists Imports
                        <ExternalLink className="size-3.5"/>
                    </a>

                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition hover:text-foreground"
                    >
                        {dark ? <Sun className="size-4"/> : <Moon className="size-4"/>}
                    </button>
                </div>
            </div>
        </header>
    );
}
