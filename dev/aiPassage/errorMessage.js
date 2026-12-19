function errorMessage(err) {
    return err instanceof Error ? err.message : String(err)
}

module.exports = { errorMessage }
