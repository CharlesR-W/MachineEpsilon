# Track 8 · Subspaces

**Machine:** Mark IV, 7 significant digits. **Chapter:** `track: 'subspaces'`, `after: [4, 5]`;
jobs 5–8 carry `after: [6]`. **Entry point:** SPAN.

The operator is sealed. Every job reaches it only through the native `apply(x, y)`, which writes
y = A·x and costs 9 cycles per entry of x. At the start of the track the player has power steps
(DOMINANT), Gram–Schmidt (ORTHONORM), the 2 × 2 turn (NO SHEAR), BAND's elimination and Chapter 6's
conjugate directions. By the end they can:

- build an orthonormal basis of everything a few products can reach, cleaning each new vector before
  applying A again;
- take the best estimate of the largest eigenvalue from the whole span, not only the last vector;
- see that for a symmetric operator the small matrix has three diagonals, so three vectors suffice;
- recognise and cure the copies that appear when those three vectors lose orthogonality;
- tell the residual their program claims from the one f − A·u really has;
- solve a one-way (nonsymmetric) problem by picking the member of the span with the smallest residual.

Two ★ jobs add restarting with little memory and many shifts from one run.

All code below is in the NumPy-style, 0-indexed order code of EXPANSION §3. The evidence was run with a
7-digit emulator built on `src/engine/fp.js` (exact decimal rounding, ties to even, `dot` added left to
right in the engine's order). SPAN's first-draft programs were also run through today's 1-based engine
(`pilot-span-engine.mjs`), which gave the same figures as the emulator, and the reviewer ran the BEST IN
SPAN, COPIES and ONE-WAY FLOW programs in the real engine. Scripts and their outputs are in the scratch
directory `track08/` (full path in §5), and each number below names its script. Scripts named `e10*`
are the second revision (§7, round 2) and replace `e9*` figures where both exist; `e9*` replaced the
first draft's.

**How families and decks are stated.** No job claims a guarantee over a family defined by a random
distribution. Each card states bounds (sizes, scale, gaps, overlaps, step promises). The Bureau checks
every bound on the *loaded* inputs (after rounding to 3 figures) and rejects a deck that fails one. Deck
generators draw with a margin inside each bound. Every shipped deck, named or random, is screened before
the chapter is frozen: the stated bounds hold, the intended program passes within half the tolerance, and
the Bureau's reference is computed in float64. Calibration figures below count only members that meet
every stated bound after loading.

---

## 1. The ladder

| # | job | asked | naive program | deck it fails on, and how that shows | player's sentence | idea | exports | S | views |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **SPAN** | orthonormal columns Q, the first along b, each A·q_j a combination of the columns up to q_{j+1}, and how many columns m the rig gives (stop when nothing new is left) | power steps into the columns, normalised, then Gram–Schmidt over the columns (ORTHONORM's way, twice) | "bridge, k = 10": ERROR 1,500. The per-column plot shows A·q₈ leaving 15 % of itself outside the columns. "no new direction" (A = 2I, b = e₀): divide-by-zero fault | "By the ninth power, only the last two of its seven digits are new. Gram–Schmidt is cleaning noise. Clean each new vector before it goes back into the rig." | orthogonalise A·q against the columns so far (twice, as in the naive), normalise, apply A to *that* (Arnoldi); stop when what is left is tiny | – | **S** | `plot` (per column: the part of A·q_j outside the columns up to q_{j+1}, log); `heat` of \|QᵀQ − I\| (log) |
| 2 | **BEST IN SPAN** | the largest eigenvalue of a symmetric A from k tests (k = 2 on the rung, 10 otherwise) | DOMINANT: power steps; return the last Rayleigh quotient | "in the plane" (n = 3, k = 2): power gives 2.8, the answer is 3 (ERROR 6,667). "best 14": power misses by 2.1·10⁻² (ERROR 2,100) | "Two tests gave me a whole plane. The best vector in it is a 2 × 2 problem, as in NO SHEAR. With ten tests it is a 10 × 10 problem." | the matrix S = QᵀAQ of the operator on SPAN's basis (its numbers are SPAN's own coefficients); its largest eigenvalue by power steps on S (Rayleigh–Ritz) | – | – | `heat` of QᵀAQ on the player's Q (log); `ticks` of A's top eigenvalues with lam |
| 3 | **THREE VECTORS** | a chain of 30 weights on springs (d, e) whose strongest note is A's, from 30 tests, with room for only three n-vectors (n = 150) | job 2's program (needs a 150 × 30 table; none is given) or power steps | job 2's program needs a table that is not there; power misses by 10⁻² on the named decks | "The heat map in BEST IN SPAN was dark except for three diagonals: A·q only ever needed the last two columns. I don't need to keep the rest." | the three-term recurrence (Lanczos) | – | – | `ticks` of A's top eigenvalues with the chain's |
| 4 | **COPIES** | a chain of 40 whose four highest notes are A's, from 40 tests; a table of 40 readings is granted | job 3's three-term run | every named deck: the chain's top four notes are copies of λ₁ (within 2·10⁻⁶ on three decks; on "copies 3" three are, and the fourth is at 0.9988), ERROR 3.8·10⁴–4.3·10⁴; `ticks` stacks them | "Each time the top note settles, the run picks it up again from rounding. The new readings are no longer at right angles to the old ones, and I have room to clean them against all of them." | three-term step plus one cleaning pass against every stored reading (full re-orthogonalisation) | – | **S** | `ticks` (stacked, scaled by λ₁); `heat` of \|XᵀX − I\| for the readings sent to the rig (log); `trace` of each reading's part along A's top direction |
| 5 | **CLAIMED AND TRUE** | u with \|f − A·u\| ≤ 10⁻⁵·\|f\| on plates with copper strips | Chapter 6's conjugate directions, stopping when the updated r says so | "strips 1/10000, rivet": r claims 2.9·10⁻⁶, the true residual is 3.9·10⁻⁵ (ERROR 3.9); aiming 100× lower still gives 3.7 | "The r I carry along is not f − A·u any more. When it says done, measure it again, and carry on from what is really left." | when the updated residual says done, recompute f − A·u; if that is not done, restart from it | – | **S** | `trace` of the player's \|r\| and the true \|f − A·u\| |
| 6 | **ONE-WAY FLOW** | u with \|f − A·u\| ≤ 10⁻⁴·\|f\| on plates where a stream carries heat, within 100 tests; a table of 101 readings is granted | job 5's program | "stream 3, edge": the true residual is 6.0·\|f\| after 25 tests and 26·\|f\| after 100. Short-memory repairs (smallest residual along r, or along r and the last one or two steps) hit the quota on the eddy decks | "Without rounding, f and its first 25 products span a u ten thousand times better than f. Mine climbs away from it. My directions drift and my weights assume symmetry: I should build the span's basis clean, as in SPAN, and pick the u in it with the smallest residual." | GMRES: SPAN's basis, then a staircase least-squares problem solved by turns as each column arrives (or GCR: keep the images A·p at right angles) | – | – | `trace`: the player's true residual, and the exact-arithmetic Krylov minimum for that many tests |
| 7 ★ | **SHORT MEMORY** | the same with room for six readings, within 200 tests | job 6's program (needs the table) | needs a table that is not there; smallest-residual-along-r hits the quota on three "eddy 2" decks | "I can't keep the whole span. Keep five, take the best, and start again from there." | restart every five (GMRES(5)) or keep the last direction or two (GCR) | – | – | `trace` as in job 6 |
| 8 ★ | **MANY SHIFTS** | u for (A + σI)·u = f for six σ, within 65 tests | job 5's program six times, or warm-started from the last σ | "halves 1/3, rivet": 176 tests separately, 145 warm-started; call-quota fault | "The span of f, Af, … is the same for every σ: A + σI only moves the diagonal of the small table." | one Lanczos run; for each σ solve (T + σI)·y = β·e₀ and form u = Q·y | – | – | `plot` of each σ's true residual |

**Ladder honesty.** Jobs 1–4 form one ladder. SPAN's basis is what BEST IN SPAN needs, and the numbers
SPAN computes while cleaning *are* the small matrix. THREE VECTORS takes away BEST IN SPAN's n × k
table, and BEST IN SPAN's heat map is the evidence that the table may go. COPIES asks for a longer run of
THREE VECTORS' method, which then fails because of what the shorter run hid. (THREE VECTORS' `ticks` view
already shows, on some decks, a second dot creeping toward the top.) Jobs 5–6 are a **second ladder**
entered after core 6. CLAIMED AND TRUE is Chapter 6's method pushed to a tolerance where the updated
residual lies. ONE-WAY FLOW makes CLAIMED AND TRUE's accepted program fail for a reason the player can
see (no symmetry), and its cure reuses SPAN. Jobs 7 and 8 are ★ branches. SHORT MEMORY is job 6 under a
storage rule, and MANY SHIFTS joins job 3's recurrence to job 5's problem.

**What the quotas and storage rules force, and what they do not.** BEST IN SPAN's quota rules out power
steps and their extrapolations on the named decks. It does not rule out a polynomial filter
(Chebyshev steps on an interval fitted to the card's stated gap), which is a sound method and is accepted
(§2.2). THREE VECTORS' storage rule rules out keeping the basis. Lanczos and a fitted Chebyshev filter
both fit it, and both are accepted. COPIES teaches cleaning, but deleting copies with one's own
eigensolver also passes and is accepted (§2.4). ONE-WAY FLOW's quota rules out CG and the one- or
two-direction repairs. GMRES, FOM and truncated GCR pass, and BiCGSTAB passes the shipped numbering with
little to spare (§2.6). The quotas do not prevent recovering a plate's matrix by encoded probes (§2.6);
the cycle caps make a dense solve of it too slow, as estimated, not measured.

No job exports a routine. Every job's operator is sealed and reached by `apply` inside that job, and no
later job could call an earlier routine within its card. The previous job's program that "fails" against
THREE VECTORS and SHORT MEMORY does not compile there (it names a table the job does not have). Those
programs are kept as explanatory text, not in `solutions`, because JOB-AUTHORING requires every listed
solution to compile.

**Plates are numbered by the Office.** In jobs 5–8 each deck's plate reaches the player with its cells
in a hidden order: a fixed permutation per shipped deck, drawn from the seed `'perm ' + deck name` (for
SHORT MEMORY `'perm short ' + name`, for MANY SHIFTS `'perm shifts ' + name`) and frozen with the deck
(A → P·A·Pᵀ, f → P·f). In exact arithmetic Krylov methods do not depend on the numbering. At 7 digits
they do, because dot products are added in the hidden order, so every plate figure below was measured on
the frozen numbering (`e10d-plates-perm.mjs`, `e10e-shifts-perm.mjs`). The numbering defeats one
particular shortcut: five probes coloured by (row + 2·column) mod 5 recover the natural-order stencil, and
a band solve then finishes in five tests. It does not make recovering A impossible (§2.6). The card says it
in the fiction: "the Office's clerk numbers the cells in his own order."

### What changed from the §6.1 sketch, and why

- **SPAN's contract is backward, not forward.** The first two drafts compared the player's span with the
  exact Krylov space. That comparison is ill-conditioned whatever the method. The reviewer built a deck
  meeting every stated promise on which a two-pass program, orthogonal to 10⁻⁶, has a span sine of
  0.9999 (rounding seeds an eigendirection that b lacks, and later products amplify it). SPAN now checks
  what the later jobs use: orthonormal columns, the first along b, and the recurrence A·q_j ∈
  span(q₀ … q_{j+1}) to working accuracy, all in float64 on the player's own Q. The early stop is
  defined on the player's columns too (the new part of A·q below 10⁻³ of A·q), not by exact rank.
- **The intended cleaning is two passes**, the naive's own "twice", now done as the columns arrive.
  Over 818 varied decks two passes keep \|QᵀQ − I\| ≤ 3.9·10⁻⁶ and the recurrence ≤ 5·10⁻⁷. One pass
  reaches 0.64 on decks with one eigenvalue far above a low bulk (`e10a`). One pass is now a half-repair
  with its own named deck ("low bulk") in SPAN, and in BEST IN SPAN it misses the reviewer's "clear
  leader" deck by 13 % (`e10c`).
- **BEST IN SPAN's large-deck family is stated by checked bounds, and the contract rests on Kaniel–Paige.**
  With k = 10, λ₂ ≤ 0.8·λ₁ and b having at least 0.12 of its length along the top direction, the
  exact-arithmetic error is at most 8.21·10⁻⁶·λ₁. The printed 7-digit program is calibrated separately
  over 595 members spanning the whole stated range of λ₂ (0.1–0.8): worst 1.6·10⁻⁶ (`e10c`). The first
  draft's k = 8 decks are gone (Ritz values missed by up to 3.7·10⁻⁵, `e2b-best-cal.mjs`), and the small
  branch is now the rung alone.
- **The hidden operators are well mixed and scaled.** The first draft's operators fixed λ₁ = 1, so
  `return 1` passed. They were also built from three Householder reflections, which left one coordinate
  strongly aligned with the top eigenvector. Every eigenvalue job now uses an explicit random orthogonal
  W and a scale 10^U(−2, 2) (`lib2.mjs`), and every deck was re-selected. b's size is bounded on every
  card (largest entry between 10⁻² and 10²), so `sqrt(dot(b, b))` never overflows or underflows.
- **Polynomial filters are accepted.** With the gap stated on the card, Chebyshev steps on a fitted
  interval need no small matrix. The reviewer found a fixed setting per job that passes every named deck
  (BEST: 2.1·10⁻⁶–5.8·10⁻⁶; THREE: 6·10⁻⁸–2.1·10⁻⁶). They are sound and accepted. The same fixed BEST
  setting fails 191 of 595 random members (`e10c`), so a passing filter must fit its interval per deck.
- **THREE VECTORS returns the chain (d, e), and the Bureau finds its strongest note.** When the player
  found it by power steps on the chain, 29 of 100 random decks missed by up to 3.2·10⁻⁴: by step 30 a
  second copy of λ₁ is forming in the chain (at 0.993–0.99997·λ₁), and power steps cannot separate the
  two (`e9h-three-diag.mjs`). The chain format hints that two diagonals suffice, which BEST IN SPAN's heat
  map has already shown (Open question 5).
- **COPIES is not ★, returns the chain, and grants storage.** The Bureau compares the chain's four largest
  eigenvalues *with multiplicity*, so copies count. Deleting copies with one's own eigensolver passes and
  is accepted, so COPIES does not *force* cleaning (§2.4, Open question 4).
- **CLAIMED AND TRUE added** (curriculum review). **MANY SHIFTS added as ★** (curriculum review).
  **SADDLE removed** (to Equations II, curriculum review).
- **ONE-WAY FLOW accepts several realisations** of "the smallest residual the span allows": GMRES with
  turns on the staircase, truncated GCR (49 pairs plus three working fields fit the table), FOM, and
  BiCGSTAB. So a player who skipped STAIRCASE (core 4.8 ★) has a route that uses only SPAN's idea.
- **ONE-WAY FLOW's tolerance is 10⁻⁴.** At 10⁻⁶, every method tried (CG, MR, GCR, GMRES) stalled near
  10⁻⁵ on these plates (`e6b-flow.mjs`). That is a finding about those methods at 7 digits, not a proof
  that no 7-digit method can do better.
- **SHORT MEMORY's family is positive-real** (the symmetric part of A is positive definite). Then every
  restart length converges (Elman), which answers the cyclic-shift counterexample (feasibility review
  23).

---

## 2. Jobs

Common to all jobs:

- The native `apply(x, y)` writes y = A·x for the deck's sealed A. x and y are n-vectors and may be
  slices of a table (`apply(Q[:, j], w)`). Cost: 9 cycles per entry of x (1,296 for the 144-cell
  plates). It computes in float64 on the machine values of x and rounds each entry of y to 7 digits,
  with shadows as for any native. A call with y overlapping x is the fault *overlap* (`operatorNative`,
  EXPANSION §4.6).
- Hidden operators for jobs 1–4: A = W·diag(λ)·Wᵀ with W an explicit random orthogonal matrix (float64
  Gram–Schmidt, twice, of a Gaussian matrix drawn from the deck's seed) and λ scaled by 10^U(−2, 2)
  (`lib2.mjs: haarOperator`). The spectrum is exact by construction. Every nonzero eigenvalue is at least
  10⁻⁶ of the largest, stated on each card, so no response underflows when squared. Plates (jobs 5–8) are Chapter 6's
  12 × 12 cells with the edge held at zero (`plates.mjs`), in the frozen hidden numbering.
- Every b and f is rounded to 3 significant figures before loading, and its largest entry is between 10⁻²
  and 10² in size. Every bound is checked on the loaded vector, and the reference computations use it.
- **Calls** count: `info.calls.apply`. Where a job has a quota, the quota is a rule on the card and the
  fault is `call-quota` (EXPANSION §4.2). BEST IN SPAN needs a quota per deck (§3, need 1).
- Cycle caps below are about 2× the intended program's cycles. They are estimated from the emulator's
  operation counts at the 2.4 cycles per entry-operation measured on SPAN's engine pilot. The chapter
  agent replaces each with the measured figure × 2 (the 70 % headroom rule). Cycles force nothing in
  this track except where §2.6 says so; quotas and storage rules do.
- Wherever a figure is an "authoring margin" (target 0.4 × tolerance) rather than the public tolerance,
  the text says so.

### 2.1 SPAN (S)

**Card.** From the Bridge Office: "The rig is sealed. Put a load x on it and it reports the
deflections y. We want an orthonormal set of loads, the first along b, such that the rig's response to
each is made of that load, the ones before it and the next one. Stop when the rig has nothing new to
give, and say how many loads you have." **Returned:** Q (n × k; columns 0 … m − 1 are read) and
`return m`.

**Signature.** `def span(b, Q, w):      # n = len(b); k = columns of Q` (b read-only; Q and w may hold
old numbers).

**Family (stated on the card).** 3 ≤ n ≤ 60, 2 ≤ k ≤ 10, k ≤ n. A symmetric with eigenvalues in
[0, λmax], λmax between 10⁻² and 10², and every nonzero eigenvalue at least 10⁻⁶·λmax (so no response is
small enough to underflow when squared; the reviewer's diag(10⁻¹⁵², 2·10⁻¹⁵², 1) is outside). b as in
the common rules, b ≠ 0. *Step promise:* in exact
arithmetic on the loaded b, at each of the first k − 1 steps the part of A·q_j outside the columns so far
is either at least 5 % of \|A·q_j\| or nothing (below 10⁻⁹ of it, the exact breakdown cases). Card: "At
each step the rig's new part is at least a twentieth of what it returned, or nothing at all."

**Acceptance** (float64, on the player's Q_m = Q[:, 0:m]; nothing is compared with the exact Krylov
space; norms are computed with scaling, so nothing underflows in the checker):
- m is an integer with 1 ≤ m ≤ k, or the run fails with "span returned m = 0";
- orthonormal: ‖Q_mᵀQ_m − I‖_F ≤ 10⁻³;
- first column along b: sine of the angle between q₀ and b ≤ 10⁻⁵;
- recurrence: for j = 0 … m − 2, the part of A·q_j outside span(q₀ … q_{j+1}) is at most 10⁻⁴·\|A·q_j\|
  (projection by a float64 least-squares fit, so it does not assume the player's columns are exactly
  orthonormal);
- the stop, on the player's own columns: for j ≤ m − 2, the part of A·q_j outside span(q₀ … q_j) is at
  least 10⁻³·\|A·q_j\| ("column j + 1 carried something new"); if m < k, that part for j = m − 1 is at
  most 10⁻³·\|A·q_{m−1}\| ("the rig had nothing new");
- A·q_j = 0 counts as nothing new: its new part and its recurrence residual are both 0, so the player
  must stop there. (Without this rule the reviewer's A = diag(0, 1, 1), b = e₀, k = 2 let an arbitrary
  second column pass; with it, Q = [e₀, e₁], m = 2 fails and the intended program's m = 1 passes,
  `e10h-span-zero.mjs`.)

ERROR = max(orthonormality/10⁻³, start sine/10⁻⁵, recurrence/10⁻⁴). The stop conditions are pass or
fail, with the messages "column 4 carries nothing new from the rig" or "the rig still had something new
after column 3". Because the stop is judged on the player's columns, two operators that the 7-digit rig
cannot tell apart (the reviewer's A = I against A = diag(1, 1 + 10⁻¹⁰, 1)) are judged alike.

**Decks** (`e10b-span-named.mjs`; ERROR of the naive, one pass as you go, and two passes as you go):

| deck | n, k | naive | one pass | two passes (intended) | purpose |
|---|---|---|---|---|---|
| three stations | 3, 3; A = [[2,1,0],[1,2,1],[0,1,2]], b = (1, 0, 0) | 0 | 0 | 0 | by hand |
| small | 20, 4 | 0.11 | 0.019 | 0.0091 | the naive passes |
| bridge, k = 8 | 40, 8 | 37 | 0.077 | 0.015 | the naive fails |
| bridge, k = 10 (two decks) | 40 and 60, 10 | 1,500 | 0.11, 0.31 | 0.014, 0.012 | **named failing deck** for the naive |
| low bulk | 40, 10; λ₁ = 1, the rest in [0.13, 0.49] | 2,500 | 70 | 0.014 | **named failing deck** for one pass (orthonormality 0.070) |
| no new direction | 20, 5; A = 2I, b = e₀ | divide by zero | m = 1, 0 | m = 1, 0 | exact breakdown |
| three notes | 40, 6; eigenvalues 0.2, 0.55, 1 (a third each, scaled), b random | 5,800, and m = 6 fails the stop | m = 3, 0.014 | m = 3, 0.014 | the machine remainder at step 3 is about 10⁻⁶ of \|A·q\|, not zero: catches "stop when it is exactly zero" |
| random | family | | | | |

(Two passes' ERROR is set by the start sine, about 10⁻⁷ from rounding b/\|b\|, over 10⁻⁵; one pass's by orthonormality over 10⁻³.)

Calibration (`e10a-span-backward.mjs`, 818 decks meeting every stated bound out of 864 drawn; layouts
uniform, four clusters, one outlier, a narrow top block, geometric, and low bulk; b dense, tilted to one
end, or concentrated in the top block; n 12–60, k 4–10): two passes (modified or classical Gram–Schmidt)
have orthonormality ≤ 3.9·10⁻⁶, recurrence ≤ 5.0·10⁻⁷, start sine ≤ 1.9·10⁻⁷, and no stop errors:
0 failures. One pass: recurrence ≤ 8.3·10⁻⁷ but orthonormality up to 0.64 (low bulk), 0.21 (outlier),
0.10 (clusters), 0.04 (uniform). The naive: recurrence up to 0.72, failing 553 of 818. The reviewer's
12-point deck (exact span lost to rounding) passes two passes at ERROR 0.0012 under this contract, although
its forward sine is 1.00 (`e10b`).

**Limits.** 70,000 cycles per deck (estimate: the first-draft one-pass pilot took 12,865 at n = 40,
k = 10; the second pass adds about the same again for cleaning, so about 21,000 at n = 40 and 31,000 at
n = 60). No quota.

**Memory.** b (in), Q (n × k, out), w (n, scratch).

**Natives.** `apply`. **Library:** none. `orthonorm` (4.3: m ≤ 16, n ≤ 8) is outside its card here.

**Intended program** (the one `e10a`/`e10b` run as "two passes"):

```python
def span(b, Q, w):            # n = len(b); k = columns of Q
    Q[:, 0] = b / sqrt(dot(b, b))
    for j in range(1, k):
        apply(Q[:, j - 1], w)
        a = sqrt(dot(w, w))
        for t in range(2):              # clean twice, as the naive did, but now as each column arrives
            for i in range(j):
                d = dot(Q[:, i], w)
                w[:] = w - d * Q[:, i]
        s = sqrt(dot(w, w))
        if s <= 0.001 * a:              # the rig gave nothing new
            return j
        Q[:, j] = w / s
    return k
```

At a breakdown the machine remainder is about 10⁻⁶ of \|A·q\| (exactly 0 for A = 2I); elsewhere it is at
least 0.05 (`e10a`: smallest 0.050). Any threshold between about 10⁻⁴ and 10⁻² works, and the Bureau's
10⁻³ sits in the middle.

**Naive program** (kept in `solutions` as `naive`):

```python
def span(b, Q, w):
    Q[:, 0] = b / sqrt(dot(b, b))
    for j in range(1, k):
        apply(Q[:, j - 1], w)
        Q[:, j] = w / sqrt(dot(w, w))
    for j in range(1, k):                   # ORTHONORM, twice over to be safe
        for t in range(2):
            for i in range(j):
                d = dot(Q[:, i], Q[:, j])
                Q[:, j] = Q[:, j] - d * Q[:, i]
        Q[:, j] = Q[:, j] / sqrt(dot(Q[:, j], Q[:, j]))
    return k
```

**Half-repairs and the decks that catch them.**
- Powers, then Gram–Schmidt (once or twice): orthonormal, but the recurrence fails on "bridge, k = 10".
- Clean as you go, one pass: "low bulk" (orthonormality 0.070, ERROR 70).
- Clean as you go, no stop rule: "no new direction" faults (divide by zero), and "three notes" returns
  m = 6, failing the stop condition.
- Stop rule `if s == 0`: "three notes" (remainder about 10⁻⁶, not 0).

**Passing alternatives.** Classical Gram–Schmidt twice (`e10a`: same figures); Householder reflections
built as the columns arrive (not piloted).

**Views.** `plot`: x = column j = 0 … m − 2, y = the part of A·q_j outside span(q₀ … q_{j+1}) over
\|A·q_j\| (log), the Bureau's own acceptance measure, with the tolerance line. On "bridge, k = 10 (40)" the
naive's values climb 2.6·10⁻⁷, 8.8·10⁻⁷, 4.1·10⁻⁶, 1.4·10⁻⁵, 9.4·10⁻⁵, 4.5·10⁻⁴, 4.1·10⁻³, 0.020, 0.15
(`e10b`). The intended stays below 10⁻⁶. `heat`: \|QᵀQ − I\| on log scale, which shows red late columns
for one pass on "low bulk". The drift view as today.

**Memos.** 1: "On *bridge, k = 10* the plot shows the rig's response to each column leaving more and
more outside your next column. Take your ninth power and remove its parts along the eight before it.
Compare the length of what is left with the length of the power." 2: "What is left is 10⁻⁵ of the power
(`e10b`: 4.4·10⁻⁵ at column 8, 1.0·10⁻⁵ at column 9): only the last two of its seven digits carry
anything new. Each power step pulls the vector toward A's top direction, so by the ninth step almost all
of it was already in the earlier columns. Gram–Schmidt cannot restore digits that rounding has already
taken." Last: "Clean each new vector against the columns you have *before* you put it back into the rig,
then normalise it, and apply the rig to that clean column. The rig then sees only vectors at right angles
to the earlier ones, so nothing piles up toward the top direction. Clean twice, as you did before: one
pass leaves a trace of the earlier columns once the rig has settled on its top direction. When the clean
part is tiny compared with what the rig returned, the rig has nothing new to give: stop and report how
many columns you have." Accepted-panel note: Arnoldi (1951); "twice is enough" (Kahan, Parlett).

**S.** One object, a basis whose columns the rig maps into the next column, computed two ways. On the
named deck the naive's late columns are not that object at 7 digits. The plot shows it and the contract
rejects it.

### 2.2 BEST IN SPAN

**Card.** From the Admiralty: "The hull's strongest mode: the largest eigenvalue of the sealed stiffness.
Each test on the rig costs a day: you may use it k times, no more." **Returned:** `return lam`.

**Signature.** `def best(b, Q, S, v, w):    # n = len(b); k = columns of Q = tests allowed`.

**Family.**
- *The rung:* the single deck "in the plane", stated on the card.
- *Large decks (all other decks):* k = 10, 40 ≤ n ≤ 60, A symmetric with eigenvalues in [0, λ₁], λ₁
  between 10⁻² and 10², λ₂ ≤ 0.8·λ₁ (card: "the strongest mode is at least 1.25 times the next"). The
  part of b along the top eigenvector is between 0.12·\|b\| and 0.3·\|b\|, and every step's new part is at
  least 5 % of \|A·q\| (no early stop), both checked on the loaded b. The target is the largest
  eigenvalue, which is also the largest in size, because A is positive semidefinite. Kaniel–Paige: the
  best value in the 10-test span is within (tan φ / T₉(1.5))² ≤ 8.21·10⁻⁶ of λ₁ (relative) in exact
  arithmetic, for any arrangement of the other eigenvalues.

**Acceptance.** |lam − λ₁| ≤ 10⁻⁵·λ₁. Quota: `apply` at most k times (2 on the rung, 10 on the others).

**Decks.**

| deck | n, k | purpose |
|---|---|---|
| in the plane | 3, 2; A = [[2,1,0],[1,2,0],[0,0,0.5]], b = (1,0,0) | rung. Eigenvalues 3, 1, 0.5. Power steps give 2 and then 2.8 (ERROR 6,667). The plane of b and A·b is (e₀, e₁), which holds the top eigenvector (1,1,0)/√2. The 2 × 2 matrix there is [[2,1],[1,2]], whose larger eigenvalue is 3. The printed program returns 3.000001 |
| clear leader | 40, 10; λ₂ = 0.3·λ₁, the rest in [0.12, 0.29]·λ₁, part along top 0.17 (the reviewer's deck, seed "clear leader 1") | power passes (1.6·10⁻⁷); **named failing deck for one cleaning pass** (0.129, ERROR 12,900); two passes 8.1·10⁻⁷ |
| best 3, best 4, best 11, best 14 | 60, 10 | **named failing decks** for power and its repairs (below) |
| old numbers in S | as best 3, S preloaded with 9.99 | catches a program that fills only half of S |
| random | large-deck family | |

Named decks (`e10c-best.mjs named`; seeds "e9b best10 3/4/11/14"; errors relative to λ₁, tolerance
10⁻⁵; power, Aitken and best-in-plane from `e9b-best.mjs named`):

| deck | part along top | printed (two passes) | power | Aitken on last three | best-in-plane each step | Chebyshev (m₀ 2, g 1.175) |
|---|---|---|---|---|---|---|
| best 3 | 0.16 | 2.7·10⁻⁷ | 1.4·10⁻² | 1.2·10⁻³ | 4.6·10⁻⁴ | 2.1·10⁻⁶ |
| best 4 | 0.14 | 8.7·10⁻⁷ | 1.6·10⁻² | 2.0·10⁻³ | 5.0·10⁻⁴ | 4.3·10⁻⁶ |
| best 11 | 0.14 | 8.3·10⁻⁷ | 2.3·10⁻² | 5.9·10⁻³ | 1.3·10⁻³ | 2.4·10⁻⁶ |
| best 14 | 0.13 | 3.4·10⁻⁷ | 2.1·10⁻² | 3.9·10⁻³ | 8.1·10⁻⁴ | 5.8·10⁻⁶ |

Calibration of the printed program (`e10c-best.mjs random`): 595 members meeting every stated bound
after loading (of 600 drawn), with λ₂ drawn over 0.1–0.8 of λ₁ and the rest of the spectrum in four
layouts (wide, packed just below λ₂, low, and a narrow gap). Two passes: worst 1.6·10⁻⁶ (ERROR 0.16) in
every band of λ₂. One pass: fails 148 of 595 (worst 0.38), in every band of λ₂, because once the top
direction has converged one pass leaves enough of it in the new column to spoil S's upper part (the
reviewer's diagnosis of "clear leader"). The first draft's one-pass calibration (`e9g`, λ₂ only in
0.6–0.8 and one layout) missed this. Power steps pass many random members (best 3·10⁻¹⁰); the named decks
are where they do not.

**Limits.** Quota as above. Cycles: 140,000 per deck. The reviewer ran this printed program in the real
engine on all seven named decks (including "old numbers in S"): every one passed, worst error
8.68·10⁻⁷·λ₁, at most 65,370 cycles.

**Memory.** b (in), Q (n × k), S (k × k), v, w (n each), all scratch. The card calls Q and S "two tables
for your own use".

**Natives.** `apply`. **Library:** none. On the rung the player may call `axes(a, b, d)` → `c, s`
(NO SHEAR, 5.5, not ★) on [[2,1],[1,2]], within its card (sizes ≤ 10³⁰, b = 1). The large decks do not
use `axes` or `rotate`. Not used: `spectrum` (5.6: n ≤ 6 and accuracy 10⁻⁴·‖A‖); `dominant` (5.1: n ≤ 8,
entries ≥ 10⁻³); `fullspectrum` (★); `rotate` (TURN's card allows rotated entries to be off by 10⁻⁴, too
coarse for a 10⁻⁵ eigenvalue).

**Intended program** (`e10c: printedBest2`).

```python
def best(b, Q, S, v, w):       # n = len(b); k = columns of Q = tests allowed
    for i in range(k):
        S[i, :] = 0
    Q[:, 0] = b / sqrt(dot(b, b))
    for j in range(k):
        apply(Q[:, j], w)
        for t in range(2):                     # SPAN's cleaning, twice; the numbers add up in S
            for i in range(j + 1):
                c = dot(Q[:, i], w)
                S[i, j] = S[i, j] + c
                w[:] = w - c * Q[:, i]
        if j + 1 < k:
            Q[:, j + 1] = w / sqrt(dot(w, w))
    for i in range(k):                          # S is symmetric: copy the upper part down
        for j in range(i):
            S[i, j] = S[j, i]
    v[:] = 0                                    # power steps on S (k numbers, no more tests)
    v[0] = 1
    for step in range(100):
        for i in range(k):
            w[i] = dot(S[i, :], v[0:k])
        lam = dot(v[0:k], w[0:k]) / dot(v[0:k], v[0:k])
        v[0:k] = w[0:k] / sqrt(dot(w[0:k], w[0:k]))
    return lam
```

S's largest eigenvalue is at least about 1.25 times its second (Cauchy interlacing: θ₂ ≤ λ₂ ≤ 0.8·λ₁, and
θ₁ is within 10⁻⁵ of λ₁), and S is positive semidefinite, so 100 power steps from e₀ converge. On the rung
the same code returns 3.000001 (`e10c named`).

**Half-repairs and the decks that catch them.** Power steps: "in the plane", all named "best" decks.
Aitken on the last three quotients: the "best" decks (1.2·10⁻³–5.9·10⁻³). Best vector in the plane of v
and A·v at every step: passes "in the plane", fails the "best" decks (4.6·10⁻⁴–1.3·10⁻³). One cleaning
pass: "clear leader" (0.129). Re-applying A to each column of Q to form S: call-quota fault on every deck.
Filling S only on and above the diagonal and running power steps on all of it: "old numbers in S".

**Passing alternatives.**
- Chebyshev acceleration on an interval fitted to the stated gap. The reviewer's fixed setting (two power
  steps, then Chebyshev steps damping [0, 1.175 × the last quotient], `cheb(2, 1.175)` in `e10c`) passes
  all four named decks (2.1·10⁻⁶–5.8·10⁻⁶), but the same setting fails 191 of 595 random members. A filter that fits its interval per deck is accepted if it
  passes.
- S from the lower part (diagonal and the lengths), with two passes. Not recalibrated; the one-pass
  version was within 8.4·10⁻⁷ over 300 decks with λ₂ in 0.6–0.8 (`e9g`).
- Jacobi turns on S with the player's own 7-digit rotations. Not piloted; accepted if it passes.

**Views.** `heat`: \|QᵀAQ\| on log scale, computed by the Bureau in float64 from the player's Q (so it
shows the projection whatever the player did to S). On the named decks, with the one-pass Q of `e9b`,
the entries more than one place off the diagonal are 9.4·10⁻⁶–2.4·10⁻⁵ of the band, which is the
picture THREE VECTORS depends on (the chapter agent re-measures it with two passes). `ticks`: A's top
five eigenvalues as ticks and lam as a dot.

**Memos.** 1: "On *in the plane* you can see the answer by hand. b and A·b span the plane of the first
two axes, and A's strongest mode lies in that plane. Your two quotients are 2 and 2.8, not 3." 2: "The
last vector is one point of the plane. Every vector in the plane can be made from the two products you
have, without a third test. Which one has the largest quotient?" Last: "Write the operator's action on
the plane as a 2 × 2 table: entry (i, j) is q_i · A·q_j. Its larger eigenvalue (NO SHEAR's turn, or
power steps on the table) is the largest quotient over the plane. With k tests the same table is k × k.
You computed its numbers while cleaning in SPAN: add up both passes. Its largest eigenvalue is the best
estimate the k tests allow, and power steps on the small table cost no tests." Accepted-panel note:
Rayleigh–Ritz; Chebyshev acceleration.

### 2.3 THREE VECTORS

**Card.** From the Admiralty: "Larger hulls (150 stations). The rig's tape has room for three readings
of 150 numbers, nothing else. 30 tests. Give us a chain of 30 weights on springs, d the stiffness at
each weight and e the spring between neighbours, whose strongest note is the hull's; the Bureau will
sound the chain." **Returned:** d (30), e (29).

**Signature.** `def chain3(b, d, e, u, v, w):  # n = len(b) = 150; k = len(d) = 30`.

**Family** (checked on the loaded b). n = 150, k = 30. A symmetric with eigenvalues in [0, λ₁], λ₁
between 10⁻² and 10², and λ₂ ≤ 0.95·λ₁. The part of b along the top eigenvector is at least 0.05·\|b\|,
and every step's new part is at least 5 % of \|A·q\|. Kaniel–Paige: (tan φ / T₂₉(1.105))² ≤ 5.6·10⁻⁹ in
exact arithmetic.

**Acceptance.** The Bureau computes the largest eigenvalue θ of the chain (diagonal d, off-diagonal e) in
float64: |θ − λ₁| ≤ 10⁻⁵·λ₁. Quota: 30 tests. **Storage rule** (on the card): "Room for n numbers: u, v
and w only. b may be read, not written. d and e hold 59 numbers, fewer than one reading."

**Decks.**

| deck | purpose |
|---|---|
| clear leader (λ₂ = 0.5 λ₁) | power passes; warm-up. A second copy of λ₁ forms in the chain; `ticks` shows it, and the strongest note is still right |
| three 47, three 96, three 105 | **named failing decks** for power and best-in-plane (below) |
| random | family |

Named decks (`e9c2-three.mjs named`, seeds "e9c three 47/96/105"; part along the top direction
0.050–0.060): printed 1.1·10⁻⁸–2.7·10⁻⁷; power 9.7·10⁻³–1.3·10⁻²; best-in-plane 5.8·10⁻⁴–1.0·10⁻³.
Over 100 random members (λ₂ 0.85–0.95, part along the top 0.05–0.15; `e9c2-three.mjs random`): printed
≤ 9.1·10⁻⁷ (median 8.5·10⁻⁸), power 2.3·10⁻⁶–4.7·10⁻³, best-in-plane 1.6·10⁻⁶–1.5. (The recurrence keeps
no basis, so the one-pass question of BEST IN SPAN does not arise: copies of λ₁ in the chain do not move
its top value.)

**Limits.** Quota 30. Cycles: 200,000 per deck (estimate: the run about 70,000).

**Memory.** b (in), d, e (out), u, v, w (n each, scratch).

**Natives.** `apply`. **Library:** none.

**Intended program.**

```python
def chain3(b, d, e, u, v, w):   # n = len(b) = 150; k = len(d) = 30
    u[:] = 0
    v[:] = b / sqrt(dot(b, b))
    s = 0
    for j in range(k):
        apply(v, w)
        w[:] = w - s * u              # only the last two columns had anything to remove
        d[j] = dot(v, w)
        w[:] = w - d[j] * v
        if j + 1 < k:
            s = sqrt(dot(w, w))
            e[j] = s
            u[:] = v
            v[:] = w / s
```

**Previous program against this job.** BEST IN SPAN's program names the tables `Q` and `S`, which this
job does not have. It is kept as explanatory text with the compile message (not in `solutions`).

**Half-repairs.** Power steps, returned as a one-weight chain (d[0] = estimate, the rest 0): named decks
9.7·10⁻³–1.3·10⁻². Best-in-plane each step: named decks 5.8·10⁻⁴–1.0·10⁻³. "Clean only against what I
have room for" *is* the intended method, and that is the natural way in.

**Passing alternatives.** α computed before or after removing s·u. Chebyshev acceleration on a fitted
interval, returned as a one-weight chain: the reviewer's fixed setting (m₀ 3, g 1.2) passes all three
named decks (6·10⁻⁸–2.1·10⁻⁶); it was not calibrated on random members. Accepted if it passes.

**Views.** `ticks`: A's top five as ticks and the chain's eigenvalues as dots, stacked, scaled by λ₁. On
some decks a second dot sits just below λ₁, at 0.993–0.99997·λ₁ (`e9h`). This previews COPIES.

**Memos.** 1: "Your BEST IN SPAN program needs a table of 150 × 30, and there is room for three
readings. Look again at BEST IN SPAN's heat map." 2: "Everything more than one place above the diagonal
was rounding. When you cleaned A·q_j, only q_j and q_{j−1} had anything to remove." Last: "Keep the last
two clean vectors. Apply the rig to the newest, remove its parts along those two, and normalise: that
is the next one. The two numbers you removed are the chain's stiffness d[j] and the spring e[j−1]."
Accepted-panel note: Lanczos (1950); Chebyshev acceleration.

### 2.4 COPIES (S)

**Card.** From the Admiralty: "Its four highest notes. A chain of 40 weights on springs whose four
highest notes are the hull's. 40 tests. The Bureau grants a table of 40 readings for this job."
**Returned:** d (40), e (39).

**Signature.** `def chain4(b, d, e, Q, w):   # n = len(b) = 100; k = len(d) = 40; Q is n by 40`.

**Family** (checked on the loaded b). n = 100, k = 40. A symmetric with eigenvalues in [0, λ₁], λ₁
between 10⁻² and 10². λ₂ is between 0.6 and 0.7 of λ₁. Consecutive gaps among λ₁ … λ₅ are at least
0.03·λ₁, all other eigenvalues lie below λ₅ − 0.03·λ₁, and a quarter of them lie below λ₁/4. All
eigenvalues are simple ("no two notes of the hull are the same"). b has at least 0.02·\|b\| along each of
the top four eigenvectors, and every step's new part is at least 5 % of \|A·q\|.

**Acceptance.** The Bureau computes the chain's eigenvalues in float64 and compares its four largest,
*counted with multiplicity*, with λ₁ … λ₄: max |θ_i − λ_i| ≤ 10⁻⁵·λ₁. Quota: 40 tests.

**Decks** (`e9d-copies.mjs named`, seeds "e9d copies 1–4"; all four are named failing decks; errors
relative to λ₁):

| deck | top five / λ₁ | printed (clean against all) | its \|q_i·q_j\| | plain three-term | its \|q_i·q_j\| | clean against the last 20 only | plain stopped at its best k (oracle) |
|---|---|---|---|---|---|---|---|
| copies 1 | 1, .6629, .6290, .5956, .5539 | 2.5·10⁻⁷ | 1.8·10⁻⁷ | 0.40 | 0.59 | 0.34 | 2.6·10⁻² |
| copies 2 | 1, .6965, .6523, .6177, .5728 | 3.5·10⁻⁷ | 3.2·10⁻⁷ | 0.38 | 0.55 | 0.30 | 2.4·10⁻³ |
| copies 3 | 1, .6741, .6340, .6024, .5629 | 4.1·10⁻⁷ | 3.6·10⁻⁷ | 0.40 | 0.56 | 0.33 | 1.4·10⁻² |
| copies 4 | 1, .6548, .6110, .5701, .5267 | 3.7·10⁻⁷ | 2.5·10⁻⁷ | 0.43 | 0.72 | 0.35 | 3.7·10⁻⁴ |

The "plain" columns are `e9d`'s ordering (d taken before the step back is removed). THREE VECTORS'
printed program removes the step back first; run as the previous program (`e10g-copies-previous.mjs`)
it misses the named decks by 0.40, 0.38, 0.40 and 0.43, with oracle best stops 0.034, 0.032, 7.4·10⁻⁴
and 5.5·10⁻³. Its chain's top four notes, over λ₁, are 0.9999999, 0.9999996, 0.9999990, 0.9999984 on
"copies 1" (then 0.6629), within 1.5·10⁻⁶ of 1 on "copies 2" and "copies 4", and 1.0000000, 1.0000000,
0.9999998, 0.9988279 on "copies 3". On every named deck the error is therefore about 1 − λ₄/λ₁. Over the
40 random members it misses by 0.34–0.48, and its oracle best stop by 1.4·10⁻⁴–0.040 (none within 10⁻⁵).

Over 40 random members (`e9d-copies.mjs random`): printed 7.7·10⁻⁸–9.1·10⁻⁷, its orthogonality
≤ 4.7·10⁻⁷; plain 0.36–0.48; last 20 only 0.30–0.40; the oracle best stop 2.3·10⁻⁵–3.8·10⁻², so early
stopping, even with hindsight, passes none of them.

**Limits.** Quota 40. Cycles: 900,000 per deck (estimate 430,000: tests 36,000, cleaning about 390,000).

**Memory.** b (in), d, e (out), Q (100 × 40, the granted table), w (n). d and e have 79 cells, fewer than
one reading.

**Natives.** `apply`. **Library:** none.

**Intended program.**

```python
def chain4(b, d, e, Q, w):     # n = len(b) = 100; k = len(d) = 40; Q is n by 40
    Q[:, 0] = b / sqrt(dot(b, b))
    for j in range(k):
        apply(Q[:, j], w)
        d[j] = dot(Q[:, j], w)
        w[:] = w - d[j] * Q[:, j]
        if j > 0:
            w[:] = w - e[j - 1] * Q[:, j - 1]
        for i in range(j + 1):                 # clean once more against every stored reading
            c = dot(Q[:, i], w)
            w[:] = w - c * Q[:, i]
        if j + 1 < k:
            e[j] = sqrt(dot(w, w))
            Q[:, j + 1] = w / e[j]
```

The three-term step followed by a cleaning pass against all readings is itself two passes over the
latest two readings and one over the rest; it stays at 5·10⁻⁷ or better (`e9d`).

**Previous program against this job.** THREE VECTORS' run with k = 40 (it compiles here; kept in
`solutions` as `previous`): every named deck, 0.38–0.43 (`e10g`).

**Half-repairs and the decks that catch them.**
- Stop early: no single k works on every deck. Even the best k for each deck, chosen with hindsight,
  misses the named decks by 7.4·10⁻⁴–0.034 with THREE VECTORS' order (`e10g`; 3.7·10⁻⁴–2.6·10⁻² with
  `e9d`'s).
- Clean against the last few readings (2, 5, 10, 20): 0.30–0.47 on every deck, because the converged
  direction lives in the early readings (`e4g-local.mjs` on first-draft decks; last 20 on the revised
  decks: 0.30–0.35).

**Passing alternatives.**
- Clean twice; classical Gram–Schmidt cleaning.
- Selective cleaning against converged directions only (Parlett–Scott). It needs eigenvectors of the
  chain; accepted if it passes.
- **Identify and delete the copies** (Cullum–Willoughby style). Run the plain recurrence, find the
  chain's eigenvalues at two lengths with one's own Sturm-count bisection, keep the values that persist,
  merge duplicates, and return them as a diagonal chain with zero springs. The reviewer ran this in the
  real engine on the first-draft named decks. It passed all four (ERROR 0.020–0.20) in 229,000–233,000
  cycles. It is sound, so it is accepted (Open question 4).

**Views.** `ticks`: A's top six eigenvalues as ticks and the chain's eigenvalues as dots, coincident dots
*stacked*, on an axis scaled by λ₁ and windowed to [0.4, 1.05] (§3, need 4). The plain chain shows a stack
of four dots at 1. `heat`: \|XᵀX − I\| (40 × 40, log), where X holds the 40 vectors the player sent to
`apply`, recorded at the checkpoint before each call (§3, need 2). It works whatever the player stores.
The plain run shows a block of large entries between the late readings and the early ones. `trace`
(checkpoint before each `apply`): \|x · u₁\| for the vector x about to be sent, with u₁ A's top
eigenvector. It falls to rounding as the run leaves u₁, then grows back each time a copy forms.

**Memos.** 1: "On *copies 1* the chain's top four notes all sit at the hull's highest, 1 to six digits on
the scaled axis; the hull's next note is 0.66. The `ticks` view stacks them." 2: "Look at the heat map of
the readings you sent. The late ones are not at right angles to the early ones. The loss comes with
convergence: once the top note has settled, rounding brings the top direction back into the new readings,
and the run finds the same note again." Last: "The table is granted for this. After the three-term step,
clean the new reading once more against every reading you have stored, then normalise. The chain is then
the operator's table on readings that stay at right angles, and each note appears once." Accepted-panel
note: Lanczos with full re-orthogonalisation; Paige (1971) on loss of orthogonality and convergence;
Cullum and Willoughby on identifying copies.

**S.** One object, the chain T = QᵀAQ on the Krylov basis, computed by the plain recurrence and by the
cleaned one. The plain one loses it on every named deck, `ticks` and `heat` show it, and the contract
rejects it.

### 2.5 CLAIMED AND TRUE (S)

**Card.** From the Heat Office: "Plates with copper strips. Temperatures u with f − A·u at most 10⁻⁵ of
f, by the Office's own measurement. The Office's clerk numbers the cells in his own order."
**Returned:** u.

**Signature.** `def settle(f, u, r, p, w):    # n = len(f) = 144`. (`solve` is taken by Chapter 1.)

**Family.** Chapter 6's 12 × 12 plate, edge held at zero, cells in the frozen hidden order. Conductance 1,
except every fourth column (j % 4 == 0) of cells in the Office's drawing, which has conductance c between
1 and 10⁴. Loads as in Chapter 6 (rivet, edge, two plates, corners, random spots). A is symmetric
positive definite. Only these strip plates were calibrated. Copper islands and strips along rows were
tried, and some method and load pairs stalled there (`e5c-floors.mjs`; `e5d.txt`, "strips 1/3000 rows,
plates"), so they are outside the family. The reviewer notes that check-and-restart does reach 3.7·10⁻⁶
on one island deck, so this is not an impossibility claim.

**Acceptance.** \|f − A·u\|/\|f\| ≤ 10⁻⁵, computed by the Bureau in float64 on the returned u.

**Decks** (`e10d-plates-perm.mjs claimed`, on the frozen numbering; true residual / tolerance, and tests
used; the methods aim at 0.4 × tolerance; a 2,000-test cap):

| deck | naive (trust r) | intended (check and restart) | aim 100× lower, trust r | recompute r every step | replace r every 10 steps, keep p |
|---|---|---|---|---|---|
| plain plate, rivet | 0.57 in 32 | 0.23 in 35 | 0.53 in 42 | 0.20 in 64 | 0.27 in 35 |
| strips 1/100, rivet | 2.0 in 85 | 0.29 in 95 | 2.1 in 116 | 0.33 in 182 | 0.65 in 125 |
| strips 1/10000, rivet | **3.9** in 115 | 0.39 in 127 | 3.7 in 197 | 0.52, at the 2,000 cap | **1.3** in 183 |
| strips 1/10000, random | **4.6** in 255 | 0.36 in 273 | 4.6 in 317 | 0.24 in 584 | 0.30 in 323 |

"plain plate, rivet" is the warm-up (everything passes). The named failing deck is
"strips 1/10000, rivet". On it the naive's own r ends at 2.9·10⁻⁶·\|f\|, while the true residual is
3.9·10⁻⁵·\|f\|; the two first differ by a factor of two at test 77 (own 1.2·10⁻⁵, true 3.0·10⁻⁵;
`e10f-claimed-memo.mjs`). The numbering matters at 7 digits: on the natural numbering the same naive
ended at 6.3, and the reviewer found the "replace every 10" variant running to 2,000 tests on four other
numberings of this deck. The wider calibration of the first draft (`e5d.txt`, 25 decks, natural
numbering) had the intended program at 0.13–0.39 of the tolerance; the chapter agent reruns any further
shipped deck on its frozen numbering.

**Limits.** Cycles: 2 × the intended figure per deck, at about 2,750 cycles per test (roughly 100,000 /
260,000 / 350,000 / 750,000). That cap also rejects "recompute every step" on "strips 1/10000, rivet".

**Memory.** f (in), u (out), r, p, w (n each, scratch; three, as in Chapter 6).

**Natives.** `apply` (cost 1,296). **Library:** none. Chapter 6's `conjugate` is bound to conductances
1–4 and a fixed stop of 10⁻⁴, so it is outside its card here.

**Intended program.**

```python
def settle(f, u, r, p, w):     # n = len(f) = 144
    goal = 1.6e-11 * dot(f, f)              # (0.4 x 1e-5)^2 |f|^2
    u[:] = 0
    r[:] = f
    rr = dot(r, r)
    while rr > goal:
        p[:] = r
        while rr > goal:                    # Chapter 6's conjugate directions
            apply(p, w)
            pw = dot(p, w)
            a = rr / pw
            u[:] = u + a * p
            r[:] = r - a * w
            rn = dot(r, r)
            p[:] = r + (rn / rr) * p
            rr = rn
        apply(u, w)                         # measure what is really left
        r[:] = f - w
        rr = dot(r, r)
```

**Naive program** (kept): the inner loop alone.

**Half-repairs.** Aim lower and trust r: 2.1–4.6 on the strip decks. The true residual floors while r
keeps falling. Recompute r = f − A·u every step: doubles the tests per step and does not reach the aim on
"strips 1/10000, rivet" within the cycle cap. Replace r every 10 steps while keeping p (van der Vorst–Ye
style, but without their safeguards): fails "strips 1/10000, rivet" (1.3). Measure once at the end and
report: the same as naive.

**Passing alternatives.** Residual replacement with a restart of p at other moments is accepted when it
meets the contract and the cycle cap; not every interval does. Restarting at every step is steepest
descent, which on "strips 1/10000, rivet" is still at 0.12 of \|f\| after 254 tests and 1.4·10⁻³ after
2,000 (reviewer's run, frozen numbering). The intended program is the case "restart when r says done". Probing every cell and solving directly: no quota here, but a
dense elimination of 144 unknowns (about 10⁶ multiply–adds) exceeds the cycle caps by the same estimate
as in §2.6. Not piloted.

**Views.** `trace` (checkpoints before each `apply` and at the end, §3 need 2): series "your r" =
\|r\|/\|f\| read from the player's r, and "true" = \|f − A·u\|/\|f\| from the player's u (float64),
against the number of tests completed. Both are memory arrays, current at every checkpoint. The naive
picture: the two lines agree down to about 10⁻⁵ and then separate. "your r" goes on falling to its stop
at 2.9·10⁻⁶, and "true" flattens near 4·10⁻⁵. The intended picture shows the restart drawing "your r"
back up to "true", and then both falling.

**Memos.** 1: "On *strips 1/10000, rivet* your r ends at 2.9·10⁻⁶ of f. The Office measures 3.9·10⁻⁵.
The trace shows where the two lines part, near test 77." 2: "Your r is never measured: each step
subtracts a·w from it. The rounding in each new u, and in each w, is never passed on to r. On the strips
the plate is 10⁴ times stiffer in places, so A turns a small rounding in u into an error in f − A·u that
is up to 10⁴ times larger. r knows nothing of it." Last: "When r says done, measure f − A·u with one more
test. If it is not done, start the directions again from what you measured." Accepted-panel note:
residual replacement; the gap between the recursive and the true residual (Greenbaum; van der Vorst and
Ye).

**S.** One object, the residual of u, computed by recursion and by measurement.

### 2.6 ONE-WAY FLOW

**Card.** From the Water Board: "The plates now sit in a stream that carries heat downstream. Within 100
tests, temperatures u with f − A·u at most 10⁻⁴ of f. The Board grants a table of 101 readings for this
job. The cells are in the clerk's order." **Returned:** u.

**Signature.** `def flow(f, u, Q, H, y, z, t):   # n = len(f) = 144; Q is n by 101; H is 101 by 100; y, z,
t have 101 numbers each`.

**Family.** Chapter 6's plate (conductance 1), cells in the frozen hidden order, with first-order upwind
convection: each cell receives heat from its upstream neighbour (`plates.mjs`). Streams: uniform velocity
(vx, vy) with \|v\| ≤ 4. Eddies: velocity (c(i − 5.5)/5.5, −c(j − 5.5)/5.5) with c ≤ 6. A is
nonsymmetric. Its symmetric part is positive definite, stated on the card as "the plate still loses heat
at its edge in every pattern". The intended program does not break down within 100 tests on the shipped
decks.

**Acceptance.** \|f − A·u\|/\|f\| ≤ 10⁻⁴ (float64, returned u). Quota: 100 tests.

**Decks** (`e10d-plates-perm.mjs flow`, frozen numbering; tests to reach the authoring target
0.4·10⁻⁴; the exact-arithmetic Krylov minimum from `e9e-flow-trace.mjs`, which does not depend on the
numbering):

| deck | CG (job 5's program): true residual / \|f\| after 25 and 100 tests | along r | GCR 1 | GCR 2 | GCR(49) | BiCGSTAB | GMRES (intended), ERROR | Krylov minimum below 10⁻⁴ from test |
|---|---|---|---|---|---|---|---|---|
| stream 3, edge | 6.0, 26 | 71 | 31 | 29 | 26 | 36 | 26, 0.35 | 25 |
| eddy 4, rivet | 0.99, 7.0 | 365 | 178 | 171 | 57 | 73 | 57, 0.36 | 54 |
| eddy 6, corners | 3.6, 15 | 250 | 155 | 150 | 69 | 99 | 65, 0.33 | 62 |

"stream 3, edge" is the named failing deck for job 5's program, and the warm-up for short-memory repairs.
The eddy decks are the named failing decks for the repairs that keep one or two directions: call-quota
fault. BiCGSTAB passes the frozen numbering but has no margin on "eddy 6, corners" (99 of 100); the
reviewer found it needing 103 tests on another numbering of that deck, and stopping at 97 with true
residual 1.0011·10⁻⁴ on a third. It is sound and accepted when it passes; the decks do not promise it a
pass.

**Recovering A.** The quota does not prevent it. The reviewer recovered every entry of all three
shuffled named plates in 72 tests by probing pairs of cells with weights 1 and 1,024 and decoding the
known grid of coefficients. A dense elimination of the recovered 144 × 144 matrix needs about 10⁶
multiply–adds, roughly 2.4 M cycles at the measured rate, above every cap below (estimate, not run).
A player who also rebuilds the grid order from the recovered matrix and eliminates in a band could fit;
that is a sound and inventive method and is accepted if it passes.

**Limits.** Quota 100. Cycles: 2 × the intended figure per deck, estimated at 288,000, 1,141,000 and
1,451,000 (2.9 M in all), which is heavy for the guideline (Open question 2). The reviewer ran the
printed program on all three decks in the real engine on one numbering and found the estimates
reasonable.

**Memory.** f (in), u (out), Q (144 × 101, the granted table), H (101 × 100), y, z, t (101 each). All
are scratch, named neutrally.

**Natives.** `apply`. **Library:** none. `rotate` (TURN, 4.7) on length-1 slices would be within its size
limits, but its card allows 10⁻⁴ error, so the intended code makes its own turns (three lines each).
`staircase` (4.8 ★: square n ≤ 12) is outside its card and not needed.

**Intended program.**

```python
def flow(f, u, Q, H, y, z, t):     # n = len(f) = 144; Q is n by 101; H is 101 by 100
    u[:] = 0
    beta = sqrt(dot(f, f))
    Q[:, 0] = f / beta
    y[:] = 0
    y[0] = beta                                  # the right-hand side, turned as we go
    j = 0
    while j < 100 and abs(y[j]) > 0.4e-4 * beta:
        apply(Q[:, j], Q[:, j + 1])
        for i in range(j + 1):                   # SPAN's cleaning; H holds the numbers
            H[i, j] = dot(Q[:, i], Q[:, j + 1])
            Q[:, j + 1] = Q[:, j + 1] - H[i, j] * Q[:, i]
        h = sqrt(dot(Q[:, j + 1], Q[:, j + 1]))
        Q[:, j + 1] = Q[:, j + 1] / h
        for i in range(j):                       # earlier turns, on the new column
            a = z[i] * H[i, j] + t[i] * H[i + 1, j]
            H[i + 1, j] = z[i] * H[i + 1, j] - t[i] * H[i, j]
            H[i, j] = a
        rho = sqrt(H[j, j] * H[j, j] + h * h)    # a new turn removes h
        z[j] = H[j, j] / rho
        t[j] = h / rho
        H[j, j] = rho
        y[j + 1] = -t[j] * y[j]
        y[j] = z[j] * y[j]
        j += 1
    for i in range(j - 1, -1, -1):              # work back up the triangle
        a = y[i]
        for l in range(i + 1, j):
            a -= H[i, l] * y[l]
        y[i] = a / H[i, i]
    for i in range(j):
        u[:] = u + y[i] * Q[:, i]
```

\|y[j]\| is the residual of the best u in the span so far, known without forming u. At the stop the true
residual is 2.9·10⁻⁵–3.6·10⁻⁵ against the authoring target 4·10⁻⁵ (`e6e`, `e10d`), so the estimate is
honest at this tolerance. One cleaning pass suffices here (the recurrence and the smallest residual do
not need orthogonality to 10⁻⁶ at a 10⁻⁴ tolerance; `e10d`: ERROR 0.33–0.36); two passes are accepted.

**Previous program against this job.** Job 5's program grows away from the answer on every deck (CG needs
symmetry): 6.0·\|f\| after 25 tests on "stream 3, edge".

**Half-repairs.** Through AᵀA: there is no `applyT`. Smallest residual along r (one test per step): 71–365,
a quota fault on the eddy decks. Along r and the last step (GCR 1) or the last two (GCR 2): 150–178 on
the eddy decks, a quota fault.

**Passing alternatives.**
- Truncated GCR with 49 (p, A·p) pairs plus three working fields in the table: 26, 57 and 69 tests.
- FOM, which is within 1–2 tests of GMRES here (`e6c-fom.mjs`, with a float64 small solve, natural
  numbering; the 7-digit version is for the chapter agent to pilot).
- BiCGSTAB, with the caveat above.
- Restarted GMRES where it fits.

**Views.** `trace`, against the number of tests completed. "your u" is \|f − A·u\|/\|f\| from the
player's u in memory, float64, recorded at the checkpoint before each `apply` (so the point at x = 25 is
the u formed from 25 tests) and at the end. For GMRES it sits at 1 until the end and then drops. "Krylov
minimum (exact arithmetic)" is, at each test count j, the smallest \|f − A·x\|/\|f\| over x in
span{f, Af, …, A^(j−1)f}, computed by the Bureau in float64 before the run (two-pass Arnoldi, turns on the
staircase). It is a property of the plate and load, not of the vectors the player sent: at 7 digits CG's
own vectors span a worse space (best residual over them 0.12 after 26 tests, by the reviewer's run). The
reference is computed until it falls below 10⁻¹² or the new part of a step falls below 10⁻¹² of \|A·q\|,
and after that the tail is marked "below 10⁻¹²" rather than drawn as a value. For "stream 3, edge" it is
0.16 at j = 10 and 3.4·10⁻⁵ at j = 26 (`e9e`), and falls below 10⁻¹² at j = 46 (7.3·10⁻¹³, reviewer's
run). For CG the reference line falls while "your u" climbs. The card names the line "the smallest
residual of any u made from f, A·f, …, A^(j−1)·f, without rounding". It is not a bound over every way of
choosing tests: a player may test any vectors.

**Memos.** 1: "On *stream 3, edge* the trace's reference line shows what 26 tests could give without
rounding, from f and its first 25 products: 3·10⁻⁵ of f. After 25 tests your u is 6 times f away, and
climbing." 2: "Conjugate directions choose each step's weight as if the plate were symmetric. In a
stream, A pushes heat one way, and those weights no longer bring u closer. Two things go wrong at once:
the directions you test drift away from a clean basis of the span (the best u over your own tested
vectors is still 0.12 of f after 26), and the weights follow the wrong rule. GMRES fixes both."
Last: "Keep the span's basis clean, as in SPAN. Its numbers say A·Q_j = Q_{j+1}·H, a table one row taller
than it is wide (a staircase). The residual of u = Q_j·y is β·e₀ − H·y in the basis, so choose y to make
that smallest. Turn the staircase into a triangle one column at a time, as in STAIRCASE: the last entry of
the turned right-hand side is then the residual, so you know when to stop before forming u. Or keep each
A·p at right angles to the earlier ones, so that each step's best weight is independent of the others."
Accepted-panel note: GMRES (Saad and Schultz, 1986); GCR; FOM; BiCGSTAB.

### 2.7 ★ SHORT MEMORY

**Card.** As job 6, with room for six readings only (F, 144 × 6) and a small table (8 × 8), within 200
tests. **Returned:** u. **Signature:** `def short(f, u, F, H):   # n = len(f) = 144; F is n by 6; H is
8 by 8`.

**Family.** Job 6's family with eddy speed c ≤ 2 and streams \|v\| ≤ 4, in the frozen hidden order. It is
positive-real, so restarted GMRES and GCR converge for any restart length (Elman 1982). The cyclic shift
of feasibility review 23 is not positive-real and is outside the family.

**Acceptance.** As job 6. Quota 200.

**Decks** (`e10d-plates-perm.mjs short`, frozen numbering, tests to 0.4 × tolerance):

| deck | GMRES(5) | GCR 1 | GCR 2 | BiCGSTAB | along r (to the public tolerance) |
|---|---|---|---|---|---|
| stream 3, edge | 39 | 31 | 29 | 38 | 71 (66) |
| eddy 2, rivet | 133 | 109 | 101 | 61 | 327 (291) |
| eddy 2, edge | 135 | 117 | 111 | 73 | 302 (265, and then just above it) |
| eddy 2, random | 140 | 123 | 116 | 71 | 315 (279) |

Along r fails the three eddy decks even at the public tolerance. The reviewer found it passing
"eddy 2, corners" at 180, so that deck is not shipped. GMRES(5) peaks at 140, 70 % of the quota.

**Limits.** Quota 200. Cycles: about 5,500 per test for GMRES(5), so a 1,600,000 cap per deck; about
1.7 M in all.

**Memory.** f (in), u (out), F (n × 6), H (8 × 8: 64 cells). **Natives:** `apply`. **Library:** none.

**Intended.** GMRES(5): job 6's program with five columns, then u is updated and the method restarts
from r = f − A·u (one test). **Passing alternatives:** GCR 1 and GCR 2 (truncated, no restart),
BiCGSTAB. This is an open job.

**Views.** As job 6. The reference line is labelled "Krylov minimum without restarting (exact
arithmetic)", since a restarted method keeps a smaller space than every test it has made. It is computed
through 200 tests by the rule of §2.6 (marked "below 10⁻¹²" once it falls there).

**Previous program.** Job 6's program names a table this job does not have (explanatory text).

### 2.8 ★ MANY SHIFTS

**Card.** From the Heat Office: "One plate, one load, six cooling rates σ: solve (A + σI)·u = f for each,
to 10⁻⁴, within 65 tests. A table of 66 readings is granted. Cells in the clerk's order." **Returned:**
U (144 × 6). **Signature:** `def shifts(f, s, U, Q, T):  # n = len(f) = 144; 6 = len(s); Q is n by 66; T
is 66 by 4`.

**Family.** Chapter 6 plates (conductances 1–4, as in Chapter 6's family): uniform, copper ×4 centre,
halves 1 and 3, in the frozen hidden order. σ = 0, 0.02, 0.1, 0.5, 2, 8, given in s in increasing order.

**Acceptance.** For each i, \|f − (A + s[i]·I)·U[:, i]\|/\|f\| ≤ 10⁻⁴. Quota 65.

**Decks** (`e10e-shifts-perm.mjs`, frozen numbering; tests to the authoring target; worst true residual
of the one-run program):

| deck | six separate CG runs | warm-started, largest σ first | one run (intended) |
|---|---|---|---|
| uniform, rivet | 111 | 99 | 27 (3.0·10⁻⁵) |
| copper ×4, random | 160 | 137 | 39 (2.3·10⁻⁵) |
| halves 1/3, rivet | 176 | 145 | 43 (3.2·10⁻⁵) |

The intended program uses 43/65 = 66 % of the quota. A fully cleaned run needs 27–42. The controls use
the player's own shifted product (`apply` rounded to 7 digits, then σ·x added at 7 digits; `e10e` after
round 3). The reviewer recovered the shuffled copper plate's matrix in 48 tests by encoded probes; six dense
solves would then exceed the cycle cap (estimate), as in §2.6.

**Limits.** Quota 65. Cycles: about 330,000 per deck intended, so a cap of 700,000.

**Memory.** f, s (in), U (out), Q (144 × 66, granted), T (66 × 4). **Natives:** `apply`. **Library:**
none. `bandsolve` requires diagonal dominance, which T + σI need not have, so the elimination is the
player's own, as in BAND.

**Intended.** THREE VECTORS' recurrence with the readings kept in Q, and d and e in T. After each step,
solve (T + s[0]·I)·y = β·e₀ by BAND's elimination into T[:, 2]. Stop when e_j·\|y_j\| ≤ 0.4·10⁻⁴·β,
which is the residual of the hardest shift (σ = 0). Then for each σ solve again and form U[:, i] = Q·y.

**Half-repairs.** Separate runs and warm starts: quota fault on every deck.
**Passing alternative.** Shifted CG (one residual, six iterates and six directions: U and six columns of
Q). Not piloted; accepted if it passes.

**Views.** `plot`: x = the six shifts as categories (σ = 0 must appear, so not a log axis; §3 need 7),
y = true residual of each column of U (log), with the tolerance line.

---

## 3. Platform needs beyond EXPANSION §4–5

1. **Per-deck call quota.** BEST IN SPAN allows 2 tests on "in the plane" and 10 on the others. Today
   `limits.calls` is per job. Minimal example:
   ```js
   decks: [{ name: 'in the plane', dims: { n: 3, k: 2 }, calls: { apply: 2 }, inputs: { b } }, …]
   ```
   Rule: a deck's `calls` overrides `limits.calls`; the card states the quota as "k tests".
2. **Diagnostic checkpoints: before a native call, and at the end.** This answers platform review
   findings 4 and 21 for this track. A job names its checkpoints; each produces one record.
   - `before: 'apply'`: after the call's arguments are bound and before the native runs. The record may
     read memory (the player's arrays as they stand) and the bound arguments (`call.args.x`, a float64
     copy of the machine values about to be sent).
   - `end`: after the routine returns normally, before Verify discards the run. On a fault there is no
     end record; the records up to the fault are kept.
   - Every record carries `x = info.calls.apply` *before* the call (tests completed so far), the
     checkpoint name, and named channels (`{ your: number | null, true: number | null }`); null is drawn
     as a gap. The trace plots channels against x, never against point numbers, so thinning keeps x.
   - Per-run state (`info.state`, the same as the natives see) lets a measure accumulate, as COPIES does
     with the vectors sent.

   Minimal example (ONE-WAY FLOW):
   ```js
   samples: { at: ['before:apply', 'end'], measure(test, mem, info, call) {
     return { your: resid(test, mem.u), ref: test.krylovMin[info.calls.apply] ?? null };
   } }
   ```
   COPIES: `measure` pushes `call.args.x` into `info.state.X` and returns `{ top: |x·u₁| }`; its `heat`
   view reads `info.state.X` from the last record. No method can avoid the checkpoints, because `apply`
   is the only access to A. What each record means for a particular method (for GMRES "your u" is 0 until
   the end) is stated in the view's caption, not assumed.
3. **Returned scalars reach `check`.** SPAN returns m and BEST IN SPAN returns lam. Minimal example:
   `check(test, mem, info) { const m = info.returned.m; … }`, with the routine declaring
   `results: [{ name: 'm', type: 'int' }]` (typed results: platform review 1). A routine that ends without
   `return` fails with "span returned nothing".
4. **`ticks` with a window and a scale.** COPIES needs the top of the spectrum drawn wide enough to
   separate 0.63 from 0.66, with stacks of two to four. Example:
   `{ truth, marks, scale: lam1, window: [0.4, 1.05], stack: true }` (values are divided by `scale`).
5. **Large tables in the memory panel.** Q is 144 × 101 in ONE-WAY FLOW and 100 × 40 in COPIES. The
   memory panel shows such a table as a heat strip (log magnitude) with hover values, not as cells.
6. **Runtime.** ONE-WAY FLOW's three decks take about 2.9 M cycles, CLAIMED AND TRUE's four about 1.5 M,
   SHORT MEMORY's about 1.7 M. The engine agent measures Verify time on these before the chapter is
   frozen (Open question 2).
7. **`plot` with categorical x.** MANY SHIFTS plots six shifts including σ = 0:
   `{ x: [0, 1, 2, 3, 4, 5], xlabels: ['0', '0.02', '0.1', '0.5', '2', '8'], series: […], logy: true }`.
8. **Explanatory non-compiling programs.** THREE VECTORS and SHORT MEMORY show the previous job's program
   failing to compile against the new storage. JOB-AUTHORING requires every program in `solutions` to
   compile, so these go in the job's notes, not `solutions`. No engine change is needed unless the
   owner wants the curriculum suite to check them (then: `solutions: [{ name, src, expect: 'compile-error' }]`).
9. **Frozen hidden numbering per deck** (jobs 5–8). The deck stores its permutation (or its seed), and
   the plate operator, the loads, the reference curves and the checker all use it. Changing the
   permutation changes the 7-digit figures, so it is part of the deck, like its load.

---

## 4. Answers to the reviews

**Feasibility review.**
- **1 (library contracts).** No job relies on a core routine's accuracy. The only optional edge is `axes`
  on the 2 × 2 rung, within its card. `rotate` was dropped because TURN's card allows 10⁻⁴ error.
  Rejected as outside their cards: `orthonorm`, `spectrum`, `dominant`, `conjugate`, `staircase`,
  `bandsolve`. Nothing is called across tracks.
- **8 (trace cannot sample the iterate).** Checkpoints before each `apply` and at the end read memory
  arrays and bound arguments, with the test count as x (§3, need 2). ONE-WAY FLOW's reference line
  depends only on the test count and is labelled as the exact-arithmetic Krylov minimum.
- **9 (spy cannot show "tridiagonal up to rounding"; coincident ticks).** BEST IN SPAN uses `heat` on log
  scale of QᵀAQ from the player's Q. COPIES uses `ticks` with stacking, a scale and a window (need 4).
- **21 (breakdown, starting vector, targets, reference).** SPAN defines the stop on the player's own
  columns (new part below 10⁻³), with decks for exact zero (A = 2I) and rounded zero (three notes), and
  no exact rank is claimed. Every eigenvalue job states an overlap floor and a 5 % step promise, checked
  after loading, so no run stops early. Targets are the largest eigenvalues of positive semidefinite
  operators, so algebraic and magnitude targets agree. SPAN's reference is backward (the recurrence on the
  player's Q), never a table of powers. BEST IN SPAN's heat view exposes the projection that THREE
  VECTORS needs.
- **22 (COPIES storage and multiplicity).** A 40-reading table is granted as a card rule. The spectrum is
  simple with gaps ≥ 0.03·λ₁. The memos say the loss comes *with* convergence. The contract checks the
  chain's top four with multiplicity, so copies count. Deleting copies with one's own eigensolver passes
  and is accepted (§2.4). Open question 4.
- **23 (restart counterexample).** SHORT MEMORY's family is positive-real. Restarting converges by
  Elman's bound, and the decks show it (39–140 tests).
- **36 (claimed versus true).** CLAIMED AND TRUE is that lesson, with a trace of both residuals.
- **General (unmeetable contracts).** SPAN's contract is backward and met by two passes on every deck
  tried, including the reviewer's ill-conditioned one. BEST IN SPAN and THREE VECTORS rest on Kaniel–Paige
  for their stated bounds (8.21·10⁻⁶ and 5.6·10⁻⁹ in exact arithmetic), and the printed 7-digit programs
  are calibrated on members meeting every bound after loading. COPIES, CLAIMED AND TRUE, ONE-WAY FLOW and
  the ★ jobs are calibrated on their shipped decks, on the frozen numbering (§5).

**Curriculum review.**
- **Rung n = 3, k = 2** for BEST IN SPAN: "in the plane".
- **COPIES non-★:** yes. Plain runs, early stopping and local cleaning miss on every named deck. Cleaning
  is the taught method, but not the only one that passes (§2.4).
- **CLAIMED AND TRUE with a trace overlay:** added.
- **ONE-WAY FLOW's AQ = QH from SPAN's coefficients:** the last memo says it, and SPAN's contract is now
  exactly that relation. The staircase is solved by the player's own turns, and GCR is accepted for
  players without STAIRCASE ★.
- **SADDLE** moved out. **MANY SHIFTS** added as ★.
- **★ CG–Lanczos link** (eigenvalue estimates from CG's own coefficients): not designed; Open question 3.
- **ONE SWEEP** (memory traffic of MGS against CGS2) belongs to Track 10 (The drum).

---

## 5. Evidence index

Directory: `/tmp/claude-1000/-home-crw-Programming-MachineEpsilon/54e72898-5aff-4914-a1f6-08786ab77813/scratchpad/track08/`.
Library `lib.mjs` (7-digit operations through `fp.js`, reference Arnoldi), `lib2.mjs` (well-mixed scaled
operators), plates `plates.mjs`, frozen numbering `e10d-plates-perm.mjs: permFor, permuted`.

| job | claim | script (output) | figures |
|---|---|---|---|
| SPAN | backward contract; two passes, one pass, naive over 818 decks | `e10a-span-backward.mjs` (`e10a.txt`) | §2.1 |
| SPAN | A·q = 0 case under the checker | `e10h-span-zero.mjs` (`e10h.txt`) | §2.1 |
| SPAN | named decks; reviewer's 12-point deck; memo figures | `e10b-span-named.mjs` (`e10b.txt`) | §2.1 |
| SPAN | engine agrees with emulator (first draft) | `pilot-span-engine.mjs` | one pass, 12,865 cycles per deck at n = 40, k = 10 |
| SPAN | first-draft forward-family evidence (superseded) | `e9a-span.mjs`, `e1d-outliers.mjs`, `e1e-ratio.mjs`, `e1f-family.mjs` | |
| BEST | two passes over λ₂ 0.1–0.8; one pass; Chebyshev fixed setting | `e10c-best.mjs random` (`e10c-random.txt`) | §2.2 |
| BEST | named decks, clear leader, rung | `e10c-best.mjs named` (`e10c-named.txt`), `e9b-best.mjs` (`e9b-named.txt`) | §2.2 |
| BEST | k = 8 dropped; first-draft one-pass calibration | `e2b-best-cal.mjs`, `e9g-best-n40.mjs`, `e9f-best-diag.mjs` | |
| THREE | power steps on the chain fail near copies | `e9h-three-diag.mjs` | 29 of 100 decks miss by up to 3.2·10⁻⁴; exact top within 5.8·10⁻⁷ |
| THREE | calibration and named decks | `e9c2-three.mjs` (`e9c2-random.txt`, `e9c2-named.txt`) | §2.3 |
| COPIES | named decks and calibration | `e9d-copies.mjs` (`e9d-named.txt`, `e9d-random.txt`) | §2.4 |
| COPIES | THREE VECTORS' printed program as the previous program | `e10g-copies-previous.mjs` (`e10g.txt`) | §2.4 |
| COPIES | first-draft evidence | `e34-lanczos.mjs`, `e4b-copies-outlier.mjs`, `e4f-orth.mjs`, `e4g-local.mjs`, `e4c-dedupe.mjs`, `e4e-diag.mjs` | |
| CLAIMED | shipped decks on the frozen numbering; memo figures | `e10d-plates-perm.mjs claimed` (`e10d-claimed.txt`), `e10f-claimed-memo.mjs` (`e10f.txt`) | §2.5 |
| CLAIMED | natural-numbering calibration | `e5d-claimed-cal.mjs` (`e5d.txt`), `e5e-halfrepairs.mjs`, `e5c-floors.mjs` | |
| FLOW | shipped decks on the frozen numbering | `e10d-plates-perm.mjs flow` (`e10d-flow.txt`) | §2.6 |
| FLOW | Krylov minimum; natural-numbering controls; FOM | `e9e-flow-trace.mjs`, `e6d-flow-cal.mjs` (`e6d.txt`), `e6e-flow-named.mjs`, `e6c-fom.mjs`, `e6b-flow.mjs`, `e6f-gcr-table.mjs` | |
| SHORT | shipped decks on the frozen numbering | `e10d-plates-perm.mjs short` (`e10d-short.txt`) | §2.7 |
| SHIFTS | shipped decks on the frozen numbering | `e10e-shifts-perm.mjs` (`e10e.txt`); first draft `e8-shifts.mjs` | §2.8 |

---

## 6. Open questions (my choices, for the owner to confirm)

1. **Polynomial filters pass BEST IN SPAN and THREE VECTORS.** I accepted them as sound (§2.2, §2.3) and
   kept the stated gap, which the contracts need to be theorems. A fixed filter setting fails a third of
   BEST IN SPAN's random members, so random decks push a filter toward fitting its interval per deck,
   but nothing forces the small matrix. If the owner wants the ladder's idea forced, the alternative is
   to drop the numeric gap from the cards and accept contracts that are calibrated rather than proved.
2. **Runtime.** ONE-WAY FLOW's three decks take about 2.9 M cycles. If Verify is too slow, use 10 × 10
   plates (the eddy figures need re-piloting) or drop "stream 3, edge" and rely on the eddy decks.
3. **★ CG and Lanczos are one process** (curriculum review): eigenvalue estimates from CG's own α and β.
   Not designed. It would fit after CLAIMED AND TRUE.
4. **COPIES does not force cleaning.** Identifying and deleting copies passes and is accepted. Forcing
   cleaning would need a contract that plain runs plus deletion cannot meet. Eigenvectors probably do not
   do it (converged Ritz vectors from the plain run are accurate, by Paige's theory; not piloted).
5. **THREE VECTORS' chain format** tells the player that two diagonals suffice. Asking for lam instead
   leaves the small eigenvalue problem to the player, which fails on near-copies unless they bring in
   bisection by pivot signs, which the core does not teach. An alternative is a Bureau native
   `note(d, e)` returning the chain's strongest note, with the job returning lam. That gives the same
   hint.
6. **SPAN now asks for two passes** (the naive's "twice", moved into the loop). The one-pass method is a
   half-repair with its own deck. If the owner prefers SPAN to carry one idea only, the alternative is to
   relax orthonormality to 0.7 (one pass reaches 0.64 on the 818 decks, so this would be a thin and
   uncalibrated margin) and move "twice" to BEST IN SPAN's "clear leader".
7. **SHORT MEMORY is open:** GMRES(5), truncated GCR and BiCGSTAB all pass.
8. **Encoded probing is not blocked.** The quotas allow recovering a plate (72 tests in ONE-WAY FLOW, 48
   in MANY SHIFTS); the cycle caps are estimated to block a dense solve but not a solver that rebuilds a
   band order. I accept such a program if it passes. If the owner wants recovery excluded, the hidden
   numbering is not enough; the operator would need noise or a test budget below about 50.
9. **No exports.** If wave 2 promotes "projection onto a block of vectors" to the core, SPAN's routine
   is the natural candidate.
10. **Underflow is excluded by the family, not by the programs.** The printed programs normalise with
    `sqrt(dot(w, w))`, which underflows for responses near 10⁻¹⁵⁰. I bounded the spectra instead (nonzero
    eigenvalues at least 10⁻⁶ of the largest). If the owner wants programs that survive any scale, the
    printed code would scale each vector by its largest entry before squaring.
11. **Not re-reviewed:** the round-3 fixes (§7). The chapter agent should rerun `e10a`, `e10e`, `e10g` and
    `e10h` and the engine runs of SPAN and BEST before freezing the chapter.

---

## 7. Review log

**Round 1** (Codex, high effort). Findings and what was done:

1. BEST IN SPAN's printed program (Jacobi with `axes`/`rotate`) missed by 0.5–1.2·10⁻⁵. → Power steps
   on S with no library calls; that exact program calibrated.
2. SPAN's family let narrow active spectra through (one-pass orthogonality 1.41). → Round 1: family by
   b's weights plus a step promise. Superseded in round 2 (backward contract, two passes).
3. SPAN's "three shapes" deck was not a breakdown at 3 digits, and A = 2I broke the stated family. →
   Round 1: an exact few-notes branch. Superseded in round 2 (stop defined on the player's columns).
4. Happy breakdown in later jobs. → Step promises (≥ 5 %) on every eigenvalue family; THREE VECTORS no
   longer normalises after the last test.
5. `rotate`'s 10⁻⁴ card tolerance. → No `rotate` anywhere.
6. Scale bounds missing. → λ₁ (and λmax) between 10⁻² and 10² everywhere.
7. `return 1` passed; an aligned coordinate let power steps pass. → Well-mixed scaled operators; all
   eigenvalue decks re-selected.
8. COPIES: deleting copies passed in the engine. → Accepted as an alternative; the claim that COPIES
   forces cleaning withdrawn.
9. ONE-WAY FLOW's hidden line did not fall for CG, and "10⁶·\|f\|" misread a ratio. → Round 1: the best
   possible for each test count. Round 2: relabelled (below).
10. Views: S overwritten; u formed after the last sample; COPIES' unwritten column; SHORT MEMORY's label;
    σ = 0 on a log axis. → Heat of QᵀAQ from Q; end-of-run checkpoint; heat of the vectors sent; label
    changed; categorical axis.
11. Five coloured probes recover the plate stencil; BiCGSTAB passes FLOW. → Hidden numbering in jobs 5–8;
    BiCGSTAB accepted.
12. CLAIMED's memo figures were wrong. → Corrected (and corrected again in round 2 for the frozen
    numbering).
13. SPAN's memo cue (adjacent columns) was wrong. → The cue is the part of a power outside the earlier
    ones.
14. Exclusions stated as impossibilities. → Restated as "not calibrated; some pairs stalled".
15. GCR's storage accounting. → Truncated GCR, 49 pairs plus three working fields.
16. SHORT MEMORY's along-r passes "eddy 2, corners"; SHIFTS' rounding; FOM's small solve; the pilot's
    naive. → Deck dropped; notes added.
17. Non-compiling `solutions`; `solve` taken. → Explanatory text; renamed `settle`; ★ cycle caps given.
18. Rung ERROR 6,667; bounds 8.2·10⁻⁶ and 5.6·10⁻⁹. → Corrected.

**Round 2** (Codex, high effort; owner's guidance on SPAN, families, numbering and filters). Findings and
what was done:

1. SPAN's few-notes branch: m not capped at k, and exact rank cannot be recovered through a 7-digit
   oracle (A = I against diag(1, 1 + 10⁻¹⁰, 1)). → The stop is defined on the player's own columns (new
   part below 10⁻³ of A·q); m ≤ k by the signature; the few-notes branch is gone (§2.1).
2. SPAN's spread family still allowed a deck where every method loses the exact span (sine 0.9999 with
   two passes), and a Haar deck with one-pass orthogonality 0.044. → Backward contract (orthonormality,
   start along b, recurrence to 10⁻⁴) on the player's Q; two passes intended, which pass 818 of 818 varied
   decks and the reviewer's deck (ERROR 0.0012); one pass is a half-repair with the "low bulk" deck
   (`e10a`, `e10b`).
3. BEST IN SPAN failed an admissible clear-leader deck by 12.9 %. → Two passes intended, coefficients
   added into S; recalibrated over λ₂ 0.1–0.8 and four layouts: worst 1.6·10⁻⁶ on 595 members; the
   reviewer's deck is now the named deck for one pass (`e10c`).
4. BEST's small branch: breakdown and no gap. → The small branch is the rung alone.
5. The hidden numbering changes the 7-digit figures. → Numbering frozen per deck (§1, §3 need 9); every
   plate figure rerun on it (`e10d`, `e10e`, `e10f`). "Replace every 10" is now a half-repair (fails the
   named deck at 1.3); BiCGSTAB's thin margin stated.
6. FLOW's reference curve is the exact-arithmetic Krylov minimum, not the best over the vectors sent;
   sample timing; SHORT MEMORY's reference through 200 tests. → Relabelled on the card, the view and the
   memos; the player's sentence no longer says the tests themselves were enough at 7 digits; checkpoints
   before `apply` with x = tests completed (CG's point at 25 is 6.0); reference held flat below 10⁻¹²
   (§2.6, §3 need 2).
7. b's magnitude unbounded. → Largest entry between 10⁻² and 10² on every card, checked after loading.
8. Recovery of A is not impossible (72 and 48 tests by encoded probes). → Claim withdrawn; what the quotas
   and caps do and do not prevent stated (§1, §2.6, Open question 8).
9. Calibration counts included out-of-family members. → Bounds checked after loading, generation with
   margin, and counts of retained members only (`e10a`: 818 of 864 after round 3; `e10c`: 595 of 600).
10. COPIES' memo said "1, 1, then 0.66" where the chain has four copies; early stopping "passes a few".
    → Memo and ladder say four copies (all named decks); early stopping passes none; ticks scaled by λ₁.
11. Fixed Chebyshev settings pass every named deck. → Accepted as sound alternatives in both jobs; what
    the quotas force restated (§1); Open question 1. Kaniel–Paige values given as upper bounds (8.21·10⁻⁶).

**Round 3** (Codex, high effort). The round-2 fixes held: the reviewer reproduced the SPAN and BEST
figures, the frozen CLAIMED memo figures and SHORT MEMORY's GMRES(5) counts, and ran the corrected BEST
program in the real engine. Six narrower findings were fixed as below. **These fixes were not
re-reviewed** (the owner closed review after round 3).

1. SPAN let an arbitrary column pass after A·q = 0, and its checker divided 0 by 0. → A·q = 0 counts as
   nothing new and must stop; m must be an integer in 1 … k; checker fixed and checked on the reviewer's
   case (`e10h`).
2. A tiny response underflows when squared (A = diag(10⁻¹⁵², 2·10⁻¹⁵², 1)). → Every nonzero eigenvalue
   at least 10⁻⁶ of the largest, stated on the cards of jobs 1–4; the checker uses scaled norms. The
   printed programs are not changed to scale their norms (Open question 10).
3. `S[:, :] = 0` does not compile. → Row loop; with it the reviewer found all seven BEST decks passing in
   the engine (worst 8.68·10⁻⁷, at most 65,370 cycles).
4. "Restart at any interval" was false (restarting every step is steepest descent). → Removed; periodic
   restart accepted only when it meets the contract and the cap.
5. FLOW's card said "the best any u from that many tests"; the memo said the tests were not to blame; the
   quoted 1.9·10⁻¹⁴ lay beyond the reference's cut-off. → Card and memo name the Krylov space of f and its
   products and say the directions drift as well as the weights; the tail below 10⁻¹² is marked as such
   (falls there at test 46 on "stream 3, edge").
6. Evidence: five SPAN calibration decks had λmax below 10⁻²; COPIES' table used a different order from
   THREE VECTORS' printed program; SHIFTS' controls used one rounding. → `e10a` filters every bound on A
   (818 decks); `e10g` reruns COPIES' previous program in THREE VECTORS' order (still 0.38–0.43, four
   copies, "copies 3" with its fourth at 0.9988); `e10e` uses the player's own shifted product (copper:
   160 and 137).
