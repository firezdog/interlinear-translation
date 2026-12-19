/**
 * @jest-environment node
 */

const {
    generatePassage,
    normalizeAnnotation,
    parseJsonObject,
    createPassageStates,
    aiPassageMiddleware,
    State,
} = require("../aiPassageMiddleware")
const { validatePassageJson } = require("../../src/passage/validatePassageSchema")
const { checkSourceFidelity } = require("../../src/passage/checkSourceFidelity")
const { checkPassageInvariants } = require("../../src/passage/checkPassageInvariants")
const {
    splitSourceLines,
    assemblePassageFromAnnotation,
    annotationFromPassage,
} = require("../../src/passage/assemblePassageFromAnnotation")
const { Annotation } = require("../aiPassage/Annotation")
const good = require("../../public/passages/jing-ye-si/1.json")

/** Spaced lines matching jing-ye-si seed segment texts. */
const JING_YE_SI_SOURCE = [
    "床前 明月 光，",
    "疑是 地上 霜。",
    "舉頭 望 明月，",
    "低頭 思 故鄉。",
].join("\n")

const goodAnnotation = annotationFromPassage(good)

function geminiOk(body) {
    return {
        ok: true,
        json: async () => ({
            candidates: [
                {
                    content: {
                        parts: [{ text: JSON.stringify(body) }],
                    },
                },
            ],
        }),
    }
}

describe("validatePassageJson", () => {
    it("accepts the few-shot passage", () => {
        expect(validatePassageJson(good)).toEqual({ ok: true, errors: null })
    })

    it("rejects incomplete objects", () => {
        const result = validatePassageJson({ offset: 0 })
        expect(result.ok).toBe(false)
        expect(result.errors).toMatch(/required/i)
    })
})

describe("normalizeAnnotation / parseJsonObject", () => {
    it("passes through form-based annotations", () => {
        expect(normalizeAnnotation(goodAnnotation)).toEqual(goodAnnotation)
    })

    it("converts a full Passage into an annotation", () => {
        expect(normalizeAnnotation(good)).toEqual(goodAnnotation)
    })

    it("parses fenced JSON", () => {
        expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    })
})

describe("assemblePassageFromAnnotation", () => {
    it("builds a passage matching the few-shot from its annotation", () => {
        const lines = splitSourceLines(JING_YE_SI_SOURCE)
        const result = assemblePassageFromAnnotation(lines, goodAnnotation)
        expect(result.error).toBeUndefined()
        expect(result.passage).toEqual(good)
    })

    it("rejects a form not in the line", () => {
        const lines = splitSourceLines(JING_YE_SI_SOURCE)
        const bad = {
            segments: [
                {
                    tokens: [
                        {
                            form: "春眠",
                            transliteration: "",
                            translation: "",
                        },
                    ],
                },
                ...goodAnnotation.segments.slice(1),
            ],
            glosses: [],
        }
        const result = assemblePassageFromAnnotation(lines, bad)
        expect(result.error).toMatch(/not found/i)
    })

    it("rejects wrong segment count", () => {
        const lines = splitSourceLines(JING_YE_SI_SOURCE)
        const result = assemblePassageFromAnnotation(lines, {
            segments: goodAnnotation.segments.slice(0, 1),
            glosses: [],
        })
        expect(result.error).toMatch(/line count/i)
    })
})

describe("checkPassageInvariants", () => {
    it("accepts the few-shot passage", () => {
        expect(checkPassageInvariants(good)).toEqual({
            ok: true,
            errors: null,
        })
    })

    it("rejects tokens.length !== length", () => {
        const bad = {
            ...good,
            tokens: [...good.tokens, ...good.tokens],
        }
        const result = checkPassageInvariants(bad)
        expect(result.ok).toBe(false)
        expect(result.errors).toMatch(/tokens\.length/)
    })
})

describe("checkSourceFidelity", () => {
    it("accepts the few-shot passage against its source", () => {
        expect(checkSourceFidelity(good, JING_YE_SI_SOURCE)).toEqual({
            ok: true,
            errors: null,
        })
    })
})

describe("Annotation.accept", () => {
    it("accepts a good annotation", () => {
        const lines = splitSourceLines(JING_YE_SI_SOURCE)
        const result = Annotation.accept(lines, goodAnnotation, JING_YE_SI_SOURCE)
        expect(result).toEqual({ ok: true, passage: good })
    })

    it("returns assemble kind when a form is missing", () => {
        const lines = splitSourceLines(JING_YE_SI_SOURCE)
        const bad = {
            segments: [
                {
                    tokens: [
                        { form: "春眠", transliteration: "", translation: "" },
                    ],
                },
                ...goodAnnotation.segments.slice(1),
            ],
            glosses: [],
        }
        const result = Annotation.accept(lines, bad, JING_YE_SI_SOURCE)
        expect(result.ok).toBe(false)
        expect(result.kind).toBe("assemble")
        expect(result.errors).toMatch(/not found/i)
    })
})

describe("generatePassage", () => {
    it("returns 503 when apiKey is missing", async () => {
        const result = await generatePassage({
            text: JING_YE_SI_SOURCE,
            apiKey: "",
        })
        expect(result).toMatchObject({ failure: "not_configured" })
        expect(result.error).toMatch(/GEMINI_API_KEY/)
    })

    it("returns 400 when text is empty", async () => {
        const result = await generatePassage({
            text: "   ",
            apiKey: "fake",
        })
        expect(result).toEqual({
            failure: "invalid_request",
            error: "text is required",
        })
    })

    it("assembles a validated passage from annotation JSON", async () => {
        const fetchImpl = jest.fn(async () => geminiOk(goodAnnotation))

        const result = await generatePassage({
            text: JING_YE_SI_SOURCE,
            title: "靜夜思",
            apiKey: "fake",
            fetchImpl,
        })

        expect(result.passage).toEqual(good)
        expect(fetchImpl).toHaveBeenCalledTimes(1)
        const body = JSON.parse(fetchImpl.mock.calls[0][1].body)
        expect(body.systemInstruction.parts[0].text).toMatch(
            /Do NOT return segment\.text/
        )
    })

    it("repairs once when the first annotation fails to assemble", async () => {
        let calls = 0
        const fetchImpl = jest.fn(async () => {
            calls += 1
            return geminiOk(
                calls === 1
                    ? {
                          segments: [
                              {
                                  tokens: [
                                      {
                                          form: "春眠",
                                          transliteration: "",
                                          translation: "",
                                      },
                                  ],
                              },
                              ...goodAnnotation.segments.slice(1),
                          ],
                          glosses: [],
                      }
                    : goodAnnotation
            )
        })

        const result = await generatePassage({
            text: JING_YE_SI_SOURCE,
            apiKey: "fake",
            fetchImpl,
        })

        expect(result.passage).toEqual(good)
        expect(fetchImpl).toHaveBeenCalledTimes(2)
        const secondBody = JSON.parse(fetchImpl.mock.calls[1][1].body)
        expect(secondBody.contents.map((c) => c.role)).toEqual([
            "user",
            "model",
            "user",
        ])
        expect(secondBody.contents[2].parts[0].text).toMatch(/assembled/i)
    })

    it("returns 400 when repair still fails assembly", async () => {
        const bad = {
            segments: [
                {
                    tokens: [
                        { form: "春眠", transliteration: "", translation: "" },
                    ],
                },
                ...goodAnnotation.segments.slice(1),
            ],
            glosses: [],
        }
        const fetchImpl = jest.fn(async () => geminiOk(bad))

        const result = await generatePassage({
            text: JING_YE_SI_SOURCE,
            apiKey: "fake",
            fetchImpl,
        })

        expect(result.failure).toBe("invalid_output")
        expect(result.error).toMatch(/validation|not found|assemble/i)
        expect(fetchImpl).toHaveBeenCalledTimes(2)
    })

    it("falls back to the next model on high demand", async () => {
        const fetchImpl = jest.fn(async (url) => {
            if (url.includes("gemini-flash-lite-latest")) {
                return {
                    ok: false,
                    status: 503,
                    json: async () => ({
                        error: {
                            message:
                                "This model is currently experiencing high demand. Please try again later.",
                        },
                    }),
                }
            }
            return geminiOk(goodAnnotation)
        })

        const result = await generatePassage({
            text: JING_YE_SI_SOURCE,
            apiKey: "fake",
            fetchImpl,
        })

        expect(result.passage).toEqual(good)
        expect(fetchImpl).toHaveBeenCalledTimes(2)
        expect(fetchImpl.mock.calls[0][0]).toContain("gemini-flash-lite-latest")
        expect(fetchImpl.mock.calls[1][0]).toContain("gemini-3.1-flash-lite")
    })

    it("falls back to the next model on capacity error during repair", async () => {
        const bad = {
            segments: [
                {
                    tokens: [
                        { form: "春眠", transliteration: "", translation: "" },
                    ],
                },
                ...goodAnnotation.segments.slice(1),
            ],
            glosses: [],
        }
        let calls = 0
        const fetchImpl = jest.fn(async (url) => {
            calls += 1
            if (calls === 1) return geminiOk(bad)
            if (url.includes("gemini-flash-lite-latest")) {
                return {
                    ok: false,
                    status: 429,
                    json: async () => ({
                        error: { message: "RESOURCE_EXHAUSTED" },
                    }),
                }
            }
            return geminiOk(goodAnnotation)
        })

        const result = await generatePassage({
            text: JING_YE_SI_SOURCE,
            apiKey: "fake",
            fetchImpl,
        })

        expect(result.passage).toEqual(good)
        expect(fetchImpl).toHaveBeenCalledTimes(3)
        expect(fetchImpl.mock.calls[1][0]).toContain("gemini-flash-lite-latest")
        expect(fetchImpl.mock.calls[2][0]).toContain("gemini-3.1-flash-lite")
    })

    it("feeds feedback from a grade state into the next annotate", async () => {
        const fetchImpl = jest.fn(async () => geminiOk(goodAnnotation))
        let gradeCalls = 0

        class GradeState extends State {
            async run(context) {
                gradeCalls += 1
                if (gradeCalls > 1) return "passed"
                context.recordFeedback("Add clearer student-facing glosses.")
                return "retry"
            }
        }

        const states = createPassageStates()
        const grade = new GradeState("grade", {
            passed: states.done,
            retry: states.annotate,
            failed: states.failed,
        })
        states.validate.transitions.passed = grade

        const result = await generatePassage({
            text: JING_YE_SI_SOURCE,
            apiKey: "fake",
            fetchImpl,
            states,
        })

        expect(result.passage).toEqual(good)
        expect(fetchImpl).toHaveBeenCalledTimes(2)
        const secondBody = JSON.parse(fetchImpl.mock.calls[1][1].body)
        expect(secondBody.contents[2].parts[0].text).toBe(
            "Add clearer student-facing glosses."
        )
    })
})

describe("aiPassageMiddleware HTTP mapping", () => {
    const savedKey = process.env.GEMINI_API_KEY

    afterEach(() => {
        if (savedKey === undefined) delete process.env.GEMINI_API_KEY
        else process.env.GEMINI_API_KEY = savedKey
    })

    function fakeRequest(body) {
        const handlers = {}
        const req = {
            method: "POST",
            url: "/api/ai/passage",
            on(event, cb) {
                handlers[event] = cb
                return req
            },
        }
        setImmediate(() => {
            if (body !== undefined) handlers.data?.(Buffer.from(body))
            handlers.end?.()
        })
        return req
    }

    function fakeResponse() {
        const res = { statusCode: null, body: null }
        res.done = new Promise((resolve) => {
            res.writeHead = (code) => {
                res.statusCode = code
            }
            res.end = (chunk) => {
                res.body = chunk
                resolve(res)
            }
        })
        return res
    }

    it("returns 503 when GEMINI_API_KEY is unset", async () => {
        delete process.env.GEMINI_API_KEY
        const res = fakeResponse()
        aiPassageMiddleware(fakeRequest(JSON.stringify({ text: "x" })), res, jest.fn())
        await res.done
        expect(res.statusCode).toBe(503)
    })

    it("returns 400 for a blank text body", async () => {
        process.env.GEMINI_API_KEY = "fake"
        const res = fakeResponse()
        aiPassageMiddleware(fakeRequest(JSON.stringify({ text: "   " })), res, jest.fn())
        await res.done
        expect(res.statusCode).toBe(400)
        expect(res.body).toBe("text is required")
    })

    it("returns 400 for invalid JSON", async () => {
        const res = fakeResponse()
        aiPassageMiddleware(fakeRequest("{not json"), res, jest.fn())
        await res.done
        expect(res.statusCode).toBe(400)
        expect(res.body).toBe("invalid JSON")
    })

    it("passes non-matching requests to next()", () => {
        const next = jest.fn()
        const req = { method: "GET", url: "/other", on: jest.fn() }
        aiPassageMiddleware(req, fakeResponse(), next)
        expect(next).toHaveBeenCalledTimes(1)
    })
})
