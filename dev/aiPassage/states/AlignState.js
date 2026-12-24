const { State } = require("./State")

/** Share of required characters that may go uncovered before we ask again. */
const MAX_UNFILLED = 0.1

/**
 * Expand sorted token start indices into a character-ownership table.
 * Each token owns every character from its startIndex up to the next token's startIndex.
 */
function ownersFor(source, tokens) {
    const boundaries = [...tokens.entries()]
        .filter(([start]) => start >= 0 && start < source.length)
        .sort(([a], [b]) => a - b)

    const owners = Array(source.length).fill(null)
    boundaries.forEach(([start, definition], i) => {
        const end = i + 1 < boundaries.length ? boundaries[i + 1][0] : source.length
        for (let index = start; index < end; index += 1) {
            owners[index] = definition
        }
    })
    return owners
}

function unfilledFeedback(unfilled) {
    return [
        "Too many characters at the start of the passage were not covered by any token.",
        `Uncovered: ${unfilled.slice(0, 40).map((c) => `${c.index}:${c.char}`).join(" ")}`,
        "Start your first T row at the first character of the first token.",
    ].join("\n")
}

/**
 * Turn token start indices into character owners. Writes `context.owners` and
 * `context.glossSpans`.
 */
class AlignState extends State {
    constructor(transitions = {}) {
        super("align", transitions)
    }

    run(context) {
        const { source, rows } = context
        const owners = ownersFor(source, rows.tokens)

        const required = source.chars.filter((c) => c.required)
        const unfilled = required.filter((c) => owners[c.index] === null)

        if (unfilled.length > required.length * MAX_UNFILLED) {
            return this.reject(context, {
                label: "align",
                errors: `${unfilled.length} of ${required.length} characters have no token`,
                feedback: unfilledFeedback(unfilled),
            })
        }

        context.log(
            `aligned ${rows.tokens.size} token boundaries; ${unfilled.length} of ${required.length} characters uncovered`
        )
        context.owners = owners
        context.glossSpans = rows.glosses
        return "passed"
    }
}

module.exports = { AlignState }
