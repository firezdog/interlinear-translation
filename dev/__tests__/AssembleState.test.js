const { SourceIndex } = require("../aiPassage/SourceIndex")
const { claim } = require("../aiPassage/states/AlignState")
const { AssembleState } = require("../aiPassage/states")
const { checkPassageInvariants } = require("../../src/passage/checkPassageInvariants")
const { validatePassageJson } = require("../../src/passage/validatePassageSchema")
const { fakeContext, tokenRow } = require("../testing/fakeContext")

/** Assemble with each row placed exactly where it says it is. */
function assemble(text, tokens, glosses = []) {
    const { length } = new SourceIndex(text)
    const placements = tokens.map((row) => ({
        row,
        start: row.start,
        end: row.end + 1,
    }))
    const context = fakeContext(text, {
        rows: { tokens, glosses },
        owners: claim(placements, length),
    })
    expect(new AssembleState().run(context)).toBe("passed")
    return context.passage
}

const contents = (passage) => passage.tokens.map((t) => t.content)

describe("AssembleState", () => {
    it("leaves unassigned punctuation in the segment text", () => {
        const passage = assemble("ab, cd.", [tokenRow(0, "ab"), tokenRow(4, "cd")])
        expect(contents(passage)).toEqual(["ab", "cd"])
        expect(passage.segments).toEqual([{ text: "ab, cd.", start: 0, end: 1 }])
    })

    it("keeps punctuation the model put in a token", () => {
        const passage = assemble("don't", [tokenRow(0, "don't")])
        expect(contents(passage)).toEqual(["don't"])
    })

    it("splits a token at a line break and keeps its annotation on both", () => {
        const passage = assemble("ab\ncd", [tokenRow(0, "abcd")])
        expect(contents(passage)).toEqual(["ab", "cd"])
        expect(passage.tokens.map((t) => t.translation)).toEqual([
            "tr:abcd",
            "tr:abcd",
        ])
        expect(passage.segments.map((s) => [s.start, s.end])).toEqual([
            [0, 0],
            [1, 1],
        ])
    })

    it("fills missed words with blank tokens", () => {
        const passage = assemble("ab cd, ef", [tokenRow(0, "ab")])
        expect(contents(passage)).toEqual(["ab", "cd", "ef"])
        expect(passage.tokens[1].translation).toBe("")
    })

    it("gives a punctuation-only line a token", () => {
        const passage = assemble("ab\n* * *", [tokenRow(0, "ab")])
        expect(contents(passage)).toEqual(["ab", "*", "*", "*"])
    })

    it("maps gloss characters to tokens and drops glosses that touch none", () => {
        const passage = assemble(
            "ab, cd ef",
            [tokenRow(0, "ab"), tokenRow(4, "cd"), tokenRow(7, "ef")],
            [
                { start: 2, end: 2, content: "comma" },
                { start: 5, end: 7, content: "cd ef" },
                { start: 90, end: 99, content: "nowhere" },
            ]
        )
        expect(passage.glosses).toEqual([
            { id: "g-0", start: 1, end: 2, content: "cd ef" },
        ])
    })

    it("numbers by code point but slices by UTF-16", () => {
        const passage = assemble("𠮷野 家", [tokenRow(0, "𠮷野"), tokenRow(3, "家")])
        expect(contents(passage)).toEqual(["𠮷野", "家"])
        expect(passage.tokens.map((t) => [t.charStart, t.charEnd])).toEqual([
            [0, 3],
            [4, 5],
        ])
    })

    it("holds its guarantees for arbitrary placements", () => {
        const text = "ab, cd  ef.\n* * *\n𠮷野 家!\n x'y "
        const source = new SourceIndex(text)
        // Seeded, so a failure is reproducible.
        let seed = 1
        const random = (n) => {
            seed = (seed * 48271) % 2147483647
            return seed % n
        }

        for (let run = 0; run < 500; run++) {
            const rows = Array.from({ length: random(8) }, () => {
                const start = random(source.length)
                const end = Math.min(start + random(6), source.length - 1)
                const chars = source.chars.slice(start, end + 1)
                return tokenRow(start, chars.map((c) => c.char).join(""))
            })
            const passage = assemble(text, rows)

            expect(validatePassageJson(passage).errors).toBeNull()
            // Tokens are in order, never overlap, and match their source slice.
            expect(checkPassageInvariants(passage).errors).toBeNull()

            const uncovered = source.lines.flatMap((line, i) => {
                const { start, end } = passage.segments[i]
                const tokens = passage.tokens.slice(start, end + 1)
                return line.chars.filter(
                    (c) =>
                        c.required &&
                        !tokens.some(
                            (t) =>
                                t.charStart <= c.charStart &&
                                t.charEnd >= c.charEnd
                        )
                )
            })
            expect(uncovered).toEqual([])
        }
    })
})
