/** Build-time public path (webpack DefinePlugin / CI PUBLIC_PATH). */
declare namespace NodeJS {
    interface ProcessEnv {
        PUBLIC_PATH?: string;
        /** Persistence backend: "indexeddb" (default) or "server" (stub). */
        PASSAGE_STORE?: string;
    }
}

declare const process: {
    env: {
        PUBLIC_PATH?: string;
        PASSAGE_STORE?: string;
        [key: string]: string | undefined;
    };
};
