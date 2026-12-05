# Backlog

## Reading UX

**Shipped:** Inline-expand study (see `.cursor/plans/inline_expand_reader_ux.plan.md`, refined in `.cursor/plans/chunk_basket_expand_259934e6.plan.md`). Tap a token → `StudyExpand` mounts at that token’s designated display hook in `ReadingColumn` (every 10 tokens in the existing orig walk, plus end-of-segment; empty hooks emit nothing so they don’t break the line). Phone tabs Interlinear / Commentary / Word; desktop shows Interlinear + Commentary with a compact Word strip. Line study content is ±5 tokens in-segment (`STUDY_CONTEXT_RADIUS`); gloss focus / shift-selection keep explicit spans. Page is the only scroll container (no nested panel scroll); horizontal bleed clipped (`overflow-x: clip`) so commentary can’t force side-scroll. Side rail retired; poem lines hug content width (`width: max-content` on `.reading-orig`).

**Open — Expand outside shrink-wrapped orig (RTL shift):** Hooks currently insert `StudyExpand` *inside* `.reading-orig`. The panel’s `width: 100%` forces that `max-content` box to full column width, so RTL (e.g. Arabic) jumps right on open. Fix: flush orig slices and mount the expand as a **sibling** under `.reading-para` (~15–25 LOC in `ReadingColumn`), so opening can’t widen the text box. Avoid relying on `:dir(rtl) { margin-inline-start: auto }` as the real fix.

**Open — Word panel:** Word is a phone tab + compact desktop strip, but for reading it still duplicates the selected interlinear unit. Decide whether to keep it as the edit surface, fold edit into the pressed study unit (long-press / Edit), or drop token editing from the expand until authoring UX is redesigned.

**Open — Flowing interlinear pane:** `LineStudyPanel` still uses vertical per-token cards (`.study-unit`), which feels blocky next to the reading column’s continuous orig + translit lines. Orig / translit / literal share token order, so the pane can use the same flowing-subline model (2–3 inline rows) instead of column stacks — small change (~`LineStudyPanel.tsx` + CSS).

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

**Validation:** AI create runs `writeGate.acceptAnnotation` (assemble → shared Ajv schema → invariants → source fidelity), with one repair roundtrip. Client read/seed stays schema-only via `assertPassage` (thin wrapper over the same Ajv compile).

**Shipped — Structure the AI server + shared validation (POC cleanup):** Write-gate and one Ajv compile live under `src/passage/` (`writeGate.js`, `validatePassageSchema.js`, `checkSourceFidelity.js`, …); `dev/aiPassageMiddleware.js` is the thin Gemini adapter (HTTP, model failover, parse/normalize, attempt/repair). Shared helpers remain CommonJS `.js` so webpack-dev-server can `require` them (ESLint Node-globals carve-out still applies).

**Still open:** Zod/Valibot migration (below); optionally call the write-gate from store `write` so manual/API writes share the same path; BYOK / production AI proxy.

## Runtime validation (Zod / similar)

Hand-rolled type guards (e.g. catalog `isPassageListItem`) are more ceremony than we want at every parse boundary. `assertPassage` is Ajv against `interlinear.schema.json` only.

**Direction:** adopt a schema library where parse owns both runtime check and TypeScript type — **Zod** or **Valibot** are the usual picks; TypeBox stays closer to JSON Schema if we want to keep Ajv.

- Start with small DTOs (catalog index items, future API payloads).
- Optionally migrate `Passage` off JSON Schema later if one library everywhere is worth it.
- Goal: stop writing `typeof` / type-predicate cruft at fetch and IDB edges.

**Read vs write validation:** Keep **read/seed** on schema only so stored or shipped JSON isn’t rejected for semantic rules. Write-time invariants live in `checkPassageInvariants.js` and gate AI create today; optionally call the same helper from store `write` later so manual/API writes share the gate.
