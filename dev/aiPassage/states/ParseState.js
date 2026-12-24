const { State } = require("./State")

/** Blank lines and code fences carry no rows and are not worth a warning. */
const NOISE = /^\s*(```.*)?$/
const OUTER_PIPES = /^\s*\||\|\s*$/g
const INDEX = /^(\d+)$/
const INDEX_RANGE = /^(\d+)(?:\s*[-–]\s*(\d+))?$/

/** Split into at most `count` trimmed cells; the last keeps any extra pipes. */
function splitCells(line, count) {
    const cells = line.replace(OUTER_PIPES, "").split("|")
    const last = cells.splice(count - 1).join("|")
    return [...cells, last].map((cell) => cell.trim())
}

function parseIndex(cell) {
    const match = INDEX.exec(cell ?? "")
    return match ? Number(match[1]) : null
}

/** "3-10" or "3" as an inclusive index range, or null. */
function parseIndexRange(cell) {
    const match = INDEX_RANGE.exec(cell ?? "")
    if (!match) return null
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    return start <= end ? { start, end } : null
}

function parseTokenRow(line) {
    const [, startCell, transliteration = "", translation = ""] = splitCells(line, 4)
    const start = parseIndex(startCell)
    if (start === null) return null
    return { start, transliteration, translation }
}

function parseGlossRow(line) {
    const [, rangeCell, content] = splitCells(line, 3)
    const range = parseIndexRange(rangeCell)
    if (!range || !content) return null
    return { ...range, content }
}

/**
 * Sort the model's text into token boundary rows, gloss rows, and unreadable lines.
 * If two T rows name the same startIndex, the first one wins.
 */
function parseRows(raw) {
    const rows = {
        tokens: new Map(),
        glosses: [],
        malformed: [],
        duplicates: 0,
    }

    for (const line of raw.split(/\r?\n/).filter((l) => !NOISE.test(l))) {
        if (/^T\s*\|/.test(line.trim())) {
            const parsed = parseTokenRow(line)
            if (!parsed) {
                rows.malformed.push(line)
            } else if (rows.tokens.has(parsed.start)) {
                rows.duplicates += 1
            } else {
                rows.tokens.set(parsed.start, {
                    transliteration: parsed.transliteration,
                    translation: parsed.translation,
                })
            }
            continue
        }
        if (/^G\s*\|/.test(line.trim())) {
            const gloss = parseGlossRow(line)
            if (gloss) rows.glosses.push(gloss)
            else rows.malformed.push(line)
            continue
        }
        rows.malformed.push(line)
    }

    return rows
}

const NO_TOKENS_FEEDBACK = [
    "That response had no token rows.",
    "Respond with two parts only, no JSON or markdown:",
    "1. T | startIndex | transliteration | translation",
    "2. G | startIndex | note  (or G | firstStartIndex-lastStartIndex | note)",
].join("\n")

/**
 * Read the model's boundary table. Writes `context.rows`.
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
            context.log(`ignored ${rows.duplicates} duplicate token start indices`)
        }

        if (rows.tokens.size === 0) {
            return this.reject(context, {
                label: "parse",
                errors: "model output had no token rows",
                feedback: NO_TOKENS_FEEDBACK,
            })
        }

        context.rows = rows
        return "passed"
    }
}

module.exports = { ParseState }
