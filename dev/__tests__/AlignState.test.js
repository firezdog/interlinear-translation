const { AlignState } = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")

function definition(text) {
    return { transliteration: `tl:${text}`, translation: `tr:${text}` }
}

function align(text, entries, glosses = [], overrides) {
    const context = fakeContext(text, {
        rows: {
            tokens: new Map(entries),
            glosses,
            malformed: [],
            duplicates: 0,
        },
        ...overrides,
    })
    const outcome = new AlignState().run(context)
    return { outcome, context }
}

function ownerTranslations({ context }) {
    return context.owners.map((owner) => owner?.translation ?? null)
}

describe("AlignState", () => {
    it("expands sorted start indices into character ownership", () => {
        const result = align("ab cd", [
            [3, definition("cd")],
            [0, definition("ab")],
        ])
        expect(result.outcome).toBe("passed")
        expect(ownerTranslations(result)).toEqual([
            "tr:ab",
            "tr:ab",
            "tr:ab",
            "tr:cd",
            "tr:cd",
        ])
    })

    it("passes gloss spans through directly", () => {
        const glosses = [{ start: 3, end: 4, content: "a note" }]
        const { context } = align("ab cd", [[0, definition("ab")]], glosses)
        expect(context.glossSpans).toEqual(glosses)
    })

    it("passes when at most 10% of required characters are uncovered at the start", () => {
        const { outcome } = align("a bcdefghij", [[2, definition("bcdefghij")]])
        expect(outcome).toBe("passed")
    })

    it("asks again when more than 10% of required characters are uncovered", () => {
        const { outcome, context } = align("ab cdefghij", [
            [3, definition("cdefghij")],
        ])
        expect(outcome).toBe("retry")
        expect(context.contents.at(-1).parts[0].text).toContain(
            "Uncovered: 0:a 1:b\n"
        )
    })
})
