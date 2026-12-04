# Feasibility review of the first draft (Codex, high effort, 2026-12-04)

Line references are to the first draft of docs/EXPANSION.md, since rewritten.

**Recommendation: revise the contracts and prove a small vertical slice before starting the swarm.** The subject coverage is strong, but several binding sketches are currently impossible, unenforceable, or incompatible with accepted core routines.

I made no repository changes. Findings below distinguish actual engine results, mathematical counterexamples, and risks that still need calibration. References are to the current draft.

1. **The expansion assumes library guarantees that the core explicitly does not provide.**

   Plan: “own `spectrum`,” “own conjugate-direction routine,” “own 2.3 HALF storage,” while “No job of chapters 0–7 changes.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:149)

   Existing contracts are narrower:
   - `spectrum`: $n\le6$, eigenvalues only, destructive input, relatively loose norm-scaled accuracy.
   - `mirror`: $n\le10$; `staircase`: $n\le12$.
   - `bandsolve`: strictly row-dominant **tridiagonal** systems, not arbitrary banded blocks.
   - `conjugate`: a plate-specific family, additional dimension `m`, and a fixed stopping threshold.
   - HALF permits arbitrary internal factor storage. Its accepted “pivots kept apart” alternative uses a different representation from Cholesky.

   A read-only `runJob` probe calling `conjugate` on a generic three-dimensional identity operator failed with:

   ```text
   dimension m of conjugate could not be determined from its arguments or the deck
   ```

   Adding `m` removes that particular fault, not the contractual incompatibility. In particular, LOWEST NOTE cannot experiment with inner tolerance through the existing signature.

   **Fix:** audit every proposed library edge before implementation. Introduce suitable track-local interfaces or explicitly extend and retest core contracts. Never inspect an opaque factor produced by an accepted earlier solution.

2. **NO DIVIDER cannot enforce its central restriction.**

   Plan: “1/a with `/` disabled.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:232)

   `disabled` currently controls built-in functions, not arithmetic operators. I ran an in-memory four-digit job with `disabled: ['/']`, input `a=2`, and these sources using `node --input-type=module` and `runJob`:

   ```text
   source: x = 1.0 / a           passed: true, cycles: 4, errors: []
   source: x = 1.0; x /= a      passed: true, cycles: 4, errors: []
   ```

   Here the semicolon denotes a newline in the source.

   **Fix:** add operator restrictions to the engine work, covering `/`, `/=`, vectors, accumulator statements, library calls, and immediate execution. Otherwise replace this job.

3. **DEPENDENT COLUMNS can demand an answer that does not exist.**

   Plan: residual “within 1% of the best possible” and bounded $\|x\|$, obtained by truncating nearly dependent directions. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:213)

   For
   $$
   A=\begin{bmatrix}1&1\\0&0.001\end{bmatrix},\qquad b=\begin{bmatrix}0\\1\end{bmatrix},
   $$
   the optimal residual is zero, attained uniquely by $x=(-1000,1000)$. Any smaller norm bound makes the two requirements incompatible. Truncation changes the optimization problem; it does not preserve the unrestricted optimum.

   **Fix:** compare against the optimum **under the norm constraint**, use a noise-based discrepancy allowance, or state and construct a family where both requirements are jointly feasible. Include zero-optimum cases in the checker tests.

4. **HOW MANY asks for information that bounded entrywise noise does not identify.**

   Plan: “the number of independent columns given that every entry carries errors up to δ.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:217)

   An observed scalar zero is compatible with a true zero or a true nonzero of magnitude at most $\delta$: the latent ranks differ. Larger examples inherit the same ambiguity. A threshold defines a *numerical rank*; it does not recover an otherwise unidentified true rank.

   **Fix:** define numerical rank explicitly, including the norm and threshold. If a unique answer is required, impose a gap around that threshold. Explain how entrywise uncertainty bounds the relevant matrix perturbation.

5. **FEW ENTRIES has an information-theoretically insufficient input promise.**

   Plan: recover a nearly rank-three $40\times40$ matrix from roughly 240 entries. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:281)

   Rank alone is insufficient. Start with fixed unit entries at $(1,1)$ and $(2,2)$. After 240 adaptive queries, some position $(i,j)$ with $i,j\ge3$ remains unread. Adding either $+1$ or $-1$ there produces two rank-three matrices with identical query transcripts. No reconstruction can be accurate for both. Choosing the largest entry of the current residual row also fails if that row misses the hidden component.

   **Fix:** specify a visibility/incoherence or successful-pivot condition, use multiple starting rows and an independently budgeted validation mechanism, and allow detectable failure. Calibrate the full query cost, including pivot discovery.

6. **The trace-estimation accuracy promise needs a substantially narrower operator family.**

   Plan: “trace … within 10% from 30 applies.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:295)

   Even PSD does not suffice for reliable success. For the $200\times200$ all-ones matrix, a sign probe gives $(\sum_i z_i)^2$; the true trace is 200.

   I ran `node --input-type=module`, using `makeRng('trace'+seed)`, 1,000 seeds and 30 independent sign probes per seed:

   ```text
   within 5%: 133 / 1000
   within 10%: 277 / 1000
   median relative error: 0.18266666666666664
   ```

   The 5% figure matters because intended solutions must achieve ERROR ≤ 0.5. Indefinite or zero-trace operators make relative error still more problematic.

   **Fix:** state a positive-trace family with controlled estimator variance, or increase the budget. Treat four successful fixed seeds as regression tests, not evidence of general reliability; validate additional held-out seeds during authoring.

7. **SKETCH’s ten-probe accuracy target is not supported by the stated rank assumption.**

   Plan: rank-five approximation within 10% of optimal using about ten forward and ten transposed applies. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:299)

   A read-only numerical probe used 100 seeds, ten Gaussian probes, an orthonormal sampled range, and the optimal rank-five truncation inside that range. For a diagonal operator with five singular values of 10 and 115 of 1, Frobenius-error ratios were:

   ```text
   best 1.185; median 1.301; worst 1.559
   within 1.10: 0 / 100
   ```

   This already fails in double precision. Conversely, for an exactly flat spectrum every five-dimensional subspace is optimal: that case cannot force repeated passes. Under a Frobenius-relative contract, even zero output for the identity has ratio $\sqrt{120/115}\approx1.0215$, unless actual rank is separately required.

   **Fix:** specify the norm, spectrum, output rank/factor checks, oversampling and pass count. For FLAT SPECTRUM, distinguish a small gap near rank five from a large dynamic range that destroys weaker directions during unorthogonalized powers.

8. **The views interface cannot yet provide the feedback on which the teaching rules depend.**

   Plan: `trace` samples `checkNow` after calls such as `apply`. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:108)

   An operator call often processes a search direction or basis vector, not the current solution. GMRES may not have formed its current iterate; scalar outputs may still be local; a custom driver’s result is unavailable until completion. Thus `checkNow` can be stale, undefined, or measure the wrong stage. A valid alternative algorithm may not call the named routine at all.

   Verification also runs with ordinary tracing disabled and currently exposes no suitable retained call-event stream.

   **Fix:** define engine-owned sampling events and a separate diagnostic interface with access to the appropriate iterate/state. Specify behavior during incomplete outputs, faults and alternative methods. Do this before freezing chapter declarations.

9. **Several other view declarations cannot show what their jobs promise.**

   Plan: `spy`, `spectrum`, and `plot` schemas. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:107)

   Concrete mismatches:
   - Literal nonzero tests do not show “tridiagonal up to rounding.” A seven-digit Arnoldi probe produced nonzero values in 14 of 15 theoretically zero upper positions.
   - Comparing $PAP^\top$ with the original coordinates calls moved edges “fill,” even before elimination.
   - CSR lacks values in its declaration, so structural and numerical zeros are conflated.
   - Coincident spectrum dots hide the duplicate eigenvalues COPIES is meant to expose.
   - TRACE wants a running estimate, whereas `trace` plots acceptance error.
   - STEP returns a derivative; it does not naturally maintain `h` and `err` vectors, and cannot compute true error without the hidden derivative.

   **Fix:** distinguish structural patterns, numerical magnitude thresholds, reordered baselines, estimates and errors. Let diagnostics collect samples outside player memory. Specify multiplicity rendering, zero/log behavior, active sample counts, and which hidden information views may reveal.

10. **The random-draw helper needs a per-run state contract that the proposed API lacks.**

    Plan: `drawNative(...)`, seeded by deck name and job ID, with repeatable call sequences. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:117)

    Native IO exposes `test`, but no run identity or native state store; the same deck object is reused across runs. A probe caching its RNG on `io.test` produced:

    ```text
    identical single-draw runs: 0.8701, 0.7489, 0.7241
    ```

    Reseeding every native invocation instead repeats the first draw forever. External mutable state also escapes immediate-line rollback.

    **Fix:** provide explicit per-run initialization/state, job identity, and snapshot/reset semantics—or an explicit counter-based interface. Test repeat Verify, rerun, interleaved runs, and failed immediate execution.

11. **Exact access quotas conflict with the existing calibration-margin rule.**

    Plan: three probes, approximately 240 entry queries, and budgets measured through native costs. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:274)

    A three-call solution costing at least $3c$ needs a cycle cap of at least $3c/0.7\approx4.286c$ under JOB-AUTHORING. That cap cannot itself enforce three calls. Rank-three rectangular cross reconstruction already has $3(40+40-3)=231$ degrees of freedom, leaving little room under 240 queries.

    **Fix:** distinguish hard access quotas from ordinary TIME budgets. Count forward, transpose, row and entry calls per run, and explicitly exempt exact access quotas from the 70% timing-headroom rule.

12. **The sparse-ordering score directly contradicts the required ERROR margin.**

    Plan: ERROR = envelope/allowed; fill budget = $1.3\times$ greedy least-degree. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:179)

    With this normalization, matching greedy gives:

    ```text
    1 / 1.3 = 0.7692307692307692
    required intended ERROR <= 0.5
    ```

    The required ARROW example also admits zero fill, making a multiplicative fill allowance zero. Moreover, “minimising fill” overstates a contract that merely beats a heuristic-relative bound.

    **Fix:** define permutation validity, symbolic fill/profile quality, and numerical correctness separately. Specify exact zero-fill handling and an appropriate margin policy for discrete optimization measures.

13. **SPD alone does not make the proposed incomplete factorization safe.**

    Plan: PARTIAL FACTOR uses a factorization retaining only the original nonzeros. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:185)

    I ran ordinary IC(0) in the actual six-digit engine on:

    ```text
    A = [[4.7, 4,   1,  -1],
         [4,   4.7, 0,  -3],
         [1,   0,   4.7, 2],
         [-1, -3,   2,   4.7]]
    ```

    Command: `node --input-type=module`, an in-memory `runJob` performing retained-pattern Cholesky.

    ```text
    minimum eigenvalue: 0.13976154051528938
    fault: square root of a negative number: sqrt(-0.167830)
    ```

    This is genuine incomplete-factor breakdown, not merely rounding damage.

    **Fix:** choose a family supporting the intended factorization, or teach a shift/modified factorization. Require the preconditioner used by ordinary PCG to be fixed and SPD, and budget its triangular applications.

14. **The sparse transpose budget does not force scatter when integer searches are free.**

    Plan: OTHER WAY requires transpose multiplication “within nnz multiplications.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:170)

    I ran two actual order-code implementations on a 60-row tridiagonal CSR matrix. The gather implementation scans all lists for each output column and performs multiplication only when the integer column index matches.

    Command: `node --input-type=module` with `runJob`; output:

    ```text
    nnz = 178
    scatter: passed, cycles 356, steps 599
    gather:  passed, cycles 356, steps 28980
    ```

    Both use exactly `nnz` multiplications. The default five-million-step cap admits both.

    **Fix:** either accept this alternative and teach its cost later, or add a stated, calibrated access/step bound. COLUMN TRIANGLE already recognizes this issue; apply that reasoning consistently.

15. **The cache chapter has not established that tiling beats its controls by enough to force anything.**

    Plan: TILES at $n=48$, where “no loop order fits the store.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:198)

    I simulated the stated four-line, eight-word, 20-cycle-miss model using a small inline `node` LRU simulator. These are **model predictions**, not results from an implemented cache engine:

    | Program | Misses | Cycles |
    |---|---:|---:|
    | Untiled `ikj` | 27,936 | 779,904 |
    | Conventional $8\times8$ tiles | 17,280 | 566,784 |
    | Eight named scalar accumulators | 15,840 | 537,984 |

    At the required 70% headroom, the tiled implementation needs a cap of at least 809,692 cycles, so the untiled control passes. Free, unlimited local scalars also make register blocking a powerful alternative.

    **Fix:** pilot the actual implementation against loop permutations, hoisting, register blocking and square tiles. Accept sound alternatives, and only claim a forced locality lesson after obtaining the required separation. Both `ikj` and `kij`, incidentally, have row-wise inner accesses.

16. **The memory cost model needs execution semantics, not just a cache description.**

    Plan: every read/write touches an LRU line; scalars are free; existing counts unchanged. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:128)

    Unspecified decisions affect scores:
    - physical offsets across separate buffers and masked matrices;
    - slice aliases and overlapping vector assignments;
    - element evaluation order and temporary vectors;
    - native accesses versus hidden operator storage;
    - whether driver loads warm the cache;
    - immediate-line cache changes and rollback;
    - whether inspection/checking touches the cache.

    Existing UI access traces are tracing-dependent and cannot serve as the accounting mechanism.

    **Fix:** define these cases in the engine API and instrument actual VM reads/writes independently of rendering. Test traced/untraced execution, aliases, native calls, rollback, and exact old-job cycle preservation.

17. **PANELS promises an accuracy invariance that is false.**

    Plan: “drift view unchanged: reordering work did not cost accuracy.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:202)

    Using actual `fp` operations at four digits:

    ```text
    node --input-type=module
    sequential: (10000 - 0.3) - 0.3 = 10000
    grouped:     10000 - (0.3 + 0.3) = 9999
    ```

    Both shadows are approximately 9999.4. Grouping therefore changes both stored values and drift. Different rounded updates can also alter pivot choices.

    **Fix:** check reconstruction/backward error and calibrated stability across implementations. Teach that locality transformations change rounding order; do not promise identical drift.

18. **SMALL STRETCHES does not check everything its exported routine promises.**

    Plan: ask for singular values, then export “values and both sets of vectors.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:208)

    A values-only checker allows correct singular values with garbage vectors, breaking SHORTEST ANSWER and PENALTY. Four-digit relative accuracy for $\sigma_{\min}\approx10^{-4}$ is also demanding at seven-digit working precision. A tested straightforward one-sided Jacobi implementation exceeded $5\times10^{-4}$ relative error on 16 of 100 rounded, randomly oriented examples.

    **Fix:** require reconstruction, orthogonality, nonnegative values, and consistent value/vector pairing. Define repeated/zero singular-value behavior and calibrate relative accuracy against rounded inputs. Include orientations where forming $A^\top A$ actually fails; diagonal examples with these singular values do not demonstrate that failure.

19. **The existing reference helpers are insufficient for the new rank and nonsymmetric contracts.**

    Plan: “singular values exist in ch04”; other references added “as needed.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:124)

    The existing singular-value helper forms $A^\top A$. My command importing it and evaluating the rank-one matrix with rows `[3,5,7]`, `[6,10,14]`, `[9,15,21]` returned:

    ```text
    [34.08812109811862, 5.7143580359099324e-8, 0]
    ```

    The middle singular value should be zero. Also, `ref.symEig` explicitly takes the symmetric part; it cannot check nonsymmetric eigenproblems.

    **Fix:** establish and test suitable SVD/rank and nonsymmetric references before chapter authors calibrate against them. Independently verify checker conditioning, rank boundaries, and rounded-input semantics.

20. **BLUR confuses numerical stability with recoverability from noise.**

    Plan: recover a noisy blurred signal by discarding stretches “below the noise.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:221)

    A noise bound alone does not determine the underlying signal. Weak-direction changes in the signal can be hidden by equally admissible noise. Singular values and observation-noise amplitudes also have different units unless the signal scale is fixed.

    **Fix:** state an admissible signal model or regularization objective and a discrepancy criterion. If scoring recovery against a synthetic truth, disclose the relevant prior/family. Distinguish regularization bias from roundoff: solving a different exact problem is not the “mathematically equal methods” comparison required by §3.4.

21. **The Krylov jobs need breakdown, starting-vector and target conventions.**

    Plan: SPAN returns $k$ orthonormal columns; BEST IN SPAN and LOWEST NOTE target extreme eigenvalues with limited applies. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:144)

    For $A=I$, the Krylov space has dimension one: a second orthonormal column in the required space does not exist. More generally, an initial vector can miss the target eigenspace. With fewer than $n$ oracle queries, an unobserved orthogonal direction can conceal an arbitrarily larger eigenvalue—or, for SPD matrices, a much smaller positive one.

    **Fix:** define happy breakdown and returned rank, starting overlap, spectral family, and algebraic versus magnitude targets. Calibrate the reference subspace computation itself; a float64 powers table can also become ill-conditioned. Ensure BEST IN SPAN actually exposes the projection that THREE VECTORS subsequently asks the player to notice.

22. **COPIES requires storage and multiplicity rules absent from its sketch.**

    Plan: a “long three-vector run,” repaired by full or selective reorthogonalization. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:156)

    Reorthogonalization needs stored or recomputable directions beyond the three-vector recurrence. Merely deleting repeated approximate eigenvalues may satisfy a values-only contract on simple, separated spectra. Conversely, repeated *true* eigenvalues must not be mistaken for ghosts, and a single starting vector cannot recover their full eigenspace.

    **Fix:** state the new storage/recomputation allowance and whether the target spectrum is simple. Check eigenvectors or independent invariant directions if that is the lesson. Say orthogonality loss is associated with convergence, rather than occurring “exactly when” an eigenvalue converges.

23. **Restarting GMRES is not a generally successful repair for the storage limit.**

    Plan: SHORT MEMORY is “the same with room for six basis vectors: restart.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:163)

    For the cyclic shift $Ae_i=e_{i+1}$, with $b=e_1$, restarted GMRES with restart length $m<n$ can make no progress: $b$ is orthogonal to $A\mathcal K_m$. Unrestarted GMRES solves in $n$ steps. Thus the preceding job’s admissible family cannot automatically carry over.

    **Fix:** calibrate a family on which restart genuinely converges within budget and show multiple cycles. Count all live vectors, residual/output storage and small least-squares workspace. For SADDLE, specify consistent/nonsingular systems and whether full GMRES is also a permitted solution.

24. **The update track omits the cases where its intended shortcut is unstable.**

    Plan: Sherman–Morrison/Woodbury, BORDER, and downdating. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:246)

    Sherman–Morrison can lose the answer through cancellation even when its scalar denominator is not small. A six-digit scalar probe with $A=b=v=1$, $u=10^6$ gave zero from the correction formula versus approximately $9.99999\times10^{-7}$.

    BORDER deliberately gives an ill-conditioned leading block inside a well-conditioned whole, but supplies no stable budget-feasible escape. WEAKEN also needs $A-vv^\top\succ0$ and a clear policy at the boundary.

    **Fix:** add denominator/cancellation controls, residual checks and an allowed repair; permit reordered/block pivots for BORDER. Define downdate validity and a condition-aware acceptance metric. A good downdate cancellation deck does exist: at six digits, factoring $(L-v)(L+v)$ instead of subtracting $L^2-v^2$ markedly improves the scalar case.

25. **The remaining eigenvalue sketches contain distinct mathematical traps.**

    Plan: MASS AND STIFFNESS, NOT SYMMETRIC, THE K-TH, SEVERAL AT ONCE. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:331)

    These need separate corrections:

    - **MASS AND STIFFNESS:** applying a symmetric eigensolver to $M^{-1}K$ is mathematically invalid, not merely less accurate. For $K=[[2,1],[1,2]]$, $M=\operatorname{diag}(100,1)$, my `ref.symEig` probe returned `[-0.1013618, 2.1213618]`; the actual generalized eigenvalues are `[0.0149623, 2.0050377]`.
    - **NOT SYMMETRIC:** unshifted QR cycles on `[[0,2],[1,0]]`, alternating the off-diagonal entries despite real eigenvalues $\pm\sqrt2$. Add shifts/deflation or restrict the family.
    - **Sturm counts/bisection:** distinguish an internal zero pivot from equality at an eigenvalue; define strict versus non-strict counts, multiplicities, endpoint conventions and termination when adjacent machine numbers cannot be bisected.
    - **SEVERAL AT ONCE:** require separation from the fourth eigenvalue and starting-subspace overlap. Check invariant subspaces around clusters rather than matching individual reference vectors.

    **Fix:** put these conventions into the contracts and retain the counterexamples as tests. “Full precision” must be numerical, especially for eigenvalues near zero.

26. **NEAREST ROTATION asks for a different object from the one its methods compute.**

    Plan: “the orthogonal matrix closest to A,” using polar iteration or SVD. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:228)

    For $A=\operatorname{diag}(1,-1)$, the nearest orthogonal matrix is $A$ itself, with determinant $-1$: a reflection, not a rotation. Inverse-transpose iteration also requires square, nonsingular input.

    **Fix:** choose $O(n)$ or $SO(n)$ explicitly, state the distance norm and admissible shapes/ranks, and handle nonunique minimizers. Rename the job if reflections are allowed.

27. **AUDIT needs both an arithmetic model and a probabilistic contract.**

    Plan: yes/no matrix-product verification within an $n^2$ budget. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:292)

    A probe of full cubic verification at $n=30$ produced:

    ```text
    integer arrays: 0 cycles, 57,663 steps
    real arrays:    54,900 cycles, 57,663 steps
    ```

    Integer inputs therefore defeat the intended TIME argument. For arbitrary real inputs, exact equality of independently rounded products is not a sound test either. Fixed deterministic draws make a repeatable puzzle, but not a universal randomized guarantee.

    **Fix:** use real-typed, exactly representable integer-valued data with proven intermediate bounds, or define a numerical discrepancy test. State tolerated error/probability, repetitions and access costs; include full multiplication and deterministic probes as controls.

28. **The sketch-and-refine least-squares jobs need a more complete cost and accuracy specification.**

    Plan: fivefold saving through a few hundred random buckets, then “the same to 6 digits.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:304)

    The sketch must read and accumulate all rows, generate bucket indices/signs, and solve the reduced problem. The proposed `draw` returns reals, while array indices must be integers; conversion is possible but its implementation and cost are unspecified. Five decisive rows also collide with probability about 4.9% in 200 uniform buckets.

    “Six digits” of residual excess does not imply six digits in the solution. For $A=[1;1]$, $b=[0;2]$, $x=1.001$ has residual ratio $\sqrt{1+10^{-6}}\approx1.0000005$ despite only three-digit solution accuracy.

    **Fix:** provide the discrete random interface, measure complete costs against optimized full QR and normal equations, and define solution/optimality accuracy separately from residual quality.

29. **The streaming jobs need explicit persistent state, per-prefix checks and accuracy limits.**

    Plan: one item per driver call; WINDOW drifts “without bound”; MAIN DIRECTION uses a few vectors. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:259)

    Routine locals do not persist between calls, so all state must be passed in memory. A sliding window requires retained readings or a driver that supplies departing values. Checking only the final result can miss wrong intermediate windows.

    The opening cancellation lesson works: six-digit arithmetic on 50 alternating pairs `999,1001` gave raw-moment variance `0`, centered-update variance `1`. But ordering 2,500 copies of each in blocks gave `-2` and `1.20832`; the centered update is not immune to long-stream rounding.

    **Fix:** specify stream length/order, persistent storage, departures and prefix scoring. Allow shifted-origin, compensated or periodically rebuilt alternatives. For MAIN DIRECTION, define centered covariance versus uncentered second moment, sample versus population target, eigengap and sign-invariant error.

30. **The derivative ladder overclaims precision and what the budget proves.**

    Plan: symmetric differences to five digits, AD to “full precision, which no difference reaches,” reverse mode within five evaluations. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:314)

    Five-digit central differences are not a uniform consequence of seven-digit arithmetic; truncation, cancellation, function scale and curvature determine the attainable error. Differences can be exact for some linear/quadratic examples. A visible fixed twelve-line expression also allows direct symbolic differentiation; the contract cannot uniquely force dual numbers or reverse accumulation.

    **Fix:** state actual error tolerances and calibrated function families. Define the target as the derivative of the real-arithmetic expression on rounded inputs, not the derivative of its rounded staircase implementation. Accept symbolic and higher-order difference alternatives when they meet the contract, and provide useful failure diagnostics rather than asserting uniqueness.

31. **Finite-difference HVPs do not automatically satisfy CG’s operator assumptions.**

    Plan: NEWTON uses conjugate directions on CURVATURE ALONG’s differenced gradient products. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:324)

    The map $v\mapsto[g(x+hv)-g(x)]/h$ is generally neither exactly linear nor symmetric at finite $h$. Smooth convexity alone gives a positive-*semidefinite* Hessian, possibly singular, and does not justify unrestricted Newton steps or a twentyfold call advantage.

    The final two jobs also explicitly teach optimization/damping despite the owner’s “not optimisation itself” boundary.

    **Fix:** use a suitably strongly convex calibrated family, damping or an explicit SPD operator contract, and a stopping rule accounting for inexact products. Prefer a Hessian-system/linearized-fit task, with the driver handling the outer optimization step, unless the scope is deliberately expanded.

32. **Several small-routine sketches still lack the family needed to make their promise meaningful.**

    Plan: first guesses, “full relative accuracy,” and four digits from twelve terms. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:231)

    Reciprocal/root iterations need input bounds and initialization. TWO ROOTS needs treatment of zero roots, degenerate coefficients, discriminant cancellation and overflow. Near-root polynomial accuracy cannot generally be promised relative to a result arbitrarily close to zero. Twelve terms do not determine the tail of an unspecified alternating series; a single fixed sum instead invites hardcoding.

    **Fix:** state parameterized families, scaling, domain exclusions and mixed absolute/relative error rules. Preserve the viable lessons: four-digit Newton square-root iteration genuinely can oscillate in its last digit, and LENGTH’s $10^{\pm200}$ examples really do overflow/underflow when squared.

33. **The proposed parallel model mixes arithmetic semantics with cost fiction.**

    Plan: logarithmic `dot` cost and pairwise sums “also more accurate.” [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:134)

    Existing `dot` accumulates left to right. Charging logarithmic depth while retaining that recurrence misrepresents parallel execution; changing to a reduction tree changes numerical results. Either version may trivialize the first summation job through `dot(v,ones)`.

    Actual four-digit `fp` results:

    ```text
    input: [100000, 1, -100000, 1]
    sequential sum: 1
    adjacent-pair tree: 0
    exact sum: 2
    ```

    Pairwise summation has useful error bounds, not pointwise superiority.

    **Fix:** keep this deferred. Specify work versus depth, reduction order, vector snapshot semantics and permitted built-ins before designing the jobs.

34. **Several “ladders” are topic lists, and some earlier jobs remove the need for the intended next idea.**

    Plan: every nonoptional job’s failure motivates the next. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:32)

    Examples:
    - Full SVD first already solves truncation, numerical rank, minimum norm and regularization; nothing presently forces pivoted QR afterward.
    - Sealed matrices switches among matvec, row and entry access without a reusable handoff.
    - Amendments switches from general low-rank solves to SPD factor updates.
    - Resonance II switches from Sturm counts to generalized, block and nonsymmetric eigenproblems.

    **Fix:** permit explicitly labeled short branches. Within each branch, name the exported interface and retain a runnable previous solution that fails the next contract. Reorder rank/noise concepts before methods that solve all later tasks.

35. **The prerequisites and stability quota contradict the track sketches.**

    Plan: independent tracks, chapter-level `after`, and at least two genuine **S** jobs per track. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:76)

    Patterns and The drum have no marked S jobs; Sealed matrices, Chance and Slopes have only one each. Some marked cases compare different mathematical problems or misuse an algorithm, rather than equivalent computations with different rounding behavior.

    LUCKY ORDER depends conceptually on Sealed matrices’ row-action solver, despite the cross-track prohibition. LOWEST NOTE needs inverse-iteration background from Chapter 5. Track 19 needs additional factorization/orthogonality prerequisites. Tracks 9 and 14 already need different entry points for later jobs.

    **Fix:** replace the universal quota with explicit stability objectives, or add genuine contrasts. Add per-job suggested prerequisites where needed, and reintroduce cross-track concepts locally. Test library edges for core/earlier-same-track ownership, not merely name existence.

36. **The largest missing lesson is how to recognize when an apparently good answer is not trustworthy.**

    Plan: stability is the central goal, but weak RESIDUE and SURVEY are deferred. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:352)

    Many new methods depend on distinctions the plan does not reinforce: residual versus forward error, recursive versus recomputed residual, backward stability versus conditioning, and numerical rank versus statistical regularization. The existing `acc` feature also offers important alternative controls that several sketches omit.

    **Fix:** strengthen a small diagnostic bridge before adding advanced breadth: an ill-conditioned small-residual solve, residual replacement/refinement, and an explicit regularization-versus-roundoff contrast. Consider least-squares Krylov methods as a useful alternative to another eigenvalue extension; they connect matrix-free access to the normal-equations stability lesson. These additions matter more than another isolated algorithm.

37. **The board change does not make navigation track-aware.**

    Plan: group Core/Tracks and display suggested entry points. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:93)

    `progress.js` still chooses Next globally and Continue from the first unfinished required job. A player entering a chosen track can be sent into another track or back to unfinished core content. A single chapter-level `after` also cannot express the later prerequisites already present in the table.

    **Fix:** assign navigation changes explicitly: continue the selected track, offer a chooser at its end, and preserve all-open access. Normalize optional core `track` fields before testing them—the example permits omission, whereas §4.1 says `track` is a string.

38. **The swarm begins before its shared interfaces and teaching feedback exist.**

    Plan: UI/views and chapter production run in parallel; engine agent also builds Track 10. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:358)

    Chapters can pass tests and screenshots in isolated worktrees without the views their lessons require. RNG lifecycle, diagnostic events, access quotas, operator restrictions and reference solvers also cross the current ownership boundaries.

    The current checkout adds a practical problem:

    ```text
    git branch --show-current → master
    git status --short        → ?? docs/EXPANSION.md
    ```

    New worktrees from committed master will not contain this untracked brief.

    **Fix:** commit the reviewed brief and contracts in Wave 0. Land separate engine/reference foundations and one diagnostic-heavy plus one cache pilot before fan-out. Branch from that known commit. Reserve global identifiers, assign shared-file ownership, merge platform foundations first, and require integration rechecks afterward. Resolve remaining material review findings even if that takes more than three rounds.

39. **The blind playtest cannot substantiate “no memo needed” as currently designed.**

    Plan: a fresh agent sees cards/decks/engine but not solutions or memos. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:82)

    Cards, solutions and hints are colocated in chapter modules; ordinary source inspection leaks them. A model already familiar with Arnoldi, QR and AD can also reconstruct textbook methods without demonstrating that the intended audience could discover them from the failure.

    **Fix:** provide a deliberately restricted playtest surface and record attempts and hint use. Treat it as a leakage/usability audit. Follow it with a human pilot of representative ladders, as DESIGN §7.11 already recommends. Allow a derivation memo when the observation underdetermines the next idea.

40. **The verification, save and runtime work is larger than the plan assigns.**

    Plan: existing suite/UI checks after each merge; overlays of the last two verified runs; 915×400 support. [Plan](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:95)

    Existing layout tests include 900×420, not 915×400. They do not validate the new views. `memory-hierarchy` remains reserved with tests asserting that status. Saved verification records currently retain summary fields, not trace histories. Reopened jobs automatically reverify, which could accidentally overwrite an intended comparison history.

    Runtime also needs measurement: if `costPerEntry` means one cycle per dense matrix entry, TRACE’s four decks alone cost $4\cdot30\cdot200^2=4.8$ million cycles, exceeding the authoring guideline before vector work. Diagnostics can add expensive host-side checks invisible to TIME.

    **Fix:** assign integration tests for every view, exact narrow layout, direct track entry, unlocks, failed runs, replay and save import. Decide whether histories persist; bound and identify them by deck/program/library versions. Benchmark representative worst cases and projected whole-suite runtime before multiplying them across roughly 75 Wave-1 jobs.

What I checked and found sound:

- `npm test` passed: **18 test files, 0 failures, 12.679 seconds**.
- The existing engine supports integer sparse indices, slices, explicit scratch, custom streaming drivers and costed natives; most content does not need new syntax.
- The skyline/envelope preservation claim is sound for unpivoted SPD Cholesky with correctly defined profile storage.
- Three- and five-diagonal probing is feasible with appropriately separated indicator probes.
- The short streaming-variance cancellation example works at six digits.
- LENGTH’s range-extreme examples and the Newton square-root stopping lesson are viable.
- Stable IDs, optional job fields and dynamic chapter enumeration make additive expansion plausible without a wholesale save migration.
- Keeping parallelism optional is sensible.

What remains unverified or open:

- No new job definitions exist yet, so most exact tolerances, caps, intended solutions and Bureau-composition results cannot be certified.
- Cache figures above are simulations of the proposed semantics. Actual engine integration may change them.
- I did not run browser checks: the proposed UI is absent, and the standard commands can write repository screenshots.
- The report needs decisions on hard oracle quotas versus timing margins, numerical-rank/noise semantics, allowed core-contract changes, trace persistence, and optimization scope.
- The numerical probes establish counterexamples or calibration risks, not that every implementation of the intended algorithms will fail.
- Repository status remained unchanged; the pre-existing untracked expansion plan was left untouched.
