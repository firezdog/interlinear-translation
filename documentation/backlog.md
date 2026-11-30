# Backlog

## Reading UX

**Shipped:** Inline-expand study (see `.cursor/plans/inline_expand_reader_ux.plan.md`). Tap a token → `StudyExpand` under that paragraph; phone tabs Interlinear / Commentary; desktop shows both panes. Side rail retired; poem lines hug content width; gloss panel pins to the tightest card without document jump.

**Open — Word panel:** `WordPanel` still sits at the top of the expand for inline edit of transliteration / literal. For reading it duplicates the selected interlinear unit. Decide whether to keep it as the edit surface, fold edit into the pressed study unit (long-press / Edit), or drop token editing from the expand until authoring UX is redesigned.

**Open — Flowing interlinear pane:** `LineStudyPanel` still uses vertical per-token cards (`.study-unit`), which feels blocky next to the reading column’s continuous orig + translit lines. Orig / translit / literal share token order, so the pane can use the same flowing-subline model (2–3 inline rows) instead of column stacks — small change (~`LineStudyPanel.tsx` + CSS). Main awkward case is a single-token select in a long prose segment (gloss focus and shift-selection already narrow the range).

Other reading polish left out of that plan (bottom-sheet / overlay, authoring compose inside the expand) stays deferred unless place-keeping or edit flow demands it.

## PassageStore follow-ups

**Catalog upsert API:** Today `write(..., meta?: { name })` optionally upserts the picker row — workable, easy to misuse. Prefer later either split `save` vs `create`/`upsertCatalog`, or a display title on the passage so write can refresh catalog from the document.

**Optional:** `localStorage` for light UI prefs (last selected passage, transliteration toggle, etc.). Still relevant after inline expand — prefs like last selected passage and default study tab (Interlinear vs Commentary) would help on phone.

Persistence remains per browser / per origin until a sync backend exists.

## AI-assisted passage authoring (beyond local create)

Local create is shipped: `POST /api/ai/passage` on webpack-dev-server with `GEMINI_API_KEY` from `.env`; key never ships; production stays static. **Annotate-only:** server owns source lines / `segment.text` / `token.content` / offsets; the model returns token `form` + translit/translation + glosses, then `assemblePassageFromAnnotation` builds the Passage.

Still open for end users / productization:

| Approach | Notes |
|---|---|
| **Bring-your-own key (BYOK)** | User pastes a provider key (stored locally); privacy/cost sit with them. |
| **Backend / serverless proxy** | Auth, quotas, prompts — leaves pure static hosting. |
| **Shared demo API key** | Fragile; poor fit for an open Pages site. |

**Open questions:** scope of assistance (full passage bootstrap vs. gloss suggestions only); whether agent features stay maintainer/dev-only or ship via BYOK.

**Validation:** AI create assembles from annotation, then schema → write-time invariants (`checkPassageInvariants.js`) → source-fidelity, with one repair roundtrip. Client read/seed stays schema-only via `assertPassage`.

**Open — Structure the AI server + shared validation (POC cleanup):** The local create path works, but the seams are getting messy:

- Shared helpers live as CommonJS `.js` under `src/passage/` (`assemblePassageFromAnnotation.js`, `checkPassageInvariants.js`) so webpack-dev-server middleware can `require` them; ESLint needs a Node-globals carve-out; the middleware re-exports those helpers for tests.
- Schema validation is duplicated: client `assertPassage` (TS + Ajv) and middleware `validatePassageJson` (separate Ajv compile of the same JSON Schema).
- `dev/aiPassageMiddleware.js` owns HTTP, Gemini calls/retries, prompt/repair, assembly, and the full write-gate pipeline in one file.

Prefer a clearer split later: one shared write-gate module (assemble → schema → invariants → source fidelity) usable from Node without dual Ajv / CJS-in-`src` hacks; keep Gemini + repair orchestration in a thin `dev/` (or future serverless) adapter. Coordinate with the Zod / read-vs-write notes below rather than inventing a third validation stack.

## Runtime validation (Zod / similar)

Hand-rolled type guards (e.g. catalog `isPassageListItem`) are more ceremony than we want at every parse boundary. `assertPassage` is Ajv against `interlinear.schema.json` only.

**Direction:** adopt a schema library where parse owns both runtime check and TypeScript type — **Zod** or **Valibot** are the usual picks; TypeBox stays closer to JSON Schema if we want to keep Ajv.

- Start with small DTOs (catalog index items, future API payloads).
- Optionally migrate `Passage` off JSON Schema later if one library everywhere is worth it.
- Goal: stop writing `typeof` / type-predicate cruft at fetch and IDB edges.

**Read vs write validation:** Keep **read/seed** on schema only so stored or shipped JSON isn’t rejected for semantic rules. Write-time invariants live in `checkPassageInvariants.js` and gate AI create today; optionally call the same helper from store `write` later so manual/API writes share the gate.
