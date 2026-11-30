/**
 * Build a Passage from known source lines + model annotation.
 * We own segment.text / token.content / offsets / char ranges.
 * The model only supplies token forms + translit/translation + glosses.
 */

/**
 * Non-empty lines from source (same split as local create).
 * @param {string} text
 * @returns {string[]}
 */
function splitSourceLines(text) {
    return String(text)
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0)
}

/**
 * Locate `form` in `line` at or after `cursor` (exact substring).
 * @returns {{ charStart: number, charEnd: number } | { error: string }}
 */
function locateForm(line, form, cursor, segmentIndex, tokenIndex) {
    if (typeof form !== "string" || !form) {
        return {
            error: `segment ${segmentIndex} token ${tokenIndex}: form must be a non-empty string`,
        }
    }
    const idx = line.indexOf(form, cursor)
    if (idx === -1) {
        return {
            error: `segment ${segmentIndex} token ${tokenIndex}: form ${JSON.stringify(form)} not found in line after index ${cursor}`,
        }
    }
    return { charStart: idx, charEnd: idx + form.length }
}

/**
 * @param {string[]} lines - exact segment texts (owned)
 * @param {object} annotation - { segments: [{ tokens: [{ form, transliteration?, translation? }] }], glosses?: [...] }
 * @returns {{ passage: object } | { error: string }}
 */
function assemblePassageFromAnnotation(lines, annotation) {
    if (!Array.isArray(lines) || lines.length === 0) {
        return { error: "source text produced no lines" }
    }
    if (!annotation || typeof annotation !== "object") {
        return { error: "annotation must be an object" }
    }
    if (!Array.isArray(annotation.segments)) {
        return { error: "annotation.segments must be an array" }
    }
    if (annotation.segments.length !== lines.length) {
        return {
            error: `annotation.segments length ${annotation.segments.length} !== source line count ${lines.length}`,
        }
    }

    const segments = []
    const tokens = []
    let nextOffset = 0

    for (let si = 0; si < lines.length; si++) {
        const line = lines[si]
        const segAnn = annotation.segments[si]
        const annTokens = segAnn?.tokens
        if (!Array.isArray(annTokens) || annTokens.length === 0) {
            return {
                error: `segment ${si} must have a non-empty tokens array`,
            }
        }

        const start = nextOffset
        let cursor = 0
        for (let ti = 0; ti < annTokens.length; ti++) {
            const ann = annTokens[ti] || {}
            const located = locateForm(line, ann.form, cursor, si, ti)
            if (located.error) return { error: located.error }

            tokens.push({
                offset: nextOffset,
                content: line.slice(located.charStart, located.charEnd),
                charStart: located.charStart,
                charEnd: located.charEnd,
                transliteration:
                    typeof ann.transliteration === "string"
                        ? ann.transliteration
                        : "",
                translation:
                    typeof ann.translation === "string" ? ann.translation : "",
            })
            cursor = located.charEnd
            nextOffset += 1
        }

        segments.push({
            text: line,
            start,
            end: nextOffset - 1,
        })
    }

    if (tokens.length === 0) {
        return { error: "annotation produced no tokens" }
    }

    const glossesIn = Array.isArray(annotation.glosses)
        ? annotation.glosses
        : []
    const glosses = []
    const glossIds = new Set()
    const maxTok = tokens.length - 1

    for (let gi = 0; gi < glossesIn.length; gi++) {
        const g = glossesIn[gi]
        if (!g || typeof g !== "object") {
            return { error: `gloss ${gi} must be an object` }
        }
        if (typeof g.id !== "string" || !g.id) {
            return { error: `gloss ${gi} needs a non-empty string id` }
        }
        if (glossIds.has(g.id)) {
            return { error: `duplicate gloss id ${JSON.stringify(g.id)}` }
        }
        glossIds.add(g.id)
        if (typeof g.content !== "string") {
            return { error: `gloss ${JSON.stringify(g.id)} content must be a string` }
        }
        const gStart = g.start
        const gEnd = g.end
        if (
            typeof gStart !== "number" ||
            typeof gEnd !== "number" ||
            !Number.isInteger(gStart) ||
            !Number.isInteger(gEnd)
        ) {
            return {
                error: `gloss ${JSON.stringify(g.id)} start/end must be integers`,
            }
        }
        if (gEnd < gStart || gStart < 0 || gEnd > maxTok) {
            return {
                error: `gloss ${JSON.stringify(g.id)} range [${gStart}, ${gEnd}] outside tokens [0, ${maxTok}]`,
            }
        }
        glosses.push({
            id: g.id,
            start: gStart,
            end: gEnd,
            content: g.content,
        })
    }

    return {
        passage: {
            offset: 0,
            length: tokens.length,
            segments,
            tokens,
            glosses,
        },
    }
}

/**
 * Compact few-shot annotation derived from a full Passage (forms only).
 * @param {object} passage
 * @returns {object}
 */
function annotationFromPassage(passage) {
    return {
        segments: passage.segments.map((seg) => ({
            tokens: passage.tokens
                .filter((t) => t.offset >= seg.start && t.offset <= seg.end)
                .sort((a, b) => a.offset - b.offset)
                .map((t) => ({
                    form: t.content,
                    transliteration: t.transliteration,
                    translation: t.translation,
                })),
        })),
        glosses: passage.glosses,
    }
}

module.exports = {
    splitSourceLines,
    assemblePassageFromAnnotation,
    annotationFromPassage,
    locateForm,
}
