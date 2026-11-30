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

/**
 * Max original-script characters for the default line-study window.
 * Roughly a short sentence; keeps the expand lean on long prose segments.
 */
const STUDY_WINDOW_MAX_CHARS = 40;

/**
 * Grow a token window around `centerIdx` within `tokens` (segment order)
 * until adding another neighbor would exceed STUDY_WINDOW_MAX_CHARS.
 */
function growStudyWindow(tokens: Token[], centerIdx: number): Token[] {
    if (tokens.length === 0) return [];
    let lo = centerIdx;
    let hi = centerIdx;
    const span = (left: number, right: number) =>
        tokens[right].charEnd - tokens[left].charStart;

    while (true) {
        const canLeft = lo > 0;
        const canRight = hi < tokens.length - 1;
        if (!canLeft && !canRight) break;

        if (canLeft && canRight) {
            const leftSpan = span(lo - 1, hi);
            const rightSpan = span(lo, hi + 1);
            const leftFits = leftSpan <= STUDY_WINDOW_MAX_CHARS;
            const rightFits = rightSpan <= STUDY_WINDOW_MAX_CHARS;
            if (!leftFits && !rightFits) break;
            if (leftFits && rightFits) {
                const center = tokens[centerIdx];
                const leftRoom = center.charStart - tokens[lo].charStart;
                const rightRoom = tokens[hi].charEnd - center.charEnd;
                if (leftRoom <= rightRoom) lo -= 1;
                else hi += 1;
            } else if (leftFits) {
                lo -= 1;
            } else {
                hi += 1;
            }
        } else if (canLeft) {
            if (span(lo - 1, hi) > STUDY_WINDOW_MAX_CHARS) break;
            lo -= 1;
        } else {
            if (span(lo, hi + 1) > STUDY_WINDOW_MAX_CHARS) break;
            hi += 1;
        }
    }
    return tokens.slice(lo, hi + 1);
}

/**
 * Tokens for Line study: focused gloss/selection span, else a sentence-sized
 * character window around the selected token within its segment.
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
    return growStudyWindow(tokens, centerIdx);
}

export {
    projectPassage,
    studyTokensFor,
    STUDY_WINDOW_MAX_CHARS,
};
