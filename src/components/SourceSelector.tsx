import {MEDIA_TYPE_META} from "@/lib/mylists-schema";
import type {ConverterDefinition} from "@/converters/types";


interface SourceSelectorProps {
    converters: readonly ConverterDefinition[];
    selectedId: string;
    onSelect: (id: string) => void;
}


export function SourceSelector({ converters, selectedId, onSelect }: SourceSelectorProps) {
    return (
        <div className="grid gap-3 sm:grid-cols-2">
            {converters.map((converter) => {
                const isSelected = converter.id === selectedId;
                return (
                    <button
                        key={converter.id}
                        type="button"
                        onClick={() => onSelect(converter.id)}
                        aria-pressed={isSelected}
                        className={`flex cursor-pointer flex-col items-start gap-3 rounded-xl border p-4 text-left transition ${
                            isSelected
                                ? "border-brand bg-brand/6 ring-1 ring-brand/40"
                                : "border-border bg-card hover:border-brand/50"
                        }`}
                    >
                        <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-base font-semibold">{converter.name}</span>
                            <div className="flex flex-wrap gap-1.5">
                                {converter.supportedMediaTypes.map((type) => {
                                    const meta = MEDIA_TYPE_META[type];
                                    return (
                                        <span
                                            key={type}
                                            className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background px-2 py-0.5 text-[11px] font-medium"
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
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                            {converter.tagline}
                        </p>
                    </button>
                );
            })}
        </div>
    );
}
