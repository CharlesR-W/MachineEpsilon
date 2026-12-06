# Writing a chapter for MACHINE EPSILON

The guide for an agent adding a chapter of jobs. Every rule here is enforced by a test or fixes
a real defect from an earlier chapter. Where it points at another document, that document is
binding. Read first: `DESIGN.md` §4 and §7 (§7 overrides earlier sections), `src/engine/API.md`
§2, §3 and §6 (job format, running jobs, the order code and its costs), `docs/rework/INTERFACES.md`
§1–2 (card and notes), `docs/rework/STYLE.md` (short; read all of it). Model chapter:
`src/jobs/ch02-structure.js` with `test/curriculum-ch02.test.js`.

The game makes the player reinvent numerical linear algebra. A job works when its failing deck
shows the player what is wrong and the memos lead to the idea without handing it over. The
player can program and remembers what a matrix, a linear system and an eigenvalue are; nothing more.

## 1. A chapter file and how to register it

Reserved chapter numbers (suggestions; the owner may change them):

| No. | Topic | Job file | Test file |
|---|---|---|---|
| 8 | Krylov: Arnoldi, Lanczos, GMRES (6.6 CONJUGATE is the first Krylov method) | `src/jobs/ch08-krylov.js` | `test/curriculum-ch08.test.js` |
| 9 | Sparse: CSR as int arrays, sparse matvec, reordering and fill-in, sparse Cholesky, incomplete factorisations | `src/jobs/ch09-sparse.js` | `test/curriculum-ch09.test.js` |
| 10 | Memory hierarchy (engine change, §4) | `src/jobs/ch10-memory.js` | `test/curriculum-ch10.test.js` |
| 11 | More QR: column pivoting, rank-revealing QR, tridiagonalisation | `src/jobs/ch11-householder.js` | `test/curriculum-ch11.test.js` |

Chapter numbers are integers and the campaign runs in numeric order, so 11 follows 10 even
though its mathematics follows Chapter 4. All jobs are open (§3.3), so no intro may assume the
player has done the chapter before it.

```js
// Chapter 8 · Krylov (Mark IV, 7 digits).
import { ref } from '../engine/index.js';
import { card, round, verdict, vector, matrix, scalar } from './util.js';

const P = 7;                                       // Mark IV; 7 is the engine's maximum
export const chapter = { id: 'ch8', number: 8, title: 'Krylov', machine: 'Mark IV', precision: P,
  intro: `<p>Shown in the notes of the chapter's first job and on the job board.</p>` };

export const span = {
  id: 'span', chapter: 8, order: 1, title: 'SPAN',     // id: campaign-unique, PRNG seed, save key
  // optional: true,                                // a ★ job, not required
  brief: card({ … }),                               // §2.1
  hints: [`<p>…</p>`, `<p>…</p>`, `<p>…</p>`],      // 2 or 3 memos, §2.3
  notes: { syntax: [ … ], tips: [ … ] },            // optional, §2.2
  precision: P, features: ['acc'], library: ['backsolve'], dims: ['n', 'k'],
  routines: [{ name: 'spanbasis', params: [matrix('A', 'in'), matrix('Q', 'out', ['n', 'k'])], starter: '' }],
  natives: { … },                                   // optional costed black boxes, API.md §2.6
  tests(rng) { return [ … ]; },                     // decks, §2.4
  check(test, mem, info) { return verdict(…); },    // §2.5
  limits: { cyclesPerTest: 40000 },
  par: { cycles: 0, size: 0, error: 0 },            // §3.2
  reference: { spanbasis: `# Bureau standard routine: …\n…` },   // §3.3
  solutions: { intended: …, naive: …, … },          // §3.1
};
export const jobs = [span /* , … */];
```

- Chapter fields `id number title machine precision intro` are required; each job's `precision`
  equals its chapter's. The manual says "7 from Chapter 5 (Mark IV)"; another precision needs a
  manual edit, so ask the owner first.
- `order` starts at 1. Job ids, routine names and syntax ids are unique across the campaign:
  grep `src/jobs/` first (taken library names include `backsolve lowersolve gsolve
  factor solve mirror mirrors turn rotate tridiag conjugate precondition rankone`).
- Helpers go in your own file. `util.js` has `card round roundVec roundMat digits rowError
  wellConditioned verdict sizedError fmtMeasure scalar vector matrix`; the engine's `ref` has
  float64 references (`ref.cond1`, `ref.symEig`). Import from earlier chapters what they export
  (ch02: `randTridiag`, `rowScaledError`; ch04: `singularValues`); do not edit them.
- Declarations: `{ name, kind, type: 'real'|'int', shape, mode: 'in'|'out'|'inout'|'scratch',
  mask? }`. Programs cannot allocate, so declare every scratch array. Shapes take dimension
  names and `'n+1'`; the decks' `dims` give them values. They size memory and let the engine
  check arguments against each other; drivers, `check`, `allowance` and views still read them
  (`test.dims`, `ctx.dims`, `info.dims`), but they are not names in the order code. Integer arithmetic and indexing are free, so CSR storage costs only its real
  arithmetic. This runs today (`rowstart` int n+1, `col` int nnz, `val` real nnz, all index
  data 0-based: row i's entries are `val[rowstart[i]]` to `val[rowstart[i + 1] - 1]`, with
  `rowstart[0] = 0` and `rowstart[n] = nnz`; 6 cycles for nnz = 3):

  ```python
  n = len(rowstart) - 1
  for i in range(n):
      s = 0
      for k in range(rowstart[i], rowstart[i + 1]):
          s += val[k] * x[col[k]]
      y[i] = s
  ```
- Everything that holds an index is 0-based (API.md §6.16): deck data such as permutations and
  index lists, natives' `io.args[name].get/shadow/set(i[, j])` and any indices a native returns,
  `ctx.view` in drivers, and indices in cards, memos and check messages (`x[0]`, `A[2, 0]`). A
  native's results (`out` scalars) are staged by `set` and reach the caller when `run` returns;
  a native that leaves one unset faults `native` (API.md §2.6).
- Write all order code (solutions, `reference`, `starter`, syntax `code`) in the language of
  API.md §6: the routine's body only, under the generated `def` line; results come back by
  `return s`. §6.14 lists where it differs from Python on purpose.
- No size is predefined in the order code. The signature line is exactly the `def` line
  (`def solve(A, b, x):`, from `signature(job, routine)`, which returns `{ def, params, results }`;
  no annotations, no comment). A routine takes the sizes its arguments determine with `len(v)`,
  `len(A)` or `A.shape`, so solutions, `reference` and syntax `code` start with lines like
  `n = len(b)`. A size the arguments do not determine is an explicit `int` scalar parameter:
  every Chapter 6 routine takes the grid side as `m` (`scalar('m', 'in', 'int')`), and callers
  pass it. There is no `dimText`. The card's `given` says what each argument is, including any
  size passed as a parameter (API.md §6.10).

**Register** in `src/jobs/index.js` with two lines: `import * as ch8 from './ch08-krylov.js';`
and `  ch8,` in the `modules` list (one per line; order there does not matter, chapters are
sorted by `chapter.number`). Declare your jobs' input families in your own chapter file:
`export const family = { span: [40, 1e-3, 1e3], ... };` as
`id: [largest dimension, smallest nonzero size, largest size]` (§6.2).

## 2. Player-facing text

### 2.1 The card

`brief: card({...})` (`src/jobs/card.js`; types in INTERFACES §1). `card()` throws on an unknown
field. Every value is an HTML string except `reference`.

| Field | Req. | What it holds |
|---|---|---|
| `ret` | yes | The task, one sentence with symbols. Starts with **Set, Solve, Find, Write, Overwrite or Return** (the only verbs the test accepts; **Return** for a routine's results, "Return `lam`, …"). Stands alone: the folded card keeps only title, `ret`, `budget` and the acceptance rule, so never "as above" or "as in BAND". |
| `given` | yes | Every array: shape, size limits, magnitude range of every number, what may be overwritten, what arrives holding old numbers ("write every entry"). The input family, stated exactly. Says what every size is in terms of the arguments ("<code>x</code>, a vector of <code>n</code> numbers"), since no size is predefined; a size passed as an `int` parameter is described like any argument (API.md §6.10). |
| `accept` | yes | The exact acceptance formula `check` computes. |
| `acceptPlain` | yes (tests) | One plain sentence saying what `accept` means, in the words of the check's `label`. |
| `budget` | when a limit is meant to be met | Every limit to meet: `limits.cycles`, `limits.size`, a per-deck `cycleCap` with its formula, a `cyclesPerTest` the text treats as a requirement. If a sensible intended solution could come within 3× of the cap, it is a budget; a pure runaway guard is not stated. |
| `note` | with a library | "You may call `x` and `y`. Once accepted, this routine is filed in the library as `name(A, b, x)`." For a routine with results, write the call as the caller writes it: `lam = dominant(A, v, w)`. |
| `from` | yes | Client line: "Bridge Office, continuous girders". |
| `body` | yes | 2–4 sentences of story in `<p>`. Never adds a requirement. |
| `acceptedNote` | no | One sentence for the Accepted panel: "Filed in the library as `bandsolve(A, b, x)`." (or `lam = dominant(A, v, w)`). |
| `reference` | no | Exact answers for hand-written decks only: `{ 'three items': { s: '8.634' } }`. Not the Bureau routine (that is `job.reference`). |

The contract (DESIGN §7.6) is complete: what is returned, the input family with dimension and
magnitude bounds, the acceptance quantity and its tolerance. `check` implements exactly that in
float64 on `info.loaded` (inputs as rounded and loaded), and is sound everywhere in the family:
zero outputs, zero right-hand sides, exact cases, n = 1. Never promise what the check cannot enforce.

### 2.2 Notes (`job.notes`, INTERFACES §2)

Keys `syntax` and `tips` only. `steps` exist only on the guided jobs 0.0, 0.2 and 0.4.

**Syntax box**, for every job that introduces syntax or a feature the player has not met:
`html` is one or two sentences; `code` is plain text, 1–4 lines, never the job's answer, and
must compile in the named routine (`routine`, default the first) with the job's parameters,
features and library (tested). `manual` is one of `MANUAL_SECTION_IDS` (`src/ui/manual-sections.js`: `intro
numbers shadow sheet names arith arrays control builtins calls vector acc timing faults console
scoring bulletins`). New ids are `'<jobId>:<name>'`, unique across the campaign. From 6.1 RELAX:

```js
{ id: 'relax:apply', manual: 'calls',
  html: `<code>apply(x, y)</code> is a Bureau routine that you cannot read. It sets the field y to
A&middot;x and costs ${n0(APPLY_COST)} cycles (${APPLY_PER_CELL} per cell). You call it like one of
your own routines.`,
  code: `apply(f, r)       # now r holds A times f\ns = dot(r, r)` },
```

**Tips**: one-off analyst messages shown when a condition matches. Events, their fields and the
fault kinds are in INTERFACES §2.2; `source` is a regex string matched against the player's
code, `count` is a minimum, every other field is compared with `===`. Ids are unique in the job
and stable (saved). `checkPlayerText` (§6.2) requires a known `kind` on every `on: 'fault'` tip.

```js
tips: [
  { id: 'over-limit', on: 'fault', kind: 'cycle-cap', html: `This deck allows 25&middot;n cycles. …` },
  { id: 'band-routine', on: 'checked', accepted: false, source: '(^|\\n)[ \\t]*bandsolve\\s*\\(', html: `…` },
],
```

### 2.3 Memos (`hints`)

Two or three, progressively stronger (STYLE §2.1 rule 9): memo 1 says what the failing deck
shows and where to look; memo 2 says why; the last states the method in words, precise enough
to code from, with no code. The method's textbook name appears in no title, card, syntax box,
tip or memo before the last; list your chapter's names in your test (§6.2). Memos do not
overclaim: say what the method prevents on these decks, not that it is safe in general. Every
number in a memo ("about 14 cycles per row") must be what the engine produces (§5 checks).

### 2.4 Decks

`tests(rng)` returns hand-designed decks, then seeded random ones (API.md §2.3).

- **Order carries the lesson.** The obvious program passes the first decks, then fails on one
  whose failure shows what is wrong when stepped, in the drift view, or as a fault. A 3×3 the
  player can follow by hand beats a random 40×40. Random decks stop special-casing.
- **Names** (ONBOARDING §6.5): lowercase words saying what is in the deck, ≤ 24 characters,
  unique in the job, not starting with a digit or a control word (`run return step for if while
  fast reset verify`), none of the retired words `figure(s) table(s) sheet nought(s)`. Random decks are
  `random, n = 12` (`random, x = 1234` for scalar inputs). In text, write deck names as
  `<em>deck name</em>` and use `<em>` for nothing else: the tests read `<em>` as a deck name.
  `checkPlayerText` accepts in memos only decks of your own chapter, so do not emphasise another
  chapter's deck.
- Every number on a deck loads exactly at the job's precision: build them with `round(x, P)`,
  and keep nonzero numbers between 10⁻³⁰⁰ and 10³⁰⁰ (smaller ones load as 0).
- Include a deck whose outputs arrive holding old numbers (`inputs: { …, x: [9, 9, 9] }`), or a
  routine that only works on blank output passes here and breaks a later caller.
- For each tempting half-repair (a fixed threshold, a guard for one special case, scaling by the
  wrong thing) add the deck that catches it and keep the half-repair in `solutions` as a failure.

### 2.5 Check messages

Return `verdict(quantity, tolerance, label, message?, { percent })` from `util.js`. The UI writes
"‹label› is ‹quantity›; allowed ‹tolerance›. ‹message›", so `label` is a noun phrase in the
words of `acceptPlain`, never a formula: `'in the worst equation, the difference between the two
sides, in % of that equation\'s size,'`. `percent: true` when the card states the limit in %.
Keep `explain` at its default: from 0.4 on every numeric verdict's message must carry the ERROR
clause, and `verdict()` adds it only when `tolerance > 0`, so never use a zero tolerance. Structural
failures are `{ ok: false, label, message }` in the card's words ("p does not list each of the
numbers 0 to n − 1 once"). Indices in messages are 0-based and written the player's way: `x[0]`, `A[2, 0]`. No e-notation; format numbers with `fmtMeasure`. `sizedError` handles an all-zero scale.

### 2.6 STYLE.md in ten lines

1. Instruction first, flavour after; deleting every flavour sentence loses no requirement.
2. Define each term on first use ("the pivot (the number you divide by, A[k, k])") or do not use it.
3. One word per thing: number/entry, matrix, vector, zero, significant digits, row exchange.
4. Concrete numbers, not abstractions: "n ≤ 40", "at most 25 cycles per unknown", a 2×2 example.
5. Name a deck and say what is in it: "the deck *tiny corner* (a 2×2 whose top-left entry is 0.0001)".
6. Say exactly what goes wrong and where: "stops with *division by zero* on line 4".
7. No "not X but Y", lists of three, aphorisms, personified machines, closing quips, em-dashes.
8. Plain verbs ("is", "has", "uses"); none of the LLM vocabulary in STYLE §1.2.
9. Bold only at a definition; sentence case except job titles and console controls.
10. No reference by allusion ("as before"): name the job and say what carries over.

## 3. Solutions, par, the Bureau and the library

### 3.1 `solutions` (never shown)

```js
solutions: {
  intended: { sources: { bandsolve: SRC.bandsolve }, expect: 'pass' },
  naive: { sources: { bandsolve: 'gsolve(A, b, x)\n' }, expect: 'fail', failsOn: 'random, n = 40' },
  'skips the zeros below': { sources: { bandsolve: SKIP_ZEROS }, expect: 'fail', failsOn: 'random, n = 40' },
  'one loop back up': { sources: { bandsolve: ONE_LOOP }, expect: 'pass' },
},
```

- `intended` passes with ERROR ≤ 0.5 and uses at most 70 % of every cap: each deck's `cycleCap`
  (else `limits.cyclesPerTest`), `limits.cycles`, `limits.size`.
- `naive` is what a player writes first. Where the job has a twist it fails on the named deck.
- Every solution must compile. Every failing solution with `failsOn` (naive or not) must fail
  that deck by a clear margin: a fault, or ERROR ≥ 3 there. A TIME or SIZE rejection of the
  whole run does not count as failing a deck.
- Alternatives: plausible other methods with their expected outcome. A sound alternative that
  passes is fine (DESIGN §7.7); force a lesson through the contract (what is returned, storage,
  budget), never an accuracy claim. Calibrate a budget meant to force an idea against a control
  solution that lacks the idea, and keep the control here.
- Keep the intended solution under about 3 million cycles over all decks (the largest, 6.4
  DOWNHILL, is 2.1 million), or the suite gets slow.

### 3.2 `par`

`par` is the intended solution's `{ cycles, size, error }`: cycles and size exactly, error within
5·10⁻⁴. Write zeros, run the suite, copy the figures from the failure message. The UI shows
`cycles` and `size` as targets next to TIME and SIZE. Changing a deck or the intended source changes par.

### 3.3 The Bureau's stand-in (`job.reference`)

No job is locked. A player who opens your job without having solved the jobs it calls gets the
Bureau's sealed stand-in for each routine; nothing is skipped. So every job must be playable with
Bureau stand-ins in its library. For every job that exports a routine (`exports` defaults to all
routine names; `exports: []` for none), `test/curriculum-bureau.test.js` checks:

- `reference` has a source for every routine in `routines`;
- each exported source starts with an honest `# Bureau …` line saying what makes it plain
  (`# Bureau standard routine: divides by the pivot afresh in every term`); the player never
  reads it, so it may name the method;
- it is correct on the full contract: it passes its own job with the Bureau versions of what it
  calls (`bureauLibrary`);
- it costs at least 1.3× the intended TIME, made slower honestly (redundant divisions,
  recomputing instead of reusing), not by padding;
- every consumer still passes: each calling job's intended solution passes on `bureauLibrary`.
  FAST has a 1.26× floor after switching to built-in matrix products (13,497 versus 10,704 cycles).
  Size caps with that in mind. Lowering the 1.3 floor means editing the shared `FLOOR`
  table: ask the owner.

### 3.4 Library routines

- The routine's name is its library name; `note` and `acceptedNote` give its call signature. A
  later job lists it in `library` and calls it as a statement of its own: `backsolve(U, b, x)`,
  or `lam = dominant(A, v, w)` for a routine with results (one variable per result, in order). It runs at
  the caller's precision with its own job's features.
- Routines never allocate: scratch is a parameter. Design parameter lists for later callers.
- The family on the card covers every later caller, and the owning job has decks at the
  extremes callers reach. Test it: `calls(jobId, routine)` in `test/helpers-ch04.js` returns the
  arguments a caller hands the routine (see "RANK K hands rankone only plates within its card"
  in `test/curriculum-ch07.test.js`). It stops at the routine's first statement and records each
  call once, with the arguments as they are on entry. Ask the owner if your routine needs
  otherwise.
- Composition: a job with a non-empty `library` must pass when a routine it reaches is replaced
  by another passing solution of its owner job. At least one routine it reaches needs such an
  alternative (a passing non-intended solution whose `sources` include it), or the test fails
  with "no alternative library routine exercised".

## 4. New language features, controls, manual sections and engine changes

Chapter agents do not edit `src/engine/`, `src/ui/`, `src/jobs/card.js`, `util.js` or
`docs/rework/`. Most chapters need none of them: int arrays, array-valued indices, `//` and `%`,
the vector unit, `acc`, results returned by routines and costed `natives` exist, and so does the
track platform (§4.1). If you need more, report it to the owner with
a minimal reproduction; do not work round it with a private copy.

### 4.1 The track platform (API.md §10)

Track chapters (8 onwards) have opt-in job fields and helpers; a job that sets none of them runs
exactly as before. The reference is `src/engine/API.md` §10 (every field, message and result);
the tests `test/platform*.test.js` and `test/store.test.js` show each one working. In brief:

| you want | use | API.md |
|---|---|---|
| state shared by natives and the driver for one deck run (a random stream) | `io.state`, `ctx.state` | §10.1 |
| a sweep: one row per input value, kept in the result | `ctx.keep(row)`, `table`, `tableDriver` | §10.1, §10.5, §10.11 |
| a routine called from the driver with values, returning results | `yield* ctx.call('f', [a, b])` | §10.1 |
| "at most 8 calls of apply" | `limits.calls`, `test.calls` (fault `call-quota`) | §10.2 |
| no divider, no `sqrt` | `disabled: ['/', 'sqrt']` | §10.3 |
| a series over the run (an estimate after each call) | `samples` | §10.4 |
| panels: spy, heat, trace, plot, ticks, field, store | `views` | §10.6 |
| a memory hierarchy; few registers | `store`, `limits.registers` | §10.7 |
| a TIME allowance per deck, with a runaway ceiling | `allowance(dims, test)`, `test.allowance` | §10.8 |
| a step or cycle cap stated as a rule | `limits.stepsStated`, `limits.cyclesStated` | §10.9 |
| programs that must not compile | `rejects` | §10.10 |
| random numbers, a sealed operator, machine arithmetic in JS | `drawNative`, `operatorNative`, `machineOps` | §10.11 |
| a float64 SVD for decks and checks | `ref.svd`, `ref.singularValues` | §10.12 |

Chapter objects of a track carry `track: '<id>'` and may list `after: [chapter numbers]`; jobs may
list `after` too. `validateChapters` (run by the curriculum suite) checks them.

Three small jobs that run as written (each passes; the comments give what the engine reports):

```js
import { vector, scalar, verdict, drawNative, operatorNative, tableDriver } from './util.js';

// A sealed operator, a quota, random sign vectors, a series and a trace view.
export const probe = {
  id: 'probe-demo', precision: 4, features: [], dims: ['n'],
  routines: [{ name: 'estimate', params: [vector('v', 'scratch'), vector('y', 'scratch'), scalar('s', 'out')] }],
  natives: {
    apply: operatorNative({ matrix: (t) => t.A, cost: ({ rows, cols }) => 2 * rows * cols, x: 'v', y: 'y' }),
    signs: drawNative({ kind: 'sign', shape: 'vector' }),
  },
  limits: { calls: { apply: 8 } },        // a 9th call faults: call quota: apply may be called 8 times on this deck; this was call 9
  samples: {
    at: ['apply'], args: ['v'], channels: ['estimate'],
    measure(test, mem, info, e) {
      if (e.kind === 'end') return info.diag.sum / info.returns.apply;   // the end has no args
      const v = e.args.v, y = test.A.map((row) => row.reduce((s, a, j) => s + a * v[j], 0));
      info.diag.sum = (info.diag.sum || 0) + v.reduce((s, x, i) => s + x * y[i], 0);
      return info.diag.sum / e.n;          // the running mean of vᵀAv
    },
  },
  views: [{ kind: 'trace', title: 'running estimate',
    data: () => ({ series: [{ label: 'vᵀAv', from: 'samples' }], x: { calls: 'apply' } }) }],
  tests: () => [{ name: 'diagonal', dims: { n: 3 }, A: [[1, 0, 0], [0, 2, 0], [0, 0, 3]] }],
  check: (test, mem) => verdict(Math.abs(mem.s - 6) / 6, 0.05, 'relative error'),
};
// estimate: t = 0 / for k in range(8): signs(v); apply(v, y); t = t + dot(v, y) / return t / 8
// DeckResult: calls { apply: 8 }, quotas { apply: 8 }; run.viewData(0) gives y = [6, 6, …, 6]

// A table job without a divider: one positional call and one kept row per value.
export const table = {
  id: 'table-demo', precision: 4, features: [], dims: [],
  routines: [{ name: 'half', params: [scalar('a', 'in'), scalar('h', 'out')] }],
  disabled: ['/'],
  driver: tableDriver({ routine: 'half', values: (t) => t.values,
    row: (a, [h]) => ({ at: a, value: h, error: Math.abs(h - a / 2) }), cycles: 3 }),
  table: { by: 'error', limit: 100 },
  tests: () => [{ name: 'a few', values: [1, 3, 7.5, 100] }],
  check: (test, mem, info) => verdict(Math.max(...info.table.map((r) => r.error)), 1e-3, 'largest error'),
  rejects: [{ label: 'divides', sources: { half: 'return a / 2\n' }, error: "'/' is disabled" }],
};
// half: return a * 0.5 → DeckResult.table.rows: { at: 1, value: 0.5, error: 0, cycles: 1, steps: 2 }, …

// The drum, an allowance and a register limit.
export const drum = {
  id: 'drum-demo', precision: 4, features: [], dims: ['n'],
  routines: [{ name: 'total', params: [vector('x', 'in'), scalar('s', 'out')] }],
  store: { lines: 4, words: 8, miss: 50 },
  limits: { registers: 3 },               // n, s and i; a fourth name is a compile error
  allowance: ({ n }) => 2 * n + 100,
  tests: () => [{ name: 'sixteen', dims: { n: 16 }, inputs: { x: Array.from({ length: 16 }, (_, i) => i) } }],
  check: (test, mem) => verdict(Math.abs(mem.s - 120), 0.5, 'error'),
  views: [{ kind: 'store', title: 'the drum' }],
};
// total: n = len(x) / s = 0 / for i in range(n): s = s + x[i] / return s
// DeckResult: cycles 116 (16 adds + 2 misses × 50), allowance 132, overAllowance false,
// store { touches 16, hits 14, misses 2, … }
```

Rules that come with it:
- Draw random numbers in a deck run only through `drawNative` (or your own native on
  `io.state`), never `Math.random` or a generator held in a closure: the stream must restart for
  every run and must not move when the player types on the immediate line.
- `samples.measure`, view `data` and `check` get copies; they cannot change the run. Keep a
  `measure` call cheap (a few operator applications at most): it runs inside the time slice.
- A hard quota, a stated cap and an allowance are rules of the job: put them on the card.
- Make sure a failing solution fails by a fault, by being over its allowance, or by an ERROR at
  least 3× the tolerance (the curriculum suite checks `failsOn` decks this way).

**A new control (unlock id)**, by the owner or a designated UI agent, one change at a time: add
`{ id, at: '<first job using it>', note: '<one sentence>' }` to `UNLOCKS` in `src/ui/unlocks.js`
in campaign order (or `on:` with a new `UNLOCK_TRIGGERS` entry plus the UI code that calls
`unlocksForTrigger()` when the condition first holds; `anchor` if the coach mark belongs
elsewhere). No job may introduce more than three controls with notes (`test/unlocks.test.js`); put `data-ui="<id>"` on the control and `data-ui-gate="<id>"` on anything
else it hides; extend `test/unlocks.test.js` and, if it should be asserted, the milestones in
`scripts/ui-campaign-check.mjs`; record it in INTERFACES §3. Job data names an unlock id only as
a step's `point`, and chapter agents write no steps.

**A manual section.** `MANUAL_SECTION_IDS` (`src/ui/manual-sections.js`) is frozen and checked
against `src/ui/manual.js` by `test/interfaces.test.js`. New material goes into an existing
section (`builtins`, `arrays`, `timing`, …), written by the owner or a manual agent from your
draft. A new id needs the owner and goes into both files, same order, `{ id, title, html, feature? }`.

**Engine changes.** The memory-hierarchy cost model now exists as the opt-in `store` field
(§4.1, API.md §10.7). Any further engine change follows the same rules it did. Exactly one
designated agent owns `src/engine/` for it, in its own worktree, and lands the engine change
separately from its jobs:
- a change to the cost model is opt-in per job (a job or chapter field); without it every cycle count is
  unchanged, so all existing tests and every `par` stay identical;
- engine tests in `test/vm.test.js` or a new test file; the field and its costs documented in
  `src/engine/API.md` (§10 for the track platform);
- the store's panel sits behind the reserved unlock id `memory-hierarchy`; un-reserving it
  changes `src/ui/unlocks.js` and `test/unlocks.test.js` (owner approves);
- the manual's `timing` section gets a paragraph on the new costs.

Every other agent leaves `src/engine/` alone, even for a one-line fix.

## 5. Review pipeline (per chapter, in this order)

1. **Draft** the chapter and its test file.
2. **All tests green**: `npm test` (about 20 s).
3. **Codex accuracy review.** In this project it found 6 to 13 real errors per chapter: wrong
   cycle counts in memos, decks outside the card's family, checks that accept wrong answers,
   memos describing a fault the program does not hit. Run the `codex` agent in the foreground
   with the brief below, fix what is real, rerun the tests, and send the same agent the fixes
   (SendMessage) until no material objection remains.
4. **Gemini line edit**: the `gemini` agent, first line `mode: deslop, model: gemini-4-neon-high`,
   then a `Notes:` line (readers are programmers who know what a matrix is; keep every number,
   symbol, deck name, HTML tag and `${…}`; voice of a 1958 computation bureau), then the
   extracted text. It is a light polish, not a check.
5. **Accept or reject each edit** for technical accuracy and STYLE.md; apply accepted ones by hand.
6. **Tests green again**, then §7.

Extract a chapter's main prose (for steps 3 and 4; also review by eye the deck names, any
native `costText`, and the check messages from the runs below):

```sh
node --input-type=module -e "
import { jobs, chapter } from './src/jobs/ch08-krylov.js';
import { cardText } from './src/jobs/card.js';
console.log('# intro', chapter.intro);
for (const j of jobs) { const n = j.notes || {}; console.log('\n## ' + j.id + ' ' + j.title + '\n' + cardText(j.brief));
  j.hints.forEach((h, i) => console.log('memo ' + (i + 1) + ': ' + h));
  for (const s of n.syntax || []) console.log('syntax ' + s.id + ': ' + s.html + '\n' + s.code);
  for (const t of n.tips || []) console.log('tip ' + t.id + ': ' + t.html); }"
```

Run any program against a job:

```sh
node --input-type=module -e "
import { runJob } from './src/engine/index.js';
import { jobById } from './src/jobs/index.js';
import { referenceLibrary } from './src/jobs/library.js';
const r = runJob(jobById['band'], { bandsolve: 'gsolve(A, b, x)\n' }, { library: referenceLibrary });
console.log(r.passed, r.time, r.size, r.error);
for (const d of r.decks) console.log(d.name, d.ok, d.cycles, d.fault ? d.fault.kind : '', d.message);"
```

**Review brief** (paste into the `codex` agent; fill the placeholders):

```
write: no, effort: high, dir: <worktree path>

Goal: find every factual error in Chapter <N> of MACHINE EPSILON, a browser game in which the
player writes numerical linear algebra routines for a simulated decimal machine. The chapter is
src/jobs/<file>.js; its tests are test/curriculum-ch<NN>.test.js. Read docs/JOB-AUTHORING.md,
src/engine/API.md (§2, §3, §6) and docs/rework/INTERFACES.md §1–2 first.

Verify claims by running the engine, not by reading: use runJob/JobSession from
src/engine/index.js with referenceLibrary or bureauLibrary from src/jobs/library.js (example
commands in docs/JOB-AUTHORING.md §5). Put scratch scripts outside the repo. Do not edit
repository files.

For every job, check:
1. Every number, cycle count, deck description, fault and line number stated in the card,
   memos, syntax boxes, tips and chapter intro: is it what the engine produces?
2. Contract: does check() implement exactly the card's `accept`, on info.loaded, soundly over
   the whole input family the card states (zero outputs, zero right-hand sides, n = 1, exact
   cases)? Do all decks lie inside that family? Can you write a wrong program that passes, or
   a correct program inside the contract that fails?
3. Lesson: does the naive solution fail on its failsOn deck for the reason the memos give? Is
   there a tempting half-repair that passes and should not?
4. Library: does each routine's card family cover what later jobs hand it? Does each Bureau
   stand-in (job.reference) meet the full contract, and do its callers pass with it?
5. Text: is any requirement only in the client's story (body)? Is the method named before the
   last memo? Does a memo overclaim, or depend on a guess from the memo before it?

Answer: a numbered list of findings, most serious first. For each: job id, the exact text or
code at fault, the command you ran and its output, and a proposed fix. Then list the claims you
checked and found correct. Say "no findings" for a category rather than inventing one.
```

## 6. Parallel work

### 6.1 Set-up

- One agent per chapter, each in its own worktree and branch from `master`:
  `git worktree add .claude/worktrees/ch08 -b ch08-krylov master` (or the Agent
  tool's `isolation: "worktree"`), then link the packages:
  `ln -s /home/crw/Programming/MachineEpsilon/node_modules .claude/worktrees/ch08/node_modules`.
- Run your own subagents (Codex, Gemini, others) in the **foreground**. A background grandchild
  reports to the top-level session, not to you, and you never see its result.
- Commit only your own files; end messages with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not merge into
  `master` unless the owner says so.

### 6.2 Who owns what

| Files | Owner |
|---|---|
| `src/jobs/chNN-*.js`, `test/curriculum-chNN.test.js`, any `test/helpers-chNN.js` | the chapter agent |
| `src/jobs/index.js`: your import line and your line in `modules` | the chapter agent (two lines) |
| `src/engine/` with `API.md` and engine tests | owner, or the one memory-hierarchy agent (§4) |
| `src/ui/`, `scripts/`, `index.html`, `styles/` | owner or a designated UI agent |
| `src/jobs/card.js`, `util.js`, `library.js`; `docs/`; `DESIGN.md` | owner |
| earlier chapters' files; `test/curriculum-bureau.test.js`, `test/curriculum-text.test.js`; the existing `test/helpers*.js` | owner |

**Merge conflicts.** Each chapter adds one import line and one line in `modules` in
`src/jobs/index.js`, and exports its own `family`, so chapter branches touch no shared line.
Add your lines after the last existing ones and change nothing else (no reformatting). If two
branches still touch adjacent lines, whoever merges keeps both.

Your chapter test file starts from this, then adds one test per job that every deck lies in the
family its card states (symmetry, definiteness, sparsity pattern, κ bounds), and the `calls()`
checks of §3.4:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardText } from '../src/jobs/card.js';
import { checkPlayerText } from './helpers-ch04.js';
import { jobs as CH8 } from '../src/jobs/ch08-krylov.js';
const METHOD_NAMES = [/krylov/i, /arnoldi/i, /lanczos/i, /gmres/i, /minres/i];

test('chapter 8: no method named in a title, card or early memo', () => {
  for (const job of CH8) for (const re of METHOD_NAMES) {
    assert.ok(!re.test(job.title) && !re.test(cardText(job.brief)), `${job.id}: title or card names ${re}`);
    job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
  }
});
// deck names, acceptPlain, notes keys, syntax compiles, tip fault kinds, method names in syntax and tips
test('chapter 8: player text', () => checkPlayerText(CH8, METHOD_NAMES));
```

Routine names appear on the card, so none may match your `METHOD_NAMES`.

The shared suites check much of §1–3 campaign-wide: `test/curriculum.test.js` (index, decks,
families, solutions, par and margins, composition), `test/curriculum-bureau.test.js` (§3.3),
`test/curriculum-text.test.js` (syntax compiles, deck names in text, `ret` verbs, check
messages). `test/migration-baseline.test.js` is the gate for changes of the order code: it
holds every job's `par`, its list of solutions, and each solution's and Bureau routine's figures
and final memory, deck by deck, to frozen baselines (`test/fixtures/order-code-*.json`). A job
it has no baseline for (any job written after the change) is skipped; never edit the fixtures to
make a job pass. For the December 2026 redesign the figures were frozen before any engine change,
at commit `4813ec6`, with `scripts/baseline.mjs` and Bureau sources included
(`test/fixtures/redesign-before.json`); the regenerated `order-code-baseline.json` is compared against it for TIME, ERROR,
faults and acceptance. The companion `order-code-state.json` freezes the converted programs’
final memory. Every per-deck numerical difference is listed with its reason in `test/fixtures/redesign-exceptions.csv`. The suites do not check that syntax ids are unique across the campaign or that tip
conditions use real events and fields (INTERFACES §2.7); the Chapter 0–1 test does
(`test/curriculum-ch00-ch01.test.js`, "notes follow INTERFACES §2"), so copy those checks for
your jobs. When a test fails, read its assertion before changing anything.

## 7. Definition of done

- [ ] `npm test` passes in your worktree, rebased on the current `master`.
- [ ] The four UI checks pass (about 2.5 minutes; `npm run ui-check` runs the same scripts but
      rewrites the owner's screenshots in `docs/rework/ui-shots/`, so give each a scratch
      directory instead). `ui-campaign-check.mjs` plays the whole campaign in headless Chromium
      with every intended solution, yours included:
      `D=<scratch dir>; node scripts/ui-check.mjs $D && node scripts/ui-fixture-check.mjs $D &&
      node scripts/ui-campaign-check.mjs && node scripts/ui-layout-check.mjs $D`
- [ ] Screenshots of one of your jobs after an accepted run, at 1366×768 and 900×420, looked at
      by you (card readable, task line visible, memory drawn, nothing overlapping). FAST (F6)
      checks without animation; at 900×420 the card opens as a drawer over the program:

  ```sh
  node --input-type=module -e "
  import { start } from './scripts/ui-lib.mjs';
  const t = await start({ outDir: '<scratch dir>' });
  await t.open('#board'); await t.job('<job id>'); await t.solve();
  await t.page.keyboard.press('F6'); await t.idle(180000);
  t.ok((await t.status()).text.startsWith('Accepted'), 'accepted');
  await t.shot('<job id>-accepted-1366x768', { width: 1366, height: 768 });
  await t.page.getByRole('button', { name: 'Back to the program' }).click();
  await t.shot('<job id>-1366x768', { width: 1366, height: 768 });
  await t.shot('<job id>-900x420', { width: 900, height: 420 });
  await t.done();"
  ```

- [ ] Codex review (§5) run, findings fixed or answered, re-check clean.
- [ ] Gemini line edit reviewed and applied where accepted; tests green afterwards.
- [ ] Every job reread as a player who has never heard of the method: is the next idea
      reachable from what the screen shows?
- [ ] Only your own files changed (§6.2). Your report to the owner lists any engine, UI or
      manual change you need, with a minimal reproduction.
