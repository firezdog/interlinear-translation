const { AnnotateState } = require("../aiPassage/states")
const { fakeContext } = require("../testing/fakeContext")

describe("AnnotateState", () => {
    it("shows every character with an index that runs across lines", async () => {
        const context = fakeContext("a b,\n\n𠮷c", { title: " My title " })
        const client = { generate: jest.fn(async () => "rows") }

        expect(await new AnnotateState().run(context, client)).toBe("passed")

        expect(context.raw).toBe("rows")
        const { contents, systemInstruction } = client.generate.mock.calls[0][0]
        expect(contents[0].parts[0].text).toContain("Title (context only): My title")
        expect(contents[0].parts[0].text).toContain(
            "L0: 0:a 1:␠ 2:b 3:,\nL1: 4:𠮷 5:c"
        )
        expect(systemInstruction).toContain("0=1, 1=1, 2=1, 3=2, 4=2, 5=2, 6=3, 7=3")
        expect(systemInstruction).toContain(
            "T | 1 | chuángqián | before the bed"
        )
    })

    it("reports upstream errors", async () => {
        const context = fakeContext("a")
        const client = {
            generate: async () => {
                throw new Error("boom")
            },
        }
        expect(await new AnnotateState().run(context, client)).toBe("failed")
        expect(context.failure).toBe("upstream_failed")
    })
})
