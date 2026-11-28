import { IDBFactory } from "fake-indexeddb";
import { getPassageStore, resetPassageStoreForTests } from "@/clients/passageStore";
import { IndexedDbPassageStore } from "@/clients/indexedDbPassageStore";
import { ServerPassageStore } from "@/clients/serverPassageStore";

// fake-indexeddb uses structuredClone; jsdom does not provide it.
if (typeof globalThis.structuredClone !== "function") {
    globalThis.structuredClone = <T>(value: T): T =>
        JSON.parse(JSON.stringify(value)) as T;
}

const validPassage = {
    offset: 0,
    length: 1,
    segments: [{ text: "a", start: 0, end: 0 }],
    tokens: [
        {
            offset: 0,
            content: "a",
            charStart: 0,
            charEnd: 1,
            transliteration: "a",
            translation: "a",
        },
    ],
    glosses: [{ id: "g1", start: 0, end: 0, content: "gloss" }],
};

const catalogSeed = [
    { key: "oku-no-hosomichi", name: "Oku No Hosomichi" },
    { key: "ovid", name: "Ovid's Metamorphoses" },
];

describe("IndexedDbPassageStore", () => {
    const fetchMock = jest.fn();
    const originalPublicPath = process.env.PUBLIC_PATH;

    beforeEach(() => {
        // Fresh in-memory factory so open connections from prior tests cannot leak.
        globalThis.indexedDB = new IDBFactory();
        fetchMock.mockReset();
        global.fetch = fetchMock as unknown as typeof fetch;
        delete process.env.PUBLIC_PATH;
    });

    afterEach(() => {
        jest.restoreAllMocks();
        if (originalPublicPath === undefined) {
            delete process.env.PUBLIC_PATH;
        } else {
            process.env.PUBLIC_PATH = originalPublicPath;
        }
    });

    it("seeds catalog from index.json when empty, then serves from IDB", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            json: async () => catalogSeed,
        });

        const store = new IndexedDbPassageStore();
        const first = await store.list();
        expect(first).toEqual(catalogSeed);
        expect(fetchMock).toHaveBeenCalledWith("/passages/index.json");

        fetchMock.mockClear();
        const second = await store.list();
        expect(second).toEqual(catalogSeed);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("seeds a missing passage on read, then serves from IDB", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            json: async () => validPassage,
        });

        const store = new IndexedDbPassageStore();
        const first = await store.read("oku-no-hosomichi", 1);
        expect(first).toEqual(validPassage);
        expect(fetchMock).toHaveBeenCalledWith("/passages/oku-no-hosomichi/1.json");

        fetchMock.mockClear();
        const second = await store.read("oku-no-hosomichi", 1);
        expect(second).toEqual(validPassage);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("write round-trips a passage and upserts catalog when meta.name is set", async () => {
        const store = new IndexedDbPassageStore();

        await store.write("my-passage", 1, validPassage, { name: "My Passage" });

        expect(await store.read("my-passage", 1)).toEqual(validPassage);
        expect(await store.list()).toEqual([{ key: "my-passage", name: "My Passage" }]);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("write without meta.name does not seed catalog", async () => {
        fetchMock.mockResolvedValueOnce({
            ok: true,
            json: async () => catalogSeed,
        });

        const store = new IndexedDbPassageStore();
        await store.write("orphan", 1, validPassage);
        expect(await store.list()).toEqual(catalogSeed);
        expect(fetchMock).toHaveBeenCalledWith("/passages/index.json");
    });

    it("prefixes seed URLs with PUBLIC_PATH", async () => {
        process.env.PUBLIC_PATH = "/interlinear-translation/";
        fetchMock.mockResolvedValueOnce({
            ok: true,
            json: async () => catalogSeed,
        });

        const store = new IndexedDbPassageStore();
        await store.list();

        expect(fetchMock).toHaveBeenCalledWith(
            "/interlinear-translation/passages/index.json"
        );
    });

    it("throws when catalog seed fetch fails", async () => {
        fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ([]) });

        const store = new IndexedDbPassageStore();
        await expect(store.list()).rejects.toThrow("failed to load passage catalog");
    });

    it("throws when passage seed fetch fails", async () => {
        fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });

        const store = new IndexedDbPassageStore();
        await expect(store.read("missing", 1)).rejects.toThrow("failed to load passage");
    });
});

describe("getPassageStore", () => {
    const originalKind = process.env.PASSAGE_STORE;

    afterEach(() => {
        resetPassageStoreForTests();
        if (originalKind === undefined) {
            delete process.env.PASSAGE_STORE;
        } else {
            process.env.PASSAGE_STORE = originalKind;
        }
    });

    it("defaults to IndexedDbPassageStore", () => {
        delete process.env.PASSAGE_STORE;
        resetPassageStoreForTests();
        expect(getPassageStore()).toBeInstanceOf(IndexedDbPassageStore);
    });

    it("returns ServerPassageStore when PASSAGE_STORE=server", () => {
        process.env.PASSAGE_STORE = "server";
        resetPassageStoreForTests();
        expect(getPassageStore()).toBeInstanceOf(ServerPassageStore);
    });
});

describe("ServerPassageStore", () => {
    it("rejects all methods with notImplemented", async () => {
        const store = new ServerPassageStore();
        await expect(store.list()).rejects.toThrow("notImplemented");
        await expect(store.read("k", 1)).rejects.toThrow("notImplemented");
        await expect(store.write("k", 1, validPassage)).rejects.toThrow("notImplemented");
    });
});
