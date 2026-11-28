/**
 * Browser PassageStore backed by IndexedDB.
 *
 * Two object stores:
 *   - catalog  — picker rows { key, name }, keyed by passage key
 *   - passages — full Passage bodies, keyed by "key/page"
 *
 * list/read fill empty stores from public/passages on first use (lazy seed).
 * write always goes to IndexedDB; if meta.name is set, the catalog row is
 * updated in the same transaction.
 */
import { Passage } from "@/passage/types";
import { assertPassage } from "@/passage/validatePassage";
import { publicAssetUrl } from "@/clients/basePath";
import { PassageListItem, PassageStore } from "@/clients/types";

const DB_NAME = "interlinear-passages";
const DB_VERSION = 1;
const PASSAGES_STORE = "passages";
const CATALOG_STORE = "catalog";

/** IndexedDB key for one page of a passage: "oku-no-hosomichi/1". */
function passageRecordKey(key: string, page: number): string {
    return `${key}/${page}`;
}

/** Turn an IDBRequest into a Promise (resolve on success, reject on error). */
function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
    });
}

/** Resolve when the transaction commits; reject on error or abort. */
function idbTransactionDone(tx: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    });
}

function isPassageListItem(value: unknown): value is PassageListItem {
    if (!value || typeof value !== "object") return false;
    const item = value as Record<string, unknown>;
    return typeof item.key === "string" && typeof item.name === "string";
}

class IndexedDbPassageStore implements PassageStore {
    /** One shared open; reused for the lifetime of this store instance. */
    private dbPromise: Promise<IDBDatabase> | null = null;

    /**
     * Open (or create) the database. On first open / version bump,
     * onupgradeneeded creates the catalog and passages object stores if missing.
     */
    private openDb(): Promise<IDBDatabase> {
        if (!this.dbPromise) {
            this.dbPromise = new Promise((resolve, reject) => {
                const request = indexedDB.open(DB_NAME, DB_VERSION);
                request.onupgradeneeded = () => {
                    const db = request.result;
                    if (!db.objectStoreNames.contains(PASSAGES_STORE)) {
                        db.createObjectStore(PASSAGES_STORE);
                    }
                    if (!db.objectStoreNames.contains(CATALOG_STORE)) {
                        db.createObjectStore(CATALOG_STORE, { keyPath: "key" });
                    }
                };
                request.onsuccess = () => resolve(request.result);
                request.onerror = () =>
                    reject(request.error ?? new Error("failed to open IndexedDB"));
            });
        }
        return this.dbPromise;
    }

    /**
     * Return the catalog for the passage picker.
     * 1. Read all catalog rows from IndexedDB.
     * 2. If any exist, return them.
     * 3. Otherwise fetch public/passages/index.json, validate shape, write each
     *    row into the catalog store, then return that list.
     */
    async list(): Promise<PassageListItem[]> {
        const db = await this.openDb();
        const existing = await idbRequest(
            db.transaction(CATALOG_STORE, "readonly").objectStore(CATALOG_STORE).getAll()
        );
        if (existing.length > 0) {
            return existing as PassageListItem[];
        }

        const response = await fetch(publicAssetUrl("passages/index.json"));
        if (!response.ok) {
            throw new Error("failed to load passage catalog");
        }
        const data: unknown = await response.json();
        if (!Array.isArray(data) || !data.every(isPassageListItem)) {
            throw new Error("invalid passage catalog");
        }

        const tx = db.transaction(CATALOG_STORE, "readwrite");
        const store = tx.objectStore(CATALOG_STORE);
        for (const item of data) {
            store.put(item);
        }
        await idbTransactionDone(tx);
        return data;
    }

    /**
     * Load one passage page.
     * 1. Look up "key/page" in the passages store.
     * 2. If found, schema-validate and return it.
     * 3. Otherwise fetch public/passages/{key}/{page}.json, validate, put into
     *    IndexedDB, then return it.
     */
    async read(key: string, page: number): Promise<Passage> {
        const db = await this.openDb();
        const recordKey = passageRecordKey(key, page);
        const cached = await idbRequest(
            db.transaction(PASSAGES_STORE, "readonly").objectStore(PASSAGES_STORE).get(recordKey)
        );
        if (cached !== undefined) {
            return assertPassage(cached);
        }

        const response = await fetch(publicAssetUrl(`passages/${key}/${page}.json`));
        if (!response.ok) {
            throw new Error("failed to load passage");
        }
        const passage = assertPassage(await response.json());

        const tx = db.transaction(PASSAGES_STORE, "readwrite");
        tx.objectStore(PASSAGES_STORE).put(passage, recordKey);
        await idbTransactionDone(tx);
        return passage;
    }

    /**
     * Persist a passage page. Always validates, then puts the body under
     * "key/page". If meta.name is provided, also upserts { key, name } in the
     * catalog in the same transaction (so the picker stays in sync).
     */
    async write(
        key: string,
        page: number,
        passage: Passage,
        meta?: { name?: string }
    ): Promise<void> {
        const validated = assertPassage(passage);
        const db = await this.openDb();
        const storeNames =
            meta?.name !== undefined ? [PASSAGES_STORE, CATALOG_STORE] : [PASSAGES_STORE];
        const tx = db.transaction(storeNames, "readwrite");
        tx.objectStore(PASSAGES_STORE).put(validated, passageRecordKey(key, page));
        if (meta?.name !== undefined) {
            tx.objectStore(CATALOG_STORE).put({ key, name: meta.name });
        }
        await idbTransactionDone(tx);
    }
}

export { IndexedDbPassageStore, DB_NAME };
