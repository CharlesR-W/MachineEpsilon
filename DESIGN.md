# MACHINE EPSILON — design

A Zachtronics-style programming-puzzle game that makes the player reinvent
numerical linear algebra. Static web app, no build step, no server.

## 1. Pitch

It is 1958. You are a coder at a computation bureau that owns EPSILON, a decimal
drum computer whose numbers hold **three significant digits**. Clients send job
cards ("solve these equations", "fit this survey", "find the bridge's
frequencies"). You write short programs in the machine's order code. Each job is
verified against a set of test decks and scored on TIME (cycles), SIZE
(statements) and ERROR.

Three ideas carry the game:

1. **The what, never the how.** A job card states the required output and the
   acceptance test. The algorithm is the player's. Tests and budgets are chosen
   so that the obvious program fails in a way that shows what is wrong: a zero
   pivot faults the divider, a tiny pivot floods the matrix with error, an arrow
   matrix fills in and blows the cycle budget, classical Gram–Schmidt returns
   vectors that are visibly not orthogonal.
2. **Rounding error is visible.** Every machine number carries a float64
   "shadow" computed by the same operations without rounding to 3 digits. The
   memory display can colour each cell by |machine − shadow| / |shadow|, so the
   player watches cancellation ignite a cell and instability spread. Control
   flow follows the machine values only.
3. **You build your own library.** A solved job becomes a callable routine in
   later jobs (your back-substitution is used by your elimination, which is used
   by your inverse iteration...). The call runs the player's own accepted source,
   with its real cost and its real error. A sloppy early routine bites later, and
   the player can go back and improve it. If a job was skipped, a bureau
   reference routine stands in.

Low precision is the central trick: with 3 decimal digits, effects that need
n = 1000 in float64 appear at n = 3, and the player can check any step by hand.
Later machines (Mark II: 4 digits, Mark III: 6, Mark IV: 8) are per-job settings.

## 2. The machine and its order code

### 2.1 Numbers

- **Reals**: decimal floating point, p significant digits (per job), round to
  nearest. Implemented as `Number(x.toPrecision(p))` applied after every real
  operation. No exponent limits; a non-finite result is a fault.
- **Integers**: exact, free, used for indices and loop counters.
- Every real is a pair (machine value `v`, shadow `s`). Operations apply to both;
  only `v` is rounded. Comparisons and branches use `v`. Inputs loaded from a
  test are rounded to p digits and the shadow starts equal to the rounded value
  (the shadow measures rounding committed by the program, not input
  representation).

### 2.2 Cost (TIME)

| operation | cycles |
|---|---|
| real `+ - *`, real comparison, `max`/`min` of reals | 1 |
| real `/` | 4 |
| `sqrt` | 8 |
| integer arithmetic (including `//` and `%`), `abs`, unary minus, `sign`, `len`, assignment, swap (`a, b = b, a`), indexing, control flow | 0 |

Division and square root being dear is period-accurate and creates a real
trade-off (multiply by a stored reciprocal: faster, one more rounding).

### 2.3 Syntax

Python with NumPy-style arrays, cut down to what the machine does (§7.14; the
specification is `src/engine/API.md` §6). Line-oriented, `:` and indentation for
blocks, `#` comments, 0-based indexing. The player writes a routine's body; the
screen shows its generated signature line above it.

```python
def eliminate(A, b, x):      # (shown, not typed)
    # elimination without pivoting
    n = len(b)
    for k in range(n - 1):
        for i in range(k + 1, n):
            m = A[i, k] / A[k, k]
            for j in range(k, n):
                A[i, j] = A[i, j] - m * A[k, j]
            b[i] -= m * b[k]
    backsolve(A, b, x)
```

Statements
- assignment `lhs = expr`, and `+= -= *= /=`; lhs is a variable, `v[i]`, `A[i, j]`, or a slice
- `for i in range(stop)` / `range(start, stop)` / `range(start, stop, step)`
  (empty range runs zero times; arguments evaluated once)
- `while cond:`
- `if cond:` / `elif cond:` / `else:`
- swap `a, b = b, a`
- `break`, `continue`, `pass`, `return`, `return s`, `return c, s`
- routine call as a statement: `name(arg, ...)`, or `s = name(arg, ...)` for a
  routine that returns results

Expressions
- int literal `3`, real literal `0.5`, `1e-3`
- `+ - * /`, `//` and `%` (ints only, floored), unary `-`, parentheses
- `sqrt(x)`, `abs(x)`, `sign(x)` (±1, `sign(0) == 1`), `max(a, b)`, `min(a, b)`, `len(v)`
- comparisons `< <= > >= == !=`; `and`, `or`, `not`
- sizes: none is predefined. `len(v)`, `len(A)` (rows) and `A.shape`
  (`m, n = A.shape`) read them from the arguments; a size the arguments do not
  determine (the grid side in Chapter 6) is an explicit `int` parameter

Types: int ∘ int → int for `+ - * // %`; `/` is always real; mixed → real (the
int is rounded to p digits). Index and `range` arguments must be ints.
Variables are created on first assignment and are local to the routine.

### 2.4 Vector operations (always available)

There is no `vector` feature gate: every job has them (a legacy `'vector'` in
`features` is accepted and changes nothing). The full list, including `A @ x`,
`A.T`, `sum`/`max`/`min` over generators and comprehensions, is in API §6.

- Slices, half-open and 0-based: `v[a:b]` is entries a … b−1; `A[i, a:b]`,
  `A[a:b, j]`; an omitted bound means the start or the end, so `:` alone is the
  full range. A negative index or bound counts from the end; a bound out of
  range faults (no clamping).
  `A[a:b, c:d]` is allowed only as a call argument.
- Vector expressions: `vec ± vec` (equal lengths or fault), `scalar * vec`,
  `vec * scalar`, `vec / scalar`, `-vec`.
- `dot(u, v)` → real, accumulated left to right in p digits.
- `slice = vecexpr`, `slice = scalar` (fill), compound forms (also on a bare
  vector name, `x -= t * y`), swaps `x[:], y[:] = y[:], x[:]`. The right side is
  fully evaluated before anything is stored.
- Cost is identical per element to the scalar loop. The unit buys SIZE and
  legibility, not TIME.

### 2.5 Double-length accumulator (feature `acc`, unlocked at Chapter 4)

The reserved register `acc` holds 2p digits. Any statement that assigns to `acc`
(including `acc += ...`) is evaluated in 2p-digit arithmetic; products of two
p-digit numbers are therefore exact. Reading `acc` in any other statement rounds
it to p digits. This is what makes iterative refinement possible.

### 2.6 Arrays, calls, faults

- All arrays are strided views over a flat buffer, so slices and sub-matrices
  are passed to routines by reference at no cost.
- A routine has a declared parameter list (see §4). Array parameters bind by
  reference; `in` scalars by value; `out` scalars are the routine's results,
  handed back by `return s` and received by the caller as `s = name(...)`.
  The engine checks argument shapes against each other at each call; an
  inconsistent shape is a fault. No recursion.
- `in` arrays are read-only inside the routine.
- Faults: divide by zero, sqrt of a negative, non-finite value, index out of
  range, type error, shape mismatch, write to a read-only array, cycle cap
  exceeded, call depth exceeded, use of a feature the job has not enabled.
  A fault fails the test and reports routine and line.

## 3. Screen

One screen, dark, monospace, amber-and-teal phosphor on near-black, thin
technical-drawing rules. Original look; no borrowed assets.

```
+-----------------+--------------------------+------------------------------+
| JOB CARD        | ORDER CODE               | MEMORY                       |
| brief           |  editor, one tab per     |  each array as a cell grid;  |
| acceptance test |  routine; active line    |  numbers when cells are big, |
| memos (hints,   |  highlighted when        |  heat map when small         |
|  click to open) |  stepping                |  view: VALUE | ERROR | LOG   |
| library in use  |                          |  read cells flash teal,      |
|                 |  immediate line: run one |  written cells flash amber   |
|                 |  statement now           |  registers, acc              |
+-----------------+--------------------------+------------------------------+
| ⏮ step ▶ run ⏩ fast  speed ━━━  | decks: ● ● ● ○ ✗ ○ | cycles  size  error  |
+---------------------------------------------------------------------------+
```

- **Step / Run / Fast** on the selected test deck; **Verify** runs every deck
  without animation and produces the score card (your value, the pass limit, and
  the bureau's reference figures for each of TIME, SIZE, ERROR; personal bests).
- A failed deck is selected automatically so the player can watch it fail.
- **ERROR view** is the signature feature: cells shade from dark (exact) through
  amber to red (no correct digits), log scale from 10^-p to 1.
- **Immediate line**: executes one statement against the paused state, for
  experiments by hand.
- **Signature line**: above each routine's editor, a read-only line generated
  from the job, exactly `def eliminate(A, b, x):`, with no comment after it
  (§7.14).
- **Job select**: a wall chart of chapters; solved jobs show their three figures;
  lines show which library routines feed which jobs.
- **Manual**: an in-fiction reference for the order code (the only place syntax
  is taught), plus memos that accumulate as chapters open.
- Three save slots per job; everything in localStorage, with export/import of
  the whole save as JSON.
- Small WebAudio ticks for step/fault/accept, off by default toggle.

## 4. Jobs

### 4.1 Definition format

```js
export default {
  id: 'back-substitution',
  chapter: 1, order: 1,
  title: 'TRIANGLE',
  brief: `…html…`,                  // the what and the acceptance test
  hints: ['…', '…'],                // memos, progressively stronger, opt-in
  precision: 3,
  features: [],                     // 'acc'; vector operations are always on
  library: [],                      // library routines callable in this job
  dims: ['n'],                      // deck sizes for memory shapes; not order-code names
  routines: [{
    name: 'backsolve',              // also the library name once solved
    params: [
      { name: 'U', kind: 'matrix', shape: ['n','n'], mode: 'in' },
      { name: 'b', kind: 'vector', shape: ['n'],     mode: 'in' },
      { name: 'x', kind: 'vector', shape: ['n'],     mode: 'out' },
    ],
    starter: '',
  }],
  tests(rng) { return [{ name, dims: {n: 3}, inputs: {U, b} }, ...]; },
  // optional generator; default: load inputs, run routines[0], check
  *driver(ctx, test) { ... },
  check(test, mem) { return { ok, error, message }; },  // float64, uses machine values
  limits: { cyclesPerTest: 2e5, cycles: null, size: null },
  par: { cycles, size, error },     // bureau reference figures
  natives: {},                      // JS-implemented black-box routines with stated cost
  solutions: {                      // used by the curriculum test-suite, never shown
    intended: { sources: {...}, expect: 'pass' },
    naive:    { sources: {...}, expect: 'fail', failsOn: 'deck name' },
  },
};
```

Tests are deterministic (seeded PRNG). Every job has hand-designed decks that
carry the lesson plus random decks that stop special-casing.

**Curriculum test-suite** (`node --test`): for every job, each listed solution
must pass or fail as declared, and `par` must equal the intended solution's
figures. A job does not ship unless its naive solution fails on the intended
deck and its intended solution passes with margin (error at most half the
tolerance).

### 4.2 Campaign

Each line: job — what is asked — what the tests force the player to find.
(★ = optional hard job.)

**Chapter 0 · Rounding (3 digits)**
(TOTAL, PRODUCT and TABLE were removed in the December 2026 redesign; their
library routines `inner` and `matvec` went with them: callers write `dot(x, y)`
or `x @ y`, and `y[:] = A @ x`.)
- 0.1 ADD — sum four numbers, guided — the rounding rule, shown on the tape.
- 0.2 SMALL DIFFERENCE — evaluate √(x²+1) − x for large x to 3 correct digits —
  cancellation, and what a red cell means; rewrite as 1/(√(x²+1)+x).
- 0.3 LEDGER — sum a long vector of mixed magnitudes to full accuracy; the
  data may not be reordered — compensated (Kahan) summation.

**Chapter 1 · Triangles (3 digits)**
- 1.1 TRIANGLE — solve Ux = b, U upper triangular — back substitution.
- 1.2 LOWER — solve Lx = b, L unit lower triangular (diagonal not stored) —
  forward substitution.
- 1.3 ELIMINATE — solve Ax = b, diagonally dominant A — Gaussian elimination,
  using own `backsolve`.
- 1.4 ZERO — same, decks with a zero in the pivot position — row exchange.
- 1.5 SMALL PIVOT — same, decks like [[1e-4, 1],[1, 1]] and a tight error
  tolerance — choose the largest pivot (partial pivoting).
- 1.6 STANDING ORDER — two routines: `factor(A, p)` runs once, `solve(A, p, b, x)`
  runs for eight right-hand sides; no second matrix; cycle budget rules out
  re-eliminating — keep the multipliers where the zeros were: in-place LU.
- 1.7 ★ SCALE — rows of wildly different scale defeat partial pivoting —
  scaled pivoting / equilibration.

**Chapter 2 · Structure (4 digits)**
- 2.1 BAND — tridiagonal system, n = 40, budget far below dense elimination —
  the Thomas algorithm.
- 2.2 ARROW — matrix dense in its first row, first column and diagonal; budget
  allows O(n) work — elimination order and fill-in (start from the other end).
- 2.3 HALF — symmetric positive definite, only the lower triangle is stored and
  writable, budget ≈ half of LU — Cholesky or LDLᵀ.
- 2.4 ★ NO ROOTS — as 2.3 with `sqrt` disabled and a tighter budget — LDLᵀ.
- 2.5 INVERSE — client asks for A⁻¹ explicitly; budget n³-ish — n solves against
  one factorisation; (memo afterwards: and why you rarely want it).

**Chapter 3 · Trust (4 digits, accumulator)**
- 3.1 RESIDUE — compute r = b − Ax to 4 correct digits when x is nearly a
  solution — the accumulator, and why the residual needs it.
- 3.2 REFINE — solve Ax = b to full 4-digit accuracy on systems with condition
  number ~10²; plain elimination gets 2 digits — iterative refinement.
- 3.3 SUSPECT — given A, return an estimate of how many digits a solve will lose,
  within one digit, in O(n²) after factorisation — condition estimation
  (‖A‖·‖A⁻¹‖ via a few solves).

**Chapter 4 · Right angles (6 digits)**
- 4.1 SURVEY — overdetermined Ax ≈ b, minimise ‖b − Ax‖; check: residual
  orthogonal to the columns — normal equations with own Cholesky.
- 4.2 SQUARE UP — replace the columns of A by orthonormal columns Q spanning the
  same space, with R such that QR = A — Gram–Schmidt.
- 4.3 NEARLY PARALLEL — same, on Läuchli-type columns; check ‖QᵀQ − I‖ —
  modified Gram–Schmidt.
- 4.4 CURVE — polynomial fit of degree 7; normal equations lose everything —
  least squares through QR.
- 4.5 MIRROR — given x, produce v such that (I − 2vvᵀ/vᵀv)x = αe₁; decks with x
  almost along e₁ — Householder vector and the sign choice.
- 4.6 TRIANGLE BY MIRRORS — reduce A to R by reflections and return Qᵀb; check
  orthogonality to near full precision, which Gram–Schmidt cannot reach —
  Householder QR.
- 4.7 TURN — zero one chosen entry of a 2-vector/row pair with a plane rotation
  — Givens rotation.
- 4.8 ★ HESSENBERG — triangularise an upper Hessenberg matrix in O(n²) —
  QR by rotations.

**Chapter 5 · Resonance (6–8 digits)**
- 5.1 DOMINANT — largest-magnitude eigenvalue and vector of symmetric A;
  check ‖Av − λv‖ — power iteration.
- 5.2 QUOTIENT — same with a budget that the naive λ estimate cannot meet —
  Rayleigh quotient.
- 5.3 NEAREST — the eigenvalue closest to a given μ — inverse iteration with own
  LU (factor once).
- 5.4 ★ FAST — same within a very small budget — Rayleigh quotient iteration.
- 5.5 SPECTRUM — all eigenvalues of a small symmetric matrix — Jacobi rotations
  (or anything else that works).
- 5.6 ★ SPECTRUM, LARGER — n = 12, budget that Jacobi misses — tridiagonalise,
  then shifted QR.

**Chapter 6 · Fields (8 digits; matrices too large to store)**
The matrix is available only as a costed black-box `apply(x, y)`; memory holds a
handful of vectors. The unknown is drawn as a 2-D field so the player watches it
relax.
- 6.1 RELAX — Poisson on a 16×16 grid — Jacobi / Richardson iteration.
- 6.2 IN PLACE — entries available through `stencil`; budget halves — Gauss–Seidel.
- 6.3 OVERSHOOT — budget falls again — successive over-relaxation.
- 6.4 DOWNHILL — SPD operator, only `apply`; — steepest descent with exact step.
- 6.5 CONJUGATE — budget of about 2√κ applications — conjugate gradients.
- 6.6 ★ PRECONDITION — badly scaled operator — diagonal preconditioning.

**Chapter 7 · Compression (8 digits)**
- 7.1 RANK ONE — best rank-1 approximation of a small image matrix; check
  ‖A − σuvᵀ‖ against optimum — alternating power iteration.
- 7.2 RANK K — best rank-k — deflation or block iteration with own QR.

Jobs unlock chapter by chapter; within a chapter any job can be attempted once
the previous non-★ job is solved. ★ jobs never gate.

### 4.3 Hints

Each job has two or three memos from the senior analyst, closed by default,
progressively stronger. The first restates what the failing deck shows; the
last names the idea in a sentence. None contains code. Opening a memo is
recorded on the score card (no penalty).

## 5. Code layout

```
index.html
src/engine/fp.js        rounding, value pairs
src/engine/lang.js      tokenizer, parser → AST, static checks
src/engine/vm.js        generator-based interpreter (yield per statement), cost, faults
src/engine/runner.js    runs a job: tests, driver, check, metrics, library resolution
src/jobs/chNN-*.js      job definitions; src/jobs/index.js
src/ui/*.js             screens, editor glue, memory canvas, transport, storage
vendor/codemirror/      CodeMirror 5 (editor), vendored
test/*.test.js          engine unit tests + curriculum suite (node --test)
```

Plain ES modules; the engine has no DOM dependency and runs under node.

## 6. Build order

1. Engine + unit tests.
2. In parallel: UI shell; job chapters 0–3 with reference solutions.
3. Chapters 4–7; manual and memo text.
4. Play-through in a headless browser; tune tolerances and budgets.

## 7. Revisions after review (these override anything above that conflicts)

**7.1 Audience.** The player can program and remembers what a matrix, a linear
system and an eigenvalue are, but not the algorithms. Desktop, keyboard.

**7.2 Exact decimal arithmetic.** The machine really is decimal. A real is an
integer mantissa (|m| < 10^p) and an exponent; `+ - * / sqrt` are computed
exactly on integers and rounded once, **ties to even**. Maximum p is 7, so every
intermediate fits in a float64 integer (< 2^53); the 2p-digit accumulator uses a
BigInt path. Literals and loaded inputs are correctly rounded from their decimal
text. |exponent| > 300 is a fault. No subnormals. Unit tests compare both paths
against decimal.js (dev dependency only) on random and tie cases. Machines are
Mark I–IV = 3, 4, 6, 7 digits.

**7.3 Execution bounds.** Besides scored TIME there is an unscored step counter
(every statement, loop iteration, call, and vector element) with a per-deck cap;
exceeding it is the fault "machine stopped by operator". Run and Verify execute
in time-sliced chunks (≤ 8 ms per frame) and can always be stopped; editing the
program stops the run. Loop counters are bounded to ±10^9.

**7.4 The drift view (was "ERROR view").** It shows *rounding drift*: how far
the machine value is from the same program run without rounding. It does not
say the answer is right; a wrong algorithm drifts by zero. Scale per cell:
|v − s| / max(|s|, 10^-p · array max), log colour scale. A shadow that became
NaN or infinite (for example sqrt of a negative shadow) is drawn hatched as
"diverged" and never faults the machine. Next to it the scoreboard always shows
the job's own acceptance quantity (residual, reconstruction error, ...) for the
current deck, recomputed live when paused.

**7.5 The tape.** A scrolling log of the last real operations with operands,
exact result and stored result (`1.23 × 4.56 = 5.6088 → 5.61`), shown while
stepping. With the immediate line this is the bench for small experiments by
hand. Decks are deterministic and any deck can be re-run at will.

**7.6 Complete contracts.** Every job states and checks a full numerical
contract on the rounded inputs actually loaded, in float64:
- eigen jobs: | ‖v‖ − 1 | ≤ tol, ‖Av − λv‖ ≤ tol·‖A‖, and λ within tol of the
  targeted eigenvalue from a reference solver (largest magnitude / nearest μ);
- MIRRORS returns compact reflectors (vectors below the diagonal plus a β
  vector); the checker rebuilds Q and tests ‖QᵀQ − I‖ and ‖QR − A‖;
- solves: scaled residual and/or forward error as stated on the card.
Each job declares its admissible input family on the card (e.g. BAND:
diagonally dominant tridiagonal; FAST: polish a supplied approximate eigenpair;
iteration jobs: tolerance and operator family, budgets calibrated empirically
on the actual decks with the intended solution at ≤ 70 % of budget).
SUSPECT becomes: return an estimate of κ₁(A) within a factor of 3 on the stated
family; the card and memo present it as worst-case sensitivity, not a forecast.

**7.7 Any sound method is accepted.** Jobs never claim one algorithm is the only
way. `solutions` lists intended, naive, and plausible alternatives (e.g.
Gram–Schmidt with reorthogonalisation) with expected outcomes; an alternative
that passes is fine. Where a lesson needs forcing it is forced by the contract
(what must be returned, storage, budget), not by an accuracy claim.

**7.8 Workspace and access.** A job declares every array, including scratch:
`{name, kind: 'matrix'|'vector', type: 'real'|'int', shape, mode, mask}`.
`int` vectors hold permutations. `mask: 'lower'` means only i ≥ j exists; touching
the rest faults. Programs cannot allocate arrays. Black-box natives state their
cost on the card. PRECONDITION supplies the operator's diagonal as a vector.

**7.9 Scoring.** TIME = cycles summed over all decks, including called
routines. SIZE = statements in this job's own routines. ERROR = max over decks
of (acceptance quantity / tolerance); ≤ 1 passes. The score card shows these
for the current program and for each saved slot side by side; no synthetic
"best of each". A library routine is a pinned accepted source. Re-pinning an
improved routine marks downstream results "stale" until re-verified, and the
wall chart shows it.

**7.10 No dead ends.** Any job may be *requisitioned*: marked skipped, the
bureau reference routine issued to the library, the next job opened. The last
memo of a job may give the derivation in words. Chapters open when the previous
chapter's non-★ jobs are each solved or requisitioned.

**7.11 Build order.** First a vertical slice — engine, full UI, Chapters 0–1
and job 4.5 MIRROR — played end to end in a browser before the remaining
chapters are written. Discovery quality can only be judged by a human player;
the slice is what the user is asked to try first.

**7.12 Second-review amendments.**
- Arithmetic: "fits below 2^53" holds only after alignment is capped. Addition
  aligns by at most p+2 digits and folds everything beyond into a sticky digit;
  division and sqrt round from the integer quotient/root plus a remainder test.
  Anything that cannot be done exactly on float64 integers uses BigInt. The
  tape shows a non-terminating exact result to 2p+2 digits followed by "…".
- Integers: every integer value and intermediate is bounded to ±10^9; exceeding
  it is the fault "integer overflow", checked before the result is formed.
- MIRRORS (4.6) also checks the returned vector against Qᵀb computed from the
  rebuilt Q, scaled tolerance stated on the card; the curriculum suite includes
  a solution with a correct factorisation and a wrong vector, expected to fail.

**7.13 Engine-build amendments.** Maximum precision is 7 digits: wherever
Chapters 5–7 say 8 digits read 7 (Mark IV). Underflow below 10^-300 flushes to
zero; overflow above 10^300 faults. Job 0.2 exported `inner` (not `dot`, which
is the vector built-in); the job and `inner` were removed in December 2026. Library routines never allocate: a routine that
needs scratch takes it as a parameter. `sign(x)` is a machine-only integer
observation with no shadow.

**7.14 The order code becomes Python-like.** At the owner's request the order
code changed from its first, BASIC-like surface (`for i = 1 to n`, `downto`,
`swap`, `div`/`mod`, 1-based indices, results written into `out` arguments) to
a Python/NumPy-like one, indexed from 0. Only the surface changed. The machine
is the one of §2 and §7.2–§7.13: decimal arithmetic and rounding, costs, faults,
shadows, steps, scoring and every job's `par` are as before, and a faithful
conversion of a program gives the same figures deck by deck (the test suite
holds every listed solution and Bureau routine to figures frozen on the old
code). The
specification is `src/engine/API.md` §6; §2.3–§2.6 above have been converted
to it.

The main decisions:
- The player writes only the body. A generated, read-only line above the editor
  shows the signature, `def eliminate(A, b, x):` and nothing after it; it is not
  saved, counted or numbered. (Until December 2026 it also listed dimensions,
  `given: n = len(b); …`, which were predefined names in the body; now the body
  takes sizes with `len` and `.shape`.)
- Scalar results are returned (`return s`) and received as `s = name(x, y)`;
  a call is still a statement of its own. The final `return s` of a body is free
  (no step, no SIZE), so a converted routine costs what it did.
- Indices count from 0 everywhere: in the order code, and in the JavaScript a job
  author writes (natives, drivers, deck data, memory inspection). Only source line
  and column numbers count from 1; line 1 is the body's first line.
- Slices are half-open, `v[a:b]` with omitted bounds; a bound out of range faults
  instead of being clamped. Negative indices and bounds count from the end.
- `//` and `%` are integer-only and floored, as in Python, and replace `div` and
  `mod`.
- Where the machine deliberately differs from Python (`sign(0) == 1`, slices swap
  by value, no truth values, ints bounded to ±10⁹, …) the difference is listed in
  API §6.14 and in the manual, and every rejected Python habit has a message that
  says what to write.
- Old saves are not converted: each old routine is kept as comments above an
  empty body, its recorded figures marked as from the old code, and library pins
  are set aside until the player pins again.
