# Track 10 · The drum

**Machine.** Mark II, which keeps 4 significant digits and charges the core costs: `+ − ×` 1
cycle, `/` 4, `sqrt` 8, with integer work and indexing free. In this track it also has a drum:
the memory cost model of §2, switched on for each job by the job field `store`.

**Entry.** Jobs 10.1–10.5 open after Chapter 1. Job 10.6 opens after Chapter 4.

**Features.** `vector`. `acc` is not offered.

**What the player can do at the end.** The player has learned by paying for it that on a
machine with a small fast store, the cost of a numerical program is set by how often each line
of data comes from the slow store, not by its arithmetic. For a single pass over the data, the
order of the loops decides that. When a table is used more than once, the work must be cut into
pieces that fit (a band, a strip or a panel) so that each line is used many times before it
leaves.

On the way the player builds three programs:
- a blocked matrix product;
- a blocked elimination with pivoting (★);
- an orthogonalisation whose cheap schedule is unstable until it is done twice.

The player also learns two facts about digits:
- Reordering work leaves the digits unchanged when every sum keeps its order.
- Regrouping work changes the digits but stays within the same error bound.

**Where the numbers come from.** Every number below comes from the pilot (§7), which ran on the
real engine with misses charged as they happen and the runaway ceiling of §2.5. The engine on
master still parses the old 1-based order code, so the pilot programs are written in it. The
design shows them in the new syntax of EXPANSION §3. The touch order of §2.3 is the engine's
present evaluation order, and the new syntax must keep it; the fixtures of §2.4 then carry over.

**The core and the ★ jobs.** Jobs 10.1–10.4 are the core ladder. For them every unblocked or
mis-blocked program tried fails its allowance by a clear margin. Jobs 10.5 and 10.6 are harder,
and their allowances do not force one method against every clever control. §4 states, for each,
what the allowance forces and what it does not (§4, 10.5 and 10.6, "What the allowance forces").

---

## 1. Summary of changes from the sketch

| Sketch | Here | Why |
|---|---|---|
| 1 ROWS OR COLUMNS | **10.1**, kept | The first idea: use a line while it is in the store. |
| 2 DOWN THE COLUMNS (Aᵀx by scatter) | **cut**; replaced by **10.2 TURN THE TABLE** (B = Aᵀ, out of place) | Scatter along the rows of A repeats 10.1's idea. It also duplicates 9.2 OTHER WAY (curriculum review §11). A transposition is the smallest problem where no loop order works, so a block is first forced here: every loop order costs 2.80× the allowance, and the alternating-direction loop 1.95×. |
| 3 PRODUCT OF TABLES and 4 TILES | merged as **10.4 PRODUCT OF TABLES**, n ≤ 24 | At n = 48, square tiles cannot be separated from bands of two rows (feasibility review 15; §7.7). At n ≤ 24 the forced idea is *reuse while it fits*. Strips, bands of ≥ 3 rows and squares all pass. Every unblocked loop order fails, the best of them (alternating direction) at 1.53×. |
| 5 EIGHT AT ONCE (★) | **10.3 EIGHT FORECASTS**, not ★, moved before the product | Curriculum review: this is the arithmetic-intensity lesson. It is also the rung that makes 10.4 reachable, since 10.4's idea is "call 10.3 on strips". Renamed so that the title names the task, not the method. |
| 6 ELIMINATE, ON THE DRUM | **cut**; it becomes 10.5's naive program | When rows are stored as lines, the usual right-looking elimination (the one 1.6 teaches) is already the best unblocked order. The left-looking column form (Crout) costs 12.95× the allowance, which is 10.1's lesson again. Up-looking by rows cannot pivot by rows. No unblocked variant beats right-looking by enough to make a lesson. |
| 7 ★ PANELS | **★10.5 THE FRAME**, kept | Accuracy claim corrected (feasibility review 17). The contract is backward error. Delayed updates applied in the same order give the same digits; regrouped updates do not. Renamed so that the title names the task. |
| 8 ★ ONE SWEEP | **10.6 CHANNEL BY CHANNEL**, not ★, **S**, after Chapter 4 | Curriculum review: CGS2 against MGS. Q is stored by rows and is read-only to the routine, so each modified projection walks Q again. Classical once is cheap and loses orthogonality. Classical twice is cheap and keeps it. |

**Constants.** The sketch (EXPANSION §4.5) left the constants open. The curriculum review
suggested 4 blocks and 20 cycles, after Atlas. The pilot chose **32 lines of 8 numbers, 100
cycles a miss, and at most 16 names per routine**:
- With 4 lines, no block fits beside the line being worked on, so nothing separates. Review 15
  found this too.
- With a 20-cycle miss, the arithmetic hides the drum (§7.8).
- Without a register limit, a routine can hold whole rows in named numbers and get round both
  10.5 and 10.6 (review round 1, §11).

Atlas (1962) itself kept 32 blocks in core, so the review's model is kept and only its scale
changes.

---

## 2. The cost model (for the engine agent; implement exactly this)

### 2.1 Constants and layout

`job.store = { lines: 32, words: 8, miss: 100 }` and `job.limits.registers = 16`. Both are
opt-in: a job without them keeps every count unchanged.

- **Which arrays.** Every array of job memory is on the drum. That is `job.memory`, or the union
  of the routines' parameters when `memory` is absent. It covers real and integer arrays, in
  every mode: `in`, `out`, `inout` and `scratch`.
- **Names.** Scalars live in registers: named numbers, loop counters, scalar parameters and the
  dimension names. Using them costs nothing; their number per routine is limited (§2.6).
- **Vectors.** A vector of length n occupies ⌈n/8⌉ lines. Its cell t lies in local line ⌊t/8⌋.
- **Matrices.** A matrix of r rows and c columns stores its rows in order, and **every row
  starts a new line**. A row occupies ⌈c/8⌉ lines; a row of 21 numbers fills 3, and the last of
  them is part empty. Cell (i, j) lies in local line i·⌈c/8⌉ + ⌊j/8⌋.
- **Masked matrices** (a stored triangle) keep all r × c slots. Their masked cells take up
  space and are never touched (fixture F16c).
- **Identity.** A line is identified by the pair (array, local line). For display only, each
  array gets a base line number in declaration order, starting at 0; the line's number is the
  base plus the local line. Costs never depend on the base, because the store is fully
  associative.
- **Views.** A slice or sub-matrix passed to a routine, such as
  `eight(A, B[:, j0:j1], C[:, j0:j1], w)`, is a view of the caller's array. Its touches are
  touches of the underlying cells, so they fall in the caller's lines (F12).

This layout amends EXPANSION §4.5, which says "a line is `words` consecutive cells". The
amendment is that each array and each row starts a fresh line. §8 lists the amendment.

### 2.2 The store

- **Size and replacement.** The store holds at most 32 lines. It is fully associative, and the
  least recently used line goes out. Every touch, hit or miss, makes its line the most recent.
  A miss that finds the store full first sends the least recent line back to the drum.
- **Touches and misses.** Every read and every write of a cell is a touch. A touch of a line not
  in the store is a **miss**. A miss brings the line in and adds 100 to the run's cycles **at
  once**, inside the statement.
- **Writes fetch too.** Writing one number of an absent line fetches the whole line (F3).
- **Free events.** Hits cost nothing. Sending a line back costs nothing: there is no dirty bit
  and no write-back cost.
- **Misses are cycles.** Misses count in `cycles`, so they count in TIME and in the deck's
  allowance (§2.5). They do not add steps.
- **Start of a deck.** The store is empty. It persists for the whole deck, across every routine
  call, library call and driver call within the deck.
- **Input loading** at the start of a deck writes the drum directly and touches nothing.
- **Driver loads.** `ctx.load(name, values)` between calls puts the values on the drum and
  removes every line of that array from the store, free, because the fast copy would be stale.
  The recency order of the other lines is unchanged (F14).
- **Natives** neither touch nor evict, and they cost their stated cycles. Accounting is
  suspended while a native's cost is computed and while it runs, including its handles' `get`,
  `shadow` and `set` (platform review 5 found three reads of one input there). This track has no
  natives. A future job that combines `store` with natives that read arrays must state its own
  rule.
- **Never touched.** Inspection, checking, drivers' `ctx.read`, and the length and shape of an
  array (`len(v)`, dimensions) never touch the store. Building a view touches only the array
  elements its bounds read (F11).
- **The immediate line.** During an immediate-line statement the store is suspended: its
  resident lines, their recency order, the misses and the per-array and per-call counters are
  saved before the statement and restored after it, on success and on failure. A successful
  immediate-line edit of memory is kept, as today; it does not warm the store. This follows
  platform review 11: machine data as today, store and counters restored, nothing else is new
  state in this track.
- **Tracing.** Accounting does not depend on tracing. Run, Fast, Verify and Step give identical
  misses and cycles. Tracing only adds the per-touch record that Step mode's flashes use (§6).

### 2.3 Touch order and where faults happen

This is the engine's present evaluation order, measured by the fixtures of §2.4. Under LRU the
order of touches within a statement matters, so it is part of the model.

0. **Addresses and views.** A matrix element address `A[i, j]` evaluates i, then j (touching any
   array reads in them), and is checked whole afterwards: `L[9, p[0]]` reads p[0], then faults
   (F17d). A row or column slice `A[i, a:b]` checks the fixed index i first, then evaluates and
   checks the slice bounds: `L[9, p[0]:3]` faults before reading p[0] (F17e). A slice of an array
   whose **parameter** is declared masked (a triangle) is checked against the mask when it is
   formed, before any of its cells is read or written (F17a, F17b). A parameter declared without a
   mask that reaches a masked array finds masked cells only cell by cell, as below (F16a, F16b,
   F17c).
1. **Element assignment** `x[i] = e` or `x[i] op= e`:
   1. Evaluate the target's index expressions. Array reads inside them touch, left to right.
   2. **Check the target address.** An address out of range, or a masked cell, faults here,
      before `e` is read (F15a).
   3. Evaluate `e`, left to right.
   4. For a compound operator only, read the old `x[i]`.
   5. Write `x[i]`.
2. **Scalar expressions** evaluate the left operand before the right. An array element read is
   checked and then touched when it is evaluated; a read that faults touches nothing, and the
   reads before it in the statement have happened (F15b). Reads in `if` and `while` conditions,
   in `range(…)` arguments (once, when the loop starts), in call arguments and in `return` touch
   in the same way. `and` and `or` short-circuit, and a skipped operand touches nothing (F10).
   `len(v)`, dimensions and every expression temporary are free. An arithmetic fault, such as a
   division by zero, happens after the reads that feed it, and nothing is written (F15e).
3. **Vector statement** `y[a:b] = e` or `y[a:b] op= e`:
   1. Evaluate the target's bounds. Array reads in them touch. A slice out of range faults here.
   2. Evaluate `e`. Every slice in `e` is bounds-checked when it is formed, before any of its
      cells is read; a slice out of range faults with nothing of it read, while operands to its
      left have been read (F15c, F18d). A vector operand is
      then read whole, element by element in ascending order, before the next operand. A scalar
      operand is read once, at its place in the left-to-right order (F6, F15d). Each element read
      is checked as it is made: reading a masked cell faults after the earlier elements have been
      read (F16a). A scalar right-hand side (`y[:] = s`) is evaluated once and broadcast (F3).
   3. **Check the lengths.** If the right-hand side's length differs from the target's, the
      statement faults here: the right-hand side has been read, the target has not (F18a).
   4. For a compound operator only, read the old target values in ascending order (F2). Each is
      checked as it is read, so a masked cell faults after the earlier old values were read
      (F17c).
   5. **Check every target cell**, then write them in ascending order. A masked target cell
      faults after the whole right-hand side has been read and before anything is written
      (F16b).

   Because the right-hand side is read whole before any write, an overlapping alias
   (`v[1:] = v[:-1]`) behaves as if it went through a temporary, and the temporary is free (F9).
4. **`dot(u, v)`** reads all of u in ascending order, then all of v (F7). Unequal lengths fault
   after both have been read (F18c).
5. **Swap.** For elements, `a, b = b, a` evaluates both addresses, reads a, reads b, writes a,
   then writes b (F8a). For slices it evaluates both views' bounds and checks their lengths
   (unequal lengths fault with nothing read, F18b), then reads all of a, reads all of b, writes
   all of a, then writes all of b (F8b). This is the machine's snapshot semantics, which differs
   from NumPy's aliasing slices (platform review 15).
6. **Calls.** Building a view argument evaluates its bounds (touching any elements they read)
   and reads none of its cells (F11). A scalar argument touches whatever it reads. Touches made
   inside a callee, including a library routine, are touches of the caller's arrays (F12).
7. **Faults.** Touches made before a fault, in the faulting statement too, have happened. Their
   misses stay counted, and the view shows the store as it was at the fault. A fault inside a
   statement takes precedence over the cycle ceiling, which is checked only after a statement
   completes (§2.5).

### 2.4 Fixtures (the engine's acceptance tests for this model)

Every fixture starts with an empty store, W = 8, S = 32, M = 100, and arrays laid out as §2.1.
"r" is a read and "w" a write; a capital **M** marks a miss. Cells are 0-based. These are the
measured results of `fixtures.mjs` (§7) on the real engine; `fixtures.txt` holds the full
ordered lists with line ids and call records. The engine agent should turn each into a test that
checks the ordered touches (array, cell, line, read or write, hit or miss) and the miss count,
in both traced and untraced runs. Untraced runs keep no per-touch record (§8.3), so the engine
needs a **test-only ordered-event sink**, a hook that receives every touch event whatever the
tracing mode; tests attach it, the UI never does.

| # | Setting | Statement | Ordered touches | Misses |
|---|---|---|---|---|
| F1 | A is 2 × 9 | `s = A[0, 8] + A[1, 0]` | A[0,8] r M · A[1,0] r M (different lines: row 0's second, row 1's first) | 2 |
| F2 | A 2 × 9, c has 9 | `c[:] += A[0, :]` | A[0,0] r M, A[0,1..7] r · A[0,8] r M · c[0] r M, c[1..7] r · c[8] r M · c[0..8] w (all hits) | 4 |
| F3 | A 2 × 9, c has 9 | `c[:] = A[0, 0]` | A[0,0] r M · c[0] w M, c[1..7] w · c[8] w M | 3 |
| F4 | c has 320 (40 lines) | `c[:] += 1` | 320 reads (40 misses), then 320 writes (40 misses: each line has left by then) | 80 |
| F5a | p = [1, 0, 2] | `x[p[0]] = y[0] + z[0]` | p[0] r M · y[0] r M · z[0] r M · x[1] w M | 4 |
| F5b | the same | `x[p[0]] += y[0]` | p[0] r M · y[0] r M · x[1] r M · x[1] w | 3 |
| F6 | n = 3 | `y[:] = A[0, 0] * x[:] + z[:]` | A[0,0] r M · x[0..2] r (M at x[0]) · z[0..2] r (M at z[0]) · y[0..2] w (M at y[0]) | 4 |
| F7 | n = 3 | `s = dot(u, v)` | u[0..2] r (M at u[0]) · v[0..2] r (M at v[0]) | 2 |
| F8a | n = 3 | `x[0], x[2] = x[2], x[0]` | x[0] r M · x[2] r · x[0] w · x[2] w | 1 |
| F8b | A is 3 × 3 | `A[0, :], A[2, :] = A[2, :], A[0, :]` | A[0,0..2] r (M) · A[2,0..2] r (M) · A[0,0..2] w · A[2,0..2] w | 2 |
| F9 | n = 3 | `v[1:] = v[:n-1]` | v[0] r M · v[1] r · v[1] w · v[2] w | 1 |
| F10 | n = 3, i = 3 | `if i < n and x[i] > 0: s = 1` | nothing | 0 |
| F11 | B 3 × 3, perm = [1, 0, 2]; g touches nothing | `g(B[:, perm[0]:3])` | perm[0] r M | 1 |
| F12 | B 3 × 3; g(X) does `s = X[0, 0]` | `g(B[:, 1:3])` | B[0,1] r M | 1 |
| F13 | A 40 × 8 | two walks down column 0 | 80 reads, every one a miss: the walk evicts its own first lines | 80 |
| F14 | x, y have 3; f does `s = x[0] + y[0]` | driver: call f; `ctx.load('x', …)`; call f | x[0] r M · y[0] r M · x[0] r M · y[0] r. Two completed call records: {x 1, y 1} and {x 1} | 3 |
| F15a | x, y have 3 | `x[3] = y[0]` | nothing; faults on the target address | 0 |
| F15b | x, y have 3 | `x[0] = y[3]` | nothing; faults on the read | 0 |
| F15c | x, y have 3 | `x[:] = y[0:4]` | nothing; faults on the slice | 0 |
| F15d | y = [1, 0, 3] | `x[:] = y[:] / y[1]` | y[0..2] r (M at y[0]) · y[1] r · fault (division by zero), nothing written | 1 |
| F15e | y = [1, 2, 3] | `x[0] = y[0] / (y[1] - y[1])` | y[0] r M · y[1] r · y[1] r · fault, nothing written | 1 |
| F16a | L a stored lower triangle (3 × 3), reached through an unmasked parameter | `y[:] = L[0, :]` | L[0,0] r M · fault at L[0,1] | 1 |
| F16b | the same | `L[0, :] = y[:]` | y[0..2] r (M at y[0]) · fault at L[0,1], nothing written | 1 |
| F16c | the same | `s = L[2, 0]` | L[2,0] r M, in local line **2** of L (assert the line id): the masked slots of rows 0 and 1 still take a line each | 1 |
| F17a | L as F16, but the routine's parameter is declared lower-triangular | `y[:] = L[0, :]` | nothing; the slice is rejected against the parameter's mask when formed | 0 |
| F17b | the same | `L[0, :] = y[:]` | nothing; rejected when formed, before y is read | 0 |
| F17c | L as F16, unmasked parameter | `L[0, :] += y[:]` | y[0..2] r (M at y[0]) · L[0,0] r M (old value) · fault at L[0,1], nothing written | 2 |
| F17d | L as F16, p = [0, 1, 2] | `s = L[9, p[0]]` | p[0] r M · fault (row 9) | 1 |
| F17e | the same | `y[:] = L[9, p[0]:3]` | nothing; the row is rejected before the slice bound is read | 0 |
| F18a | x, y have 3 | `x[:2] += y[:3]` | y[0..2] r (M at y[0]) · fault (lengths), x not read | 1 |
| F18b | the same | `x[:2], y[:3] = y[:3], x[:2]` | nothing; fault (lengths) | 0 |
| F18c | the same | `s = dot(x[:2], y[:3])` | x[0..1] r (M) · y[0..2] r (M) · fault (lengths) | 2 |
| F18d | the same | `x[:] = y[:] + x[0:4]` | y[0..2] r (M at y[0]) · fault on the second slice | 1 |
| F19 | v has 264 (33 lines) | read v[8i] for i = 0 … 31, then v[0], v[256], v[0], v[8] | 32 misses (lines 0–31) · v[0] hit · v[256] M, evicting line **1** (line 0 was just used) · v[0] hit · v[8] M. FIFO would give 35, evicting line 0. Assert the evicted line and the final recency order. | 34 |

**Further engine tests, mandatory, but not demonstrated by the pilot** (its harness traces
every run, does not suspend natives and does not run the immediate line; a native whose cost
and body read an array, followed by one caller read, costs 307 there against the specified
107, in a review probe):
- an immediate-line statement that reads and writes arrays leaves misses, cycles and the store
  (resident lines and their order) unchanged, both when it succeeds and when it faults;
- a native that reads arrays touches nothing, and its `cost(io)` touches nothing;
- Run, Fast, Verify and Step give equal misses on every fixture;
- per-call counters (§8.3): F14's two records; a library call made inside a routine counts in
  that routine's call; a call stopped by a fault is recorded with `completed: false`.

**Reference code** (the pilot's, in `harness.mjs`):

```js
// layout, at deck start, for each array of job memory in declaration order:
//   base = running line count; perRow = matrix ? ceil(cols / W) : 0
//   running += matrix ? rows * perRow : ceil(size / W)
touch(buf, k) {                       // k = cell index in the underlying row-major buffer
  const L = this.layout.get(buf.name);
  const line = buf.kind === 'matrix'
    ? L.base + Math.floor(k / buf.cols) * L.perRow + Math.floor((k % buf.cols) / W)
    : L.base + Math.floor(k / W);
  if (this.lines.has(line)) { this.lines.delete(line); this.lines.set(line, true); return false; } // hit
  this.misses++; this.byArray[buf.name] = (this.byArray[buf.name] || 0) + 1;
  this.fetches[line]++;               // cumulative this deck, for the heat overlay
  this.lines.set(line, true);         // Map insertion order = recency order
  if (this.lines.size > S) this.lines.delete(this.lines.keys().next().value);
  return true;                        // the caller adds M to vm.cycles at once
}
evictArray(name) { /* delete every line of that array from this.lines; nothing else changes */ }
```

**Where it is called.** In the pilot it is driven from `VM.prototype.noteRead` and `noteWrite`,
which add M to `vm.cycles` on a miss. Those are called from `VM.read`, `VM.store` and the inline
`'index'` readers of `Compiler.sx`. Together these cover every array access, including
`readVec`, `writeVec`, `dot` and swaps. The real implementation must call it from the same
sites, for every job with `store`, unconditionally (not only under `if (this.tracing)`), and
never inside a native (§2.2). The pilot wraps `DeckRun.loadValue` to call `evictArray`.

### 2.5 Allowance and runaway ceiling

The drum lessons need the bill to be seen, so a program over budget **runs on**. Each deck has
an **allowance**, its TIME budget, given on the card as a formula. The run's hard cycle cap is
**5 × the allowance**, which catches runaways.

- **Schema.** `job.allowance(dims) → cycles`; a deck may override it with `test.allowance`. For
  a job with an allowance, the engine sets the deck's `cycleCap` to 5 × the allowance unless the
  deck sets `cycleCap` itself.
- **The ceiling.** As today, the cap is checked after each statement completes, so a run stops
  with `cycle-cap` after the first statement that takes it past 5 × the allowance. It overshoots
  by at most one statement's cycles. A fault raised inside that statement (an index, shape or
  arithmetic fault) is reported instead of `cycle-cap`. In the pilot only three far-off controls reach it (10.3 by
  columns of A, 10.4 jki, 10.5 Crout); their "×" figures below are marked *uncapped*, measured
  with the ceiling removed for research only.
- **The verdict.** After the deck finishes, the check runs as usual and gives its ERROR. Then the
  deck result gains `allowance` and `overAllowance = cycles > allowance`, and
  `ok = checkOk && !overAllowance && !fault`. The message says
  "TIME *t* is over this deck's allowance of *a* cycles" and keeps the check's ERROR, so a
  program can fail on time and accuracy at once (10.6's naive program does).
- **Counting.** Under JOB-AUTHORING §3.1, a deck fails when it faults or has ERROR ≥ 3.
  Over-allowance counts as a fault for `solutions` and `failsOn`. The 70 % rule applies to the
  allowance.
- **Suite tests.** The curriculum suite's headroom assertions read `cycleCap` today. For jobs
  with an allowance they must read the allowance instead; otherwise they would test against
  five times the budget.
- **Without the platform field.** A job's `check` can enforce the allowance from `info.cycles`
  (`runner.js`, `checkNow`) by returning `{ ok: false, quantity, tolerance, label, message }`.
  `normalizeCheck` then keeps ERROR = quantity / tolerance and fails the deck. Returning
  `{ ok: false, message }` without the quantity would give ERROR ∞, which loses the accuracy
  figure. The job sets `test.cycleCap` to 5 × the allowance itself.

### 2.6 Registers: at most 16 names per routine

`limits.registers: 16`. The count is the size of the routine's scalar symbol table as the
compiler builds it (`varSlot` in `vm.js`):
- its scalar parameters, of any mode;
- every dimension name the job makes available to the routine (n, m, k), whether or not the
  routine uses it or its parameters' shapes mention it;
- every name it assigns, loop counters included.

Built-in functions, array names and expression temporaries are not names. Each routine counts
on its own, a library routine included. A routine over the limit does not compile, and the
message lists its names. The card states the rule (§2.8).

**Why the limit.** Unlimited registers broke two jobs in review. Holding the pivot row and two
trailing rows in about 96 names passed 10.5 without panels. Holding v in 64 names passed 10.6
with modified Gram–Schmidt twice. Both programs reuse data, but neither has the job's idea.

**What the limit costs.** The intended programs use 3–6 names. Every register program that
blocks by a line still compiles:
- eight sums per group of eight columns in 10.1 (12 names);
- eight numbers down a column in 10.2 (13 names).

The 1 × 8, 2 × 8, 4 × 8 and 8 × 8 register blocks of 10.4 (24, 33, 51 and 87 names) do not
compile. The 4 × 8 block was a sound alternative, and the accepted-panel note can mention
register blocking. Real machines have 16–32 registers, so the limit also transfers.

**Fixtures that should not compile.** The curriculum suite requires every program in
`solutions` to compile, so expected compile failures go in a separate list,
`job.rejects: [{ label, src, reason: 'registers' | 'read-only' }]`, which the suite checks for
the stated compile error.

### 2.7 What transfers, and what does not

**Transfers:**
- A line of 8 numbers is a 64-byte cache line of doubles.
- The store fetches whole lines and allocates on write, as most data caches do.
- A miss costs about a hundred arithmetic operations, as a trip to main memory does.
- These lessons carry over: row order, the eight-fold gain from walking along a line, blocking
  so that reused data fits, the failure of a block that is too big, the limited register file,
  and the reasons blocked factorisations and CGS2 exist.
- The alternating-direction trick (snake) that keeps the last lines of a pass works on real
  caches too. It saves at most one store's worth per pass, which the decks are sized to make
  small.

**Simplified, and the accepted-panel notes say so:**
- Real caches are set-associative with approximate LRU, so power-of-two strides can collide;
  that is not modelled.
- Dirty lines cost bandwidth when they leave.
- Hardware prefetches sequential lines and overlaps misses.
- Real machines have several levels of cache.
- Real arrays are not padded to whole lines per row. Padding the leading dimension is a real
  practice, though, and here it keeps "a row is ⌈n/8⌉ lines" exact and odd sizes honest (§7.9).

### 2.8 The card paragraph (the same on every card of the track, as a rule)

> **The drum.** Your arrays live on the drum. The machine works only on numbers in its fast
> store, which holds **32 lines of 8 numbers**. Each list, and each row of a table, starts a new
> line (a row of 21 numbers fills 3 lines). Reading or writing a number whose line is not in the
> store first fetches that line from the drum: **100 cycles**. When the store is full, the line
> that has gone longest without use goes back to the drum, free. Named numbers, counters and
> sizes are not on the drum, but a routine may use at most **16 names**. The store is empty when
> each deck starts. A deck that goes over its allowance runs on, until about five times the
> allowance, so that you can see the bill, and then fails.

### 2.9 The manual paragraph (`timing` section)

> **The drum (Track 10).** On jobs with the drum, arrays are kept on a magnetic drum, and the
> machine computes only from its fast store of 32 lines. Each line holds 8 consecutive numbers of
> a list or of one row of a table, and each row starts a fresh line. Any read or write of a number
> whose line is absent costs 100 cycles to fetch the whole line. The store then gives up the line
> that has waited longest since it was last used. Hits, named numbers, counters and integer work
> are free, as before. A routine has 16 registers for its names, sizes and counters. The store
> starts empty on every deck, and the immediate line does not change it. Its view shows which
> lines are in the store, which is about to leave, and how often each line of each array has been
> fetched.

---

## 3. The ladder

**Branches (rule 3).**
- **A, spatial:** jobs 10.1–10.2.
- **B, reuse:** jobs 10.3 → 10.4 → ★10.5.
- **C, the stability thread:** job 10.6, entered after Chapter 4.

Within A and B, each **canonical** accepted solution, run on the next job, fails for the reason
the next job teaches. Some accepted alternatives already carry the next idea and pass the next
job (10.1's eight sums per group extend to a transposition at 62 %; 10.3's four columns at a
time give a passing product at 89 %); a player who finds the next idea early is not a defect.
10.1's row order is 10.2's naive program, and 10.3's program over all the columns is
10.4's naive program. 10.5's naive program is the usual right-looking elimination, the 1.6
method written to 10.5's contract (§4, 10.5). The step from 10.2 to 10.3 is an honest branch
boundary: it goes from using a line spatially to reusing data too large to keep.

Every failure in the table runs to the end, within the ceiling (§2.5). The numbers are those the
screen shows.

| Job | Asked | Naive program | Fails on, and how it shows | Player's sentence | Idea | Exports | S | Views |
|---|---|---|---|---|---|---|---|---|
| 10.1 ROWS OR COLUMNS | column totals of an m × n ledger | down each column | *long ledger* (64 × 16): 105,024 cycles against an allowance of 21,524 (4.88×). A's 128 lines are fetched 1,024 times, 8 each. | "Each walk down a column fetches a line for one number and loses it before the walk for the next column comes back." | add the ledger in a row at a time | none | no | store |
| 10.2 TURN THE TABLE | B = A turned, rows ↔ columns | along the rows of A (10.1's order) | *square, 64*: 460,800 against 164,840 (2.80×). B's 512 lines are fetched 4,096 times. The other loop order shows the same on A. | "Whichever way I go, one table is written or read down its columns. I must take a few rows at a time, so that the line I am filling stays until all 8 of its numbers have come." | bands of 8 rows (or 8 × 8 squares); a band of 32 is too big | none | no | store |
| 10.3 EIGHT FORECASTS | Y = A·X for up to 8 columns X | one product per column of X | *full size, 24*: 88,416 against 34,216 (2.58×). A's 72 lines are fetched 576 times, 8 each. On *one column, 24* the same program costs what the row-by-row one does. | "A comes through the store once for every column, but each number of A is wanted by all eight columns. Take them together." | a row of A against all columns at once | `eight` | no | store |
| 10.4 PRODUCT OF TABLES | C = A·B, n ≤ 24 | 10.3's program on all n columns (ikj) | *full size, 24*: 214,848 against 104,248 (2.06×). B's 72 lines are fetched 1,728 times, 24 each. | "With 24 columns, all of B no longer fits beside a row of A, so B comes through for every row of A. With eight columns, X fitted." | strips of 8 columns: call `eight` on each | none | no | store |
| ★10.5 THE FRAME | PA = LU in place, with row exchanges, n ≤ 32 | right-looking elimination, one step at a time | *full size, 32*: 212,212 against 126,168 (1.68×). The remaining rows of A are fetched again at every step: 1,850 fetches of 128 lines. | "Every step drags all the remaining rows through the store. Let eight steps wait, then bring each row in once and apply all eight." | panels of 8 columns; update the rest row by row | none | no (digits identical; §5) | store, drift |
| 10.6 CHANNEL BY CHANNEL | add column j to an orthonormal basis, kept by rows, and give R's column | Chapter 4's modified Gram–Schmidt, column by column | Every 128 × 16 deck: 3,544,920 against 2,384,872 (1.49×). On *nearly parallel* also ERROR 22.1. The last call fetches Q's 256 lines 3,840 times. | "Each projection waits for the one before and walks down a column of Q, twice. One walk along the rows passes every earlier column at once, but done once it loses the right angles; done twice it keeps them." | classical Gram–Schmidt twice, by rows | none | **S** | store, heat (QᵀQ − I) |

---

## 4. The jobs

**Card conventions** are those of the core: `ret`, `given` (the family), `accept`, the drum
paragraph (§2.8), and the TIME allowance as a formula per deck. All indices are 0-based.

**Fiction.** A 1958 bureau whose Mark II has just been given a drum. Tables that once came in by
tape now sit on the drum, and the fast store is small.

**Solutions.** Each job's `solutions` holds every program named under "half-repairs",
"controls" and "passing alternatives", with `expect` and `failsOn` set as measured in §7.
Programs that must not compile go in `rejects` (§2.6). Programs marked *borderline* sit within
10 % of the allowance. Give them their measured outcome on the shipped decks, or leave them out
of `solutions`; the design claims nothing for them.

**Decks.** The numbers below come from the pilot's decks. The chapter agent will draw new random
decks, so it must re-run the calibration (§7) on the shipped ones. The margins quoted leave room
for that.

**Zero scale.** Where acceptance is relative to the size of the terms, an entry whose terms are
all zero must come out exactly 0; the check counts such entries separately and fails the deck
with "*k* entries whose terms are all zero are not 0". Each of 10.1, 10.3 and 10.4 has a deck
that exercises this.

### 10.1 ROWS OR COLUMNS

*From the County Treasurer's office: "The ledger has a column for each account and a line for each
day. We want each account's total."*

- **Routine** `totals(A, c)`. A is m × n (`in`); c has n numbers (`out`). It returns
  c[j] = Σᵢ A[i, j].
- **Family:** 1 ≤ m ≤ 64 and 1 ≤ n ≤ 24. Entries have at most two decimals and |a| < 100. Random
  decks are drawn uniformly.
- **Accept:** for every j with Σᵢ |A[i, j]| > 0, |c[j] − Σᵢ A[i, j]| ≤ 0.04 · Σᵢ |A[i, j]|; for
  every j whose column is all zero, c[j] = 0 exactly.
  - Any order of plain addition meets this for every member of the family: the bound for 63
    additions at 4 digits is γ₆₃ ≈ 63 × 0.0005 / (1 − 63 × 0.0005) < 0.033.
  - Logic errors are caught by the hand decks. For example, a missing row is 33 % off on *three
    weeks*.
- **TIME allowance per deck:** m·n + 150 × (lines of A and c) + 1,000. Here A has m·⌈n/8⌉ lines
  and c has ⌈n/8⌉, so each line may come from the drum about 1.5 times.
- **Memory:** A and c. No scratch, since none is needed and the drum, not storage, is the
  constraint.
- **Decks:**

  | Deck | Size | Purpose |
  |---|---|---|
  | *three weeks* | 3 × 4 | hand-made; exact totals shown |
  | *one account* | 6 × 1 | |
  | *old numbers in c* | | c starts at 99; catches adding into c without clearing it |
  | *a closed account* | 4 × 3 | the middle column is all zero, and c starts at 99 |
  | *short ledger* | 8 × 24 | 27 lines, so everything fits and the naive program **passes**, at 55 %. The contrast with the next deck is the first clue that size matters. |
  | *long ledger* | 64 × 16 | the teaching deck |
  | *long, odd width* | 61 × 13 | a row is 2 lines, the second part empty |
  | three random | m 40–64, n 9–24 | |

- **Intended:**

  ```python
  def totals(A, c):          # A is m by n
      c[:] = 0
      for i in range(m):
          c[:] += A[i, :]
  ```

  On *long ledger* it costs 14,024, with 130 misses (A 128, c 2), which is 65 %. Its worst deck
  is at 66 %.
- **Naive** (down each column, `s += A[i, j]`): 105,024 on *long ledger*, 4.88×.
- **Half-repairs:**

  | Program | Result |
  |---|---|
  | snake (down one column, up the next) | 2.86× on *long ledger* |
  | two columns per walk | 2.46× |
  | two columns per walk, snake | 1.60× |
  | four named sums per group of four columns | 1.26× on *long ledger* (two walks share each line) |

- **Passing alternatives:**
  - the same row order as a scalar loop (66 %);
  - eight named sums per group of eight columns, with the last group as a vector (66 %, 12
    names): blocking by line, in registers;
  - four named sums per group of four, snake, with the leftover columns alternating too
    (*borderline*, 97 % on *long ledger*, 10 names; found in review). It shares each line
    between two walks and keeps the last lines of each walk, which is a real use of the line.
- **Memos:**
  1. "On the long ledger the store view counts 1,024 fetches of A's 128 lines: every line came
     from the drum 8 times. On the short ledger A fitted, and each line came once."
  2. "A line arrives whole, 8 numbers, but a walk down a column uses one of them and goes on to
     the next row. By the time the walk for the next column comes back, 63 other lines have
     pushed it out."
  3. (method) "Add the ledger into the totals a whole row at a time, so that all the numbers of
     each line are used while it is in the store."
- **Accepted-panel note:** row order and column order. C, and NumPy's default (C order), store a
  table by rows. Fortran, and NumPy's `order='F'`, store it by columns. Loop along the order the
  table is stored in.

### 10.2 TURN THE TABLE

*From the Census office: "The returns are tabled by district and year. The Ministry wants the same
table by year and district."*

- **Routine** `crosscopy(A, B, w)`. A is m × n (`in`); B is n × m (`out`); w has m numbers
  (`scratch`). It returns B[j, i] = A[i, j]. (The name avoids the core routine `turn`, 4.7.)
- **Family:** 1 ≤ m, n ≤ 64, any numbers. There is no arithmetic.
- **Accept:** every entry of B equals the entry of A exactly, since copying does not round. Any
  difference fails the deck, and the message gives the count.
- **TIME allowance per deck:** 160 × (lines of A and B) + 1,000.
- **Decks:**

  | Deck | Purpose |
  |---|---|
  | *two by three* | |
  | *one row* (1 × 7) | |
  | *one column* (9 × 1) | |
  | *old numbers in B* | |
  | *square, 64* | the teaching deck |
  | *wide, 56 by 64* | |
  | *tall, 64 by 56* | |
  | *odd sizes, 59 by 61* | catches programs that assume multiples of 8, by an index fault |
  | two random (50–64 each way) | |

- **Intended** (a band of 8 rows; 8 × 8 squares cost the same):

  ```python
  def crosscopy(A, B, w):    # A is m by n, B is n by m
      for i0 in range(0, m, 8):
          i1 = min(i0 + 8, m)
          for j in range(n):
              B[j, i0:i1] = A[i0:i1, j]
  ```

  On *square, 64* it costs 102,400, with 1,024 misses (each line once), which is 62 %. Its worst
  deck is at 62 %.
- **Naive** (10.1's lesson, along the rows of A: `B[j, i] = A[i, j]`): 460,800, 2.80×.
  - Along the rows of B is the mirror image (2.80×).
  - So is the vector unit, row to column, `B[:, i] = A[i, :]` (2.80×).
- **Controls and half-repairs:**

  | Program | Result |
  |---|---|
  | along the rows of A, alternating direction (snake) | 320,800, 1.95×. On each turn about 25 of B's 64 lines survive (the store also holds A's lines): the destination misses per source row run 64, 39, 39, … |
  | squares of 32 | 2.80× on *square, 64*: filling a 32 × 32 square needs 32 lines of B at once, the whole store, and the lines of A arrive on top of them, so B's lines leave before they are full |
  | copy a column of A into w, then write a row of B | 3.11× |

- **Passing alternatives:**
  - bands or squares of 4 (93 %);
  - bands or squares of 8 or 16 (62 %);
  - eight named numbers down a column (86 %, 13 names).
- **Memos:**
  1. "Taken along the rows of A, the store view shows every line of B fetched 8 times and every
     line of A once. Taken along the rows of B, it is the other way round."
  2. "Going along a row of A goes down a column of B. Each line of B gets one number and is pushed
     out before its next number comes. Going along B does the same to A."
  3. (method) "Work on a band of 8 rows of A at a time, and for each column copy those 8 numbers
     into the one line of B that holds them. Only the band's current line in each of its 8 rows
     and that one line of B need to stay. A band of 32 rows is too many. Let the last band be
     shorter when the rows run out."
- **Accepted-panel note:** cache-blocked transposition. Any out-of-place transpose that is fast
  on large tables works on tiles.

### 10.3 EIGHT FORECASTS

*From the Board of Trade, input–output section: "One table of what each industry buys from each
other, and eight years' forecast demand. We want the eight requirement columns."*

- **Routine** `eight(A, X, Y, w)`. A is n × n (`in`); X is n × k (`in`); Y is n × k (`out`);
  w has n numbers (`scratch`). It returns Y = A·X.
- **Family:** 1 ≤ n ≤ 24 and 1 ≤ k ≤ 8. Entries have |a|, |x| ≤ 10 and at most two decimals.
- **Accept:** for every entry with Σⱼ |A[i, j]·X[j, t]| > 0,
  |Y[i, t] − Σⱼ A[i, j]·X[j, t]| ≤ 0.02 · Σⱼ |A[i, j]·X[j, t]|; every entry whose terms are all
  zero must be 0 exactly. Any summation order meets this: γ₂₄ < 0.0122 < 0.02.
- **TIME allowance per deck:** 2·n²·k + 200 × (lines of A, X and Y) + 1,000. A has n·⌈n/8⌉
  lines. X and Y have n lines each, since a row of at most 8 numbers is one line.
- **Decks:**

  | Deck | Purpose |
  |---|---|
  | *two by two, two columns* | |
  | *three by three, one column* | |
  | *old numbers in Y* | |
  | *a zero row, a zero column* | A has a zero row and X a zero column; Y starts at 9 |
  | *full size, 24* | the teaching deck |
  | *odd size, 21* | |
  | *five columns, 24* | |
  | *one column, 24* | see below |
  | two random (n 16–24, k = 8) | |

  On *one column, 24* the row-by-row program and the one-product-per-column program make the
  same fetches: 13,152 and 13,128 (the dot form does 24 fewer operations), which is 50 %. With
  one column there is no reuse between columns to gain. Poor traversals still cost more there:
  rank-one updates cost 120,452.
- **Intended:**

  ```python
  def eight(A, X, Y, w):     # A is n by n; X and Y are n by k, k <= 8
      for i in range(n):
          Y[i, :] = 0
          for j in range(n):
              Y[i, :] += A[i, j] * X[j, :]
  ```

  On *full size, 24* it costs 21,216, with 120 misses (A 72, X 24, Y 24), which is 62 %. Its
  worst deck is at 62 %. X's 24 lines and a row of A fit together.
- **Naive** (one product per column, as the scalar loop or as `Y[i, t] = dot(A[i, :], X[:, t])`):
  88,416 or 88,224, 2.58×. Their fetches are the same; A has 576 misses, 8 per line.
- **Controls and half-repairs:**

  | Program | Result |
  |---|---|
  | one product per column, alternating direction | 82,624, 2.41× |
  | two columns at a time | 1.46× |
  | two columns at a time, alternating | 1.39× |
  | rank-one updates (j outer) | 3.76× |
  | by columns of A | stops at the ceiling (uncapped 27.8×) |
  | copy a column of X into w, then dots | 3.08× |

- **Passing alternatives:**
  - a row of A against eight dots (61 %);
  - a row of Y accumulated element by element with one number of A held (62 %, 6 names);
  - eight named sums per row (62 %, 13 names; measured in review round 3 at 21,216);
  - **four columns at a time (90 %)**, which is also the Bureau stand-in.
- **Bureau stand-in** (`job.reference`):
  `# Bureau standard routine: takes the columns of X four at a time`. It is the program above
  with an outer loop over t0 in steps of 4, and `t0:t1` in place of `:`. It is correct on the
  full contract. Its TIME is 155,516 against the intended's 110,316, which is 1.41× (the floor
  is 1.3).
- **Memos:**
  1. "On full size, 24 the store view counts 576 fetches of A's 72 lines: 8 each, one for every
     column of X. On one column, 24 it counts 72."
  2. "A does not fit, so each column of X sends all of it through the store again. But each
     number of A is wanted by every column."
  3. (method) "Work through A a row at a time. For each number of the row, add that number times
     the matching row of X into the row of Y, all its columns at once. X stays in the store and
     A comes through once."
- **Accepted-panel note:** arithmetic intensity.
  - A matrix–vector product uses each number of A once, so it does at most 2 operations per
    number of A fetched.
  - A product with k columns can use each number of A k times, so 2k. That ratio counts A's
    traffic only. On *full size, 24* the whole run does 9,216 operations for 960 numbers fetched
    (120 lines), 9.6 per number, because X and Y are fetched too.
  - This is why libraries prefer matrix–matrix kernels (BLAS-3) to matrix–vector ones (BLAS-2).
  - Library entry: `eight(A, X, Y, w)`, with n ≤ 24 and k ≤ 8; X and Y may be column strips of
    larger tables. The costs above hold when each strip starts on a line boundary (its first
    column a multiple of 8). A strip of 8 that starts one column into a line straddles two lines
    in every row: in review that cost 136,416 against 21,216, with X's fetches rising from 24 to
    1,152. 10.4's strips are aligned.

### 10.4 PRODUCT OF TABLES

*From the Board of Trade again: "Two tables in a chain: what the first stage needs from the second,
and what the second needs from the raw materials. We want the combined table."*

- **Routine** `product(A, B, C, w)`. All three tables are n × n, with A and B `in` and C `out`.
  w has n numbers (`scratch`). It returns C = A·B.
- **Library:** `eight` (10.3), called within its card: n ≤ 24 and k ≤ 8 (each strip has at most
  8 columns), with X and Y views of B and C.
- **Family:** 1 ≤ n ≤ 24. Entries have |a| ≤ 10 and two decimals.
- **Accept:** as 10.3, per entry, 2 %, with zero-scale entries exactly 0.
- **TIME allowance per deck:** 2·n³ + 350 × (lines of A, B and C) + 1,000, where each table has
  n·⌈n/8⌉ lines.
- **Decks:**

  | Deck | Purpose |
  |---|---|
  | *two by two* | |
  | *three by three* | |
  | *old numbers in C* | |
  | *zero rows and columns* | A has a zero row and B a zero column; C starts at 9 |
  | *full size, 24* | the teaching deck |
  | *odd size, 21* | |
  | *half size, 16* | B is 32 lines and does not fit beside a row of A and a row of C; the naive program fails here too, at 1.54× |
  | two random (17–24) | |

- **Intended:**

  ```python
  def product(A, B, C, w):   # all n by n
      for j0 in range(0, n, 8):
          j1 = min(j0 + 8, n)
          eight(A, B[:, j0:j1], C[:, j0:j1], w)
  ```

  - On *full size, 24* it costs 63,648 with 360 misses: A 216 (three passes), B 72, C 72. That is
    61 %, and its worst deck is at 61 %.
  - With the **Bureau** `eight` it costs 89 %, so the consumer passes on `bureauLibrary`.
- **Naive** (10.3's program on all n columns):

  ```python
      for i in range(n):
          C[i, :] = 0
          for k in range(n):
              C[i, :] += A[i, k] * B[k, :]
  ```

  This costs 214,848 (2.06×), and B has 1,728 misses, 24 per line.
- **Controls without the idea** (every unblocked order):

  | Program | Result |
  |---|---|
  | ikj with the direction of k alternating by row (snake) | 159,648, **1.53×**, the best control |
  | dot with a column of B | 2.06× |
  | the same, alternating | 1.53× |
  | kij | 2.61× |
  | kij, alternating | 2.10× |
  | jki | stops at the ceiling (uncapped 27.4×) |
  | copy a row of A into w first | 2.13× |
  | copy a column of B into w, then dots | 3.03× |

- **Half-repairs:**

  | Program | Result |
  |---|---|
  | strips of 16 (2 lines a row, so the strip does not fit) | 1.60× |
  | strips of 2 (the strip fits, but each fetch of A and C does too little work: A is read 12 times) | 1.44× |
  | bands of 2 rows of C | 1.23× |
  | bands of 2 rows of C, alternating | *borderline*, 1.07× |

- **Rejects** (do not compile): the pilot's fully unrolled register blocks of C of 1 × 8,
  2 × 8, 4 × 8 and 8 × 8 (24, 33, 51 and 87 names). These counts belong to those sources, not
  to register blocking: a 1 × 8 block written with eight sums and one held number of A has 13
  names and passes (below).
- **Passing alternatives:**
  - strips of 4 (89 %);
  - bands of 3 rows (96 %, *borderline*), 4 rows (82 %) or 6 rows (68 %);
  - squares of 8 (82 %) or 12 (89 %);
  - a 1 × 8 register block, eight sums of C and one number of A held (61 %, 13 names; review
    round 3);
  - bands of 2 rows with the column direction alternating and the second dot's operands
    reversed, so that the gathers of B's column sit next to each other (*borderline*, 97 % on
    *full size, 24*, 5 names; review round 3).

  All of them make each fetch do enough work while the reused data stays, which is the lesson:
  strips of 2 show that fitting alone is not enough. The track does not claim to force square
  tiles (§7.7).
- **Digits:** the intended program, squares of 8 and dot with a column of B give final C
  digit-for-digit identical to the naive program on all 9 decks. Each entry adds its terms in
  increasing k.
- **Memos:**
  1. "The store view counts 1,728 fetches of B's 72 lines: 24 each, one for every row of A."
  2. "Each row of A needs all of B, which is 72 lines. With a row of A and a row of C, 3 lines
     each, that is 78, and the store holds 32, so B goes through again for the next row. In
     EIGHT FORECASTS, X was 24 lines and stayed."
  3. (method) "Take B eight columns at a time, and give each strip of eight, with the matching
     strip of C, to `eight`. A is read three times, and B and C once."
- **Accepted-panel note:** blocked matrix multiplication. Real libraries block at several levels
  (registers, then each cache level) by the same argument.

### ★10.5 THE FRAME

*From the Bridge office: "The new frame has 32 joints, and the equations no longer fit in the fast
store. Factor them on the drum."*

- **Routine** `drumfactor(A, p, w)`. A is n × n (`inout`); p has n integers (`out`); w has n
  numbers (`scratch`).
- **Contract** (new and explicit; it is not 1.6's, which left the representation to the player):
  - On return, A holds L below the diagonal (unit diagonal, not stored) and U on and above it.
  - p is a row order, a permutation of 0 … n−1, with A₀[p[i], :] = (L·U)[i, :].
  - Any choice of pivots is allowed if the result meets the acceptance test. The card does not
    require the largest pivot, and the checker does not test for it.
- **Family** (the card states it in words):
  - 1 ≤ n ≤ 32 and |a| < 10, entries with three decimals.
  - **Random decks are screened.** A draw is uniform; it is kept only if its 1-norm condition is
    below 10⁴, its growth under elimination with the largest pivot is at most 8, and **the
    Bureau's own elimination (right-looking, largest pivot, at 4 digits) meets the test with
    ERROR ≤ 0.5**. The screen runs in the generator with the engine's own arithmetic
    (`luReferenceError` in the pilot; §7). The card says: "Each table is one on which elimination
    by the book, with the largest pivot, comes out well within the test."
  - No guarantee over all inputs is claimed. In review a legal hand-built table (2I with a
    bordered last row and column, growth 6.0, condition 12) gave ERROR 3.22 for every
    right-looking program, including the Bureau's; the screen rejects it. Of 209 uniform draws
    (n 16–32), 9 failed the condition or growth screen and none failed the accuracy screen.
  - Hand decks are listed below.
- **Accept:** backward error max |A₀[p[i], j] − (L·U)[i, j]| / max |A₀| ≤ 0.02. If p is not a
  permutation, the deck fails with "p is not a row order". If A holds a non-finite number, the
  deck fails with that message.
- **TIME allowance per deck:** n³ + 700 × (lines of A and p) + 1,000.
- **Decks:**

  | Deck | Purpose |
  |---|---|
  | *tiny corner*, [[0.0001, 1], [1, 1.234]] (a hand deck; its 0.0001 has four decimals) | Without an exchange, 1.234 − 10000 rounds to −9999, the 1.234 is lost, and the backward error is ERROR 9.48. With the exchange it is ERROR 0.00095. |
  | *zero pivot in the second step* (3 × 3) | without exchanges, a division-by-zero fault |
  | *one entry* | |
  | *old numbers in p* | |
  | *full size, 32* | the teaching deck |
  | *odd size, 29* | |
  | *half size, 16* | A is 32 lines; the naive program passes |
  | two random (n 20–32) | |
  | *pivot far below* (12 × 12) | diagonal 5–10, every other entry below 0.01, rows in reverse order: at each early step the large pivot is several rows below. A pivot search over a few nearby rows takes a tiny pivot (review: ERROR 30.2); a search of the whole column is exact to 4 digits. |

- **Intended** (panels of 8):

  ```python
  def drumfactor(A, p, w):   # n = len(p)
      for k in range(n):
          p[k] = k
      for k0 in range(0, n, 8):
          k1 = min(k0 + 8, n)
          for k in range(k0, k1):              # the panel: its own columns only
              q = k
              for i in range(k + 1, n):
                  if abs(A[i, k]) > abs(A[q, k]):
                      q = i
              if q != k:
                  A[k, :], A[q, :] = A[q, :], A[k, :]
                  p[k], p[q] = p[q], p[k]
              for i in range(k + 1, n):
                  A[i, k] = A[i, k] / A[k, k]
                  A[i, k + 1:k1] -= A[i, k] * A[k, k + 1:k1]
          if k1 < n:
              for k in range(k0, k1):              # the panel's own rows, right of the panel
                  for i in range(k + 1, k1):
                      A[i, k1:] -= A[i, k] * A[k, k1:]
              for i in range(k1, n):               # every row below: all the panel's steps at once
                  for k in range(k0, k1):
                      A[i, k1:] -= A[i, k] * A[k, k1:]
  ```

  On *full size, 32* it costs 86,712, with 634 misses (A 609, p 25), which is 69 %. Its worst
  deck is at 69 %. Over 200 screened random decks (n 16–32) its ERROR has median 0.12 and
  maximum 0.20.

  **Headroom on fresh decks.** On the same 200 draws, 10 put this program above 70 % of the
  allowance (the worst 71.9 %, n = 32; review round 3). The chapter agent must therefore check
  the 70 % rule on the decks it ships and redraw if needed, or ship as the reference intended
  the same program with the row direction alternating inside the panel ("panels of 8, snake
  inside the panel" below), which stayed at or below 65 % on all 200 draws with the same maximum
  ERROR.
- **Naive** (right-looking elimination with row exchanges, one step at a time; the method 1.6
  teaches): 212,212, 1.68×. It runs to the end.
- **Controls without panels:**

  | Program | Result |
  |---|---|
  | right-looking, pivot search fused into the update, with a reciprocal | 185,679, 1.47× |
  | the same with the row direction alternating by step (snake) | 148,379, 1.18× |
  | the same, holding the last 8 entries of the pivot row in names, full pivot search (14 names) | **1.15×**, the best sound control without panels |
  | the same, but searching only the next 3 rows for the pivot (review round 2; 16 names) | **passes the allowance** (99.9 % on *full size, 32*); fails *pivot far below* with ERROR 30.2 |
  | a switch between those two: the full search when the first column's largest entry among the first three rows is below a tenth of its first-row value (review round 3; 16 names) | **passes all ten shipped decks** (126,120 of 126,168 on *full size, 32*), but fails accuracy on 18 of 200 screened draws: a calibration escape, not a sound method |
  | left-looking by columns (Crout), with exchanges | stops at the ceiling (uncapped 12.95×) |
  | row by row (up-looking) without exchanges | 1.43×, and wrong: *tiny corner* ERROR 9.48, *zero pivot in the second step* a fault, *full size, 32* ERROR 5.73 |

- **Half-repairs:**

  | Program | Result |
  |---|---|
  | panels of 2 | 1.18× |
  | panels of 2 with snake inside the panel | 1.08× |
  | panels of 16 (the panel's U rows no longer fit) | 1.54× |

- **Passing alternatives:**
  - panels of 4 (85 %);
  - panels of 8 or 4 with snake inside the panel (62 % and 77 %);
  - panels of 8 with the product L₂₁·U₁₂ formed in w first and then subtracted (70 %,
    *borderline* against the 70 % rule). This one gives different digits (§5).
- **What the allowance forces, and what it does not.** Against every sound schedule tried, the
  allowance forces work on several elimination steps per pass over the remaining rows. The
  margin depends on the pivot policy: with the largest pivot in the whole column, the best
  program without panels fails by 15 %, a clear failure on screen but a narrow one. Schedules
  that save traffic by searching only a few nearby rows for the pivot pass the allowance; the
  pure form is rejected by accuracy on *pivot far below*, and a data-dependent switch passes
  every shipped deck while failing 9 % of fresh ones. The shipped decks cannot reject every such
  heuristic; the card's contract (backward error on the family) does, in principle, and the
  accepted-panel note should say that a pivot search that skips rows is unsafe. At
  n = 40–48 the margin does not improve: the panel itself no longer fits, and the job would need
  tiles inside the update (§7.10). The job stays ★ with these limits stated (Open questions).
- **Digits:** the intended program and panels of 4 give final A and p digit-for-digit identical
  to the naive program on all 10 decks, because each entry receives the same subtractions in the
  same order. The drift view is therefore unchanged for these programs. The card and memos
  promise only the backward error.
- **Memos:**
  1. "On full size, 32 the store view shows the lower right of A fetched again at every step:
     1,850 fetches of A against 128 lines."
  2. "Each step changes every remaining row. The remaining rows do not fit, so each step drags
     them all through the store. EIGHT FORECASTS had the same trouble with A."
  3. (method) "Eliminate 8 columns at a time, changing only those 8 columns of each row and
     choosing and exchanging pivot rows as before. Then finish the panel's own rows to the right
     of the panel. Then bring each row below in once, and apply all 8 of the panel's steps to its
     remaining columns, in the same order. Applied in the same order, the steps give the same
     digits."
- **Accepted-panel note:** blocked (panel) LU, as in LAPACK `getrf`, and why its update is a
  matrix product.

### 10.6 CHANNEL BY CHANNEL (S), after Chapter 4

*From the Aeronautical Establishment, telemetry: "The gauge records come off the tape one channel at
a time. Each must be made at right angles to those before it as it arrives; the earlier ones are
on the drum."*

- **Routine** `extend(Q, v, c, h, w, j)`:
  - Q is n × k (`in`), stored by rows like every table. Its first j columns hold the earlier
    channels' unit columns; the rest are 0. The routine cannot change it.
  - v has n numbers (`inout`). It holds the new channel at the call; on return it must hold the
    new unit column.
  - c has k numbers (`out`). On return c[0 … j] is column j of R.
  - h has k numbers and w has n (`scratch`).
  - j is the channel's number, an integer, `in`.
- **The driver** keeps Q and R. Before call j it loads Q (with its first j columns) and the new
  channel into v; each load evicts that array's lines (§2.2). After the call it reads v and c,
  puts v into column j of its Q and c[0 … j] into column j of its R, and measures the acceptance
  test on the first j+1 columns. The routine never writes Q, so the basis cannot be rearranged in
  place between calls (review round 2 found a passing program that transposed tiles of a
  writable Q).
- **Family** (the card states it in words):
  - each channel is a mixture of k independent signals, A = 10·U·diag(σ)·Vᵀ, where U (n × k)
    and V (k × k) have random orthonormal columns;
  - σ runs geometrically from 1 down to 1/κ, with κ ≤ 1000;
  - entries are then rounded to 4 digits;
  - 1 ≤ n ≤ 128, 1 ≤ k ≤ 16 and k ≤ n.
  - **Random decks are screened** (author-facing; the card must not name the reference's
    method). A draw is kept only if the Bureau's reference (classical Gram–Schmidt twice, by
    rows, with a plain sum of squares, at 4 digits) meets the test with ERROR ≤ 0.5 after every
    call (`sweepReferenceError` in the pilot). The card says only: "Each record is one on which
    the Bureau's own routine, at 4 digits, comes within half the limit after every channel."
    No guarantee over every
    orientation is claimed: in review, a legal orientation whose first column is one large entry
    and 127 small ones loses its small entries in the sum of squares, and the intended program
    gives ERROR 6.02 on it. The screen rejects it. Over 200 draws (n 96–128, k 8–16) the screen
    rejected none.
  - The hand decks *two columns*, *one column* and *old numbers in c* are exceptions to the
    family, as hand decks are: the one column [3, 4] has length 5, not 10.
- **Accept:** after each call j, max( max |QᵀQ − I|, max |A − Q·R| / max |A| ) ≤ 0.01 over the
  first j+1 columns. The worst over all calls is the deck's figure, and the message names the
  call. A measurement that is not a finite number ends the deck at once: the driver makes no
  further call and returns the failure, and the check reports "after call *j* the columns so far
  hold a number that is not finite".
- **What the views see.** Machine memory holds the Q loaded before the current call, not the
  assembled basis. After each successful return the driver therefore publishes, as free
  inspection state (never through `ctx.load`, which would change the store), the number of
  committed columns and the Gram matrix QᵀQ − I of the committed prefix. The `heat` view draws
  that. Before the first return it shows "no columns yet"; after a stop it shows the last
  committed prefix, marked "stopped"; a non-finite entry is drawn as "∞" in the darkest shade.
- **TIME allowance per deck:** 4·n·k² + 100·n·k·(k/2 + 3) + 1,000. That is 4nk² for the
  arithmetic plus 100 cycles for about (k/2 + 3) fetches per number of A.
- **Decks:**

  | Deck | Size, κ | Purpose |
  |---|---|---|
  | *two columns* | 3 × 2, exact | |
  | *one column* | 2 × 1 | |
  | *old numbers in c* | 3 × 2 | c starts at 9 |
  | *well apart* | 128 × 16, κ = 3 | the teaching deck for traffic |
  | *somewhat parallel* | κ = 30 | classical once ERROR 4.15; modified once ERROR 1.03 |
  | *nearly parallel* | κ = 1000 | the teaching deck for accuracy |
  | *eight columns* | 120 × 8, κ = 300 | Q is one line per row |
  | two random | n 96–128, k 10–16, κ log-uniform 10–1000 | |

- **Intended** (classical Gram–Schmidt, twice, by rows):

  ```python
  def extend(Q, v, c, h, w, j):   # Q is n by k, read-only
      if j > 0:
          for rep in range(2):
              h[:j] = 0
              for r in range(n):
                  h[:j] += v[r] * Q[r, :j]
              for r in range(n):
                  v[r] -= dot(Q[r, :j], h[:j])
              if rep == 0:
                  c[:j] = h[:j]
              else:
                  c[:j] += h[:j]
      s = sqrt(dot(v, v))
      c[j] = s
      v[:] = v / s
  ```

  - The pilot wrote the two passes out in full. The cost is the same, since integer work is free.
  - Each call walks the rows of Q[:, :j] four times: measure, subtract, measure, subtract. The
    last call fetches Q's 256 lines 1,024 times.
  - On each 128 × 16 deck it costs 1,385,900, with 12,505 misses (Q 11,264), which is 58 %. Its
    worst deck is at 61 %.
  - ERROR is 0.24 on *well apart* and 0.33 on *nearly parallel*.
- **Naive** (Chapter 4's modified Gram–Schmidt, column by column):

  ```python
      for i in range(j):
          t = dot(Q[:, i], v)
          c[i] = t
          v[:] -= t * Q[:, i]
  ```

  - Each earlier column is walked twice (the dot, then the update). A walk down one column
    touches one line in each of the 128 rows, so the last call makes 30 walks and fetches Q's
    256 lines 3,840 times, 15 times over.
  - It costs 3,544,920 on every 128 × 16 deck: 1.49×, with Q at 30,720 misses.
  - It runs to the end. ERROR is 22.1 on *nearly parallel*, 3.94 on *eight columns* and 1.03 on
    *somewhat parallel*.
- **Controls and half-repairs:**

  | Program | Result |
  |---|---|
  | **classical once, by rows** | 710,940 (0.30×), but ERROR 99.1 on *nearly parallel*, 87.5 on *eight columns*, 4.15 on *somewhat parallel* |
  | **modified once, walks fused** (the next projection's dot taken during the current update) | 0.90×, but ERROR 22.1 on *nearly parallel*. With alternating direction it is 0.76×, ERROR 20.3. |
  | modified twice, column by column | 2.97× |
  | modified twice, fused | 1.78× |
  | **modified twice, fused, alternating direction** | 3,568,470, **1.50×** (1.17× on *eight columns*), the best accurate control without the classical form |

- **Rejects** (do not compile): any program that writes Q (for example to transpose its tiles,
  as review round 2 did when Q was writable); v held in named numbers (over 16 names).
- **Further failing fixture:** a program that returns a column too large to measure on its
  first call, then behaves, fails every deck after its first call, with one call made and the
  call-0 message.
- **Passing alternatives:**
  - classical twice, with the second measurement fused into the first subtraction walk, so three
    walks a call (48 % worst);
  - classical with a second pass only when the length fell below 0.7 of its old value (61 %
    worst). This is the Kahan–Parlett test;
  - block Gram–Schmidt twice: the earlier columns taken in groups, each group measured and
    subtracted in one walk against the current residual, group after group, and the whole grouped
    sweep repeated (review round 3, 9 names). Groups of 4 cost 2,241,800 on the 128 × 16 decks
    (94 %, *borderline*) with ERROR ≤ 0.24 on the named decks, and passed 200 of 200 screened
    draws (worst 94.7 %, ERROR 0.44); groups of 8 passed 200 of 200 at worst 62.5 %.
- **What the allowance forces, and what it does not.** The allowance and the accuracy test
  together reject every column-at-a-time modified schedule tried, once or twice, and classical
  once. They accept a second pass of batched projections: the classical form, always or when
  needed, or the block form with groups of at least 4. What they force is "measure several
  earlier columns per walk, and do it twice", not one particular grouping.
- **The S contrast** (rule 7). The four computations aim at the same mathematical object: Q·R
  with an orthonormal Q. On 200 screened draws (§7.6):
  - Classical once loses orthogonality like κ²u. At κ ≥ 100, every draw had ERROR ≥ 5.49.
  - Modified once loses it like κu. At κ ≥ 300, every draw had ERROR ≥ 3.06; on the named deck
    it is 22.1.
  - Either form done twice kept orthogonality near u: maximum ERROR 0.44 for both.
  - The analysis behind "twice is enough" assumes that the columns are numerically independent,
    with a condition that includes a factor growing with the dimensions (Giraud, Langou and
    Rozložník, 2005). The design does not claim the family meets it. The screen is what the job
    relies on, and these are observed frequencies, not a guarantee.

  Twice by the modified form costs 1.50–2.97× the allowance. Twice by the classical form costs
  58 %. The cheap schedule is stable only when repeated.
- **Memos:**
  1. "On the last call the store view counts 3,840 fetches of Q's 256 lines, 15 times over. On
     nearly parallel the heat view of QᵀQ − I is dark along the last columns."
  2. "Each projection must wait for the one before it to finish, and each needs two walks down a
     column of Q. A walk down a column fetches one line in every row and uses one number of it."
  3. (method) "In one walk along the rows of Q, measure how much of every earlier column is in
     the new channel. In a second walk, take all of them off. At 4 digits this leaves the new
     column leaning when the channels are nearly parallel, so do both walks again on what is
     left, and add the second measurements into R. Twice is enough."
- **Accepted-panel note:**
  - The method is CGS2, classical Gram–Schmidt with reorthogonalisation (Giraud, Langou and
    Rozložník). GMRES and block methods use it.
  - When the tall matrix is stored by rows (C order, out of core, or spread over machines), it
    takes four passes over the basis instead of 2j.
  - When Q is stored by columns, the line traffic of the two forms is about equal. But the
    modified form's j sequential reductions remain, and those dominate on parallel machines.
- **Why this transfers, honestly:** the gain in traffic depends on Q being stored by rows. That
  is this track's storage rule (§2.8), and the note above says so.

---

## 5. The stability thread

The track has one S job and two true statements about digits. All three are shown on screen. No
contract promises more than its stated test.

1. **Reordering without regrouping leaves the digits alone.** If a program's loops are reordered
   but every sum still adds its terms in the same order, every rounding is the same. The pilot
   compared final arrays digit for digit:
   - column totals in row order against column order: identical on 10 of 10 decks;
   - the product by strips, by squares of 8 and by dots against the naive order: 9 of 9;
   - panels of 8 and of 4 against right-looking elimination: 10 of 10.

   The drift view therefore does not move. That is reassurance, not an S lesson. The snake form
   of the totals adds some columns from the bottom up, and it differs on 6 of 10 decks.
2. **Regrouping changes the digits but stays within the bound.** Forming L₂₁·U₁₂ in w first and
   subtracting the sum once changes the roundings:
   - its final arrays differ on 6 of 10 decks;
   - its backward error differs from the naive program's; over 200 screened draws its median is
     0.10 against 0.12, and its maximum 0.18 against 0.20.

   The contract is backward error, which both meet. Feasibility review 17 gives the 4-digit
   example of why no stronger promise is possible: (10000 − 0.3) − 0.3 = 10000, but
   10000 − (0.3 + 0.3) = 9999. The accepted-panel note of 10.5 says this.
3. **10.6 CHANNEL BY CHANNEL (S).** The cheap memory schedule (classical, one walk each way) is
   unstable. Repeating it once restores orthogonality, and still costs far less traffic than the
   stable modified form. This is a contrast between computations of the same object, rejected by
   the contract on the named decks *nearly parallel*, *eight columns* and *somewhat parallel*.

---

## 6. Request to the UI agent: the `store` view

The view sits behind the reserved unlock `memory-hierarchy`. Un-reserving it is the owner's call
(see Open questions). It appears on every job of this track, next to the memory grid. It reads
the engine's store state (§8.3), never trace data alone, so it is right after Run and Fast as
well as after Step.

1. **The store itself: 32 slots in recency order**, most recent first.
   - Each slot is labelled with the array, the row and the part of the row (`A row 17 · 8–15`,
     `c · 0–7`), and coloured by array.
   - The **next line to leave** (the least recent) is marked.
   - In Step mode, a slot that has just arrived flashes, and the line it pushed out is named
     under the list ("A row 3 · 0–7 went back").
2. **On the memory grid:**
   - thin rules at line boundaries, every 8 cells within each row, so the player sees that a row
     of 21 is 3 lines;
   - lines now in the store, lightly tinted;
   - in Step mode, each touch flashes its cell: green for a hit, red for a miss.
3. **Fetch heat (the teaching overlay).** A toggle tints every line of every array by how often
   it has been fetched this deck, on a log scale, with the number in the hover text.
   - A line fetched 0 times is untinted. Masked slots are hatched, not tinted.
   - The scale runs from 1 to the deck's largest count, and the legend shows that number.
   - Every sentence in §3 is read off this overlay ("A's lines 8 times each", "B 24 times each",
     "the lower right of A once per step").
4. **Counters:**
   - misses, and drum cycles (misses × 100) beside arithmetic cycles, so that TIME is seen as two
     parts, with the deck's allowance marked;
   - per array, fetches over lines (`A: 1,024 / 128`);
   - **per call** (driver-level calls): each call's fetches per array, with the last call shown
     by default and a selector for the others. 10.6's sentence needs it: "the last call fetched
     Q's 256 lines 3,840 times". A library call made inside a routine counts in that routine's
     call. A call stopped by a fault or the ceiling is marked "stopped".

   The counters also appear on the deck's line in the results table.
5. **Partial runs.** After a fault or a ceiling stop, the view shows the state at the stop, and
   the counters are marked "stopped at cycle *c*". A deck over its allowance has run to the end
   (§2.5), so it shows complete counts.
6. **Comparison.** The last verified run's per-array fetches are kept faint beside the current
   ones, as for `trace`. That run must be of the same job, the same deck and the same job
   revision. It is kept only for the session, and is cleared when the source is edited and run
   again (platform review 22).
7. **Sizes and access.** At 900 × 420 and 915 × 400, the slot list collapses to a strip of 32
   coloured cells with the next-to-leave cell marked, and the counters stay. The heat overlay
   needs no extra space. Its toggle and the slot list can be reached by keyboard, in the order
   of the other view controls. Both themes are supported. The layout check should cover a
   faulted run, an untraced (Fast) run and both minimum sizes (platform review 23).

10.6 also uses `heat` (EXPANSION §5) with |QᵀQ − I| on a log scale, over the committed columns
that the driver publishes after each return (§4, 10.6, "What the views see"), not machine
memory. Zero entries are untinted; empty, stopped and non-finite states are as stated there.
10.5 keeps the existing drift view.

---

## 7. Evidence

The scripts are in
`/tmp/claude-1000/-home-crw-Programming-MachineEpsilon/54e72898-5aff-4914-a1f6-08786ab77813/scratchpad/track10/`.
That directory is temporary. The model is reproduced in §2.4, and every decisive number is below.
Every budget claim was measured on the real engine at the job's precision (platform review 26);
the screens use the engine's own decimal arithmetic.

| Script | What it does | Output |
|---|---|---|
| `harness.mjs` | Hooks `VM.prototype.noteRead` and `noteWrite` on the real engine into the store of §2.4, charging each miss at once. Sets the ceiling to 5 × the allowance. Evicts on driver loads. Counts registers from the compiler's symbol table. Records per-call fetches and, on request, every touch. | |
| `track10.mjs` | The six jobs (decks, checks, allowances, screens) and every program named in §4 | |
| `calibrate.mjs <jobs> <M> [v]` | PASS/FAIL under §2.5, register count, worst % of the allowance, × allowance on the `failsOn` deck (uncapped if the ceiling stopped it). Flags a program that does not do what its `expect` says. | `cal-final.txt`, `cal-final-v.txt`: no unexpected outcomes |
| `fixtures.mjs` | The fixtures of §2.4 | `fixtures.txt` |
| `times.mjs` | TIME over all decks | `times.txt` |
| `m-sense.mjs` | Dependence on the miss cost | `m-sense.txt` |
| `robust-sweep.mjs` | 200 screened 10.6 decks, and the screen on the review's counterexample | `robust-final.txt` |
| `robust-panels.mjs` | 200 screened 10.5 decks, and the screen on the review's matrix | `robust-panels.txt` |
| `fullpivot-control.mjs` | The review's 10.5 control with a full pivot search | |
| `identical.mjs` | Digit-for-digit comparisons | `identical.txt` |
| `kappa-check.mjs`, `exp7-sizes.mjs` | Singular values of the decks; 10.5 at n = 40–48 and 10.6 at n = 96–128 | |
| `exp1`–`exp6` | Early experiments | Used array-aligned rather than row-aligned layout; superseded except where quoted |

### 7.1–7.6 Per job (W = 8, S = 32, M = 100, registers ≤ 16)

| Job | Teaching deck | Intended (misses) | % allowance | Best control without the idea | × allowance |
|---|---|---|---|---|---|
| 10.1 | long ledger | 14,024 (130) | 65; worst 66 | snake down and up: 61,624 | 2.86; naive 4.88 |
| 10.2 | square, 64 | 102,400 (1,024) | 62; worst 62 | snake along rows: 320,800 | 1.95; naive 2.80 |
| 10.3 | full size, 24 | 21,216 (120) | 62; worst 62 | one product per column, alternating: 82,624 | 2.41; naive 2.58 |
| 10.4 | full size, 24 | 63,648 (360) | 61; worst 61 | ikj alternating: 159,648 | 1.53; naive 2.06 |
| ★10.5 | full size, 32 | 86,712 (634) | 69; worst 69 | 8 pivot-row entries held, alternating, full pivot search | **1.15**; naive 1.68. A narrow pivot search passes the allowance and fails *pivot far below* (ERROR 30.2); a pivot-search switch passes every shipped deck and fails 18 of 200 fresh ones (review). |
| 10.6 | each 128 × 16 | 1,385,900 (12,505) | 58; worst 61 | modified twice, fused, alternating: 3,568,470 | 1.50; cheaper modified and classical forms fail ERROR (22.1, 99.1); naive 1.49 |

TIME over all decks, against the intended:

| Job | Intended TIME | Others |
|---|---|---|
| 10.1 | 82,295 | naive 5.89×; snake 3.18×; four sums 1.74×; four sums, snake 1.33× |
| 10.2 | 540,100 | naive 4.38×; snake 2.95×; squares of 32 3.73× |
| 10.3 | 110,316 | naive 3.61×; alternating 3.37×; two columns 2.14×; Bureau 1.41× |
| 10.4 | 235,300 | naive 3.25×; ikj alternating 2.29×; strips of 16 2.60×; bands of 2 1.97×; with the Bureau eight 1.45× |
| ★10.5 | 278,956 | naive 2.53×; fused 2.25×; fused alternating 1.77×; panels of 2 1.72× |
| 10.6 | 6,697,127 | naive 2.47×; modified twice fused alternating 2.49×; classical once 0.51× but wrong |

10.6's TIME is above JOB-AUTHORING's guideline of about 3 million cycles. That guideline exists
to keep the suite quick to run. 90 % of these cycles are drum cycles, which cost no run time, and
the arithmetic is 0.64 million.

### 7.6 Accuracy over 200 screened random draws

**10.6** (n 96–128, k 8–16, κ log-uniform 1–1000, 4 digits; the screen rejected 0 of 200):

| κ | Count | Intended max ERROR | Modified once: > 1 / ≥ 3 (min) | Classical once: ≥ 3 | Modified twice max |
|---|---|---|---|---|---|
| 1–30 | 106 | 0.44 | 0 / 0 | 2 | 0.44 |
| 30–100 | 31 | 0.28 | 19 / 1 | 28 | 0.23 |
| 100–300 | 25 | 0.35 | 25 / 17 | 25 | 0.38 |
| 300–1000 | 38 | 0.35 | 38 / 38 (3.06) | 38 | 0.31 |

These are observed frequencies, not guarantees. The named deck *nearly parallel* is checked on
its own: modified once 22.1, classical once 99.1, intended 0.33. The review's counterexample
(one large entry and 127 small ones) has reference ERROR 6.02 and is rejected by the screen.

**10.5** (n 16–32; 209 draws, 9 rejected by condition or growth, 0 by the accuracy screen):

| Program | Median ERROR | Max ERROR |
|---|---|---|
| intended | 0.12 | 0.20 |
| right-looking | 0.12 | 0.20 |
| product formed first | 0.10 | 0.18 |

The largest growth among accepted draws was 7.59. The review's bordered matrix has growth 6.01
and reference ERROR 3.22, and is rejected by the screen.

### 7.7 Why square tiles are not forced (feasibility review 15)

At n = 48 (an earlier run, M = 40):

| Program | Cycles |
|---|---|
| 2-D tiles | 347,904–382,464 |
| bands of 2 rows of C | 520,704 |
| ikj | 797,184 |

An allowance that puts the tiles at 70 % lets bands of 2 through with any margin worth having,
and bands of 3–6 do better still. At n ≤ 24, every unblocked order fails by ≥ 1.53×. Blockings
whose reused operand fits pass when each fetch also does enough work (strips of 4 or 8, bands
of 3 or more, squares of 8 or 12), and fail when it does too little (strips of 2, 1.44×; bands
of 2, 1.23×). The track teaches "block so that the reused data fits and each fetch does enough
work", which the pilot can force, and leaves the shape of the block to the player.

### 7.8 Why 100 cycles a miss

Ratio of the control to the intended on the teaching deck:

| Job, control | M = 20 | M = 40 | M = 100 |
|---|---|---|---|
| 10.1 snake | 3.63 | 4.06 | 4.39 |
| 10.1 four sums | 1.72 | 1.84 | 1.93 |
| 10.2 snake | 3.13 | 3.13 | 3.13 |
| 10.3 one per column, alternating | 2.04 | 2.74 | 3.89 |
| 10.3 two columns | 1.50 | 1.82 | 2.36 |
| 10.4 ikj alternating | 1.55 | 1.91 | 2.51 |
| 10.4 bands of 2 | 1.37 | 1.62 | 2.02 |
| 10.5 fused alternating | **1.31** | 1.49 | 1.71 |
| 10.6 modified twice, fused, alternating | 2.13 | 2.37 | 2.57 |

With the intended at ≤ 70 % of the allowance, a control needs a ratio above 1.43 just to fail. At
M = 20, 10.5 and 10.4 have no margin at all. M = 100 is the smallest round value at which every
core job separates.

### 7.9 Why each row starts a new line

When arrays are aligned but rows are packed, odd sizes break blocking, because a strip of 8
columns straddles lines differently on every row. In an early run, strips on n = 23 cost 537 % of
the allowance, and the 8 × 8 transpose cost 116 %. Row padding makes "a row of n numbers is ⌈n/8⌉
lines" exact, so the card can state it and the odd decks test sizes, not alignment luck.

### 7.10 Larger sizes (why 10.5 stays at n ≤ 32 and 10.6 moved to n ≤ 128)

- **The snake bound.** The alternating-direction trick saves at most one store's worth per pass.
  A deck weakens it only when a pass is much longer than the store.
  - 10.6 at n = 64 let modified-twice-alternating pass at 1.17× of a loose allowance. At n = 128
    it fails at 1.50× while the intended stays at 58 %.
  - 10.2 at 40 × 40 let the snake reach 1.14×. At 64 × 64 it fails at 1.95×.
- **10.5 at n = 48.** Here the panel of 8 itself (48 rows) and the U rows of the update (40
  lines) no longer fit. At 700 per line:

  | Program | × allowance |
  |---|---|
  | plain panels of 8 | 1.99× |
  | panels of 8 with the update in strips of 16 columns | 1.22× |
  | fused alternating | 1.79× |

  The ratio of the best control to the best blocked program falls to 1.47, from 1.71 at
  n = 32. Larger n does not help without making the job "tiles inside the update", which is a
  second idea.

---

## 8. Platform needs (beyond EXPANSION §4–5)

1. **Engine: `job.store`** as in §2, with:
   - the accounting hook in `VM.read`, `VM.store` and the inline index readers, charging each
     miss at once, independent of tracing and suspended inside natives;
   - the layout computed at deck start from `session.memDecls` and the deck's dimensions;
   - `ctx.load` eviction;
   - the immediate line saving and restoring the store with the counters;
   - the fixtures of §2.4 as tests.

   **Amend EXPANSION §4.5 and `API.md`.** Each array and each row of a matrix starts a fresh
   line. Views touch the underlying cells. The touch order and fault points are §2.3.

   Minimal example:

   ```js
   { id: 'rows-or-columns', precision: 4, features: ['vector'], dims: ['m', 'n'],
     store: { lines: 32, words: 8, miss: 100 }, limits: { registers: 16 },
     allowance: ({ m, n }) => m * n + 150 * (m * Math.ceil(n / 8) + Math.ceil(n / 8)) + 1000,
     routines: [{ name: 'totals', params: [A_in_m_by_n, c_out_n] }], … }
   ```

2. **Allowance and runaway ceiling** exactly as §2.5: `job.allowance(dims)` or
   `test.allowance`, `cycleCap` defaulting to 5 × the allowance, the deck fields `allowance` and
   `overAllowance`, `ok` combining them, over-allowance counting as a fault for `solutions`, and
   the curriculum headroom tests reading the allowance.
3. **Run state for the view:** `run.store()` returns

   ```js
   { lines, words, miss, layout: [{ name, base, rows, perRow, lines }],
     resident: [lineId, …],                  // least recent first
     fetches: Int32Array(totalLines),        // cumulative this deck
     misses, byArray,
     calls: [{ routine, byArray, completed }],      // one per driver-level call, in order
     lastTouches: [{ line, cell, hit, evicted }] }  // tracing only, for the flashes
   ```

   Recording starts before the driver's first call (the pilot's first version lost it). A
   test-only ordered-event sink receives every touch in every mode (§2.4).

   The deck result gains `store: { misses, byArray, drumCycles, calls }`, so the results table
   and the comparison baseline keep the per-call counts after Verify discards the run.
   `cycles` already includes the drum cycles, so TIME and par include them.
4. **`limits.registers`**: the compiler's count of a routine's scalar symbols (§2.6), checked
   for every routine including library routines, with an error message that lists them; and
   `job.rejects` for programs that must fail to compile.
5. **Sub-matrix views as arguments** (`B[:, j0:j1]` passed as a matrix) work in the present
   engine, since the pilot calls `eight` this way. They must survive the syntax change.
6. **The `heat` view** for 10.6 (EXPANSION §5), fed by **driver-published inspection state**:
   a way for a driver to hand the views a value (here the committed column count and the Gram
   matrix of the committed prefix) without touching memory or the store.
7. **A per-job entry**, `after: 4` for 10.6, while the track's entry is after Chapter 1 (as
   Patterns needs for its late jobs).
8. **A track-wide card paragraph** (§2.8), which the chapter agent includes in every brief
   through a shared helper.
9. **Screened generators.** 10.5 and 10.6 draw random decks through a screen that runs a 4-digit
   reference in JS with the engine's `fp` module (`fp.add`, `fp.mul`, … at P = 4). The pilot's
   `luReferenceError` and `sweepReferenceError` are the model.

---

## 9. Answers to the reviews

**Feasibility review 15 (tiling not separated; registers).** Agreed on both counts.
- Tiles at n = 48 are cut (§7.7).
- The constants and sizes were changed until every core job separated (§7.1, §7.8, §7.10).
- Every control the brief and review named was run: loop orders, hoisting into scalars, register
  blocking at four sizes, alternating directions, tile sizes 4–32, strips 4–16, bands 2–16, and
  copying a column or row into a spare vector.
- Names are limited to 16 per routine (§2.6). Without the limit, row-holding programs passed
  10.5 and 10.6 in review.
- Both `ikj` and `kij` run along rows, as the review notes. Both fail 10.4, at 2.06× and 2.61×,
  and still at 1.53× and 2.10× with alternating direction.

**Feasibility review 16 (execution semantics).** §2.1–2.5 define:
- offsets: per array, with rows aligned;
- masks: slots kept;
- views and aliasing: touches go to the underlying cells, and right-hand sides are read whole
  before writing;
- the order of every statement kind, including vector statements, `dot`, swaps,
  short-circuiting, view bounds, and where each kind of fault happens;
- natives (suspended) and driver loads (eviction);
- the immediate line (suspended, with state restored);
- inspection and checking (no touch);
- accounting without tracing.

§2.4 gives 34 measured fixtures with ordered touches and miss counts.

**Feasibility review 17 (10.5 accuracy).** Corrected (§4, ★10.5, and §5). The contract is
backward error. Digit-for-digit identity is claimed only for programs that keep the order, and
the pilot checked it on final arrays. Regrouping is shown to change the digits.

**Feasibility review 35 (S quota).** The drum has one genuine S job (10.6), and the design says
the others have none.

**Platform review 5 (cache semantics).** Padding and alignment, masked addresses, aliasing,
overlapping stores, compound assignment, vector order, temporaries, failed accesses, cold
starts, driver loads and the immediate line are all in §2.1–2.3, with fixtures. Native `get`,
`shadow` and `cost` touch nothing.

**Platform review 11 (immediate execution).** Machine data as today; store, recency and
counters restored on success and failure (§2.2).

**Platform review 15 (slice swap).** The machine's snapshot semantics are stated (§2.3, F8b).

**Platform reviews 22–23.**
- The store view gets canonical telemetry from the engine, not from tracing: resident lines,
  eviction, hits and misses, and per-line and per-call fetch counts, which persist in the deck
  result (§6, §8.3).
- Zero counts, masked slots, partial runs, keyboard access, the comparison baseline and 915 × 400
  are specified.
- Un-reserving `memory-hierarchy` is listed for the owner.

**Platform review 26 (evidence).** Every budget claim is an actual-engine run at 4 digits; the
screens use the engine's decimal arithmetic.

**Curriculum review, The drum:**
- **The store view is essential.** It is on every job, and every player's sentence is read off
  it.
- **4 blocks, 20 cycles (Atlas)** is replaced by 32 lines and 100 cycles, which is also Atlas's
  core size in blocks (§7.8).
- **MANY RIGHT-HAND SIDES** is promoted to non-★ as 10.3. The deck *one column, 24* shows that a
  single product has no reuse between columns to gain.
- **ONE SWEEP** is added as non-★ S (10.6).
- **PANELS' "accuracy unchanged"** is reworded as reassurance, not S.
- **OTHER WAY duplicate (§11):** 10.2 is now a transposition, a different idea and deck from 9.2.
- **ELIMINATE has no idea (§11):** cut, with the evidence (§1).

---

## 10. Open questions for the owner

Each was decided as shown so that the work can continue.

1. **Constants** 32 / 8 / 100 and 16 registers, counting dimension names. The curriculum review
   proposed 4 / 8 / 20. Chosen from §7.8 and §2.6.
2. **Running past the allowance (§2.5).** This differs from the core, where the cycle cap stops
   the run. Chosen because the bill is the lesson, and because it lets 10.6's naive program show
   its accuracy failure. The ceiling is 5 × the allowance; three far-off controls reach it.
3. **Simplifications:** no write-back cost, full associativity and exact LRU (§2.7). Chosen so
   that the rule fits on a card; the accepted-panel notes name what real caches add.
4. **Un-reserving the unlock `memory-hierarchy`** (`src/ui/unlocks.js`, `test/unlocks.test.js`).
   JOB-AUTHORING reserves this for the owner.
5. **10.5's margin and what it forces.** The best sound control without panels fails by 1.15×; a
   narrow pivot search passes the allowance and is caught only by *pivot far below*. Chosen:
   keep 10.5 as ★, with both facts stated. The alternatives are to cut it, or to grow it into
   "tiles inside the update" at n = 48.
6. **10.6's contract.** Q is read-only and the driver assembles Q and R, which closes the
   in-place tile transposition found in review. The cost is a slightly less natural interface
   than "extend Q in place". Chosen: the read-only basis.
7. **Screened families (10.5, 10.6).** Both random families are screened by a 4-digit reference,
   and neither claims a guarantee over every input of its kind. Chosen, following the owner's
   guidance in round 2.
8. **Titles.** EIGHT AT ONCE, PANELS and ONE SWEEP named their methods, so they became EIGHT
   FORECASTS, THE FRAME and CHANNEL BY CHANNEL. ROWS OR COLUMNS names the question, not the
   answer, and is kept.
9. **Exports.** Only `eight` (used by 10.4). `drumfactor` could serve a later track as an
   n ≤ 32 factor. Chosen: `exports: []` for every job except 10.3, so no other Bureau stand-in
   is needed.
10. **The suite guideline.** 10.6's TIME is 6.7 million cycles, 90 % of them drum cycles.
    Chosen: keep it, and note it in the job file.
11. **`acc`** is not offered in the track. It would add an extended-precision lesson unrelated
    to the drum, and the 10.6 controls were not piloted with it.

### Still open after review

The third round was the last. Its findings were fixed in the text (§11), but these were not
re-reviewed, and some rest on the reviewer's measurements rather than the pilot's:

1. **Not re-piloted here, taken from review round 3:** the 1 × 8 register block in 13 names
   (61 %), the two-row alternating band with reversed operands (97 %), eight named sums per row
   in 10.3 (21,216), block Gram–Schmidt twice in 10.6 (groups of 4 and 8), the 10.5 pivot
   switch (18 of 200 failures), the fresh-deck headroom figures for 10.5 (10 of 200 above 70 %;
   the snake-in-panel variant ≤ 65 %), the offset-view cost of `eight` (136,416), and the native
   probe (307 against 107). The chapter agent should add them to `solutions` and re-measure.
2. **10.5's allowance does not force panels against every heuristic.** Narrow or switched pivot
   searches can pass the shipped decks; only accuracy on fresh decks exposes them. Owner's call
   whether that is acceptable for a ★ job (item 5 above).
3. **10.6's allowance forces batched projections done twice, not CGS2 specifically**; block
   Gram–Schmidt twice with groups of 4 is borderline (94 %).
4. **Engine requirements the pilot does not demonstrate:** native suspension, untraced
   accounting, immediate-line restoration and the test-only event sink. They are specified
   (§2.2, §2.4, §8) and must be tested in the engine.
5. **Driver-published inspection state** for 10.6's heat view is a new platform capability
   (§8.6); its API is for the platform agent to design.
6. **The fixtures are the engine's present behaviour**, including its asymmetries (a masked
   parameter rejects a slice when formed; an unmasked one finds masked cells cell by cell). If
   the syntax change alters any validation point, the fixtures and the miss counts must be
   updated together.

---

## 11. Review log

**Round 1 (Codex, high effort).** Nineteen findings. What was done for each:

1. **The hard cap hid the teaching observations.** Fixed by the allowance with a runaway
   ceiling (§2.5).
2. **10.5 passed without panels** (rows in about 96 named numbers, plus alternating direction).
   Fixed with the register limit (§2.6).
3. **10.6 passed with modified twice** (v in 64 names, alternating). Fixed with the register
   limit, and n raised to ≤ 128.
4. **Wilkinson's growth matrix broke 10.5's accuracy contract.** The family bounds growth.
5. **The 10.1 tolerance failed on a legal ledger.** The tolerance is now 4 %, above γ₆₃.
6. **A legal 10.6 column was mis-normalised.** See round 2, finding 2.
7. **Touch-order wording.** Rewritten with fixtures (§2.3–2.4).
8. **The pilot did not evict on driver loads.** The harness now evicts.
9. **Snake controls.** Added to every job; 10.2 and 10.6 resized, 10.4's allowance tightened.
10. **10.6's generator did not enforce the printed bounds.** See round 2, finding 2.
11. **The checkers did not enforce two promises.** The largest-pivot requirement is removed;
    10.6 is checked after every call.
12. **Wrong working sets and traversal counts.** Corrected.
13. **The one-column and arithmetic-intensity claims.** Restated.
14. **Natives and the hooks.** Accounting is suspended inside natives.
15. **Row padding needs a binding amendment.** Listed in §8.1.
16. **The 1.6 contract.** 10.5 has its own explicit contract.
17. **Memos.** In words; memo 2 diagnostic.
18. **Accuracy and library wording.** Restated.
19. **Platform review 23 states, and stale evidence.** View states added; evidence regenerated.

**Round 2 (Codex, high effort).** Thirteen findings, verdict "not ready". The owner's guidance
for the last round: make 10.1–10.4 airtight; for the ★ jobs, keep sound passing controls as
alternatives, state what each allowance forces, and reshape contracts only where cheap; screen
distribution-defined families rather than claim guarantees; make the fixtures complete. What
was done:

1. **10.6 passed with modified twice by transposing tiles of a writable Q** (15 names, every
   deck). Q is now read-only, with the new column returned in v and R's column in c; the driver
   assembles both (§4, 10.6). Writing Q does not compile. The allowance was refitted to the new
   contract (intended 58–61 %; best accurate control 1.50×).
2. **10.6's family contained orientations on which the intended program fails** (one large entry
   and 127 small ones; ERROR 6.02). Random decks are now screened by a 4-digit reference; the
   counterexample is rejected; no guarantee over every orientation is claimed. Codex's balanced
   sum of squares was not adopted: it would add a summation lesson foreign to the drum, and the
   screen removes the failing region from the decks.
3. **10.5's growth bound admitted a well-conditioned matrix on which the intended program fails**
   (ERROR 3.22). Random decks are now screened by the Bureau's elimination at 4 digits; the matrix
   is rejected; the claim is now a screened frequency.
4. **10.5 passed with immediate updates, 8 held pivot-row entries and a 3-row pivot search.** Kept
   as a listed control. A new hand deck, *pivot far below*, rejects it on accuracy (ERROR 30.2);
   the same schedule with a full pivot search fails the allowance at 1.15×. §4 states what the
   allowance does and does not force.
5. **10.6's prefix checker discarded non-finite measurements**, so a corrupted early output could
   be repaired later. Now a non-finite measurement fails the deck at that call; with the
   read-only Q the repair is impossible anyway. A fixture program checks this.
6. **Zero-scale acceptance did not match the printed formulas.** Zero-scale entries must now be
   exactly 0 in 10.1, 10.3 and 10.4, each with a new deck (*a closed account*, *a zero row, a zero
   column*, *zero rows and columns*).
7. **The pilot charged misses after the run and did not implement the ceiling or the verdict
   fields.** The harness now charges each miss at once and stops at 5 × the allowance; three
   controls stop there and are reported as uncapped measurements. §2.5 gives one schema, the
   result fields, the check fallback that keeps ERROR (verified against `normalizeCheck`), and
   the curriculum-test change. The card says "up to five times the allowance".
8. **Register counting was ambiguous and the pilot's regex undercounted.** The count is now the
   compiler's scalar symbol table (parameters, dimension names, assigned names); the pilot uses
   it. Expected compile failures go in `job.rejects`.
9. **10.6's traffic explanation was wrong (3,968 fetches is 15.5 tables, not 30), and per-call
   counters were not persisted.** The memo now counts 3,840 fetches, 15 times Q, under the new
   contract; per-call counts are in the deck result with routine and completion (§8.3).
10. **The four-register snake passes when its leftover alternates too.** Listed as a passing
    alternative (97 %).
11. **Fault validation points were unspecified.** §2.3 states them and §2.4 gives fixtures
    F15a–F16b measured on the engine.
12. **Titles and a memo gave the method away.** Renamed 10.3, 10.5 and 10.6; 10.6's memo 2 now
    describes the dependency and the column walk only.
13. **Local slips.** 78 lines in 10.4's memo; 10.2's snake explanation (about 25 lines survive)
    and memo 1 qualified; the intensity ratio counts A only (9.6 per number overall); the
    modified-twice maximum is 0.44; 10.3's family is |a| ≤ 10; 10.6's hand-deck exceptions stated.

**Round 3 (Codex, high effort; the last).** Thirteen findings; verdict "conditionally approve the
track and its core ladder", subject to the fixture, telemetry, 10.6 display and teaching-contract
issues. What was done:

1. **Validation points that change miss counts were missing** (a masked parameter, compound
   assignment into a masked row, length mismatches, matrix address order). §2.3 now states them,
   and fixtures F17a–F18d, measured on the engine, cover them.
2. **The fixtures accepted FIFO as LRU.** F19 discriminates (34 misses against FIFO's 35, with
   the evicted line asserted). F16c asserts the line id. `fixtures.txt` now holds every ordered
   list in full. A test-only event sink is specified for untraced runs.
3. **The pilot lost each deck's first call record.** Fixed: recording starts before the first
   call, and records carry `completed`. F14 shows both records.
4. **10.6's heat view had no data source**, since memory holds the Q loaded before the call. The
   driver now publishes the committed prefix as free inspection state (§4, 10.6; §8.6).
5. **A non-finite measurement was latched but the driver went on.** The driver now stops at once;
   the fixture program makes one call and reports call 0.
6. **10.6's card text would have named the reference method.** The screen's method is now
   author-facing only, with the card sentence given.
7. **"Every blocking that fits passes" was false** (strips of 2 fit and fail at 1.44×), and the
   offset view of `eight` costs far more. The lesson is now "fit, and do enough work per fetch";
   strips of 2 are a listed control; the library entry is scoped to aligned strips.
8. **More 10.4 alternatives pass**, including a 1 × 8 register block in 13 names. Listed; the
   register-block rejects are restricted to the sources tested.
9. **More ★ alternatives:** block Gram–Schmidt twice passes 10.6; a pivot-search switch passes
   10.5's shipped decks and fails 9 % of fresh ones. Listed, and "what the allowance forces"
   narrowed in both jobs.
10. **Fresh 10.5 decks can put the intended above 70 %.** The chapter agent must check the
    shipped decks, or ship the snake-in-panel variant as the reference intended.
11. **Contract slips.** The register count includes every job dimension; the pilot's result now
    has `checkOk`, `ok` and `overAllowance`; F9 is spelled `v[1:] = v[:n-1]`; a fault inside a
    statement takes precedence over the ceiling, and the card says "about five times".
12. **The ladder overstated what earlier solutions fail.** Now "the canonical solution fails",
    with the two early-passing alternatives named.
13. **Numbers.** γ₂₄ < 0.0122; 10.3's scalar and dot naives separated (88,416 and 88,224;
    13,152 and 13,128); 10.3's register alternative relabelled; the 32 × 32 square's failure
    explained by its working set; *tiny corner* gives ERROR 0.00095 with exchanges and is a
    hand-deck exception; growth "at most 8"; classical once ≥ 5.49; the claim that κu ≤ 0.5
    meets the Giraud–Langou–Rozložník assumption is withdrawn.
