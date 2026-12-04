# Track 9 · Patterns

**Machine:** Mark III, 6 significant digits. **Chapter:** `track: 'patterns'`, `after: [2]`; jobs 7–9
carry `after: [6]`. **Entry point:** LISTS.

At the start of the track the player stores every matrix as a full table and pays for every zero. By
the end they can keep a matrix as lists of its nonzero entries. They can multiply by it either way
round, factor it inside its envelope, and renumber the unknowns so that the envelope is small. They
can choose an elimination order by the fill it causes and keep a good order when pivots are weak.
When no factor fits, they solve with conjugate directions and a cheap helper, build that helper from
the pattern alone, and repair it when it breaks down. Last, they recover a sealed matrix from a few
products by grouping columns that never share a row. The views throughout are `spy` pictures of the
player's own numbering and of the fill it causes.

All code below is in the NumPy-style, 0-indexed order code of EXPANSION §3. The evidence was run
with today's 1-based engine. Each scratch script holds the 1-based source, and the translation
changes no cycle counts (§3: "integer work is free").

---

## 1. The ladder

| # | job | asked | naive program | deck it fails on, and how that shows | player's sentence | idea | exports | S | views |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **LISTS** | y = A·x from `rowstart`, `col`, `val` | adding into y, or skipping empty rows | "old numbers in y" (y holds 7s, one row is empty): ERROR 1.2·10³ and 1.0·10³ | "Every y[i] must be set, even for a row with no entries." | walk each row's slice into a fresh sum | `listmul` | – | `spy` of A |
| 2 | **OTHER WAY** | y = Aᵀ·x from the same lists | `listmul` (gives A·x) or, for each column, search every list for it | unsymmetric decks give wrong y (ERROR 1.4·10³–4.0·10³); the search hits the stated step limit from n = 20 (1,820 steps; y partly filled in memory) | "Searching for column j costs a pass over all the lists for every j. Each entry already says where it goes." | scatter: `y[col[k]] += val[k]*x[i]` | `othermul` | – | `spy` of A |
| 3 | **ENVELOPE** | factor an SPD A given by lists into storage `w` the size of its envelope; solve three right-hand sides | packed full triangle (fits the small decks) | "plate 10 × 12": `w` index out of range (needs 7,260 cells, has 1,547) | "The factor never reaches left of a row's first entry. Only the span from there to the diagonal needs room." | row-envelope Cholesky; dot products over the overlap of two spans; the solve with Lᵀ subtracts along a row | `envfactor`, `envsolve` | – | `spy` of the factor pattern on A's pattern |
| 4 | **RENUMBER** | solve with own `envfactor`/`envsolve` inside storage 1.7 × a good envelope; return the numbering | number as given | "a chain" (a scrambled path) and every larger deck: `w` out of range. `spy` shows rows reaching back to column 0 | "Neighbours must get nearby numbers." Then, on "the exchange again": "the hub must come last." On "the centre leaf": "start from the far edge." | breadth-first numbering, reversed, from a far edge (repeat breadth-first passes until the depth stops growing) | – | – | `spy` of A as given, and of A in the player's numbering with envelope and fill |
| 5 | **FEWEST NEW ENTRIES** | write a numbering; the Bureau's sparse factor charges for the entries it creates | job 4's reversed breadth-first numbering | the three survey nets go over the cycle limit (69,032 against 53,529 on the first). The fill plot shows a band of new entries all the way down | "Inside the band almost every cell fills. Eliminating an unknown joins all its remaining neighbours, so take the one with fewest." | least degree first, degrees updated as elimination joins neighbours | – | – | `spy` of the player's factor pattern (fill in warning colour); `plot` of new entries per step |
| 6 | **WEAK LINKS** | solve an unsymmetric arrow, exchange last, within 40·n cycles | ARROW's no-exchange elimination; then partial pivoting | no exchanges: "one cut off" ERROR 1.89, "two by two" ERROR 611; partial pivoting: "weaker down the line" over the cycle limit (3,592 uncapped, against 1,600), and the live `spy` shows the exchange row filling | "Swapping every time ruins the arrow. Never swapping loses everything when a station's tie is tiny. Swap only when the pivot is much smaller than what it eliminates." | threshold pivoting: exchange only when \|pivot\| < 0.1 × \|entry below\| | – | **S** | live `spy` of A (relative threshold) |
| 7 | **HELPER** | solve SPD plates with no room for a factor, using a supplied helper `helper(lstart, lcol, lval, r, z)` | Chapter 6's conjugate directions on its own | "copper inlay", "layers", "patchwork": over 1,200 cycles per unknown | "The helper gets close in one call. It should steer the directions, not replace them." | conjugate directions with the helper applied to each residual | `helpsolve` | – | optional `trace` of the true residual at each `listmul` call |
| 8 | **PARTIAL FACTOR** | build the helper: L on the pattern of A's lower half with (L·Lᵀ)ᵢⱼ = Aᵢⱼ wherever Aᵢⱼ ≠ 0 | scale the lower half of A by the square roots of the diagonal | every deck: pattern error 0.12–0.31 against 10⁻⁴ | "Each entry of L·Lᵀ is a dot product of two rows of L. Solve for each entry of L in turn, as in ENVELOPE, but only where A has an entry." | Cholesky restricted to A's pattern (incomplete Cholesky) | `partial` | – | `heat` of \|L·Lᵀ − A\| (log): on the pattern ~10⁻⁶; off it, what was dropped |
| 9 | **BREAKDOWN** | solve trusses with stiff braces within a per-deck cycle limit, building your own helper | `partial` then `helpsolve` | "four joints" and four trusses: `sqrt(-0.167830)` and similar faults, although A is positive definite | "A is positive definite, but what remains after dropping entries is not. Making the diagonal heavier makes it positive again." | shift: factor A + αD (D the diagonal of A), α = 0, then 0.001 doubling until no pivot fails | – | breakdown (labelled: not rounding) | the fault line |
| 10 | **THREE PROBES** | recover a sealed three-diagonal T with at most three `apply` calls | one unit vector per column | "four": `call-quota` fault on the fourth `apply` | "Columns 0 and 3 never touch the same row, so one probe can carry both." | probe with every third column at once | – | – | – |
| 11 ★ | **PROBES BY PATTERN** | recover a sealed matrix of given pattern within a per-deck quota | strides of bandwidth + 1 | quota fault on the plate (21 needed, quota 7) | "Any columns that share no row can go in one probe." | greedy grouping of structurally orthogonal columns | – | – | `spy` of the pattern, coloured by the player's groups |
| 12 ★ | **RANKING** | stationary shares of a citation table with damping 0.85 | power steps that drop papers citing nothing | "uncited ends": the shares sum to 0.30–0.42, not 1, and the check says so | "Papers that cite nothing pass their share to nobody." | spread the lost share evenly each step | – | – | optional `trace` of the sum of shares |

**Ladder honesty.** Jobs 1–5 form one ladder, and each job's difficulty is the reason for the next
idea. Job 2's scatter is the Lᵀ solve in job 3. Job 3's storage rule faults on bad numberings,
which is job 4. Job 4's numbering loses on true fill, which is job 5. Job 6 is a **short branch**.
It reuses the "hub last" ordering, but its matrix is unsymmetric, so job 5's Bureau factor does not
apply to it. Its lesson is that an order and pivoting for stability conflict. Jobs 7–9 are a
**second ladder**. Job 7's storage rule makes every direct method of jobs 3–5 impossible. Job 8
builds what job 7 was given. Job 9's decks make job 8's routine fault. Jobs 10–11 are a **third
short ladder** (sealed matrices). Job 12 is a stand-alone ★. Each kept failing solution is listed
under its job.

### What changed from the §6.1 sketch, and why

- **COLUMN TRIANGLE merged into ENVELOPE.** The Lᵀ solve in row-envelope storage *is* the
  column-stored triangle (subtract each solved unknown times its row, which is a column of Lᵀ). As
  a job of its own it had the same problem as OTHER WAY: a search-based gather costs the same
  cycles. Inside ENVELOPE both pass, and that is honest: the job is about storage, not access
  order. OTHER WAY carries the access-order lesson with a stated step limit.
- **SEPARATOR cut.** The curriculum review asked for it as the non-★ ordering job. At game sizes,
  nested dissection does not beat a reversed breadth-first numbering by enough to be forced (E4,
  below). On 20×20 grids its Bureau charge is 0.52 of the natural order's, against RCM's 0.63. On
  12×12 the figures are 0.66 against 0.70. A cap that RCM misses and ND meets with 70 % headroom
  would need ND ≤ 0.7 × cap < RCM, that is ND/RCM < 0.7. The measured ratios are 0.83 and 0.94.
  Least degree reaches 0.35–0.49 of natural (0.40–0.57 of RCM) and can be forced. So **FEWEST NEW
  ENTRIES becomes non-★** and takes SEPARATOR's place.
- **WEAK LINKS added** (the review's threshold-pivoting S job).
- **BREAKDOWN split out of PARTIAL FACTOR** as its own job. It needs its own family (trusses, not
  plates). It needs a different acceptance measure (§2.9). Its idea (shift) differs from building
  the factor.
- **HELPER is the rung the curriculum review asked for.** The helper is supplied as a native. Its
  L is the Bureau's and is passed as an argument, so the same native works on the player's own L in
  BREAKDOWN.
- **RANKING kept as ★**, framed as a citation index (1955).
- **RENUMBER teaches where to start, not only how to number.** A breadth-first numbering from an
  unknown with few neighbours (the sketch's reverse Cuthill–McKee in its simplest form) fails a
  graph whose lowest-degree unknown sits in the middle. The intended program finds a far start
  first (§2.4).

---

## 2. Jobs

General conventions for all jobs:

- Lists are CSR, 0-based. `rowstart` has n + 1 entries, `rowstart[0] = 0` and
  `rowstart[n] = nz`. A row's entries are in no particular column order unless the card says so.
- Decks are fixed (no `draw`). Every `b` is drawn once at authoring time from uniform(−9, 9) and
  rounded to 6 digits.
- "ERROR" is quantity / tolerance as in JOB-AUTHORING. The intended solution reaches ERROR ≤ 0.5
  and stays within 70 % of each cycle cap. Storage sizes, step limits and call quotas are
  **rules** stated on the card. They are exempt from the 70 % rule, as hard quotas are under §4.2.
  For each one, the margin between the intended program and the rule is given in numbers.

### 2.1 LISTS

- **Returned.** `listmul(rowstart, col, val, x, y)`: y = A·x. `x` is read-only; `y` is overwritten
  in full.
- **Input family.** n ≤ 400, nz ≤ 4 000, **at most 20 entries in any row and in any column**.
  Empty rows allowed, entries in any order within a row, A need not be symmetric. Every nonzero
  entry of A and of x has magnitude in [10⁻⁶, 10⁶], so no product can underflow or overflow (the
  third review showed that a 10⁻³⁰⁰ entry gives a product the machine flushes to 0, which no
  program could return correctly).
- **Acceptance.** Row by row, |yᵢ − (A·x)ᵢ| / Σⱼ|Aᵢⱼxⱼ| ≤ 10⁻³. Where Σⱼ|Aᵢⱼxⱼ| = 0 (an empty row,
  or a row whose products are all zero), yᵢ must be exactly 0, which straight accumulation gives.
  Why the degree bound and this tolerance: on the Mark III u = 5·10⁻⁶, and recursive summation of
  d products (each product rounded once) has relative error at most about (d + 1)·u. With d ≤ 20
  that is ≤ 1.05·10⁻⁴, about a tenth of the tolerance. (The first draft used 10⁻⁴ with
  u = 5·10⁻⁷; the second review caught the wrong u. At 10⁻⁴ the worst case would sit on the
  tolerance.) Without the bound the contract is false: the review's 400-term row (1 followed by 399
  copies of 4.9·10⁻⁶) accumulates to 1 and gives ERROR 1.95 even at 10⁻³. The intended solution
  reaches ERROR ≤ 0.0051 (E1, E1b: worst row 5.1·10⁻⁶).
- **Decks (E1, E1b).**

  | deck | what it is for |
  |---|---|
  | "three by three, an empty row" ([[2,0,1],[0,0,0],[4,5,0]], nz = 4) | small enough to read the lists by hand |
  | "old numbers in y" (n = 4, y holds 7s, row 2 empty) | adding into y fails (ERROR 1.2·10³); skipping empty rows fails (ERROR 1.0·10³) |
  | "random, n = 20 / 60 / 200" (nz = 71 / 233 / 990; unsymmetric) | the sizes the later jobs use |
- **Limits.** Cycles: none stated. The intended solution costs 2·nz (8, 142, 466 and 1,980).
- **Memory.** `rowstart` (int, n + 1), `col` (int, nz), `val` (nz), `x` (n), `y` (n).
- **Intended.**

  ```python
  def listmul(rowstart, col, val, x, y):      # n = len(x), nz = len(col)
      for i in range(n):
          s = 0.0
          for k in range(rowstart[i], rowstart[i + 1]):
              s += val[k] * x[col[k]]
          y[i] = s
  ```
- **Half-repairs.** Adding into y without clearing it, and skipping empty rows, both fail "old
  numbers in y" (E1b).
- **Views.** `spy` of A built from the lists.

### 2.2 OTHER WAY

- **Returned.** `othermul(rowstart, col, val, x, y)`: y = Aᵀ·x from A's row lists.
- **Memory.** As in LISTS, and no scratch.
- **Input family.** As in LISTS (including the bound of 20 per row and per column), with
  structurally **unsymmetric** patterns. If Aᵢⱼ ≠ 0 then
  Aⱼᵢ is usually absent, so a gather that searches only the symmetric pattern cannot pass.
- **Acceptance.** As in LISTS, for Aᵀ.
- **Limits.** A stated **step limit of 20·(n + nz) per deck**: the card's rule, enforced as the
  deck's `stepCap` (engine §7.3, already supported per deck). Cycles are not limited. Integer work
  is free in cycles, so cycles cannot force scatter. The deferred review's point 14 is answered by
  the step limit.
- **Evidence (E1, engine, 6 digits).** Steps per (n + nz) on the four LISTS decks (n = 3, 20, 60,
  200; the 3 × 3 has nz = 4):

  | program | steps / (n + nz) | verdict at 20·(n + nz) |
  |---|---|---|
  | scatter (intended) | 3.3 / 2.5 / 2.4 / 2.3 | passes, ≤ 17 % |
  | build the transpose lists, then gather (counting sort; needs three int arrays of scratch) | 11.6 / 9.8 / 9.6 / 9.5 | would pass at ≤ 58 %, but the job gives no scratch, so it is not available |
  | gather by searching all lists for each column | 8.6 / 41.7 / 121.6 / 401.5 | fails from n = 20 (3,793 steps against 1,820; 477,792 against 23,800 at n = 200) |
  | `listmul` (job 1) | 2.3–3.1 | wrong answer, ERROR 1.4·10³–4.0·10³ (at 10⁻³) |

- **Intended.**

  ```python
  def othermul(rowstart, col, val, x, y):     # n = len(x)
      y[:] = 0
      for i in range(n):
          for k in range(rowstart[i], rowstart[i + 1]):
              y[col[k]] += val[k] * x[i]
  ```
- **The failing deck teaches.** The search stops at the limit on "random, n = 20" with the fault
  "over the step limit for this job: at most 1,820 steps" (§3, platform need P1). The memory panel
  shows y filled only up to the column the search had reached when the steps ran out. (The full
  count, 3,793, was measured with the cap lifted and is not something the player sees.) The player's sentence: "Searching for column j costs a pass over all the lists for
  every j. Each entry already says where it goes."
- **Kept failing solution:** `listmul` from LISTS.

### 2.3 ENVELOPE

- **Returned.** `envfactor(rowstart, col, val, w, iw, jw)` stores in `w` the Cholesky factor L of
  an SPD A given by lists (both halves present), in the card's layout: `iw[i]` is the first column
  of row i of L, `jw[i]` the position in `w` of that first entry, and row i occupies
  `w[jw[i] : jw[i] + i − iw[i] + 1]`, ending with the diagonal. `envsolve(w, iw, jw, b, x)` then solves A·x = b using only what `envfactor` left. In
  `envsolve`, `w`, `iw` and `jw` are read-only. The driver calls `envfactor` once and `envsolve`
  three times, for three right-hand sides.
- **Input family.** Symmetric, n ≤ 400, diagonal present, values to 6 digits, and **every row
  dominated by its diagonal by at least 1 %**: aᵢᵢ ≥ 1.01·Σⱼ≠ᵢ|aᵢⱼ|. "SPD" alone is not enough:
  the review's [[9, 5], [5, 2.77778]] is SPD (determinant 2·10⁻⁵), but L₂₁ rounds to 1.66667 and
  the last pivot to sqrt(−0.00001). For a diagonally dominant matrix every exact pivot keeps the
  1 % margin (Schur complements of a diagonally dominant matrix stay dominant), and 6-digit
  rounding moves a pivot by far less than that. This is an argument, not a proof. The evidence is
  E2d: 306 random members at the minimum margin (n from 2 to 400, row spans up to n, off-diagonal
  magnitudes spread over six decades, both signs, stars with the hub first and last), plus the
  second review's "long tiny star" (n = 400, hub last, one tie of 1 and 398 ties of 4.9·10⁻⁶,
  so the hub's dot product is 399 terms long). The intended program passes all 307 at the
  tolerance below; the worst is the star, at ERROR 0.039.
  The **storage rule**: `w` has ns = profile(A) + n cells on the large decks, where
  profile(A) = Σᵢ (i − fᵢ + 1) and fᵢ is the first column of row i. The small decks have
  ns = n(n + 1)/2.
- **Acceptance.** Two parts.
  1. **The factor (structural).** Read through the card's layout, `w` must hold L with
     max over the envelope of |(L·Lᵀ − A)ᵢⱼ| / √(aᵢᵢaⱼⱼ) ≤ 10⁻²; otherwise "w does not hold the
     factor: (L·Lᵀ − A) reaches 12.3 of the diagonal". The third review showed why: a factor-free
     SOR solver (relaxation 1.15, A's envelope and reciprocal diagonals in `w`) passed every deck
     within the caps (plate 51,010 / 68,700 cycles). Piloted on the five E2c decks: the intended
     factor's error is ≤ 5.9·10⁻⁶; the Gauss–Seidel control (A copied into `w`) fails every deck
     with errors 3.5–44.9. Not yet run on the E2d stress set.
  2. **The solves.** `scaledResidual` (ref.js, ‖b − Ax‖∞ / (‖A‖∞‖x‖∞ + ‖b‖∞)) ≤ 10⁻², the worst of
     the three solves. Why so loose: a row of L can be 400 entries long, and a w-term dot product in
  6 digits loses up to about w·u = 400 · 5·10⁻⁶ = 2·10⁻³ relative to the sum of the magnitudes of
  its terms. The first draft's 10⁻⁴ was below that bound, and the second review's long tiny star
  showed it: the hub's 399 tiny products are each lost against the leading 1, and the intended
  program reached ERROR 3.90 (quantity 3.9·10⁻⁴). At 10⁻² the bound sits a fifth of the way to
  the tolerance. The job's lesson is storage, not accuracy, and every wrong program in the table
  below still fails by a wide margin.
- **Decks (E2, E2c).**

  | deck | n | nz | profile | packed n(n+1)/2 | ns | for |
  |---|---|---|---|---|---|---|
  | "three by three" | 3 | 7 | 5 | 6 | 6 | a hand case; the packed triangle fits |
  | "a long reach" | 4 | 8 | 7 | 10 | 10 | row 3 reaches column 0 past two zero rows: the overlap start matters |
  | "ragged, n = 10" | 10 | – | – | 55 | 55 | packed fits |
  | "one unknown" | 1 | 1 | 1 | 1 | 1 | edge |
  | "plate 10 × 12" (conductances 1 and 4, diagonal × 1.01: a leaking plate) | 120 | 556 | 1,427 | 7,260 | 1,547 | the storage rule bites |
  | "ragged, n = 150" | 150 | 2,888 | 2,026 | 11,325 | 2,176 | uneven spans |
  | "ragged, n = 60" | 60 | 554 | 403 | 1,830 | 463 | uneven spans |

- **Limits.** The per-deck cycle cap is ⌈intended / 0.6⌉: "plate 10 × 12" 68,700,
  "ragged, n = 150" 102,500, "ragged, n = 60" 16,600. Small decks get 2,000.
- **Memory.** Lists in; `w` (ns), `iw`, `jw` (int, n); `b`, `x` (n). There is no other scratch,
  and `envsolve` has no scratch at all, so conjugate directions cannot run inside `envsolve`.
- **Intended.** Row i of L is kept in `w[jw[i] : jw[i] + i − iw[i] + 1]`, starting at its first
  column `iw[i]`.

  ```python
  def envfactor(rowstart, col, val, w, iw, jw):     # n = len(iw), ns = len(w)
      pos = 0
      for i in range(n):
          f = i
          for k in range(rowstart[i], rowstart[i + 1]):
              if col[k] < f:
                  f = col[k]
          iw[i] = f
          jw[i] = pos
          w[pos : pos + i - f + 1] = 0
          pos = pos + i - f + 1
          for k in range(rowstart[i], rowstart[i + 1]):
              if col[k] <= i:
                  w[jw[i] + col[k] - f] = val[k]
      for i in range(n):
          fi = iw[i]
          for j in range(fi, i):
              lo = max(fi, iw[j])
              s = w[jw[i] + j - fi]
              if lo < j:
                  s -= dot(w[jw[i] + lo - fi : jw[i] + j - fi], w[jw[j] + lo - iw[j] : jw[j] + j - iw[j]])
              w[jw[i] + j - fi] = s / w[jw[j] + j - iw[j]]
          s = w[jw[i] + i - fi]
          if fi < i:
              s -= dot(w[jw[i] : jw[i] + i - fi], w[jw[i] : jw[i] + i - fi])
          w[jw[i] + i - fi] = sqrt(s)

  def envsolve(w, iw, jw, b, x):                    # n = len(b)
      for i in range(n):
          fi = iw[i]
          s = b[i]
          if fi < i:
              s -= dot(w[jw[i] : jw[i] + i - fi], x[fi:i])
          x[i] = s / w[jw[i] + i - fi]
      for i in range(n - 1, -1, -1):
          fi = iw[i]
          x[i] = x[i] / w[jw[i] + i - fi]
          if fi < i:
              x[fi:i] = x[fi:i] - x[i] * w[jw[i] : jw[i] + i - fi]
  ```
- **Evidence (E2, E2c, engine).**

  | program | three by three | a long reach | plate 10 × 12 | ragged 150 | ragged 60 |
  |---|---|---|---|---|---|
  | intended, one factor + three solves: cycles | 132 | 182 | 41,182 (60 %) | 61,444 (60 %) | 9,932 (60 %) |
  | intended: ERROR (at 10⁻²) | 1.5·10⁻⁴ | 1.5·10⁻⁴ | 3.2·10⁻⁴ | 5.8·10⁻⁵ | 9.7·10⁻⁶ |
  | packed full triangle (one solve, E2) | passes | passes | fault: `w` out of range | fault | fault |
  | dot product starting at row i's first column for both rows (bug) | – | ERROR 12 | fault `sqrt(-43.66)` | – | – |
  | copy A into `w`, Gauss–Seidel sweeps in `envsolve`, stop when the largest change ≤ 10⁻⁶ of the largest unknown (control) | 1,054 | 1,008 | step cap (5 M steps, 1.67 M cycles) | 231,012: over cap | 60,996: over cap |
  | the same control, stop at 3·10⁻² (its cheapest stop that passes the plate's accuracy) | 403 | 378 | **218,520**, 3.2 × the cap (ERROR 0.99) | 77,004 (passes) | 10,764 (passes) |
  | the same control, stop at 10⁻¹ | 310 | 336 | **91,050** and ERROR 3.0 | 59,892 (passes) | 10,764 (passes) |

  The Gauss–Seidel control is the strongest factor-free program that fits the memory. On
  diagonally dominant ragged decks it needs only 6–10 sweeps (float64, E2b, its own draw of the
  same generator), but in the engine each sweep also pays for reading column i out of the rows
  below. At a tight stop it ends 3.8 and 6.1 times over the intended cost on the ragged decks, and
  the plate needs 129 sweeps. With the loose acceptance a player can stop early, and then the
  ragged decks pass (rows 2–3 of the control, E2c rerun at 10⁻²). The plate does not, at any
  stop: the 1 % leak makes its sweeps converge slowly. Cycles alone do not force the factor,
  though: the third review's SOR passes within the caps. The factor check does.
  Conjugate directions need scratch vectors that `envsolve` does not have. The packed
  triangle and the bug were run with ns = profile (E2). They only get more room at profile + n,
  and the packed triangle still needs 7,260 cells.
- **Gather or scatter in the Lᵀ solve.** A gather that searches the later rows for column i costs
  the same multiply-adds, and searching is free in cycles. It was not run separately. Its steps are
  about n²/2 per solve (7,200 on the plate), far below the default cap, so it would pass. That is
  acceptable (see "What changed").
- **Views.** `spy` with cells = the pattern of L (the Bureau computes it symbolically from A's
  pattern) and base = the pattern of A. The fill shows in the warning colour and never leaves the
  envelope.
- **The failing deck teaches.** On "plate 10 × 12" the packed program faults with an index out of
  range for `w` (E2). The spy shows L's rows starting where A's rows start. Player's
  sentence: "The factor never reaches left of a row's first entry; only the span from there to the
  diagonal needs room."

### 2.4 RENUMBER

- **Returned.** `rsolve(rowstart, col, val, b, x, p, …)`: x solves A·x = b. `p` is the numbering
  used: `p[r]` is the old index of the unknown numbered r. `p` must be a permutation of 0 … n−1,
  and the check verifies this.
- **Input family.** Connected weighted graph Laplacians (weights in [0.5, 3]) with the diagonal
  raised to at least 1.02 × the row's off-diagonal sum (and at least that sum + 0.2), n ≤ 400,
  numbered at random. So the family is inside ENVELOPE's 1 % dominance under any numbering, since
  renumbering permutes rows and columns together. Storage, per deck: ns = ⌈1.7 × max(P_RCM,
  P_int)⌉, where P_RCM is the profile under reverse Cuthill–McKee from a pseudo-peripheral start
  (neighbours taken in order of degree) and P_int the profile under the intended program below
  (neighbours taken in list order). Both are computed by the author and not shown. So both
  numberings use at most 1/1.7 = 59 % of ns on every deck, by construction. The first draft used
  P_RCM alone; the third review built a tree (n = 72, one unknown with 41 neighbours) on which the
  intended program needs 645 cells against RCM's 297, so a rule tied to RCM alone was not a
  contract the intended program could meet.
- **Acceptance.** Three separate parts. This answers feasibility review point 12: validity,
  quality and numerical correctness are separate, and only the last is a tolerance.
  1. **Validity.** `p` is a permutation; otherwise a structural failure, "p must list each
     unknown once".
  2. **Quality, as a rule.** profile(PAPᵀ) ≤ ns for the returned `p`; otherwise a structural
     failure, "your numbering needs 7,811 cells; w has 3,234". This check stops a program that
     solves with a good private numbering and returns another. It was piloted: such a program
     fails the five decks it can solve with that message (E3b).
  3. **Accuracy.** `scaledResidual` ≤ 10⁻², ENVELOPE's tolerance, for the same reason (rows of
     the factor up to 400 long).

  There is **no score on envelope size**, so the discrete measure never enters ERROR.
- **Library edges.** `envfactor` and `envsolve` from ENVELOPE (same track). Their card: symmetric
  with 1 % row dominance, both halves present, n ≤ 400, ns ≥ profile, any in-row order. The
  player's renumbered lists meet all of it. The Bureau stand-ins for the two routines charge
  1.3 × the intended cycles. (Whether a player's program still fits each cap when composed with
  the stand-ins, run in the engine at 6 digits, is not yet piloted: see Open questions.)
- **Memory (neutral, generous).** `w` (ns); `iw`, `jw` (int, n); `ia` (int, n + 1); `ja` (int,
  nz); `va` (nz); `ka`, `kb` (int, n); `u`, `v` (n); `p` (int, n, out).
- **Decks and evidence (E3b, engine, `NSX=1.7 NSRULE=max`).** Envelope sizes (profiles):

  | deck | n | nz | RCM | ns | given | forward BFS from fewest neighbours | reversed, from fewest neighbours (v1) | reversed, from a far edge (intended) | intended uses |
  |---|---|---|---|---|---|---|---|---|---|
  | "a chain" | 12 | 34 | 23 | 40 | 48 | 23 | 23 | 23 | 58 % |
  | "the exchange again" | 40 | 118 | 79 | 135 | 514 | **782** | 79 | 79 | 59 % |
  | "survey net, n = 144" | 144 | 914 | 1,858 | 3,234 | 7,811 | 2,020 | 1,798 | 1,902 | 59 % |
  | "survey net, n = 200" | 200 | 1,282 | 2,270 | 3,895 | 14,564 | 2,502 | 2,291 | 2,291 | 59 % |
  | "feeders, n = 219" | 219 | 673 | 3,611 | 6,860 | 11,398 | **7,890** | 4,241 | 4,035 | 59 % |
  | "the centre leaf, n = 325" | 325 | 1,551 | 4,372 | 7,596 | 33,951 | **8,206** | **8,164** | 4,468 | 59 % |

  - "a chain" is the rung: a scrambled path, where renumbering can be seen by hand.
  - "the exchange again" is ARROW's star, scrambled. Forward BFS puts the hub first and faults.
  - The survey nets are triangulated nets.
  - "feeders" is a 4 × 4 grid with trees hanging off it. Forward BFS fails here too.
  - "the centre leaf" is an 18 × 18 grid with one extra unknown hanging off its centre. That leaf
    has the fewest neighbours (one), so v1 starts there, and its breadth-first levels are diamonds
    growing from the middle of the grid, twice as wide as levels grown from a corner. The second
    review found this case.

  | program | chain | exchange | net 144 | net 200 | feeders | centre leaf |
  |---|---|---|---|---|---|---|
  | intended: cycles | 302 | 1,030 | 43,308 | 45,434 | 120,214 | 101,636 |
  | intended: ERROR (at 10⁻²) | 2.4·10⁻⁴ | 2.8·10⁻⁵ | 2.4·10⁻⁴ | 3.0·10⁻⁴ | 7.3·10⁻⁵ | 4.0·10⁻⁴ |
  | v1: reversed BFS from an unknown with fewest neighbours | passes | passes | passes | passes | passes | `w` out of range |
  | forward BFS | passes | `w` out of range | passes | passes | `w` out of range | `w` out of range |
  | as given | `w` out of range | out of range | out of range | out of range | out of range | out of range |
  | solve with v1's numbering, return `p` = as given | numbering check fails | fails | fails | fails | fails | `w` out of range |

  The failing controls need 1.07–5.8 × ns. The per-deck cycle cap is ⌈1.3 × intended / 0.6⌉ and
  forces nothing. The factor 1.3 is there so that a player who uses the Bureau's stand-ins for
  `envfactor`/`envsolve` (charged at 1.3 × the intended cycles) still stays within 60 % of it.
- **How far the intended numbering strays from RCM (E3c, float64 profiles only).** 200 random
  connected graphs up to n = 400 (triangulated nets, grids with 1–3 leaves hung at random places,
  feeder trees and random geometric graphs, each numbered at random): the intended profile never
  exceeded 1.7 × RCM, and at worst was 1.26 × RCM. The third review's tree reaches 2.2 × RCM
  (E3b with `TREE=1`). That is why ns now takes the larger of the two; with that rule the tree's
  ns is 1,097, the intended program passes it at 59 %, and forward BFS still fails it.
- **Intended.**

  ```python
  def rsolve(rowstart, col, val, b, x, p, w, iw, jw, ia, ja, va, ka, kb, u, v):   # n = len(b)
      s0 = 0                                  # find a start at the far edge: repeat
      depth = -1                              # breadth-first passes until the depth stops growing
      for rnd in range(n):
          kb[:] = 0                           # kb[j] = level of j, counting from 1; 0 = not reached
          ka[0] = s0
          kb[s0] = 1
          head = 0
          tail = 1
          while head < tail:
              i = ka[head]
              head += 1
              for k in range(rowstart[i], rowstart[i + 1]):
                  j = col[k]
                  if kb[j] == 0:
                      kb[j] = kb[i] + 1
                      ka[tail] = j
                      tail += 1
          d = kb[ka[tail - 1]]
          if d <= depth:
              break
          depth = d
          c = ka[tail - 1]                    # among the farthest, the one with fewest neighbours
          for t in range(tail):
              j = ka[t]
              if kb[j] == d and rowstart[j + 1] - rowstart[j] < rowstart[c + 1] - rowstart[c]:
                  c = j
          s0 = c
      kb[:] = 0                               # the numbering: breadth-first from s0
      ka[0] = s0
      kb[s0] = 1
      head = 0
      tail = 1
      while head < tail:
          i = ka[head]
          head += 1
          for k in range(rowstart[i], rowstart[i + 1]):
              j = col[k]
              if kb[j] == 0:
                  kb[j] = 1
                  ka[tail] = j
                  tail += 1
      for t in range(n):                      # reversed: the last reached gets number 0
          kb[ka[t]] = n - 1 - t
      pos = 0
      for r in range(n):
          i = ka[n - 1 - r]
          p[r] = i
          ia[r] = pos
          for k in range(rowstart[i], rowstart[i + 1]):
              ja[pos] = kb[col[k]]
              va[pos] = val[k]
              pos += 1
          u[r] = b[i]
      ia[n] = pos
      envfactor(ia, ja, va, w, iw, jw)
      envsolve(w, iw, jw, u, v)
      for j in range(n):
          x[j] = v[kb[j]]
  ```

  The family is connected, so one breadth-first pass reaches every unknown. (v1, the kept
  failure, differs only in its first block: it starts from any unknown with fewest neighbours.)
- **Rung.** "a chain" is twelve unknowns in a path, numbered at random. The spy of the given
  numbering is a scatter; any walk along the path gives a three-diagonal picture. That is the idea,
  visible at n = 12. "the exchange again" then makes reversal necessary: the hub of a star must be
  numbered last. The player met this in Chapter 2's ARROW, so it is a reminder, not a new idea.
  "the centre leaf" is the third step: its spy in v1's numbering shows a band twice as wide as it
  need be, with the leaf's row at the bottom right.
- **Views.** `spy` "as given" (cells = A). `spy` "your numbering" (cells = PAPᵀ from `p`,
  base = PAPᵀ's pattern, plus the envelope's fill cells from the symbolic factor in the warning
  colour). Each shows its envelope size against ns. The second view reads `p` from memory, so it
  shows the numbering whenever `p` has been written (a snapshot, as review-platform finding 8
  allows: it does not sweep anything). This answers "spy after renumbering": the base is computed
  from the player's `p` (job code, no platform change).
- **The failing deck teaches.**
  - "a chain": "slice out of range for w" (it needs 48 cells, has 40). The as-given spy shows rows
    reaching far back. Player's sentence: "Neighbours must get nearby numbers."
  - "the exchange again", after forward BFS: "the hub must come last".
  - "the centre leaf", after v1: out of range (it needs 8,164 cells, has 7,596). Player's
    sentence: "Start from an unknown at the far edge, not merely one with few neighbours: go as far
    as you can, and from there as far again."
- **Kept failing solutions:** forward BFS (fails "the exchange again", "feeders" and "the centre
  leaf"), and v1 (fails "the centre leaf").

### 2.5 FEWEST NEW ENTRIES

- **Returned.** `order(rowstart, col, val, p, g, deg, e, nb)` writes a numbering `p` (as in
  RENUMBER). The driver then calls the Bureau native `bureausolve(p, b, x)`.
  - **What it computes.** The Bureau's solve: a float64 reference solve of A·x = b, with x
    rounded to 6 digits. It does **not** run a rounded sparse Cholesky; the accuracy of the result
    is not part of this job's lesson.
  - **What it charges.** A tariff: the cycles a column sparse Cholesky of PAPᵀ plus two triangular
    solves would cost at the machine's prices (sqrt 8, divide 4, multiply-subtract 2). The tariff
    is computed symbolically from `p` in `cost(io)`, before the native runs:
    `charge = Σₖ [8 + 4cₖ + cₖ(cₖ + 1)] + 4·Σₖ cₖ + 8n`, where cₖ is the number of off-diagonal
    entries in column k of the factor of PAPᵀ.
  - The card says both in words: "the Bureau's machine solves exactly and bills you for the
    entries your order makes it create".
  - A `p` that is not a permutation faults: "p is not a numbering: every unknown must appear
    once".
- **Input family.** SPD graph Laplacians (as in RENUMBER) of triangulated survey nets, scrambled;
  n ≤ 330.
- **Acceptance.** `scaledResidual` ≤ 10⁻⁴. The Bureau's reference solve always meets it (ERROR
  ≤ 0.0072 in E5b), so in practice the job is decided by validity and the cap. The quality is
  forced by the **cycle cap**, which here is a TIME cap on the Bureau's charge, so the 70 % rule
  applies and is met (below). The player's ordering is integer work and costs no cycles. This is
  intended: the cap measures the consequence of the order (fill), not the data structure used to
  find it.
- **Decks and caps (E5b, engine run with exactly these caps; the given numbering faults
  "over the cycle limit" on all five decks).**

  | deck | n | given | RCM | job 4's numbering | least degree (intended) | cap | intended / cap |
  |---|---|---|---|---|---|---|---|
  | "wheel of 8" (rung) | 9 | 672 | 392 | 392 | 392 | 588 (1.5 × least degree) | 67 % |
  | "net 6 × 6" (rung) | 36 | 8,004 | 3,430 | 3,348 | 2,560 | 3,840 | 67 % |
  | "survey net 14 × 14" | 196 | 361,452 | 71,372 | 69,032 | 34,030 | 53,529 (0.75 × RCM) | 64 % |
  | "second net 14 × 14" | 196 | 253,330 | 79,044 | 77,682 | 31,520 | 59,283 | 53 % |
  | "survey net 18 × 18" | 324 | 947,418 | 184,064 | 180,974 | 75,354 | 138,048 | 55 % |

  The intended order-code program (below, with an n × n int table) uses at most 599,078 steps
  (18 × 18), well under the default 5 M step cap.
- **Controls (E5b decks, symbolic charge relative to RCM; the native charges exactly this).**

  | ordering | net 14 × 14 | second 14 × 14 | net 18 × 18 | verdict at 0.75 |
  |---|---|---|---|---|
  | least degree, lowest-index ties (intended) | 0.48 | 0.40 | 0.41 | passes |
  | least degree, worst of 20 random tie-breaks | 0.53 | 0.45 | 0.43 | passes (ties do not matter) |
  | least new entries (min fill) | 0.44 | 0.38 | 0.37 | passes: a sound alternative |
  | dissection by BFS levels (SEPARATOR's idea) | **0.83** | 0.68 | 0.61 | fails one deck |
  | static degree (sort by initial degree) | **3.59** | **2.66** | **4.27** | fails |
  | job 4's intended numbering (reversed BFS from a far edge) | **0.97** | **0.98** | **0.98** | fails all three |
  | job 4's v1 (reversed BFS from fewest neighbours), the first draft's naive program | **0.87** | **0.86** | **0.98** | fails all three |

  Factor entries under least degree against RCM: 1,759 / 2,911, 1,692 / 3,107, 3,420 / 6,230. On
  small decks least degree hardly helps. On the wheel every ordering tried gives the same charge
  as RCM, and "net 6 × 6" gives 0.75 (181 factor entries against 224). So the small decks are
  rungs for watching, not for forcing; their caps are 1.5 × least degree.
- **Intended.**

  ```python
  def order(rowstart, col, val, p, g, deg, e, nb):   # n = len(p); g: n×n int, deg/e/nb: n int
      for i in range(n):
          for k in range(rowstart[i], rowstart[i + 1]):
              if col[k] != i:
                  g[i, col[k]] = 1
          deg[i] = rowstart[i + 1] - rowstart[i] - 1
      for t in range(n):
          v = -1
          for i in range(n):
              if e[i] == 0:
                  if v == -1:
                      v = i
                  elif deg[i] < deg[v]:
                      v = i
          p[t] = v
          e[v] = 1
          m = 0
          for j in range(n):
              if g[v, j] == 1 and e[j] == 0:
                  nb[m] = j
                  m += 1
          for a in range(m):
              deg[nb[a]] -= 1
              for c in range(a + 1, m):
                  if g[nb[a], nb[c]] == 0:
                      g[nb[a], nb[c]] = 1
                      g[nb[c], nb[a]] = 1
                      deg[nb[a]] += 1
                      deg[nb[c]] += 1
  ```
- **Memory.** Lists in; `p` (int, n, out); `g` (int, n × n); `deg`, `e`, `nb` (int, n). The n × n
  int table is generous scratch and does not say what to put in it. It is the only way to track
  fill without lists that grow. See Open questions.
- **Views.** `spy` "your factor" (cells = pattern of the factor of PAPᵀ from `p`, base = PAPᵀ,
  fill in the warning colour, count shown). `plot` "new entries per step" (x = elimination step,
  y = new entries created when eliminating the unknown numbered t), with the RCM series faint for
  comparison. Both are computed by the job from `p` in memory.
- **The failing deck teaches.** Job 4's program over the cap on "survey net 14 × 14": "69,032
  cycles, limit 53,529". The plot is a flat band of new entries at every step. In "wheel of 8" the
  player can count that eliminating the hub first fills the whole rim. Player's sentence:
  "Eliminating an unknown joins all its remaining neighbours, so take the one with fewest; then
  count again."
- **Rung.** "wheel of 8" is the 2.2 ARROW idea in its smallest form. Eliminating the hub first
  (8 neighbours) fills the whole rim. Taking a rim unknown first (3 neighbours) adds one entry.
  The scrambled given numbering costs 672 against a cap of 588. "net 6 × 6" lets the player watch the plot.
- **Kept failing solution:** job 4's numbering (reversed BFS from a far edge) written as an
  `order` routine.

### 2.6 WEAK LINKS (S)

- **Returned.** `arrowsolve(A, b, x, k)`: x with A·x = b. A is an n × n table (stored full, as in
  Chapter 2): stations 0 … n−2 on the diagonal, row n−1 and column n−1 (the exchange) full,
  everything else zero. A and b may be overwritten. `k` is int scratch (n).
- **Input family.** Unsymmetric arrows, n ≤ 50: aⱼ = A[n−1, j] and cⱼ = A[j, n−1] with
  |aⱼ|, |cⱼ| ∈ [0.5, 5]; dⱼ = A[j, j] with |dⱼ/aⱼ| ∈ [10⁻⁶, 3];
  |A[n−1, n−1]| = 1.5 Σ|aⱼ|; random signs. Whole-matrix scalings by 10⁻⁴ or 10⁵ are included.
  Three further conditions:
  - 1-norm condition ≤ 10⁷.
  - **No collapse of the exchange's last pivot.** With s = h − Σⱼ cⱼaⱼ/dⱼ (the exact last pivot
    without exchanges), ρ = |s| / (|h| + Σⱼ|cⱼaⱼ/dⱼ|) ≥ 10⁻².
  - **At most three weak stations**, that is stations with |dⱼ/aⱼ| < 0.2.

  The second condition is needed. The review's [[1.00001, 1.50002], [1, 1.5]] meets every other
  bound (κ₁ = 1.5·10⁶), but its last pivot cancels to zero at 6 digits under any pivot rule ("division
  by zero: 7.67712 / 0"); its ρ is 1.7·10⁻⁶. The third is needed for the cap. Every exchange
  makes the rest of the exchange row's work full length, so the intended cost grows with the
  number of weak stations. The second review's deck with five weak stations at n = 50 costs
  1,757 cycles under threshold 0.1 (1,205 under 0.01): inside 40·n = 2,000, but at 88 %, over the
  70 % rule. The bound of three keeps the intended program at ≤ 70 % of 40·n on all 27 of E6b's
  adversarial decks (three weak stations with falling ratios, at the front, spread out or at the
  back, n = 6, 20 and 50; worst 70 %, worst ERROR 0.0008).

  "two by two" [[10⁻⁶, 2], [3, 1]] is a named exception outside these bounds (its corner is 1, not
  1.5 × 3). It is the hand-sized rung and is kept for that.

  Calibration (E6b): 600 random arrows drawn from the family (218 draws rejected by the
  conditions). Threshold 0.1 passed all 600, with worst ERROR 0.0046 (at the 10⁻³ tolerance below)
  and worst cycle use 57 % of 40·n. No exchanges failed 25 of them. Partial pivoting passed all 600 random draws (worst use
  97 %): random draws rarely have falling ratios, so only the named deck "weaker down the line"
  stops it. The shipped decks have ρ ≥ 0.40 and at most three weak stations.
- **Acceptance.** Chapter 2's balance (`rowScaledError`) ≤ 10⁻³. The first two drafts had 10⁻⁴.
  The third review's arrow (n = 50, all 49 stations alike, so the exchange row accumulates 49
  terms of one sign) is in the family with κ₁ ≈ 1,066, and the intended program's balance on it
  is 1.49·10⁻⁴. A row of up to 50 terms can lose about 50u = 2.5·10⁻⁴; 10⁻³ is four times that.
  E6b was rerun at 10⁻³ with this deck added: threshold 0.1 passes all 28 adversarial decks (worst
  ERROR 0.149, the review's deck) and all 600 random draws (worst 0.0046). No exchanges now fails
  25 of the 600 (85 at 10⁻⁴). Every named naive failure below survives the change, though "one
  cut off" now fails by 1.9 × only (its forward error is 0.16).
- **Limits.** Per-deck cycle cap 40·n (1,600 at n = 40; 80 on "two by two"). The first draft had
  30·n; the second review's five-weak deck showed it too tight, and the cap was raised when the
  weak-station bound was added.
- **Decks and evidence (E6, engine, balance measure; cycles / cap, ERROR in bold where it fails).**

  | deck | 1-norm κ | no exchanges | partial pivoting | fixed rule \|d\| < 0.001 | threshold 0.1 (intended) |
  |---|---|---|---|---|---|
  | "dominant stations, n = 40" | 3.2·10² | 589 | 628 | 628 | 667 |
  | "weak ties, n = 40" (all \|d/a\| < 1) | 2.2·10³ | 589 | 1,044 | 628 | 667 |
  | "one cut off, n = 40" (one \|d/a\| = 10⁻⁶) | 1.2·10⁴ | **ERROR 1.89** | 712 | 712 | 751 |
  | "three cut off, n = 40" | 7.3·10⁶ | 589 | 760 | 852 | 799 (67 %) |
  | "weaker down the line" (\|d/a\| from 0.9 to 0.2) | 2.7·10³ | 589 | **3,592** (39 swaps) | 628 | 667 (0 swaps) |
  | "random, n = 30 / 40 / 50" (1–2 weak stations) | up to 8.3·10⁶ | pass | 620 / 828 / 1,176 | pass | 561 / 739 / 869 |
  | "two by two" [[10⁻⁶, 2], [3, 1]] (exception, see above) | 2 | **ERROR 611** | 20 | 20 | 21 |
  | "tiny everywhere, n = 40" (whole matrix × 10⁻⁴) | 1.5·10³ | 589 | 1,004 | **3,592** (swaps every row) | 667 |
  | "large everywhere, n = 20" (× 10⁵, one tie 10⁻⁶ relative) | 1.3·10³ | **ERROR 13.7** | 368 | **ERROR 13.7** | 387 |

  Caps are 40·n. The uncapped costs of the failing controls were measured with the cap lifted (E6,
  `CAPX=100`); in a capped run they stop at the cap (1,618 cycles, the first step past 1,600).
  Threshold 0.01 gives the same figures as 0.1 on every deck. The intended program's worst ERROR
  is 0.00094 and its worst cycle use 50 % (799 / 1,600 on "three cut off"). Partial pivoting swaps only at successive minima of
  |dⱼ/aⱼ|. That is why the deck whose ratios fall steadily is the one that breaks it: every station
  is a new minimum, so every station is swapped, and after each swap the exchange row's later work
  is full length. Under the componentwise row error (`rowError`), partial pivoting would also fail
  the random decks (ERROR 6.6 and 14.8), so the card uses Chapter 2's balance.
- **Intended.**

  ```python
  def arrowsolve(A, b, x, k):                 # n = len(b)
      k[:] = 0
      k[n - 1] = 1                            # k[i] = 1: row i is full to the right
      for j in range(n - 1):
          if abs(A[j, j]) < 0.1 * abs(A[n - 1, j]):
              A[j, :], A[n - 1, :] = A[n - 1, :], A[j, :]
              b[j], b[n - 1] = b[n - 1], b[j]
              k[j], k[n - 1] = k[n - 1], k[j]
          if A[n - 1, j] != 0:
              m = A[n - 1, j] / A[j, j]
              if k[j] == 1:
                  A[n - 1, j + 1 : n] = A[n - 1, j + 1 : n] - m * A[j, j + 1 : n]
                  k[n - 1] = 1
              else:
                  A[n - 1, n - 1] -= m * A[j, n - 1]
              b[n - 1] -= m * b[j]
      x[n - 1] = b[n - 1] / A[n - 1, n - 1]
      for j in range(n - 2, -1, -1):
          if k[j] == 1:
              x[j] = (b[j] - dot(A[j, j + 1 : n], x[j + 1 : n])) / A[j, j]
          else:
              x[j] = (b[j] - A[j, n - 1] * x[n - 1]) / A[j, j]
  ```
  The row swap relies on the machine's swap, which copies both sides before writing (as the VM does
  today). In NumPy the right-hand slices would alias and both rows would end up equal (platform
  review finding 15). If the platform does not adopt snapshot semantics for slice swaps, the card
  writes the swap as an element loop, `for c in range(j, n): A[j, c], A[n - 1, c] = A[n - 1, c],
  A[j, c]`. That costs the same cycles (checked: identical on all eleven decks,
  `exp_strong_elemswap.mjs`) and a few more steps.

  A full-row Gaussian elimination costs about 2n³/3 ≈ 42,000 cycles at n = 40 (by count, not run)
  and is far over any cap. The player must keep ARROW's structure.
- **Why S.** "no exchanges" and "threshold" compute the same elimination of the same matrix. On
  "one cut off" the first divides by a 10⁻⁶ pivot and loses every digit of the exchange row; the
  second does not. The contract rejects the first. The other half of the lesson is cost: partial
  pivoting is stable but ruins the order. The live spy makes this visible.
- **Views.** Live `spy` of the player's A with threshold 10⁻⁹ × largest. After a swap the exchange
  row moves up and the row below fills, in the warning colour against base = the arrow pattern.
- **The failing deck teaches.** With partial pivoting on "weaker down the line": "over the cycle
  limit: this deck allows at most 1,600 cycles". The spy is full below the swapped rows. With no exchanges on "one cut
  off": ERROR 1.89. Player's sentence: "Swap only when the pivot is much smaller than what it
  eliminates."
- **Half-repairs.** The fixed absolute rule fails both scaled decks: "tiny everywhere" on cycles
  and "large everywhere" on ERROR.
- **Passing alternative (found by the review).** Move the station with the smallest |dⱼ/aⱼ| to
  the front, then use ordinary partial pivoting. It passes all eleven decks, using at most 894 / 1,600
  cycles (56 %) and ERROR ≤ 0.0020 (E6 with `PROG=2`; the review measured 974 with its own version).
  It is accepted. What the cap
  forces is avoiding repeated exchanges that fill the exchange row, not the threshold rule as such.
  The accepted-panel note names threshold pivoting as the usual answer.
- **Kept failing solutions:** no exchanges; partial pivoting.

### 2.7 HELPER

- **Returned.** `helpsolve(rowstart, col, val, lstart, lcol, lval, b, x, r, p, w, z)`: x with
  A·x = b, where A is SPD and given by lists, and L (lists `lstart`, `lcol`, `lval`, lower
  triangle by rows, diagonal last in each row) is the Bureau's partial factor with L·Lᵀ ≈ A. The
  native `helper(lstart, lcol, lval, r, z)` sets z = (L·Lᵀ)⁻¹ r for any such L with positive
  diagonal. It runs the two triangular solves **in the machine's 6-digit arithmetic**, in the
  order of the program below (forward by rows, a gather; backward by rows of L, a scatter),
  through `fp`. It costs exactly what that program costs, 4·(nl − n) + 8n cycles. The E7 and
  E8d evidence ran that program as player code, so the native reproduces those runs exactly.

  ```python
  def helpz(lstart, lcol, lval, r, z):        # what the native does; n = len(r)
      for i in range(n):
          s = r[i]
          for k in range(lstart[i], lstart[i + 1] - 1):
              s -= lval[k] * z[lcol[k]]
          z[i] = s / lval[lstart[i + 1] - 1]
      for i in range(n - 1, -1, -1):
          z[i] = z[i] / lval[lstart[i + 1] - 1]
          for k in range(lstart[i], lstart[i + 1] - 1):
              z[lcol[k]] -= lval[k] * z[i]
  ```
- **Input family.** Plates (5-point conduction, conductances between 0.1 and 100, natural
  numbering), n ≤ 400, κ ≤ 1.1·10⁴. L is IC(0) of A, which exists for this family because A is
  an M-matrix (Meijerink and van der Vorst 1977).
- **Storage rule.** "There is no room for a factor": four n-vectors of scratch and nothing else.
  ENVELOPE's `w` does not exist here.
- **Acceptance.** True residual ‖b − A·x‖/‖b‖ ≤ 10⁻³.
- **Limits.** 1,200 cycles per unknown (cap = 1,200·n per deck).
- **Library edges.** `listmul` (LISTS): within its card (n ≤ 400, nz ≤ 1,920, 5 entries per row
  and column).
- **Evidence (E7, engine; cycles per unknown; the player's own helper solve was used, and it costs
  exactly the native's price).**

  | deck | n | κ | with helper (intended) | conjugate directions alone (Ch6) | diagonal helper | helper corrections only |
  |---|---|---|---|---|---|---|
  | "even plate 12 × 12" | 144 | 68 | 352 | 506 | 670 | 1,075 |
  | "copper inlay 16 × 16" | 256 | 1.0·10⁴ | 577 | **3,889** | 1,082 | **116,018** |
  | "patchwork 16 × 16" | 256 | 390 | 540 | **1,252** | 1,159 | **2,248** |
  | "long strip 8 × 40" | 320 | 62 | 426 | 662 | 874 | 878 |
  | "layers 20 × 20" | 400 | 507 | 729 (61 %) | **1,748** | **1,598** | **4,599** |

  The intended program stops when ‖r‖ ≤ 10⁻⁴‖b‖ on the updated residual. Its true residual is at
  most 2.9·10⁻⁴ (inlay), so ERROR ≤ 0.29.
- **Intended.**

  ```python
  def helpsolve(rowstart, col, val, lstart, lcol, lval, b, x, r, p, w, z):   # n = len(b)
      x[:] = 0
      r[:] = b
      bb = dot(b, b)
      helper(lstart, lcol, lval, r, z)
      p[:] = z
      rz = dot(r, z)
      for it in range(2000):
          if dot(r, r) <= 1e-8 * bb:
              return
          listmul(rowstart, col, val, p, w)
          alpha = rz / dot(p, w)
          x[:] = x + alpha * p
          r[:] = r - alpha * w
          helper(lstart, lcol, lval, r, z)
          rn = dot(r, z)
          p[:] = z + (rn / rz) * p
          rz = rn
  ```
- **Rung.** This job is the rung for PARTIAL FACTOR (curriculum review, change 4). Here the
  helper is handed over. Chapter 6's CONJUGATE is a prerequisite (`after: [6]`), but its
  `conjugate` routine is bound to Chapter 6's 144-cell plates and `apply` native, so the player
  writes the loop here.
- **Views (optional; the job does not depend on them).** A `trace` of the true ‖b − A·x‖/‖b‖,
  sampled after each call of `listmul` (§4.4 samples, `at: ['listmul']`). Every program
  considered calls `listmul` once per step: the intended one, plain conjugate directions (which
  never calls `helper`), and helper corrections. The platform review (findings 4 and 21) shows
  that a post-call sample can see the iterate one stage early and that a sound program need not
  call the watched routine at all. So this trace is labelled "x when `listmul` was called" and is
  a diagnostic only. If the platform's checkpoint and channel design does not land, the job ships
  without it: the lesson is carried by the cap fault and the memory panel.
- **The failing deck teaches.** Plain conjugate directions on "copper inlay" stop with "over the
  cycle limit: at most 307,200 cycles" (uncapped it needs 995,513). Calling the helper repeatedly
  as a solver also hits the limit there. In both, the memory panel shows x still far from
  balancing when the run stops (with the optional trace, the residual is still high or barely
  falls). Player's sentence: "The helper gets close in one call; it should steer the
  directions, not replace them."
- **Kept failing solution:** plain conjugate directions with `listmul`.

### 2.8 PARTIAL FACTOR

- **Returned.** `partial(rowstart, col, val, lstart, lcol, lval)` fills `lval` on the given
  pattern so that (L·Lᵀ)ᵢⱼ = Aᵢⱼ for every (i, j) in that pattern. `lstart`, `lcol` give the
  lower half of A's pattern, with the columns of each row **strictly increasing**, so the diagonal
  comes last. The card states the ordering; the intended merge depends on it. The review showed
  that the same code given a row in the order [1, 0, 2] reaches ERROR 625. BREAKDOWN's pattern
  lists follow the same rule.
- **Input family.** Symmetric M-matrices (positive diagonal, off-diagonals ≤ 0) with **every row
  dominated by its diagonal by at least 1 %**, aᵢᵢ ≥ 1.01·Σⱼ≠ᵢ|aᵢⱼ|, and **at most 8 off-diagonal
  entries in any row**: leaking 5-point plates as in HELPER, and triangulated survey nets. n ≤ 400.
  The row bound was added after the third review: a triangulated disk with 100 rim unknowns and the
  hub last meets the dominance rule, but the hub's pivot subtracts 100 small squares one at a time
  and the intended program reaches pattern error 2.0·10⁻⁴ (ERROR 1.99). In exact arithmetic the incomplete factor of an
  M-matrix exists (Meijerink and van der Vorst), but at 6 digits weak dominance is not enough: the
  second review's triangle [[2.00001, −1, −1], [−1, 2, −1], [−1, −1, 2]] is an M-matrix, and the
  intended program faults on it with `sqrt(-0.0000100000)` (E9c). With a 1 % margin, each pivot of
  the incomplete factor keeps a margin of the same order (dropping fill of an M-matrix only makes
  pivots larger), and a pattern row has at most nine terms, so rounding moves a pivot by at most
  about 9u ≈ 4.5·10⁻⁵ of its size, far below 1 %, and an entry of L·Lᵀ by at most about ERROR 0.45. This is an argument, not a proof. The evidence is
  E9c: the intended program passes 150 random M-matrices with triangles at the minimum 1 % margin
  (spreads of diagonal scale up to 10³; rows of up to 13 off-diagonal entries, beyond the bound),
  worst ERROR 0.18. The shipped decks have at most 8.
- **Acceptance.** An object contract: the pattern error
  maxᵢⱼ∈pattern |(L·Lᵀ − A)ᵢⱼ| / √(Aᵢᵢ Aⱼⱼ) ≤ 10⁻⁴.
- **Why an object contract.** Symmetric Gauss–Seidel as a helper does as well as IC(0) on the
  plates (E9: inlay 14 against 12 iterations, layers 19 against 17). A cycle budget on a solve
  cannot force the partial factor. The contract asks for the object itself.
- **Evidence (E9c, engine; the plates are leaking, diagonal × 1.01, and the survey net is built
  at the 1 % margin).**

  | deck | intended: cycles / pattern error | lower half scaled by √diag (half-repair) | updates only on the diagonal (shortcut) |
  |---|---|---|---|
  | "three by three plate" | 144 / 4.9·10⁻⁶ | **1.23·10⁻¹** | passes (4.9·10⁻⁶) |
  | "three in a ring" [[4,−1,−1],[−1,4,−1],[−1,−1,4]] | 44 / 1.6·10⁻⁶ | **1.25·10⁻¹** | **6.3·10⁻²** |
  | "copper inlay 16 × 16" | 4,928 / 6.8·10⁻⁶ | **3.10·10⁻¹** | passes |
  | "layers 20 × 20" | 7,760 / 9.9·10⁻⁶ | **2.00·10⁻¹** | passes |
  | "long strip 8 × 40" | 6,112 / 6.1·10⁻⁶ | **1.23·10⁻¹** | passes |
  | "survey net 12 × 12" (triangulated, n = 144) | 3,946 / 5.8·10⁻⁶ | **2.98·10⁻¹** | **1.68·10⁻¹** |

  Intended ERROR ≤ 0.099 (0.18 over the stress set). On a 5-point plate two neighbours of an unknown are never neighbours of
  each other, so every off-diagonal update is empty and the shortcut passes the plates (found by
  the review). "three in a ring" is the rung where an off-diagonal entry of L needs a product,
  and "survey net 12 × 12" is the large deck that catches the shortcut. "Complete, then drop"
  (ENVELOPE's factor, keeping only pattern entries) needs `w` of profile size, which the job does
  not provide. Whether it would also fail the contract was not run.
- **Intended.**

  ```python
  def partial(rowstart, col, val, lstart, lcol, lval):   # n = len(rowstart) - 1
      for i in range(n):
          for t in range(lstart[i], lstart[i + 1]):
              j = lcol[t]
              s = 0.0
              for k in range(rowstart[i], rowstart[i + 1]):
                  if col[k] == j:
                      s = val[k]
              u = lstart[i]
              v = lstart[j]
              while u < t and v < lstart[j + 1] - 1:
                  if lcol[u] == lcol[v]:
                      s -= lval[u] * lval[v]
                      u += 1
                      v += 1
                  elif lcol[u] < lcol[v]:
                      u += 1
                  else:
                      v += 1
              if j == i:
                  lval[t] = sqrt(s)
              else:
                  lval[t] = s / lval[lstart[j + 1] - 1]
  ```
- **Views.** `heat` (log) of |L·Lᵀ − A| over the whole matrix. On the pattern it is at rounding
  level; off it, the entries are what was dropped. This shows what the helper gets wrong.
- **The failing deck teaches.** The half-repair on "three by three plate": the heat map shows
  errors of 10⁻¹ on the diagonal. Player's sentence: "Each entry of L·Lᵀ is a dot product of two
  rows of L. Solve for each entry of L in turn, as in ENVELOPE, but only where A has an entry."
- **Kept failing solution:** the scaled lower half.

### 2.9 BREAKDOWN

- **Returned.** `trusssolve(rowstart, col, val, lstart, lcol, b, x, lval, r, p, w, z)`: x with
  A·x = b. Only the pattern `lstart`, `lcol` is given; the player builds L in `lval`. The native
  `helper` is available as in HELPER.
- **Input family.** Pin-jointed trusses on a jittered grid of joints, two unknowns per joint
  (interleaved), the left column of joints held. Bars run along grid edges and one diagonal per
  square, and 15 % of bars are 30 times stiffer. SPD, **not** M-matrices; κ between 1.4·10⁴ and
  2.3·10⁵. In four of the six large decks, IC(0) meets a nonpositive pivot. The family also has
  "four joints", the 4 × 4 from feasibility review point 13
  (A = [[4.7, 4, 1, −1], [4, 4.7, 0, −3], [1, 0, 4.7, 2], [−1, −3, 2, 4.7]], λ_min = 0.14).
- **Acceptance.** Chapter 2's balance (`rowScaledError`) ≤ 10⁻⁴, a backward-error contract.
  Why not HELPER's true relative residual ≤ 10⁻³: the iteration this job teaches cannot reach it
  here.
  - In the intended program the updated residual drifts away from the true one. On the six large
    decks the intended program ends with true ‖r‖/‖b‖ between 3.9·10⁻⁴ and 3.6·10⁻².
  - Lowering the stop from 10⁻³ to 10⁻⁵ leaves "truss 4" at 5.4·10⁻³ and "wide truss" at
    3.6·10⁻² (E8d).
  - This is a property of the piloted iteration, not a floor for every method. The exact solution
    rounded to 6 digits reaches 9.4·10⁻⁵–9.1·10⁻⁴ on trusses 1–5, though 5.1·10⁻³ on the wide
    truss (E8d, found by the review).

  The balance is met by every program piloted that runs to completion: the intended one at
  ≤ 7.7·10⁻⁶ and all controls at ≤ 3.4·10⁻⁵. Stopping too early fails it: stopping at
  ‖r‖ ≤ 10⁻²‖b‖ gives balances up to 2.8·10⁻⁴.
- **Limits.** Per-deck cycle cap ⌈1.15 × intended / 0.7⌉ (intended at ‖r‖ ≤ 10⁻⁴‖b‖), shown per
  deck (platform need P2). The factor 1.15 makes room for the Bureau's `listmul` stand-in (§5):
  alone the intended program uses at most 61 % of a cap, and composed with the stand-in, by count,
  about 68 %. The tables below were judged against these caps.
- **Library edges.** `listmul` (LISTS): within its card. The `helper` native is supplied by this
  job. `partial` is **not** used: it faults on the first nonpositive pivot. The player copies it
  into a routine that reports failure instead (scalar return, §3), which is how they meet the
  fault in the first place.
- **Evidence (E8d, engine, stop at ‖r‖ ≤ 10⁻⁴‖b‖; cycles per unknown; the cap is 1.15 × intended / 0.7).**

  | deck | n | κ | shift found | intended | CG | Jacobi (÷ Aᵢᵢ) | sym. Gauss–Seidel | always α = 0.1 | always 0.03 | original diagonal at a failed pivot | tiny pivot |
  |---|---|---|---|---|---|---|---|---|---|---|---|
  | "four joints" | 4 | 73 | 0.008 | 279 | 89 | 134 | 147 | 173 | 173 | 173 | 309 |
  | "truss 1" | 112 | 3.6·10⁴ | 0.002 | 2,186 | **7,688** | **6,043** | **4,382** | 2,520 | 1,819 | 2,074 | **overflow** |
  | "truss 2" | 112 | 1.4·10⁴ | 0.008 | 1,769 | **6,331** | **5,699** | **4,246** | 1,969 | 1,370 | 1,503 | **runaway** |
  | "truss 3" | 112 | 2.4·10⁴ | 0.016 | 1,989 | **6,666** | **6,314** | **4,698** | 2,432 | 1,817 | 1,543 | **overflow** |
  | "truss 4" (factor exists) | 112 | 3.9·10⁴ | 0 | 1,308 | **8,631** | **5,965** | **5,020** | **2,584** | 1,500 | 1,308 | 1,308 |
  | "truss 5" | 112 | 2.2·10⁴ | 0.008 | 3,224 | **7,067** | **5,433** | 3,896 | 2,198 | 2,063 | **9,420** | **overflow** |
  | "wide truss 6 × 14" (stiffness 0.03–30) | 156 | 2.3·10⁵ | 0 | 3,628 | **19,042** | **17,732** | **12,629** | **6,902** | 3,692 | 3,628 | 3,628 |

  The first draft's "Jacobi" column divided by the diagonal of a modified incomplete factor,
  not by Aᵢᵢ (the review caught this). The column above is true Jacobi, rerun in E8d.

  Bold marks a failure (over the cap, or a fault). The intended program's balance is ≤ 7.7·10⁻⁶
  (ERROR ≤ 0.08) and it uses at most 3,628·156 = 566,000 cycles and 587,000 steps.
  - Without a shift, the factor meets a pivot s ≤ 0 on "four joints" and trusses 1, 2, 3 and 5.
    The pilot's flag version (which carried on after the failed pivot) then divided by zero.
    `partial` itself stops at the `sqrt`. The feasibility review's engine run of plain IC(0) on
    "four joints" faulted with `sqrt(-0.167830)`.
  - "Always α = 0.1" fails the two decks that need no shift at this stop: over-shifting slows
    convergence. At a looser stop it passes (next table).
  - "Always α = 0.01" breaks down on truss 3, which needs 0.016.
  - "Always α = 0.03" passes every deck. It is the same idea with a fixed constant, and it is
    accepted (see Open questions).
  - Replacing a failed pivot by the original diagonal fails only "truss 5".
  - Symmetric Gauss–Seidel fails five of six decks.
- **Every control at every stop (E8d rerun after the second review).** The player chooses where
  to stop, and the contract is the balance, not the residual. So each program was run at seven
  stops and judged as the job would judge it: balance ≤ 10⁻⁴ and cycles ≤ the deck's cap. Decks
  passed, of seven:

  | program | stop ‖r‖ ≤ 10⁻¹‖b‖ | 5.5·10⁻² | 3.2·10⁻² | 10⁻² | 3.2·10⁻³ | 10⁻³ | 10⁻⁴ |
  |---|---|---|---|---|---|---|---|
  | shift on breakdown (intended) | 1 | 2 | 2 | 3 | 5 | **7** | **7** |
  | always α = 0.1 | 1 | 2 | 2 | 6 | **7** | **7** | 5 |
  | always α = 0.03 | 1 | 2 | 3 | 4 | **7** | **7** | **7** |
  | always α = 0.01 | 1 | 2 | 3 | 5 | 6 | 6 | 6 |
  | original diagonal at a failed pivot | 2 | 3 | 3 | 3 | 6 | 6 | 6 |
  | tiny pivot at a failed pivot | 1 | 2 | 2 | 3 | 3 | 3 | 3 |
  | no shift (factor faults) | 1 | 2 | 2 | 2 | 2 | 2 | 2 |
  | symmetric Gauss–Seidel | 1 | 1 | 1 | 3 | 2 | 2 | 2 |
  | true Jacobi | 1 | 1 | 1 | 2 | 2 | 2 | 1 |
  | plain CG | 1 | 1 | 1 | 2 | 2 | 1 | 1 |

  - Stopping early fails the balance; stopping late fails the cap for slow helpers. Every program
    that does not shift fails at least one deck at every stop. "Original diagonal" always fails
    "truss 5" (at its cheapest stop that meets the balance, 5,910 cycles per unknown against a cap
    of 5,297); α = 0.01 always breaks down on "truss 3".
  - The intended program passes at ‖r‖ ≤ 10⁻³‖b‖ and tighter, using at most 61 % of a cap.
  - Fixed shifts from 0.03 to 0.1 pass at a suitable stop. They are the same idea (a heavier
    diagonal) with the constant chosen by trial, and are accepted as passing alternatives. The
    second review found that α = 0.1 passes at a looser stop; the first draft had listed it as
    failing.
  - In float64, the shifted (or plain, where it exists) factor needs 15–29 iterations on trusses
    1–5 and 37 on the wide truss; CG needs 120–143 and 384.
- **Intended.**

  ```python
  def shifted(rowstart, col, val, lstart, lcol, lval, alpha):   # returns 1, or 0 at a failed pivot
      for i in range(n):
          for t in range(lstart[i], lstart[i + 1]):
              j = lcol[t]
              s = 0.0
              for k in range(rowstart[i], rowstart[i + 1]):
                  if col[k] == j:
                      s = val[k]
              if j == i:
                  s = s + alpha * s
              # ... the merge loop of partial ...
              if j == i:
                  if s <= 0:
                      return 0
                  lval[t] = sqrt(s)
              else:
                  lval[t] = s / lval[lstart[j + 1] - 1]
      return 1

  def trusssolve(rowstart, col, val, lstart, lcol, b, x, lval, r, p, w, z):
      alpha = 0.0
      ok = shifted(rowstart, col, val, lstart, lcol, lval, alpha)
      while ok == 0:
          if alpha == 0:
              alpha = 0.001
          else:
              alpha = 2 * alpha
          ok = shifted(rowstart, col, val, lstart, lcol, lval, alpha)
      # ... HELPER's loop, with helper(lstart, lcol, lval, r, z) ...
  ```
- **Labelled as breakdown, not rounding.** The 4 × 4 fails in exact arithmetic. Its pivots,
  keeping the pattern, are 4.7, 1.29574, 4.48723 and −0.167853 in float64 (−0.167830 at 6 digits).
  The fill at (2, 1) that the pattern drops is what makes the last pivot negative. The card's
  accepted note says so, and the track marks no S here. Feasibility review point 13 is answered:
  - The helper the solve uses is fixed once the factor succeeds.
  - It is SPD: L has a positive diagonal, so L·Lᵀ is SPD.
  - Its triangular solves are paid for through the native's price.
- **Views.** None beyond the fault line. The failed pivot lives in a local variable of the
  attempt that failed, and a successful retry overwrites `lval`, so a pivot plot would need a
  checkpoint the platform does not have (review point 9). The fault message carries the number:
  "square root of a negative number: sqrt(-0.167830)". In the player's flag version, where the
  routine returns 0 instead, the player can print `alpha` on the immediate line.
- **The failing deck teaches.** "four joints": "square root of a negative number: sqrt(-0.167830)".
  The memory panel shows A is the one from the card ("positive definite"). Player's sentence: "A is
  positive definite, but what remains after dropping entries is not. Making the diagonal heavier
  makes it positive again." The rung is this 4 × 4, where the player can do the elimination by hand
  and see that the dropped entry is what made the pivot negative.
- **Kept failing solution:** `partial` followed by HELPER's loop.

### 2.10 THREE PROBES

- **Returned.** `recover(lo, d, up, v, y)`: the entries of a sealed three-diagonal T (n × n,
  unsymmetric): `d[i] = T[i, i]`, `lo[i] = T[i, i−1]`, `up[i] = T[i, i+1]`. T is reached only
  through the native `apply(v, y)`: y = T·v, cost 5n.
- **Input family.** n from 2 to 90, all three diagonals nonzero, magnitudes 10⁻³ to 10³,
  unsymmetric (so a two-probe trick using symmetry is not available).
- **Limits.** Hard call quota `limits.calls: { apply: 3 }` (§4.2, exempt from the 70 % rule).
- **Acceptance.** Every entry correct to relative 10⁻⁶. The intended recovery is exact (each
  output component is one product with 1).
- **Evidence (E10b, engine).** Intended: 3 calls on every deck, ERROR 0, 1,350 cycles at n = 90.
  One unit vector per column: n calls (4 on "four", 90 on "ninety"), so the quota faults from
  "four".
- **Decks.** "two", "three" (unit vectors fit the quota: the naive program passes them), "four"
  (the rung: columns 0 and 3 share no row), "twelve", "forty, wide range", "ninety".
- **Intended.**

  ```python
  def recover(lo, d, up, v, y):               # n = len(d)
      for k in range(3):
          v[:] = 0
          for i in range(k, n, 3):
              v[i] = 1
          apply(v, y)
          for i in range(k, n, 3):
              d[i] = y[i]
              if i > 0:
                  up[i - 1] = y[i - 1]
              if i < n - 1:
                  lo[i + 1] = y[i + 1]
  ```
- **The failing deck teaches.** "four": "call quota: apply may be called 3 times". Player's
  sentence: "Columns 0 and 3 never touch the same row, so one probe can carry both."

### 2.11 ★ PROBES BY PATTERN

- **Returned.** The entries of a sealed matrix whose pattern is given as lists (`rowstart`, `col`),
  returned in `val`. The `apply` native is as above.
- **Quota per deck** = the number of groups that greedy grouping in natural column order uses
  (stated per deck on the card, hard).
- **Evidence (E10, float64 grouping counts).**

  | pattern | most entries in a row | greedy, natural order | largest first | random orders | strides of bandwidth + 1 |
  |---|---|---|---|---|---|
  | tridiagonal 12 | 3 | 3 | – | – | 3 |
  | five diagonals 20 | 5 | 5 | – | – | – |
  | plate 10 × 10, 5-point | 5 | 7 | 7 | 8–10 | 21 (scrambled: 187) |
  | 9-point 10 × 10 | 9 | 9 | – | – | – |
  | triangulated net 10 × 10 | 9 | 11 | 10 | 11–14 | – |

  Greedy grouping in natural order meets the quota exactly. Random orders and strides miss it.
  Recovery is exact for any valid grouping, as in THREE PROBES. Not yet engine-piloted: the
  chapter agent runs the grouping program in the engine and checks its steps against the default
  cap. The grouping is O(n·nz) integer work; an estimate, not measured, is about 10⁵ steps at
  n = 100.
- **Views.** `spy` of the pattern with each column coloured by the group the player put it in
  (read from the player's group vector).

### 2.12 ★ RANKING

- **Returned.** Shares s (n-vector, summing to 1) with s = 0.85·Mᵀs + (0.15/n)·1, where M is the
  citation table normalised by rows. For papers that cite nothing, the convention is that their
  share is spread evenly over all papers. The table arrives as lists (row i = papers cited by
  paper i).
- **Acceptance.** Each share correct to relative 10⁻³, and the sum within 10⁻³ of 1. (The first
  drafts had 10⁻⁴ for the sum. The third review ported E11's iteration to the engine at 6 digits:
  on the 1,000-paper deck the correct method's sum is off by 1.3·10⁻⁴.)
- **Library edges.** None. Mᵀs is a scatter from row lists, but a much-cited paper has more than
  OTHER WAY's 20 entries per column, so `othermul`'s card does not cover these tables. The player
  writes the three-line scatter again (with the lost share added in the same pass).
- **Evidence (E11, float64).** On citation tables built by preferential attachment (n = 30, 200,
  200, 1,000, with 3 to 192 papers citing nothing), steps that drop the lost share stop with
  shares summing to 0.30–0.42. Spreading the lost share evenly gives a sum of 1.000000 within
  16–21 steps at a change of 10⁻⁶. The only engine run is the third review's port (sum off by
  1.3·10⁻⁴ at n = 1,000); the full engine pilot is owed (Open questions).
- **The failing deck teaches.** "uncited ends": the check reports the sum of the returned shares
  as a structural message ("your shares sum to 0.34; they must sum to 1"), so no trace is needed.
  A `trace` of the sum per step, which falls each step, is an optional view under the same caveat
  as HELPER's (platform findings 4 and 21).

---

## 3. Platform needs beyond §4–5

- **P1. Step counts on the verdict line when a job states a step limit.**
  - **Need.** OTHER WAY states "at most 20·(n + nz) steps" and sets it as each deck's `stepCap`.
    Two things are missing:
    - The UI shows no step count today.
    - The `step-cap` fault message says "machine stopped by operator … may be in an endless loop",
      which is wrong for a stated rule.
  - **Minimal example.** A job field `limits.stepsStated: true`. The deck line then shows
    `steps 225 / 1,820` for a passing scatter, and a search that runs out reads "over the step
    limit for this job: at most 1,820 steps on this deck". A run that stops at the limit cannot
    show the full count, and none is promised.
- **P2. Per-deck cycle caps visible.**
  - **Need.** The engine already honours `test.cycleCap`. ENVELOPE, FEWEST NEW ENTRIES, WEAK LINKS
    and BREAKDOWN use per-deck caps. The deck list must show each deck's cap next to its cycles,
    and the card must say that caps differ per deck.
  - **Minimal example.** `{ name: 'survey net 14 × 14', cycleCap: 53529 }` shows
    `cycles 69,032 / 53,529` in red.
- **P3. `spy` at n up to 330.**
  - **Need.** FEWEST NEW ENTRIES draws n = 324 (105,000 cells). At 900 × 420 that is under 1 px
    per cell, so the view must bin cells (a bin is drawn as nonzero, or as fill, if any cell in it
    is) and say so ("1 dot = 2 × 2").
  - **Minimal example.** `data` returns `{ cells, base }` at n = 324, and the panel draws
    162 × 162 bins.
- **P4. A native's cost computed from its arguments before it runs.**
  - **Need.** `bureausolve`'s cost is the symbolic fill of PAPᵀ, read from `p` in `cost(io)`.
    This works in today's engine (E5b). The platform review (point 6, native reads in `cost`) asks
    that such reads be free and must not count as reads for any later memory-cost model.
  - **Minimal example.** As in `exp_fewest_engine.mjs`.
- **P5. Call quotas with the rules of platform review finding 12.** THREE PROBES and ★ PROBES BY
  PATTERN depend on `limits.calls: { apply: q }`. What they need, and nothing more:
  - `apply` is a native whose name no player routine may take (the card's routine names are
    checked against native names when the program is saved).
  - The count is taken at the native's invocation, before it writes `y` or charges cycles. The
    call that would exceed the quota is denied and faults "call quota: apply may be called 3
    times"; it writes nothing.
  - The driver never calls `apply`, and no library routine is available in these jobs, so only
    the player's own calls count.
  - A faulted deck keeps its count, and the deck line shows "apply: 4 of 3".
- **P6. Native contracts (platform review finding 19).** The track's three natives, each with
  shapes, cost and aliasing stated:
  - `helper(lstart, lcol, lval, r, z)`: int `lstart` (n + 1), int `lcol` and real `lval` (nl),
    real `r`, `z` (n). Reads all but `z`; writes `z` only. `r` and `z` must be different vectors,
    otherwise a fault "helper: r and z must be different". Cost 4·(nl − n) + 8n, charged before it
    runs. 6-digit arithmetic in the order of the program in §2.7. A zero diagonal entry faults as
    the player's own division would ("division by zero").
  - `bureausolve(p, b, x)`: int `p`, real `b`, `x` (n). Reads `p` and `b`, writes `x`. Cost: the
    symbolic tariff of §2.5, computed in `cost(io)` from `p` (P4). A `p` that is not a numbering
    faults before any charge.
  - `apply(v, y)`: real `v`, `y` (n). Reads `v`, writes `y` = T·v rounded to 6 digits. Cost 5n.
    `v` and `y` must be different vectors. Counted under P5.
- **Not needed.** No view in this track sweeps inputs (finding 8): every `spy`, `heat` and `plot`
  is drawn from a snapshot of memory, `p` or the deck's matrix. No acceptance depends on
  samples or traces (findings 4 and 21): the two `trace` views (HELPER, RANKING) are optional,
  and their lessons are carried by a fault or a check message.

---

## 4. Answers to the reviews

- **Integer work is free, so cycles cannot force a data-structure idea (feasibility 14,
  rule 9).**
  - OTHER WAY uses a stated step limit (E1).
  - ENVELOPE and HELPER use storage rules.
  - FEWEST NEW ENTRIES makes the Bureau charge for fill, so cycles measure the consequence of the
    order, never the search.
  - WEAK LINKS' cycles are real arithmetic on fill.
- **Discrete quality against the error-margin rule (feasibility 12).**
  - RENUMBER: storage is a rule and there is no envelope score. The intended program uses at most
    59 % of ns on every deck (ns is set from its own profile and RCM's, §2.4), and the failing
    controls need 1.07–5.8 × ns.
  - FEWEST NEW ENTRIES: the cap is a TIME cap on the Bureau's charge. The intended program reaches
    53–67 % of it (the large decks 53–64 %).
  - Zero-fill decks are not used for forcing (no multiplicative allowance on zero).
- **Incomplete-factor breakdown (feasibility 13, curriculum 7).** BREAKDOWN, with the review's own
  4 × 4 as the rung, trusses as the family, and a shift as the repair (E8, E8d). It is labelled as
  breakdown, not rounding.
- **Spy after renumbering.** RENUMBER's and FEWEST's views take their base from the player's `p`
  (§2.4, §2.5).
- **Library contracts.** Every edge is listed with the owning card's limits:

  | caller | callee (owner) | owner's card limits | caller stays within |
  |---|---|---|---|
  | RENUMBER | `envfactor`, `envsolve` (ENVELOPE) | symmetric with 1 % row dominance, both halves, n ≤ 400, ns ≥ profile, any in-row order | yes (decks ≥ 2 % dominant; renumbering preserves dominance) |
  | HELPER | `listmul` (LISTS) | n ≤ 400, nz ≤ 4,000, ≤ 20 entries per row and per column | yes (nz ≤ 1,920; 5 per row) |
  | BREAKDOWN | `listmul` (LISTS) | same | yes (nz ≤ 1,800; at most 18 per row, symmetric) |
  | RANKING ★ | none (own scatter: citation columns exceed `othermul`'s 20 per column) | – | – |

  No core routine is called. Chapter 6's `conjugate` is too narrow, so HELPER builds its own loop.
- **Preconditioner rung (curriculum 4).** HELPER.
- **SEPARATOR (curriculum 8).** Cut, with evidence (E4, "What changed").
- **Threshold pivoting S (curriculum 7).** WEAK LINKS.
- **RANKING framing (curriculum).** Citation index.
- **The platform review (review-platform.md).**
  - Finding 4 (post-call samples see the wrong stage) and 21 (samples schema incomplete): no
    acceptance and no failing-deck lesson depends on samples. HELPER's and RANKING's traces are
    optional diagnostics (§2.7, §2.12, §3).
  - Finding 8 (snapshot views cannot sweep): no view here sweeps. Every `spy`, `heat` and `plot`
    is a snapshot of memory, `p` or the deck.
  - Finding 12 (quota rules): P5 states the rules THREE PROBES and ★ PROBES rely on.
  - Finding 15 (NumPy slice swap aliases): WEAK LINKS' row swap is flagged, with an element-loop
    spelling of equal cost (§2.6).
  - Finding 19 (native contracts): P6 gives shapes, cost and aliasing for `helper`,
    `bureausolve` and `apply`.
  - Finding 26 (evidence by purpose): the evidence index labels each script engine or float64.
    Engine runs at 6 digits support every budget in jobs 1–10; the ★ jobs 11–12 are float64 only.
    Composition with the Bureau stand-ins is the remaining gate (§5).

---

## 5. Evidence index

Scripts are in
`/tmp/claude-1000/-home-crw-Programming-MachineEpsilon/54e72898-5aff-4914-a1f6-08786ab77813/scratchpad/track09/`
(`lib.mjs` holds the generators, orderings, symbolic factor and charge; `progs.mjs` holds the
1-based programs). Every script uses a fixed `makeRng` seed named in it.

Each row says what kind of evidence it is (platform review finding 26): **engine** means a run in
today's engine at the job's 6 digits, with the job's caps and memory; **float64** means
numerical screening outside the engine, which can show that a target is or is not reachable but
proves nothing about 6-digit rounding, cycle counts or composition.

| id | script | kind | what |
|---|---|---|---|
| E1 | `exp_lists.mjs` | engine | LISTS / OTHER WAY: cycles and steps of listmul, scatter, transpose build, gather by search; max entries per row and column |
| E1b | `exp_lists2.mjs` | engine | LISTS: "old numbers in y", empty row, two half-repairs |
| E2 | `exp_env.mjs` | engine | ENVELOPE: envelope, packed triangle, bad overlap start |
| E2b | `exp_env_gs.mjs` | float64 | Gauss–Seidel sweep counts on the ENVELOPE decks |
| E2c | `exp_env3.mjs` | engine | ENVELOPE with three right-hand sides (leaking plate); Gauss–Seidel control (`TOLE` sets the tolerance, `GSSTOP` the control's stop, `FACCHECK=1` adds the factor check) |
| E2d | `exp_env_stress.mjs` | engine | ENVELOPE family stress test: 306 members at 1 % dominance plus the review's long tiny star (`TOLE` sets the tolerance); the review's 2 × 2 |
| E3 | `exp_renumber.mjs` | float64 (profiles are exact integers) | profiles under numberings, all candidate decks |
| E3b | `exp_renumber_engine.mjs` | engine | RENUMBER (`NSX=1.7 NSRULE=max` is the published rule; `SHOWPROF=1` prints profiles; `TREE=1` adds the third review's tree): intended v2, v1, forward BFS, none, private numbering; the numbering check; "the centre leaf" |
| E3c | `exp_renumber_stress.mjs` | float64 (profiles only) | RENUMBER: the intended numbering on 200 random connected graphs against ns |
| E4 | `exp_order.mjs`, `exp_order2.mjs` | float64 (symbolic) | grids, cubes, 9-point, nets, feeders: natural / BFS / RCM / ND / MD |
| E5 | `exp_fewest.mjs` | float64 (symbolic) | Bureau charge for orderings; tie-breaking; min fill; level ND |
| E5b | `exp_fewest_engine.mjs` | engine | FEWEST with the published caps: the player's least-degree program, the Bureau native; all controls on the same decks (`V2=1`: charge of RENUMBER's intended numbering) |
| E6 | `exp_strong.mjs`, `dbg_strong.mjs`, `exp_strong_elemswap.mjs` | engine | WEAK LINKS: pivot rules, swaps, cycles, ERROR (`balance` argument; `CAPX` scales the 30·n base cap, 1.3333334 gives 40·n, 100 lifts it; `PROG=2` weakest-station-first control; `WEAKCOUNT=1` counts weak stations); element-loop swap |
| E6b | `exp_strong2.mjs` | engine | WEAK LINKS family calibration at 40·n (`TOLW` sets the tolerance; 10⁻³ is published): 600 random arrows, 27 adversarial decks plus the third review's coherent arrow, the review's five-weak deck |
| E7 | `exp_helper.mjs`, `exp_helper2.mjs` | engine (float64 for iteration counts) | HELPER: CG, PCG with IC(0), diagonal, corrections only |
| E8 | `exp_breakdown.mjs` … `exp_breakdown4.mjs` | float64 | where IC(0) breaks (trusses with stiff braces); repair iterations |
| E8d | `exp_breakdown_engine.mjs`, `parse_bd.py` | engine | BREAKDOWN: shift retry against the controls; true Jacobi; residual of the rounded exact solution. Arguments: the stop on rᵀr/bᵀb (10⁻⁸ is ‖r‖ ≤ 10⁻⁴‖b‖) and a program filter. `parse_bd.py` judges the `out_breakdown_*.txt` runs by balance and cap (`CAPF=1.15` is published) |
| E9 | `exp_sgs.mjs`, `exp_sgs2.mjs` | float64 | symmetric Gauss–Seidel against IC(0) on plates |
| E9b | `exp_partial.mjs` | engine | PARTIAL FACTOR, first draft's decks: pattern error; scaled-lower half-repair; diagonal-only shortcut; triangle decks |
| E9c | `exp_partial2.mjs` | engine | PARTIAL FACTOR on the 1 %-dominant decks: intended and both controls; 150-member stress set; the review's weakly dominant triangle; longest rows |
| E10 | `exp_probes.mjs` | float64 (integer counts) | greedy grouping counts |
| E10b | `exp_probes_engine.mjs` | engine | THREE PROBES |
| E11 | `exp_rank.mjs` | float64 | RANKING |

**Not yet run (a gate before implementation, finding 26).** Composition with the Bureau's
stand-ins: RENUMBER's evidence ran the intended `envfactor`/`envsolve` as library code; HELPER and
BREAKDOWN ran the intended `listmul`. The Bureau stand-ins (charged at 1.3 × intended) have not
been run inside these callers.
- RENUMBER's cap already carries the factor 1.3 (§2.4), so composition cannot push it past 60 %.
- In HELPER and BREAKDOWN `listmul` is one part of each iteration. By count (2·nz for `listmul`
  against 4·(nl − n) + 8n for the helper and about 10n of vector work), it is about 40 % of an
  iteration on the trusses. A 1.3 × stand-in would then raise the total by about 12 %.
  BREAKDOWN's caps therefore carry a factor 1.15 (§2.9): the intended program uses ≤ 61 % alone
  and about 68 % composed. HELPER's caps (1,200 per unknown) leave it at ≤ 61 % alone and about
  68 % composed. These composed figures are counts, not runs. The rule I propose: a job with a
  library edge sets its caps from the run composed with the stand-in. That run is the gate.
- The ★ jobs are float64 only.

Where IC(0) does **not** break (E8): plain trusses (0 of 35), survey nets with distances and
directions, unknowns ordered by component, rotated anisotropy, and random normal equations
(0 of 40). It breaks in about half of the trusses with 15 % of braces 30 times stiffer, or with
stiffness spread over 0.03–30 (n = 112, κ 1.4·10⁴–5.7·10⁴).

---

## 6. Open questions (my choices, for the owner to confirm)

1. **The n × n int table in FEWEST NEW ENTRIES.** It is generous and does not say what to put in
   it, but it points at "a table of who is joined to whom". The alternative is growing lists in a
   fixed pool, which is much harder to write in the order code. *Chosen: the table.*
2. **A fixed shift in BREAKDOWN.** Any fixed α from 0.03 to 0.1 passes at a suitable stop
   (α = 0.01 does not). I accept fixed shifts as the same idea. Forcing the retry would need decks
   whose required shifts span more than the window in which a fixed shift still converges fast
   enough, and none were piloted. *Chosen: accept.*
3. **The BREAKDOWN measure.** Balance rather than relative residual, which differs from HELPER.
   *Chosen: balance, a backward-error contract, with the card saying in words that each equation
   must balance to 1 part in 10⁴ of its own terms. It must not claim that no method can do
   better: a near-exact solve can.*
4. **COLUMN TRIANGLE.** Merged into ENVELOPE, where a gather also passes. The column-oriented solve
   is therefore not forced anywhere; OTHER WAY forces the scatter itself. *Chosen: merge.*
5. **Dissection in FEWEST NEW ENTRIES.** A simple level-based dissection passes two of the three
   large decks (0.68 and 0.61 of RCM) and fails only the first (0.83). A better dissection might
   pass all three. I treat that as acceptable: it is a sound fill-reducing idea. *Chosen: keep the
   decks; least degree is the intended idea, dissection a possible alternative.*
6. **★ jobs 11 and 12** are float64-piloted only. The chapter agent pilots them in the engine
   before implementation.
7. **RENUMBER carries three sentences** (nearby numbers; hub last; start from the far edge). The
   second is a reminder of ARROW, and the third arrives with one deck, "the centre leaf". The
   alternative was to loosen ns until v1 passed, which no stress test could make safe: a family
   member where a low-degree unknown sits in the middle of the graph defeats v1 at any fixed
   factor that still forces renumbering. *Chosen: teach the far-edge start; v1 is a kept failing
   solution.*
8. **Loose accuracy tolerances in the storage jobs.** ENVELOPE and RENUMBER accept
   `scaledResidual` ≤ 10⁻², LISTS and OTHER WAY 10⁻³ per row. These follow from u = 5·10⁻⁶ and
   the stated length bounds, and every wrong program still fails by a wide margin. A tighter
   tolerance would need a shorter bound on row length. *Chosen: the loose tolerances.*
9. **Caps when a library edge may be served by a Bureau stand-in** (§5, "Not yet run"). *Chosen:
   set caps from the composed run; until then RENUMBER's caps carry 1.3 and BREAKDOWN's 1.15.* The
   composed runs for RENUMBER, HELPER and BREAKDOWN are owed before implementation.
10. **WEAK LINKS' "two by two" is outside the family bounds** (its corner is 1, not 1.5 × 3).
   *Chosen: keep it as a named, hand-sized exception and say so on the card.*
11. **WEAK LINKS' balance tolerance is 10⁻³, not Chapter 2's 10⁻⁴.** At 10⁻⁴ the third review's
   coherent arrow defeats the intended program. At 10⁻³ every named naive deck still fails, but
   "one cut off" by only 1.9 ×. To widen that margin without tightening the tolerance, the deck
   could be made larger (n = 50) so more of the exchange row is lost; not piloted. *Chosen: 10⁻³;
   the chapter agent reruns E6b on the final generator.*
12. **ENVELOPE fixes the storage layout** so that the factor can be checked. It costs the player
   freedom in bookkeeping and matches what RENUMBER's library edge already assumes. The factor
   check is piloted on the shipped decks, not on the E2d stress set. *Chosen: fixed layout.*
13. **RENUMBER's ns is tied to the intended program's own profile** as well as RCM's. A player's
   sound variant with a different neighbour order is not guaranteed to fit on every deck (E3c and
   the review tree show the spread between list order and degree order). *Chosen: the max rule;
   the card's hint describes the intended program; other orders are at the player's risk.*

---

## 7. Review log

**Round 1 (Codex, high effort).** Nine findings, all accepted and fixed:
1. RENUMBER did not check the returned numbering. It now checks profile(PAPᵀ) ≤ ns, piloted
   against a program that hides its numbering.
2. ENVELOPE's "SPD" family admitted a 2 × 2 that breaks rounded Cholesky. The family is now 1 %
   row dominance, stress-tested on 306 members.
3. WEAK LINKS admitted a last-pivot collapse. A ρ ≥ 10⁻² condition was added and calibrated on 600
   draws. The weakest-station-first control is now a listed passing alternative.
4. LISTS / OTHER WAY accuracy needed a degree bound (≤ 20 per row and column). The
   transpose-build alternative needs scratch the job does not give.
5. PARTIAL FACTOR decks had no triangles, so a diagonal-only shortcut passed. Triangle decks
   were added, and sorted rows are required.
6. BREAKDOWN's "no method can reach 10⁻³" claim was false. It was replaced by what the piloted
   iteration does and the rounded exact solution's residuals.
7. FEWEST evidence did not use the published caps, and the native was not what was described.
   It was rerun with the caps, and the native is defined as a reference solve with a tariff.
8. BREAKDOWN's "Jacobi" was mislabelled. True Jacobi was rerun; it still misses every truss cap.
9. Views that could not show what they promised: HELPER's trace now samples at `listmul`; the
   BREAKDOWN pivot plot was dropped; OTHER WAY no longer promises an uncapped step count.

**Round 2 (Codex, high effort).** Six findings, all accepted:
1. ENVELOPE's 10⁻⁴ was below what a long dot product can deliver at 6 digits: the review's long
   tiny star (n = 400) gave ERROR 3.90. Tolerance now 10⁻², argued from w·u ≤ 2·10⁻³; all 307
   stress members pass (worst 0.039, the star). The Gauss–Seidel control was rerun at the new
   tolerance with loose stops: it passes the ragged decks but fails the plate at every stop.
2. PARTIAL FACTOR's "diagonally dominant M-matrix" admitted a weakly dominant triangle that faults
   at 6 digits. The family is now 1 % row dominance; shipped decks rebuilt (leaking plates, net
   at the margin); 150 stress members pass, worst ERROR 0.18; both controls rerun on the new decks.
3. WEAK LINKS' 30·n cap was too tight for arrows with many weak stations (five weak: 1,757 against
   1,500). The family now allows at most three weak stations, the cap is 40·n, and E6b was rerun
   (27 adversarial decks at ≤ 70 %, 600 random draws at ≤ 57 %). "two by two" is declared a named
   exception.
4. RENUMBER's intended program (reversed BFS from a fewest-neighbour start) fails a family member
   with a leaf at the centre (8,164 cells against 7,433). The intended program now finds a far
   start by repeated breadth-first passes; "the centre leaf" was added as a deck, v1 became a kept
   failing solution, and 200 random graphs were checked (E3c). FEWEST's naive row was rerun with
   the new numbering (it still fails all three large decks).
5. BREAKDOWN listed "always α = 0.1" as failing, but at a looser stop it passes. Every control was
   rerun at seven stops and judged by the job's own measure and caps. Fixed shifts from 0.03 to 0.1
   are listed as passing alternatives; every non-shifting control fails at every stop.
6. LISTS used u = 5·10⁻⁷; the Mark III's u is 5·10⁻⁶. Tolerance raised to 10⁻³ with the bound of
   20 per row and column.

After round 2 I also read review-platform.md and applied findings 4, 8, 12, 15, 19, 21 and 26
(§4).

**Round 3 (Codex, high effort; the last round).** Seven findings, all accepted and fixed, each
with a rerun:
1. RENUMBER: the intended program can need far more than 1.7 × RCM (a tree, 645 against 297).
   ns now takes the larger of RCM's and the intended program's profile; all named failures
   survive (E3b, `NSRULE=max`).
2. WEAK LINKS: a coherent arrow inside the family gives balance 1.49·10⁻⁴. Tolerance 10⁻³; E6b and
   E6 rerun.
3. PARTIAL FACTOR: a hub with 100 neighbours breaks the accuracy argument. Family now has at most
   8 off-diagonal entries per row.
4. ENVELOPE: a factor-free SOR passed within the caps. A structural factor check with a fixed
   layout was added and piloted.
5. RANKING: at 6 digits the sum misses 10⁻⁴ at n = 1,000. Sum tolerance 10⁻³; the engine pilot
   remains owed.
6. BREAKDOWN: caps did not leave room for the stand-in. Caps now carry 1.15; every control was
   rejudged against them.
7. LISTS / OTHER WAY: underflow made some family members unanswerable. Magnitudes now in
   [10⁻⁶, 10⁶].

No fourth round was run (the brief allowed three). What remains open is listed in §6: the
composed runs with Bureau stand-ins, the engine pilots of the ★ jobs, the factor check on the
ENVELOPE stress set, and E6b on the final generator.
