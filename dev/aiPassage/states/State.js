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
    reject(context, { label, errors, feedback }) {
        context.log(`${label} failed: ${errors}`)
        if (!context.canRetry) {
            context.log("giving up")
            context.fail("invalid_output", `Passage failed validation: ${errors}`)
            return "failed"
        }
        context.recordFeedback(feedback)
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

module.exports = { State, TerminalState }
