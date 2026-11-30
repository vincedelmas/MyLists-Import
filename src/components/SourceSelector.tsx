import {useMemo, useState} from "react";
import {Check} from "lucide-react";
import {MEDIA_TYPE_META, MediaType} from "@/lib/mylists-schema";
import type {ConverterDefinition} from "@/converters/types";


type FilterCategory = "all" | MediaType;

const FILTER_CATEGORIES: readonly FilterCategory[] = [
    "all",
    MediaType.MOVIES,
    MediaType.SERIES,
    MediaType.ANIME,
    MediaType.GAMES,
    MediaType.BOOKS,
    MediaType.MANGA,
];


const converterMatchesCategory = (converter: ConverterDefinition, category: FilterCategory): boolean => {
    if (category === "all") return true;
    if (category === MediaType.SERIES) {
        return converter.supportedMediaTypes.includes(MediaType.SERIES) || converter.supportedMediaTypes.includes("tv");
    }
    if (category === MediaType.ANIME) {
        return converter.supportedMediaTypes.includes(MediaType.ANIME) || converter.supportedMediaTypes.includes("tv");
    }
    return converter.supportedMediaTypes.includes(category);
};


const formatAcceptedExtensions = (accept: string): string => {
    const exts = accept
        .split(",")
        .map(s => s.trim())
        .filter(s => s.startsWith("."));

    // Collapse ".xml,.gz,.xml.gz" into ".xml.gz / .xml"
    const hasXmlGz = exts.includes(".xml.gz");
    const filtered = hasXmlGz
        ? [".xml.gz", ...exts.filter(e => e !== ".xml.gz" && e !== ".gz")]
        : exts;

    return filtered.slice(0, 3).join(" · ");
};


interface SourceSelectorProps {
    converters: readonly ConverterDefinition[];
    selectedId: string;
    onSelect: (id: string) => void;
}


export function SourceSelector({ converters, selectedId, onSelect }: SourceSelectorProps) {
    const [category, setCategory] = useState<FilterCategory>("all");

    const counts = useMemo(() => {
        const map = new Map<FilterCategory, number>();
        for (const cat of FILTER_CATEGORIES) {
            map.set(cat, converters.filter(c => converterMatchesCategory(c, cat)).length);
        }
        return map;
    }, [converters]);

    const visibleConverters = useMemo(
        () => converters.filter(c => converterMatchesCategory(c, category)),
        [converters, category],
    );

    return (
        <div className="space-y-3.5">
            {/* Media-type filter bar */}
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter sources by media type">
                {FILTER_CATEGORIES.map((cat) => {
                    const active = category === cat;
                    const count = counts.get(cat) ?? 0;
                    const meta = cat === "all" ? null : MEDIA_TYPE_META[cat];

                    return (
                        <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setCategory(cat)}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                active
                                    ? "border-brand bg-primary text-primary-foreground shadow-xs"
                                    : "border-border bg-card text-muted-foreground hover:border-brand/50 hover:text-foreground"
                            }`}
                        >
                            {meta && (
                                <span
                                    className="size-2 rounded-full"
                                    style={{ backgroundColor: active ? "currentColor" : meta.colorVar }}
                                />
                            )}
                            <span>{meta ? meta.label : "All"}</span>
                            <span className={`tabular-nums text-[11px] ${active ? "opacity-85" : "opacity-65"}`}>
                                {count}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Compact 3-column source grid */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleConverters.map((converter) => {
                    const isSelected = converter.id === selectedId;
                    const formats = formatAcceptedExtensions(converter.accept);

                    return (
                        <button
                            key={converter.id}
                            type="button"
                            onClick={() => onSelect(converter.id)}
                            aria-pressed={isSelected}
                            className={`group relative flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-left transition ${
                                isSelected
                                    ? "border-brand bg-brand/7 shadow-xs ring-1 ring-brand/40"
                                    : "border-border bg-card hover:border-brand/50 hover:bg-card/80"
                            }`}
                        >
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="flex items-center gap-1.5 text-sm font-semibold tracking-tight">
                                        {converter.name}
                                        {isSelected && (
                                            <span className="inline-flex size-4 items-center justify-center rounded-full bg-brand text-white">
                                                <Check className="size-2.5 stroke-[3]"/>
                                            </span>
                                        )}
                                    </span>
                                    {formats && (
                                        <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                                            {formats}
                                        </span>
                                    )}
                                </div>
                                <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                    {converter.tagline}
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-1 pt-0.5">
                                {converter.supportedMediaTypes.map((type) => {
                                    const meta = MEDIA_TYPE_META[type];
                                    return (
                                        <span
                                            key={type}
                                            className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-background/80 px-2 py-0.5 text-[10px] font-medium text-foreground/85"
                                        >
                                            <span
                                                className="size-1.5 rounded-full"
                                                style={{ backgroundColor: meta.colorVar }}
                                            />
                                            {meta.label}
                                        </span>
                                    );
                                })}
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
