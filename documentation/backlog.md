# Backlog

## PassageStore follow-ups

**Catalog upsert API:** Today `write(..., meta?: { name })` optionally upserts the picker row — workable, easy to misuse. Prefer later either split `save` vs `create`/`upsertCatalog`, or a display title on the passage so write can refresh catalog from the document.

**Optional:** `localStorage` for light UI prefs (last selected passage, transliteration toggle, etc.).

Persistence remains per browser / per origin until a sync backend exists.

## AI-assisted passage authoring (beyond local create)

Local create is shipped: `POST /api/ai/passage` on webpack-dev-server with `GEMINI_API_KEY` from `.env`; key never ships; production stays static.

Still open for end users / productization:

| Approach | Notes |
|---|---|
| **Bring-your-own key (BYOK)** | User pastes a provider key (stored locally); privacy/cost sit with them. |
| **Backend / serverless proxy** | Auth, quotas, prompts — leaves pure static hosting. |
| **Shared demo API key** | Fragile; poor fit for an open Pages site. |

**Open questions:** scope of assistance (full passage bootstrap vs. gloss suggestions only); whether agent features stay maintainer/dev-only or ship via BYOK.

**Validation:** AI output must pass `assertPassage` (schema now; write-time semantic invariants next). Fail closed before Save.

## Runtime validation (Zod / similar)

Hand-rolled type guards (e.g. catalog `isPassageListItem`) are more ceremony than we want at every parse boundary. `assertPassage` is Ajv against `interlinear.schema.json` only.

**Direction:** adopt a schema library where parse owns both runtime check and TypeScript type — **Zod** or **Valibot** are the usual picks; TypeBox stays closer to JSON Schema if we want to keep Ajv.

- Start with small DTOs (catalog index items, future API payloads).
- Optionally migrate `Passage` off JSON Schema later if one library everywhere is worth it.
- Goal: stop writing `typeof` / type-predicate cruft at fetch and IDB edges.

**Read vs write validation:** Keep **read/seed** on schema only so stored or shipped JSON isn’t rejected for semantic rules. Restore deeper invariants (token `content` vs segment slice, contiguous segment partition, unique gloss ids, etc.) on **write/create** only — as a small follow-up.

**Priority for AI:** `assertPassage` (and the write-time invariant layer) is the gate for model output — schema today, full invariants next. Keep the shared utility so middleware and clients stay aligned.
