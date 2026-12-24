const { State } = require("./State")

/** Owner of required characters that no row claimed: a token left blank. */
const BLANK = { transliteration: "", translation: "" }

/** Split `items` into maximal runs of neighbours with the same key. */
function runsBy(items, keyOf) {
    const runs = []
    for (const item of items) {
        const key = keyOf(item)
        const current = runs.at(-1)
        if (current?.key === key) current.items.push(item)
        else runs.push({ key, items: [item] })
    }
    return runs
}

/** Drop whitespace from both ends; an all-whitespace run becomes empty. */
function trimChars(chars) {
    const first = chars.findIndex((c) => c.visible)
    const last = chars.findLastIndex((c) => c.visible)
    return chars.slice(Math.max(first, 0), last + 1)
}

/**
 * Tokens of one line: each run of characters with the same owner.
 * Characters with no owner that are not required stay as plain text.
 */
function runsByOwner(line, owners) {
    return runsBy(
        line.chars,
        (c) => owners[c.index] ?? (c.required ? BLANK : null)
    )
        .filter((run) => run.key !== null)
        .map((run) => ({ line, owner: run.key, chars: trimChars(run.items) }))
        .filter((token) => token.chars.length > 0)
}

/** First and last token matching `belongs`, as an inclusive range. */
function tokenRange(tokens, belongs) {
    return {
        start: tokens.findIndex(belongs),
        end: tokens.findLastIndex(belongs),
    }
}

function touches(token, span) {
    return (
        token.chars[0].index <= span.end &&
        token.chars.at(-1).index >= span.start
    )
}

function toPassageToken({ line, owner, chars }, offset) {
    const { charStart } = chars[0]
    const { charEnd } = chars.at(-1)
    return {
        offset,
        content: line.text.slice(charStart, charEnd),
        charStart,
        charEnd,
        transliteration: owner.transliteration,
        translation: owner.translation,
    }
}

/** Read the Passage off the character table. */
function assemble(source, owners, glossRows) {
    const tokens = source.lines.flatMap((line) => runsByOwner(line, owners))
    return {
        offset: 0,
        length: tokens.length,
        segments: source.lines.map((line) => ({
            text: line.text,
            ...tokenRange(tokens, (token) => token.line === line),
        })),
        tokens: tokens.map(toPassageToken),
        glosses: glossRows
            .map((row) => ({
                ...tokenRange(tokens, (token) => touches(token, row)),
                content: row.content,
            }))
            .filter((gloss) => gloss.start !== -1)
            .map((gloss, i) => ({ id: `g-${i}`, ...gloss })),
    }
}

/**
 * Turn the character table into a Passage. Writes `context.passage`.
 * Pure conversion: nothing here depends on the model behaving, so it always
 * passes.
 */
class AssembleState extends State {
    constructor(transitions = {}) {
        super("assemble", transitions)
    }

    run(context) {
        context.passage = assemble(
            context.source,
            context.owners,
            context.rows.glosses
        )
        return "passed"
    }
}

module.exports = { AssembleState, assemble }
