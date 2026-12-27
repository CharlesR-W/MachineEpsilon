# Frames: requests merged from the eleven chapter reports (ch00–ch12)

Sources: `docs/frames/reports/chNN.md`. "R3 (ch4)" means request R3 of chapter 4's report. Job numbers are the
old game's. "Tested" means the requesting agent ran it in a throwaway patched copy of `lang.js` (none is in the repo).
What exists today (`src/frames/lang.js`): loops over the diagonal, rows, columns or entries (forward or back, all /
butFirst / butLast); `once`; `repeat N` (silently clamped to 1000 passes, line 604); `stop if`; one-number variables and
single row markers; `abs sign sqrt max argmax first swaprows rotaterows rotatecols`; `identity` stored whole; tiles.

## 1. Notation requests, merged (ordered by jobs touched)

**N1. Temporary arrays and tile-private scratch** (ch1, ch3, ch4 R1+R3, ch5 R5, ch6 R3, ch7, ch8 R1). Two halves:
- (a) *scratch left out of calls*: ch4 `householderQR(A, beta, b)`, `leastSquares(A, b, x)`, `hessenbergQR(H, g)`;
  ch5 `lam = dominant(A, v)`; ch6 `conjugateGradient(A, f, u)`; ch8 `arnoldi(b, Q, W)` (no `w`).
- (b) *a new name by assignment*: ch4 R3 `s = Q.left' * Q.here`, `w = x`, `w = y`; ch8 `w = b`, and for a matrix a
  declaration line `new Q: n by k`.
- Meaning, cost: free in every proposal. **Conflict on the start value**: ch4 and ch6 "all zeros"; ch5 "unset";
  ch8 "reading it before it is written is an error". Size: ch4 "a size the arguments do not determine is an error in
  the tile"; ch6 "an error only if a scratch dimension appears in none of the other parameters". ch8 adds: a job may
  cap the numbers stored, **counting those inside tiles** (else 8.3 and 8.7 lose their point).
- Cannot be natural without it (the lent names give the method away or clutter is the main ugliness): 4.4 CURVE (seven
  unusable arrays), 4.8 STAIRCASE (`beta`, `v` serve only a wrong answer), 8.6 ONE-WAY FLOW (Q, W, h name GCR), 7.2
  RANK K (`rankone`'s w, d, B), 4.3 "classical twice" cure. Nicer: 1.6 (`lusolve`'s w), 3.2, 3.3, 4.7b ROTATE, all of
  ch5 but 5.5 (`nearest` takes 8 args, 5 of them scratch), all 7 of ch6, 7.1, the other 7 of ch8. About 31 jobs.
- Tested: no. Smallest alternative: keep lending arrays (works everywhere today).

**N2. Operator as a parameter / `apply` owned by the test** (ch8 R2; alternative to N4).
- `cg(apply, f, u, goal)`; the job's parameter list shows `apply(v, w)`. The caller's program runs at each call, at
  its cost, counted against the caller's cap.
- Cannot without: 8.5 (ch6's CONJUGATE must run on ch8's hidden A), 8.8 (`A + s·I` has no form). Nicer: arnoldi,
  lanczos, gcr callers; all 8 ch8 jobs use `apply` today by name lookup in the calling job (ch8's workaround).
- Tested: no. Smallest alternative (ch8's own): keep name lookup; enough if ch6 also calls its operator `apply(v, w)`.

**N3. Nested blocks** (ch5 R2, ch6 R2, ch12 R1; ch2 "not done" needs a loop inside a repeat).
- ch6: "Repeat 1000 times: `e = 0` · [Loop along the diagonal of A: three steps] · `stop if e <= 4e-5 * ff`";
  ch5: `repeat 5 times` containing a pair loop (N12), *and* a repeat inside a loop (5.8 QR steps per diagonal position);
  ch12: `for each entry of v: t = v.here; for each entry of w: old = w.here; w.here = t; stop if old = 0; …`.
- Meaning (all agree): the inner block runs whole on each pass; `stop if` ends the innermost block only; no cycles of
  its own. ch12 adds: each array is cut by the loop over its dimension; both loops over one dimension is an error.
- Cannot: 5.6 SPECTRUM (with N12; today 12 copies of one loop, size 50), 5.8, 6.2 IN PLACE, 6.3 OVERSHOOT, 12.9
  TAKINGS (native `carry` today hands over the idea). Nicer: 6.7, 2.3's old "relaxation" solution.
- Tested: loop-in-repeat by ch6 (with N4: IN PLACE 1,185,568/9, OVERSHOOT 498,912/9). Others no.
- Smallest alternatives: loop-in-repeat only (enough for 5.6 and ch6, not 5.8 or 12.9); one sweep as its own job.

- **N4. Sparse arrays** (ch6 R1). `M('A', 'in', ['n','n'], null, { sparse: true })`; player writes `r = f - A * u`,
  `A.left * u.above`. Zeros not stored: skipped and free; empty sum is 0. Parts, transposes, tile arguments stay sparse.
  `A * u` then costs 9 cycles a row, what the game charges for `apply`. **Storing a nonzero where nothing is stored is an
  error** (else `solve(A, f, u)` passes IN PLACE in one step, 59,195 cycles). Cannot: 6.2, 6.3 natural form (rows of A).
  Nicer: all 7 of ch6 (removes `apply` and the sparse `backsolve` natives). Tested: yes, with N3.
  Alternative: `apply(A, x, y)` as now; has no rows, so IN PLACE needs another native.
- **N5. Charge for the drum** (ch10 R3; a cost model, no syntax). `store: { lines: 32, words: 8, miss: 100 }` on a job;
  LRU of 32 lines of 8, 100 cycles per line fetched; seven rules incl. "a step is worked out one entry at a time, along
  the rows of what it writes" (rule 2: a hidden order the player must be shown). All 6 ch10 jobs; without it ch10 should
  be dropped. Tested: modelled in `ch10.js` (`checkDrum`), not in the interpreter. Alternative "each part fetched once
  per step" rejected: `C = A * B` would pass at half its allowance.
- **N6. Conditional step** (ch0, ch3, ch5 R6, ch12 R4; "already expected"). Three syntaxes, **pick one**:
  ch0 `if abs(v.here) < 1: small += v.here`; ch12 `lo = m if m * m < b` (compare first; if false nothing else
  charged); ch5 `skip if A.below' * A.below = 0` (go to the next position). No job needs it to pass: 0.3 LEDGER alt,
  12.2/12.3 bisection alts, 3.3's last check (now `stop if` in a once block), 1.5's lost traps "exchange below a
  threshold", 5.7 (today adds 1e-30; ch5 says `mirror` returning beta = 0 is enough on its own). Tested: no.
  Related low request: `max`/`min` of several numbers (3.3 `max(est, t)`, 12.10); `max` today takes one part.
- **N7. Formula as an `in` argument (+ `norm` of a matrix)** (ch5 R4, ch7 R2).
  `stop if norm(A * v - lam * v) <= 0.000003 * norm(A)`; `stop if norm(A' * u - sigma * v) <= 0.00001 * sigma`.
  Worked out first at usual cost into an unnamed temporary; error for a parameter the tile writes (ch7). ch5 adds
  Frobenius `norm` of a matrix. Nicer: 5.1, 5.3, 5.4, 7.1, 3.3. Tested: no. Alternative: N1 alone (one extra step).
- **N8. Parts not tied to the loop position** (ch2 R1-alt, ch4 R2-alt, ch5 R7, ch8 R3). `last(A.left)` (ch5; ch2's
  partner of `first`); `A.upToHere` = rows and columns 1..here (ch5); `Q.first(m)`, `S.first(m)`, `y.first(m)` (ch8,
  free, error unless 0 ≤ m ≤ size); a "top square" part (ch4, for a tall U). Cannot: 5.8 (natives `corner`, and a whole-
  matrix call before the loop). Nicer: 8.8 and GMRES early stop, 8.4 "keep the last twenty", 2.1's extra division
  (`last` only partly). Tested: no. Alternatives: fixed k (wastes work, columns past m hold old numbers).
- **N9. A column of row markers** (ch1 R1; ch3 asks for "a way to hold a row order … decided once for all chapters").
  `p.here = argmax(abs(A.hereDown))`, `swaprows(A, here, p.here)`; later `loop p: swaprows(x, here, p.here)`. Free;
  arithmetic on a marker or reading an unset one is an error. Cannot: 1.6 STANDING ORDER (else p arrives holding 1..n
  plus native `reorder`). Unlocks ch1's tile for 3.3 (natives `lusolve`, `lusolvet`) and 5.3 (natives `factor`,
  `resolve`); 10.5 starts p at 0,1,2… today. Tested: yes, 6/6, same time and error. **Refuse a permutation matrix**
  (ch1: 1,906 cycles at n = 7, over the limit; raising it admits a program that never keeps multipliers).
- **N10. Repeat until** (ch12 R2; ch6 mentions). `repeat: stop if b < 100 / b = 0.01 * b / f = 10 * f` (count left
  blank). As `repeat 1000`, but running out of passes without a stop is an error, not a silent end. Nicer: 12.3, 12.5,
  12.6, 12.7, and every ch6 job's invented `repeat 1000`. Tested: no. Alternative: leave the player to invent a count.
- **N11. `wide(…)`** (ch3 R1, ch12 R3; specs identical). `r = wide(b - A * x)`, `D = wide(b * b - 4 * a * c)`. 2P
  digits inside, one rounding at the end, same cycles; a tile inside is an error. Cannot: 3.1 RESIDUE (native
  `longdot(s, a, x)` gives the answer away), 12.10 (native `discriminant`). Nicer: 3.2 REFINE. Tested: yes (ch3):
  RESIDUE 10/10 at 424/1, REFINE 10/10; the mistake `r = b - wide(A * x)` still fails 4/10.
- **N12. Loop over pairs** (ch5 R1). "for each pair of positions of A, here before there": `c, s = jacobi(A.here,
  A.cross, A.there)`, `rotaterows(A, here, there, c, s)`, `rotatecols(…)`. Order (1,2), (1,3) … (n−1,n); free; error if
  A not square. Cannot: 5.6 (and 5.8's `pairsweep` uses). Tested: no (native `pairsweep` stands in; "leaves nothing").
- **N13. Blocked loops `by: 8`** (ch10 R1). "over the columns of B, 8 at a time": positions 0, 8, 16…; `here` is w =
  min(8, N−k) lines; every part of a matrix is a block; `next`, `swaprows(…, here, …)` refused. Cannot: 10.2, 10.4, 10.5
  (needs N5). Tested: model only, forward full-range loops. **N14. Part `leftDown`** (ch10 R2): rows from k, columns
  before k; 10.5 only; "if 10.5 is dropped, drop R2".
- **N15. Half-stored update** (ch2 R2; a rule, no syntax). `A.belowRight -= A.below * A.below'` on a lower-stored A computes,
  charges and writes only stored entries. Cannot: 2.3 HALF (the right idea faults, "unfair"), 2.4. Tested: yes
  (Cholesky 5846/8 = old par; LDLᵀ 5498/7, 3076/7). Alternative `symmetricUpdate` names the answer.
- **N16. `reach w` on a loop** (ch2 R1). Neighbour parts hold at most w rows/columns. Nicer: 2.1 BAND (28% over par
  today), 2.5 INVERSE (without it, index bookkeeping). Tested: yes (BAND 2538/6; ARROW fails 7/11, a fair trap).
  ch2: BAND must be written with `first(…)` and *earn* reach.
- **N17. `identity` in arithmetic** (ch5 R3). `F = A - mu * identity`; n additions. Nicer: 5.3, 5.8. Not tested.
- **N18. `at j:`** (ch3 R3; ch7 uses). `at j: x.here = 1`, `at argmax(v): u = A.here`. Nicer: 3.3, 7.1. Not tested.
  Workaround `first(x) = 1`, `i = argmax(x)`, `swaprows(x, i, j)` (3 steps).
- **Single-job requests** (none tested): number + column (ch8 R4, 8.8; alt `p = 1`, `p = d + s.here * p`); `D = [r, p]`
  with a fixed dimension 2 (ch6 R4, 6.5; native `pair`); entrywise `.*` (ch4 R4, CURVE; ch4 prefers native `powers`);
  dimensions as numbers 1/n, 3n (ch3, 3.3; workaround `n = o' * o`); `firstnonzero` (ch1 rejects it: a breadcrumb).

## 2. Judge and runner needs (not notation)

| Job | What the judge must supply | Old source |
|---|---|---|
| 0.3 LEDGER | per-test cap 6 cycles per entry (now one `maxCost` 1200) | `src/jobs/ch00-orientation.js:184` |
| 1.6 STANDING ORDER | two player routines, two tiles; load A, `lufactor(A, p)` once, then per each of 8 `test.rhs`: load b, `lusolve`, read x; nothing else loaded; 1,800 cycles per test over all 9 calls; checker gets `info.result`, `test.rhs`, `info.loaded.A`. b must come one at a time (all 8 as a matrix passes at 1,170 with no factorization) | `src/jobs/ch01-triangles.js:664-681` |
| 2.3 HALF, 2.4 NO ROOTS | `factorThenSolve`: factor once, 3 solves on the A left; cap 4,000 over 4 calls (:478, :561); checkers `symCheck` :405, `halfCheck` :423 need `info.result`, `info.loaded.A`, `test.rhs`; scratch filled by factor must survive or be banned | `src/jobs/ch02-structure.js:394` (used :480, :563) |
| 2.1, 2.2, 2.5 | per-test `cycleCap` 25n (BAND :263, ARROW :333), 12n² (INVERSE :620) | `ch02-structure.js` |
| 3.3 SUSPECT | per-test cap 30n² + 100 | `src/jobs/ch03-trust.js:389` |
| 4.7 TURN (+ROTATE) | two programs on one memory: `c, s = givens(x[k], y[k])`, `rotate(x, y, c, s)`, `rotate(u, w, c, s)`; nothing counted; checker sees x, y, u, w, c, s (split into two jobs today, no judge change) | `src/jobs/ch04-right-angles.js:1065-1068` |
| 4.8 STAIRCASE | per-test cap 20n² + 60 (one job cap 2,940 suffices) | `ch04-right-angles.js:1152` |
| ch8, all | an operator per test (today opened when the test's inputs are read); count of `apply` calls shown and capped per test, calls inside tiles counting: 8.2 k (:766), 8.3 30 (:963), 8.4 40 (:1091), 8.6 100 (:1544), 8.7 200 (:1644), 8.8 65 (:1782); 8.5 per-test cycle caps 190,000 / 520,000 / 690,000 / 1,500,000 / 1,180,000 (:1330–1334); 16-register limit of 8.3, 8.7 (not imitated) | `src/jobs/ch08-subspaces.js` |
| ch10, all | per-test `allowance(dims)` (:132, :269, :465, :704, :1074, :1324), stop at 5× (API 10.8); drum (N5); 10.6 driver: for j = 0…k−1 load Q (own columns so far) and column j of A, call with sizes n, j, store v into Q and (c, s) into R; cycles summed, `prefixError` after each call, worst counts | `src/jobs/ch10-drum.js` (driver :1344) |
| 12.1–12.3, 12.5–12.8 | table driver as `sweep`/`tableDriver`: per value load fresh state, run, keep `{ at, value, error, cycles }`, checker takes worst row, one test per deck; per-value caps 20, 30, 1000, 250, 300, 200, 7 (the 30 and 7 decide); restore full decks | `src/jobs/util.js:315` |
| 12.1–12.3 | `forbid: ['/', 'sqrt']` enforced on typed formulas, `/=`, and inside tiles (today `x = 1 / a` passes NEAR ONE) | `ch12.js` `NO_UNITS` |
| 12.9 TAKINGS | per-test cap floor(1.6·n) + 4 (now 1,642) | old `cycleCap` |
| all with `limits` missing | `fromGame` throws (ch2 uses helper `capped`, ch3 passes `limits: {}`) | `src/frames/kit.js` |

Palettes: if enforced, TRIANGLE and LOWER need `once` (the by-columns method uses `x = b`) (ch1). ch5, ch6, ch7: nothing.

## 3. Tile interfaces across chapters

| Tile (earner) | Offered signature | Wanted by, and disagreement |
|---|---|---|
| LU (ch1 1.6) | `lufactor(A inout, p out)`, `lusolve(A in, p in, b in, x out, w scratch)` | ch3: `factor(A, p)`, `lusolve(F, p, c, y)` **and `lusolvet`** (Aᵀ solve; ch1 offers none). ch5: `factor(A inout n×n, p out n)`, **`resolve`**`(F in, p in, b in, x out)`. ch10 10.5: an `lu` on a tall block moving neighbours' rows (nothing earns it). Old programs' `solve(F, p, b, x, w)` means `lusolve` |
| `solve` (ch1 1.5) | `solve(A inout, b inout, x out)` | ch2, ch3 REFINE (re-factors per correction: +18% over par), ch6 6.5 |
| `backsolve` (ch1 1.1) | `backsolve(U in n×n upper, b, x out)` | ch4 R2 wants **tall U** m×n, b of length m, first n rows read (CURVE, ch8); ch6 supplies a sparse-charging copy; ch8's GMRES comment writes the loop by hand |
| `lowersolve` (ch1 1.2) | `lowersolve(L in lower, b, x out)` | ch10 wants b, x as **blocks** |
| `residual` (ch3 3.1) | `residual(A, x, b, r out)` | 3.2 REFINE |
| `norm` (ch12 12.4) | `norm(v) → s` | ch4, ch5, ch7, ch10. ch4: its rounding pushes MIRROR to 0.64 of tol; ch5: costs 2× `sqrt(w'*w)`, wants a matrix form |
| `givens` (ch4 4.7) | `givens(a, b; c out, s out)` | ch5 5.8: `c, s = givens(a, b)`, c·a + s·b = r, c·b − s·a = 0, **c = 1, s = 0 when b = 0**; ch8 |
| `mirror` (ch4 4.5) | `mirror(x, v out, alpha out, beta out)` | 4.6, ch5 5.7: wants **beta = 0 on a zero column** |
| `householderQR` (ch4 4.6) | `householderQR(A inout m×n, beta out, b inout m, v scratch)` | CURVE; ch8 GMRES comment calls it **`qr(W, t, b)`** |
| `hessenbergQR` (ch4 4.8) | `(H inout (k+1)×k, g inout k+1, beta, v scratch)`; last g entry = ±residual | hard-jobs/PORTING call it **`hessqr`**. **ch8 does not use it**: its `arnoldi` returns W = A·Q, not H, and GMRES does least squares on W with `householderQR` |
| `arnoldi` (ch8 8.1) | `m = arnoldi(b, Q, W, w)`, W = A·Q | 8.2 (`S = Q'·W`), 8.4, GMRES. hard-jobs expected H, (k+1)×k |
| `dominant` (ch5 5.1) | `dominant(A, v out, lam out, w, r scratch)`; start chosen inside | ch7: **must start from the caller's v** (`inout`), else unusable; ch8 stand-in `lam = dominant(A, v, w)` starts at (1, 0, …, 0), v scratch |
| `conjugateGradient` (ch6 6.6) | `(A, f, u inout, r, p, w)`, fixed goal | ch8 8.5: **`cg(f, u, goal, r, p, w)`**, stop when r'r ≤ goal (absolute), operator by name or N2 |
| `tridiagonal` | ch5 5.7 earns `tridiagonal(A inout, v, w, r, lam scratch)`: *reduces* A | ch8 8.8 wants a ch2 *solver* `tridiagonal(d inout, e, b inout, x out)`; ch2 offers `bandsolve(A, b, x)` (full matrix; "poor fit"). **Name clash** |
| `jacobi` | ch5 5.5: `c, s = jacobi(a, b, d)` (rotation) | ch6 6.1 also earns **`jacobi(A, f, u, r)`** (relaxation; ch6 suggests `quarterSteps`). **Name clash** |
| others | `excess(x)` (ch0 0.2) → ch5 5.5 per ch0; `rankone(A, u, v, w, d, B) → sigma` → 7.2; `recip` → 12.3; `gramSchmidt` → 4.3, CURVE; `lanczos(b, d, e, u, v, w)` → 8.4; `gcr(f, u, Q, W, h, r)` → 8.7; `steepestDescent` → 6.5/6.6 naive; `timesT` → 10.6; ch5 `qrstep`, `settle` should be earned | ch2 tiles (`bandsolve`, `arrowsolve`, `cholesky`…) and most ch5/ch12 tiles: no caller found |

## 4. Proposed changes to the job list

- **ch0:** main line DOT → TIMES only. Merge ADD into DOT by adding a mixed-size test (1.25, 2.5, 3.75, 100; not written).
  TIMES: offer the column loop too (ELIMINATE, RANK K, ch4 use the column view). LEDGER optional after DOT; SMALL
  DIFFERENCE optional before MIRROR / NO SHEAR.
- **ch1:** merge ZERO into SMALL PIVOT ("tiny corner" first, then ZERO's three named tests); add A = [[0.0001, 1],
  [−1, 1]], b = [1, 0] (only one random test catches a missing `abs`; merged 19/19). STANDING ORDER to the main line
  before REFINE (REFINE 1,930/7 with it vs 2,692/8). SCALE optional. Bureau stand-ins should be the slower programs
  (TRIANGLE 421, ELIMINATE 718, SMALL PIVOT 1,654).
- **ch2:** main line BAND, ARROW, HALF. Merge NO ROOTS into HALF (with N15 the natural program is LDLᵀ and passes
  both; HALF says "symmetric", later tests have negative diagonals, judged by `symCheck`), or keep HALF positive
  definite and NO ROOTS optional. INVERSE: drop or optional (near-duplicate of BAND).
- **ch3:** RESIDUE onto the main line before REFINE (else REFINE is handed the chapter's idea). SUSPECT optional,
  reworked to the search alone (~15 steps with N18), without the last check and the test that needs it.
- **ch4:** move CURVE after TRIANGLE BY MIRRORS. Main line SURVEY, SQUARE UP, MIRROR, TRIANGLE BY MIRRORS, CURVE, TURN,
  STAIRCASE (STAIRCASE only if ch8 calls it, which it now does not). NEARLY PARALLEL side job (a player who wrote
  modified GS in 4.2 passes it in one step). ROTATE merged into TURN (or dropped). MIRROR tolerance 0.005% → 0.007%,
  or a more accurate `norm`. STAIRCASE returns no Q (new checker).
- **ch5:** main line DOMINANT → NEAREST → NO SHEAR → SPECTRUM. QUOTIENT kept only with the added test "easy, n = 14"
  (else merge into DOMINANT). 5.8 limit lowered 40,000 → 30,000 (done); split 5.8 into a `settle` job (given `qrstep`:
  which shift?) and a short composition job. DOMINANT accepts a fixed 60 rounds (stopping is QUOTIENT's lesson).
- **ch6:** main line RELAX → DOWNHILL → CONJUGATE. Side: IN PLACE → OVERSHOOT; TWO DIRECTIONS reworked to the 14-step
  "best mix of two columns" form (limit 340,000 → 450,000); MIXED UNITS offers scratch for the 10-step tile form.
  IN PLACE: offer no spare column, or cut the limit to ~450,000 (Jacobi with the true diagonal passes at 620,495).
- **ch7:** RANK ONE → RANK K on the main line. If DOMINANT is on the main line, offer `dominant` (start from v) and make
  the 11-step version the reference; otherwise keep the hand version.
- **ch8:** main line SPAN → BEST IN SPAN → ONE-WAY FLOW; side THREE VECTORS → COPIES → MANY SHIFTS (optional). Move
  CLAIMED AND TRUE to ch6 after CONJUGATE (uses nothing of ch8). SHORT MEMORY: merge into 8.6 or optional. COPIES
  limit 900,000 → 1,100,000. ONE-WAY FLOW limit 3,000,000 → 5,000,000 to admit GMRES from tiles (recommended).
  8.5: a cap on `apply` calls would be a clearer rule than its touchy cycle cap. SPAN gains output W = A·Q.
- **ch10:** no main line. ROWS OR COLUMNS (reworked to y = Aᵀx) → TRANSPOSE → MATRIX PRODUCT → THE FRAME (optional).
  Remove EIGHT FORECASTS (`Y = A * X` passes). CHANNEL: drop, or move to ch4 without the traffic. Without N5: drop ch10.
- **ch12:** merge NEAR ONE into NO DIVIDER. Main line LENGTH only (keeps `/` and `sqrt`). Order NO DIVIDER, ROOT,
  GROWTH (allows `/`), TEN TO THE K, EVEN ERROR, TAKINGS, then ANGLE, TWO ROOTS optional; drop ANGLE first if fewer.
  EVEN ERROR reworked: the player writes the polynomial, cap 7 cycles per x. ANGLE's input is now signed sine
  coefficients. TWO ROOTS accepts the roots in either order.

## 5. Traps and interpreter bugs reported

- **A loop cuts every array that shares the dimension name** (ch1, ch2, ch6, ch10): a square X or M with dims `n, n`
  is cut both ways by a diagonal loop over A (`X.here` is an entry; `M.here = A.here / c.here` → "M.here is a number";
  `C.here = A * B.here` refused as 8 × 8 against 24 × 8). Workaround: own dimension name `['n', 'k']`. Players won't guess.
- `decksOf` caches tests by job id (`src/frames/jobs.js:42`): two trial jobs with one id share tests silently (ch4).
- `fromGame` crashes on a job without `limits` ("Cannot read properties of undefined (reading 'cyclesPerTest')") (ch2, ch3).
- `runSheet` parses every step on every pass (`lang.js:611`); table decks of up to 27,572 values were thinned (ch12).
- Every array is copied at every traced step: a traced IN PLACE would need gigabytes; untraced references take 1.4–4.2 s,
  mostly copying A into calls; needs copy-on-write or no copy of `in` arrays (ch6). 10.6 with its driver takes ~4 s.
- `repeat` silently stops at 1000 passes (`lang.js:604`), so a non-converging program ends quietly (see N10).
- Contract to settle in API.md: `in` arguments are copies, so `lowersolve(A, x, x)` works (ch1); a program may overwrite
  its own `in` array, `v /= s` passes LENGTH (ch12).
- Palettes and `forbid` are not enforced (ch1, ch12). `first(A.right)` faults at the last position (ch2). `mirror`
  divides by zero on a zero column (ch5 adds 1e-30). 8.5's "strips 1/10000, rivet" lands correct programs at 687,483–
  694,612 of 690,000 (ch8). `rotate` is a new id with no old job (saves, menus) (ch4).

## 6. My view (the merger's, not the chapters')

**Tier 1, adopt now** (small, mostly tested, cover most jobs):
1. **N1 as one rule:** a name first assigned in a program is a new array or number, shaped by its right-hand side; a
   tile's `scratch` parameters are left out of calls; both are private and vanish on return; free. **Unset until
   written; reading earlier is an error** (refuse ch4/ch6's zeros: DOT's lesson "leaving out `s = 0` faults" depends
   on it). No `new Q: n by k` yet: a matrix with a new dimension comes only as a declared scratch parameter. ~31 jobs.
2. **N3, one level of nesting** (loop in repeat, repeat in loop, loop in loop); `stop if` ends the innermost block;
   an inner loop over a dimension the outer one already cuts is an error. Unlocks 5.8, 6.2, 6.3, 12.9 (5.6 with N12).
3. **N9 column of row markers** (tested): the one representation of row order; makes 1.6 natural and lets 3.3 and
   5.3 call ch1's tile instead of natives.
4. **N11 `wide(…)`** (tested, one spec from two chapters): RESIDUE, REFINE, TWO ROOTS.
5. **N10 repeat until**: blank count, running out is an error; also removes the silent clamp.
6. **N15 half-stored update** (tested, a rule with no syntax): makes HALF's natural program legal.
That is three syntax items (temporaries, nesting, `wide`), one marker kind, one header option and one rule.

**Tier 2, once tier 1 lands:** N12 pairs (only main-line 5.6 needs it; nothing else says it); N7 formula arguments
(saves a step in 5 jobs once N1 exists); N17 `identity` in arithmetic (NEAREST's formula).

**Sparse vs operator (N4 vs N2) — decide once, before ch6/ch8 tiles freeze.** I recommend one mechanism, no operator
parameters: the judge supplies A as a matrix flagged either `sparse` (ch6: entries visible, zeros free, storing outside
the pattern an error) or `hidden` (ch8: only `A * column` allowed, each product counted as an `apply` call against the
per-test cap, calls inside tiles included). `conjugateGradient(A, f, u)` then runs on ch8's A unchanged, which is all
8.5 needed. Refuse N2: functions as values are a new kind of argument for 8.8's `A + s·I`, an optional job that can
keep its native. Note ch6's warning: with a visible sparse A in ch8, `A'` becomes available; `hidden` forbids it. Untested.

**Refuse or defer:**
- N6 conditional step: defer. No job needs it (ch0 and ch12 say so); 5.7's case is fixed by `mirror` returning beta = 0.
  Three incompatible syntaxes were proposed; if added later, choose one.
- Number + column (ch8 R4): refuse. Conflicts with N17: `A - mu` would quietly mean "every entry" where μI was meant.
- N16 `reach`: defer. No later chapter calls ch2's tiles, BAND passes with `first`, INVERSE is proposed for dropping,
  and it overlaps N13 (both change part widths; if both come, specify them together).
- N5 + N13 + N14 (ch10): defer with the chapter. A new cost model with a hidden evaluation order, no main line, no
  callers outside ch10. If built: N5, then N13; N14 only if THE FRAME stays.
- N18 `at`: defer (3-step workaround, both jobs optional); after N9 it can arrive as `at p.here`.
- N8 free-standing parts: defer (5.8 is being split, 8.8 optional, GMRES works with a fixed k).
- `[r, p]`, `.*`, dimensions as numbers, `firstnonzero`, `norm` of a matrix, multi-argument `max`/`min`: refuse; one
  job each, each with an acceptable native or workaround.

**Settle before any tile is frozen:** the clashes `jacobi` (5.5 vs 6.1) and `tridiagonal` (5.7 vs 8.8); `factor/resolve`
vs `lufactor/lusolve` (keep ch1's names, add `lusolvet` or drop 3.3's need); `qr` vs `householderQR`; whether ch8
returns H (then `hessenbergQR` has a caller) or W (then STAIRCASE leaves the main line); `dominant` starting from the
caller's v (ch7 needs it; ch5's DOMINANT then has to make the start the player's choice); `cg` with an absolute goal.
