/**
 * Single Ajv compile of interlinear.schema.json for client + AI write path.
 * Plain JS so webpack-dev-server middleware can require it.
 */

const { Ajv2020 } = require("ajv/dist/2020")
const passageSchema = require("./interlinear.schema.json")

const ajv = new Ajv2020({ allErrors: true })
const validateSchema = ajv.compile(passageSchema)

/**
 * Structural schema check only (Ajv).
 * @param {unknown} data
 * @returns {{ ok: true, errors: null } | { ok: false, errors: string }}
 */
function validatePassageJson(data) {
    if (validateSchema(data)) return { ok: true, errors: null }
    return {
        ok: false,
        errors: ajv.errorsText(validateSchema.errors, { separator: "; " }),
    }
}

module.exports = { validatePassageJson }
