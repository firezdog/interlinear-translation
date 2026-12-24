# Backlog

## Reading

**RTL expand:** `StudyExpand` still mounts inside `.reading-orig` (`width: max-content`). Its `width: 100%` stretches that box to the column, so RTL text jumps on open. Mount the expand as a sibling under `.reading-para` so opening cannot widen the text.

## Passage store

**Catalog upsert:** `write(..., meta?: { name })` optionally upserts the picker row. Split save from catalog upsert, or store a display title on the passage and refresh the catalog from the document.

**UI prefs:** Nothing is in `localStorage` yet. Worth saving the last passage and the transliteration / translation toggles. Data stays per browser until a sync backend exists.

## AI authoring

Local create is in (dev-server `POST /api/ai/passage`, boundary-only `T | startIndex` / `G` rows assembled deterministically into a `Passage`, validated by schema, invariants, and source fidelity with one repair; live eval harness via `npm run eval:ai`). Production stays static.

- **Long-passage chunking:** Split long inputs by paragraph/line groups (e.g., ~500–800 chars), annotate chunks in parallel, and stitch `segments`, `tokens`, and `glosses` with shifted offsets. Avoids output-length fatigue/skipped boundaries on 4k+ char texts and cuts latency.
- **Oversized-token guard & grading pass:** Add a deterministic check in `AlignState` (or a `GradeState`) for abnormally long tokens (e.g., >25–30 chars or crossing sentence-ending punctuation) to catch skipped `T` rows when a token stretches across a gap. Optionally add an LLM grading pass on eval fixtures to score linguistic quality (word boundaries, transliterations, glosses).
- **Production key / hosting:** Still open: BYOK (key stays on the device) or a backend proxy, and whether assistance is full-passage bootstrap or gloss suggestions only. A shared demo key is a poor fit for a static site.

## Validation

Reads and store writes use Ajv (`assertPassage`) plus a hand-rolled catalog guard. AI create also runs invariants and source fidelity.

- Adopt Zod or Valibot so a parse returns the TypeScript type. Start with small DTOs (catalog items, API payloads). Move `Passage` off JSON Schema only if one library everywhere is worth it.
- Keep read/seed on schema only. Optionally run the write-gate from store `write` so manual saves share the AI create checks.

## Data model

**One `text` on `Passage`:** Join paragraphs with `"\n"`. `Segment` keeps only `label?`, `start`, and `end`. `Token.charStart` / `charEnd` become offsets into `passage.text`. That drops the copied segment text and the cross-segment branch of `glossSpanText`. Touches types, schema, invariants, source fidelity, assemble/create, index/project, tests, and a one-time migration of stored JSON. Later edits to source text would shift offsets. The reader refactor has landed, so this is unblocked.
