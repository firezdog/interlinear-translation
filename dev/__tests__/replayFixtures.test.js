const fs = require("fs")
const path = require("path")
const {
    AlignState,
    AssembleState,
    ParseState,
    ValidateState,
} = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")

const PASSAGES_DIR = path.join(__dirname, "..", "eval", "passages")
const FIXTURES_DIR = path.join(__dirname, "..", "eval", "fixtures")

function listFixtures() {
    if (!fs.existsSync(FIXTURES_DIR)) return []
    return fs
        .readdirSync(FIXTURES_DIR)
        .filter((f) => f.endsWith(".txt"))
        .sort()
        .map((f) => f.slice(0, -4))
}

function replay(text, raw) {
    const context = fakeContext(text, { raw, maxAttempts: 1 })
    const states = [
        new ParseState(),
        new AlignState(),
        new AssembleState(),
        new ValidateState(),
    ]
    for (const state of states) {
        const outcome = state.run(context)
        if (outcome !== "passed") return { ok: false, state: state.name, context }
    }
    return { ok: true, context }
}

describe("recorded eval fixtures", () => {
    const fixtures = listFixtures()

    if (fixtures.length === 0) {
        it("has no recorded fixtures yet", () => {
            expect(fixtures).toEqual([])
        })
        return
    }

    it.each(fixtures)("replays %s through Parse -> Align -> Assemble -> Validate", (id) => {
        const text = fs
            .readFileSync(path.join(PASSAGES_DIR, `${id}.txt`), "utf8")
            .trim()
        const raw = fs.readFileSync(path.join(FIXTURES_DIR, `${id}.txt`), "utf8")
        const result = replay(text, raw)
        expect(result.ok).toBe(true)
        expect(result.context.passage.tokens.length).toBeGreaterThan(0)
    })
})
