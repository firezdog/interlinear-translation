const { ParseState } = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")

function parse(raw, overrides) {
    const context = fakeContext("床前 明月", { raw, ...overrides })
    const outcome = new ParseState().run(context)
    return { outcome, context, rows: context.rows }
}

describe("ParseState", () => {
    it("reads token and gloss rows", () => {
        const { outcome, rows } = parse(
            "T | 0-1 | 床前 | chuángqián | before the bed\nG | 0-1 | a note"
        )
        expect(outcome).toBe("passed")
        expect(rows.tokens).toEqual([
            {
                start: 0,
                end: 1,
                text: "床前",
                transliteration: "chuángqián",
                translation: "before the bed",
            },
        ])
        expect(rows.glosses).toEqual([{ start: 0, end: 1, content: "a note" }])
    })

    it("accepts a single index, blank annotations, and outer pipes", () => {
        const { rows } = parse("T | 3 | 明\n| T | 4-4 | 月 | yuè | moon |")
        expect(rows.tokens).toEqual([
            { start: 3, end: 3, text: "明", transliteration: "", translation: "" },
            {
                start: 4,
                end: 4,
                text: "月",
                transliteration: "yuè",
                translation: "moon",
            },
        ])
    })

    it("keeps extra pipes in the last column", () => {
        const { rows } = parse("T | 0 | 床 | chuáng | bed | couch\nG | 0 | a | b")
        expect(rows.tokens[0].translation).toBe("bed | couch")
        expect(rows.glosses[0].content).toBe("a | b")
    })

    it("reads the prompt's space marker as a space", () => {
        const { rows } = parse("T | 0-3 | 床前␠明 | |")
        expect(rows.tokens[0].text).toBe("床前 明")
    })

    it("ignores fences and blank lines, and skips malformed rows", () => {
        const { outcome, rows } = parse(
            [
                "```text",
                "",
                "Here are the rows:",
                "T | x-y | 床 | |",
                "T | 4-3 | 明月 | |",
                "T | 0-1 | 床前 | |",
                "```",
            ].join("\n")
        )
        expect(outcome).toBe("passed")
        expect(rows.tokens.map((t) => t.text)).toEqual(["床前"])
        expect(rows.malformed).toHaveLength(3)
    })

    it("asks again when there are no token rows, then gives up", () => {
        const first = parse('{"segments": []}')
        expect(first.outcome).toBe("retry")
        expect(first.context.contents.at(-1).parts[0].text).toMatch(
            /no readable token rows/
        )

        const last = parse('{"segments": []}', { attempts: 2 })
        expect(last.outcome).toBe("failed")
        expect(last.context.failure).toBe("invalid_output")
    })
})
