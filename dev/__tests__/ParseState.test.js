const { ParseState } = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")

function parse(raw, overrides) {
    const context = fakeContext("床前 明月", { raw, ...overrides })
    const outcome = new ParseState().run(context)
    return { outcome, context, rows: context.rows }
}

describe("ParseState", () => {
    it("reads filled cells, definitions, and gloss rows", () => {
        const { outcome, rows } = parse(
            [
                "0=1, 1=1, 2=1, 3=2, 4=2",
                "T | 1 | chuángqián | before the bed",
                "T | 2 | míngyuè | bright moon",
                "G | 2 | a note",
            ].join("\n")
        )
        expect(outcome).toBe("passed")
        expect(rows.cells).toEqual(
            new Map([
                [0, 1],
                [1, 1],
                [2, 1],
                [3, 2],
                [4, 2],
            ])
        )
        expect(rows.definitions.get(1)).toEqual({
            transliteration: "chuángqián",
            translation: "before the bed",
        })
        expect(rows.glosses).toEqual([{ start: 2, end: 2, content: "a note" }])
    })

    it("keeps blank annotations and extra pipes in the last column", () => {
        const { rows } = parse("0=1\nT | 1 |  | bed | couch\nG | 1-1 | a | b")
        expect(rows.definitions.get(1)).toEqual({
            transliteration: "",
            translation: "bed | couch",
        })
        expect(rows.glosses).toEqual([{ start: 1, end: 1, content: "a | b" }])
    })

    it("lets the first value for a cell win", () => {
        const { rows } = parse("0=1, 1=1\n0=2, 5=2")
        expect(rows.cells.get(0)).toBe(1)
        expect(rows.cells.get(5)).toBe(2)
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
                "0=1, 1=1",
                "```",
            ].join("\n")
        )
        expect(outcome).toBe("passed")
        expect(rows.cells.size).toBe(2)
        expect(rows.malformed).toHaveLength(3)
    })

    it("asks again when there are no filled cells, then gives up", () => {
        const first = parse("T | 1 | chuáng | bed")
        expect(first.outcome).toBe("retry")
        expect(first.context.contents.at(-1).parts[0].text).toMatch(
            /no filled cells/
        )

        const last = parse("T | 1 | chuáng | bed", { attempts: 2 })
        expect(last.outcome).toBe("failed")
        expect(last.context.failure).toBe("invalid_output")
    })
})
