import {useState} from "react";
import {AlertCircle, ExternalLink, Info, ListChecks} from "lucide-react";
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

            <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-7 px-4 py-7 sm:px-6 sm:py-9">
                <section className="space-y-1.5">
                    <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                        Convert your lists for MyLists
                    </h1>
                    <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                        Turn exports from {CONVERTERS.length} trackers into a single MyLists JSON v3 file right in your browser.
                        Nothing is uploaded to any server — download the result and import it directly in MyLists.
                    </p>
                </section>

                <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                            1. Choose your source
                        </h2>
                        <span className="text-xs text-muted-foreground">
                            Selected: <span className="font-medium text-foreground">{converter.name}</span>
                        </span>
                    </div>
                    <SourceSelector
                        converters={CONVERTERS}
                        selectedId={converter.id}
                        onSelect={handleSelectSource}
                    />
                </section>

                <section className="space-y-4 rounded-2xl border border-border bg-card/60 p-4 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-4">
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-base font-semibold tracking-tight">
                                    2. Convert {converter.name} export
                                </h2>
                                <div className="flex flex-wrap gap-1">
                                    {converter.supportedMediaTypes.map((type) => {
                                        const meta = MEDIA_TYPE_META[type];
                                        return (
                                            <span
                                                key={type}
                                                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium"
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
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-primary transition hover:border-brand/60 hover:bg-brand/5"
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
                                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                                    <AlertCircle className="mt-0.5 size-4 shrink-0"/>
                                    <span>{error}</span>
                                </div>
                            )}

                            <div className="grid gap-4 rounded-xl border border-border/80 bg-background/70 p-4 sm:grid-cols-2">
                                <div className="space-y-2.5">
                                    <p className="flex items-center gap-1.5 text-xs font-semibold">
                                        <ListChecks className="size-3.5 text-brand"/>
                                        How to export
                                    </p>
                                    <ol className="space-y-2 text-xs leading-relaxed text-muted-foreground">
                                        {converter.instructions.map((step, idx) => (
                                            <li key={step} className="flex items-start gap-2">
                                                <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-[10px] font-semibold text-foreground">
                                                    {idx + 1}
                                                </span>
                                                <span>{step}</span>
                                            </li>
                                        ))}
                                    </ol>
                                </div>

                                <div className="space-y-2.5 border-t border-border pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                                    <p className="flex items-center gap-1.5 text-xs font-semibold">
                                        <Info className="size-3.5 text-brand"/>
                                        What gets converted
                                    </p>
                                    <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground">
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
