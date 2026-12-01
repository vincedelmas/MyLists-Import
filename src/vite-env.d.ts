/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_MYLISTS_URL?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
