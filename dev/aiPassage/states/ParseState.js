const { State } = require("./State")

/** Blank lines and code fences carry no rows and are not worth a warning. */
const NOISE = /^\s*(```.*)?$/
const OUTER_PIPES = /^\s*\||\|\s*$/g
const ASSIGNMENT = /(\d+)\s*=\s*(\d+)/g
const COUNTER = /^(\d+)$/
const COUNTER_RANGE = /^(\d+)(?:\s*[-–]\s*(\d+))?$/

/** Split into at most `count` trimmed cells; the last keeps any extra pipes. */
function splitCells(line, count) {
    const cells = line.replace(OUTER_PIPES, "").split("|")
    const last = cells.splice(count - 1).join("|")
    return [...cells, last].map((cell) => cell.trim())
}

function parseCounter(cell) {
    const match = COUNTER.exec(cell ?? "")
    return match ? Number(match[1]) : null
}

/** "3-4" or "3" as an inclusive counter range, or null. */
function parseCounterRange(cell) {
    const match = COUNTER_RANGE.exec(cell ?? "")
    if (!match) return null
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    return start <= end ? { start, end } : null
}

function parseDefinitionRow(line) {
    const [, idCell, transliteration = "", translation = ""] = splitCells(line, 4)
    const id = parseCounter(idCell)
    if (id === null) return null
    return { id, definition: { transliteration, translation } }
}

function parseGlossRow(line) {
    const [, rangeCell, content] = splitCells(line, 3)
    const range = parseCounterRange(rangeCell)
    if (!range || !content) return null
    return { ...range, content }
}

/**
 * Sort the model's text into filled cells, token definitions, gloss rows,
 * and unreadable lines. The first value written for a cell wins.
 */
function parseRows(raw) {
    const rows = {
        cells: new Map(),
        definitions: new Map(),
        glosses: [],
        malformed: [],
        duplicates: 0,
    }

    for (const line of raw.split(/\r?\n/).filter((l) => !NOISE.test(l))) {
        if (/^T\s*\|/.test(line.trim())) {
            const parsed = parseDefinitionRow(line)
            if (parsed) rows.definitions.set(parsed.id, parsed.definition)
            else rows.malformed.push(line)
            continue
        }
        if (/^G\s*\|/.test(line.trim())) {
            const gloss = parseGlossRow(line)
            if (gloss) rows.glosses.push(gloss)
            else rows.malformed.push(line)
            continue
        }
        let found = 0
        for (const match of line.matchAll(ASSIGNMENT)) {
            found += 1
            const index = Number(match[1])
            if (rows.cells.has(index)) rows.duplicates += 1
            else rows.cells.set(index, Number(match[2]))
        }
        if (found === 0) rows.malformed.push(line)
    }

    return rows
}

const NO_CELLS_FEEDBACK = [
    "That response had no filled cells.",
    "Fill in the printed character table. Respond with three parts only, no JSON or markdown:",
    "1. Filled cells in index order: index=counter, index=counter, ...",
    "2. T | counter | transliteration | translation",
    "3. G | counter | note",
].join("\n")

/**
 * Read the model's filled table. Writes `context.rows`.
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
        if (rows.duplicates > 0) {
            context.log(`ignored ${rows.duplicates} duplicate filled cells`)
        }

        if (rows.cells.size === 0) {
            return this.reject(context, {
                label: "parse",
                errors: "model output had no filled cells",
                feedback: NO_CELLS_FEEDBACK,
            })
        }

        context.rows = rows
        return "passed"
    }
}

module.exports = { ParseState }
