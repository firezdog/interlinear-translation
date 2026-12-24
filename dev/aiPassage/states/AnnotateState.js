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

/** The rows a model would write to produce `passage`. */
function rowsFromPassage(passage) {
    const source = sourceOfPassage(passage)
    const spans = passage.segments.flatMap((segment, i) => {
        const { chars } = source.lines[i]
        return passage.tokens.slice(segment.start, segment.end + 1).map((t) => ({
            start: chars.find((c) => c.charStart === t.charStart).index,
            end: chars.find((c) => c.charEnd === t.charEnd).index,
        }))
    })

    const tokenRows = passage.tokens.map((t, i) =>
        [
            "T",
            `${spans[i].start}-${spans[i].end}`,
            t.content,
            t.transliteration,
            t.translation,
        ].join(" | ")
    )
    const glossRows = passage.glosses.map((g) =>
        ["G", `${spans[g.start].start}-${spans[g.end].end}`, g.content].join(" | ")
    )
    return [...tokenRows, ...glossRows].join("\n")
}

const SYSTEM_INSTRUCTION = [
    "You annotate source lines for an interlinear language-study Passage.",
    "Every source character is given as index:character. Indices run on across lines. ␠ stands for a space.",
    "",
    "Respond with rows only, one per line, columns separated by |. No JSON, no markdown, no header, no commentary.",
    "",
    "T | start-end | text | transliteration | translation",
    "G | start-end | note",
    "",
    "T rows assign characters to tokens:",
    "- Adjacent characters can share a token. Group them into meaningful words/compounds (not one character each unless appropriate).",
    "- start-end are the indices of the token's first and last characters, inclusive.",
    "- text repeats exactly those characters, with ordinary spaces instead of ␠.",
    "- Go left to right, line by line. Tokens never overlap or cross lines. Every word must belong to a token.",
    "- Spaces and punctuation can join a token when they are part of it; otherwise leave them unassigned.",
    "- transliteration: Latin phonetics (pinyin with tones, romaji, etc.); leave empty if unknown.",
    "- translation: short literal/idiomatic meaning of the token.",
    "",
    "G rows are study notes, after all T rows:",
    "- start-end are source character indices, the same ones T rows use.",
    "- Write a few high-value notes (about 2-8), not one per token; overlapping ranges are fine.",
    "- Prefer scholarship-backed explanations when useful; use the title only as context.",
    "",
    "Example (format only; do not copy its wording onto other texts).",
    "Source lines:",
    renderNumberedLines(sourceOfPassage(fewShotPassage)),
    "Response:",
    rowsFromPassage(fewShotPassage),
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
 * Ask the AI client to annotate the source lines. Writes `context.raw`.
 * Owns the prompt: the row format, how the source is shown, and the example.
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

module.exports = { AnnotateState, renderNumberedLines, rowsFromPassage }
