const { State } = require("./State")

/** Share of required characters that may go unfilled before we ask again. */
const MAX_UNFILLED = 0.1

/**
 * The character table: owners[i] is the token definition character i belongs
 * to, or null when its cell was never filled. Counters without a definition
 * get a blank definition unique to that counter.
 */
function ownersFor(source, { cells, definitions }) {
    const blankByCounter = new Map()
    const ownerFor = (counter) => {
        if (definitions.has(counter)) return definitions.get(counter)
        if (!blankByCounter.has(counter)) {
            blankByCounter.set(counter, { transliteration: "", translation: "" })
        }
        return blankByCounter.get(counter)
    }

    const owners = Array(source.length).fill(null)
    for (const [index, counter] of cells) {
        if (index >= 0 && index < source.length) owners[index] = ownerFor(counter)
    }
    return owners
}

/** Counter values used in cells that have no token definition. */
function missingDefinitions({ cells, definitions }) {
    const used = new Set(cells.values())
    return [...used].filter((id) => !definitions.has(id)).sort((a, b) => a - b)
}

/** Count runs of each counter within each line; counters with more than one run were reused. */
function reusedCounters(source, cells) {
    const runs = new Map()
    for (const line of source.lines) {
        let previous = null
        for (const c of line.chars) {
            const counter = cells.get(c.index) ?? null
            if (counter !== null && counter !== previous) {
                runs.set(counter, (runs.get(counter) ?? 0) + 1)
            }
            previous = counter
        }
    }
    return [...runs.entries()]
        .filter(([, count]) => count > 1)
        .map(([id]) => id)
        .sort((a, b) => a - b)
}

/** Gloss counter ranges as character spans; ranges touching no cell are dropped. */
function glossSpansFor(source, cells, glossRows) {
    return glossRows
        .map((row) => {
            const touched = source.chars.filter((c) => {
                const counter = cells.get(c.index)
                return counter !== undefined && counter >= row.start && counter <= row.end
            })
            if (touched.length === 0) return null
            return { start: touched[0].index, end: touched.at(-1).index, content: row.content }
        })
        .filter(Boolean)
}

function unfilledFeedback(unfilled) {
    return [
        "Too many characters in that response were not filled in the table.",
        `Missing: ${unfilled.slice(0, 40).map((c) => `${c.index}:${c.char}`).join(" ")}`,
        "Return the complete filled table again. Every cell gets a counter number; never skip a cell.",
    ].join("\n")
}

function missingDefinitionsFeedback(ids) {
    return [
        "Some counter values have no token definition.",
        `Missing definitions: ${ids.join(", ")}`,
        "Add a T row (T | counter | transliteration | translation) for every counter value used in the filled cells.",
    ].join("\n")
}

function reusedCountersFeedback(ids) {
    return [
        "Some counter values were reused for separate tokens.",
        `Reused counters: ${ids.join(", ")}`,
        "Use a new counter value for each new token. Increase the counter when a new token begins and never reuse a value.",
    ].join("\n")
}

/**
 * Turn filled cells into character owners. Writes `context.owners` and
 * `context.glossSpans`.
 * Owns coverage: every required character filled, every counter defined
 * exactly once, and no counter reused for separate tokens.
 */
class AlignState extends State {
    constructor(transitions = {}) {
        super("align", transitions)
    }

    run(context) {
        const { source, rows } = context
        const owners = ownersFor(source, rows)

        const required = source.chars.filter((c) => c.required)
        const unfilled = required.filter((c) => owners[c.index] === null)
        const missingDefs = missingDefinitions(rows)
        const reused = reusedCounters(source, rows.cells)

        const errors = []
        const feedback = []
        if (unfilled.length > required.length * MAX_UNFILLED) {
            errors.push(`${unfilled.length} of ${required.length} characters have no counter`)
            feedback.push(unfilledFeedback(unfilled))
        }
        if (missingDefs.length > 0) {
            errors.push(`missing token definitions for counters ${missingDefs.join(", ")}`)
            feedback.push(missingDefinitionsFeedback(missingDefs))
        }
        if (reused.length > 0) {
            errors.push(`counters reused for separate tokens: ${reused.join(", ")}`)
            feedback.push(reusedCountersFeedback(reused))
        }

        if (errors.length > 0) {
            return this.reject(context, {
                label: "align",
                errors: errors.join("; "),
                feedback: feedback.join("\n"),
            })
        }

        context.log(
            `aligned ${rows.cells.size} cells, ${rows.definitions.size} definitions; ${unfilled.length} of ${required.length} characters unfilled`
        )
        context.owners = owners
        context.glossSpans = glossSpansFor(source, rows.cells, rows.glosses)
        return "passed"
    }
}

module.exports = { AlignState }
