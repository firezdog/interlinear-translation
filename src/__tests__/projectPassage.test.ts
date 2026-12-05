import { indexPassage } from "@/passage/indexPassage";
import {
    projectPassage,
    studyTokensFor,
    STUDY_CONTEXT_RADIUS,
} from "@/passage/projectPassage";
import { Passage } from "@/passage/types";

const poem: Passage = {
    offset: 0,
    length: 6,
    segments: [
        { label: "1", text: "床前 明月 光，", start: 0, end: 2 },
        { label: "2", text: "疑是 地上 霜。", start: 3, end: 5 },
    ],
    tokens: [
        {
            offset: 0,
            content: "床前",
            charStart: 0,
            charEnd: 2,
            transliteration: "chuángqián",
            translation: "before the bed",
        },
        {
            offset: 1,
            content: "明月",
            charStart: 3,
            charEnd: 5,
            transliteration: "míngyuè",
            translation: "bright moon",
        },
        {
            offset: 2,
            content: "光",
            charStart: 6,
            charEnd: 7,
            transliteration: "guāng",
            translation: "light",
        },
        {
            offset: 3,
            content: "疑是",
            charStart: 0,
            charEnd: 2,
            transliteration: "yísì",
            translation: "suspect it is",
        },
        {
            offset: 4,
            content: "地上",
            charStart: 3,
            charEnd: 5,
            transliteration: "dìshàng",
            translation: "on the ground",
        },
        {
            offset: 5,
            content: "霜",
            charStart: 6,
            charEnd: 7,
            transliteration: "shuāng",
            translation: "frost",
        },
    ],
    glosses: [{ id: "moon", start: 1, end: 1, content: "moon" }],
};

describe("projectPassage", () => {
    it("emits text gaps and token runs for a segment", () => {
        const { paragraphs } = projectPassage(indexPassage(poem));
        expect(paragraphs).toHaveLength(2);
        const runs = paragraphs[0].runs;
        expect(runs[0]).toEqual({ type: "token", token: poem.tokens[0] });
        expect(runs[1]).toEqual({ type: "text", value: " " });
        expect(runs[2]).toEqual({ type: "token", token: poem.tokens[1] });
        expect(runs[3]).toEqual({ type: "text", value: " " });
        expect(runs[4]).toEqual({ type: "token", token: poem.tokens[2] });
        expect(runs[5]).toEqual({ type: "text", value: "，" });
    });
});

describe("studyTokensFor", () => {
    const index = indexPassage(poem);

    it("returns the whole short line when it fits the study window", () => {
        const tokens = studyTokensFor(index, 1, null);
        expect(tokens.map((t) => t.offset)).toEqual([0, 1, 2]);
    });

    it("returns gloss span tokens when a gloss is focused", () => {
        const tokens = studyTokensFor(index, 1, poem.glosses[0]);
        expect(tokens.map((t) => t.offset)).toEqual([1]);
    });

    it("returns empty when nothing is selected", () => {
        expect(studyTokensFor(index, -1, null)).toEqual([]);
    });

    it("windows long prose to ±radius around the selection", () => {
        const text =
            "春眠不觉晓处处闻啼鸟夜来风雨声花落知多少" +
            "床前明月光疑是地上霜举头望明月低头思故乡" +
            "关关雎鸠在河之洲窈窕淑女君子好逑";
        const tokens: Passage["tokens"] = Array.from(text).map((ch, i) => ({
            offset: i,
            content: ch,
            charStart: i,
            charEnd: i + 1,
            transliteration: "",
            translation: "",
        }));
        expect(tokens.length).toBeGreaterThan(STUDY_CONTEXT_RADIUS * 2 + 1);
        const prose: Passage = {
            offset: 0,
            length: tokens.length,
            segments: [{ text, start: 0, end: tokens.length - 1 }],
            tokens,
            glosses: [],
        };
        const proseIndex = indexPassage(prose);
        // "风" in 夜来风雨声 — well inside the first half.
        const mid = text.indexOf("风");
        const windowed = studyTokensFor(proseIndex, mid, null);
        expect(windowed.map((t) => t.offset)).toEqual(
            tokens
                .slice(mid - STUDY_CONTEXT_RADIUS, mid + STUDY_CONTEXT_RADIUS + 1)
                .map((t) => t.offset)
        );
        expect(windowed).toHaveLength(STUDY_CONTEXT_RADIUS * 2 + 1);
        expect(windowed.some((t) => t.offset === mid)).toBe(true);
        expect(windowed.length).toBeLessThan(tokens.length);

        const nearStart = studyTokensFor(proseIndex, 2, null);
        expect(nearStart.map((t) => t.offset)).toEqual(
            tokens.slice(0, 2 + STUDY_CONTEXT_RADIUS + 1).map((t) => t.offset)
        );
    });
});
