/**
 * Dev-only webpack-dev-server middleware: POST /api/ai/passage
 * We own source lines / segment.text / token.content.
 * Gemini only returns token forms + translit/translation + glosses.
 */

const { AiPassageEndpoint } = require("./aiPassage/AiPassageEndpoint")
const { Annotation } = require("./aiPassage/Annotation")
const { GeminiClient } = require("./aiPassage/GeminiClient")
const { PassageContext, PassageRun } = require("./aiPassage/PassageRun")
const {
    AnnotateState,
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
    normalizeAnnotation: Annotation.normalize,
    parseJsonObject: Annotation.parse,
    createPassageStates: PassageRun.createStates,
    GeminiClient,
    Annotation,
    PassageRun,
    PassageContext,
    State,
    AnnotateState,
    ParseState,
    ValidateState,
    TerminalState,
}
