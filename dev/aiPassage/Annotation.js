const {
    annotationFromPassage,
    assemblePassageFromAnnotation,
} = require("../../src/passage/assemblePassageFromAnnotation")
const { validatePassageJson } = require("../../src/passage/validatePassageSchema")
const { checkPassageInvariants } = require("../../src/passage/checkPassageInvariants")
const { checkSourceFidelity } = require("../../src/passage/checkSourceFidelity")

/**
 * The annotation contract: how we read the model's text back into a valid
 * annotation, and whether that annotation is acceptable. The prompt that asks
 * for this shape lives with `AnnotateState`.
 */
class Annotation {
    static parse(raw) {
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

    /** Accept annotation shape, or a full Passage the model returned by mistake. */
    static normalize(parsed) {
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
     * Acceptance gate: assemble → schema → invariants → fidelity (short-circuit).
     * @param {string[]} lines - owned source lines
     * @param {object} annotation - normalized annotation
     * @param {string} sourceText - full source text for fidelity
     * @returns {{ ok: true, passage: object } | { ok: false, kind: "assemble"|"schema"|"invariants"|"fidelity", errors: string }}
     */
    static accept(lines, annotation, sourceText) {
        const assembled = assemblePassageFromAnnotation(lines, annotation)
        if (assembled.error) {
            return { ok: false, kind: "assemble", errors: assembled.error }
        }

        const passage = assembled.passage

        const schema = validatePassageJson(passage)
        if (!schema.ok) {
            return { ok: false, kind: "schema", errors: schema.errors }
        }

        const invariants = checkPassageInvariants(passage)
        if (!invariants.ok) {
            return { ok: false, kind: "invariants", errors: invariants.errors }
        }

        const fidelity = checkSourceFidelity(passage, sourceText)
        if (!fidelity.ok) {
            return { ok: false, kind: "fidelity", errors: fidelity.errors }
        }

        return { ok: true, passage }
    }
}

module.exports = { Annotation }
