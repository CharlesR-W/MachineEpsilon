# Brief for chapter rewriters (standard terms)

You are rewriting the player-facing text of one or more chapters of Machine Epsilon, a puzzle game
that teaches numerical linear algebra (repo: /home/crw/Programming/MachineEpsilon). Read
docs/redesign/TERMS.md first (the rule), then docs/rework/STYLE.md and docs/JOB-AUTHORING.md §2
(the house style, which still applies in full).

## The owner's complaint

The text avoids normal mathematical words. It says "columns of length 1 at right angles to each
other" for orthonormal, "three nonzero diagonals" for tridiagonal, "how much a matrix can magnify
errors" for condition number, "layers σ·u·vᵀ" for rank-one terms, "the square root of the sum of the
squares of the entries" for the Frobenius norm, "sealed" for a matrix available only through
products, "helper" for preconditioner. The owner calls this an annoying LLM tic, not spoiler control,
and wants the real names, and wants to know what things are actually called.

## What to do

For your chapter file(s) in src/jobs/, rewrite the chapter `intro`, each job's card (`summary`,
`task`, `accept`, `limit`, `inputs`, `detail`), `intro` items' text, memos (`hints`), check-message
labels and messages (`verdict(...)` labels, structural failure messages) and view titles/`about`
so they use standard vocabulary:

- Use the standard term and define it on first use in the chapter with a short clause, e.g.
  "orthonormal (each column has length 1 and is orthogonal to the others)", "tridiagonal (nonzero
  only on the diagonal and the two next to it)", "the condition number κ = ‖A‖·‖A⁻¹‖". After that,
  just use the word. Keep formulas where a precise contract needs them (the `detail` field), but
  name the thing as well ("the Frobenius norm ‖M‖_F, the square root of the sum of squares of the
  entries").
- Keep vocabulary vs method straight. Vocabulary (problem, objects asked for or given, matrix
  properties, storage formats, quantities) is always allowed. Method names (the idea a job wants the
  player to invent) follow the "has seen" rule in TERMS.md and are enforced by
  `test/helpers-method-names.js` with the registry in `src/jobs/methods.js`.
- Each job's **last memo** names its method by its standard textbook name ("This is the Gram–Schmidt
  process."), if it has one, in plain words precise enough to code from (as now). Many last memos
  currently omit the name: add it.
- Later jobs may refer to methods taught by required earlier jobs by name ("the LU factors that
  factor leaves", "with Gram–Schmidt as in SQUARE UP").
- Job titles stay unless a title names a method (then give it a task-based title, as STYLE does) or
  is a pure circumlocution of a standard term that you can rename without spoiling. Do not change
  job ids, routine names, deck names (tests and saves key on them), `order`, numbers, decks,
  solutions, limits or any behaviour. Every number in a memo must stay what the engine produces.
- Do not make the text longer for its own sake; replacing a circumlocution with a word usually
  shortens it. Keep every STYLE.md rule: instruction first, concrete numbers, one word per thing,
  no "not X but Y", no lists of three for rhythm, no em-dashes in prose, no personified machines.
  Old-fashioned bureau flavour lives in nouns and the client's story, never in vague wording.

## Registry

Your chapter's registry file(s) in test/method-names/ were seeded by the coordinator with best
guesses. Fix them for your chapter: one entry per method your jobs teach, `{ name, re, job }`, with
`name` the standard textbook name, `re` a conservative pattern (word boundaries: /\bgram\b/ not
/gram/, which matches "program"), `job` the teaching job's id. Remove vocabulary from them. If a
job teaches a named method that is missing, add it. Do not edit other chapters' registry files or
test/helpers-method-names.js; if you think the helper is wrong, say so in your report.

## Tests

Run `node --test test/curriculum-text.test.js test/curriculum-chNN.test.js` (your chapter numbers;
chapters 0 and 1 are in test/curriculum-ch00-ch01.test.js) and keep them green, plus `npm test` at
the end (pipe through `squeeze`; one timing test in vm.test.js is a known pre-existing flake).
Chapter tests sometimes assert specific wording with regexes; when your rewrite legitimately
changes that wording, update the assertion in your chapter's own test file to the new wording,
keeping what it checks. Never weaken a test to pass. Other agents are editing other chapters in the
same checkout at the same time: touch only your chapter's src/jobs file(s), your
test/method-names file(s) and your chapter's test file(s). Do not commit.

## Report

Reply with: the list of standard terms you introduced (term → where first defined), job titles
changed, registry entries (final), test files changed and why, anything you were unsure of, and the
final test result. Keep it short.

Subagents: you may spawn your own subagents if useful (the owner's standing permission); treat them
with kindness and respect and pass this on.
