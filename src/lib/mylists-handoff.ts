import {MYLISTS_IMPORTS_URL, type MyListsExportFile} from "@/lib/mylists-schema";


export const MYLISTS_READY_EVENT = "mylists:import-ready";
export const MYLISTS_IMPORT_EVENT = "mylists:import-json";
export const MYLISTS_RECEIVED_EVENT = "mylists:import-received";

const HANDOFF_WINDOW_NAME = "mylists-import-handoff";
const SLOW_HINT_DELAY_MS = 6000;
const HANDOFF_TIMEOUT_MS = 120_000;
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;


export type HandoffState =
    | { status: "idle" }
    | { status: "waiting"; filename: string; slow: boolean }
    | { status: "sent"; filename: string }
    | { status: "blocked"; filename: string }
    | { status: "closed"; filename: string }
    | { status: "timeout"; filename: string };


export interface HandoffWindowLike {
    closed: boolean;
    focus?: () => void;
    postMessage: (message: unknown, targetOrigin: string) => void;
}

export interface HandoffHostLike {
    locationHref: string;
    openWindow: (url: string, target: string) => HandoffWindowLike | null;
    addMessageListener: (listener: (event: MessageEvent) => void) => void;
    removeMessageListener: (listener: (event: MessageEvent) => void) => void;
}


/**
 * Resolve the target MyLists `/settings/imports` URL and its exact origin.
 * In local dev (`localhost` / `127.0.0.1`), supports `?mylists=http://localhost:3000`
 * or `VITE_MYLISTS_URL` so the postMessage handoff can be tested against a local MyLists server.
 */
export const resolveMyListsImportsUrl = (
    locationHref?: string,
    envBaseUrl?: string,
): { url: string; origin: string } => {
    const fallback = new URL(MYLISTS_IMPORTS_URL);

    if (locationHref) {
        try {
            const current = new URL(locationHref);
            if (LOCALHOST_ORIGIN_RE.test(current.origin)) {
                const param = current.searchParams.get("mylists")?.trim();
                if (param) {
                    const candidate = new URL(param);
                    if (LOCALHOST_ORIGIN_RE.test(candidate.origin)) {
                        const target = new URL("/settings/imports", candidate.origin);
                        return { url: target.toString(), origin: target.origin };
                    }
                }
            }
        }
        catch {
            // Ignore malformed URLs and fall back.
        }
    }

    if (envBaseUrl?.trim()) {
        try {
            const candidate = new URL(envBaseUrl.trim());
            const target = new URL("/settings/imports", candidate.origin);
            return { url: target.toString(), origin: target.origin };
        }
        catch {
            // Ignore malformed env URL.
        }
    }

    return { url: fallback.toString(), origin: fallback.origin };
};


const createBrowserHost = (): HandoffHostLike => ({
    locationHref: window.location.href,
    openWindow: (url, target) => window.open(url, target),
    addMessageListener: listener => window.addEventListener("message", listener),
    removeMessageListener: listener => window.removeEventListener("message", listener),
});


/**
 * Open MyLists `/settings/imports` and deliver a converted JSON file directly into
 * MyLists's `ImportUploadForm` dropzone via `window.postMessage`.
 *
 * Protocol (matching MyLists `ImportUploadForm.tsx`):
 *   1. MyLists mounts and sends `{ type: "mylists:import-ready" }` to `window.opener`.
 *   2. Converter replies with `{ type: "mylists:import-json", filename, json }`.
 *   3. MyLists loads the `File` into its dropzone and acknowledges `{ type: "mylists:import-received", filename }`.
 */
export const startMyListsHandoff = (
    file: MyListsExportFile,
    onStateChange: (state: HandoffState) => void,
    options: {
        host?: HandoffHostLike;
        envBaseUrl?: string;
        slowHintDelayMs?: number;
        timeoutMs?: number;
    } = {},
): (() => void) => {
    const host = options.host ?? createBrowserHost();
    const { url, origin } = resolveMyListsImportsUrl(host.locationHref, options.envBaseUrl);
    const popup = host.openWindow(url, HANDOFF_WINDOW_NAME);

    if (!popup) {
        onStateChange({ status: "blocked", filename: file.filename });
        return () => {};
    }

    let finished = false;
    let payloadSent = false;

    const cleanup = () => {
        if (finished) return;
        finished = true;
        host.removeMessageListener(handleMessage);
        clearTimeout(slowTimer);
        clearTimeout(timeoutTimer);
        clearInterval(closedPoll);
    };

    const sendPayload = (target: HandoffWindowLike) => {
        try {
            target.postMessage(
                { type: MYLISTS_IMPORT_EVENT, filename: file.filename, json: file.json },
                origin,
            );
            payloadSent = true;
        }
        catch {
            // Ignore transient cross-window post failures; ready event may retry.
        }
    };

    const handleMessage = (event: MessageEvent) => {
        if (finished || event.origin !== origin || !event.data || typeof event.data !== "object") return;
        const data = event.data as { type?: unknown; filename?: unknown };

        if (data.type === MYLISTS_READY_EVENT) {
            const target = (event.source && "postMessage" in event.source
                ? (event.source as unknown as HandoffWindowLike)
                : popup);
            sendPayload(target);
            return;
        }

        if (data.type === MYLISTS_RECEIVED_EVENT && payloadSent) {
            cleanup();
            try {
                popup.focus?.();
            }
            catch {
                // Ignore focus restrictions.
            }
            onStateChange({ status: "sent", filename: file.filename });
        }
    };

    host.addMessageListener(handleMessage);
    onStateChange({ status: "waiting", filename: file.filename, slow: false });

    const slowTimer = setTimeout(() => {
        if (!finished) {
            onStateChange({ status: "waiting", filename: file.filename, slow: true });
        }
    }, options.slowHintDelayMs ?? SLOW_HINT_DELAY_MS);

    const timeoutTimer = setTimeout(() => {
        if (!finished) {
            cleanup();
            onStateChange({ status: "timeout", filename: file.filename });
        }
    }, options.timeoutMs ?? HANDOFF_TIMEOUT_MS);

    const closedPoll = setInterval(() => {
        if (!finished && popup.closed) {
            cleanup();
            onStateChange({ status: "closed", filename: file.filename });
        }
    }, 500);

    return cleanup;
};
