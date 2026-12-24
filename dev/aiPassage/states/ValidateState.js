const { checkPassageInvariants } = require("../../../src/passage/checkPassageInvariants")
const { checkSourceFidelity } = require("../../../src/passage/checkSourceFidelity")
const { validatePassageJson } = require("../../../src/passage/validatePassageSchema")
const { State } = require("./State")

/** The write gate, in order. Later checks assume earlier ones passed. */
const CHECKS = [
    { label: "schema", check: (passage) => validatePassageJson(passage) },
    { label: "invariants", check: (passage) => checkPassageInvariants(passage) },
    {
        label: "source fidelity",
        check: (passage, text) => checkSourceFidelity(passage, text),
    },
]

function repairFeedback(label, errors) {
    return [
        `The passage built from those rows failed ${label} checks.`,
        `Errors: ${errors}`,
        "Return the complete, corrected set of T and G rows for the numbered source lines.",
    ].join("\n")
}

/** Final gate on the assembled Passage. Owns the feedback for gate failures. */
class ValidateState extends State {
    constructor(transitions = {}) {
        super("validate", transitions)
    }

    run(context) {
        for (const { label, check } of CHECKS) {
            const { ok, errors } = check(context.passage, context.text)
            if (!ok) {
                return this.reject(context, {
                    label,
                    errors,
                    feedback: repairFeedback(label, errors),
                })
            }
        }
        return "passed"
    }
}

module.exports = { ValidateState }
