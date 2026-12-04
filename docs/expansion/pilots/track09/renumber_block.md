### 2.4 RENUMBER

- **Returned.** `rsolve(rowstart, col, val, b, x, p, …)`: x solves A·x = b. `p` is the numbering
  used: `p[r]` is the old index of the unknown numbered r. `p` must be a permutation of 0 … n−1,
  and the check verifies this.
- **Input family.** Connected weighted graph Laplacians (weights in [0.5, 3]) with the diagonal
  raised to at least 1.02 × the row's off-diagonal sum (and at least that sum + 0.2), n ≤ 400,
  numbered at random. So the family is inside ENVELOPE's 1 % dominance under any numbering, since
  renumbering permutes rows and columns together. Storage: ns = ⌈1.7 × profile under reverse
  Cuthill–McKee from a pseudo-peripheral start⌉. That reference ordering is computed by the
  author and not shown.
- **Acceptance.** Three separate parts. This answers feasibility review point 12: validity,
  quality and numerical correctness are separate, and only the last is a tolerance.
  1. **Validity.** `p` is a permutation; otherwise a structural failure, "p must list each
     unknown once".
  2. **Quality, as a rule.** profile(PAPᵀ) ≤ ns for the returned `p`; otherwise a structural
     failure, "your numbering needs 7,811 cells; w has 3,159". This check stops a program that
     solves with a good private numbering and returns another. It was piloted: such a program
     fails the five decks it can solve with that message (E3b).
  3. **Accuracy.** `scaledResidual` ≤ 10⁻², ENVELOPE's tolerance, for the same reason (rows of
     the factor up to 400 long).

  There is **no score on envelope size**, so the discrete measure never enters ERROR.
- **Library edges.** `envfactor` and `envsolve` from ENVELOPE (same track). Their card: symmetric
  with 1 % row dominance, both halves present, n ≤ 400, ns ≥ profile + n, any in-row order. The
  player's renumbered lists meet all of it. The Bureau stand-ins for the two routines charge
  1.3 × the intended cycles. (Whether a player's program still fits each cap when composed with
  the stand-ins, run in the engine at 6 digits, is not yet piloted: see Open questions.)
- **Memory (neutral, generous).** `w` (ns); `iw`, `jw` (int, n); `ia` (int, n + 1); `ja` (int,
  nz); `va` (nz); `ka`, `kb` (int, n); `u`, `v` (n); `p` (int, n, out).
- **Decks and evidence (E3b, engine, ns = ⌈1.7 × RCM profile⌉).** Envelope sizes (profiles):

  | deck | n | nz | RCM (reference) | ns | given | forward BFS from fewest neighbours | reversed, from fewest neighbours (v1) | reversed, from a far edge (intended) | intended uses |
  |---|---|---|---|---|---|---|---|---|---|
  | "a chain" | 12 | 34 | 23 | 40 | 48 | 23 | 23 | 23 | 58 % |
  | "the exchange again" | 40 | 118 | 79 | 135 | 514 | **782** | 79 | 79 | 59 % |
  | "survey net, n = 144" | 144 | 914 | 1,858 | 3,159 | 7,811 | 2,020 | 1,798 | 1,902 | 60 % |
  | "survey net, n = 200" | 200 | 1,282 | 2,270 | 3,859 | 14,564 | 2,502 | 2,291 | 2,291 | 59 % |
  | "feeders, n = 219" | 219 | 673 | 3,611 | 6,139 | 11,398 | **7,890** | 4,241 | 4,035 | 66 % |
  | "the centre leaf, n = 325" | 325 | 1,551 | 4,372 | 7,433 | 33,951 | **8,206** | **8,164** | 4,468 | 60 % |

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

  The failing controls need 1.1–5.8 × ns. The per-deck cycle cap is ⌈intended / 0.6⌉ and forces
  nothing.
- **Stress (E3c, float64 profiles only).** 200 random connected graphs up to n = 400: triangulated
  nets, grids with 1–3 leaves hung at random places, feeder trees and random geometric graphs, each
  numbered at random. The intended numbering never exceeded ns. Its worst use was 74 % (one
  feeder graph, n = 68); one graph of the 200 was above 70 %.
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
  - "the centre leaf", after v1: out of range (it needs 8,164 cells, has 7,433). Player's
    sentence: "Start from an unknown at the far edge, not merely one with few neighbours: go as far
    as you can, and from there as far again."
- **Kept failing solutions:** forward BFS (fails "the exchange again", "feeders" and "the centre
  leaf"), and v1 (fails "the centre leaf").

