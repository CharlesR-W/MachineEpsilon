# Which model was good at what (MACHINE EPSILON rework, 2026-12-04)

Observed on this one project; small sample, but consistent across six workers.

## Gemini 4 Neon (via `agy`)
- **Line editing (deslop) — good, safe, light.** Across ~150 edits on 8 chapters plus the manual,
  it never broke a number, formula, code span, placeholder or id. Typical wins: moving the
  subject to the front, splitting two-idea sentences, replacing a vague "it", removing
  personification ("memory draws", "only stencil can tell you"), killing an aphorism-shaped
  closing line. Workers accepted ~90 % of its edits.
- Caught a couple of real meaning errors in passing (a backwards geometric claim — rounding
  "tilts vectors away from" vs actually towards earlier ones; one term used for two different
  objects in one sentence).
- **Not an accuracy checker.** It found none of the ~60 mathematical/behavioural errors Codex
  found in the same drafts. Its habits: adds filler "that", occasionally escapes `>` as
  `&amp;gt;`, very rarely drops a clause that carried information.
- **Drafting from scratch (Chapter 0 proposal):** plain, readable, spec-like copy; usable
  raw material. Comparable in clarity to Opus's drafts, a bit drier.
- Operationally: headless `agy` auto-denies file reads unless run with
  `--dangerously-skip-permissions` (now the default in the gemini/writer agents).
- **Comparative advantage:** a cheap, decorrelated second pass on prose that is already
  correct. Use it after Opus drafts and before Codex checks, not instead of either.

## Codex (GPT via `codex` agent)
- **Accuracy review of technical prose — the indispensable step.** On every chapter it found
  6–13 real errors, each verified by actually running the engine: recipes that would divide by
  zero on a real deck, an `else` syntax rule that wouldn't compile, a "no threshold works"
  claim refuted by threshold 11, a stopping rule returning −10 instead of 35, acceptance
  sentences looser than the real checker. Many errors were introduced by *simplifying* text
  (plain-language rewording silently dropped a qualifier).
- **Plan critique:** found integration gaps (shared `card()` interface, migration of
  unfinished saves, tests silently checking "[object Object]") that would have broken the
  parallel merge.
- **Code review:** 13 real UI bugs (save isolation, migration, resume/replay state).
- **Image generation (GPT-image through Codex):** excellent concept art in one shot; the
  cream-and-teal direction and the title illustration came from it. Minor flaws: garbled
  numbers in UI mock-ups, a stray label.

## Claude
- **Fable 5.2:** best visual design. Its static mockup set the look; it then implemented the
  whole UI rebuild (title, board, progressive unlocks, tutorial controller, migration) in one
  long hands-off run, with good self-checking via screenshots.
- **Opus 5.5:** drafting the rewritten text with the facts right enough to check, the onboarding
  design, the audit, the interfaces spec, and orchestration. Its drafts were already free of
  most LLM sentence habits; the remaining errors were technical, which is where Codex helped.

## Gotcha
Background subagents launched *by* a subagent report back to the top-level session, not to
their parent; parents then wait forever. Run grandchildren in the foreground.
