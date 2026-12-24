require("dotenv").config({ quiet: true })

const fs = require("fs")
const path = require("path")
const { generatePassage } = require("./aiPassageMiddleware")

const PASSAGES_DIR = path.join(__dirname, "eval", "passages")
const FIXTURES_DIR = path.join(__dirname, "eval", "fixtures")

function parseArgs(argv) {
    let only = null
    let record = false
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--only" && argv[i + 1]) {
            only = new Set(
                argv[++i]
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
            )
        } else if (argv[i] === "--record") {
            record = true
        }
    }
    return { only, record }
}

function loadPassages(only) {
    return fs
        .readdirSync(PASSAGES_DIR)
        .filter((f) => f.endsWith(".txt"))
        .sort()
        .map((f) => ({
            id: f.slice(0, -4),
            text: fs.readFileSync(path.join(PASSAGES_DIR, f), "utf8").trim(),
        }))
        .filter((p) => !only || only.has(p.id))
}

/** Wrap fetch to capture attempts, model name, and the last raw text returned. */
function observeFetch() {
    const trace = { attempts: 0, model: "-", raw: "" }
    const fetchImpl = async (url, options) => {
        trace.attempts += 1
        const match = String(url).match(/\/models\/([^:?]+)/)
        if (match) trace.model = match[1]
        const res = await fetch(url, options)
        const clone = res.clone()
        const payload = await clone.json().catch(() => null)
        const parts = payload?.candidates?.[0]?.content?.parts
        if (Array.isArray(parts)) {
            trace.raw = parts
                .map((p) => p.text ?? "")
                .join("")
                .trim()
        }
        return res
    }
    return { trace, fetchImpl }
}

function summarize(id, result, trace, ms) {
    if (result.error) {
        return {
            id,
            ok: false,
            attempts: trace.attempts,
            model: trace.model,
            ms,
            error: result.error,
        }
    }
    const { tokens, glosses } = result.passage
    const totalChars = tokens.reduce((n, t) => n + [...t.content].length, 0)
    const blanks = tokens.filter((t) => !t.translation).length
    return {
        id,
        ok: true,
        attempts: trace.attempts,
        model: trace.model,
        ms,
        tokens: tokens.length,
        avgChars: tokens.length ? (totalChars / tokens.length).toFixed(1) : "0",
        glosses: glosses.length,
        blanks,
    }
}

function formatRow(s) {
    const head = `${s.id.padEnd(20)} ${s.ok ? "OK  " : "FAIL"} ${String(s.attempts).padStart(2)}x  ${String(s.ms).padStart(5)}ms  ${s.model.padEnd(25)}`
    if (!s.ok) return `${head} ${s.error}`
    return `${head} tok=${String(s.tokens).padStart(3)} avg=${s.avgChars.padStart(4)} gloss=${s.glosses} blank=${s.blanks}`
}

async function runOne(passage, apiKey, record) {
    const { trace, fetchImpl } = observeFetch()
    const started = Date.now()
    const result = await generatePassage({
        text: passage.text,
        title: passage.id,
        apiKey,
        fetchImpl,
    })
    const ms = Date.now() - started
    if (record && trace.raw) {
        fs.mkdirSync(FIXTURES_DIR, { recursive: true })
        fs.writeFileSync(
            path.join(FIXTURES_DIR, `${passage.id}.txt`),
            trace.raw + "\n"
        )
    }
    return summarize(passage.id, result, trace, ms)
}

async function main() {
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
        console.error("GEMINI_API_KEY is not set.")
        process.exit(1)
    }
    const { only, record } = parseArgs(process.argv.slice(2))
    const passages = loadPassages(only)
    if (passages.length === 0) {
        console.error("No matching passages found in", PASSAGES_DIR)
        process.exit(1)
    }

    const summaries = []
    for (const passage of passages) {
        const summary = await runOne(passage, apiKey, record)
        summaries.push(summary)
        console.log(formatRow(summary))
    }

    const passed = summaries.filter((s) => s.ok).length
    console.log(`\nSummary: ${passed}/${summaries.length} passed`)
    if (passed < summaries.length) process.exitCode = 1
}

main()
