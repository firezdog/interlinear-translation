import type { PassageIndex } from "@/passage/indexPassage";
import { Gloss, Segment, Token, TokenId } from "@/passage/types";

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

/** Tokens before/after the selection included in Line study context. */
const STUDY_CONTEXT_RADIUS = 5;

/**
 * Tokens for Line study: focused gloss/selection span, else ±STUDY_CONTEXT_RADIUS
 * around the selected token within its segment (clamped to segment edges).
 */
function studyTokensFor(
    index: PassageIndex,
    selectedToken: TokenId,
    focusedGloss: Gloss | null
): Token[] {
    if (focusedGloss) {
        return index.tokensInRange(focusedGloss.start, focusedGloss.end);
    }
    if (selectedToken < 0) return [];
    const seg = index.segmentContaining(selectedToken);
    if (!seg) return [];
    const tokens = index
        .tokensInRange(seg.start, seg.end)
        .sort((a, b) => a.charStart - b.charStart);
    const centerIdx = tokens.findIndex((t) => t.offset === selectedToken);
    if (centerIdx < 0) return [];
    return tokens.slice(
        Math.max(0, centerIdx - STUDY_CONTEXT_RADIUS),
        centerIdx + STUDY_CONTEXT_RADIUS + 1
    );
}

export {
    projectPassage,
    studyTokensFor,
    STUDY_CONTEXT_RADIUS,
};
