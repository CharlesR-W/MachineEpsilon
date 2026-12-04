# Curriculum review of the first draft (Opus 5.5, 2026-12-04)

## (1) Verdict

The structure is right: a core plus tracks, light memos, a failing deck that teaches, and blind playtests. About half the tracks are real ladders: Subspaces, Rank, Small routines, One pass, Chance and Slopes up to job 3. The other half are lists with a theme. **Sealed matrices** is the clearest case: each job has its own idea and nothing carries from one to the next. **Amendments** duplicates One pass, and **The drum** has a vague middle.

Three problems run through the whole plan:

- **Rule 1 (no calls into another track) is already broken by the plan itself.** 16.8 reuses 15.3's solver, and 15.6 needs Track 8's span. Rayleigh–Ritz gets reinvented three times (8.2, 16.4, 19.4).
- **Rule 4 (two S jobs per track) is unmet.** Tracks 9, 10 and 15 have no S job; 16 and 17 have one each.
- **The single biggest gap is multigrid.** It fits the game's mechanism better than anything in the plan, because Chapter 6 already lets the player watch the error field smooth out.

I would keep the core almost as it is, make two small additions to Chapter 7, rebuild the track list (below), and build it in waves, not as one 75-job swarm.

## (2) Changes, most valuable first

1. **Add a track "Coarse and fine" (multigrid), after Chapter 6.** It needs a new view showing the true error u − u* as a field. The drift view shows rounding, which is a different thing.
   - SMOOTH: cut the rough part of the error tenfold in three sweeps. The player tunes the weight of damped Jacobi and sees that the smooth error barely moves.
   - COARSE CORRECTION: two grids, 12×12 and 6×6. Move the residual to the coarse grid, solve it there with own `gsolve`, and bring the correction back. The aha is that "smooth error is rough on a coarser grid", and the error-field view makes it visible.
   - THREE LEVELS: 12, 6, 3. The language has no recursion, so the player writes one routine per level. Budget at about 10 applies.
   - ★ HELPER: one V-cycle as the preconditioner inside own `conjugate`.
   - Red–black ordering can go here as the smoother, which takes the cheap part of Track 18.

2. **Dissolve Track 15 (Sealed matrices) and move its jobs where they form ladders.**
   - THREE PROBES and PROBES BY PATTERN go to Patterns, as sparse Jacobian estimation by colouring.
   - ONE EQUATION AT A TIME goes to Chance, paired with LUCKY ORDER. That fixes the existing rule-1 violation.
   - FEW ENTRIES (cross approximation) goes to Rank.
   - MANY SHIFTS goes to Subspaces, since it needs the span.
   - LOWEST NOTE goes to Resonance II.

3. **Merge Amendments into One pass and into a new "Equations II" track.** The owner explicitly listed Ax = b, and the plan has no Ax = b content beyond the core.
   - 13.4 STRENGTHEN is the same computation as 14.2 FIT LIVE: rotating a new row into R is a Cholesky update. Make One pass the ladder FIT LIVE (update) → WINDOWED FIT (drop the oldest row, which is a downdate; S: the obvious hyperbolic reversal loses digits).
   - Contract for WINDOWED FIT: judge the downdate by backward error. A downdate to a nearly singular matrix is ill-conditioned for every method, so a forward-error check would fail the good method too.
   - Equations II, after 2 and 4:
     - ONE CHANGE (Sherman–Morrison). S deck: A ill-conditioned while A + uvᵀ is fine. The fix is one step of own `refine` from Chapter 3.
     - SEVERAL CHANGES (Woodbury).
     - BORDER (Schur complement, S, as planned).
     - **NEITHER SIGN** (new): symmetric indefinite, starting with [[0,1],[1,0]]. LDLᵀ with 1×1 pivots divides by zero, and a row exchange breaks symmetry. The idea is to take a 2×2 block as the pivot. Very inventable, and it is the KKT workhorse of convex optimisation.
     - SADDLE (moved from Track 8).
     - **DOUBLING** (new, S): partial pivoting fails on a well-conditioned matrix (Wilkinson's growth example). I checked this in a scratch simulation: with κ ≈ 4, GEPP gave forward error 0.45 at 3 digits with n = 8, and 0.25–1.6 at 4 digits with n = 12–14. Plain integer entries stay exact, so the deck needs non-integer entries in the last column. The fix is to search the whole remaining block, or use own QR.
     - ★ TOO BIG TO WRITE: a determinant that overflows 10³⁰⁰, so work with a sum of logarithms (log-det, which Gaussian-process work in ML uses).
     - ★ TWO-LOOP: apply the inverse of a diagonal matrix plus k rank-2 updates in O(kn). This is limited-memory BFGS seen as linear algebra.

4. **Add a rung before each job whose idea would otherwise have to be handed over.**
   - **Slopes**, between EXACT SLOPE and ALL SLOPES, add ORDER OF PRODUCTS: compute cᵀM₁₀⋯M₁x within a budget. Right to left costs matrix–matrix products; left to right costs only vector–matrix products. A player with this game's background gets it in minutes, and reverse mode is then "the same thing where each M is one line's derivative". Without this rung, ALL SLOPES needs memo 3.
   - **Slopes**, after ALL SLOPES, add **ADJOINT**: the gradient of cᵀx, where Ax = b, with respect to all of b (and A), in one transposed solve using the same LU factors. This is the core link between linear algebra and ML, and it reuses `factor`.
   - **Resonance II**, before HOW MANY BELOW, add ABOVE ALL: "are all eigenvalues of T above x?" in O(n). The player knows from HALF that Cholesky fails exactly when the matrix is not positive definite. Bisection on that answer already gives the smallest eigenvalue, and counting negative pivots then generalises it. Sylvester's law of inertia is not something anyone invents cold.
   - **Patterns 9.7 PARTIAL FACTOR** leans on the idea of a preconditioner, which only 6.7 ★ teaches. Either make 6.7 non-★ in the core, or add a rung "solve with this supplied helper `approx(r, z)`" before "build the helper".
   - **Subspaces 8.2 BEST IN SPAN**: open with a deck of n = 3, k = 2, where the top eigenvector lies exactly in span(b, Ab). The best vector in a plane is a 2×2 eigenproblem, which the player solved in NO SHEAR.

5. **Promote two shared building blocks into the core (Chapter 7 has only two jobs) and relax rule 1.**
   - Move 11.1 SMALL STRETCHES (one-sided Jacobi SVD, with its excellent AᵀA S lesson) into Chapter 7 as 7.3.
   - Reshape RANK K, or add a 7.4, so that projecting onto a block of vectors (Rayleigh–Ritz) is a core export.
   - Then Rank, Chance, Subspaces, Resonance II and One pass all call core routines and stop reinventing them.
   - Otherwise allow calls into another track: the engine already issues Bureau stand-ins for unsolved jobs, so these calls do not add locks. The tangle the owner fears is about locks, and stand-ins avoid them.

6. **Make the stability lessons the plan already has actually force their point.**
   - 8.4 COPIES: make it non-★. Lanczos ghost copies are the most striking stability effect in the plan. The contract must require eigenvectors (residual plus orthogonality). With eigenvalues alone, removing duplicates passes. That is a sound method (Cullum–Willoughby), but then cleaning again is never forced.
   - Add to Subspaces CLAIMED AND TRUE: a CG stop test on the updated residual reports convergence that b − Ax never reaches. This gap between the recursively updated residual and the true one is real at 7 digits once the tolerance is near κ·10⁻⁷. Show it with a trace of the player's own estimate overlaid on the true value.
   - 8.7 SADDLE passes with 8.5's GMRES unless memory is restricted to three vectors. Restrict it, or move it to Equations II as planned in change 3.
   - 19.3 MASS AND STIFFNESS: the stated S lesson is muddled. A symmetric routine applied to M⁻¹K is wrong, not imprecise. Make the lesson "keep symmetry by splitting M", or drop the S.
   - 12.4 TWO ROOTS repeats 0.4 SMALL DIFFERENCE. Keep it only if it adds the second cancellation (b² ≈ 4ac in the discriminant, which needs `acc`).

7. **Add the stability intuitions missing from the whole course.**
   - **Ill-conditioned eigenvalues of nonsymmetric matrices.** Add a Resonance II job SENSITIVE: eigenvalues of a nearly defective matrix cannot be had to 6 digits by any method. The contract asks for each value and its condition number (1/|yᵀx|), or for the digits that can be trusted. Pair it with a view that perturbs the matrix randomly and plots the cloud of eigenvalues. ROOTS ★ then becomes Wilkinson's polynomial: the roots are ill-conditioned in the coefficients whatever the method.
   - **Non-normal transient growth** (‖Aᵏx‖ rises before it decays): a ★ in Coarse and fine or Resonance II, on the trace view.
   - **Stability against memory traffic.** Add a Drum job ONE SWEEP: modified Gram–Schmidt re-reads Q k times, while classical Gram–Schmidt done twice makes two sweeps and is orthogonal to working precision. This is why real GMRES codes use it, and it ties directly to core 4.3.
   - **Instability of the plain Newton iteration for matrix square roots** (★ in Rank, with the stable coupled iteration). Newton–Schulz orthogonalisation (X ← 1.5X − 0.5XXᵀX, using only + − ×) is a nice ★ link from NO DIVIDER to NEAREST ROTATION, and the Muon optimiser in ML uses it.
   - **Pivoting against sparsity.** Add a Patterns S job: partial pivoting wrecks the fill-reducing ordering. The fix is to accept a pivot within a stated factor of the column's largest entry (threshold pivoting). It shows why SPD matrices are pleasant: ordering and stability come apart.
   - **Incomplete-factor breakdown.** Add a deck to 9.7 on which IC(0) meets a negative pivot; the fix is a diagonal shift.

8. **Make sparse ordering a ladder that grows out of ARROW.** After RENUMBER, add SEPARATOR (non-★): a grid where the best banded numbering still fills. The idea is ARROW's own trick, "number the hub last", applied to a row of the grid that cuts it in two, and then to each half. That is nested dissection, and it is more inventable than minimum degree. Keep FEWEST NEW ENTRIES as the ★.

9. **Small routines: add the two ideas real libraries depend on.**
   - ANGLE (S): sin x for |x| ≤ 1000 at 4 digits. Reducing by a 4-digit π destroys every digit; the fix is to store π as two parts.
   - EVEN ERROR: the Taylor polynomial is excellent at 0 and poor at the ends of the interval. Find a degree-n polynomial with the smallest worst error on [−1, 1]. With a view that sweeps the input range, the player watches the error spread out evenly (Chebyshev economisation, minimax).
   - Move pairwise summation here as an accuracy lesson with no parallel cost model. Cut or ★ SLOW SERIES, which is not about linear algebra.

10. **Cut the optimisation from Slopes.** Replace 17.6 NEWTON, MATRIX NEVER BUILT (an optimisation job) with NEGATIVE CURVATURE: solve Hx = −g using only Hessian–vector products, where H is sometimes indefinite. CG then meets pᵀHp ≤ 0, and the player must detect it and stop. That is linear algebra the owner asked for in support of convex optimisation, not optimisation itself. Keep CURVED FIT ★ as Gauss–Newton by own QR, with damping presented as PENALTY from Rank.

11. **Fix ordering and wording bugs.**
    - Chance 16.3 TRACE, CLOSER (Hutch++) needs 16.4's range finder: put it after FLAT SPECTRUM.
    - 16.1's "n² budget" cannot be met literally: A(Bx) and Cx cost about 3n² multiplications. State it as O(n²) cycles with the number.
    - 10.2 and 9.2 share the title OTHER WAY and the same idea. Rename one and give it a different deck.
    - 10.5 ELIMINATE, ON THE DRUM has no stated idea. Make it right-looking against left-looking elimination, with the store view showing which column traffic dominates.

12. **Change the build plan to waves.**
    - Build 3–4 tracks.
    - The owner plays one track himself.
    - Revise the template, then build the rest.
    - Reason: an LLM blind playtester recognises Lanczos the moment it reads "three vectors", so its judgement of what is reachable will be systematically too optimistic. Ask it to log "recognised" separately from "the screen told me", and do not treat it as a stand-in for a human.

## (3) Per-track notes

**Subspaces (8).** The best ladder in the plan, and the S lessons are real at 7 digits. SPAN's "orthogonalise before applying A again" is reachable from power iteration's normalising step. THREE VECTORS is a lovely discovery, but `spy` cannot show it: H's off-tridiagonal entries are rounding-sized, not zero. It needs a log-magnitude heat map or a spy with a relative threshold. In ONE-WAY FLOW the aha is AQₖ = Qₖ₊₁H. It is reachable because those numbers are the player's own SPAN coefficients. It needs own `staircase`, which is 4.8 ★, so the Bureau stand-in matters here. The `trace` view as specified samples the check after each `apply`, but GMRES and Lanczos never build x until the end, so it would show nothing. Let the trace read a player-named scalar and overlay the true value when there is one. Add MANY SHIFTS and CLAIMED AND TRUE. A ★ worth considering: reading eigenvalue estimates off CG's own coefficients, which shows CG and Lanczos are the same process.

**Patterns (9).** Good spine: LISTS, scatter against gather, column triangle, envelope. RENUMBER is reachable with spy before and after. Add SEPARATOR, threshold pivoting (S), IC breakdown (S), and the probing jobs at the end. Frame RANKING (PageRank) as a citation index (Garfield, 1955), or use a Leontief input–output table, which is the canonical large sparse system of the 1950s. As written, the track has no S job.

**Coarse and fine (new).** See change 1. Its stability content is light, and that is fine: it teaches convergence by frequency, which ties into the next point. Rule 4 should be relaxed to "where the subject has one".

**Small routines (12).** Ideal early track and cheap to build. NO DIVIDER has a nice path that does not need breadcrumbs: geometric series, then the product form, then the doubling step. The decks can suggest it by scaling a into [0.5, 1] using decimal literals. LENGTH is correct against the engine: overflow above 10³⁰⁰ faults and underflow flushes. GROWTH reuses NO DIVIDER, which is good. Add ANGLE and EVEN ERROR. Note that each job's precision must equal its chapter's, so the matrix Newton iterations belong in Rank, not here.

**One pass (14).** SPREAD and FIT LIVE are excellent. WINDOW needs a deck with a single spike of 10⁶ that enters and later leaves. That makes the drift permanent and visible; slow drift from a random walk would not show. Then WINDOWED FIT (downdate). Repurpose FADING ★: covariance-form recursive least squares with a forgetting factor loses positive definiteness at 6 digits, while the triangle form does not. That is the square-root filtering story (Potter, 1963, Apollo), which suits the period. Replace MAIN DIRECTION's Oja rule, whose contract is fuzzy and depends on tuning, with Frequent Directions. It is deterministic, with a clean bound on ‖AᵀA − BᵀB‖, and calls the core SVD.

**Rank (11).** Strong. Without 11.1, which moves to core, it starts at DEPENDENT COLUMNS. Column pivoting is reachable by analogy with partial pivoting. Fold HOW MANY into DEPENDENT COLUMNS, since a threshold tied to δ is one deck, not a job. SHORTEST ANSWER is a short rung; merge it into BLUR. For BLUR, the view that matters is the Picard plot: log|uᵢᵀb| and σᵢ against i. The point where the coefficients flatten into noise is the whole intuition, so `plot` must take several series against an index. Have PENALTY also choose λ so that the residual matches the stated noise level. That is a 1-D root-find on filter factors, and it is what practitioners actually do. Add FEW ENTRIES (from 15), a ★ "nearest valid correlation table" (clip negative eigenvalues: projection onto the PSD cone, relevant to convex optimisation), and Newton–Schulz / NEAREST ROTATION.

**Chance (16).** Fits the fiction perfectly: RAND's *A Million Random Digits* (1955), ERNIE (1957). Present `draw` as the Bureau's random-digit tape.
- Order: AUDIT, TRACE, SKETCH, FLAT SPECTRUM (S, real), TRACE CLOSER, Kaczmarz pair, TOO MANY ROWS, FULL ACCURACY ★.
- TOO MANY ROWS: "random signs into buckets" will need memo 3. Its decks are good, because uniform sampling fails visibly on the five decisive rows.
- FULL ACCURACY needs an iterative least-squares solver the track never builds. Either supply it, or keep the job ★ and say so.
- Calibration risk: the numbers drawn depend on the player's sequence of calls, so a sound method can fail a deck by bad luck. Calibrate against hundreds of streams, not the intended solution's single stream, and state the failure probability on the card.
- Possible ★: a Nyström preconditioner for a PSD operator (ML and convex optimisation).

**Slopes (17).** STEP and BOTH SIDES with the plot of error against step size are first-rate: at 7 digits the best step is about 3·10⁻⁴·|x|, a clear V shape. Add ORDER OF PRODUCTS and ADJOINT. Make CURVATURE ALONG compare a finite difference of gradients with an exact product built from the player's own forward and reverse passes. Fiction: ballistics or orbit sensitivities, the adjoint method from 1950s–60s control theory. No ML vocabulary.

**Resonance II (19).** Add ABOVE ALL and SENSITIVE. The zero-pivot deck (replace the 0 by a tiny number) is a good S. SEVERAL AT ONCE overlaps FLAT SPECTRUM and 8.2; keep it only if its deck (two nearly equal eigenvalues) carries a distinct lesson: accept the invariant subspace, because the individual vectors are ill-determined. That is worth teaching, and the contract must check the subspace. NOT SYMMETRIC is reachable only after 5.8 ★, so say "after Chapter 5, including SPECTRUM, LARGER". LOWEST NOTE (from 15) fits here, but the player's core `conjugate` hard-codes its stopping tolerance. "How accurately to solve inside" therefore needs a fresh inner routine with a tolerance parameter. The same applies to 9.7 and to Slopes' inner CG.

**The drum (10).** Worth building, and the store view is essential, not decoration. Give the fiction the period's shape: fast core holds 4 blocks, and a block not in core is fetched from the drum for 20 cycles (as in Atlas, 1962). Promote MANY RIGHT-HAND SIDES to non-★ and reframe it as the arithmetic-intensity lesson: a matrix–vector product cannot be blocked to any gain, but eight right-hand sides at once can. That is the reason blocked algorithms exist. Add ONE SWEEP (CGS2 against MGS, S). PANELS' "accuracy unchanged" is reassurance, not an S lesson. Build it alongside the engine change.

**Many hands (18).** Defer, as planned. Pairwise summation goes to Small routines and red–black ordering to Coarse and fine. That covers most of the value without the parallel cost model. If it is ever built, frame it as a room of human computers (like the Mathematical Tables Project), which suits the fiction perfectly.

**Size.** The revised list has about 11 tracks and about 65–70 jobs: Subspaces, Patterns, Coarse and fine, Small routines, One pass, Rank, Chance, Slopes, Resonance II, Drum, Equations II. That size is fine as an end state but not as one wave. Build first:
1. Subspaces: highest payoff in stability lessons, follows directly from core 5 and 6.
2. Small routines: earliest entry point, cheap, and it tests the track and view platform.
3. Patterns: the owner's first-listed area, and spy is the view everyone expects.
4. Coarse and fine: the best fit to the existing field display.

Then Chance, Rank, Slopes, Equations II, One pass, Resonance II, with the Drum alongside the engine.

**Views, by intuition per unit of effort.**
- High value:
  - `trace` with the player's own estimate overlaid on the true value, last two runs overlaid.
  - `spy` with fill, plus a relative threshold.
  - **A new orthogonality map**: |QᵀQ − I| as a heat map. Paige's theorem becomes visible, since orthogonality is lost against exactly the converged vectors. Use it for 4.3, 8.4, 16.5 and ONE SWEEP.
  - **A new true-error field** for relaxation and multigrid.
  - **A new input sweep**: run the routine across an input range and plot the relative error. Essential for Small routines.
  - `plot` with several series (step size, Picard plot).
  - `store`.
  - **A new eigenvalue-perturbation cloud** for SENSITIVE.
- Decoration unless a deck depends on it: `spectrum` on SKETCH; spy "filling in" on THREE PROBES; any trace on a direct method.

**Fiction.** Most tracks sit well; see the framings above. Only the ML-flavoured material needs care, and ballistics, econometrics and telemetry cover all of it.

**Core.** Leave Chapters 0–6 alone apart from making 6.7 non-★ (or naming it as prerequisite), and add the SVD and the projection-onto-a-block job to Chapter 7. A full redesign would cost a lot for little gain: the core plays well, and playtest 2's complaints are about the UI, not the curriculum.

## (4) Open questions for the owner

1. Strictly no calls into another track, or calls allowed with Bureau stand-ins? (I recommend promoting shared routines to the core.)
2. Are the two small Chapter 7 additions acceptable (SVD, projection onto a block), and making 6.7 PRECONDITION non-★?
3. Approve the new tracks (Coarse and fine, Equations II), dissolving Sealed matrices, and folding Amendments into One pass and Equations II?
4. Mixed-precision refinement (factor on the 3-digit Mark I, refine on Mark IV) is very current and suits this machine perfectly. It needs the engine to support a precision per routine; library routines currently run at the calling job's precision. Worth the engine work?
5. Rule 4: relax it to "S jobs where the subject has them"?
6. Randomised jobs: accept a stated small chance of an unlucky failure, or have the checker re-run with several streams?
7. Will you play the first track yourself before the remaining tracks are written?
8. What size do you want: how many evenings per track, and an overall cap on the number of jobs?
9. Strict 1958 framing for the ML-adjacent jobs (ballistics, telemetry), or is a little anachronism fine?

I made no changes to the repository. The only scratch file is the growth-factor simulation, /tmp/claude-1000/-home-crw-Programming-MachineEpsilon/54e72898-5aff-4914-a1f6-08786ab77813/scratchpad/wilk.py.