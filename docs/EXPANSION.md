# MACHINE EPSILON — expansion plan

Second draft, 2026-12-04, after two reviews of the first (`docs/expansion/review-feasibility.md`,
`docs/expansion/review-curriculum.md`; both are required reading for anyone designing a track)
and the owner's decisions. `docs/JOB-AUTHORING.md` stays binding for how a chapter is written;
this file says what is built, in what order, and what changes outside chapter files.

## 1. Goals (owner's words, condensed)

- Problems that make the player **invent** NLA algorithms. Light touch: do not breadcrumb.
- A designed **progression**: the player builds tools, and a too-hard problem forces the next
  step. Experimentation by the player is expected and welcome.
- Build intuition for **which algorithms are good and why, above all what preserves stability**.
- Areas: sparse; matrix-free / oracle / odd access rules; Cholesky and SVD; cache; solving
  Ax = b; randomised NLA; eigenvalues and Arnoldi; online / streaming; JVP / HVP as used in ML;
  approximations used inside real numerical subroutines; linear algebra that convex
  optimisation leans on (not optimisation itself); parallelism only if cheap; anything fun.
- Advanced areas must **not tangle**: each area is its own set of levels with a suggested entry
  point.
- **Visualisations** (sparsity, error, convergence …) wherever they build intuition.
- The order code becomes **Python-like** (NumPy-style, 0-indexed), and a routine's dimensions
  (`n`, `m`) are shown to the player as part of its signature.

Owner's decisions (2026-12-04): NumPy-style syntax replaces the old order code everywhere;
build **wave 1, then the owner plays a track** before wave 2 is written; push to master (the
live site) whenever a wave passes the full suite and the headless UI checks.

## 2. Order of work

| Step | What | Who | Depends on |
|---|---|---|---|
| A | Language migration (§3) across engine, all 46 jobs, manual, tutorial, tests, docs | one lead agent (may fan out per chapter), alone on the code | — |
| A′ | Track designs for wave 1 (§6), as `docs/expansion/track-NN.md`, each checked for feasibility | one design agent per track, docs only | — (parallel with A) |
| B | Engine platform (§4): run state, call counts and quotas, operator disabling, samples, memory cost model | one engine agent | A |
| B′ | UI platform (§5): track board, track-aware navigation, signature line, views | one UI agent | A (renderers), B (wiring) |
| C | Wave 1 chapters: tracks 8, 9, 10, 12 | one chapter agent per track, worktree each | A, B, B′ interfaces, A′ |
| D | Integrate, full suite, UI checks, push | owner | C |
| E | **Owner plays a track.** Template and rules revised from what they report | owner | D |
| F | Wave 2: remaining tracks (§7), core additions | as C | E |

Branches are cut from the commit that contains this file and the finished step they depend on.
Nothing in C starts on the old syntax.

## 3. The order code, NumPy-style (step A)

The machine, its arithmetic, its costs and its faults do not change. Only the surface does.
The lead agent settles details; these points are fixed:

```python
def backsolve(U, b, x):      # given: n = len(b)        <- read-only signature line, shown by the UI
    for i in range(n - 1, -1, -1):
        s = b[i]
        for j in range(i + 1, n):
            s -= U[i, j] * x[j]
        x[i] = s / U[i, i]
```

- **0-indexed.** `v[i]`, `A[i, j]`. A negative index is the fault *index out of range* (it does
  not wrap: an off-by-one at the boundary must fault, as index 0 did before).
- **Blocks** end their header with `:`; `if / elif / else`, `while`, `for i in range(…)` with
  one, two or three integer arguments (step a nonzero integer), `break`, `continue`, `pass`,
  `return`.
- **Slices are half-open**: `v[a:b]`, `A[i, a:b]`, `A[a:b, j]`, `:` for all. Vector arithmetic
  and `dot(u, v)` as before. Storing into a whole array is `x[:] = …`; assigning to the bare
  name of an array parameter is a compile error that says so.
- **Swap** is `a, b = b, a` (scalars, elements, slices).
- **Scalar results are returned**: `return s`, `return c, s`; called as `s = inner(x, y)` or
  `lam = dominant(A, v, w)`. A call is still a statement of its own (not nested in an
  expression), so stepping and cost are unchanged. Array results are written in place.
- Integer `//` and `%` replace `div` and `mod`. `len(v)`. `sqrt abs sign min max`. `and or not`.
  `acc` stays a reserved register. `#` comments.
- **Not in the language**: lists, tuples as values, dicts, strings, classes, imports,
  comprehensions, allocation, recursion, `**`, default arguments.
- **Dimensions are visible**: the UI shows each routine's signature with its dimensions
  (`# given: n = len(b)`); the card's `given` names them too.
- Everything that holds an index is 0-based: permutation vectors, natives that take or return
  indices, deck data, cards, memos, check messages. Source line numbers stay 1-based.
- `par` must not move: integer work is free, so an idiomatic rewrite of each solution costs the
  same cycles. The curriculum suite is the proof.
- Saved programs in the old syntax are kept and shown to the player commented out above an empty
  routine, with a one-line notice; their recorded figures are marked as from the old code.

## 4. Engine platform (step B)

All opt-in; with none of these fields set, every count, test and `par` is unchanged.

1. **Per-run state for natives**: `io.state` (a plain object, fresh for each deck run, saved and
   restored with the immediate line). `drawNative` (below) and stream drivers use it.
2. **Call counts and hard quotas**: `info.calls` (calls per native and routine in this deck run),
   and `limits.calls: { apply: 3 }`, exceeding which is the fault `call-quota`. A hard quota is
   exempt from the 70 % headroom rule; the card states it as a rule of the job.
3. **Operator disabling**: `disabled: ['/']` also covers `/=`, vector division, `acc` statements
   and library code (today it is silently ignored).
4. **Samples**: `samples: { at: ['apply'], measure(test, mem, info) { return number | number[] | null } }`.
   The engine calls `measure` (float64, on machine values, free) after each call of a named
   routine or native, in every run mode including Verify, and keeps the series (thinned to 2 000
   points) in the deck result. The job decides what is meaningful to measure.
5. **Memory cost model**: `store: { lines, words, miss }`. Job memory is laid out array after
   array in declaration order, matrices by rows; a line is `words` consecutive cells; the fast
   store holds `lines` lines, least recently used out; a read or write of a cell whose line is
   absent costs `miss` cycles. Scalars and loop counters are registers and free. The API states
   the cases the review lists (masks, slices and aliasing, evaluation order of vector
   statements, natives, driver loads, immediate line, inspection) and the accounting is
   independent of tracing. A per-job cap on named scalars may be needed so that registers cannot
   stand in for the store; the engine agent pilots TILES-like programs against their controls
   before fixing the constants.
6. **Shared job helpers** (`src/jobs/util.js`): `drawNative({ kind: 'sign' | 'uniform' | 'normal' | 'index' })`
   on `io.state`; `operatorNative(...)` for sealed operators; `validateViews`; `ref.js` gains a
   float64 SVD that does not form AᵀA (the ch04 helper does and is wrong near zero).

## 5. UI platform (step B′)

1. **Tracks on the board.** Chapters 0–7 are **Core**; every later chapter is a **track** with a
   "suggested after" line. Chapter objects gain `track: 'patterns'` (absent for core) and
   `after: [2]`; a job may carry its own `after` when it needs more than its chapter.
   Works at 900×420 and 915×400 with twenty chapters.
2. **Navigation** stays inside the track the player is in; at a track's end it offers the board.
3. **Signature line** above the editor (§3).
4. **Views.** A job may declare `views`. Each is a panel next to memory whose data is computed by
   the job, in JS, from the paused or finished machine:

   ```js
   views: [{ kind: 'spy', title: 'pattern of L', data(test, mem, info) { return { … }; } }]
   ```

   | kind | `data` returns | drawn as |
   |---|---|---|
   | `spy` | `{ cells: number[][], base?: boolean[][], threshold?: number }` | dot grid; a cell counts as nonzero above `threshold` × largest; cells outside `base` in the warning colour; counts shown |
   | `heat` | `{ cells: number[][], log: true }` | log-magnitude map (for ‖QᵀQ − I‖ entry by entry, or a nearly three-diagonal matrix) |
   | `trace` | `{ series: [{ label, from: 'samples' \| number[] }], logy }` | lines against calls or cycles; the last verified run kept faint for comparison |
   | `plot` | `{ x: number[], series: [{ label, y: number[] }], logx, logy }` | several series against x (error against step size; coefficients against index) |
   | `ticks` | `{ truth: number[], marks: number[], log }` | true values as ticks on an axis, the player's values as dots, coincident dots stacked |
   | `field` | `{ cells: number[][] }` | a signed field (true error of a relaxation) |
   | `store` | — | the fast store's lines, hit and miss flashes on the memory grid, miss count |

   Views are never part of a contract. What a view reveals of hidden truth is the job author's
   choice and is stated in the track design. The existing drift view is unchanged.
5. `test/interfaces.test.js` and the layout checks cover the new fields, each view kind, and
   direct entry into a track.

## 6. Tracks: structure and rules

Chapters 0–7 are the core. Each new chapter is a track: its own ladder, its own entry point.

| No. | Track | Subject (never shown as such) | Machine | After | Wave |
|---|---|---|---|---|---|
| 8 | Subspaces | Krylov: Arnoldi, Lanczos, loss of orthogonality, GMRES | Mark IV (7) | 4, 5, 6 | 1 |
| 9 | Patterns | sparse storage, envelope, ordering, incomplete factors, probing by colour | Mark III (6) | 2 (late jobs: 6) | 1 |
| 10 | The drum | memory hierarchy: loop order, tiling, panels | Mark II (4) | 1 | 1 |
| 12 | Small routines | approximations inside subroutines: Newton reciprocal and root, scaling, argument reduction, even error | Mark II (4) | 0 | 1 |
| 11 | Rank | pivoted QR, numerical rank, regularisation, cross approximation | Mark IV (7) | 4, 5, 7 | 2 |
| 13 | Equations II | Sherman–Morrison, Woodbury, bordered systems, symmetric indefinite, growth in elimination | Mark III (6) | 2, 3, 4 | 2 |
| 14 | One pass | one-pass variance, fit by row rotation, windows and downdating, fading memory | Mark III (6) | 0 (late jobs: 4) | 2 |
| 15 | Coarse and fine | smoothing, two grids, several levels | Mark IV (7) | 6 | 2 |
| 16 | Chance | Freivalds, trace estimation, range finder, sketching, random row order | Mark IV (7) | 4, 7 | 2 |
| 17 | Slopes | difference step, forward and reverse accumulation, adjoint solve, Hessian products | Mark IV (7) | 4, 6 | 2 |
| 19 | Resonance II | inertia and bisection, generalised problem, invariant subspaces, Hessenberg QR, sensitivity | Mark IV (7) | 5 | 2 |

Deferred: a parallel-depth track (its two best jobs live elsewhere: pairwise summation in Small
routines, two-colour ordering in Coarse and fine); mixed-precision refinement (needs a
precision per routine).

Rules, in addition to JOB-AUTHORING:

1. **Library edges.** A track job calls only routines of the core or of its own track, and only
   within the contract printed on the owning job's card (size limits, input family, what it
   overwrites). The design lists every edge with the owning card's limits. Where a core routine
   is too narrow (`spectrum` is n ≤ 6 and values only; `conjugate` is bound to Chapter 6's
   plates; `bandsolve` is three diagonals), the track builds its own routine in an early job or
   reshapes the job so the checker does that part. Never read an earlier solution's internal
   storage. Shared building blocks that several tracks want (a singular value routine,
   projection onto a block of vectors) join the core in wave 2.
2. **The failing deck teaches.** For each job the design gives the one sentence a player can say
   after watching the naive program fail, and where on the screen it is read off.
3. **Ladders.** Each non-★ job's difficulty is the reason for the next job's idea, or the design
   marks an honest branch ("jobs 5–6 are a second short ladder"). A previous job's accepted
   solution, run against the next job, fails for the reason the next job teaches; that program
   is kept in `solutions`.
4. **Rungs.** If the idea cannot plausibly be reached by experiment from what the screen shows,
   add a smaller job before it (a 2×2 or n = 3 case where the idea is forced and visible) rather
   than a stronger memo.
5. **Light memos.** Memo 1: what the failing deck shows. Memo 2: why. Last memo: the method in
   words (a derivation is allowed here when observation underdetermines the idea). Memo 1 never
   contains the idea. Cards never say how. The accepted-panel note may name the method and where
   it is used today.
6. **Workspace does not spell the method.** Neutral, slightly generous scratch. Where storage is
   the forcing constraint, the card says so as a rule.
7. **Stability lessons (S)** are contrasts between two computations of the *same* mathematical
   object where one loses digits on a named deck, shown on screen and rejected by the contract.
   Mark them where the subject has them; do not invent them to fill a quota. Regularisation,
   sampling error and wrong-problem errors are different lessons and are labelled as such.
8. **Contracts are checkable and satisfiable.** The design states the input family tightly
   enough that the acceptance test can be met by a sound method and by no unsound one that the
   author can think of, including edge cases the review found (breakdown of a span, repeated
   values, zero optimum, unidentifiable quantities). Iteration targets name the family that
   makes them reachable.
9. **Budgets force only what was piloted.** A budget claimed to force an idea is calibrated
   against the best control lacking the idea (kept in `solutions`), remembering that integer
   work and searching are free in cycles; use a call quota, a stated step limit or a storage
   rule where cycles cannot do it.
10. **Randomness** only through `draw`. The numbers are fixed per deck and per call sequence; the
    author calibrates over at least 200 streams so that a sound method passes every shipped deck
    with margin whatever its call order, and the card says the draws are fixed.
11. **Fiction.** 1958 bureau clients (surveys, bridges, ballistics, telemetry, input–output
    tables, citation counts, the random-digit tape). No modern vocabulary before the
    accepted-panel note.
12. **Blind playtest** after the accuracy review: a fresh agent given only an exported player
    surface (cards, notes, deck inputs, a script that runs a program and shows what the screen
    would: verdicts, faults, drift, view data, and memos one at a time on request). It reports
    per job what it tried first, what the failure told it, which memo it needed, and separately
    "recognised the textbook method" against "the screen led me there". It is an audit for
    leaks and dead ends, not a stand-in for the owner playing.

## 6.1 Wave 1 sketches (the design agent for each track turns its sketch into a design)

A design may rename, reorder, split, merge, add and cut. What it must deliver is in §8.
Format: **job** — asked — the naive program and how it fails — idea. ★ optional. **S** stability.

### Track 8 · Subspaces. The operator is reached only through `apply`.
1. **SPAN** — orthonormal basis of span{b, Ab, …, A^(k−1)b}. Powers first, orthogonalise after:
   by k = 8 the powers agree to 7 digits and late columns are noise (drift red; `heat` of
   QᵀQ − I). Idea: orthogonalise each new vector before applying A again. **S**. Contract must
   define what happens when the span stops growing.
2. **BEST IN SPAN** — largest eigenvalue of a symmetric operator from k applies, where the last
   iterate's estimate misses. Opens with n = 3, k = 2 (the best vector in a plane: a 2×2
   problem). Idea: the small matrix of the operator on the basis. How its eigenvalues are found
   (own routine within its card, a routine built here, or the checker) is a design decision.
3. **THREE VECTORS** — the same small matrix for k = 30 with room for three n-vectors: the
   player's small matrix from job 2 has three diagonals up to rounding (`heat`, log scale).
4. **COPIES** — several of the largest eigenvalues *with vectors* from a long three-vector run.
   Converged values come back twice (`ticks` stacks them); `heat` of QᵀQ − I shows where
   orthogonality went. Idea: clean again against what has converged, or against everything;
   storage for that is granted. **S**. Whether ★ is a design decision.
5. **CLAIMED AND TRUE** — a conjugate-direction solve to a tolerance near κ·10⁻⁷: the updated
   residual says converged, b − Ax does not (`trace` with both). Idea: recompute. **S**.
6. **ONE-WAY FLOW** — nonsymmetric Ax = b within k applies. The symmetric method stalls;
   through AᵀA misses the budget. Idea: the member of the span with the smallest residual, a
   small staircase least-squares problem. `trace`.
7. ★ **SHORT MEMORY** — room for six basis vectors, on a family where restarting converges.
8. ★ **MANY SHIFTS** — (A + σI)x = b for six σ in the applies of about one solve.

### Track 9 · Patterns. Matrices arrive as index lists (0-based).
1. **LISTS** — y = A·x from `rowstart`, `col`, `val`. Exports the product.
2. **OTHER WAY** — y = Aᵀ·x from the same lists (scatter; a step limit makes the search costly).
3. **COLUMN TRIANGLE** — Lx = b with L stored by columns: subtract each solved unknown's column.
4. **ENVELOPE** — Cholesky in row-envelope storage; the factor fits the same storage (`spy`).
5. **RENUMBER** — a permutation making the envelope at most a stated size (integer-only job;
   quality scored with a margin rule fit for a discrete measure). `spy` before and after.
6. **SEPARATOR** — a grid whose best envelope numbering still fills: number a cutting row last,
   then each half (the 2.2 ARROW idea, grown).
7. ★ **FEWEST NEW ENTRIES** — fill under general elimination; greedy least degree.
8. **HELPER** then **PARTIAL FACTOR** — first use a supplied approximate solve inside a
   conjugate-direction loop written here; then build one by factoring and keeping only existing
   entries. A deck on which the partial factor meets a negative pivot (shift the diagonal).
9. **THREE PROBES** / ★ **PROBES BY PATTERN** — recover a sealed three-diagonal matrix with
   three applies (hard quota); then choose probes from a given pattern.
10. ★ **RANKING** — stationary vector of a citation table with damping, never forming the dense
    part.
An **S** candidate: pivoting for size destroys a good ordering; accept a pivot within a factor
of the largest.

### Track 10 · The drum. Memory cost model; `store` view on every job. Built by the engine agent's successor once §4.5 is piloted.
1. **ROWS OR COLUMNS** — column sums: swap the loops.
2. **DOWN THE COLUMNS** — y = Aᵀx by scatter along rows.
3. **PRODUCT OF TABLES** — C = A·B: the loop orders that run along rows.
4. **TILES** — a size where no loop order fits: sub-squares. Only if the pilot separates it from
   its controls.
5. **EIGHT AT ONCE** — one product cannot be blocked to any gain, eight right-hand sides can:
   why blocked algorithms exist.
6. **ELIMINATE, ON THE DRUM** — right-looking against left-looking elimination with pivoting.
7. ★ **PANELS** — factor a strip, update the rest by tiles. The numbers differ slightly from the
   unblocked run (rounding order); the contract is the same backward error.
8. ★ **ONE SWEEP** — orthonormalise with two sweeps over Q instead of k: classical
   Gram–Schmidt done twice against the modified form. **S**.

### Track 12 · Small routines. Operators and built-ins disabled per job.
1. **NO DIVIDER** — 1/a without division.
2. **NO ROOT UNIT** — √a without `sqrt`; stopping when the last digit flickers.
3. **LENGTH** — ‖v‖ near 10^±200. **S**.
4. **TWO ROOTS** — both roots when b² ≫ 4ac, and the discriminant's own cancellation. **S**.
5. **POLYNOMIAL** — n multiplications.
6. **GROWTH** — eˣ on [−20, 20] from + − × /. **S**.
7. **ANGLE** — sin x for |x| ≤ 1000: reduction by a 4-digit π loses everything; π in two
   parts. **S**.
8. **EVEN ERROR** — a polynomial of given degree with the smallest worst error on an interval;
   a `plot` of error across the interval.
9. **PAIRS** — a long sum by pairing: error grows with log n, not n (against 0.5 LEDGER).
★ candidates: a slowly converging series from few terms; division-free orthogonalisation of a
small matrix (lives in Rank if matrices are needed at 7 digits).

## 7. Wave 2 (designed after the owner has played; notes so far)

See `docs/expansion/review-curriculum.md` §2–3 for the reasoning.

- **Core additions**: one-sided rotation SVD as 7.3 (the AᵀA contrast, **S**); projection onto a
  block of vectors as 7.4; 6.7 PRECONDITION becomes non-★; a pass over the weak jobs 3.1 and 4.1.
- **Rank (11)**: DEPENDENT COLUMNS (pivoting; contract against the best solution *under the
  norm bound*), numerical rank with a stated gap, BLUR with a coefficient plot and a stated
  signal family (regularisation, not roundoff), PENALTY (one decomposition, twelve λ; choose λ
  to match the noise), FEW ENTRIES (cross approximation on a family where pivots are found),
  ★ nearest orthogonal matrix, ★ two diagonals.
- **Equations II (13)**: ONE CHANGE (with a deck where A is ill-conditioned and A + uvᵀ is not:
  refine), SEVERAL CHANGES, BORDER, NEITHER SIGN (2×2 pivots), SADDLE, DOUBLING (growth under
  partial pivoting), ★ log-determinant, ★ two-loop inverse.
- **One pass (14)**: SPREAD, FIT LIVE, WINDOW (a spike that enters and leaves), WINDOWED FIT
  (downdate, judged by backward error), ★ FADING (covariance form loses definiteness; triangle
  form does not), main directions from a shrinking buffer.
- **Coarse and fine (15)**: SMOOTH, COARSE CORRECTION, THREE LEVELS, ★ as a helper inside a
  conjugate-direction loop; two-colour ordering; needs the `field` view of true error.
- **Chance (16)**: AUDIT (real-typed exact data), TRACE (a family with controlled variance),
  SKETCH and FLAT SPECTRUM (norm, spectrum, oversampling stated; **S**: collapse without
  re-orthonormalising), TRACE CLOSER, the row-at-a-time pair, TOO MANY ROWS, ★ FULL ACCURACY.
- **Slopes (17)**: STEP, BOTH SIDES, EXACT SLOPE, ORDER OF PRODUCTS, ALL SLOPES, ADJOINT (one
  transposed solve with the same factors), CURVATURE ALONG, NEGATIVE CURVATURE (a Hessian system
  through products only), ★ CURVED FIT.
- **Resonance II (19)**: ABOVE ALL, HOW MANY BELOW, THE K-TH, MASS AND STIFFNESS (keep symmetry),
  SEVERAL AT ONCE (accept the subspace), NOT SYMMETRIC (shifts), SENSITIVE (a value and how far
  it can be trusted), LOWEST NOTE, ★ roots of a polynomial.

## 8. What a track design contains (`docs/expansion/track-NN.md`)

1. Title, machine, entry point, one paragraph on what the player can do at the end that they
   could not at the start.
2. The ladder table: job → asked → naive program → deck it fails on and how it shows → the
   player's sentence → idea → exported routine → S or not → views.
3. Per job: the contract (returned, input family with bounds, acceptance formula and
   tolerance), decks by name with what each is for, limits (cycles, quotas, steps, storage),
   memory with neutral scratch, natives with costs, library edges checked against the owning
   cards, half-repairs and the deck that catches each, passing alternatives.
4. **Evidence**: for each claim "naive fails / intended passes / control misses the budget", a
   float64 or decimal experiment at the job's precision (scripts under the scratch directory,
   numbers in the design). The engine can be driven from node today; arithmetic is
   `src/engine/fp.js`.
5. Platform needs beyond §4–5, each with a minimal example.
6. Open questions for the owner.

A design is done when a feasibility reviewer (Codex, high effort) who has read it and the two
reviews has no material objection left.
