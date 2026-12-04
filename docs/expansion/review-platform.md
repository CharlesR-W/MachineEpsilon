# Review of the second draft: language, platform, process (Codex, high effort, 2026-12-04)

**Recommendation: settle the shared language and runtime contracts before chapter implementation fans out.** The second draft resolves several first-review objections, but some proposed interfaces still cannot deliver the promised behavior.

I treated unchanged arithmetic, existing contracts, and `JOB-AUTHORING.md` as binding unless the revision explicitly overrides them. I did not re-review individual job ideas.

1. **Scalar returns need a new contract across the engine, drivers, and checkers.**

   Plan: “Scalar results are returned … Array results are written in place.” [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:67)

   Currently, output parameters also declare job memory. Thirteen scalar-result jobs lack explicit `job.memory`; simply removing their scalar outputs from `params` removes the values their checkers inspect. TURN’s driver also writes scalar results from one call and passes them into another. Live checking exposes `out` scalars before return; turning them into ordinary locals loses that feedback. See [memory inference](/home/crw/Programming/MachineEpsilon/src/engine/runner.js:91), [TURN’s driver](/home/crw/Programming/MachineEpsilon/src/jobs/ch04-right-angles.js:1181), and [live checking](/home/crw/Programming/MachineEpsilon/src/engine/runner.js:627).

   **Fix:** declare ordered, typed results separately from arguments, including root-memory bindings, driver rebinding, native results, `inout`, shadows, arity/type errors, missing returns, early exits, and partial-result display. Apply the same contract to library and immediate calls.

2. **Explicit returns contradict unchanged SIZE and stepping.**

   Plan: “stepping and cost are unchanged”; “`par` must not move: integer work is free.” [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:67)

   Integer work being free establishes neither unchanged SIZE nor unchanged steps. A `node --input-type=module` probe running TOTAL’s existing intended source, then that source plus a final bare `return`, produced:

   ```text
                     TIME  SIZE  first-deck steps
   original            61     3                11
   with return         61     4                12
   ERROR unchanged: 0.09553907246026609
   ```

   **Fix:** explicitly choose how result handoff is scored and stepped, distinguishing `return s`, expression-bearing returns, and early returns. Either preserve counts through a specified compatibility rule or authorize a narrowly documented SIZE/step change.

   Also freeze a pre-migration baseline. The [curriculum suite](/home/crw/Programming/MachineEpsilon/test/curriculum.test.js:107) checks intended aggregate TIME/SIZE, not exact per-deck counts or counts for every alternative and Bureau source. Passing it alone is not proof that “every count” stayed unchanged.

3. **The save migration leaves executable old library pins unspecified.**

   Plan: old programs are shown commented out, and old figures are labelled. [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:80)

   Saves contain independent copies of all three drafts, pinned library sources, accepted records, results, and dependency versions. The [resolver prefers a stored pin](/home/crw/Programming/MachineEpsilon/src/ui/progress.js:94) over the Bureau. An imported version-2 probe supplied an old TRIANGLE pin to ELIMINATE. Source such as `x[1] = b[1]` can still compile after migration while selecting a different cell.

   **Fix:** version local-storage and imported saves; archive every old slot and independent pin; make old pins inactive; supply migrated Bureau routines until repinning. Preserve historical figures separately from current verification, invalidate restoration hashes and dependent results, and make migration idempotent. Test old Bureau pins, overwritten source slots, transitive dependencies, re-import, and coexistence with an old browser tab. Archived comments must not satisfy tutorial “typed code” checks.

4. **Post-call sampling still does not identify a meaningful iteration state.**

   Plan: `measure(test, mem, info)` runs “after each call” of a named routine/native. [§4.4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:94)

   This fixes tracing dependence, but not the first review’s objection about observing the wrong stage. In a current-engine Node probe:

   ```text
   repeat twice:
       apply(x, z)       # z = 2*x
       x[1] = z[1]

   at apply returns: (x,z) = (1,2), (2,4)
   final x: 4
   ```

   The hook never observes the final updated iterate. Root memory also excludes arbitrary frame locals, while driver results become available only on completion.

   **Fix:** define explicit diagnostic checkpoints and the public quantities available there: bound arguments/results, iteration identity, and actual materialized estimates. Define behavior for incomplete outputs, breakdown, faults, and sound methods that never call the watched routine. Do not depend on a particular intended solution’s temporary-variable names.

5. **The cache description still delegates score-defining semantics to implementation.**

   Plan: the API “states the cases the review lists,” followed by a pilot. [§4.5](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:98)

   These cases determine TIME and therefore must be settled before calibration: inter-array padding/alignment, masked-cell addresses, aliasing, overlapping stores, compound assignments, vector evaluation order, temporaries, failed accesses, cold starts, driver loads, and immediate execution.

   There is also a concrete native trap. Native `get` and `shadow` currently reach the VM read path, and `cost(io)` receives the same IO before execution. A probe recorded three reads of one mathematical input: one in `cost`, one machine read, one shadow read. Charging those indiscriminately would make shadow bookkeeping affect TIME. See [native IO](/home/crw/Programming/MachineEpsilon/src/engine/vm.js:795).

   **Fix:** publish an executable access-order specification with small expected miss-count fixtures. Separate scored machine access from inspection, shadows, and cost calculation. Specify native operand charges and whether hidden operator storage is excluded. Then calibrate actual implementations against the controls.

6. **“Views are never part of a contract” needs enforced noninterference.**

   Plan: job-authored JS receives `test`, `mem`, and `info`. [§5.4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:119)

   Existing callback conventions expose shared nested objects. In a Node probe, `run.test === session.decks[0]` was true. An illustrative diagnostic calling `test.inputs.x.sort(...)` changed a subsequent Verify from passing to failing. The [runner passes shared `loaded`, dimensions, and driver results](/home/crw/Programming/MachineEpsilon/src/engine/runner.js:643).

   **Fix:** provide immutable diagnostic inputs or defensive snapshots, with no scoring/native capabilities. Catch thrown errors, malformed shapes, and nonfinite results as diagnostic errors that preserve the player’s original verdict and fault. Test identical results with diagnostics enabled and disabled, including reruns and immediate execution.

7. **The 2,000-point limit bounds retained data, not diagnostic execution cost.**

   Plan: measurements are “free,” called after every named call, and thinned. [§4.4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:94)

   “Free” needs to mean unscored, not unlimited host work. [Snapshotting](/home/crw/Programming/MachineEpsilon/src/engine/runner.js:449) copies all job arrays. A local 256×256 probe measured snapshotting alone at approximately 4.50 ms median and 8.10 ms p95 across 40 warmed readings—before computing a diagnostic. That can consume the entire intended execution slice.

   **Fix:** define acquisition frequency, bounded online retention, cached/static quantities, and cancellation behavior. Expensive diagnostic work must not make Stop ineffective. Benchmark representative largest jobs in Step, Run, Fast, and Verify; retain the final point and its actual coordinate.

8. **A snapshot-only view cannot perform the promised input sweep.**

   Plan: `plot.data(test, mem, info)` observes a paused or finished machine; the Small routines sketch requires an error sweep. [§5.4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:131)

   Current-engine probes demonstrate the missing information:

   ```text
   y = x + (x - 2)
   y = x - (x - 2)

   x=2: both y=2, 2 cycles, 2 steps
   x=4:      y=6 versus y=2
   ```

   A final snapshot at the first input cannot distinguish their functions.

   **Fix:** choose one supported mechanism: a multipoint driver retaining outputs, explicitly returned coefficients with a specified evaluator, or bounded isolated replay using the same source and library pins. A rendering callback alone is insufficient. This is an interface requirement, not an objection to the individual job.

9. **The dependency graph needs a contract/pilot gate between design and chapter production.**

   Plan: A′ runs alongside A; B depends only on A; C depends on “B′ interfaces.” [§2](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:32)

   Designs can start early, but their minimal examples currently have no required influence on the platform before its interface freezes. Conversely, a design can receive approval before its diagnostic or cache assumption is demonstrated. “Interfaces” also permits chapter work to begin before the required feedback actually works.

   **Fix:** let A′ proceed provisionally; require its platform examples before the relevant B/B′ contract freezes; then recheck affected designs against an integrated diagnostic/cache pilot before their chapter implementation begins. Independent tracks need not wait for unrelated pilots. Repeat this dependency gate in wave 2, especially for consumers of new core exports.

10. **Per-run state needs a serializable representation and a driver interface.**

    Plan: `io.state` is a plain object, fresh per run and restored around the immediate line; stream drivers use it. [§4.1](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:87)

    There is no proposed `ctx.state` for drivers. Existing `makeRng` keeps its generator words and cached normal sample in closures. A Node probe found:

    ```text
    JSON.stringify(makeRng('one')) → "{}"
    structuredClone(makeRng('one')) → DataCloneError
    ```

    **Fix:** define initialization, namespacing, driver access, allowed state types, and snapshot semantics. Store explicit PRNG words/counters and the normal spare, or use a counter-based generator. Test interleaved runs, repeated Verify, restart, and both successful and failed immediate commands.

11. **Immediate execution needs one policy covering all new state, not only `io.state`.**

    Plan: state rollback is mentioned, while quotas, samples, and cache behavior are elsewhere left open. [§4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:87)

    Existing [immediate execution](/home/crw/Programming/MachineEpsilon/src/engine/vm.js:659) retains successful memory edits, rolls back failed edits, and restores scored counters either way. A successful unscored cache access could otherwise warm the store and lower later TIME; a failed random draw could consume the stream; inspection could enter the comparison trace.

    **Fix:** specify separately what happens to machine data, RNG state, call quotas, samples, cache contents/recency, and counters on success and failure. Test immediate calls in root and library frames, including a fault after partial native writes. Official Verify must start from clean run state.

12. **Call quotas need precise enforcement and validation rules.**

    Plan: `info.calls` and `limits.calls: { apply: 3 }`. [§4.2](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:89)

    Unspecified cases include driver calls, transitive library calls, failed argument binding, calls that fault internally, denied calls, zero quotas, and routine/native name collisions. Current player and driver routes meet at [VM invocation](/home/crw/Programming/MachineEpsilon/src/engine/vm.js:350), but native and routine return paths differ.

    A same-name routine/native probe silently selected the zero-cycle routine instead of the cost-100 native. That matters for both oracle quotas and sampling names.

    **Fix:** validate unique identities and quota targets; count/check once at a defined invocation boundary, before side effects; define denied/failed-call reporting and fault attribution. Preserve counts on faulted deck results. Test native, user, library, Bureau, driver, and immediate paths.

13. **Operator disabling still leaves important bypass and compatibility decisions open.**

    Plan: `/` disabling covers compound/vector/accumulator/library code. [§4.3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:92)

    It does not explicitly cover immediate execution, distinguish `/` from integer `//` and `%`, or say how native-internal arithmetic is treated. There is another existing behavior to settle: listed library sources are analyzed eagerly. A Node probe with an unused library routine containing `sqrt` failed compilation under `disabled: ['sqrt']`, despite `libraryUsed` being empty.

    **Fix:** define the full operator/builtin restriction table and whether it applies to reachable code or every supplied source. Apply it consistently to immediate execution and transitive libraries. Declare permitted native capabilities, and test Bureau/alternative compatibility under restrictions.

14. **Half-open slices do not specify enough of the array language.**

    Plan: `v[a:b]`, row/column slices, `:`, and `x[:] = …`. [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:63)

    Missing decisions include omitted endpoints, stepped slices, empty/reversed slices, out-of-range clipping versus faults, matrix-wide assignment, and whether bare-name augmented assignment is permitted. Existing two-dimensional submatrix call arguments must survive; they have [explicit regression coverage](/home/crw/Programming/MachineEpsilon/test/vm.test.js:192).

    Current-engine probes at vector length three returned zero for `dot(x[9:3], x[9:3])` but faulted for nonempty `x[1:4]`. Merely changing endpoints to half-open does not settle this unusual boundary behavior.

    **Fix:** publish a supported-syntax table with exact bounds/rank rules. Explicitly preserve strided submatrix call arguments. Reject unsupported NumPy operations clearly rather than accidentally broadening arithmetic or allocation.

15. **The proposed slice swap silently differs from NumPy.**

    Plan: “Swap is `a, b = b, a` (scalars, elements, slices).” [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:66)

    Executing the proposed row-swap spelling with local NumPy 2.5.4:

    ```text
    A = [[1,2],[3,4]]
    A[0,:], A[1,:] = A[1,:], A[0,:]
    result: [[3,4],[3,4]]
    ```

    The existing VM’s swap correctly produces `[[3,4],[1,2]]`. NumPy’s RHS slices alias their storage.

    **Fix:** explicitly define the machine’s snapshot semantics and teach this exception. Specify evaluation of target addresses, overlap, and write order—for example, `i, x[i] = …`—and whether non-swap multiple assignment is supported. Preserve existing swap costs and fault behavior deliberately.

16. **Zero-based migration must distinguish addresses from numerical values and iteration ordinals.**

    Plan: everything holding an index becomes zero-based, with identical counts. [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:76)

    DOMINANT initializes `v[i] = i`. Changing the old RHS to `i-1`, simulating a mechanical zero-based rewrite, produced:

    ```text
    original: passed, TIME 25774, SIZE 15
    shifted:  failed “one by one”, TIME 25763, SIZE 15
    ```

    The equivalent new initializer is `v[i] = i+1`. Periodic iteration checks likewise need their original ordinal meaning.

    The JS boundary is mixed today: driver views and native coordinate methods are one-based; checker arrays and flat offsets are already zero-based.

    **Fix:** audit numerical uses separately from subscripts. Specify every public coordinate API, including inspectors, driver views, native-returned indices, permutations, masks, and UI highlights. Test an asymmetric matrix through all surfaces, with strided views and boundary cells.

17. **Assignment-form calls remove an existing builtin/routine distinction.**

    Plan: calls returning scalars use `s = inner(...)`; builtins remain expressions. [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:67)

    Existing syntax distinguishes a builtin expression from a routine statement of the same name. A Node probe with a user routine named `dot` produced 5 from `y = dot(x,x)` and 42 from `dot(x,x,z)`. Both become assignment-form calls after migration.

    **Fix:** reserve builtin names in routine/native declarations or specify an unambiguous resolution rule, including the immediate line.

    Also document deliberate Python differences together: integer-only `//`/`%`, bounded integers, condition-only truth values, and `sign(0) = 1`. Existing core eigen routines use `lambda`, a Python keyword; decide whether the new surface reserves Python keywords and migrate consistently. Do not imply that “Python-like” makes these semantics automatic.

18. **The signature must remain outside executable source and represent all dimension bindings.**

    Plan: the displayed `def` line includes dimensions such as `n = len(b)`. [§3](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:50)

    Existing source is body-only. Tutorials, fault locations, breakpoints, and the [library-call inspection helper](/home/crw/Programming/MachineEpsilon/test/helpers-ch04.js:31) depend on editable line 1. Dimensions can derive from an affine shape, a sliced argument, or an independent deck value; RELAX’s `m` cannot be explained by `len` of its length-`n` vectors.

    **Fix:** generate signatures/results/dimension descriptions from the canonical routine declaration, outside saved source, hashes, SIZE, and line numbering. Distinguish symbolic dimensions from current bound values and cover library tabs. Correct or label the illustrative `dominant(A,v)` example: the current routine also requires scratch `w` and does not return the illustrated pair.

19. **The shared native helpers lack implementable contracts.**

    Plan: `drawNative({kind: ...})` and `operatorNative(...)`. [§4.6](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:107)

    `drawNative` needs output types, index bounds, stream identity, interleaving rules, costs, and shadow behavior. Rounding also changes endpoint promises. A Node probe using `makeRng('uniform')` found:

    ```text
    draw 1321: 0.9999964848692205
    rounded to four digits: 1.000
    ```

    Thus a host uniform in `[0,1)` is not necessarily a machine uniform in `[0,1)`.

    `operatorNative` needs shapes, transpose behavior, alias safety, rounding order, machine/shadow computation, and interaction with memory charges and quotas.

    **Fix:** freeze these APIs with minimal examples before chapter fan-out. Test endpoints, `n=1`, normal-generator spare state, in-place aliases, and repeated execution.

20. **The replacement SVD needs a reference-solver contract and independent validation.**

    Plan: `ref.js` gains an SVD that does not form $A^\mathsf{T}A$. [§4.6](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:109)

    Avoiding normal equations addresses the identified defect, but does not establish a trustworthy checker. Supported shapes, returned factors, ordering, rank-zero/repeated-value behavior, scale handling, and nonconvergence remain undefined.

    **Fix:** specify the API and verify reconstruction, orthogonality, and known spectra on rounded inputs, including rectangular, rank-deficient, rotated nearly parallel, and extreme-scale cases. Use an independently checked implementation/reference. Require other necessary reference capabilities to be declared before dependent designs are approved.

21. **Samples and trace views do not share a complete data schema.**

    Plan: measurements return `number | number[] | null`; traces use `from: 'samples'` and show calls or cycles. [§4.4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:94), [§5.4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:130)

    There is no channel/component selector, event identity, x coordinate, null-gap rule, or partial-run access contract. Thinned point numbers cannot stand in for call counts or cycles.

    **Fix:** define named channels and records carrying actual coordinates, event/routine identity, and validity. Specify nulls, variable-length measurements, thinning, final/fault samples, and access while paused. Final diagnostic data must be captured before Verify discards an unretained deck run.

22. **“Last verified run” needs a separate lifecycle from the current attempt.**

    Plan: keep it faint for comparison. [§5.4](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:130)

    Existing saves retain summary figures; reopening can automatically reverify. Failed-first-deck and later-failure paths also differ in whether they reach result recording. Without an explicit policy, restoration may overwrite the intended baseline, or a graph may compare different decks, slots, or library versions.

    **Fix:** distinguish active attempt from comparison baseline. Key histories by job/deck revision, metric version, precision, source, and library pins. Define whether failed verified runs qualify, whether histories persist, and how Stop, slot switching, editing, import, and automatic restoration behave. Bound persisted size.

23. **View schemas and layout checks need more than “each kind is covered.”**

    Plan: panels sit “next to memory”; support 900×420 and 915×400. [§5](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:116)

    At low heights, existing memory, tape, and accepted panels already share constrained space. The [layout suite](/home/crw/Programming/MachineEpsilon/scripts/ui-layout-check.mjs:16) omits 915×400 and mainly checks core jobs, task text, and Run.

    Rendering rules also remain open: log zero/negative/nonfinite values, empty data, thresholds on all-zero matrices, masked versus structural zeros, reordered baselines, signed-field scales, and trace gaps. The store panel additionally needs canonical resident-line, hit/miss, eviction, and address telemetry; tracing-only access records cannot supply Fast/Verify behavior.

    **Fix:** specify responsive panel selection and keyboard access, then test actual displayed values at both exact minimum sizes, both themes, multiple views, partial/faulted runs, and untraced execution. Update the reserved `memory-hierarchy` unlock and its tests explicitly.

24. **Track-local navigation must include Continue, recommendations, and onboarding.**

    Plan: navigation stays inside the current track; chapters/jobs gain `after`. [§5.1–2](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:113)

    Current navigation uses global order. An in-memory synthetic-track probe found that visiting track A earned 26 controls; after acceptance, Next selected track B while title Continue and the board recommendation selected ADD. See [progress/navigation](/home/crw/Programming/MachineEpsilon/src/ui/progress.js:165).

    **Fix:** define active navigation scope for every entry point, reload, optional jobs, stale results, and track completion. Decide whether Core is one navigation scope. Define direct-entry unlock behavior and whether job-level `after` supplements or replaces chapter prerequisites. Keep these prerequisites advisory, preserving all-open access.

25. **Separate worktrees still need explicit shared ownership and identifier reservation.**

    Plan: one chapter agent per worktree; `JOB-AUTHORING` remains binding. [§2](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:32)

    The binding guide still names `rework-onboarding` as the base and gives shared-file ownership rules that need explicit delegation for this plan. Independent chapter branches can choose the same job/routine/syntax identifiers and pass separately. They also append to the same registry location. Wave 2 combines new core routines and their consumers without naming a core owner or landing order.

    **Fix:** name one integration lead, explicitly override the old branch base, reserve global identifiers centrally, and assign shared helpers, schemas, tests, manual edits, and the blind-playtest exporter. Cut implementation branches from a commit containing all applicable dependencies. Recheck after integration, including core consumers; isolated green branches are insufficient.

26. **The design evidence gate conflates numerical screening with implementation proof.**

    Plan: a “float64 or decimal experiment at the job’s precision” supports naive/intended/budget claims. [§8](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:330)

    Float64 can reject an impossible mathematical target; it cannot demonstrate four-digit rounding behavior. A faithful decimal simulation can demonstrate a stability contrast, but neither automatically verifies implemented access order, native costs, step limits, or Bureau composition.

    **Fix:** label evidence by purpose and retain reproducible inputs, seeds, commands, and controls. Before implementation acceptance, require actual-engine runs for budget claims and intended/Bureau/supported-alternative composition at the **caller’s precision**. Include the consumer’s restrictions, quota use, native binding, and available storage—not only the callee’s size/input family.

27. **Testing 200 streams cannot guarantee success “whatever its call order.”**

    Plan: calibrate at least 200 streams so a sound method passes every shipped deck with margin regardless of call order. [§6 rule 10](/home/crw/Programming/MachineEpsilon/docs/EXPANSION.md:201)

    Different sound implementations consume different subsequences. Testing finitely many does not establish the universal claim. Even for one fixed protocol, zero failures in 200 independent trials gives a one-sided 95% upper failure-rate bound of approximately 1.49%:

    ```text
    node --input-type=module
    1 - Math.pow(0.05, 1/200)
    → 0.014867039231272083
    ```

    **Fix:** choose a stated probabilistic contract with calibrated failure handling, or a bounded deterministic protocol whose permitted cases can be proved or exhaustively checked. Keep shipped-seed repeatability separate from statistical reliability.

**What I checked and found sound**

- `npm test` passed: **18 test files, zero failures, 16.880 seconds**.
- Running all 46 intended solutions with the reference library covered **432 decks**, totaling **9,040,150 cycles and 2,497,749 steps**. These are useful migration baselines.
- The reviewed plan is committed at `1c56d25`; the earlier untracked-brief problem is resolved.
- Deck-local VMs, centralized invocation, and strided backing-buffer views provide suitable foundations for state, quotas, and cache accounting.
- Integer floor division/modulo already have the required signed behavior.
- The hard-quota exemption resolves the earlier conflict with 70% timing headroom.
- Explicit library-contract limits, honest ladder branches, conditional stability lessons, and the owner playtest between waves address substantive earlier objections.
- Thresholded spy maps, magnitude heat maps, signed fields, and stacked coincident ticks can represent the stated kinds of data once their lifecycle is defined.
- Deferring parallel-depth arithmetic avoids the earlier conflict between reduction order and cost.
- The repository remained unchanged; final `git status --porcelain=v1` and `git diff --stat` were empty.

**Unverified items and open decisions**

- The new language, platform, renderers, migrations, and detailed track implementations do not yet exist, so their correctness, exact counts, cache separation, and responsiveness cannot be certified.
- I inspected UI code and checks but did not run browser checks. The probes above exercised current behavior or demonstrated missing information; they are not tests of an implemented revision.
- Decisions still needed: return scoring/steps; result declarations and live scalar display; exact slice/swap semantics; legacy progress and pin handling; immediate-state policy; diagnostic checkpoints and sweep mechanism; trace persistence; cache/native accounting; and the randomized acceptance guarantee.
- Hidden-truth disclosure is explicitly an author choice and is reasonable. The blind-playtest exporter must expose only the approved player-visible diagnostic data, not raw deck metadata containing answers or author-only fields.
