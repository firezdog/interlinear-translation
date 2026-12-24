const fewShotPassage = require("../../../public/passages/jing-ye-si/1.json")
const { errorMessage } = require("../errorMessage")
const { SourceIndex } = require("../SourceIndex")
const { State } = require("./State")

/** Source lines as the model sees them: every character with its index. */
function renderNumberedLines(source) {
    return source.lines
        .map(({ chars }, i) => {
            const cells = chars.map(
                ({ index, char, visible }) => `${index}:${visible ? char : "␠"}`
            )
            return `L${i}: ${cells.join(" ")}`
        })
        .join("\n")
}

/** The source text a Passage was made from. */
function sourceOfPassage(passage) {
    return new SourceIndex(passage.segments.map((s) => s.text).join("\n"))
}

/**
 * The counter each source character belongs to when filling in its cell.
 * Characters between tokens (spaces, trailing punctuation) carry the
 * preceding token's counter on their line; leading gaps carry the next one.
 */
function countersFromPassage(passage) {
    const source = sourceOfPassage(passage)
    const counters = Array(source.length).fill(null)

    passage.tokens.forEach((token, i) => {
        const segmentIndex = passage.segments.findIndex(
            (s) => token.offset >= s.start && token.offset <= s.end
        )
        for (const c of source.lines[segmentIndex].chars) {
            if (c.charStart >= token.charStart && c.charEnd <= token.charEnd) {
                counters[c.index] = i + 1
            }
        }
    })

    for (const line of source.lines) {
        let current =
            line.chars.map((c) => counters[c.index]).find((v) => v !== null) ?? 1
        for (const c of line.chars) {
            if (counters[c.index] === null) counters[c.index] = current
            else current = counters[c.index]
        }
    }

    return { source, counters }
}

function filledCells(source, counters) {
    return source.lines
        .map((line) =>
            line.chars.map((c) => `${c.index}=${counters[c.index]}`).join(", ")
        )
        .join("\n")
}

/** The filled table a model would return to produce `passage`. */
function counterExampleFromPassage(passage) {
    const { source, counters } = countersFromPassage(passage)
    const tokenRows = passage.tokens.map((t, i) =>
        ["T", String(i + 1), t.transliteration, t.translation].join(" | ")
    )
    const glossRows = passage.glosses.map((g) =>
        [
            "G",
            g.start === g.end ? String(g.start + 1) : `${g.start + 1}-${g.end + 1}`,
            g.content,
        ].join(" | ")
    )
    return [filledCells(source, counters), ...tokenRows, ...glossRows].join("\n")
}

const SYSTEM_INSTRUCTION = [
    "You annotate source lines for an interlinear language-study Passage by filling in a printed character table.",
    "The source is already printed as cells, index:character. Indices run on across lines. ␠ stands for a space.",
    "Do not rewrite the source text. Do not give ranges.",
    "",
    "Keep a token counter in your head. It starts at 1 for cell 0.",
    "Read the cells left to right, line by line. Every cell gets a counter number:",
    "- If the cell continues the current token (including trailing spaces or punctuation after it), write the current counter value again.",
    "- If the cell begins a new token, increase the counter by 1 first, then write that new value.",
    "A token is a meaningful word, compound, or grammatical particle, not one character each unless appropriate. Never skip a cell.",
    "- Do not increase the counter between a base character and its combining marks; those cells share the same counter.",
    "",
    "Respond with three parts only, no JSON, no markdown, no commentary:",
    "1. The filled cells, in index order: index=counter, index=counter, ...",
    "2. One token definition per counter value, in counter order:",
    "   T | counter | transliteration | translation",
    "   transliteration: Latin phonetics (pinyin with tones, romaji, etc.); leave empty if unknown.",
    "   translation: short literal/idiomatic meaning of that token.",
    "3. A few high-value gloss notes (about 2-8), after the token definitions:",
    "   G | counter | note",
    "   G | firstCounter-lastCounter | note",
    "   Gloss counters refer to token counter values. Overlapping ranges are fine.",
    "   Prefer scholarship-backed explanations when useful; use the title only as context.",
    "",
    "Example (format only; do not copy its wording onto other texts).",
    "Source lines:",
    renderNumberedLines(sourceOfPassage(fewShotPassage)),
    "Response:",
    counterExampleFromPassage(fewShotPassage),
].join("\n")

function initialPrompt(source, title) {
    const trimmedTitle = String(title ?? "").trim()
    return [
        "Fill in this character table. Use the text as given; do not substitute another version of it.",
        ...(trimmedTitle ? [`Title (context only): ${trimmedTitle}`] : []),
        "Source lines:",
        renderNumberedLines(source),
    ].join("\n")
}

/**
 * Ask the AI client to fill in the character table. Writes `context.raw`.
 * Owns the prompt: how the table is shown, the counter rules, and the example.
 * Failover is handled inside `client.generate`.
 */
class AnnotateState extends State {
    constructor(transitions = {}) {
        super("annotate", transitions)
    }

    async run(context, client) {
        if (context.contents.length === 0) {
            context.contents.push({
                role: "user",
                parts: [{ text: initialPrompt(context.source, context.title) }],
            })
        }

        context.attempts += 1
        try {
            context.raw = await client.generate({
                systemInstruction: SYSTEM_INSTRUCTION,
                contents: context.contents,
            })
            return "passed"
        } catch (err) {
            context.fail("upstream_failed", errorMessage(err))
            return "failed"
        }
    }
}

module.exports = { AnnotateState, renderNumberedLines, counterExampleFromPassage }
