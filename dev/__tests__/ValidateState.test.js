const { ValidateState } = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")
const good = require("../../public/passages/jing-ye-si/1.json")

const SOURCE = good.segments.map((s) => s.text).join("\n")

function validate(passage, text = SOURCE) {
    const context = fakeContext(text, { passage })
    const outcome = new ValidateState().run(context)
    return { outcome, feedback: context.contents.at(-1)?.parts[0].text }
}

describe("ValidateState", () => {
    it("passes a good passage", () => {
        expect(validate(good).outcome).toBe("passed")
    })

    it.each([
        ["schema", { ...good, tokens: undefined }, SOURCE],
        ["invariants", { ...good, length: 99 }, SOURCE],
        ["source fidelity", good, "春眠不覺曉"],
    ])("asks again when %s checks fail", (label, passage, text) => {
        const { outcome, feedback } = validate(passage, text)
        expect(outcome).toBe("retry")
        expect(feedback).toContain(`failed ${label} checks`)
    })
})
