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

/** First character index of each token in `passage`. */
function tokenStartIndices(source, passage) {
    return passage.tokens.map((token) => {
        const segmentIndex = passage.segments.findIndex(
            (s) => token.offset >= s.start && token.offset <= s.end
        )
        const first = source.lines[segmentIndex].chars.find(
            (c) => c.charStart >= token.charStart && c.charEnd <= token.charEnd
        )
        return first ? first.index : 0
    })
}

/** The boundary table a model would return to produce `passage`. */
function boundaryExampleFromPassage(passage) {
    const source = sourceOfPassage(passage)
    const starts = tokenStartIndices(source, passage)
    const tokenRows = passage.tokens.map((t, i) =>
        ["T", String(starts[i]), t.transliteration, t.translation].join(" | ")
    )
    const glossRows = passage.glosses.map((g) => {
        const start = starts[g.start]
        const end = starts[g.end]
        return [
            "G",
            start === end ? String(start) : `${start}-${end}`,
            g.content,
        ].join(" | ")
    })
    return [...tokenRows, ...glossRows].join("\n")
}

const SYSTEM_INSTRUCTION = [
    "You annotate source lines for an interlinear language-study Passage.",
    "The source is printed as indexed characters, index:character. Indices run on across lines. ␠ stands for a space.",
    "Do not rewrite the source text.",
    "",
    "Mark where each token begins using its starting character index:",
    "- A token is a meaningful word, compound, or grammatical particle, not one character each unless appropriate.",
    "- Every character from a token's startIndex up to the next token's startIndex belongs to that token (including trailing spaces or punctuation).",
    "- Do not split between a base character and its combining marks.",
    "- Start a new token at the beginning of each line if a word does not continue from the previous line.",
    "",
    "Respond with two parts only, no JSON, no markdown, no commentary:",
    "1. One token row per token, in ascending startIndex order:",
    "   T | startIndex | transliteration | translation",
    "   transliteration: Latin phonetics (pinyin with tones, romaji, etc.); leave empty if unknown.",
    "   translation: short literal/idiomatic meaning of that token.",
    "2. A few high-value gloss notes (about 2-8), after the token rows:",
    "   G | startIndex | note",
    "   G | firstStartIndex-lastStartIndex | note",
    "   Gloss indices refer to token startIndex values. Overlapping ranges are fine.",
    "   Prefer scholarship-backed explanations when useful; use the title only as context.",
    "",
    "Example (format only; do not copy its wording onto other texts).",
    "Source lines:",
    renderNumberedLines(sourceOfPassage(fewShotPassage)),
    "Response:",
    boundaryExampleFromPassage(fewShotPassage),
].join("\n")

function initialPrompt(source, title) {
    const trimmedTitle = String(title ?? "").trim()
    return [
        "Annotate these source lines. Use the text as given; do not substitute another version of it.",
        ...(trimmedTitle ? [`Title (context only): ${trimmedTitle}`] : []),
        "Source lines:",
        renderNumberedLines(source),
    ].join("\n")
}

/**
 * Ask the AI client to mark token start indices and glosses. Writes `context.raw`.
 * Owns the prompt: how the source is shown, the boundary rules, and the example.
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

module.exports = { AnnotateState, renderNumberedLines, boundaryExampleFromPassage }
