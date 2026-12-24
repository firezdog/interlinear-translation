const { AlignState } = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")

function definition(text) {
    return { transliteration: `tl:${text}`, translation: `tr:${text}` }
}

/** counters[i] is the counter filled into cell i, or null when left blank. */
function align(text, counters, defs, glosses = [], overrides) {
    const cells = new Map()
    counters.forEach((counter, i) => {
        if (counter !== null) cells.set(i, counter)
    })
    const context = fakeContext(text, {
        rows: { cells, definitions: new Map(defs), glosses, malformed: [], duplicates: 0 },
        ...overrides,
    })
    const outcome = new AlignState().run(context)
    return { outcome, context }
}

function ownerTranslations({ context }) {
    return context.owners.map((owner) => owner?.translation ?? null)
}

describe("AlignState", () => {
    it("gives each character to the token named in its cell", () => {
        const result = align(
            "ab cd",
            [1, 1, 1, 2, 2],
            [
                [1, definition("ab")],
                [2, definition("cd")],
            ]
        )
        expect(result.outcome).toBe("passed")
        expect(ownerTranslations(result)).toEqual([
            "tr:ab",
            "tr:ab",
            "tr:ab",
            "tr:cd",
            "tr:cd",
        ])
    })

    it("converts gloss counter ranges to character spans", () => {
        const { context } = align(
            "ab cd",
            [1, 1, 1, 2, 2],
            [
                [1, definition("ab")],
                [2, definition("cd")],
            ],
            [
                { start: 2, end: 2, content: "a note" },
                { start: 9, end: 9, content: "nowhere" },
            ]
        )
        expect(context.glossSpans).toEqual([
            { start: 3, end: 4, content: "a note" },
        ])
    })

    it("passes when at most 10% of required characters are unfilled", () => {
        const { outcome } = align(
            "abcdefghi j!",
            [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
            [[1, definition("abcdefghi")]]
        )
        expect(outcome).toBe("passed")
    })

    it("asks again above that, listing the missing characters", () => {
        const { outcome, context } = align(
            "abcdefgh ij!",
            [1, 1, 1, 1, 1, 1, 1, 1, 1],
            [[1, definition("abcdefgh")]]
        )
        expect(outcome).toBe("retry")
        expect(context.contents.at(-1).parts[0].text).toContain(
            "Missing: 9:i 10:j\n"
        )
    })

    it("asks again when a counter has no definition", () => {
        const { outcome, context } = align(
            "abcd",
            [1, 1, 2, 2],
            [[1, definition("ab")]]
        )
        expect(outcome).toBe("retry")
        expect(context.contents.at(-1).parts[0].text).toContain(
            "Missing definitions: 2\n"
        )
    })

    it("asks again when a counter is reused for separate tokens", () => {
        const { outcome, context } = align(
            "abcd",
            [1, 1, 2, 1],
            [
                [1, definition("ab")],
                [2, definition("c")],
            ]
        )
        expect(outcome).toBe("retry")
        expect(context.contents.at(-1).parts[0].text).toContain(
            "Reused counters: 1\n"
        )
    })
})
