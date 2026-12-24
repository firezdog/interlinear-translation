const { AlignState } = require("../aiPassage/states")
const { fakeContext, tokenRow } = require("../testing/fakeContext")

function align(text, tokens, overrides) {
    const context = fakeContext(text, {
        rows: { tokens, glosses: [] },
        ...overrides,
    })
    const outcome = new AlignState().run(context)
    return { outcome, context }
}

/** Owners as readable text: the owning row's text per character. */
function ownerTexts({ context }) {
    return context.owners.map((row) => row?.text ?? null)
}

describe("AlignState", () => {
    it("gives each character to the row that names it", () => {
        const result = align("ab cd", [tokenRow(0, "ab"), tokenRow(3, "cd")])
        expect(result.outcome).toBe("passed")
        expect(ownerTexts(result)).toEqual(["ab", "ab", null, "cd", "cd"])
    })

    it("corrects shifted numbers using the repeated text", () => {
        const result = align("ab cd", [tokenRow(1, "ab"), tokenRow(4, "cd")])
        expect(ownerTexts(result)).toEqual(["ab", "ab", null, "cd", "cd"])
    })

    it("places repeated words at the nearest occurrence", () => {
        const first = tokenRow(1, "la")
        const second = tokenRow(4, "la")
        const { context } = align("la la", [second, first])
        expect(context.owners[0]).toBe(first)
        expect(context.owners[3]).toBe(second)
    })

    it("lets the first row keep characters that a later row also names", () => {
        const result = align("abc", [tokenRow(0, "ab"), tokenRow(1, "bc")])
        expect(ownerTexts(result)).toEqual(["ab", "ab", "bc"])
    })

    it("accepts the stated span when the echoed text only drops spaces or diacritics", () => {
        const result = align("尋 西山", [
            {
                start: 0,
                end: 3,
                text: "尋西山",
                transliteration: "xún xīshān",
                translation: "seek Xishan",
            },
        ])
        expect(result.outcome).toBe("passed")
        expect(ownerTexts(result)).toEqual(["尋西山", "尋西山", "尋西山", "尋西山"])
    })

    it("passes when at most 10% of required characters are unclaimed", () => {
        const { outcome } = align("abcdefghi j!", [tokenRow(0, "abcdefghi")])
        expect(outcome).toBe("passed")
    })

    it("asks again above that, listing the missing characters", () => {
        const { outcome, context } = align("abcdefgh ij!", [
            tokenRow(0, "abcdefgh"),
            tokenRow(9, "zz"),
        ])
        expect(outcome).toBe("retry")
        expect(context.contents.at(-1).parts[0].text).toContain(
            "Missing: 9:i 10:j\n"
        )
    })
})
