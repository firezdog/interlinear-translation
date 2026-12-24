const { State } = require("./State")

/** Share of required characters that may go unclaimed before we ask again. */
const MAX_UNCLAIMED = 0.1

/** Every index at which `text` occurs in the source. */
function occurrences(text, source) {
    const wanted = [...text]
    return source.chars
        .map(({ index }) => index)
        .filter((start) =>
            wanted.every((char, i) => source.chars[start + i]?.char === char)
        )
}

/** Strip whitespace and combining marks for fallback matching against the stated span. */
function skeleton(s) {
    return s.normalize("NFD").replace(/[\s\p{M}]+/gu, "")
}

/**
 * Put a row where its text occurs nearest to where the model said it was.
 * If the echoed text dropped spaces or diacritics, accept the stated span when
 * its skeleton matches. Returns null when the text does not match the source.
 */
function place(row, source) {
    const distance = (start) => Math.abs(start - row.start)
    const [start] = occurrences(row.text, source).sort(
        (a, b) => distance(a) - distance(b)
    )
    if (start !== undefined) {
        return { row, start, end: start + [...row.text].length }
    }
    if (row.start < source.length && row.end < source.length) {
        const slice = source.chars
            .slice(row.start, row.end + 1)
            .map((c) => c.char)
            .join("")
        if (skeleton(row.text) && skeleton(row.text) === skeleton(slice)) {
            return { row, start: row.start, end: row.end + 1 }
        }
    }
    return null
}

/**
 * The character table: owners[i] is the row that character i belongs to, or
 * null. Rows claim in order, and only characters that are still free.
 */
function claim(placements, length) {
    const owners = Array(length).fill(null)
    for (const { row, start, end } of placements) {
        for (let i = start; i < end; i++) owners[i] ??= row
    }
    return owners
}

function unclaimedFeedback(unclaimed) {
    return [
        "Too many characters in that response were not covered by a T row whose text matches the source.",
        `Missing: ${unclaimed.map((c) => `${c.index}:${c.char}`).join(" ")}`,
        "Return the complete set of T and G rows again, covering every word of the numbered source lines.",
    ].join("\n")
}

/**
 * Decide which row each source character belongs to. Writes `context.owners`.
 * Owns placement, claiming, and how much of the source must be covered.
 */
class AlignState extends State {
    constructor(transitions = {}) {
        super("align", transitions)
    }

    run(context) {
        const { source, rows } = context
        const placements = rows.tokens
            .map((row) => place(row, source))
            .filter(Boolean)
        const owners = claim(placements, source.length)

        const required = source.chars.filter((c) => c.required)
        const unclaimed = required.filter((c) => owners[c.index] === null)
        const coverage = `${unclaimed.length} of ${required.length} characters have no token`

        if (unclaimed.length > required.length * MAX_UNCLAIMED) {
            return this.reject(context, {
                label: "align",
                errors: coverage,
                feedback: unclaimedFeedback(unclaimed),
            })
        }

        context.log(
            `aligned ${placements.length}/${rows.tokens.length} rows; ${coverage}`
        )
        context.owners = owners
        return "passed"
    }
}

module.exports = { AlignState, claim }
