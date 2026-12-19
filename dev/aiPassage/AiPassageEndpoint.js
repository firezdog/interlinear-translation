const { errorMessage } = require("./errorMessage")
const { PassageRun } = require("./PassageRun")

/** HTTP contract with the browser client (see src/clients/aiPassage.ts). */
const STATUS = {
    OK: 200,
    BAD_REQUEST: 400,
    SERVER_ERROR: 500,
    BAD_GATEWAY: 502,
    UNAVAILABLE: 503,
}

/** Maps domain failure kinds from PassageRun to HTTP status codes. */
const FAILURE_STATUS = {
    not_configured: STATUS.UNAVAILABLE,
    invalid_request: STATUS.BAD_REQUEST,
    upstream_failed: STATUS.BAD_GATEWAY,
    invalid_output: STATUS.BAD_REQUEST,
}

/** POST /api/ai/passage */
class AiPassageEndpoint {
    matches(req) {
        const url = new URL(req.url, "http://localhost")
        return req.method === "POST" && url.pathname === "/api/ai/passage"
    }

    async handle(req, res) {
        try {
            const raw = await new Promise((resolve, reject) => {
                const chunks = []
                req.on("data", (chunk) => chunks.push(chunk))
                req.on("end", () =>
                    resolve(Buffer.concat(chunks).toString("utf8"))
                )
                req.on("error", reject)
            })

            let body
            try {
                body = raw ? JSON.parse(raw) : {}
            } catch {
                res.writeHead(STATUS.BAD_REQUEST, {
                    "Content-Type": "text/plain",
                })
                res.end("invalid JSON")
                return
            }

            const result = await PassageRun.generate({
                text: body.text,
                title: body.title,
                apiKey: process.env.GEMINI_API_KEY,
            })

            if (result.error) {
                res.writeHead(
                    FAILURE_STATUS[result.failure] ?? STATUS.SERVER_ERROR,
                    { "Content-Type": "text/plain" }
                )
                res.end(result.error)
                return
            }

            res.writeHead(STATUS.OK, { "Content-Type": "application/json" })
            res.end(JSON.stringify(result.passage))
        } catch (err) {
            res.writeHead(STATUS.SERVER_ERROR, { "Content-Type": "text/plain" })
            res.end(errorMessage(err))
        }
    }
}

module.exports = { AiPassageEndpoint }
