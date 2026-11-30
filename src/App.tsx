import {useState} from "react";
import {AlertCircle, ExternalLink, Info} from "lucide-react";
import {readBrowserFiles} from "@/lib/zip";
import {CONVERTERS, runConverter} from "@/converters";
import type {ConversionResult} from "@/converters/types";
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

            <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
                <section className="space-y-2">
                    <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                        Convert your lists for MyLists
                    </h1>
                    <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                        Turn third-party exports into a single MyLists JSON v3 file right in your browser.
                        Nothing is uploaded to any server — download the result and import it directly in MyLists.
                    </p>
                </section>

                <section className="space-y-3">
                    <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        1. Choose your source
                    </h2>
                    <SourceSelector
                        converters={CONVERTERS}
                        selectedId={converter.id}
                        onSelect={handleSelectSource}
                    />
                </section>

                <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                            2. Convert {converter.name} export
                        </h2>
                        {converter.exportUrl && (
                            <a
                                href={converter.exportUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline underline-offset-4"
                            >
                                {converter.exportLinkLabel ?? `Export from ${converter.name}`}
                                <ExternalLink className="size-3.5"/>
                            </a>
                        )}
                    </div>

                    <div className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
                        <div className="space-y-2">
                            <p className="text-xs font-semibold">How it works</p>
                            <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground">
                                {converter.instructions.map(step => (
                                    <li key={step}>{step}</li>
                                ))}
                            </ol>
                        </div>

                        <div className="space-y-2 border-t border-border pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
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

                    {!result && (
                        <FileDropzone
                            accept={converter.accept}
                            multiple={converter.multiple}
                            hint={converter.fileHint}
                            isProcessing={isProcessing}
                            onFiles={handleFiles}
                        />
                    )}

                    {error && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                            <AlertCircle className="mt-0.5 size-4 shrink-0"/>
                            <span>{error}</span>
                        </div>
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
                Runs 100% locally in your browser · Outputs MyLists JSON v3
            </footer>
        </div>
    );
}
