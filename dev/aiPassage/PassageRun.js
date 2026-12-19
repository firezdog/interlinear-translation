const {
    splitSourceLines,
} = require("../../src/passage/assemblePassageFromAnnotation")
const { GeminiClient } = require("./GeminiClient")
const {
    AnnotateState,
    ParseState,
    TerminalState,
    ValidateState,
} = require("./states")

/** Retry policy: one first attempt plus one retry, shared by all validation states. */
const MAX_ATTEMPTS = 2

/** Shared state carried through a single passage run. */
class PassageContext {
    constructor({ lines, numberedLines, text, title, maxAttempts }) {
        this.lines = lines
        this.numberedLines = numberedLines
        this.text = text
        this.title = title
        this.maxAttempts = maxAttempts
        this.attempts = 0
        this.contents = []
        this.raw = null
        this.annotation = null
        this.passage = null
        this.failure = null
        this.error = null
        this.started = Date.now()
    }

    get canRetry() {
        return this.attempts < this.maxAttempts
    }

    log(msg) {
        console.log(`[ai-passage] ${msg} (+${Date.now() - this.started}ms)`)
    }

    recordFeedback(feedback, modelText = this.raw) {
        this.contents.push(
            { role: "model", parts: [{ text: modelText }] },
            { role: "user", parts: [{ text: feedback }] }
        )
    }

    /** @param {"not_configured"|"invalid_request"|"upstream_failed"|"invalid_output"} failure */
    fail(failure, error) {
        this.failure = failure
        this.error = error
    }
}

/**
 * Orchestrates a passage run by stepping through `State` objects until
 * reaching a terminal state. Knows nothing about prompts or validation rules.
 *
 * Default policy:
 *   annotate: passed -> parse,    failed -> failed
 *   parse:    passed -> validate, retry  -> annotate, failed -> failed
 *   validate: passed -> done,     retry  -> annotate, failed -> failed
 */
class PassageRun {
    static validateInput({ apiKey, text }) {
        if (!apiKey) {
            return {
                failure: "not_configured",
                error:
                    "GEMINI_API_KEY is not set. Add it to the environment (or .env) to use AI passage create.",
            }
        }
        if (typeof text !== "string" || !text.trim()) {
            return { failure: "invalid_request", error: "text is required" }
        }

        const lines = splitSourceLines(text)
        if (lines.length === 0) {
            return { failure: "invalid_request", error: "text is required" }
        }

        const numberedLines = lines
            .map((line, i) => `[${i}] ${line}`)
            .join("\n")
        return { lines, numberedLines }
    }

    static createStates() {
        const done = new TerminalState("done")
        const failed = new TerminalState("failed")
        const annotate = new AnnotateState()
        const parse = new ParseState()
        const validate = new ValidateState()

        annotate.transitions = { passed: parse, failed }
        parse.transitions = { passed: validate, retry: annotate, failed }
        validate.transitions = { passed: done, retry: annotate, failed }

        return { annotate, parse, validate, done, failed }
    }

    /**
     * @returns {Promise<{ passage: object } | { error: string, failure: string }>}
     */
    static async generate({
        text,
        title,
        apiKey,
        fetchImpl = fetch,
        maxAttempts = MAX_ATTEMPTS,
        states = PassageRun.createStates(),
    }) {
        const validated = PassageRun.validateInput({ apiKey, text })
        if (validated.error) return validated

        const { lines, numberedLines } = validated
        const context = new PassageContext({
            lines,
            numberedLines,
            text,
            title,
            maxAttempts,
        })
        const client = new GeminiClient({
            apiKey,
            fetchImpl,
            log: (msg) => context.log(msg),
        })

        context.log(
            `start title=${JSON.stringify(title ?? "")} lines=${lines.length} chars=${text.length}`
        )

        const run = new PassageRun({
            initialState: states.annotate,
            context,
            client,
        })
        const finalState = await run.execute()

        if (finalState.name === "done") {
            context.log(
                `ok (tokens=${context.passage.tokens.length}, glosses=${context.passage.glosses.length}, model=${client.model})`
            )
            return { passage: context.passage }
        }
        return { failure: context.failure, error: context.error }
    }

    constructor({ initialState, context, client }) {
        this.state = initialState
        this.context = context
        this.client = client
    }

    async execute() {
        while (!this.state.isTerminal) {
            const outcome = await this.state.run(this.context, this.client)
            this.state = this.state.transition(outcome)
        }
        return this.state
    }
}

module.exports = { PassageRun, PassageContext }
