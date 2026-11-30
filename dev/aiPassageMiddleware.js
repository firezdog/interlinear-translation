/**
 * Dev-only webpack-dev-server middleware: POST /api/ai/passage
 * We own source lines / segment.text / token.content.
 * Gemini only returns token forms + translit/translation + glosses.
 */

const { Ajv2020 } = require("ajv/dist/2020")

const passageSchema = require("../src/passage/interlinear.schema.json")
const { checkPassageInvariants } = require("../src/passage/checkPassageInvariants")
const {
    splitSourceLines,
    assemblePassageFromAnnotation,
    annotationFromPassage,
} = require("../src/passage/assemblePassageFromAnnotation")
const fewShotExample = require("../public/passages/jing-ye-si/1.json")

/** Prefer Lite (bigger free quotas); fall back when a model is capacity-bound. */
const DEFAULT_GEMINI_MODELS = [
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-flash-latest",
]

const ajv = new Ajv2020({ allErrors: true })
const validateSchema = ajv.compile(passageSchema)

const fewShotAnnotation = annotationFromPassage(fewShotExample)

function geminiModels() {
    const preferred = process.env.GEMINI_MODEL?.trim()
    if (!preferred) return DEFAULT_GEMINI_MODELS
    return [
        preferred,
        ...DEFAULT_GEMINI_MODELS.filter((m) => m !== preferred),
    ]
}

function geminiGenerateUrl(model) {
    return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
}

/** Capacity / transient failures worth trying another model for. */
function isRetryableModelError(message, status) {
    if (status === 429 || status === 503) return true
    const m = String(message).toLowerCase()
    return (
        m.includes("high demand") ||
        m.includes("try again later") ||
        m.includes("unavailable") ||
        m.includes("resource_exhausted") ||
        m.includes("overloaded")
    )
}

/** Structural schema check only (Ajv); matches client assertPassage. */
function validatePassageJson(data) {
    if (validateSchema(data)) return { ok: true, errors: null }
    return {
        ok: false,
        errors: ajv.errorsText(validateSchema.errors, { separator: "; " }),
    }
}

function stripWs(s) {
    return String(s).replace(/\s+/g, "")
}

/**
 * Reject hallucinated / reordered tokenizations against the owned source.
 */
function checkSourceFidelity(passage, sourceText) {
    const src = stripWs(sourceText)
    if (!src) {
        return {
            ok: false,
            errors: "source text empty after normalizing whitespace",
        }
    }

    const segments = passage?.segments
    if (Array.isArray(segments)) {
        for (let i = 1; i < segments.length; i++) {
            if (segments[i].start < segments[i - 1].start) {
                return {
                    ok: false,
                    errors: `segments out of reading order at index ${i}`,
                }
            }
        }
    }

    const tokens = Array.isArray(passage?.tokens)
        ? [...passage.tokens].sort((a, b) => a.offset - b.offset)
        : []
    let cursor = 0
    for (const tok of tokens) {
        const content = stripWs(tok?.content ?? "")
        if (!content) {
            return {
                ok: false,
                errors: `token ${tok?.offset} has empty content`,
            }
        }
        const idx = src.indexOf(content, cursor)
        if (idx === -1) {
            return {
                ok: false,
                errors: `token ${tok.offset} ${JSON.stringify(tok.content)} not found in source in order (after index ${cursor})`,
            }
        }
        cursor = idx + content.length
    }

    if (tokens.length > 0 && cursor / src.length < 0.5) {
        return {
            ok: false,
            errors: `token coverage only ${Math.round((cursor / src.length) * 100)}% of source; likely missing or reordered text`,
        }
    }

    return { ok: true, errors: null }
}

function parseJsonObject(raw) {
    const attempts = [raw]
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced) attempts.push(fenced[1].trim())
    const start = raw.indexOf("{")
    const end = raw.lastIndexOf("}")
    if (start !== -1 && end > start) {
        attempts.push(raw.slice(start, end + 1))
    }
    let lastErr = null
    for (const candidate of attempts) {
        try {
            return JSON.parse(candidate)
        } catch (err) {
            lastErr = err
        }
    }
    const preview = raw.slice(0, 120).replace(/\s+/g, " ")
    throw new Error(
        `model output was not valid JSON (${lastErr instanceof Error ? lastErr.message : "parse failed"}); preview: ${preview}`
    )
}

/**
 * Accept annotation shape, or a full Passage the model returned by mistake.
 */
function normalizeAnnotation(parsed) {
    if (!parsed || typeof parsed !== "object") {
        throw new Error("annotation must be an object")
    }
    const segs = parsed.segments
    if (!Array.isArray(segs) || segs.length === 0) {
        throw new Error("annotation.segments must be a non-empty array")
    }
    const firstTok = segs[0]?.tokens?.[0]
    if (firstTok && typeof firstTok.form === "string") {
        return parsed
    }
    // Full Passage-like: derive forms from token.content / offsets.
    if (
        Array.isArray(parsed.tokens) &&
        parsed.tokens.some((t) => typeof t?.content === "string")
    ) {
        return annotationFromPassage(parsed)
    }
    throw new Error(
        'annotation tokens need "form" (or return a Passage we can convert)'
    )
}

/**
 * Generate a Passage: model annotates; we assemble from source lines.
 * @returns {Promise<{ passage: object } | { error: string, status: number }>}
 */
async function generatePassage({
    text,
    title,
    apiKey,
    fetchImpl = fetch,
}) {
    if (!apiKey) {
        return {
            status: 503,
            error:
                "GEMINI_API_KEY is not set. Add it to the environment (or .env) to use AI passage create.",
        }
    }
    if (typeof text !== "string" || !text.trim()) {
        return { status: 400, error: "text is required" }
    }

    const lines = splitSourceLines(text)
    if (lines.length === 0) {
        return { status: 400, error: "text is required" }
    }

    const numberedLines = lines
        .map((line, i) => `[${i}] ${line}`)
        .join("\n")

    const systemInstruction = [
        "You annotate source lines for an interlinear language-study Passage.",
        "Respond with one JSON object only (no markdown fences).",
        "Do NOT return segment.text, token.content, offsets, or charStart/charEnd — the server owns those.",
        "",
        "Return shape:",
        "{",
        '  "segments": [',
        "    {",
        '      "tokens": [',
        '        { "form": string, "transliteration": string, "translation": string }',
        "      ]",
        "    }",
        "  ],",
        '  "glosses": [',
        '    { "id": string, "start": int, "end": int, "content": string }',
        "  ]",
        "}",
        "",
        "Rules:",
        `- segments MUST have exactly ${lines.length} entries, one per numbered source line, in the same order.`,
        "- Each tokens array tokenizes that line into meaningful words/compounds (not one char unless appropriate).",
        "- form must be an exact contiguous substring of that line (JS string). Leave spaces/punctuation BETWEEN forms; do not invent characters.",
        "- Walking forms left-to-right must cover the lexical content of the line in order (punctuation/spaces may remain between them).",
        "- transliteration: Latin phonetics (pinyin with tones, romaji, etc.); may be empty if unknown.",
        "- translation: short literal/idiomatic gloss per token.",
        "- Token indices for glosses are global: line0 tokens, then line1, … starting at 0.",
        "- glosses: a few high-value notes (about 2–8), not one per token; overlapping ranges are fine.",
        "- Prefer scholarship-backed explanations when useful; use the title only as gloss context.",
        "- No extra properties.",
        "",
        "Example annotation JSON (shape only — do not copy its wording onto other texts):",
        JSON.stringify(fewShotAnnotation),
    ].join("\n")

    let userText = [
        "Annotate these source lines. Use each line verbatim; do not substitute another version of the text.",
        `There are exactly ${lines.length} lines; return exactly ${lines.length} segments.`,
    ].join("\n")
    if (title && String(title).trim()) {
        userText += `\nTitle (gloss context only): ${String(title).trim()}`
    }
    userText += `\nSource lines:\n${numberedLines}`

    const contents = [{ role: "user", parts: [{ text: userText }] }]
    let lastErrors = null
    const models = geminiModels()
    let model = models[0]
    const started = Date.now()
    const log = (msg) => {
        console.log(`[ai-passage] ${msg} (+${Date.now() - started}ms)`)
    }

    log(
        `start title=${JSON.stringify(title ?? "")} lines=${lines.length} chars=${text.length}`
    )

    async function callGemini(activeModel) {
        const res = await fetchImpl(
            `${geminiGenerateUrl(activeModel)}?key=${encodeURIComponent(apiKey)}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    systemInstruction: {
                        parts: [{ text: systemInstruction }],
                    },
                    contents,
                    generationConfig: {
                        responseMimeType: "application/json",
                        temperature: 0.2,
                    },
                }),
            }
        )
        const payload = await res.json().catch(() => ({}))
        if (!res.ok) {
            const message =
                payload?.error?.message || `Gemini HTTP ${res.status}`
            const err = new Error(message)
            err.status = res.status
            err.retryable = isRetryableModelError(message, res.status)
            throw err
        }

        const parts = payload?.candidates?.[0]?.content?.parts
        if (!Array.isArray(parts) || parts.length === 0) {
            const block = payload?.promptFeedback?.blockReason
            throw new Error(
                block
                    ? `Gemini blocked the request (${block})`
                    : "Gemini returned no content"
            )
        }
        const raw = parts.map((p) => p.text ?? "").join("").trim()
        if (!raw) throw new Error("Gemini returned empty text")
        return raw
    }

    for (let attempt = 0; attempt < 2; attempt++) {
        let annotation
        let raw
        try {
            log(
                attempt === 0
                    ? `calling Gemini (${model})…`
                    : `calling Gemini repair (${model})…`
            )
            if (attempt === 0) {
                for (let i = 0; i < models.length; i++) {
                    model = models[i]
                    try {
                        if (i > 0) log(`retrying with ${model}…`)
                        raw = await callGemini(model)
                        break
                    } catch (err) {
                        const message =
                            err instanceof Error ? err.message : String(err)
                        const retryable =
                            err && typeof err === "object" && err.retryable
                        log(`Gemini error (${model}): ${message}`)
                        if (!retryable || i === models.length - 1) throw err
                    }
                }
            } else {
                raw = await callGemini(model)
            }
            log(`Gemini responded (${raw.length} chars, model=${model})`)
            annotation = normalizeAnnotation(parseJsonObject(raw))
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err)
            if (
                attempt !== 0 ||
                !/high demand|try again later|unavailable|resource_exhausted|overloaded/i.test(
                    message
                )
            ) {
                log(`Gemini error: ${message}`)
            }
            return {
                status: attempt === 0 ? 502 : 400,
                error:
                    attempt === 0
                        ? message
                        : `invalid annotation after repair attempt: ${message}; first errors: ${lastErrors}`,
            }
        }

        const assembled = assemblePassageFromAnnotation(lines, annotation)
        if (assembled.error) {
            log(`assemble failed: ${assembled.error}`)
            lastErrors = assembled.error
            contents.push(
                { role: "model", parts: [{ text: JSON.stringify(annotation) }] },
                {
                    role: "user",
                    parts: [
                        {
                            text: [
                                "That annotation could not be assembled onto the source lines.",
                                `Error: ${assembled.error}`,
                                "Return a corrected annotation JSON only (same shape).",
                                `Source lines again:\n${numberedLines}`,
                            ].join("\n"),
                        },
                    ],
                }
            )
            continue
        }

        const passage = assembled.passage
        const schema = validatePassageJson(passage)
        const invariants = schema.ok
            ? checkPassageInvariants(passage)
            : { ok: true, errors: null }
        const fidelity =
            schema.ok && invariants.ok
                ? checkSourceFidelity(passage, text)
                : { ok: true, errors: null }

        if (schema.ok && invariants.ok && fidelity.ok) {
            log(
                `ok (tokens=${passage.tokens.length}, glosses=${passage.glosses.length}, model=${model})`
            )
            return { passage }
        }

        const kind = !schema.ok
            ? "schema"
            : !invariants.ok
              ? "invariants"
              : "source fidelity"
        const errors = !schema.ok
            ? schema.errors
            : !invariants.ok
              ? invariants.errors
              : fidelity.errors
        log(`${kind} failed: ${errors}`)
        lastErrors = errors
        contents.push(
            { role: "model", parts: [{ text: JSON.stringify(annotation) }] },
            {
                role: "user",
                parts: [
                    {
                        text: [
                            `That annotation failed ${kind} checks after assembly.`,
                            `Validation errors: ${errors}`,
                            "Return a corrected annotation JSON only (same shape).",
                            `Source lines again:\n${numberedLines}`,
                        ].join("\n"),
                    },
                ],
            }
        )
    }

    log("giving up after repair")
    return {
        status: 400,
        error: `Passage failed validation: ${lastErrors}`,
    }
}

function aiPassageMiddleware(req, res, next) {
    const url = new URL(req.url, "http://localhost")
    if (req.method !== "POST" || url.pathname !== "/api/ai/passage") {
        next()
        return
    }

    ;(async () => {
        try {
            const raw = await new Promise((resolve, reject) => {
                const chunks = []
                req.on("data", (chunk) => chunks.push(chunk))
                req.on("end", () =>
                    resolve(Buffer.concat(chunks).toString("utf8"))
                )
                req.on("error", reject)
            })

            let body
            try {
                body = raw ? JSON.parse(raw) : {}
            } catch {
                res.writeHead(400, { "Content-Type": "text/plain" })
                res.end("invalid JSON")
                return
            }

            const result = await generatePassage({
                text: body.text,
                title: body.title,
                apiKey: process.env.GEMINI_API_KEY,
            })

            if (result.error) {
                res.writeHead(result.status, { "Content-Type": "text/plain" })
                res.end(result.error)
                return
            }

            res.writeHead(200, { "Content-Type": "application/json" })
            res.end(JSON.stringify(result.passage))
        } catch (err) {
            res.writeHead(500, { "Content-Type": "text/plain" })
            res.end(err instanceof Error ? err.message : String(err))
        }
    })()
}

module.exports = {
    aiPassageMiddleware,
    generatePassage,
    validatePassageJson,
    checkSourceFidelity,
    checkPassageInvariants,
    splitSourceLines,
    assemblePassageFromAnnotation,
    annotationFromPassage,
    normalizeAnnotation,
    parseJsonObject,
}
