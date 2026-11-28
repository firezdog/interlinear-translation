import { PassageStore } from "@/clients/types";
import { IndexedDbPassageStore } from "@/clients/indexedDbPassageStore";
import { ServerPassageStore } from "@/clients/serverPassageStore";

let instance: PassageStore | null = null;

function createPassageStore(): PassageStore {
    const kind = process.env.PASSAGE_STORE ?? "indexeddb";
    if (kind === "server") {
        return new ServerPassageStore();
    }
    return new IndexedDbPassageStore();
}

function getPassageStore(): PassageStore {
    if (!instance) {
        instance = createPassageStore();
    }
    return instance;
}

/** Test helper: drop the cached factory instance so env changes take effect. */
function resetPassageStoreForTests(): void {
    instance = null;
}

export { getPassageStore, resetPassageStoreForTests };
