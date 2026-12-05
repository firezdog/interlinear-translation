import { Passage } from "@/passage/types";
import { validatePassageJson } from "@/passage/validatePassageSchema";

function assertPassage(data: unknown): Passage {
    const result = validatePassageJson(data);
    if (!result.ok) {
        throw new Error(result.errors);
    }
    return data as Passage;
}

export { assertPassage };
