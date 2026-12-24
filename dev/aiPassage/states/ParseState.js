const { State } = require("./State")

/** Blank lines and code fences carry no rows and are not worth a warning. */
const NOISE = /^\s*(```.*)?$/
const OUTER_PIPES = /^\s*\||\|\s*$/g
const SPAN = /^(\d+)(?:\s*[-–]\s*(\d+))?$/

/** Split into at most `count` trimmed cells; the last keeps any extra pipes. */
function splitCells(line, count) {
    const cells = line.replace(OUTER_PIPES, "").split("|")
    const last = cells.splice(count - 1).join("|")
    return [...cells, last].map((cell) => cell.trim())
}

/** "3-4" or "3" as an inclusive range, or null. */
function parseSpan(cell) {
    const match = SPAN.exec(cell ?? "")
    if (!match) return null
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    return start <= end ? { start, end } : null
}

function parseTokenRow(line) {
    const [tag, spanCell, echo = "", transliteration = "", translation = ""] =
        splitCells(line, 5)
    const span = parseSpan(spanCell)
    // The prompt shows spaces as ␠, so the model may echo them that way.
    const text = echo.replaceAll("␠", " ").trim()
    if (tag !== "T" || !span || !text) return null
    return { ...span, text, transliteration, translation }
}

function parseGlossRow(line) {
    const [tag, spanCell, content] = splitCells(line, 3)
    const span = parseSpan(spanCell)
    if (tag !== "G" || !span || !content) return null
    return { ...span, content }
}

/** Sort the model's lines into token rows, gloss rows, and unreadable lines. */
function parseRows(raw) {
    const rows = { tokens: [], glosses: [], malformed: [] }
    for (const line of raw.split(/\r?\n/).filter((l) => !NOISE.test(l))) {
        const token = parseTokenRow(line)
        const gloss = parseGlossRow(line)
        if (token) rows.tokens.push(token)
        else if (gloss) rows.glosses.push(gloss)
        else rows.malformed.push(line)
    }
    return rows
}

const NO_ROWS_FEEDBACK = [
    "That response had no readable token rows.",
    "Return rows only, one per line, with no JSON or markdown:",
    "T | start-end | text | transliteration | translation",
    "G | start-end | note",
].join("\n")

/**
 * Read the model's text as rows. Writes `context.rows`.
 * Owns row syntax and all tolerance for messy text, so later states can trust
 * the shape of what they are given.
 */
class ParseState extends State {
    constructor(transitions = {}) {
        super("parse", transitions)
    }

    run(context) {
        const rows = parseRows(context.raw)
        for (const line of rows.malformed) {
            context.log(`skipping unreadable row: ${line.slice(0, 120)}`)
        }

        if (rows.tokens.length === 0) {
            return this.reject(context, {
                label: "parse",
                errors: "model output had no readable token rows",
                feedback: NO_ROWS_FEEDBACK,
            })
        }

        context.rows = rows
        return "passed"
    }
}

module.exports = { ParseState }
