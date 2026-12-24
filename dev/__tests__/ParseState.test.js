const { ParseState } = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")

function parse(raw, overrides) {
    const context = fakeContext("床前 明月", { raw, ...overrides })
    const outcome = new ParseState().run(context)
    return { outcome, context, rows: context.rows }
}

describe("ParseState", () => {
    it("reads token boundary rows and gloss rows", () => {
        const { outcome, rows } = parse(
            [
                "T | 0 | chuángqián | before the bed",
                "T | 3 | míngyuè | bright moon",
                "G | 3 | a note",
            ].join("\n")
        )
        expect(outcome).toBe("passed")
        expect(rows.tokens).toEqual(
            new Map([
                [0, { transliteration: "chuángqián", translation: "before the bed" }],
                [3, { transliteration: "míngyuè", translation: "bright moon" }],
            ])
        )
        expect(rows.glosses).toEqual([{ start: 3, end: 3, content: "a note" }])
    })

    it("keeps blank annotations and extra pipes in the last column", () => {
        const { rows } = parse("T | 0 |  | bed | couch\nG | 0-3 | a | b")
        expect(rows.tokens.get(0)).toEqual({
            transliteration: "",
            translation: "bed | couch",
        })
        expect(rows.glosses).toEqual([{ start: 0, end: 3, content: "a | b" }])
    })

    it("lets the first token row for a startIndex win", () => {
        const { rows } = parse(
            "T | 0 | first | one\nT | 0 | second | two\nT | 3 | third | three"
        )
        expect(rows.tokens.get(0).translation).toBe("one")
        expect(rows.tokens.get(3).translation).toBe("three")
        expect(rows.duplicates).toBe(1)
    })

    it("ignores fences and blank lines, and skips malformed rows", () => {
        const { outcome, rows } = parse(
            [
                "```text",
                "",
                "Here is the table:",
                "T | x | chuáng | bed",
                "G | a-b | note",
                "T | 0 | chuáng | bed",
                "```",
            ].join("\n")
        )
        expect(outcome).toBe("passed")
        expect(rows.tokens.size).toBe(1)
        expect(rows.malformed).toHaveLength(3)
    })

    it("asks again when there are no token rows, then gives up", () => {
        const first = parse("G | 0 | a note")
        expect(first.outcome).toBe("retry")
        expect(first.context.contents.at(-1).parts[0].text).toMatch(
            /no token rows/
        )

        const last = parse("G | 0 | a note", { attempts: 2 })
        expect(last.outcome).toBe("failed")
        expect(last.context.failure).toBe("invalid_output")
    })
})
