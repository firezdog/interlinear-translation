import { Passage } from "@/passage/types";

export type PassageListItem = { key: string; name: string };

export interface PassageStore {
    list(): Promise<PassageListItem[]>;
    read(key: string, page: number): Promise<Passage>;
    write(
        key: string,
        page: number,
        passage: Passage,
        meta?: { name?: string }
    ): Promise<void>;
}

export type PassageCreateClientId = "ai" | "local";

export type TokenizeMode = "whitespace" | "cjv";

export type PassageCreateInput = {
    text: string;
    title?: string;
    /** Required by the local client; ignored by AI. */
    mode?: TokenizeMode;
};

export interface PassageCreateClient {
    readonly id: PassageCreateClientId;
    readonly label: string;
    readonly submittingLabel: string;
    create(input: PassageCreateInput): Promise<Passage>;
}
