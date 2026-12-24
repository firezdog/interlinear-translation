const { PassageContext } = require("../aiPassage/PassageRun")
const { SourceIndex } = require("../aiPassage/SourceIndex")

/** A quiet context mid-run (one attempt used), for testing a state alone. */
function fakeContext(text, overrides = {}) {
    const context = new PassageContext({
        source: new SourceIndex(text),
        text,
        maxAttempts: 2,
    })
    return Object.assign(
        context,
        { attempts: 1, raw: "", log: () => {} },
        overrides
    )
}

/** A parsed token row whose annotations are recognisable by its text. */
function tokenRow(start, text) {
    return {
        start,
        end: start + [...text].length - 1,
        text,
        transliteration: `tl:${text}`,
        translation: `tr:${text}`,
    }
}

module.exports = { fakeContext, tokenRow }
