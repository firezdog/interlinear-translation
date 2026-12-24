/** Letters, combining marks, and numbers: the characters a reader needs annotated. */
const LEXICAL = /[\p{L}\p{M}\p{N}]/u
const VISIBLE = /\S/u

/**
 * Non-empty lines from source (same split as local create).
 * @param {string} text
 * @returns {string[]}
 */
function splitSourceLines(text) {
    return String(text)
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0)
}

/**
 * Every character of the source, numbered with one index across all lines.
 *
 * Characters are Unicode code points, so the model never sees half of one.
 * Each keeps the UTF-16 range (`charStart`, `charEnd`) that Passage uses.
 *
 * `required` marks the characters that must end up in a token: the line's
 * lexical characters, or everything visible on a line that has none. Every
 * line therefore has at least one.
 */
class SourceIndex {
    constructor(text) {
        this.lines = []
        this.chars = []
        for (const lineText of splitSourceLines(text)) this.addLine(lineText)
    }

    get length() {
        return this.chars.length
    }

    addLine(text) {
        const required = LEXICAL.test(text) ? LEXICAL : VISIBLE
        const chars = []
        let charStart = 0
        for (const char of text) {
            chars.push({
                index: this.length + chars.length,
                char,
                charStart,
                charEnd: charStart + char.length,
                visible: VISIBLE.test(char),
                required: required.test(char),
            })
            charStart += char.length
        }
        this.lines.push({ text, chars })
        this.chars = this.chars.concat(chars)
    }
}

module.exports = { SourceIndex }
