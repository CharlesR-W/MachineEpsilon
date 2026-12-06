# Redesign interfaces (step A contract)

The contracts between the engine (step A), the job files (B, D) and the UI (C) for the
December 2026 redesign. `PLAN.md` §4 says what they are for; this file says exactly what they
are. Where this file and `src/engine/API.md` differ, this file wins until step A has updated
`API.md` to match. Names in `code` are exported from `src/engine/index.js` unless a file is given.

## Changes since 41d8381

- A driver or load fault can have `current.state().position === null`. Show the engine's reason even without a source line.
- For a statement containing a generator or list comprehension, `accesses()` reports whole named array views and frame scalars, without running the traversal or its filter.
- Try uses the existing synchronous `execImmediate` and its step budget. A traversal can yield across graded Run slices; calling `stop()` discards its pending result.

Contents:
1. Run: `session.startRun()`
2. Access preview: `DeckRun.accesses()`
3. Job card v2 and `job.intro`
4. Library listing: `libraryListing(job, …)`
5. Save migration: `migrateV3toV4(save, info)`

---

## 1. Run: `session.startRun({ breakpoints } = {}) → RunController`

The **Run** button. One controller runs every test in order (deck index order), from fresh
memory, pausable, and ends in exactly one of five outcomes.

```js
const run = session.startRun({ breakpoints });   // session must be ok: throws if !session.ok
function frame() {
  const s = run.advance(8);
  if (s === 'running') requestAnimationFrame(frame);
  else show(run);                                  // 'breakpoint' | 'fault' | 'rejected' | 'over-limit' | 'accepted'
}
```

`breakpoints` (default `new Set()`) is a `Set` of `'routine:line'` strings, the same form as
`DeckRun.run`. The controller keeps **the same Set object** and reads it at every `advance` and
`continue`, so the UI adds and removes breakpoints by mutating it, at any time, including while
paused or running. Breakpoints apply in every test, including on the first statement of a test
that has just started (a breakpoint on line 1 pauses at the start of each test).

### Members

| member | type | meaning |
|---|---|---|
| `status` | string | one of the statuses below; `'running'` right after `startRun` |
| `current` | `DeckRun \| null` | the test being run or shown: see "Which DeckRun" below |
| `decks` | `DeckResult[]` | results of the tests that finished, in the order run (`API.md` §3.1). A faulted or rejected test is included as the last entry |
| `result` | `Result \| null` | the aggregate (`API.md` §3.1, with `complete`), set once the status is final; `null` while `running`, `breakpoint` or `stopped` |
| `advance(ms = 8)` | `→ status` | work for about `ms` milliseconds (`Infinity`: until the run pauses or ends). Does nothing and returns the status unchanged unless the status is `running` |
| `continue()` | `→ status` | from `breakpoint` only (otherwise a no-op returning the status): sets `running` and returns it. The work itself happens in the following `advance` calls. See "Continue" below |
| `stop()` | `→ void` | cancels: status becomes `'stopped'`, `current` becomes `null`, `decks` keeps what had finished, `result` stays `null`. Nothing is recorded; a stopped run cannot be resumed. Calling it on a finished or stopped run is harmless (a finished run keeps its final status and result) |

### Statuses

| status | final? | when | what to show |
|---|---|---|---|
| `running` | no | working; `advance` returns it after each time slice | progress (`decks.length` of `session.decks.length`) |
| `breakpoint` | no | `current` is paused *before* a line in `breakpoints` | `current.state()`, `current.frame()`, `current.memory()`, `current.accesses()` |
| `stopped` | yes | `stop()` was called | nothing from the run |
| `fault` | yes | a test faulted (including runaway/step and cycle caps, and driver failures that fault) | `current.fault`, positioned on the faulting statement when one exists (`current.state().position` can be null); memory and stack at the fault |
| `rejected` | yes | a test finished and was not accepted: its check failed, a per-test scoring allowance failed, or the driver called `ctx.fail` | `current` is that finished test, memory as it ended; the message is `current.result.message` (or `driverFailure`) |
| `over-limit` | yes | every test was accepted but an aggregate limit failed (`limits.cycles` on TIME, `limits.size` on SIZE) | `result.failures` beside the figures |
| `accepted` | yes | every test accepted and every limit met (`result.passed`) | the three figures |

The five outcomes of PLAN §4.4 are `breakpoint`, `fault`, `rejected`, `over-limit`,
`accepted`; `running` and `stopped` are not outcomes. The run stops at the **first** test that
is not accepted; later tests do not run.

`result` on a final status:
- `fault`, `rejected`: the aggregate of the tests run so far; `passed: false`,
  `complete: false` (unless it was the last test, then `complete: true`), `failures` names the
  failing test. Valid for recording as a failed check.
- `over-limit`: `passed: false`, `complete: true`.
- `accepted`: `passed: true`, `complete: true`; the figures and deck results match `runJob(job, sources, opts)`.

Run traces every test. Each controller starts with fresh inputs and uses the same scoring as `runJob`.

### Which `DeckRun` is `current`

- `running`: the test in progress (traced; may be `null` between tests).
- `breakpoint`, `fault`, `rejected`: the paused, faulted or finished test. It is a real
  `DeckRun`: `state()`, `frame()`, `memory()`, `snapshot()`, `checkNow()`, `accesses()` and
  `execImmediate()` all work. Its tape and last-statement trace are available.
- `over-limit`, `accepted`: the last test's finished `DeckRun`, for showing its end memory.
- `stopped`: `null`.

### Continue

`continue()` from `breakpoint`:
- **Fresh restart if memory was changed by Try.** If `current.tampered` is true (a statement
  typed into the immediate line changed state), the controller discards every result so far
  and starts again from the first test with fresh memory and the same `breakpoints`:
  `decks = []`, `current = null`, status `running`. This is the only way Try affects a run: the
  job is graded only by tests that ran from untouched inputs.
- Otherwise it resumes `current` where it is, passing the breakpoint it is paused on once
  (as `DeckRun.run` does), then carries on with the remaining tests.
- **Stepping while paused.** While at `breakpoint` the UI may call `current.step()` any number
  of times (the Step button). `continue()` then resumes from wherever `current` is. If
  stepping finished the test, `continue()` records its result and goes on to the next test (or
  to `rejected`, `over-limit`, `accepted`); if stepping faulted it, the next `advance` returns
  `fault`. Stepping is not tampering.

Editing the source makes a new `JobSession`; the UI calls `stop()` on the old controller.

### Step (not part of the controller)

**Step** with no run paused uses `session.startDeck(i)` on the selected test, as today
(`API.md` §3.3). It is never graded.

---

## 2. Access preview: `DeckRun.accesses() → Accesses`

What the **next** statement (the one at `state().position`) would read and write, for the
access colours. Side-effect free: it does not touch memory, the tape, cycles, steps, drum
recency, native call counts, the PRNG or `tampered`; calling it any number of times changes
nothing. Works whether tracing is on or off.

```js
{
  scalarReads:  ['k', 'm'],     // variables read outside subscripts
  scalarWrites: ['m'],          // variables assigned (incl. loop variables, acc, call result targets)
  indexOnly:    ['i', 'n'],     // variables that occur only inside subscripts / slice bounds
  cellReads:    [ { array: 'A', i: 1, j: 2, index: 5 } ],
  cellWrites:   [ { array: 'b', i: 1, j: null, index: 1 } ],
}
```

- **Cell** is the existing shape of `state().access` (`API.md` §4.1): `array` is the
  **memory** array name (what the memory panel shows) even when reached through a parameter
  or a slice or `.T`; `i`, `j` are 0-based coordinates in it (`j: null` for a vector);
  `index` is the flat index.
- **Scalar names** are variable names of the current frame (`state().position.depth`) as they
  appear in the source line, so the UI can tint them in the highlighted line; `acc` is
  included when read or written.
- Every list is **deduplicated** (cells by `array` + `index`) and in first-occurrence order. A
  cell or scalar both read and written appears in both lists.
- `indexOnly` and `scalarReads` are disjoint: a name used both inside and outside subscripts is
  in `scalarReads` only. The "indices" toggle shows `scalarReads ∪ indexOnly`. Cells read to
  compute a subscript (`x[p[i]]` reads `p[i]`) are in `cellReads`.
- It reports exactly what executing the statement would access, evaluated without effects:
  - `a and b`, `a or b`: `b` is included only when `a` does not decide.
  - `if`/`elif`/`while`: the condition. `for`: the iteration step about to happen (the loop
    variable written; range bounds or the element read on the first iteration, §4.1 of PLAN).
  - For a statement with a generator or comprehension, list every named array's whole view,
    in its read/write role, and every named frame scalar. Exclude traversal-local binders.
    This conservative preview performs no candidate or filter evaluation.
  - Other vector statements report their individual cells.
  - **Call lines** (player routines, library routines, natives): the caller's view of each
    array argument **whole**, by the parameter's mode: `in` → reads; `out` → writes;
    `inout` and `scratch` → both. Scalars in the argument expressions are reads; the call's
    result targets are writes. The callee's body is not looked into.
  - If evaluating the statement would fault before an access (bad index, masked cell,
    unassigned variable), the accesses up to that point are reported and nothing after it.
- All lists are **empty** when there is no next statement: the run is finished (`done`) or
  faulted, or no routine is running.

---

## 3. Job card v2 (`src/jobs/card.js`) and `job.intro`

### 3.1 `card(fields)`

Step A makes `card()` accept **v2** alongside v1 until step F deletes v1. The version is
inferred from the fields: a call with `summary` or `task` is v2, and then every v1 field is
an error, except the shared `accept` and `reference`; otherwise v1 as today.

| field | required | type | rule |
|---|---|---|---|
| `summary` | yes | string (plain text, no HTML) | board line; ≤ 60 characters; no trailing period |
| `task` | yes | HTML string | 1–2 sentences: what to produce |
| `accept` | no | HTML string | one line: only what is specific to this job |
| `limit` | no | HTML string | one line |
| `inputs` | no | HTML string | one line: facts the signature and memory panel do not show |
| `detail` | no | HTML string | fine print behind a "details" disclosure |
| `reference` | no | as v1 | unchanged |

`card()` throws on an unknown field, a missing required field, a non-string, a `summary`
over 60 characters or ending in `.`. The result is frozen, with the same throwing `toString`
as v1. Exports:

- `isCard(x)`: true for any card (v1 or v2).
- `isCardV2(x)`: true when `x` is a v2 card (`typeof x.summary === 'string' && typeof x.task === 'string'`).
- `cardText(brief)`: for v2, the text fields in the order `summary, task, accept, limit,
  inputs, detail`, joined by newlines with reference values appended as for v1. HTML is preserved.
- `cardToHtml` preserves v1 output and renders v2 for callers that consume HTML; the new UI can render individual fields.

### 3.2 `job.intro` and `job.hints` (job fields, not card fields)

```js
intro: [ { name: 'a, b = b, a', text: 'Swap two entries. Free.', code: 'b[k], b[q] = b[q], b[k]' } ],
hints: ['…'],
```

- `intro`: optional array; omitted when the job introduces nothing. Each item: `name`
  (required, plain text: the built-in, syntax form, feature or routine as the player writes it),
  `text` (required, HTML, one line), `code` (required, plain text: a short example, shown as
  code). Replaces `notes.syntax` and unlock notes.
- `hints`: optional array of HTML strings (≤ 3, each ≤ 2 sentences; editorial limits).
- These fields are consumed by the UI.

---

## 4. Library listing: `libraryListing(job, { library, info, solved } = {}) → Listing`

Everything the player can call in this job, for the Library tab. Pure: no store access.

Arguments, as the UI has them:
- `library` (default `{}`): `libraryFor(job).map` from `src/ui/progress.js` (`{ name: { source, job } }`).
- `info` (default `[]`): `libraryFor(job).info` (`[{ name, owner, from, slot, available, version }]`).
- `solved` (default `new Set()`): a `Set` of the ids of jobs the player has solved.

```js
{
  builtins: [ { name: 'sqrt', signature: 'sqrt(x)', description: 'Square root.', cost: '8 cycles' } ],
  natives:  [ { name: 'apply', signature: 'apply(v, w)', description: '…', cost: '2 cycles per entry' } ],
  routines: [ { name: 'backsolve', signature: 'def backsolve(U, b, x):', description: '…', cost: null,
                owner: 'backsolve', from: 'player', source: '…' } ],
}
```

Every entry: `{ name, signature, description, cost }`, all strings except `cost`, which is
a string or `null`.

- **builtins**: the built-in functions, including iteration helpers, minus `job.disabled`. Vector operations are always available. `acc` is a register, shown by the memory panel. `description`
  is one line (text from step E; until then a placeholder). `cost` is the cost as the manual
  states it (`'free'`, `'1 cycle'`, …).
- **natives**: `job.natives`, in declaration order. `signature` as the player calls it,
  `description` from the native's declaration (its `description` field; `''` if none), `cost`
  its `costText`, numeric cost in cycles (default 0), or ‘varies by call’ for a cost callback without `costText`. Listing never executes the callback.
- **routines**: only the job's **direct** library (`job.library`), in that order, and only
  entries of `info` with `available: true`; routines reachable only transitively are not
  listed. Each adds:
  - `cost: null`;
  - `owner`: the id of the job that files it (`info.owner.id`);
  - `from`: `'player'` or `'bureau'` (`info.from`);
  - `signature`: the `def` line from the owner job's declaration (`signature(owner, name)`);
  - `description`: the owner job's card `summary` (v2), else `''`;
  - `source`: the source text from `library[name].source` when `from === 'player'` or the
    owner job is in `solved`; otherwise `null` (the Bureau's source stays sealed while its job
    is unsolved).

---

## 5. Save migration: `migrateV3toV4(save, info) → save` (`src/ui/save-migrate-v4.js`)

Written by step B, wired into `save-format.js`/`store.js` by step C. Pure: does not mutate its
arguments, no DOM, no storage, no campaign import.

- `save`: a **normalised v3** save (the output of today's `normalize`).
- `info`: `{ prefixes, removed }`
  - `prefixes`: `{ [jobId]: { [routineName]: string } }`: the **full text** to put before each
    saved program of that routine, inserted verbatim (it carries its own line breaks, ending in
    `'\n'`). Jobs or routines with no entry get no prefix.
  - `removed`: `string[]`: ids of jobs that no longer exist (`total`, `product`, `table`).

  The UI does not build `info` itself: it imports it from `src/jobs/save-migration-info.js`,
  either `saveMigrationInfo` (exactly `{ prefixes, removed }`) or the named exports `prefixes`
  and `removed`. That table is fixed compatibility data: each prefix declares the sizes the old
  program read as implicit dimensions (`'n = len(b)\n'`, `'m = len(A)\nn = len(R)\n'`,
  `'n = len(rowstart) - 1\n'`, …). It is not updated when jobs or starters change.

Returns a new **v4** save (`version: 4`):
1. Jobs in `removed` are dropped from `jobs`; `last` becomes `null` if it named one (`library`
   and `archivedLibrary` are emptied anyway, step 3).
2. In every remaining job, every slot's `sources[routine]` whose text has anything other than
   whitespace gets `prefixes[jobId][routine]` prepended. Best effort: no compiling; a program
   that then fails to compile shows its error. Blank programs are left as they are.
3. Every library pin is cleared: `library = {}`. Old v1/v2 archives are discarded (`archivedLibrary = {}`). Callers fall back to the Bureau routine until the job is run again.
4. Results are stale: every `slots[k].result` and every `accepted` gets `stale: true`
   (`isStale` already reads `accepted.stale`). `solved` and `skipped` are kept. `view.checked`
   becomes `''`.
5. Everything else is copied unchanged (settings, ui, seen, hints opened).

`normalize` (step C) accepts versions 3 and 4 only: v3 is normalised then passed through
`migrateV3toV4`; v1 and v2 archives are rejected as not usable (PLAN §4.3). `VERSION`
becomes 4. Tests: idempotence is not required (v4 is never migrated again); tests cover
prefixing, blank programs, removed jobs, pins cleared, stale marks, and that the input is not
mutated.
