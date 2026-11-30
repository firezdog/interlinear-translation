/**
 * Write/create-time Passage invariants (not applied on read/seed).
 * Plain JS so webpack-dev-server middleware and the app can share one check.
 */

/**
 * @param {object} passage
 * @returns {{ ok: true, errors: null } | { ok: false, errors: string }}
 */
function checkPassageInvariants(passage) {
    if (!passage || typeof passage !== "object") {
        return { ok: false, errors: "passage must be an object" }
    }

    const offset = passage.offset
    const length = passage.length
    const segments = passage.segments
    const tokens = passage.tokens
    const glosses = passage.glosses

    if (!Array.isArray(segments) || !Array.isArray(tokens) || !Array.isArray(glosses)) {
        return { ok: false, errors: "segments, tokens, and glosses must be arrays" }
    }

    if (tokens.length !== length) {
        return {
            ok: false,
            errors: `tokens.length (${tokens.length}) must equal length (${length})`,
        }
    }

    const byOffset = new Map()
    for (const tok of tokens) {
        if (byOffset.has(tok.offset)) {
            return {
                ok: false,
                errors: `duplicate token offset ${tok.offset}`,
            }
        }
        byOffset.set(tok.offset, tok)
    }

    const expectedEnd = offset + length - 1
    for (let id = offset; id <= expectedEnd; id++) {
        if (!byOffset.has(id)) {
            return {
                ok: false,
                errors: `missing token offset ${id} in range [${offset}, ${expectedEnd}]`,
            }
        }
    }
    for (const id of byOffset.keys()) {
        if (id < offset || id > expectedEnd) {
            return {
                ok: false,
                errors: `token offset ${id} outside passage range [${offset}, ${expectedEnd}]`,
            }
        }
    }

    if (segments.length === 0) {
        return { ok: false, errors: "segments must be non-empty" }
    }

    let expectStart = offset
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]
        if (seg.start !== expectStart) {
            return {
                ok: false,
                errors: `segments must contiguously partition tokens: segment ${i} starts at ${seg.start}, expected ${expectStart}`,
            }
        }
        if (seg.end < seg.start) {
            return {
                ok: false,
                errors: `segment ${i} end (${seg.end}) < start (${seg.start})`,
            }
        }
        expectStart = seg.end + 1

        const segTokens = []
        for (let id = seg.start; id <= seg.end; id++) {
            const tok = byOffset.get(id)
            if (!tok) {
                return {
                    ok: false,
                    errors: `segment ${i} references missing token ${id}`,
                }
            }
            segTokens.push(tok)
        }
        segTokens.sort((a, b) => a.charStart - b.charStart)

        let cursor = 0
        for (const tok of segTokens) {
            if (tok.charStart < cursor) {
                return {
                    ok: false,
                    errors: `token ${tok.offset} charStart ${tok.charStart} overlaps prior token in segment ${i}`,
                }
            }
            if (tok.charEnd <= tok.charStart) {
                return {
                    ok: false,
                    errors: `token ${tok.offset} charEnd must be > charStart`,
                }
            }
            if (tok.charEnd > seg.text.length) {
                return {
                    ok: false,
                    errors: `token ${tok.offset} charEnd ${tok.charEnd} exceeds segment ${i} text length ${seg.text.length}`,
                }
            }
            const slice = seg.text.slice(tok.charStart, tok.charEnd)
            if (slice !== tok.content) {
                return {
                    ok: false,
                    errors: `token ${tok.offset} content ${JSON.stringify(tok.content)} !== segment.text.slice(${tok.charStart}, ${tok.charEnd}) ${JSON.stringify(slice)}`,
                }
            }
            cursor = tok.charEnd
        }
    }

    if (expectStart !== offset + length) {
        return {
            ok: false,
            errors: `segments cover through token ${expectStart - 1}, expected ${offset + length - 1}`,
        }
    }

    const glossIds = new Set()
    for (const g of glosses) {
        if (glossIds.has(g.id)) {
            return { ok: false, errors: `duplicate gloss id ${JSON.stringify(g.id)}` }
        }
        glossIds.add(g.id)
        if (g.end < g.start) {
            return {
                ok: false,
                errors: `gloss ${JSON.stringify(g.id)} end < start`,
            }
        }
        if (g.start < offset || g.end > expectedEnd) {
            return {
                ok: false,
                errors: `gloss ${JSON.stringify(g.id)} range [${g.start}, ${g.end}] outside passage`,
            }
        }
    }

    return { ok: true, errors: null }
}

module.exports = { checkPassageInvariants }
