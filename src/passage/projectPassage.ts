import type { PassageIndex } from "@/passage/indexPassage";
import { Segment, Token } from "@/passage/types";

export type TextRun = { type: "text"; value: string };
export type TokenRun = { type: "token"; token: Token };
export type Run = TextRun | TokenRun;

export type ProjectedParagraph = {
    label?: string;
    segment: Segment;
    runs: Run[];
    /** Token runs only, for transliteration subline. */
    tokenRuns: TokenRun[];
};

export type ProjectedPassage = {
    paragraphs: ProjectedParagraph[];
};

/**
 * Project each segment into contiguous text/token runs.
 * Membership via TokenId range on the index; walk is left-to-right by CharPos.
 */
function projectPassage(index: PassageIndex): ProjectedPassage {
    const { passage } = index;
    const paragraphs = passage.segments.map((segment) => {
        const tokens = index
            .tokensInRange(segment.start, segment.end)
            .sort((a, b) => a.charStart - b.charStart);
        const runs: Run[] = [];
        let cursor = 0;
        for (const token of tokens) {
            if (token.charStart > cursor) {
                runs.push({
                    type: "text",
                    value: segment.text.slice(cursor, token.charStart),
                });
            }
            runs.push({ type: "token", token });
            cursor = token.charEnd;
        }
        if (cursor < segment.text.length) {
            runs.push({ type: "text", value: segment.text.slice(cursor) });
        }
        return {
            label: segment.label,
            segment,
            runs,
            tokenRuns: runs.filter((r): r is TokenRun => r.type === "token"),
        };
    });
    return { paragraphs };
}

export { projectPassage };
