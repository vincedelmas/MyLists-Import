import {useState} from "react";
import {AlertCircle, ArrowRight, ExternalLink, Info, ListChecks} from "lucide-react";
import {readBrowserFiles} from "@/lib/zip";
import {CONVERTERS, runConverter} from "@/converters";
import type {ConversionResult} from "@/converters/types";
import {MEDIA_TYPE_META} from "@/lib/mylists-schema";
import {Header} from "@/components/Header";
import {FileDropzone} from "@/components/FileDropzone";
import {SourceSelector} from "@/components/SourceSelector";
import {ConversionSummary} from "@/components/ConversionSummary";


export function App() {
    const [selectedId, setSelectedId] = useState(CONVERTERS[0].id);
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<ConversionResult | null>(null);

    const converter = CONVERTERS.find(c => c.id === selectedId) ?? CONVERTERS[0];

    const handleSelectSource = (id: string) => {
        setSelectedId(id);
        setError(null);
        setResult(null);
    };

    const handleFiles = async (browserFiles: File[]) => {
        setIsProcessing(true);
        setError(null);
        setResult(null);

        try {
            const inputFiles = await readBrowserFiles(browserFiles);
            const conversion = runConverter(converter, inputFiles);
            if (conversion.items.length === 0 && conversion.issues.length === 0) {
                throw new Error("No importable items were found in the selected file(s).");
            }
            setResult(conversion);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : "Could not convert the selected files.");
        }
        finally {
            setIsProcessing(false);
        }
    };

    return (
        <div className="flex min-h-screen flex-col">
            <Header/>

            <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
                <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="space-y-2">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                            Convert your lists for MyLists
                        </h1>
                        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                            Turn exports from {CONVERTERS.length} trackers into a clean MyLists JSON v3 file right in your browser.
                            Nothing ever leaves your device.
                        </p>
                    </div>

                    <div className="hidden items-center gap-2 rounded-xl border border-border/80 bg-surface/90 px-3.5 py-2 text-xs text-muted-foreground lg:flex">
                        <span className="font-medium text-foreground">1. Pick source</span>
                        <ArrowRight className="size-3.5 text-brand-text"/>
                        <span className="font-medium text-foreground">2. Drop export</span>
                        <ArrowRight className="size-3.5 text-brand-text"/>
                        <span className="font-medium text-foreground">3. Import JSON</span>
                    </div>
                </section>

                <section className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                            1. Choose your source
                        </h2>
                        <span className="text-xs text-muted-foreground">
                            Selected:{" "}
                            <span className="font-semibold text-brand-text">{converter.name}</span>
                        </span>
                    </div>
                    <SourceSelector
                        converters={CONVERTERS}
                        selectedId={converter.id}
                        onSelect={handleSelectSource}
                    />
                </section>

                <section className="space-y-5 rounded-2xl border border-border bg-surface p-5 shadow-xl shadow-black/25 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-4">
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h2 className="text-base font-semibold tracking-tight text-foreground">
                                    2. Convert {converter.name} export
                                </h2>
                                <div className="flex flex-wrap gap-1.5">
                                    {converter.supportedMediaTypes.map((type) => {
                                        const meta = MEDIA_TYPE_META[type];
                                        return (
                                            <span
                                                key={type}
                                                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-2.5 py-0.5 text-[11px] font-medium text-foreground/90"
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
                            <p className="text-xs text-muted-foreground">
                                {converter.tagline}
                            </p>
                        </div>

                        {converter.exportUrl && (
                            <a
                                href={converter.exportUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-brand/40 bg-brand/12 px-3.5 py-1.5 text-xs font-medium text-brand-text transition hover:border-brand/70 hover:bg-brand/20"
                            >
                                {converter.exportLinkLabel ?? `Export from ${converter.name}`}
                                <ExternalLink className="size-3.5"/>
                            </a>
                        )}
                    </div>

                    {!result && (
                        <>
                            <FileDropzone
                                accept={converter.accept}
                                multiple={converter.multiple}
                                hint={converter.fileHint}
                                isProcessing={isProcessing}
                                onFiles={handleFiles}
                            />

                            {error && (
                                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/45 bg-destructive/12 p-4 text-sm text-destructive">
                                    <AlertCircle className="mt-0.5 size-4 shrink-0"/>
                                    <span>{error}</span>
                                </div>
                            )}

                            <div className="grid gap-4 rounded-xl border border-border/80 bg-card/70 p-4 sm:grid-cols-2 sm:p-5">
                                <div className="space-y-3">
                                    <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                        <ListChecks className="size-3.5 text-brand-text"/>
                                        How to export
                                    </p>
                                    <ol className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
                                        {converter.instructions.map((step, idx) => (
                                            <li key={step} className="flex items-start gap-2.5">
                                                <span className="mt-0.5 inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border border-brand/35 bg-brand/15 font-mono text-[10px] font-semibold text-brand-text">
                                                    {idx + 1}
                                                </span>
                                                <span>{step}</span>
                                            </li>
                                        ))}
                                    </ol>
                                </div>

                                <div className="space-y-3 border-t border-border/80 pt-3.5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
                                    <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                        <Info className="size-3.5 text-brand-text"/>
                                        What gets converted
                                    </p>
                                    <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-muted-foreground marker:text-brand-text/70">
                                        {converter.notes.map(note => (
                                            <li key={note}>{note}</li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        </>
                    )}

                    {result && (
                        <ConversionSummary
                            result={result}
                            onReset={() => {
                                setResult(null);
                                setError(null);
                            }}
                        />
                    )}
                </section>
            </main>

            <footer className="border-t border-border/70 py-5 text-center text-xs text-muted-foreground">
                Runs 100% locally in your browser · {CONVERTERS.length} supported sources · Outputs MyLists JSON v3
            </footer>
        </div>
    );
}
