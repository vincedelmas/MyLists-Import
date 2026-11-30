import {useId, useState} from "react";
import {FileArchive, Files, UploadCloud} from "lucide-react";


interface FileDropzoneProps {
    accept: string;
    multiple: boolean;
    hint: string;
    isProcessing: boolean;
    onFiles: (files: File[]) => void;
}


const formatAcceptList = (accept: string): string[] => {
    const raw = accept
        .split(",")
        .map(s => s.trim())
        .filter(s => s.startsWith("."));

    if (raw.includes(".xml.gz")) {
        return [".xml.gz", ...raw.filter(ext => ext !== ".xml.gz" && ext !== ".gz")];
    }
    return raw;
};


export function FileDropzone({ accept, multiple, hint, isProcessing, onFiles }: FileDropzoneProps) {
    const inputId = useId();
    const [dragging, setDragging] = useState(false);

    const isArchive = accept.includes(".zip") || accept.includes(".gz");
    const extensions = formatAcceptList(accept);

    const handleFileList = (list: FileList | null) => {
        if (!list || list.length === 0) return;
        onFiles(Array.from(list));
    };

    return (
        <div
            onDragOver={(ev) => {
                ev.preventDefault();
                setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(ev) => {
                ev.preventDefault();
                setDragging(false);
                handleFileList(ev.dataTransfer.files);
            }}
        >
            <label
                htmlFor={inputId}
                className={`bg-subtle-grid group flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                    dragging
                        ? "border-brand bg-brand/12 ring-2 ring-brand/25"
                        : "border-border-strong/70 bg-background/75 hover:border-brand/75 hover:bg-brand/6"
                } ${isProcessing ? "pointer-events-none opacity-60" : ""}`}
            >
                <span className="mb-3.5 flex size-12 items-center justify-center rounded-full border border-border-strong/80 bg-card text-brand-text shadow-md shadow-black/25 transition group-hover:scale-105 group-hover:border-brand/60 group-hover:bg-brand/15">
                    {isArchive ? <FileArchive className="size-5"/> : <UploadCloud className="size-5"/>}
                </span>
                <span className="text-sm font-semibold text-foreground">
                    {isProcessing ? "Converting files…" : "Drop your export files here, or click to browse"}
                </span>
                <span className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted-foreground">
                    {hint}
                </span>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                    {extensions.map(ext => (
                        <span
                            key={ext}
                            className="rounded-md border border-border-strong/70 bg-card px-2 py-0.5 font-mono text-[11px] text-foreground/85"
                        >
                            {ext}
                        </span>
                    ))}
                    {multiple && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-border-strong/70 bg-card px-2 py-0.5 text-[11px] text-foreground/80">
                            <Files className="size-3 text-brand-text"/>
                            Multiple files supported
                        </span>
                    )}
                </div>

                <input
                    id={inputId}
                    type="file"
                    accept={accept}
                    multiple={multiple}
                    disabled={isProcessing}
                    className="sr-only"
                    onChange={(ev) => {
                        handleFileList(ev.target.files);
                        ev.target.value = "";
                    }}
                />
            </label>
        </div>
    );
}
