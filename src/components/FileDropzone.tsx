import {useId, useState} from "react";
import {FileArchive, UploadCloud} from "lucide-react";


interface FileDropzoneProps {
    accept: string;
    multiple: boolean;
    hint: string;
    isProcessing: boolean;
    onFiles: (files: File[]) => void;
}


export function FileDropzone({ accept, multiple, hint, isProcessing, onFiles }: FileDropzoneProps) {
    const inputId = useId();
    const [dragging, setDragging] = useState(false);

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
                className={`group flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                    dragging
                        ? "border-brand bg-brand/10"
                        : "border-border bg-card/60 hover:border-brand/70 hover:bg-brand/5"
                } ${isProcessing ? "pointer-events-none opacity-60" : ""}`}
            >
                <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground transition group-hover:bg-brand/15 group-hover:text-brand">
                    {accept.includes(".zip") ? <FileArchive className="size-5"/> : <UploadCloud className="size-5"/>}
                </span>
                <span className="text-sm font-medium">
                    {isProcessing ? "Converting files…" : "Drop your export files here, or click to browse"}
                </span>
                <span className="mt-1.5 max-w-lg text-xs text-muted-foreground">
                    {hint}
                </span>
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
