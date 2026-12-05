/**
 * Reject hallucinated / reordered tokenizations against the owned source.
 * Plain JS so webpack-dev-server middleware and the write gate can share one check.
 */

function stripWs(s) {
    return String(s).replace(/\s+/g, "")
}

/**
 * @param {object} passage
 * @param {string} sourceText
 * @returns {{ ok: true, errors: null } | { ok: false, errors: string }}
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

module.exports = { checkSourceFidelity }
