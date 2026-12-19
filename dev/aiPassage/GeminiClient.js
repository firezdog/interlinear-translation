const { errorMessage } = require("./errorMessage")

/**
 * Gemini HTTP transport with automatic capacity failover across `models`.
 * Remembers the last working model so subsequent calls start there.
 * Knows nothing about passages or prompts — states supply those.
 */
class GeminiClient {
    static DEFAULT_MODELS = [
        "gemini-flash-lite-latest",
        "gemini-3.1-flash-lite",
        "gemini-2.5-flash",
        "gemini-flash-latest",
    ]

    static models() {
        const preferred = process.env.GEMINI_MODEL?.trim()
        if (!preferred) return GeminiClient.DEFAULT_MODELS
        return [
            preferred,
            ...GeminiClient.DEFAULT_MODELS.filter((m) => m !== preferred),
        ]
    }

    static url(model) {
        return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    }

    /** Capacity / transient failures worth trying another model for. */
    static isRetryable(message, status) {
        if (status === 429 || status === 503) return true
        const m = String(message).toLowerCase()
        return (
            m.includes("high demand") ||
            m.includes("try again later") ||
            m.includes("unavailable") ||
            m.includes("resource_exhausted") ||
            m.includes("overloaded")
        )
    }

    constructor({ apiKey, models = GeminiClient.models(), fetchImpl = fetch, log }) {
        this.apiKey = apiKey
        this.models = models
        this.fetchImpl = fetchImpl
        this.log = log
        this.modelIndex = 0
    }

    get model() {
        return this.models[this.modelIndex]
    }

    /** One HTTP call. Throws with .status and .retryable on a bad response. */
    async request(model, { systemInstruction, contents, temperature = 0.2 }) {
        const res = await this.fetchImpl(
            `${GeminiClient.url(model)}?key=${encodeURIComponent(this.apiKey)}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    systemInstruction: {
                        parts: [{ text: systemInstruction }],
                    },
                    contents,
                    generationConfig: {
                        responseMimeType: "application/json",
                        temperature,
                    },
                }),
            }
        )
        const payload = await res.json().catch(() => ({}))
        if (!res.ok) {
            const message =
                payload?.error?.message || `Gemini HTTP ${res.status}`
            const err = new Error(message)
            err.status = res.status
            err.retryable = GeminiClient.isRetryable(message, res.status)
            throw err
        }

        const parts = payload?.candidates?.[0]?.content?.parts
        if (!Array.isArray(parts) || parts.length === 0) {
            const block = payload?.promptFeedback?.blockReason
            throw new Error(
                block
                    ? `Gemini blocked the request (${block})`
                    : "Gemini returned no content"
            )
        }
        const raw = parts
            .map((p) => p.text ?? "")
            .join("")
            .trim()
        if (!raw) throw new Error("Gemini returned empty text")
        return raw
    }

    /** Try the current model, then later models, on a capacity error. */
    async generate({ systemInstruction, contents, temperature = 0.2 }) {
        let lastErr = null
        for (let i = this.modelIndex; i < this.models.length; i++) {
            const candidate = this.models[i]
            try {
                if (i === this.modelIndex) {
                    this.log(`calling Gemini (${candidate})…`)
                } else {
                    this.log(`retrying with ${candidate}…`)
                }
                const raw = await this.request(candidate, {
                    systemInstruction,
                    contents,
                    temperature,
                })
                this.modelIndex = i
                this.log(
                    `Gemini responded (${raw.length} chars, model=${candidate})`
                )
                return raw
            } catch (err) {
                lastErr = err
                this.log(`Gemini error (${candidate}): ${errorMessage(err)}`)
                const retryable = Boolean(
                    err && typeof err === "object" && err.retryable
                )
                if (!retryable || i === this.models.length - 1) throw err
            }
        }
        throw lastErr
    }
}

module.exports = { GeminiClient }
