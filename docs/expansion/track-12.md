# Track 12 · Small routines — design

**Machine:** Mark II, 4 significant digits, round to nearest with ties to even. `+ − ×` and real
comparisons cost 1 cycle; `/` 4; `sqrt` 8. A result whose size rounds to 10³⁰¹ or more faults
(`overflow`; the largest number held is 9.999·10³⁰⁰); results below 10⁻³⁰⁰ flush to zero. Integer work is free.

**Entry point:** suggested after Chapter 0. The first job needs only what TOTAL and SMALL
DIFFERENCE taught: a loop, a formula, and the fact that a subtraction of nearly equal numbers
loses digits. ★ TWO ROOTS carries its own `after: [3]` (it uses `acc`).

**At the end** the player can write the routines that sit under every numerical library, using
only `+ − ×`, and can say why they look the way they do. Division is a reciprocal by Newton's
step from a first guess, with a fixed number of steps because the last digit never settles. A
square root is scaled by an even power of ten so that the core only ever sees [1, 100). A length
is scaled before squaring. eˣ for negative x is 1/e^|x|. A large argument is reduced by a
constant stored in parts, so that the part multiplied by k is exact or tiny. A short polynomial is tuned so that its error
is even across the interval rather than perfect at 0. A long sum is added as a tree. At the
start, they would have written each of these from the textbook formula and been surprised.

---

## 1. Fiction

The **Tables Division** of the Bureau keeps the subroutine library for the Mark II. Like EDSAC
in 1949, the Division's Mark II has no divider and no root unit. Division and square root are
library routines, and so is everything built on them. A routine that goes into the library is
used by every client with numbers of every size, so its card states the whole range the machine
holds. It also has to fit on one library card (a SIZE limit) and keep to a time per call.

The clients in 1958:
- the Division itself (reciprocal, root);
- the County Surveyor (lengths);
- a radiochemistry laboratory (decay factors e⁻ˣ);
- the Admiralty tide tables (sines of angles that have run for many hours);
- the Gas Board (quarterly takings, 1024 meter readings).

Hastings's *Approximations for Digital Computers* (RAND, 1955) sits on the Division's shelf. It
is named only in accepted-panel notes, never before.

## 2. Track-wide rules

1. **Disabled everywhere** (except ★ TWO ROOTS): `/` in every form (§4.3), and `sqrt`.

   **Budgets are backstops, not forcing devices** (with one exception, TAKINGS, below). Integer
   work is free and exact to 9 digits, and `sign(real)` is a free integer. So a routine can:
   - read the input's digits at about one cycle per bit, by comparisons or by `sign` of folded
     residuals;
   - divide or take roots in integers for free;
   - rebuild the real answer from literals or by conversion.

   These routines are sound and are accepted. Measured on the engine:

   | routine | NEAR ONE (budget 20) | NO DIVIDER (budget 30) |
   |---|---|---|
   | integer lookup (`bypass.mjs`) | 13 cycles, SIZE 10, ERROR 0.195 | 16 cycles, SIZE 10, ERROR 0.195 |
   | `sign`-bit lookup (review round 1) | 20 cycles, SIZE 18, ERROR 0.558 | 29 cycles, SIZE 24, ERROR 0.868 |
   | intended | 6 cycles | 14 cycles |

   The budgets rule out the slow searches (46 and 58 cycles per value). The TIME histogram
   rewards the series and Newton's step. No rule in this track claims more.

   An earlier draft proposed an engine rule ("counters cannot become numbers") to block the
   integer lookup. The review showed that `sign` defeats it, so it is withdrawn.

   In Ladder B, integer emulation meets the same lessons:
   - one 9-digit fixed-point word cannot sum e⁻¹⁰'s alternating series either;
   - a long ln 10 or π held in integers *is* the idea of 12.6 and 12.7.

2. **Table jobs.** Every job except LENGTH, EVEN ERROR, TAKINGS and TWO ROOTS is a *table job*:
   - The routine maps one input to one output.
   - A driver calls it once for each value in the deck's list.
   - The check takes the worst error over the table and names the value where it occurs.
   - Each call must keep to a per-value cycle budget. The driver measures `ctx.cycles` around
     the call and fails the deck with `ctx.fail("value 2.167 took 32 cycles; at most 30 are
     allowed")`.
   - Each call must also keep to a per-value **step allowance**, measured the same way with
     `ctx.steps` ("value 1.67 took 1200013 steps; at most 200 are allowed"). Steps are not
     scored; the allowance exists because a caller's own cycle and step caps must cover its
     callees (rule 6). Allowances: `near` 100, `recip` 200, `root` 3000, GROWTH 500, TEN TO THE K
     and ANGLE 1000. The intended programs use 3, 11, 516, 120, 241 and 112; the slowest sound
     program measured in each job uses 62 (an unrolled digit lookup in `near`), 20, 966, 161,
     286 and 148. The allowances are not meant to force anything.
   - The deck's `cycleCap` = values × per-value budget + 10 and `stepCap` = values × (allowance
     + 10) + 100 are only backstops against endless loops.

   Every table job has a `plot` view of the error against the input. Its decks cover the
   family as follows (changed in review round 2, which found near-tolerance shortcuts that
   passed the earlier grids):
   - **Every 4-digit input** in the card's range: NEAR ONE (1101 values), NO DIVIDER (9001),
     EVEN ERROR (27 572).
   - **Every 4-digit input of magnitude 0.001 or more**, both signs, plus 0: GROWTH (72 003),
     TEN TO THE K (90 003), ANGLE (90 003). Below 0.001 every first-order shortcut ("return 1",
     "return x") is already inside the tolerance, so a log-spaced **'x near 0'** deck (down to
     10⁻⁶, plus ±10⁻³⁰⁰) only checks that nothing breaks there.
   - ROOT: **every 4-digit a in [0.01, 100)** (36 000: the core range after scaling, and the
     two decades below 1 where a shortcut before scaling would hide), and one value per decade
     over the whole exponent range.
   - So the decks contain the first input beyond any shortcut's validity boundary and every
     reduction-boundary neighbour: a tangent near b = 16 in ROOT (1.017 at a = 13.71), a tangent near a = 1 in ROOT
     before scaling (1.021 at 0.8563), a
     degree-6 kernel in TEN TO THE K (1.08 at 97.76), "1 for |x| ≤ 0.006" in GROWTH (1.003),
     "1 for |x| ≤ 0.003" in TEN TO THE K (1.002) and "x for |x| ≤ 0.135" in ANGLE (1.015) all
     fail. These are kept as controls.
   - Cost: the intended programs' TIME rises to 3.2M (ROOT), 6.5M (GROWTH), 3.2M (TEN TO THE
     K) and 2.3M (ANGLE). Verify takes 0.4–0.8 s per job in Node on this laptop. GROWTH and TEN
     TO THE K exceed JOB-AUTHORING's guide of about 3M cycles (open question 8).

   For NEAR ONE and NO DIVIDER the decks are every legal argument, so the cycle and step rules
   hold for every call a client can make. For ROOT, and for the others below 0.001, a routine
   could still key a slow or wrong path on an untested argument. That is hard-coding, the limit
   shared with the core game (next paragraph).

   Fixed decks can always be hard-coded by keying on deck features. The game accepts that, as
   the core does. The decks make it no cheaper than writing the routine: several TAKINGS decks
   share n = 1024.

3. **Tolerances.**
   - A correctly rounded 4-digit result is already up to 0.05 % off.
   - Sound routines with a few roundings reach 0.08–0.25 %.
   - The standard is therefore **0.3 % relative**.
   - Exceptions are stated per job: LENGTH 0.6 %, GROWTH 0.6 %, EVEN ERROR 0.15 %, TAKINGS
     0.8 %, and ANGLE a mixed rule.
   - Where a job calls a library routine, its tolerance covers that routine's *card* error, not
     just the intended routine's (rule 6).

   ERROR is worst error ÷ tolerance. A deck is accepted at ERROR ≤ 1.

4. **SIZE limits** (statements, `limits.size`, no platform change):

   | job | NEAR ONE | NO DIVIDER | ROOT | LENGTH | GROWTH | TEN TO THE K | ANGLE | TAKINGS |
   |---|---|---|---|---|---|---|---|---|
   | limit | 20 | 30 | 40 | 40 | 30 | 40 | 40 | 30 |

   Each limit is at least 1.4× the intended size (the 70 % rule) and is stated on the card as
   "fits on one library card", as library routines of the period had to. They keep giant
   comparison tables out; they do not force a method. NO DIVIDER's limit is 30 so that the
   13-piece table seed with NEAR ONE's series (28 statements) fits.

5. **No guided text.**
   - Playtest 2 said the third step of 0.4 SMALL DIFFERENCE explained the whole diagnosis.
   - Track 12 jobs have no `steps` that interpret a failure.
   - The only notes are:
     - syntax notes for the new rules (12.1: table jobs, per-value budget, `/` disabled; 12.5:
       the table `c`);
     - one pointer in 12.1 to the plot view: "the plot shows the error for every value in the
       deck".
   - Memos follow rule 5: memo 1 says what the deck shows; the last memo gives the method.

6. **Exports and library edges.**
   - Only `near`, `recip` and `root` are exported. Each card states its range:
     - `near`: 0.9 ≤ a ≤ 1.1.
     - `recip`: 1 ≤ a ≤ 10.
     - `root`: any a ≥ 0 the machine holds.
   - Each card promises 0.3 % relative, its per-value cycle budget and its per-value step
     allowance, and nothing more. The
     game runs the player's own accepted routine (or a Bureau stand-in), so an intended
     program must work with **any** routine that meets the card. A routine is free to return
     anything outside its card. Therefore:
     - **ROOT clamps** the argument it hands `recip` to [1, 10]. Without the clamp, a `recip`
       that is 0.2 % low passes NO DIVIDER (ERROR 0.974), but it makes ROOT's iterate settle
       at 0.999 for a = 1, which is outside the card. That gives ROOT ERROR 167 (found by the
       review).
     - **GROWTH and LENGTH** size their tolerances as their own error plus the callee's 0.3 %.
   - Checked (`calls.mjs`, `review1.mjs`):
     - guarded copies that divide by zero outside the card;
     - `recip` scaled by 0.998 and 1.002 (each passes NO DIVIDER at 0.97–0.99);
     - a `recip` with a planted 0.3 % error at a = 1.355.
   - With these libraries, the intended ROOT, GROWTH and LENGTH still pass, at 0.63–0.67,
     0.64–0.85 and 0.26–0.61 (round-2 decks). A `recip` that uses its full 30 cycles keeps
     every caller within its budget (ROOT 533 + 4 × 16 = 597 of 1000; GROWTH 124 of 250).
   - Steps compose the same way: ROOT calls `recip` four times, so 4 × 200 plus ROOT's own 472
     fits in 3000; GROWTH's own 109 plus 200 fits in 500; a `recip` that calls `near` once
     (100) keeps 100 for itself. Review round 2 built a `recip` that
     spends 600 000 free steps at a = 1.67: it used to pass NO DIVIDER and then hit ROOT's step
     cap. NO DIVIDER now rejects it ("value 1.67 took 1200013 steps; at most 200 are allowed").
   - Bureau stand-ins are given in each job.

## 3. Shape of the track

Honest structure:
- **two short ladders**, joined by `recip`;
- **one single job**;
- **one ★**.

| | jobs | carried forward |
|---|---|---|
| Ladder A: *code* | 12.1 NEAR ONE → 12.2 NO DIVIDER → 12.3 ROOT → 12.4 LENGTH | each job calls the previous job's routine |
| Ladder B: *ideas* | 12.5 GROWTH → 12.6 TEN TO THE K → 12.7 ANGLE → 12.8 EVEN ERROR | each job's accepted program fails the next job for the reason the next teaches; 12.5 and 12.6 call `recip` |
| single | 12.9 TAKINGS | none; it answers 0.5 LEDGER |
| ★ | TWO ROOTS (after Chapter 3) | `acc` |

On the board:
- Ladder B unlocks after 12.2.
- TAKINGS is open from the start of the track.

## 4. The ladder

| job | asked | naive program | deck it fails, as seen | player's sentence | idea | export | S | views |
|---|---|---|---|---|---|---|---|---|
| 12.1 NEAR ONE | 1/a, 0.9 ≤ a ≤ 1.1 | the tangent `2 − a` | 'a = 1.1': 0.9 against 0.9091, ERROR 3.33; the plot is a downward curve, 0 at a = 1, that leaves the band at both ends | "A straight line is right only at 1; I need the next terms." | 1/(1 − t) = 1 + t + t² + …, nested | `near` | — | plot |
| 12.2 NO DIVIDER | 1/a, 1 ≤ a ≤ 10, budget 30 per value | NEAR ONE's series | 'a = 2': x = 0, ERROR 333; plot: right near 1, wild beyond | "The series works only when a·x is near 1." | guess x, then repeat x ← x(2 − ax): each step squares the error; a fixed number of steps, because the last digit flickers ('a = 2.167') | `recip` | — | plot |
| 12.3 ROOT | √a, a = 0 or 10⁻³⁰⁰ ≤ a ≤ 9.999·10³⁰⁰ | a method fitted to a moderate range: Heron's step with `recip` and a guess for [1, 100), or bisection on [0, a] | Heron: 'a = 3e111': fault *overflow*. Bisection: 'large a' and 'small a': "value 8.163e94 took 1007 cycles; at most 1000" | "My method only knows numbers near 1; the input can be anything." | scale by 100 or 0.01 (exact) into [1, 100), root there, scale back by 10 or 0.1; test for zero | `root` | — | plot (log x) |
| 12.4 LENGTH | ‖v‖, n ≤ 10, entries 0 or 10⁻²⁰⁰ ≤ \|vᵢ\| < 10²⁰⁰ | `root(Σ vᵢ²)` | 'huge' [3e199, 4e199]: fault *overflow* on the first square; 'tiny': s = 0 | "The squares leave the machine's range even though the length doesn't." | scale by an exact power of ten from the largest entry before squaring | — | **S** | — |
| 12.5 GROWTH | eˣ, −10 ≤ x ≤ 10, from the table c of 1/k! | the power series | 'x = −5': −0.002135 (negative!) against 0.006738 | "For negative x the terms are huge and cancel." | sum for \|x\|, then e⁻ˣ = 1/eˣ by `recip` | — | **S** | plot (log y) |
| 12.6 TEN TO THE K | eˣ, −100 ≤ x ≤ 100, 0.3 % | GROWTH's accepted program | 'x = 100': 2.021e32 against 2.688e43 | "Forty terms cannot reach x = 100." | x = k·ln 10 + r, eˣ = 10ᵏ·eʳ; ln 10 = 2.3 + 0.002585: the part multiplied by k must be short enough that the product is exact or tiny | — | **S** | plot |
| 12.7 ANGLE | sin x, \|x\| ≤ 100, mixed rule | the Taylor series of sin, or 12.6's split carried over to π (3.1 + 0.04159) | 'x = 81.68': −0.001 against −0.001409 (two parts); the plot spikes at every multiple of π | "k × 0.04159 is rounded, and near the zeros that rounding is the whole answer." | make the part that is multiplied by k small: subtract 3.14 in the loop (exact), then k × 0.001593 once (or three parts 3.1 + 0.04 + 0.001593) | — | **S** | plot |
| 12.8 EVEN ERROR | three coefficients for sin on [0, π/2], 0.15 % | Taylor's 1, −1/6, 1/120 | 'x = 1.571': 1.004, ERROR 2.67; the signed error curve is flat at 0 and shoots up at the end | "Taylor is perfect at 0, where I don't need it, and poor at the end." | tune the coefficients until the error ripples evenly (minimax) | — | — | plot (signed) |
| 12.9 TAKINGS | Σv, n ≤ 1024, 0 < vᵢ ≤ 1000, budget 1.6n + 4 | the running sum | 'one large, then pence': 999.9, never moves (exact 1049.89); 'steady takings': 816.6 against 796.4 | "Each number is added to a total far larger than itself." | add as a tree: pairs, then pairs of pairs (a binary counter of partial sums) | — | **S** | drift (existing) |
| ★ TWO ROOTS | both roots of ax² + bx + c | the textbook formula | 'one large, one small': ERROR 333 (the small root is 0) | "−b + √D cancels." | q = −(b + sign(b)√D)/2, x = q/a and c/q; D in `acc` ('nearly equal roots') | — | **S** | — |

**Rule 3 (previous accepted program fails the next job) holds as follows:**

| step | how the earlier program fails |
|---|---|
| 12.1 → 12.2 | the accepted `near` fails 'a = 2' |
| 12.2 → 12.3 | the naive is the accepted pattern of 12.2 (guess on the range, fixed Newton steps) moved to √ without scaling. A player who does not know Heron's step writes bisection on [0, a], which fails the per-value budget at the extremes, for the same reason. |
| 12.3 → 12.4 | `root(Σv²)` |
| 12.5 → 12.6 → 12.7 → 12.8 | each accepted program, kept in `solutions` |
| 12.9 | LEDGER's accepted program hits the cycle cap |

## 5. The jobs

The evidence numbers come from the engine run in the current (old, 1-indexed) syntax. Programs
are shown in the new syntax (§3 of EXPANSION). Integer work is free, so the cycles do not
change.

---

### 12.1 NEAR ONE · `near(a) → x`

**Card.**
- *Asked:* return x = 1/a.
- *Given:* one number a, 0.9 ≤ a ≤ 1.1. A table of values is run, one call each.
- *Accept:* |x − 1/a| ≤ 0.003 · (1/a) for every value.
- *Limits:*
  - at most 20 cycles and 100 steps per value;
  - SIZE ≤ 20;
  - `/` and `sqrt` are not fitted.
- *From:* Tables Division, library.
- *Body:* "Our first library routine. Clients' numbers arrive already close to 1 (the ratio of
  two readings of the same gauge)."

**Decks.**

| deck | values | for |
|---|---|---|
| a = 1 | 1 | trivial start |
| a = 0.95 | 0.95 | the tangent passes here (0.25 % off) |
| a = 1.1 | 1.1 | the tangent fails here: 0.9 against 0.9091 |
| a = 0.9 | 0.9 | the other end: 1.1 against 1.111 |
| every a | all 1101 four-digit a in [0.9, 1.1] | the family; drawn on the plot |

**Naive.** `return 2.0 - a` fails 'a = 1.1' and 'a = 0.9' at ERROR 3.33, and 'every a' at 3.41.
The plot shows a downward curve. In exact arithmetic the signed relative error is
(2 − a)·a − 1 = −(a − 1)², 0 at a = 1, leaving the allowed band at a ≈ 1 ± 0.055; on the machine
the rounding of 2 − a (up to 5·10⁻⁴) is superimposed, so near a = 1 the points scatter on both
sides of 0 (+4·10⁻⁴ at a = 0.9994).

**Player's sentence.** "The straight line is only right at 1; the error grows like (1 − a)², so
I need the next terms."

**Idea.** Write a = 1 − t, so 1/a = 1 + t + t² + t³ + …. Three terms nested cost 6 cycles. Two
terms already pass (ERROR 0.464); three give a margin.

**Alternatives and controls:**

| program | result | ERROR | cycles per value | SIZE |
|---|---|---|---|---|
| intended: 3 nested terms | pass | 0.183 | 6 | 2 |
| 2 terms | pass | 0.464 | 4 | 2 |
| powers in a loop, 6 terms (the **Bureau stand-in**) | pass | 0.388 | 13 | 6 |
| two corrections x(2 − ax) from 2 − a | pass | 0.183 | 7 | 3 |
| integer lookup (comparisons, then integer division) | pass (sound; accepted) | 0.195 | 13 | 10 |
| `sign`-bit lookup without conversion | pass (sound; accepted) | 0.558 | 20 | 18 |
| *control:* halving search on [0.9, 1.12] | fails the budget: 'value 1 took 46 cycles; at most 20 are allowed' | — | 46 | 8 |

**Memos.**
1. "On 'a = 1.1' the routine gives 0.9; the answer is 0.9091. The plot is zero at a = 1 and
   rises the same way on both sides."
2. "2 − a is the tangent to 1/a at a = 1: it is right there and drifts away like the square of
   the distance."
3. "Put t = 1 − a. Then 1/a = 1/(1 − t) = 1 + t + t² + t³ + …, and for |t| ≤ 0.1 each term is a
   tenth of the one before. Nest it: 1 + t(1 + t(1 + t))."

**Views.** `plot`: x = a, y = signed relative error; the allowed band ±0.003 is drawn as two
lines.

**Intended.**
```python
def near(a):
    t = 1.0 - a
    x = 1.0 + t * (1.0 + t * (1.0 + t))
    return x
```

**Accepted note.** "This is the geometric series. In the next job it becomes the step that every
machine without a divider used, from EDSAC to the Cray-1."

---

### 12.2 NO DIVIDER · `recip(a) → x`

**Card.**
- *Asked:* return x = 1/a.
- *Given:* one number a, **1 ≤ a ≤ 10**. A table of values is run.
- *Accept:* 0.3 % relative.
- *Limits:*
  - at most 30 cycles and 200 steps per value;
  - SIZE ≤ 30;
  - no `/`, no `sqrt`.
- *Library:* `near` (0.9 ≤ a ≤ 1.1).
- *Body:* "The general reciprocal. Clients scale their numbers into [1, 10] before calling."

**Decks.**

| deck | values | for |
|---|---|---|
| a = 2 | 2 | NEAR ONE's program gives 0 here |
| a = 3 | 3 | starting from 1 overflows here (the guess must be below 2/a) |
| a = 9.999 | 9.999 | far end |
| a = 1 | 1 | "until unchanged" from 0.1 needs 32 cycles here |
| a = 2.167 | 2.167 | the last digit flickers: 0.4612, 0.4617, 0.4612, … (exact 0.46147) |
| a = 10 | 10 | closed end of the card |
| every a | all 9001 four-digit a in [1, 10] | the family; the plot |

**Naive.** NEAR ONE's program. It fails:
- 'a = 2': x = 0, ERROR 333;
- 'a = 3': ERROR 5333;
- 'a = 9.999': ERROR 2.2e6.

The plot is flat near a = 1 and then leaves the band.

**Player's sentence.** "The series only works when a·x is near 1; I have to get near first."

**Idea** (path of the curriculum review: series, then product form, then doubling):
1. With a guess g, 1/a = g · 1/(a·g) and a·g is near 1. This is a passing alternative with a
   13-piece table of g.
2. Using only the first two terms, x(1 + (1 − ax)) = x(2 − ax).
3. Repeating it squares the error each time.

The flicker deck then teaches that the routine must not wait for x to stop changing. It counts
its steps from the worst first guess. The linear guess 0.5466 − 0.04969a is within ±50.3 % of
1/a on [1, 10]; four steps give (0.503)¹⁶ ≈ 2·10⁻⁵.

**Half-repairs and the deck that catches each:**

| program | caught by | as seen |
|---|---|---|
| x = 0.1, repeat until x stops changing | 'a = 2.167' | fault *cycle-cap*: stepping shows x alternating 0.4612, 0.4617 |
| the same | 'a = 1' | rule: 32 cycles per value (starting from 0.1 is slow) |
| x = 1, repeat until unchanged | 'a = 2', 'a = 3' | ERROR 333 at a = 2 (x stays 0); *overflow* at a = 3 (x runs off to −6e18) |
| 12 pieces then `near` (ratio 1.222) | 'every a' | hands `near` values just outside 0.9–1.1 (a guarded `near` faults); with 13 pieces it stays inside and passes |

Measured over all 9000 values from 0.1, the stopping rule "until unchanged" fails to settle on
197 of them (2-cycles only).

**Alternatives and controls:**

| program | result | ERROR | cycles per value | SIZE |
|---|---|---|---|---|
| intended: linear guess, 4 steps of x(2 − ax) | pass | 0.275 | 14 | 3 |
| correction form x + x(1 − ax), 4 steps | pass | 0.175 | 18 | 3 |
| from 0.1, 7 steps (the **Bureau stand-in**, TIME 189 147 = 1.5× intended) | pass | 0.272 | 21 | 3 |
| 13-piece table g, then g·near(a·g) | pass with the intended or Bureau `near` (see below) | 0.311 | 20 | 28 |
| integer lookup | pass (sound; accepted) | 0.195 | 16 | 10 |
| `sign`-bit lookup without conversion | pass (sound; accepted) | 0.868 | 29 | 24 |
| *control:* halving search on [0.1, 1] | fails the budget (*cycle-cap* on 'a = 2') | — | 58 | 8 |

The table seed depends on the player's own `near`, so it is not guaranteed: a `near` that
uses its full 20 cycles pushes it to 33 cycles per value, and a `near` that is 0.22 % low
makes it fail accuracy (ERROR 1.04 at a = 9.494; review round 1). A balanced search over the
13 pieces plus one final Newton correction is robust (review: within 29 cycles). The
intended program calls no library routine.

**Memos.**
1. "On 'a = 2' NEAR ONE's routine gives 0. With t = 1 − a = −1 the terms of the series do not
   get smaller."
2. "The series needs a·x near 1 for some x you already have. If x is a fair guess of 1/a, then
   a·x is near 1, and 1/a = x · 1/(a·x)."
3. "Take only two terms of the series for 1/(a·x): the better guess is x(1 + (1 − ax)) =
   x(2 − ax). If x was off by a fraction e, the new one is off by e². Start below 2/a, count the
   steps your worst guess needs, and stop there: at four digits the last digit can alternate
   forever."

**Views.** `plot` as in 12.1. The flicker is read off memory while stepping 'a = 2.167'.

**Intended.**
```python
def recip(a):
    x = 0.5466 - 0.04969 * a
    for k in range(4):
        x = x * (2.0 - a * x)
    return x
```

**Accepted note.** "Newton's method for f(x) = 1/x − a. EDSAC's library divided this way; so did
the Cray-1 and the Itanium, and IEEE division on many chips today is this step done with a
fused multiply–add (Markstein). The correction form x + x(1 − ax) is the one they use, because
1 − ax can be computed exactly."

**Unit errors** (for a possible ★ LAST DIGIT, §9):

| form | worst error, units of the 4th digit |
|---|---|
| factor form | 5.3 (8.25·10⁻⁴ relative) |
| correction form | 1.84 |
| from below | 0.93 |
| residual in `acc` | 0.635 |
| residual in `acc`, two steps | 0.5 |

Bisection is also limited to about 5 units, because its test a·m < 1 is itself rounded.

---

### 12.3 ROOT · `root(a) → r`

**Card.**
- *Asked:* return r = √a.
- *Given:* a = 0, or 10⁻³⁰⁰ ≤ a ≤ 9.999·10³⁰⁰ (every non-negative number the machine holds).
  A table of values is run.
- *Accept:* 0.3 % relative; for a = 0, r must be 0.
- *Limits:*
  - at most 1000 cycles and 3000 steps per value (only a backstop: it is not claimed to force a method);
  - SIZE ≤ 40.
- *Library:* `recip` (1 ≤ a ≤ 10).
- *From:* Tables Division.

**Decks.**

| deck | values | for |
|---|---|---|
| a = 2 | 2 | start |
| a = 49 | 49 | exact answer |
| every a in [1, 100) | all 18 000 four-digit a | the core range, every value the scaled core can see; flicker of "until unchanged"; shortcuts fitted to part of the range |
| a = 3e111 | 3·10¹¹¹ | the unscaled guess and `recip` overflow |
| large a | one random mantissa per exponent 2..300 | the family above; unscaled bisection runs out of cycles |
| small a | one per exponent −1..−300 | the family below |
| every a in [0.01, 1) | all 18 000 four-digit a | the two decades below 1, where a shortcut placed before scaling (a tangent near a = 1) would otherwise hide |
| zero | 0 | the zero test |
| the ends | 10⁻³⁰⁰, 9.999·10³⁰⁰, 9.999·10²⁹⁹, 1, 99.99, 100 | edges |

**Naive.** Two first programs, both fitted to a moderate range:

1. **Heron's step on a itself**, with a guess fitted to [1, 100) (the pattern of 12.2). It
   fails:
   - 'a = 3e111': fault *overflow*, because `recip` is handed 1.5·10¹¹⁰;
   - 'small a': ERROR 10¹⁵².

   The fault line shows the call to `recip` with a huge argument.
2. **Bisection on [0, max(a, 1)]**, stopping when hi ≤ 1.002·lo. This is for a player who
   does not know Heron. It passes [0.01, 100] (ERROR 0.583), then fails:
   - 'large a': "value 8.163e94 took 1007 cycles; at most 1000 are allowed";
   - 'small a': the same at 1.81e−95;
   - 'a = 3e111': *cycle-cap*.

   With the plot's y set to *cycles per value* (P4: the driver keeps each value's cycles in
   its row), the cycles rise in a straight line against the exponent of a, crossing the
   1000 line near 10⁹⁴.

**Player's sentence.** "My method only knows numbers near 1; the card says any number."

**Idea.**
- √(100ᵐ·b) = 10ᵐ·√b, and multiplying by 100, 0.01, 10 or 0.1 is exact.
- Scale by 100 (not by 10, which would need √10) until b ∈ [1, 100), then take the root there.
- Test for zero first.

The core can be bisection on [1, 10] (accepted, and at 4 digits as cheap as Heron with a
14-cycle `recip`) or Heron's step x ← ½(x + b·recip(x)).

The guesses 1.5 + 0.1667b and 5 + 0.05b lie above √b by at most a factor 1.74. By AM–GM
they are tangent lines: 1.5 + b/6 ≥ 2√(b/4) = √b. Heron's iterates decrease toward √b, and four
steps suffice. The intended program still **clamps** the argument to [1, 10] before each
`recip` call (2 cycles):
- the player's `recip` may be up to 0.3 % off;
- that moves the fixed point to √(b(1 ± 0.003));
- near b = 1 or b = 100 this lies just outside `recip`'s card (rule 6).

**Half-repairs:**

| program | caught by | as seen |
|---|---|---|
| repeat until x stops changing (no scaling) | 'every a in [1, 100)' | *cycle-cap*: with `recip` in the loop, 3207 of the 18 000 values in [1, 100) never settle. At a = 1.027 the iterates go 1.143, 1.021, 1.013, 1.014, 1.013, 1.014 … With exact division only 2 of 18 000 would flicker. |
| scaled, no zero test | 'zero' | *cycle-cap* (the scaling loop never ends) |

**Alternatives and controls:**

| program | result | ERROR | max cycles per value | TIME |
|---|---|---|---|---|
| intended (clamped) | pass | 0.313 | 533 | 3 229 430 |
| stop when x no longer decreases | pass | 0.320 | 536 | 2 513 094 |
| scale by 10, multiply f by 3.162 per step | pass (not an S lesson: rounding snaps f back) | 0.698 | 983 | 3 420 404 |
| halving search on [1, 10] after scaling | pass (sound, accepted; the plot shows its sawtooth error) | 0.401 | 508 | 2 314 230 |
| 7 Heron steps (the **Bureau stand-in**) | pass | 0.297 | 590 | 5 316 086 (1.65×) |
| intended with `recip` × 0.998, × 0.9977 or × 1.002 (the last two at the edge of the card) | pass | 0.63–0.67 | — | — |
| intended without the clamp, `recip` × 0.998 | fails 'a = 1' (review round 1) | 167 | — | — |
| control: tangent 4 + (b − 16)/8 for \|b − 16\| ≤ 2.3 (review round 2) | fails 'every a in [1, 100)' at a = 13.71 | 1.017 | 535 | — |
| control: tangent 1 + (a − 1)/2 for \|a − 1\| ≤ 0.144, before scaling (review round 3) | fails 'every a in [0.01, 1)' at a = 0.8563 | 1.021 | 535 | — |

The intended program on the 18 000-value core deck uses at most 75 cycles; mantissas at
10^±250 give 0.313 at most 458 cycles (`dense.mjs`).

**Memos.**
1. "On 'a = 3e111' the routine called `recip` with 1.5·10¹¹⁰, and its card covers [1, 10]."
2. "Your guess and your steps were built for numbers between 1 and 100. √(100·b) = 10·√b, and
   multiplying by 100 or 10 changes no digit."
3. "Multiply a by 0.01 (or 100) until it lies in [1, 100), counting a factor of 10 (or 0.1) for
   each step. Take the root there, then multiply back. Zero has no scale: test for it first.
   For the root itself, if x is too large then b/x is too small by the same factor, so their
   average ½(x + b/x) is better (Heron's step). Start from above, take a fixed number of
   steps, and keep what you hand `recip` inside its card."

**Views.** `plot` with log x (or x = decimal exponent of a); y = relative error, or y =
cycles per value (a series selector, P4).

**Intended.**
```python
def root(a):
    if a == 0:
        return 0.0
    b = a
    f = 1.0
    while b >= 100:
        b = b * 0.01
        f = f * 10
    while b < 1:
        b = b * 100
        f = f * 0.1
    if b < 10:
        x = 1.5 + 0.1667 * b
    else:
        x = 5.0 + 0.05 * b
    for k in range(4):
        x = min(max(x, 1.0), 10.0)
        w = recip(x)
        x = 0.5 * (x + b * w)
    r = x * f
    return r
```

**Accepted note.** "Heron's method, scaled by an even power of the radix: `frexp`/`ldexp` in C
do the scaling, and `sqrt` in software libraries works on [1, 4) or [1, 100) the same way. At
four digits bisection costs about as much; at the 53 bits of a modern double, Newton needs
four or five steps where bisection needs fifty-three."

---

### 12.4 LENGTH · `length(v) → s` · **S**

**Card.**
- *Asked:* return s = √(v₀² + … + vₙ₋₁²).
- *Given:*
  - v, n ≤ 10;
  - each entry is 0 or 10⁻²⁰⁰ ≤ |vᵢ| < 10²⁰⁰;
  - at least one entry.
- *Accept:* 0.6 % relative (two roots' worth); s = 0 for the zero vector.
- *Limits:*
  - 5000 cycles per deck;
  - SIZE ≤ 40.
- *Library:* `root` (any a ≥ 0), `recip` (1 ≤ a ≤ 10).
- *From:* County Surveyor's Office: "lengths of offsets measured in units chosen by each
  surveyor".
- *Body:* states that the entries may be anywhere in the range.

**Decks.**

| deck | for |
|---|---|
| three four | [3, 4] |
| huge | [3e199, 4e199]: squares overflow |
| tiny | [3e−199, −4e−199]: squares flush to zero |
| huge and tiny | [1e199, 2.5, −1e−200, 7e199] |
| zero vector | [0, 0, 0] |
| one entry | [−6.25e−150] |
| big then small | [9.999, nine × 0.2236]: the 0.6 % margin |
| old | [1.5, −2, 2.5] |
| one and nine small | [1, nine × 0.04999]: each small square is 0.25 % of the total, together 2.2 % |
| one and nine small, large | [1e150, nine × 4.999e148]: the same at another scale |
| nine small and one | the same entries, the 1 in the middle and four of the small ones negative |
| one and nine at 0.04 | [1, nine × 0.04] (review round 3) |
| one and nine at the edge | [1, nine × 0.03669]: dropping the nine alone just crosses 0.6 % |
| another mantissa | [3.45, nine × 0.1208]: the same ratio, about 0.035, with another leading digit |
| 6 random | n random in 1..10, a random band of 10⁻²⁰⁰…10¹⁹⁵ wide 5 decades |

**Naive.** `root(Σ vᵢ²)`. It fails:
- 'huge': fault *overflow* on 3e199 · 3e199;
- 'tiny': s = 0, ERROR 166.7;
- 'huge and tiny': *overflow*.

**Player's sentence.** "The squares leave the machine's range although the length doesn't: the
answer 5e199 is a perfectly good number."

**Idea.** Find the largest |vᵢ| and multiply every entry by the exact power of ten that brings it
into [1, 10). Sum the squares (at most 10 × 100, safe), take `root`, and scale back. Exact
scaling is the point: dividing by the largest entry through `recip` also passes (0.374), but
costs a rounding.

**S lesson.** Two computations of the same ‖v‖: Σvᵢ² directly against Σ(vᵢ·10⁻ᵉ)²·10²ᵉ. The
first loses everything on 'huge' and 'tiny'. In the second the scaling is exact whenever the
scaled entry is representable; an entry that flushes to zero is below 10⁻²⁰⁰ of the largest and
cannot change the length at 4 digits. Only the squares and the sum round, as they would for any
length of ordinary size.

**Alternatives and controls:**

| program | result | ERROR |
|---|---|---|
| intended | pass, TIME 7948, SIZE 22 | 0.360 ('one and nine small') |
| divide by the largest via `recip` | pass | 0.374 |
| scaled, no zero test | fails 'zero vector': *overflow* (the scaling loop runs the factor up) | — |
| intended with the Bureau `root` and `recip` | pass | 0.360 |
| intended with the halving-search `root` | pass | 0.525 |
| intended with `root` built on `recip` × 0.998 / × 0.9977 / × 1.002 | pass | 0.53 / 0.61 / 0.26 |
| control: add w² only when \|w\| > 0.05 of the largest (review round 2) | fails six decks | 1.84 |
| controls: the same with 0.04 and 0.035 (review round 3) | fail 'one and nine at 0.04', 'another mantissa' | 1.19, 1.008 |

A cutoff drops at most 9c² of the squared length, so any cutoff c below about 0.0367 drops
less than 0.6 % and differs from a sound routine only by rounding. The decks catch cutoffs down
to 0.035; between 0.035 and 0.0367 a finite deck cannot reliably separate them, and I accept
that.

**Library edges.** `root` receives t ≤ 10 · 10² = 1000 (inside "any a ≥ 0"). `recip` is called
only by `root`, on [1, 10].

**Error budget.** The tolerance holds for any `root` that meets its card:
- the scaled sum of at most 10 squares carries at most about 10u = 0.5 %;
- the root halves that, giving 0.25 %;
- `root`'s card adds 0.3 %;
- the scaling back is exact.

The total is under 0.6 %.

**Memos.**
1. "On 'huge' the first square, 9·10⁴⁰⁰, is beyond the machine. On 'tiny' every square flushed
   to zero, and the length came out 0."
2. "The length is no larger than √n times the largest entry. Only the squares are out of range."
3. "Scale first: find the largest entry, multiply everything by the power of ten that brings it
   between 1 and 10 (exact), sum the squares, take the root, and multiply back."

**Views.** None beyond memory and drift: the fault and the zero say it.

**Intended.**
```python
def length(v):              # n = len(v)
    m = 0.0
    for i in range(n):
        m = max(m, abs(v[i]))
    if m == 0:
        return 0.0
    f = 1.0
    g = 1.0
    while m >= 10:
        m = m * 0.1
        f = f * 0.1
        g = g * 10
    while m < 1:
        m = m * 10
        f = f * 10
        g = g * 0.1
    t = 0.0
    for i in range(n):
        w = v[i] * f
        t = t + w * w
    s = root(t)
    s = s * g
    return s
```

**Accepted note.** "The BLAS `nrm2` and C's `hypot` scale like this (Blue, 1978, splits the
entries into three ranges to avoid even one pass for the maximum)."

---

### 12.5 GROWTH · `grow(x, c) → y` · **S**

**Card.**
- *Asked:* return y = eˣ.
- *Given:*
  - x, −10 ≤ x ≤ 10;
  - c, a table of 41 numbers: c[k] = 1/k! to four digits, k = 0..40.
  - printed on the card: eˣ = 1 + x + x²/2! + x³/3! + … = Σₖ xᵏ/k! (an infinite series); c holds
    its first 41 coefficients, each rounded to four digits.
- *Accept:* **0.6 %** relative.
- *Limits:*
  - 250 cycles and 500 steps per value;
  - SIZE ≤ 30.
- *Library:* `recip`.
- *From:* the radiochemistry laboratory: "decay and growth factors; our tables run from e⁻¹⁰ to
  e¹⁰".

**Decks.**

| deck | values |
|---|---|
| x = 1 | 1 |
| x = 5 | 5 |
| x = −1 | −1 |
| x = −5 | −5 |
| x = −10 | −10 |
| x near 0 | ±x for 200 log-spaced x in [10⁻⁶, 0.1], and 0, ±10⁻³⁰⁰ |
| every x | every 4-digit x with 0.001 ≤ \|x\| ≤ 10, both signs, and 0 (72 003 values) |

**Naive.** The power series Σ c[k]·xᵏ. It is fine for x ≥ 0. At −5 it gives **−0.002135**
against 0.006738 (ERROR 219). At −10 it gives 0.7969 against 4.54·10⁻⁵. On the plot (log y) the
error explodes for x below about −3.

**Player's sentence.** "For negative x the terms are as large as 2755 and alternate; their sum is
0.00005. Four digits of 2755 are not enough."

**Idea.** e⁻ˣ = 1/eˣ:
- sum the series for |x| (all terms positive);
- for x < 0, scale the sum into [1, 10) by 0.1s, call `recip`, and scale back.

**S lesson.** Two computations of e⁻⁵: the alternating series loses every digit, while
1/(series of e⁵) loses none. The plot shows it.

**Half-repairs** (all fail on the named deck):

| program | ERROR |
|---|---|
| Horner with 40 terms on x itself | 43.0 on 'x = −5' |
| positive and negative terms summed apart | 167 on 'x = −5' |
| x/2, then square once | 722 on 'every x' |
| x/4, then square twice | 7.08 on 'x = −10' |
| x/8, then square 3 times | 1.96 on 'every x' (listed without `failsOn`: margin < 3) |
| x/16, then square 4 times | 2.02 |
| x/32, then square 5 times | 4.12 |
| return 1 for \|x\| < 0.01, else intended | 1.68 on 'every x' and 'x near 0' |
| return 1 for \|x\| ≤ 0.006 (review round 2's tolerance-fitted cutoff) | 1.003 on 'every x', at x = −0.006 |

Halving and squaring is the next job's idea in the wrong form: each squaring doubles the relative
error. At 1 % tolerance, x/8 with three squarings passed (0.781) and avoided the S lesson.

**Why 0.6 %.** The tolerance has to cover the series' own error plus the 0.3 % that
`recip`'s card allows:
- the series for e^|x| alone is at most 0.216 % off (every 4-digit x in [0, 10]);
- (1.00216)(1.003) − 1 = 0.52 %, under 0.6 %;
- an earlier 0.5 % failed with a legal `recip` carrying a planted 0.3 % error (review round 1:
  ERROR 1.02 at x = −9.512; now 0.854).

**Alternatives:**

| program | result | ERROR | max cycles per value |
|---|---|---|---|
| intended | pass | 0.406 (worst 0.244 % at x = −9.998) | 108 |
| powers summed, then reciprocal | pass | 0.568 | 148 |
| intended with `recip` × 0.998 / × 0.9977 / × 1.002 | pass | 0.74 / 0.78 / 0.64 | — |
| intended with a `recip` carrying a planted 0.3 % error | pass | 0.854 | — |

TIME 6 459 312 (72 411 values), SIZE 13.

**Memos.**
1. "At x = −5 the routine returned a negative number. The largest term was 26.04 (5⁴/4! and 5⁵/5!);
   the answer is 0.006738."
2. "The terms cancel: you subtract numbers near 26 to get 0.0067, and the 4-digit rounding of
   each term is ±0.005."
3. "For negative x sum the series for −x, where nothing cancels, and take the reciprocal:
   e⁻ˣ = 1/eˣ. Scale into [1, 10] before calling `recip`."

**Views.** `plot`: x against |relative error| on log y, zeros clamped to 10⁻⁶, and the 0.6 % line.

**Intended.**
```python
def grow(x, c):
    z = abs(x)
    y = c[40]
    for k in range(39, -1, -1):
        y = y * z + c[k]
    if x < 0:
        m = 0
        while y >= 10:
            y = y * 0.1
            m += 1
        w = recip(y)
        for k in range(m):
            w = w * 0.1
        y = w
    return y
```

**Library edge.** `recip` gets y ∈ [1, 10): y ≥ 1 because z ≥ 0.

---

### 12.6 TEN TO THE K · `expo(x, c) → y` · **S**

**Card.**
- *Asked:* return eˣ.
- *Given:* −100 ≤ x ≤ 100, and c as before.
- *Accept:* 0.3 % relative.
- *Limits:*
  - 300 cycles and 1000 steps per value;
  - SIZE ≤ 40.
- *Library:* `recip`.
- *From:* Tables Division: "the general exponential; results from 10⁻⁴⁴ to 10⁴³".

**Decks.**

| deck | values |
|---|---|
| x = 1 | 1 |
| x = 20 | 20 |
| x = −20 | −20 |
| x = 100 | 100 |
| x = −100 | −100 |
| x near 0 | ±x for 300 log-spaced x in [10⁻⁶, 1], and 0, ±10⁻³⁰⁰ |
| every x | every 4-digit x with 0.001 ≤ \|x\| ≤ 100, both signs, and 0 (90 003 values) |

**Naive (rule 3).** GROWTH's accepted program. It passes at 20 (4.848e8 against 4.852e8). At 30
it is 3 % off. It fails:
- 'x = 100': 2.021e32 against 2.688e43, ERROR 333;
- 'x = −100': ERROR 4.4e13.

**Player's sentence.** "Forty terms cannot reach x = 100; I must make x small first."

**Idea.**
- eˣ = 10ᵏ·eʳ with r = x − k·ln 10.
- Multiplying by 10 is exact, so only eʳ (|r| ≤ 1.27, nine terms) is a series.

The trap is the constant. ln 10 = 2.302585…, and the 4-digit 2.303 is off by 4.1·10⁻⁴. k·2.303
carries an error of k·4.1·10⁻⁴ into r, which is 1.8 % at x = 100. The fix:
- store ln 10 as 2.3 + 0.002585;
- subtract the short part in the counting loop (x − 2.3 is exact for 4-digit x);
- then subtract k·0.002585 once. Its rounding is at most 5·10⁻⁵, which is a relative error of
  5·10⁻⁵ in eˣ.

**S lesson.** Two computations of the same r: x − k·2.303 (or repeated subtraction of 2.303)
against x − k·2.3 − k·0.002585. The first error is proportional to x; on the plot it is a
sloping straight line through the origin (−1.9 % at x = 100, +1.9 % at x = −100).

**Half-repairs:**

| program | ERROR |
|---|---|
| one constant, times k | 2.24 on 'x = 20', 6.21 on 'x = 100', 7.38 on 'every x'; the plot is a sloping line |
| one constant, subtracted in the loop | 34.7 on 'x = 100' |
| two parts with the first too long (2.302 + 0.000585) | 1.38 on 'x = 100' (no `failsOn`: margin < 3) |
| x/128, then square 7 times | 33.6 |
| powers of 2.718 | 'value 94.51 took 303 cycles; at most 300 are allowed' (and *cycle-cap* on 'x = ±100') |
| return 1 for \|x\| < 0.05, else intended | 17.1 on 'x near 0' |
| control: return 1 for \|x\| ≤ 0.003 (review round 2) | 1.002 on 'every x', at x = −0.003 |
| control: the kernel cut to degree 6 (review round 2) | 1.08 on 'every x', at x = 97.76 (r = 1.150 at the reduction boundary) |

A passing alternative: the two parts, with k counted on 2.303 (0.366).

**Intended.** ERROR 0.366 (on 'every x'). At most 149 cycles and 241 steps per value; TIME
3 233 338 (90 611 values); SIZE 17.

**Memos.**
1. "At x = 100 the routine returned 2·10³², which is 11 orders of magnitude short."
2. "The series for e¹⁰⁰ needs about 130 terms; the table has 41. Large x has to become small x."
3. "Write x = k·ln 10 + r with |r| ≤ 1.3. Then eˣ = 10ᵏ·eʳ, and multiplying by 10 is exact. ln 10
   must be known to more than four digits, because k multiplies its error: keep it as 2.3 +
   0.002585, and subtract the parts one at a time."

**Views.** `plot`: x against signed relative error, linear y, band ±0.3 %. The one-constant
program draws a sloping line.

**Intended.**
```python
def expo(x, c):
    r = x
    k = 0
    while r > 1.151:
        r = r - 2.3
        k += 1
    while r < -1.151:
        r = r + 2.3
        k -= 1
    r = r - k * 0.002585
    y = c[8]
    for j in range(7, -1, -1):
        y = y * r + c[j]
    if k > 0:
        for j in range(k):
            y = y * 10
    else:
        for j in range(-k):
            y = y * 0.1
    return y
```

**Accepted note.** "Cody and Waite (1980) reduce by ln 2 stored in two parts, the first with
enough trailing zeros that k·C₁ is exact. Every libm `exp` does this."

---

### 12.7 ANGLE · `sine(x, c) → s` · **S**

**Card.**
- *Asked:* return s = sin x (x in radians).
- *Given:* |x| ≤ 100, and c as before.
- *Given, printed on the card:* sin x = x − x³/3! + x⁵/5! − x⁷/7! + …, so with c[k] = 1/k! the
  terms are ±c[k]·xᵏ for odd k; and sin(x + π) = −sin x, sin(−x) = −sin x.
- *Accept:* |s − sin x| ≤ 0.003 · max(|sin x|, 0.01). That is 0.3 % relative, and at most
  3·10⁻⁵ absolute where |sin x| < 0.01. The rule is mixed because sin x can be as small as
  1.84·10⁻⁴ at a 4-digit x (78.54) and is 0 at x = 0.
- *Limits:*
  - 200 cycles and 1000 steps per value;
  - SIZE ≤ 40.
- *From:* the Admiralty tide tables: "the angle of a constituent after many hours".

**Decks.**

| deck | values | for |
|---|---|---|
| x = 0.5 | 0.5 | |
| x = 3 | 3 | |
| x = 10 | 10 | |
| x = −50 | −50 | |
| x = 0 | 0 | |
| x = 81.68 | 81.68 | |
| x = 78.54 | 78.54 | sin = −1.84·10⁻⁴ |
| near the zeros | the 4-digit x nearest kπ, k = 1..31, and one grid step either side | |
| x near 0 | ±x for 300 log-spaced x in [10⁻⁶, 1.6], and 0, ±10⁻³⁰⁰ | small-angle shortcuts |
| every x | every 4-digit x with 0.001 ≤ \|x\| ≤ 100, both signs, and 0 (90 003 values) | the family; reduction boundaries; the first x beyond any small-angle shortcut |

**Naive.** The Taylor series on x. It fails:
- 'x = 3': 0.1402 against 0.1411, ERROR 2.17;
- 'x = 10': +0.4551 against −0.5440;
- 'x = −50': −5.5·10¹⁹.

**Naive (rule 3).** TEN TO THE K's reduction carried over to π: a two-digit part subtracted in
the loop, the rest multiplied by k (3.1 + 0.04159, as 2.3 + 0.002585). It fails:
- 'x = 81.68': −0.001 against −0.001409, ERROR 13.6;
- 'x = 78.54': 0 against −0.000184.

The plot shows spikes at every multiple of π and nothing elsewhere.

**Player's sentences.**
- From the Taylor series: "Large x has to be reduced, as in TEN TO THE K."
- From two parts: "k × 0.04159 is rounded to four digits, and near the zeros that rounding is
  the whole answer."

**Idea.** In 12.6 a rounding of k × 0.002585 was harmless. An absolute error Δr in r changes
e^r by the factor e^Δr, a relative error of about Δr, so r was needed only to an absolute
10⁻³ or so. Near a zero of sin, the answer is r itself (sin r ≈ r with r tiny), and the card
allows an absolute 3·10⁻⁵. The part that is multiplied by k must therefore be small enough that its one rounding
doesn't matter. There are two ways:
- **intended:** subtract 3.14 in the loop, where t − 3.14 is exact (t has at most two
  decimals above 10 and three below), then subtract k·0.001593 once;
- **alternative:** three parts, 3.1 + 0.04 + 0.001593, each product with k exact but the last.

Near the zeros:
- k·0.001593 (k ≤ 32) is rounded once, by at most 5·10⁻⁶;
- 3.141593 differs from π by 3.5·10⁻⁷ per k;
- so r is right to about 1.6·10⁻⁵ absolute, inside the 3·10⁻⁵ allowed.

Away from the zeros, the final subtraction rounds r relative to its own size (for example
−1.142 at x = 2, 4·10⁻⁴ absolute), which the relative 0.3 % absorbs. The kernel is the odd
series to r¹¹ from c. The sign comes from k's parity and from x.

**S lesson.** Two computations of the same reduced angle: u − 3.1k − 0.04159k against
u − 3.14k − 0.001593k. They differ only near the zeros, where the first has no correct digit.

**Half-repairs:**

| program | ERROR |
|---|---|
| one constant 3.142 | 1113 on 'x = 81.68' (0.03199 against −0.001409) |
| two parts as in 12.6 (3.1 + 0.04159) | 13.6 on 'x = 81.68' |
| 3.14 + 0.001593, but k·3.14 *multiplied* after the loop | 11.3 on 'every x' (32 × 3.14 = 100.48 has five digits) |
| return x for \|x\| < 0.15, else intended | 1.25 on 'every x' and 'x near 0' |
| control: return x for \|x\| ≤ 0.135 (review round 2) | 1.015 on 'every x', at x = 0.135 |

Passing alternatives:
- three parts (3.1 + 0.04 + 0.001593): 0.436, 118 cycles;
- four parts (… + 0.0015 + 0.00009265): 0.250.

**Intended.** ERROR 0.436 (on 'near the zeros'); at most 82 cycles and 112 steps per value; TIME
2 304 110 (90 706 values); SIZE 18.

**Memos.**
1. "On 'x = 81.68' the routine returned −0.001; sin 81.68 = −0.001409. The plot is clean except
   at multiples of π."
2. "81.68 is 26π − 0.0014. The reduced angle is 0.0014, so every rounding made while computing
   26·π lands in the answer: 26 × 0.04159 = 1.08134 is stored as 1.081."
3. "Split π so that the only rounded step is tiny: subtract 3.14 inside the loop, where the
   subtraction is exact, and the remaining 0.001593 times k once at the end."

**Views.** `plot`: x against error ÷ allowed (the ERROR quantity itself), band at 1. The spikes sit
on the zeros of sin.

**Intended.**
```python
def sine(x, c):
    u = abs(x)
    t = u
    k = 0
    while t > 1.57:
        t = t - 3.14
        k += 1
    r = t - k * 0.001593
    z = r * r
    p = 0.0 - c[11]
    p = p * z + c[9]
    p = p * z - c[7]
    p = p * z + c[5]
    p = p * z - c[3]
    s = r + r * (z * p)
    if k % 2 == 1:
        s = 0.0 - s
    if x < 0:
        s = 0.0 - s
    return s
```
(Unary minus is free; `0.0 −` is what the evidence ran, at 1 cycle each.)

**Accepted note.** "Cody–Waite reduction with π in parts is how every `sin` handles moderate
arguments. For huge ones (10²⁰⁰) libraries use Payne–Hanek, which stores 2/π to over a thousand
bits."

---

### 12.8 EVEN ERROR · `coeffs(k)` sets k[0], k[1], k[2]

**Card.**
- *Asked:* choose three numbers such that p(x) = x·(k₀ + x²·(k₁ + x²·k₂)) approximates sin x on
  0.001 ≤ x ≤ 1.571.
- *How it is checked:* the Bureau evaluates p at four digits, each operation rounded, for every
  4-digit x in [0.001, 1.571] (27 572 values).
- *Accept:* |p(x) − sin x| ≤ 0.0015 · sin x everywhere.
- *From:* Tables Division: "ANGLE's kernel uses five coefficients; the tide machine's routine must
  use three".

This job designs constants. That is deliberate: the input family is the interval, the
coefficients are the answer, and every 4-digit input is checked, so there is nothing to
hard-code. The domain stops at 0.001 on purpose. Near the machine's bottom, k₀·x flushes to
zero for any k₀ < 1 (at x = 10⁻³⁰⁰, 0.9999·x = 9.999·10⁻³⁰¹). That is an underflow question,
not this job's.

**Decks.**

| deck | values |
|---|---|
| x = 0.1 | 0.1 |
| x = 1 | 1 |
| x = 1.571 | 1.571 |
| x from 0 to 1.571 | every 4-digit x |

**Naive (rule 3).** ANGLE's kernel cut to three terms (Taylor: 1, −0.1667, 0.008333). It fails:
- 'x = 1.571': p = 1.004, ERROR 2.67;
- the sweep: ERROR 3.34.

**Player's sentence.** "Taylor is perfect at 0, where nobody needs it, and 0.4 % off at the end."

**Idea.** Trade accuracy near 0 for accuracy at the end, by tuning until the signed error curve
has equal peaks of alternating sign (Chebyshev's equioscillation). In exact arithmetic the best
three coefficients give 1.08·10⁻⁴, against Taylor's 4.5·10⁻³. At four digits the rounding floor
(about 5·10⁻⁴) dominates, so any well-tuned set passes:

| coefficients | ERROR |
|---|---|
| intended minimax rounded: 0.9999, −0.166, 0.007603 | 0.337 |
| only the last tuned (1, −0.1667, 0.007903) | 0.483 |
| k₀ = 1, two tuned (−0.1661, 0.00765) | 0.320 |
| Taylor to x⁷, economised (0.9997, −0.1656, 0.007477) | 0.529 |

(`remez.mjs`, `even.mjs`.)

**Memos.**
1. "At x = 1.571 the polynomial gives 1.004. The plot of the error is flat until x ≈ 1 and then
   climbs."
2. "Taylor's polynomial is chosen for x = 0. The card asks for the worst error over the whole
   interval."
3. "Lower the last coefficient a little: the error at the end drops and a dip appears in the
   middle. The best set makes all the peaks the same size, alternating in sign."

**Views.** `plot`, signed relative error against x. The current coefficients are drawn bold, the
last run faint, and the band ±0.15 %. This is the job's main instrument.

**Intended.**
```python
def coeffs(k):
    k[0] = 0.9999
    k[1] = -0.166
    k[2] = 0.007603
```

**Accepted note.** "Minimax approximation (Chebyshev, Remez 1934). Hastings's 1955 book is
tables of such coefficients for the machines of the day, and every libm kernel is one."

---

### 12.9 TAKINGS · `total(v, w) → s` · **S**

(Called PAIRS, with routine `pairsum`, until review round 2: the name gave the method away.)

**Card.**
- *Asked:* return s = v₀ + … + vₙ₋₁.
- *Given:*
  - v with 1 ≤ n ≤ 1024 and 0 < vᵢ ≤ 1000;
  - w, scratch of n cells.
- *Accept:* **0.8 %** relative. The card prints only the number.
- *Limits:*
  - at most 1.6n + 4 cycles per deck;
  - SIZE ≤ 30.
- *From:* the Gas Board: "quarterly takings: 1024 meter readings per district".

**Decks.**

| deck | values |
|---|---|
| four numbers | 1.5, 2.25, 0.125, 4 |
| steady takings | 1024 × 0.7777 |
| one large, then pence | 999.9 and 1000 × 0.04999 |
| growing amounts | 1000 values, 0.05·1.0069ⁱ |
| odd length | 1023 × 0.3333 |
| one reading, two readings, three readings | [5.5]; [999.9, 0.04999]; [0.1, 0.2, 0.3] |
| large, halves, dust (B) for B = 3, 4, 5, 6, 7, 8, 16, 32 | n = 1024: v₀ = 1000; 0.499 at the first index of each sibling group along v₀'s path in a tree of fan-out B, including a partial top group; 10⁻¹⁰ elsewhere |
| dust, halves, large (B), same B | every one of those vectors reversed, so that a program reading from the end meets them too |
| large, a block, then pairs (B) for B = 10, 13, 16, and reversed | trees of mixed width: a leaf block of B summed in order, then pairs above it. Built by the per-level generator `advLevels([B, 2, 2, …])`: 0.499 at every sibling along v₀'s path (review round 3) |
| 4 random | n in 500..1024, log-uniform in [0.01, 999] |

Twenty-three decks share n = 1024, so n alone does not identify a deck.

**Naive.** The running sum. It fails:
- 'steady takings': 816.6 against 796.4, ERROR 3.18;
- 'one large, then pence': 999.9 throughout, against 1049.89, ERROR 5.95;
- 'odd length': 316.1 against 341.0, ERROR 9.12.

**Naive (rule 3).** LEDGER's compensated sum costs 4n and hits *cycle-cap* on every deck.

**Player's sentence.** "Each number is added to a total far bigger than itself, and its last
digits are thrown away; with 1000 numbers that adds up."

**Idea.** Add as a tree. Each reading passes through only ⌈log₂ n⌉ additions, so its rounding
errors are bounded by the depth of the tree, not by n. The partners are not guaranteed to be of
similar size; what the bound uses is the short path. With positive entries the error of any
summation order is at most ((1 + u)^h − 1)·Σvᵢ, where h is the largest number of additions any
one reading passes through and u = 5·10⁻⁴. In one pass with a short stack:
- push each value;
- after the i-th value, merge as many times as i has trailing binary zeros;
- at the end, fold the stack.

Copying and halving the list repeatedly is the same tree and passes too.

**S lesson.** Two summation orders of the same numbers. The running sum's error grows like n,
the tree's like log n.

**Alternatives and controls:**

| program | result | ERROR |
|---|---|---|
| intended (binary counter) | pass, TIME 29 371, SIZE 13 | 0.494 ('large, a block, then pairs (10)') |
| copy, then halve the list | pass | 0.494 |
| tree of fan-out 3 | pass (sound: h = 13, bound 0.65 %) | 0.806 |
| tree of fan-out 4 | pass (sound: h = 15, bound 0.75 %) | 0.929 |
| tree of fan-out 5, 6, 7 | fail their own 'large, halves, dust' deck (h = 17, 19, 20) | 1.05, 1.17, 1.24 |
| tree of fan-out 8–64 | fail two to six of the structured decks (`fanout2.mjs`) | 1.21–3.75 |
| blocks of 32, then the block sums (√n blocking) | fails '(32)' (`failsOn`), and 'one large, then pence' at 1.20 | 3.75 |
| blocks of 32, read from the end (review round 2) | fails 'dust, halves, large (32)' | 3.75 |
| fan-out 6 on the reversed input (review round 3) | fails 'dust, halves, large (6)'; any reversed fan-out 9–64 fails too | 1.17 |
| blocks of 4, 8, 9, 10 summed in order, then pairs | pass (h = 3 + 8, 7 + 7, 8 + 7, 9 + 7) | 0.62, 0.87, 0.93, 0.99 |
| blocks of 11–64 in order, then pairs (review round 3: 13) | fail a 'large, a block, then pairs' or 'large, halves, dust' deck | 1.05–1.93 |
| blocks of 16 | fails '(16)' at 2.03, '(32)' | 2.78 |
| two running totals (odd and even) | fails 'odd length' | 5.74 |
| LEDGER's compensated sum | *cycle-cap* (4n cycles) | — |

**Why 0.8 %, and which trees pass.** The rule is the bound above, not a judgement of which
programs feel like the idea:
- every balanced binary tree, in any order (the binary counter, copy-and-halve), has
  h ≤ ⌈log₂ n⌉ = 10: (1.0005)¹⁰ − 1 = 0.50 %, ERROR at most
  0.63;
- a tree of fan-out 3 has h = 13 at n = 1024 (0.65 %), fan-out 4 has h = 15 (0.75 %, ERROR at
  most 0.94). Both are guaranteed and pass;
- fan-out 5 has h = 17 (0.85 %) and wider trees more. They are not guaranteed, and each has a
  structured deck that reaches its bound closely enough to fail;
- one shape sits on the line: blocks of 10 then pairs has h = 16, a bound of 0.803 %, and passes
  at 0.99. Blocks of 11 (h = 17) fail.

The structured decks are witnesses for particular tree shapes: homogeneous fan-outs, a leaf
block under pairs, and their mirrors. A program with another shape and h ≥ 17 (say, fan-out 3
at the leaves and 7 above) is not guaranteed a witness in the decks. That is the limit of any
finite deck, and I accept it; the shapes a player writes first (running sum, blocks, fan-out B
trees, either direction) are all covered.

At 0.6 % (round 1) the binary tree reached 0.577 of the tolerance on the fan-out-3 deck, over
the 0.5 calibration rule, while fan-out 3 and 4 failed at 1.07 and 1.24 although they are
the same idea. 0.8 % puts the line where the guarantee changes. On 200 extra random decks,
two-level blocks and three-level trees stay under 0.33 of 0.6 % (`blocks.mjs`), so only the
structured decks catch wide trees; the margins for fan-outs 5–12 are under 3, so those
programs carry no `failsOn`.

**Mixed signs.** The card allows only positive readings. With mixed signs the relative error of
every summation order is bounded by its h·u times Σ|vᵢ| / |Σvᵢ|, which can be arbitrarily large
when the sum cancels; a relative rule would then need that ratio bounded on the card
(feasibility #33). (A particular vector such as [10⁵, 1, −10⁵, 1] can be summed exactly in a
good order; the point is that no order is guaranteed for all of them.)

**Memos.**
1. "On 'one large, then pence' the total stays at 999.9 from the second reading on: 999.9 +
   0.04999 rounds back to 999.9."
2. "Every addition rounds to the total's last digit. A large total swallows small readings, and
   with steady readings the rounding errors pile up in one direction."
3. "Add in pairs, then pairs of pairs. Each reading meets only about ten additions instead of
   up to a thousand, so its rounding errors cannot pile up. You can do it in one pass, keeping
   one partial sum per level."

**Views.** Drift (existing), on s for the naive.

**Intended.**
```python
def total(v, w):          # n = len(v)
    top = -1
    for i in range(n):
        t = v[i]
        c = i + 1
        while c % 2 == 0:
            t = w[top] + t
            top -= 1
            c = c // 2
        top += 1
        w[top] = t
    s = w[top]
    for j in range(top - 1, -1, -1):
        s = w[j] + s
    return s
```

**Accepted note.** "Pairwise summation: NumPy's `sum` does this, with blocks of 128 at the leaves.
Its error grows like log n. (At four digits, leaves that long would fail 'large, halves, dust
(32)'.)"

---

### ★ TWO ROOTS · `roots(a, b, c) → x1, x2` · **S** · `after: [3]`

**Card.**
- *Asked:* return both real roots of ax² + bx + c, x1 ≤ x2.
- *Given:*
  - a ≠ 0, b² ≥ 4ac;
  - each of |a|, |b|, |c| is 0 or in [10⁻⁵⁰, 10⁵⁰], so nothing overflows or flushes.
- *Accept:* x1 ≤ x2 (checked first: a pair in the wrong order is rejected even when each value is
  within tolerance, review round 1), then 0.3 % relative on each root; a root that is exactly 0
  must be 0.
- *Machine:* the Bureau's main Mark II, with `/` and `sqrt` and `acc`. This is the exception to
  rule 1.
- *Limits:* 1000 cycles per deck.

**Decks.**

| deck | a, b, c |
|---|---|
| x² − 3x + 2 | 1, −3, 2 |
| one large, one small | 1, −1000, 1 |
| large b, tiny c | 1, 2.5e8, 3e−8 |
| nearly equal roots | 1, −13.29, 44.14 (D = 0.0641) |
| nearly equal, smaller | 1, −3.608, 3.254 |
| equal roots | 4, −12, 9 |
| a zero root | 2, 5, 0 |
| no middle term | 1, 0, −4 |
| all zero but a | 3, 0, 0 |
| scaled family | 2.5e−30, 1e−20, −4e−11 |
| one large, one small, scaled down / up | 1e−6, −0.001, 1e−6 / 1e6, −1e9, 1e6 (the same roots: a scale switch must not decide the method) |
| large b, tiny c, scaled down | 1e−10, 0.025, 3e−18 |
| 200 random | random roots with gaps from 10^−3.5 to 10¹ |

**Results:**

| program | result | worst ERROR / how it fails |
|---|---|---|
| naive (textbook formula) | fails 'one large, one small' (the small root comes out 0) | 333 |
| stable q, plain D (what SMALL DIFFERENCE taught) | fails 'nearly equal roots' 6.4, 'nearly equal, smaller' 3.8, and one random deck *sqrt-negative* | worst 8.66 |
| textbook formula, D in `acc` | fails 'one large, one small' and its scaled copies | 333 |
| control: textbook when \|b\| ≤ 1, else intended (review round 3) | fails the two scaled-down decks | 333 |
| intended (D in `acc`, stable q) | pass | 0.298 |

In an fp search over the family, the worst error with D in `acc` was 0.075 %; with 4-digit D it
was 2.92 %.

**Why ★.** The curriculum review: it repeats 0.4 SMALL DIFFERENCE unless it adds the second
cancellation, which needs `acc` (Chapter 3).

**Intended.**
```python
def roots(a, b, c):
    acc = b * b
    acc -= 4 * a * c
    d = acc
    s = sqrt(d)
    if b >= 0:
        q = -0.5 * (b + s)
    else:
        q = -0.5 * (b - s)
    if q == 0:
        return 0.0, 0.0
    u = q / a
    w = c / q
    x1 = min(u, w)
    x2 = max(u, w)
    return x1, x2
```

**Accepted note.** "Kahan's quadratic: compute b² − 4ac with extra precision (an FMA today)."

---

## 6. Evidence

All scripts are in
`/tmp/claude-1000/-home-crw-Programming-MachineEpsilon/54e72898-5aff-4914-a1f6-08786ab77813/scratchpad/track12/`.
They drive `runJob` from `src/engine/index.js` (old syntax) and use `fp.js` for exact 4-digit
arithmetic.

| script | what it does |
|---|---|
| `track.mjs` | all job definitions as designed: decks, contracts, per-value cycle and step rules, tolerances |
| `solutions.mjs` | every program quoted above |
| `evidence.mjs` | runs them: `node evidence.mjs [filter]` |
| `dense.mjs` | sweeps of every 4-digit input of magnitude ≥ 0.001 (not down to 10⁻³⁰⁰); since round 2 these sweeps are the shipped decks |
| `bureau.mjs`, `bureau2.mjs` | stand-ins and composition |
| `calls.mjs` | library-edge guards |
| `pieces.mjs` | table seeds for NO DIVIDER |
| `bypass.mjs` | integer bypasses |
| `squares.mjs` | halving and squaring in GROWTH |
| `blocks.mjs`, `blocksearch.mjs`, `pairs2.mjs`, `fanout.mjs`, `fanout2.mjs` | blocked sums and trees of wider fan-out (`fanout2.mjs`: every fan-out 2–64 on the shipped TAKINGS decks) |
| `review1.mjs` | library composition with biased and planted `recip`s; small-x shortcuts |
| `round2.mjs` | review round 2's reproduction script, run against the revised decks: every counterexample now fails |
| `steps.mjs` | the largest steps per value of every passing table-job program |
| `round3_quad.mjs` | review round 3's TWO ROOTS scale-switch program against the revised decks |
| `t_quad.v2.mjs`, `track.v3pre.mjs` | TWO ROOTS and the job definitions before the round-3 fixes |
| `t_quad.mjs` | TWO ROOTS |
| `details.mjs` | values quoted in memos |
| `track.v1.mjs`, `solutions.v1.mjs`; `track.v2.mjs`, `solutions.v2.mjs` | the definitions before review rounds 1 and 2 |
| `near1.mjs`, `recip*.mjs`, `root*.mjs`, `growth.mjs`, `angle*.mjs`, `remez.mjs`, `even.mjs`, `flick.mjs`, `pairs.mjs`, `quad.mjs` | fp-level studies |

**Status of the evidence** (platform finding 26):
- **Actual engine, at the caller's precision (4 digits).** Every pass/fail, ERROR, cycle, TIME
  and SIZE figure in §5 is a `runJob` run on the current engine. That covers composition with
  the intended, Bureau, biased and planted library routines.
- **The old 1-indexed syntax.** The new-syntax programs printed in §5 are translations and have
  not been run, because the engine does not parse them yet. Integer work is free, so their
  cycles should be identical; implementation must re-run the suite.
- **float64** is used only for the exact reference values in the checks (1/a, √a, eˣ, sin x,
  sums) and for the Remez coefficients (`remez.mjs`).
- **Not yet runnable** on the current engine:
  - the per-value rules' UI message (the rules themselves run: `ctx.cycles` and `ctx.steps`
    exist today);
  - `/` disabling (§4.3; the current engine ignores it, so "no `/`" was kept by inspection of
    each program);
  - the view data (P3–P5).
- Decks are deterministic (the `makeRng` seeds are in `track.mjs`).

**Summary** (intended ≤ 0.5 and failing `failsOn` ≥ 3, as JOB-AUTHORING requires):

| job | intended ERROR | max cycles per value / budget | max steps per value / allowance | TIME | SIZE / limit | naive worst | Bureau stand-in |
|---|---|---|---|---|---|---|---|
| NEAR ONE | 0.183 | 6 / 20 | 3 / 100 | 6 630 | 2 / 20 | 3.41 | powers loop, 14 365 |
| NO DIVIDER | 0.275 | 14 / 30 | 11 / 200 | 126 098 | 3 / 30 | 2.2e6 | from 0.1, 189 147 |
| ROOT | 0.313 | 533 / 1000 | 516 / 3000 | 3 229 430 | 19 / 40 | overflow | 7 steps, 5 316 086 |
| LENGTH | 0.360 | — (5000 per deck) | — | 7 948 | 22 / 40 | overflow, 166.7 | — |
| GROWTH | 0.406 | 108 / 250 | 120 / 500 | 6 459 312 | 13 / 30 | 8.8e6 | — |
| TEN TO THE K | 0.366 | 149 / 300 | 241 / 1000 | 3 233 338 | 17 / 40 | 4.4e13 | — |
| ANGLE | 0.436 | 82 / 200 | 112 / 1000 | 2 304 110 | 18 / 40 | 5e35 | — |
| EVEN ERROR | 0.337 | — | — | 0 | 3 / — | 3.34 | — |
| TAKINGS | 0.494 | n − 1 adds / 1.6n + 4 | — | 29 371 | 13 / 30 | 9.12 | — |
| ★ TWO ROOTS | 0.298 | — | — | — | — | 333 | — |

Every table-job ERROR above is over every 4-digit input of magnitude ≥ 0.001 in the card's
range (ROOT: every a in [0.01, 100) plus one value per decade). The track's intended TIME totals about
15.4 M cycles, almost all of it the exhaustive decks of GROWTH, TEN TO THE K, ANGLE and ROOT;
in Node on this laptop those four take 0.8, 0.5, 0.4 and 0.4 s (open question 8).

## 7. Platform needs beyond §4–5

This section was checked against `review-platform.md`. The design relies only on mechanisms
that review accepts as workable:
- a **multipoint driver that retains its outputs** (its finding 8);
- for EVEN ERROR, **returned coefficients with a specified evaluator** (also finding 8).

It does not rely on post-call sampling (finding 4) or on a view reading one paused snapshot.

**P1. The restriction table for this track** (platform findings 13 and 26):

| | player code | library code (transitive) | immediate line | Bureau stand-ins |
|---|---|---|---|---|
| real `/`, `/=`, vector `/`, `/` inside `acc` | fault/compile error | the same | the same | contain none |
| `sqrt` | the same | the same | the same | contain none |
| integer `//` and `%` | allowed | allowed | allowed | — |

- There are no natives in Track 12.
- The rule should apply to *reachable* code. Today the engine analyses every listed library
  source eagerly, so an unused library routine containing `sqrt` fails the job (finding 13).
- Track 12 is safe either way: every library source it lists (`near`, `recip`, `root`, and their
  Bureau stand-ins) comes from a job with the same restriction.
- ★ TWO ROOTS restricts nothing.

**P2. Table drivers in the new syntax** (step A). This depends on the scalar-result contract of
platform finding 1: ordered, typed results, with driver binding. A driver calls a routine with
scalar arguments and reads its returned scalars, thousands of times per deck, with locals fresh
for each call:
```js
*driver(ctx, test) {
  const rows = [];
  for (const a of test.values) {
    const c0 = ctx.cycles, s0 = ctx.steps;
    const [x] = yield* ctx.call('recip', [a]);
    const c = ctx.cycles - c0, st = ctx.steps - s0;
    rows.push({ at: a, value: x, error: x * a - 1, cycles: c });   // the job's own error measure
    ctx.keep(rows.at(-1));                                          // P3
    if (c > 30) ctx.fail(`value ${a} took ${c} cycles; at most 30 are allowed`);
    if (st > 200) ctx.fail(`value ${a} took ${st} steps; at most 200 are allowed`);
  }
  return rows;
}
```
- A missing return or a fault inside a call ends the deck as usual. The rows kept so far stay
  visible.
- The UI must show the driver's failure text, which names the value.

**P3. Driver-retained rows visible to views.** This is the platform review's finding 8, option
1.
- `ctx.keep(record)` appends a plain, frozen record `{ at, value, error, cycles }` to the deck's
  table.
- Views receive the table as `info.table` (read-only, finding 6):
  - while paused, the rows so far;
  - when finished or faulted, all of them;
  - after Verify, retained for the deck shown (finding 21).
- Thinning for display to 2000 points keeps, per bucket, the row with the largest |error|, plus
  the final row, with actual coordinates. Thinning by the raw result would discard the failing
  value (review round 1: a bucket with results 1, 0.99, 0.998 keeps the first and last).
- Cost:
  - one small object per call, no memory snapshots (finding 7);
  - the largest table is 90 706 rows (ANGLE's decks; 'every x' alone is 90 003), a few MB;
  - thinning runs only when the view draws.

**P4. `plot` options:**

| option | used by |
|---|---|
| `points: true` (unsorted x) | ROOT's 'large a' |
| signed linear y | NEAR ONE, NO DIVIDER, TEN TO THE K, EVEN ERROR |
| log y with zeros clamped to a stated floor | GROWTH |
| `lines: [{ y: 0.003, label: 'allowed' }, { y: -0.003 }]` | every table job |
| `logx` | ROOT |
| a series selector: y = the error or y = the `cycles` field of each row | ROOT (cycles against the exponent of a) |
| the last run kept faint, as in `trace` | EVEN ERROR above all |

Example:
```js
views: [{ kind: 'plot', title: 'error at each a', data(test, mem, info) {
  const t = info.table ?? [];
  return { x: t.map(r => r.at), series: [{ label: 'relative error', y: t.map(r => r.error) }],
           points: true, lines: [{ y: 0.003 }, { y: -0.003 }] };
} }]
```

**P5. EVEN ERROR's evaluator.** The check and the view share one specified evaluator. It
evaluates p(x) = x·(k₀ + x²·(k₁ + x²·k₂)) with `fp.js` at 4 digits, rounding after each
operation in that order, over the 27 572 inputs. That takes about 30 ms, run once when the
routine finishes and cached for the view.

**P6 (wanted, not required; nothing depends on it).** This needs the explicit diagnostic
checkpoints of platform finding 4. A checkpoint on each assignment to a named scalar would let
a `trace` show NO DIVIDER's error squaring at each step: the number of correct
digits doubles, so log |error| doubles in magnitude. It could also show the flicker. Without
it, memory while stepping shows the same thing.

Everything else is in §4–5:
- `after` on a chapter and on a job (§5.1);
- `limits.size`;
- library composition and the union of disabled built-ins (API 26).

The earlier draft's `convert` rule is withdrawn (§2 rule 1).

## 8. Answers to the reviews

| review point | answer |
|---|---|
| Feasibility #2: NO DIVIDER cannot enforce `/` disabled | §4.3 is required. Integer and `sign` lookups are a second route around division. They are sound, accepted, and slower than the intended program (§2 rule 1). |
| #32: families and initial guesses | Every routine has a closed input family on its card. Decks contain every 4-digit input of magnitude ≥ 0.001 in the family (ROOT: every value of its core range [1, 100) plus one per decade), with near-zero decks below that. The guesses are the player's, and each card says what range they serve. ROOT clamps what it hands `recip`. |
| #32: zero and degenerate cases | ROOT 'zero'; LENGTH 'zero vector', 'one entry'; ANGLE 'x = 0'; GROWTH, TEN TO THE K and ANGLE 'x near 0' (down to ±10⁻³⁰⁰); TAKINGS 'one reading'; TWO ROOTS 'equal roots', 'a zero root', 'all zero but a', 'no middle term'; a = 0 is excluded by the card. |
| #32: mixed rules | ANGLE's max(\|sin x\|, 0.01); TWO ROOTS's "exact 0 must be 0". |
| #32: "twelve terms do not determine the tail" | SLOW SERIES is cut. GROWTH's table is 41 terms of a known series, with x bounded. |
| #32: "parameterised families against hard-coding" | Sweeping decks; several TAKINGS decks share a length; SIZE limits keep tables out. EVEN ERROR checks every 4-digit input in its domain. |
| #32: "four-digit Newton square-root iteration genuinely can oscillate" | Kept and measured: 18 % of [1, 100) with `recip`; NO DIVIDER's 'a = 2.167'. |
| #32: "LENGTH's 10^±200 examples really overflow" | Kept as the S deck, now inside the family (3e199). |
| #33: pairwise with mixed signs | TAKINGS is restricted to positive entries. With mixed signs the guarantee needs Σ\|vᵢ\| / \|Σvᵢ\| bounded, which the card would have to state (§5, 12.9). |
| #1, #35: library edges | §2 rule 6 lists every edge, and every intended program is robust to any routine meeting the card (clamp in ROOT; tolerances in GROWTH and LENGTH; tested with biased and planted libraries). Track 12 uses only its own exports, no core routines. |
| #34: ladders | Labelled as two short ladders plus a single, with a rule-3 program for each step (§3). |
| #35, #36: S lessons | Five S jobs (LENGTH, GROWTH, TEN TO THE K, ANGLE, TAKINGS) plus ★ TWO ROOTS, each a contrast between two computations of the same quantity on a named deck. NEAR ONE, NO DIVIDER and ROOT have no S: their failures are range and convergence, not rounding. EVEN ERROR's is approximation error, labelled as such. |
| Platform (second draft) #8: a snapshot view cannot sweep | Table drivers that retain their rows (P2, P3); EVEN ERROR uses returned coefficients with a specified evaluator (P5). |
| Platform #1: scalar returns | P2 depends on that contract; noted. |
| Platform #4, #21: post-call sampling has no meaningful state | Not used. P6 is optional and would need explicit checkpoints. |
| Platform #6, #7: noninterference and diagnostic cost | Rows are frozen records; no memory snapshots; thinning only when drawn. |
| Platform #13: operator disabling | The full restriction table for this track is in P1, including library, immediate line, `//`, `%`, natives, and eager analysis. |
| Platform #26: what counts as evidence | §6, "Status of the evidence". |
| Curriculum, small routines: "geometric series, then product form, then doubling" | 12.1 → 12.2 exactly; NEAR ONE is the rung (rule 4). |
| Curriculum #6: TWO ROOTS repeats SMALL DIFFERENCE | ★, kept only for the discriminant in `acc`. |
| Curriculum #9: ANGLE, EVEN ERROR | Added. ANGLE is limited to \|x\| ≤ 100, because 4-digit reduction loops above that accumulate a wrong k (§9). |
| Curriculum: pairwise summation moved here from Many hands | 12.9 TAKINGS. |
| Curriculum: precision equals the chapter's, so matrix Newton belongs in Rank | Nothing matrix-valued here. |
| Curriculum: views, "a new input sweep" | Every table job. |
| Playtest 2: SMALL DIFFERENCE's step 3 gives it away | No interpretive steps (§2 rule 5); memo 1 states only what the deck shows. |

## 9. Cut, merged, deferred

| item | decision |
|---|---|
| POLYNOMIAL ("n multiplications") | **cut.** Horner (2n) against running powers (3n − 1) cannot be separated under the 70 % rule, and Horner is used without comment in 12.5–12.7. |
| NO ROOT UNIT and "ANY SIZE" | **merged** into ROOT (open question 3). |
| SLOW SERIES ★ | **cut** (feasibility #32; not linear algebra). |
| ANGLE for \|x\| up to 1000 | **cut.** k counted by a 4-digit loop drifts. Counting in two stages works, but it adds a job's worth of fiddling for no new idea. |
| LAST DIGIT ★ | **deferred.** Correctly rounded 1/a with the residual 1 − ax in `acc` gives 0.5 units with two steps, against 5.3 units for the factor form. It is the Markstein/FMA lesson and needs Chapter 3's `acc`. A candidate for wave 2. |
| ROOT WITHOUT RECIPROCAL ★ | **deferred.** The inverse square root y ← y(1.5 − 0.5·a·y²) needs no `recip`. A budget cannot force it: a good table seed plus one Heron step costs about the same. |
| expm1 ★ | **deferred.** eˣ − 1 for small x, where GROWTH's routine cancels. |
| Division-free orthogonalisation (Newton–Schulz) | in Rank (7 digits), as the curriculum review said. |

## 10. Open questions for the owner (with the choice made)

1. **Budgets do not force Newton.** At four digits, a lookup by comparisons (or by `sign` of
   residuals) followed by free integer division passes NEAR ONE and NO DIVIDER. So does a
   tight bisection.
   - *Chosen:* accept these as sound and let the TIME histogram reward the series and Newton
     (6 and 14 cycles against 13–30).
   - *Alternative:* make integer arithmetic cost cycles in this track, or shrink the integer
     range. Both need engine work. The first breaks TAKINGS's index arithmetic; the second only
     makes emulation harder.
   - Newton's real advantage, quadratic against linear, shows only at more digits. The
     accepted-panel note for ROOT says so.
2. **SIZE limits as "one library card".** Chosen as fiction and to keep tables out. NO
   DIVIDER's 30 admits the 13-piece table (28).
3. **ROOT as one job.** Its forced idea is scaling, which both natural first programs (Heron
   unscaled, bisection unscaled) fail into. Heron's step is optional: bisection on [1, 10] is
   accepted and costs the same at four digits. The last memo derives Heron's step for players
   who want it.
   - *Not chosen:* a rung job "ROOT on [1, 100]" before it. It would force nothing (bisection
     passes) and would only make room for the flicker, which NO DIVIDER already shows.
   - The blind playtest should check whether players find scaling unaided.
4. **GROWTH at 0.6 %.** The tolerance covers the series (0.216 %) plus `recip`'s card (0.3 %),
   while keeping halving and squaring out (x/8 squared three times fails at 1.96, without
   `failsOn`).
5. **EVEN ERROR designs constants rather than a routine.** Chosen, because the plot is the
   lesson. Its domain starts at 0.001, because of underflow.
6. **TAKINGS at 0.8 %, accepting trees of fan-out 2–4.** The tolerance is set where the
   worst-case bound ((1 + u)^h − 1) changes from guaranteed to not: fan-out 4 (h = 15, 0.75 %)
   is guaranteed, fan-out 5 (h = 17, 0.85 %) is not, and a structured deck makes it fail.
   - *Alternative:* keep 0.6 % and accept only binary trees. Then the intended program reaches
     0.58 of the tolerance on a legal deck (over the 0.5 calibration rule), and ternary trees,
     the same idea, fail at 1.07.
   - Fan-outs 5–12 fail by margins under 3, so they carry no `failsOn`.
7. **Ladder B's dependency on 12.2.** GROWTH and TEN TO THE K call `recip`. Bureau stand-ins
   would let Ladder B open from the track's start; I chose "after 12.2" so that the player owns
   the routine.
8. **Exhaustive decks cost more than JOB-AUTHORING's guide.** Review round 2 showed that grids
   pass shortcuts fitted to the tolerance. The decks are now every 4-digit input of magnitude
   ≥ 0.001, which puts the intended TIME at 6.5 M (GROWTH), 3.2 M (TEN TO THE K), 2.3 M (ANGLE)
   and 3.2 M (ROOT), against a guide of about 3 M. Verify takes 0.4–0.8 s per job in Node here.
   - *Chosen:* exhaustive decks, because "accepted" then means "correct for every input of
     magnitude ≥ 0.001 that the card names" (for ROOT, every input in [0.01, 100)), and the
     grids were shown to admit near-tolerance shortcuts.
   - *Alternative:* a grid plus targeted neighbours of every reduction and shortcut boundary
     (about a tenth of the cost), accepting that some tolerance-fitted shortcut can still pass.
   - The browser cost should be measured once the engine runs the new syntax.
9. **Per-value step allowances.** Steps are unscored, so a library routine could hide a free
   600 000-step loop that its own job does not notice and its caller pays for. Each table job
   now also has a per-value step allowance, stated on the card. It is new for players (steps
   have only been a backstop so far).
   - *Alternative:* qualify the library promise instead ("cycles and results only").

## 11. Review log

**Round 1** (Codex, high effort). Findings and what was done:

| # | finding | action |
|---|---|---|
| 1 | Library routines that meet their cards can break callers. A `recip` 0.2 % low sends ROOT's iterate to 0.999 (ERROR 167). A planted 0.3 % error breaks GROWTH at 0.5 %. The table seed is sensitive to a slow or biased `near`. | ROOT clamps; GROWTH moves to 0.6 % with an error budget; LENGTH's budget is stated; the table seed is marked "not guaranteed"; tests in `review1.mjs`; `solutions.mjs` now has the 13-piece seed. |
| 2 | EVEN ERROR's intended underflows at x = 10⁻³⁰⁰, inside the card. | Domain is [0.001, 1.571], with the reason. |
| 3 | `sign(real)` gives free integer bits, so the proposed `convert` rule does not close the integer lookup (NO DIVIDER 29 cycles, NEAR ONE 20). | `convert` withdrawn; lookups accepted as sound; no claim that budgets force Newton (§2 rule 1, open question 1). |
| 4 | Fan-out 8 and 10 trees fail a legal structured vector. TAKINGS could be hard-coded on n. | Three structured decks; wide trees reclassified as failing; fan-out ≤ 5 accepted; small and shared lengths added; memo 3 explains the bound by path length, not partner size. |
| 5 | ANGLE's "three parts" is bypassed by 12.6's own method with 3.14 subtracted in the loop. | That is now the intended program; three parts is an alternative; the rung is reframed around which product is rounded. |
| 6 | Grids miss small magnitudes: "return 1 for \|x\| < 0.05" passed TEN TO THE K. ROOT omitted [0.01, 1). | 'x near 0' decks for GROWTH, TEN TO THE K and ANGLE (the shortcuts now fail at 1.66, 17.0 and 1.20); ROOT adds 'a from 0.01 to 1' and exponents −1, −2. |
| 7 | TWO ROOTS did not check x1 ≤ x2. | The check rejects the wrong order first (tested). |
| 8 | False statements: LENGTH "exact up to the root"; \|r\| ≤ 1.15; ANGLE's absolute bound away from the zeros; the "V" plot; ROOT's upper end; LENGTH's 'huge' outside its family; P6's log direction. | All corrected: S text; \|r\| ≤ 1.3; bound restricted to the zeros; sloping line; a ≤ 9.999·10³⁰⁰ with that deck; 'huge' = 3e199; the number of digits doubles. |
| 9 | Thinning by \|result\| can drop the failing point. | Samples carry the error measure and thinning keeps the largest \|error\| (P3). |
| 10 | ROOT assumes Heron's step without teaching it. | Bisection-unscaled added as a second naive (it fails the per-value budget at the extremes); memo 3 derives Heron; open question 3. |

**Round 2** (Codex, high effort, the same thread). It confirmed round 1's fixes 1, 2, 3, 5, 7
and 9, and found no infeasible job and no counterexample to an intended routine. Findings and
what was done:

| # | finding | action |
|---|---|---|
| 1 | TAKINGS still accepted unsound programs: fan-out 3, 4, 5 trees fail legal vectors at 1.07, 1.24, 1.32 (the generator missed partial top groups), and blocks of 32 read from the end fail the mirrored vector at 5.0. | Generator fixed; structured decks for fan-outs 3–8, 16, 32 and four mirrored decks. The tolerance moved to 0.8 %, where the worst-case bound separates fan-out 4 (guaranteed, passes at 0.93) from fan-out 5 (not guaranteed, fails at 1.05); every fan-out from 5 to 64 now fails (`fanout2.mjs`); the backward blocks fail at 3.75. Open question 6. |
| 2 | LENGTH accepted dropping entries below 0.05 of the largest (fails [1, nine × 0.04999] at 1.84). | Three 'nine small' decks (two scales, one permuted with signs); the cutoff is a control. |
| 3 | Grids accepted tolerance-fitted shortcuts: ROOT's tangent near 16 (1.017 at 13.71), a degree-6 TEN TO THE K kernel (1.08 at 97.76), cutoffs at 0.006, 0.003 and 0.135. | Every 4-digit input of magnitude ≥ 0.001 is now a deck in GROWTH, TEN TO THE K and ANGLE, and every a in [1, 100) in ROOT. All five shortcuts fail and are controls. Cost in open question 8. |
| 4 | The library promise ignored steps: a `recip` with a 600 000-step loop at a = 1.67 passed NO DIVIDER and broke ROOT's step cap. | Per-value step allowances in every table job, sized so that callers cover their callees; NO DIVIDER now rejects that `recip`. Open question 9. |
| 5 | ANGLE assumed the sine series and its symmetries without giving them. | ANGLE's card prints the series and sin(x + π) = −sin x, sin(−x) = −sin x; GROWTH's card prints eˣ's series. |
| 6 | PAIRS's card printed the log₂ bound, and its title named the method. | The card prints only 0.8 %; the job is TAKINGS, the routine `total`. |
| 7 | ROOT's "cycles against the exponent" plot was asserted, not specified. | P4 adds a series selector over the rows' `cycles` field; ROOT's view uses it. |
| 8 | Wording: overflow threshold; LENGTH's exact scaling; why 12.6 needs only an absolute 10⁻³ in r; mixed signs; NEAR ONE's curve. | Overflow at 10³⁰¹ or more (largest 9.999·10³⁰⁰); scaling exact when representable, flushed entries negligible; e^Δr argument; the mixed-sign paragraph now says the guarantee needs Σ\|vᵢ\| / \|Σvᵢ\| bounded; NEAR ONE's error is −(a − 1)², a downward curve. |
| — | `dense.mjs` covered magnitudes from 0.001 up, not down to 10⁻³⁰⁰. | The §6 description says so; those sweeps are now the decks, and the near-zero decks cover below. |

**Round 3** (Codex, high effort, the same thread; the last round allowed). It confirmed round 2's
fixes 4 (steps), 5 (prerequisites), 6 (no giveaway) and 7 (ROOT's cycles view, at design
level), found no infeasible job and no counterexample to an intended routine, and reported:

| # | finding | action |
|---|---|---|
| 1 | TWO ROOTS: "textbook formula when \|b\| ≤ 1, stable otherwise" passed; scaling the cancellation deck by 10⁻⁶ makes it return 0. | Three scaled copies of the cancellation decks; that program is a control and fails at 333 (`round3_quad.mjs`). |
| 2 | TAKINGS: fan-out 6 on the reversed input (0.84) and blocks of 13 then pairs (0.96) passed, though both have legal witnesses. | Every structured deck is now mirrored; a per-level generator adds 'large, a block, then pairs' for B = 10, 13, 16 and mirrors. Both programs fail; blocks of 11–64 fail; blocks of ≤ 10 pass (h ≤ 16). The intended rises to 0.494, still under 0.5. The remaining limit (other mixed shapes) is stated in §5 12.9. |
| 3 | LENGTH: a 0.04 cutoff passed (fails [1, nine × 0.04] at 1.19); 0.035 fails [3.45, nine × 0.1208]. | Three more decks; both cutoffs are controls. Cutoffs between 0.035 and 0.0367 differ from sound only by rounding; accepted as a limit. |
| 4 | ROOT: a tangent near a = 1 before scaling passed (fails at 0.8563). | [0.01, 1) is now exhaustive (18 000 more values; ROOT's TIME 3.2 M); the tangent is a control. |
| 5 | GROWTH's card equated eˣ with Σ c[k]xᵏ, but c is rounded and finite. | The card prints the infinite series and says c holds its first 41 coefficients rounded to four digits. |
| 6 | NEAR ONE: −(a − 1)² is the exact-arithmetic trend; the machine's points scatter (+4·10⁻⁴ at 0.9994). | Reworded. |

None of round 3's fixes has been re-reviewed (three rounds was the limit). They were checked
only by re-running the scripts: every intended program passes (`node evidence.mjs`), and each
reported program now fails.

## 12. Still open

- **Owner decisions:** open questions 1–9 (§10), above all 6 (TAKINGS at 0.8 %), 8 (exhaustive
  decks at 3–6.5 M cycles per job) and 9 (per-value step allowances on the cards).
- **Not re-reviewed:** the round-3 changes above.
- **Limits of finite decks, accepted:** TAKINGS trees of unusual mixed shape with h ≥ 17; LENGTH
  cutoffs between 0.035 and 0.0367 of the largest entry; inputs of magnitude below 0.001
  (sampled, not exhaustive) in GROWTH, TEN TO THE K and ANGLE; ROOT outside [0.01, 100) (one
  value per decade). A routine keyed to an untested input there is hard-coding, as in the core.
- **Unverified until the engine supports them:** the new-syntax programs, `/` disabling,
  `ctx.keep` and `info.table`, the plot options, and the browser cost of the exhaustive decks
  (§6, "Status of the evidence").

