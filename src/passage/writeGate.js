/**
 * Create/write acceptance pipeline for AI annotations.
 * Order: assemble → schema → invariants → fidelity (short-circuit).
 */

const {
    assemblePassageFromAnnotation,
} = require("./assemblePassageFromAnnotation")
const { validatePassageJson } = require("./validatePassageSchema")
const { checkPassageInvariants } = require("./checkPassageInvariants")
const { checkSourceFidelity } = require("./checkSourceFidelity")

/**
 * @param {string[]} lines - owned source lines
 * @param {object} annotation - model annotation
 * @param {string} sourceText - full source text for fidelity
 * @returns {{ ok: true, passage: object } | { ok: false, kind: "assemble"|"schema"|"invariants"|"fidelity", errors: string }}
 */
function acceptAnnotation(lines, annotation, sourceText) {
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

module.exports = { acceptAnnotation }
