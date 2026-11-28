import { PassageListItem, PassageStore } from "@/clients/types";

const NOT_IMPLEMENTED = "notImplemented";

class ServerPassageStore implements PassageStore {
    list(): Promise<PassageListItem[]> {
        return Promise.reject(new Error(NOT_IMPLEMENTED));
    }

    read(
        ...args: Parameters<PassageStore["read"]>
    ): ReturnType<PassageStore["read"]> {
        void args;
        return Promise.reject(new Error(NOT_IMPLEMENTED));
    }

    write(
        ...args: Parameters<PassageStore["write"]>
    ): ReturnType<PassageStore["write"]> {
        void args;
        return Promise.reject(new Error(NOT_IMPLEMENTED));
    }
}

export { ServerPassageStore };
