# Rework plan: text, onboarding, UI

Branch `rework-onboarding`. Owner's brief: the text reads like an LLM wrote it and alludes
instead of stating; the UI is far too complex at the start; want a gentle, skippable,
in-game tutorial with controls opening up gradually. Full authority to rework.

## Authoritative documents (in this folder)

| Topic | Document | Notes |
|---|---|---|
| Writing rules, glossary | `STYLE.md` | Glossary decision: standard terms (matrix, vector, number/entry, significant digits, zero). "Test deck" stays, defined on first use. |
| Behaviour, onboarding, unlocks, tutorial data format, RUN semantics | `ONBOARDING.md` | Codex-reviewed twice. Wins on behaviour. |
| Look: tokens, type, components, layout per stage | `mockup/VISUAL-SPEC.md` + `mockup/index.html` | Fable's design. Wins on looks. Where the mockup shows a separate Verify button, ONBOARDING §7.3 (RUN checks every deck) wins. Job board: chapters as rows (ONBOARDING §1.4) drawn in Fable's card style, no dependency curves (feeders tinted on selection). |
| Problems to fix | `UI-AUDIT.md` | |
| Where text lives, tests that match on text | `TEXT-INVENTORY.md` | |
| Alternative proposal and Chapter 0 rewrite by Gemini | `GEMINI-PROPOSAL.md` | Candidate text to graft from; not authoritative. |
| Concept art | `concept/*.png` | `bureau.png` becomes the title-screen illustration (optimised copy under `assets/`). |

## Step 0: shared interfaces (one agent, before the parallel work)

Committed on the branch before anything is dispatched, so every worktree starts from it:
- `src/jobs/util.js`: `card()` returns a structured object (`task`/`ret`, `given`, `accept`,
  `acceptPlain`, `from`, `body`, `note`, optional `reference` and `acceptedNote`), not flattened
  HTML. The current UI keeps working through a small adapter. Owned by step 0 only.
- `src/ui/unlocks.js`: the unlock IDs and table of ONBOARDING §3.5 (data only, plus `uiVisible`).
- `docs/rework/INTERFACES.md`: JSDoc-level definitions of the card object, the job `notes`
  schema (ONBOARDING §3.3–3.4), unlock IDs, and the manual's exported section IDs that syntax
  boxes link to. Agents conform to this file; changes to it go through me.
- Result panel rule (fixes a gap in ONBOARDING §6.3): the panel shows the job's acceptance
  measure; an "exact value" appears only where the job supplies `reference` data (0.0 ADD: 107.5).
  Shadows are labelled "unrounded run of your program", never "exact answer".

## Work split (parallel, each in its own git worktree, disjoint files)

1. **UI** (one agent; Fable): `index.html`, `styles/`, `src/ui/*.js` except the manual's text,
   new `src/ui/unlocks.js` and tutorial controller, `assets/`, `scripts/ui-*.mjs`. Implements
   ONBOARDING §1–4, §6, §7.3, §7.5 and VISUAL-SPEC, in the order of ONBOARDING §7.6 (steps
   1–4 and 7), committing after each step with tests green. May add engine API in `src/engine/`
   only if needed for RUN-checks-all or the Ready state, with unit tests. Light theme default,
   dark theme toggle. Save migration (ONBOARDING §3.5, extended): any profile with saved data
   counts 0.0 ADD as done and Continue goes to a reachable job; drafts are kept; PRODUCT's
   saved scores are marked stale (its decks change). Tested for local load and file import.
   Updates `scripts/ui-campaign-check.mjs` to assert visibility at milestones (0.0, 0.1, 0.4,
   1.1, 1.3, 1.6, Ch2, Ch3) and that earlier jobs show the controls already earned. UI strings it writes follow STYLE.md. Must render jobs whose `notes`
   field is absent (other agents add it in parallel) and must consume `notes` exactly as
   ONBOARDING §3.3 defines it.
2. **Job text, 4 agents (Opus)**, by chapter pairs: ch0+ch1, ch2+ch3, ch4+ch5, ch6+ch7. Each owns
   its `src/jobs/chNN-*.js` and matching `test/curriculum*.test.js`. Rewrites chapter intros,
   titles (only if misleading), briefs (task first, per STYLE §2.2, plus `acceptPlain`), hints,
   deck names (ONBOARDING §6.5), check() messages; adds `notes` (syntax box for every job that
   introduces syntax or a feature; steps only on 0.0/0.2/0.4; tips). Numbers, tolerances, budgets
   and contracts do not change except where ONBOARDING §7 says (new job 0.0 ADD, PRODUCT's first
   deck, with `par` updated). Pipeline per chapter: Opus rewrite →
   Gemini Neon line edit (`gemini` agent, `mode: deslop`) → Opus accepts/rejects each edit for
   technical accuracy → `npm test` green.
3. **Manual and engine messages** (one agent, Opus): the manual's text in `src/ui/manual.js`
   (ONBOARDING §7.6 step 6), compile and fault messages in `src/engine/` (ONBOARDING §5.3),
   any test assertions on those messages. Same Opus → Gemini → Opus pipeline. Coordinates
   with the UI agent only through the manual's data shape, which stays unchanged.

The UI agent edits `src/ui/manual.js` only for presentation code, never section text; the
manual agent never touches presentation code. If the shape must change, the UI agent wins and
the manual agent adapts at merge.

## Integration (me)

Merge the five branches; resolve conflicts; add the ONBOARDING §3.7 validation test (every syntax
example compiles against its job; every unlock ID and manual link resolves); `npm test`;
`npm run ui-check` and `node scripts/ui-campaign-check.mjs`; keyboard-shortcut check in Chromium
(Firefox/Windows not available here; noted as untested); a fresh-profile playthrough in headless Chromium from the title screen through 0.4 and
into 1.1 at 1366×768 with screenshots, plus a skip-tutorial profile and a mid-campaign profile; then an independent review: Codex adversarial code review
of the diff, and a fresh Opus new-player playtest re-running the audit method (targets: first
accept of 0.1 under 5 minutes, of 0.4 under 20). Fix, then report to the owner.

## Later (not in this round)

**Cache/memory-hierarchy chapter** (owner request): EPSILON's drum vs a small fast store; drum
fetches cost cycles by rotational position; teaches loop order, blocking (blocked matrix
multiply, blocked LU), working sets. Engine cost-model change plus a memory-hierarchy panel.
The unlock table reserves an entry for it. Built after this round merges.

**Owner's later wishlist (2026-12-04, not this round):**
- Krylov methods: Arnoldi, Lanczos, GMRES (CG already exists as 6.6; frame it as the first Krylov method).
- More QR / Householder depth (4.2–4.8 already cover Gram–Schmidt, MGS, Householder QR, Givens; candidates: QR with column pivoting, rank-revealing QR, Householder tridiagonalisation feeding 5.x).
- Sparse matrix methods: real sparse storage (CSR/CSC as int index arrays), sparse matvec, fill-in and reordering (Cuthill–McKee / minimum degree), sparse Cholesky, incomplete-LU/IC preconditioners (ch2 BAND/ARROW only touch structure).
- Cache / memory hierarchy chapter (above).
