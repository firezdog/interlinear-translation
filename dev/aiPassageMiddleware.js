/**
 * Dev-only webpack-dev-server middleware: POST /api/ai/passage
 * We own the source text and build the Passage from it.
 * Gemini only returns rows assigning numbered characters to tokens and glosses.
 */

const { AiPassageEndpoint } = require("./aiPassage/AiPassageEndpoint")
const { GeminiClient } = require("./aiPassage/GeminiClient")
const { PassageContext, PassageRun } = require("./aiPassage/PassageRun")
const {
    AlignState,
    AnnotateState,
    AssembleState,
    ParseState,
    State,
    TerminalState,
    ValidateState,
} = require("./aiPassage/states")

const aiPassageEndpoint = new AiPassageEndpoint()

function aiPassageMiddleware(req, res, next) {
    if (!aiPassageEndpoint.matches(req)) {
        next()
        return
    }
    aiPassageEndpoint.handle(req, res)
}

module.exports = {
    aiPassageMiddleware,
    generatePassage: PassageRun.generate,
    createPassageStates: PassageRun.createStates,
    GeminiClient,
    PassageRun,
    PassageContext,
    State,
    AnnotateState,
    ParseState,
    AlignState,
    AssembleState,
    ValidateState,
    TerminalState,
}
