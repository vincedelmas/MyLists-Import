import {describe, expect, it, vi} from "vitest";
import {
    MYLISTS_IMPORT_EVENT,
    MYLISTS_READY_EVENT,
    MYLISTS_RECEIVED_EVENT,
    resolveMyListsImportsUrl,
    startMyListsHandoff,
    type HandoffHostLike,
    type HandoffState,
    type HandoffWindowLike,
} from "@/lib/mylists-handoff";
import type {MyListsExportFile} from "@/lib/mylists-schema";


const sampleFile: MyListsExportFile = {
    filename: "mylists-letterboxd.json",
    itemCount: 3,
    byteSize: 120,
    json: JSON.stringify({ formatVersion: 3, source: "letterboxd", items: [] }),
};


const createMockHost = (
    locationHref = "https://vincedelmas.github.io/MyLists-Import/",
    popup: HandoffWindowLike | null = { closed: false, focus: vi.fn(), postMessage: vi.fn() },
) => {
    const listeners = new Set<(ev: MessageEvent) => void>();
    const openWindow = vi.fn(() => popup);

    const host: HandoffHostLike = {
        locationHref,
        openWindow,
        addMessageListener: fn => listeners.add(fn),
        removeMessageListener: fn => listeners.delete(fn),
    };

    const dispatch = (origin: string, data: unknown, source?: unknown) => {
        const event = { origin, data, source } as MessageEvent;
        for (const listener of [...listeners]) listener(event);
    };

    return { host, openWindow, popup, dispatch, listenerCount: () => listeners.size };
};


describe("resolveMyListsImportsUrl", () => {
    it("defaults to production https://mylists.info/settings/imports", () => {
        expect(resolveMyListsImportsUrl("https://vincedelmas.github.io/MyLists-Import/")).toEqual({
            url: "https://mylists.info/settings/imports",
            origin: "https://mylists.info",
        });
    });

    it("ignores ?mylists override outside localhost and honors localhost overrides in local dev", () => {
        expect(resolveMyListsImportsUrl("https://vincedelmas.github.io/MyLists-Import/?mylists=http://localhost:3000")).toEqual({
            url: "https://mylists.info/settings/imports",
            origin: "https://mylists.info",
        });
        expect(resolveMyListsImportsUrl("http://localhost:3001/?mylists=http://localhost:3000")).toEqual({
            url: "http://localhost:3000/settings/imports",
            origin: "http://localhost:3000",
        });
        expect(resolveMyListsImportsUrl("http://localhost:3001/?mylists=https://evil.example")).toEqual({
            url: "https://mylists.info/settings/imports",
            origin: "https://mylists.info",
        });
    });
});


describe("startMyListsHandoff", () => {
    it("completes the full ready -> import-json -> received handshake with strict origin checks", () => {
        const { host, openWindow, popup, dispatch, listenerCount } = createMockHost();
        const states: HandoffState[] = [];

        startMyListsHandoff(sampleFile, s => states.push(s), { host });

        expect(openWindow).toHaveBeenCalledWith("https://mylists.info/settings/imports", "mylists-import-handoff");
        expect(states).toEqual([{ status: "waiting", filename: sampleFile.filename, slow: false }]);

        // Untrusted origin is ignored
        dispatch("https://evil.example", { type: MYLISTS_READY_EVENT }, popup);
        expect(popup!.postMessage).not.toHaveBeenCalled();

        // Trusted MyLists ready event triggers JSON delivery
        dispatch("https://mylists.info", { type: MYLISTS_READY_EVENT }, popup);
        expect(popup!.postMessage).toHaveBeenCalledWith(
            { type: MYLISTS_IMPORT_EVENT, filename: sampleFile.filename, json: sampleFile.json },
            "https://mylists.info",
        );

        // MyLists acknowledgement finishes handshake and removes listener
        dispatch("https://mylists.info", { type: MYLISTS_RECEIVED_EVENT, filename: sampleFile.filename }, popup);
        expect(states.at(-1)).toEqual({ status: "sent", filename: sampleFile.filename });
        expect(popup!.focus).toHaveBeenCalled();
        expect(listenerCount()).toBe(0);
    });

    it("reports blocked state when window.open returns null", () => {
        const { host, listenerCount } = createMockHost("https://vincedelmas.github.io/MyLists-Import/", null);
        const states: HandoffState[] = [];

        startMyListsHandoff(sampleFile, s => states.push(s), { host });

        expect(states).toEqual([{ status: "blocked", filename: sampleFile.filename }]);
        expect(listenerCount()).toBe(0);
    });
});
