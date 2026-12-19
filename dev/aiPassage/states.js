const {
    annotationFromPassage,
} = require("../../src/passage/assemblePassageFromAnnotation")
const fewShotPassage = require("../../public/passages/jing-ye-si/1.json")
const { Annotation } = require("./Annotation")
const { errorMessage } = require("./errorMessage")

/**
 * Base class for every state in the machine.
 * Subclasses implement `run(context, client)` and return an outcome string
 * (e.g. "passed", "retry", "failed"). The base class resolves transitions.
 */
class State {
    constructor(name, transitions = {}) {
        this.name = name
        this.transitions = transitions
    }

    get isTerminal() {
        return false
    }

    /** Subclasses override this to do their work and return an outcome string. */
    async run() {
        throw new Error(`${this.constructor.name}.run() is not implemented`)
    }

    /** Map an outcome returned by `run()` to the next State instance. */
    transition(outcome) {
        const next = this.transitions[outcome]
        if (!next) {
            throw new Error(
                `State "${this.name}" has no transition for outcome "${outcome}"`
            )
        }
        return next
    }

    /**
     * Shared failure path for any state that checks the model's output.
     * Logs the failure; then either gives up ("failed") or records feedback
     * for the model and asks for another pass ("retry").
     */
    reject(context, { label, errors, feedback, modelText }) {
        context.log(`${label} failed: ${errors}`)
        if (!context.canRetry) {
            context.log("giving up")
            context.fail("invalid_output", `Passage failed validation: ${errors}`)
            return "failed"
        }
        context.recordFeedback(feedback, modelText)
        return "retry"
    }
}

class TerminalState extends State {
    constructor(name) {
        super(name, {})
    }

    get isTerminal() {
        return true
    }

    async run() {
        return null
    }
}

/**
 * Ask the AI client to annotate the source lines.
 * Owns the annotation prompt, including the format rules and the few-shot example.
 * Failover is handled inside `client.generate`.
 */
class AnnotateState extends State {
    static example = annotationFromPassage(fewShotPassage)

    /** Format rules and shape, as system-prompt lines. */
    static formatInstructions(lineCount) {
        return [
            "Respond with one JSON object only (no markdown fences).",
            "Do NOT return segment.text, token.content, offsets, or charStart/charEnd — the server owns those.",
            "",
            "Return shape:",
            "{",
            '  "segments": [',
            "    {",
            '      "tokens": [',
            '        { "form": string, "transliteration": string, "translation": string }',
            "      ]",
            "    }",
            "  ],",
            '  "glosses": [',
            '    { "id": string, "start": int, "end": int, "content": string }',
            "  ]",
            "}",
            "",
            "Rules:",
            `- segments MUST have exactly ${lineCount} entries, one per numbered source line, in the same order.`,
            "- Each tokens array tokenizes that line into meaningful words/compounds (not one char unless appropriate).",
            "- form must be an exact contiguous substring of that line (JS string). Leave spaces/punctuation BETWEEN forms; do not invent characters.",
            "- Walking forms left-to-right must cover the lexical content of the line in order (punctuation/spaces may remain between them).",
            "- transliteration: Latin phonetics (pinyin with tones, romaji, etc.); may be empty if unknown.",
            "- translation: short literal/idiomatic gloss per token.",
            "- Token indices for glosses are global: line0 tokens, then line1, … starting at 0.",
            "- glosses: a few high-value notes (about 2–8), not one per token; overlapping ranges are fine.",
            "- Prefer scholarship-backed explanations when useful; use the title only as gloss context.",
            "- No extra properties.",
            "",
            "Example annotation JSON (shape only — do not copy its wording onto other texts):",
            JSON.stringify(AnnotateState.example),
        ]
    }

    static systemInstruction(lineCount) {
        return [
            "You annotate source lines for an interlinear language-study Passage.",
            ...AnnotateState.formatInstructions(lineCount),
        ].join("\n")
    }

    static initialPrompt(lineCount, title, numberedLines) {
        let userText = [
            "Annotate these source lines. Use each line verbatim; do not substitute another version of the text.",
            `There are exactly ${lineCount} lines; return exactly ${lineCount} segments.`,
        ].join("\n")
        if (title && String(title).trim()) {
            userText += `\nTitle (gloss context only): ${String(title).trim()}`
        }
        userText += `\nSource lines:\n${numberedLines}`
        return userText
    }

    constructor(transitions = {}) {
        super("annotate", transitions)
    }

    async run(context, client) {
        if (context.contents.length === 0) {
            context.contents.push({
                role: "user",
                parts: [
                    {
                        text: AnnotateState.initialPrompt(
                            context.lines.length,
                            context.title,
                            context.numberedLines
                        ),
                    },
                ],
            })
        }

        context.attempts += 1
        try {
            context.raw = await client.generate({
                systemInstruction: AnnotateState.systemInstruction(
                    context.lines.length
                ),
                contents: context.contents,
            })
            return "passed"
        } catch (err) {
            context.fail("upstream_failed", errorMessage(err))
            return "failed"
        }
    }
}

/**
 * Turn the model's raw text into an annotation object.
 * Owns the feedback for output that is not valid annotation JSON.
 */
class ParseState extends State {
    constructor(transitions = {}) {
        super("parse", transitions)
    }

    invalidJsonFeedback(message, numberedLines) {
        return [
            `That response was not a valid annotation JSON (${message}).`,
            "Return one valid annotation JSON object only (no markdown fences).",
            `Source lines again:\n${numberedLines}`,
        ].join("\n")
    }

    run(context) {
        try {
            context.annotation = Annotation.normalize(
                Annotation.parse(context.raw)
            )
            return "passed"
        } catch (err) {
            const message = errorMessage(err)
            return this.reject(context, {
                label: "parse",
                errors: message,
                feedback: this.invalidJsonFeedback(
                    message,
                    context.numberedLines
                ),
                modelText: context.raw,
            })
        }
    }
}

/**
 * Run the write-gate (assemble → schema → invariants → fidelity) on the annotation.
 * Owns the feedback for write-gate failures.
 */
class ValidateState extends State {
    constructor(transitions = {}) {
        super("validate", transitions)
    }

    repairPrompt(kind, errors, numberedLines) {
        if (kind === "assemble") {
            return [
                "That annotation could not be assembled onto the source lines.",
                `Error: ${errors}`,
                "Return a corrected annotation JSON only (same shape).",
                `Source lines again:\n${numberedLines}`,
            ].join("\n")
        }
        const label = kind === "fidelity" ? "source fidelity" : kind
        return [
            `That annotation failed ${label} checks after assembly.`,
            `Validation errors: ${errors}`,
            "Return a corrected annotation JSON only (same shape).",
            `Source lines again:\n${numberedLines}`,
        ].join("\n")
    }

    run(context) {
        const gate = Annotation.accept(
            context.lines,
            context.annotation,
            context.text
        )
        if (gate.ok) {
            context.passage = gate.passage
            return "passed"
        }

        return this.reject(context, {
            label: gate.kind === "fidelity" ? "source fidelity" : gate.kind,
            errors: gate.errors,
            feedback: this.repairPrompt(
                gate.kind,
                gate.errors,
                context.numberedLines
            ),
            modelText: JSON.stringify(context.annotation),
        })
    }
}

module.exports = {
    State,
    TerminalState,
    AnnotateState,
    ParseState,
    ValidateState,
}
