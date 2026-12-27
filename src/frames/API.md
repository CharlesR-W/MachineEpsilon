# Frames engine: the interface

This file states what the screen and the chapter files may rely on. Where this file and the code disagree,
the code is right and this file has a bug. Terms used throughout:

- **step**: one line of a program (`t = x' * y`); **block**: a list of steps run once, a number of times, or once per position of a loop.
- **stop**: a step of the player's own program, numbered from 0 across the whole test. Steps inside tiles and supplied programs are steps but not stops.
- **steps** (`meter.steps`, `run.steps`, `ctx.steps`, `info.steps`, a verdict's `steps`, the step cap): every step at any depth; in a test the judge runs, also one for each driver `ctx.call` (and, without a driver, one for the run of the main routine), as in the old runner. A supplied program counts as part of the step that calls it, or as the driver call's one step.
- **tile**: a program a job earns (`job.routine`), callable by later jobs. **Supplied program**: a JavaScript function a job provides (`job.natives`).
- **cycle**: the unit of time (one addition); **fault**: a run that stops because a step cannot be done or a limit is reached.

## 1. Modules

| file | import from it |
|---|---|
| `kit.js` | `M`, `V`, `N` (parameters), `loop`, `once`, `repeat` (blocks), `fromGame`, `gameTests`, `smallTests`, `solveMeasure`, `colOf`, `vecOf`, `matOf` |
| `jobs.js` | `JOBS`, `MAIN_LINE`, `jobById`, `arraysOf`, `decksOf`, `loadDeck`, `routinesFor`, `envFor`, `measure`, `judge(job, program, saved)` |
| `judge.js` | `testRun`, `judgeJob`, `judgeJobAsync`, `testsOf`, `memOf` |
| `run.js` | `Run`, `Trace`, `Tape`, `tapeText`, `driftOf`, `replayTo` |
| `tiles.js` | `registry`, `tilesFor`, `graph`, `order`, `offeredOf`, `checkOffered`, `programRoutines` |
| `lang.js` | `execSheet`, `callRoutine`, `makeState`, `makeEnv`, `makeMeter`, `FrameError`, `faultMessage`, `COSTS`, `MAX_DEPTH` (8), `runSheet`, `execOrder`, `sheetSize`, `parseOrder`, the part tables (`PARTS`, `JOINS`, `FUNCS`, `partsOf`, …) |
| `native.js` | `adaptNative`, `frameParam` |

Chapter files import only `kit.js`. `kit.js`, `judge.js`, `run.js`, `tiles.js`, `lang.js` and `native.js` use no DOM and no Node-only API.

## 2. The job format

A job is a plain object. The fields of the first prototype:

- `id`, `chapter`, `title`; `P` (decimal digits the machine keeps); `routine` (name of the tile it earns, or null); `earns` (sentence shown on passing).
- `params: [{ name, kind: 'mat'|'vec'|'num', role: 'in'|'out'|'inout'|'scratch', dims, mask }]` (made with `M`, `V`, `N`). This is the job's **memory**. `out` numbers are not loaded from the test.
- `task`, `does`, `fresh`, `accept` (texts); `loops` (from `'diag'`, `'rows'`, `'cols'`, `'entries'`, `'repeat'`, `'once'`); `ranges` (true: loops may skip their first or last position); `signs`, `funcs`, `parts` (extra palette entries); `products` (allowed matrix products; omitted: all); `tiles` (names offered; omitted: every tile earned by an earlier job).
- `tests()` → `[{ name, dims: { n, … }, inputs: { name: number | number[] | number[][] } }]`, made once per job object.
- `measure(test, state)` → the error as a number; a test passes when it is at most `tol` (default 0.03). `words`; `reference` (a program that passes); `maxCost` (cycle cap per test); `solutions` (programs `scripts/frames-check.mjs` judges).

Fields added this round (all optional):

| field | meaning |
|---|---|
| `routines: [{ name, params, returns: ['c','s'] }]` | Several routines. `params` stays the memory; each routine sees only its own parameters, its named numbers and its temporaries. |
| `driver: function*(ctx, test)` | Runs the test as the old game does (§4). Without it, the job's main routine runs once on memory. |
| `check(test, mem, info)` | Judges a finished test as the old game does (§4). Without it, `measure` judges. |
| `limits: { size, cycles, cyclesPerTest, registers, stepsPerTest, stepsStated, calls: { name: n } }` | Limits as in `src/engine/runner.js` (§5). |
| `allowance(dims, test)` → cycles | A test's allowance (§5). |
| `disabled: ['/', 'sqrt', 'max', tileName, …]` | Signs, functions and tiles that fault when used, also inside tiles called from this job. |
| `strict: true` | Refuse, before running, any use the palette does not offer (§5). |
| `dims: { k: 64 }` | Sizes for dimension names a test does not set. |
| `costs: { compare: 0, '/': 10 }` | Overrides entries of the cost table (§12) for this job; `add`, `sub`, `mul`, `div`, `cmp` are accepted as names. |
| `table: { by, limit }` | How `ctx.keep` rows are thinned in the verdict (default: by `error`, at most 2,000 rows). |

Per test, also optional: `cycleCap`, `stepCap`, `calls: { name: n }`, `allowance` (a number).

`natives: { name: record }` gives supplied programs in either form:

- **Frames form**: `{ params, returns?, does, operator?, native(sub, env, info) → cycles }`. `sub` holds the bound parameters (`sub.arrays[name]`, `sub.scal[name]` as machine numbers); the program writes its results into `sub.scal`. `info = { name, binds, state, env }`. The returned cycles are charged after it runs. `returns` defaults to the names of its `out` number parameters.
- **Old game form**: `{ params, cost(io), run(io) }` (`src/engine/API.md` §10.7). Wrap it with `adaptNative(name, record, { operator })`; `fromGame(src, tol, { full: true })` does so for every native of a game job. Its cost is charged before `run`, so the cycle cap faults before anything is written.
- `operator: true` (the default for adapted records) means a call of that name, wherever it is made (also inside a tile), runs the *running* job's program of that name. A job that has none gives the fault `no-operator`.

**A prototype-format job** (no `limits`; all eleven jobs of `MAIN_LINE` today): the cycle cap of a test is `job.maxCost`, or no cap. There is no step cap, call quota, register limit, allowance, size limit or time limit, and the per-test `cycleCap`, `stepCap`, `calls` and `allowance` are ignored. `disabled`, `strict`, `costs`, `dims`, `products`, `driver` and `check` apply, since they are job-level. `fromGame(src, tol)` with two arguments gives such a job; `{ full: true }` adds `limits`, `allowance`, `driver`, `check`, `table`, `disabled` and the adapted `natives`.

## 3. The program format

A **sheet** is a list of blocks; a **program** is a sheet or `{ [routineName]: sheet }`. A bare sheet is the job's main routine (`job.routine ?? job.routines[0].name ?? 'main'`); `programRoutines(job, program)` gives the map.

```js
{ kind: 'loop', of: 'A', how: 'diag' | 'rows' | 'cols', dir: 'fwd' | 'back', range: 'all' | 'butFirst' | 'butLast', orders: [steps] }
{ kind: 'repeat', times: 20, orders: [steps] }   // at most 1,000 passes
{ kind: 'once', orders: [steps] }
```

A loop over a vector (`kind: 'vec'`) runs over its entries whatever `how` says. An old block `{ sweep: 'down' | 'up', orders }` is read as a loop along the diagonal of the first matrix. A step is a string. `sheetSize(program)` counts steps; a loop or repeat header counts as one more.

```js
const program = {
  main: [once('c, s = givens(a, b)')],                // a call from a step takes the routine's returns
  givens: [once('r = sqrt(a*a + b*b)', 'c = a/r', 's = b/r')],
};
```

## 4. Judging

```js
judgeJob(job, program, { saved, jobs, onTest })                       // → JobVerdict
judgeJobAsync(job, program, { saved, jobs, signal, sliceMs = 8, onTest }) // → Promise<JobVerdict>
testRun(job, program, test, { saved, jobs, trace, tape, drift, ceiling })   // → Run, plus run.test and run.verdict()
```

- `saved` is `{ [jobId]: { accepted: program } }`: the player's accepted programs, which replace the supplied programs of their tiles. `jobs` is the list tiles come from (default `JOBS`). A job not in the list comes after every job in it.
- `onTest(verdict, i)` is called after each test. `judgeJobAsync` gives the event loop a turn every `sliceMs` milliseconds and between tests. When `signal` is aborted it stops the running test; the verdict then has `cancelled: true`, `ok: false` and the tests judged so far.
- `run.verdict()` may be called only once the run is over (`run.finish()` or `await run.finishAsync()`), else it throws. `ceiling` replaces the test's cycle cap.
- `judge(job, program, saved)` in `jobs.js` is `judgeJob(job, program, { saved, jobs: JOBS })`.

**Driver** (`job.driver`). A generator function `function* (ctx, test)`; its return value is `info.result`. `ctx`:

| member | what it is |
|---|---|
| `test`, `p`, `dims` | the test, the digits, the test's sizes over `job.dims` |
| `cycles`, `steps` | spent so far in this test |
| `fail(message)` | the test fails with `message` (`broken: 'error'`); not a fault |
| `read(name)`, `load(name, values)` | memory as plain numbers: `number`, `number[]`, `number[][]` |
| `array(name)` | `{ name, kind, rows, cols, length, get(i, j), toPlain() }` or undefined |
| `view(name, rows, cols)` | checks a range and returns `{ name, rows, cols }` (a description, not a copy) |
| `keep(record)`, `publish(name, value)` | a table row (numbers, strings, booleans, null); a named value for the checker |
| `state` | a plain object the driver may use for its own bookkeeping; the checker gets a copy |
| `yield* call(name, bindings)` | runs a routine, tile or supplied program |

`call` with named bindings (`{ x: 'u' }`; unnamed parameters bind to the memory entry of the same name) stores the results in memory and returns undefined. With a positional array (`['x', 0.5]`) it returns the results as JS numbers and stores nothing.

**Check** (`job.check(test, mem, info)`). `mem` is memory as plain numbers (temporaries left out). `info = { loaded, result, p, dims, cycles, steps, finished, calls, returns, state, table, published }`: `loaded` is memory before the run; `result` is the driver's return value, or, without a driver, the main routine's results as JS numbers (null where unset); `calls` counts every call by name; `returns` counts the driver's `ctx.call`s by name; `table` and `published` are frozen. It returns `true`, `false` or an object with at least one of: a boolean `ok`; a number `error` ≥ 0 (Infinity allowed); `quantity` and `tolerance`, both finite and ≥ 0; `label` and `message` may go beside them. The error is `error`, else `quantity / tolerance`, else 0 or Infinity by `ok`; errors up to 1 + 8ε count as 1. A test passes when `ok !== false` and the error is at most 1. A check that throws or returns anything else (nothing, `{}`, an array, a Promise, only misspelt fields, `ok` that is not a boolean, a negative or NaN number, `quantity` without `tolerance`) does not pass: the player reads "This test could not be judged: the job's check went wrong." and `checkError` says why (`invalid check verdict: …` or `check failed: …`).

## 5. Constraints

Precedence follows `src/engine/runner.js`: strict is checked before the run; during the run the first limit met
stops it; the allowance is judged when the run is over; size and time over the whole job. Of these, only
strict, disabled and `job.maxCost` apply to a prototype-format job.

| constraint | where it is set | when broken |
|---|---|---|
| strict | `job.strict` | before running: the first use not offered; fault `not-offered` or `disabled`, 0 cycles |
| disabled | `job.disabled` | fault `disabled` at the use |
| step cap | `test.stepCap`, else `limits.stepsPerTest`; steps at any depth, plus one per driver call (see **steps** at the top) | fault `step-cap` after the step that is one too many; a driver call that is one too many faults before its routine starts; `limits.stepsStated` picks the wording |
| cycle cap | `test.cycleCap`, else 5 × allowance, else `limits.cyclesPerTest`, else `job.maxCost`, else 10⁹ | fault `cycle-cap`, before the step that would pass it is computed |
| call quota | `test.calls[name]`, else `limits.calls[name]`; every call in the test, whoever makes it | fault `call-quota` at the call one too many |
| registers | `limits.registers` | fault `registers` at the name one too many (§11) |
| allowance | `test.allowance`, else `job.allowance(test.dims, test)` | the run finishes; `ok: false`, `broken: 'allowance'` |
| size | `limits.size` (`sheetSize`, summed over routines) | job `ok: false`, `broken` has `'size'` |
| time | `limits.cycles` (cycles over all tests) | job `ok: false`, `broken` has `'time'` |

A cap of N cycles allows exactly N. A quota or allowance that is not a whole number ≥ 0 (or a finite number > 0), or a quota naming nothing callable, throws an Error naming the job and test when the job is judged.

## 6. Verdicts

```js
TestVerdict = {
  name, ok,
  error,       // the worst error as a multiple of what is allowed; Infinity after a fault
  value,       // job.measure's number (or error × tol with a check)
  time, cost,  // cycles (cost is the old name)
  steps, calls: { name: n }, cap, allowance, quotas?,
  fault,       // null | { kind, message, detail, where, trail: [routine names], gameKind? }
  broken,      // null | see below
  message,     // one sentence, always present
  result, table: null | { total, rows }, published,
  quantity, tolerance, label, checkError?, overAllowance?, driverFailure?,
}
JobVerdict = { ok, tests, decks /* = tests */, time, size, error, broken: [], message,
               limits: { size, cycles, cyclesPerTest }, cancelled }
```

`broken` per test: a fault of kind `cycle-cap`, `call-quota`, `disabled`, `registers`, `step-cap`, `not-offered` or `cancelled` gives that kind; any other fault gives `'fault'`; `ctx.fail` or a failed check gives `'error'`; over the allowance gives `'allowance'`. The job's `broken` lists the tests' values once each, then `'size'`, `'time'`, `'cancelled'`.

Messages: a test that passes says "Passed in 36 cycles."; a failed check says "The answer is off by 2.5 times what is allowed.", or, when the error is not finite, "The answer does not pass this test." (with `check`) or "The answer could not be measured: a result is missing or is not a finite number." (with `measure`); over the allowance, "130 cycles, over this test's allowance of 120." comes first. A job says "Passed every test: 3212 cycles in all, 9 steps.", else its parts joined by spaces: `On the test "n = 7": <test message>`, "The program has 9 steps, and this job allows at most 5.", "The tests took 6630 cycles in all, and this job allows at most 1000.", or "The run was stopped.".

## 7. Faults

A fault is a `FrameError` (`lang.js`) with `kind`, `detail` (the reason, capitalised), `where` and `trail`; `message` is composed by `faultMessage` as `place: inside T (place in T): … : reason`. The place is "Step s of the loop over the rows of A, at row k" (or diagonal entry, entry, column; "on pass p" in a repeat block; "Step s of block b" for steps outside a loop; "Block b (…)" for the block as a whole), prefixed "In routine, " inside one of the player's own routines. Numbers count from 1. A trail longer than four tiles keeps the first two and the last, with "…" between. In a verdict, `where` is `{ routine, block, step, position }` counting from 0 (`step` null for a block as a whole, `position` null outside a loop), or null.

Messages from the tests (`message`), or, in italics, the form:

| kind | example |
|---|---|
| `arithmetic` | Step 2 of the loop over the columns of Q, at column 2: division by zero: first(Q.here) is 0 |
| `notation` | Step 1 of the loop over the diagonal of H, at diagonal entry 3: Q has only 2 columns, so Q.here does not exist at this position |
| `notation` | Step 1 of block 1: shape wants H to have k+1 rows; Q makes k 2, so that is 3, and H has 2 |
| `notation` (in a supplied program) | Step 1 of block 1: inside poke: entry 6 is outside x, which has 2 entries |
| `registers` | Step 6 of block 1: too many names: the machine has 3 registers for this program's own numbers and temporaries, and q would be one more (a, t, p). Reuse a name, or keep numbers in an array |
| `call-quota` | Step 3 of block 1: inside twice (step 2 of block 1): apply may be called 3 times in one test, and this is call 4 |
| `cycle-cap` | In near, step 1 of the repeat block, on pass 20: over the limit of 20 cycles for one test |
| `cycle-cap` (cap from allowance) | *place: over the limit of 5A cycles for one test, five times this test's allowance of A* |
| `step-cap` | Over the step limit for this job: at most 1 step on this test (with `stepsStated`; else "Over the limit of N steps for one test"; no place) |
| `disabled` | Step 3 of block 1: sqrt is switched off in this job |
| `not-offered` | In rotate, block 1 is a loop over the entries of x, which this job does not offer. |
| `no-operator` | *place: inside refine (place): this job supplies no apply for refine to use* ("This job supplies no apply" in the player's own program) |
| `depth` | *place: …: programs call each other without end* (a call more than 8 deep) |
| `cancelled` | The run was stopped |

`gameKind` keeps an old supplied program's own kind (`divide-by-zero`, `index`, …). Fault messages end without a full stop; strict refusals, limit and verdict sentences end with one. A screen that already shows the place shows `faultMessage({ detail, trail, where: null })`. An Error that is not a `FrameError` or machine fault is a bug in a job or the engine: it is thrown, not kept.

## 8. Running, the trace, replay

```js
const run = testRun(job, program, test, { trace: { from: 0, max: 4000, maxCells: 200000 } });
run.advance();                       // one step; or { steps, stops, ms }
run.finish(); await run.finishAsync({ sliceMs: 8, signal, onSlice });
run.cancel();
```

- `run.status` is `'ready'`, `'paused'`, `'done'`, `'fault'` or `'cancelled'`; `run.running` is true for the first two. Also `cycles`, `steps`, `stops`, `calls`, `fault`, `result`, `trace`, `tape`, `state`.
- **The unit of slicing is the step.** `advance({ ms })` reads the clock every 16 steps or every 8,192 cycles and stops after the step that crosses the time; it cannot stop inside a step. The longest step measured is 18,432 cycles, about 1.5 ms (GMRES at k = 64 on a 144-entry plate, the step `w -= Q.hereLeft * H.hereUp` at the last column; that whole test, 2,634,799 cycles, runs untraced in 0.23–0.35 s), so a slice of 8 ms overruns by a few milliseconds at most. A harder stop needs the run in a Worker, ended with `terminate()`.
- `run.trace` (`Trace`) keeps a window of stops: `from`, `to` (one past the last kept), `count`, `records`, `at(i)` (a record or null), `stateAt(i)` (a fresh copy of memory after stop i, for i in `[from − 1, to)`, else a RangeError). It closes after `max` stops or `maxCells` changed cells. A record is `{ i, routine, depth, b, o, k, pass, cycles, cost, note, explain, reads, writes, shape, stop, numbers, temps, changes, drift? }`; `changes` are `{ kind: 'cell', name, i, j, old, new }`, `{ kind: 'number' | 'mark', name, old, new }` or `{ kind: 'array', name, old, new }`.
- **Explanation text** (`note`, `explain`) is made only for traced stops, and a step makes at most `TEXT_BUDGET` (100,000, `lang.js`) characters of it in full. Past that an entry is written with its operands shown by their values (`0.0000893 × 0.500000 + 0.0000893 × 0.250000`), or, when that is over 2,000 characters, as its own value; a text is never cut inside an expression. A traced step of 30 products of 2 × 2 matrices (360 cycles) takes about 10 ms.
- Memory in a trace is the test's top-level memory. A step inside one of the player's routines shows there once its effect reaches caller memory: whole arrays at once, parts when the routine returns. `numbers` holds that routine's own numbers.
- `replayTo(makeRun, i, { from = i, max, maxCells })` calls `makeRun(traceOptions)` for a fresh run and stops it after stop i, so any stop can be inspected without keeping the whole trace: `replayTo((t) => testRun(job, program, test, { trace: t }), 900)`.
- Speed: 0.07–0.12 µs per cycle without a trace; 0.2–5 µs with one; 0.08 with a tape; 0.28 with trace and drift.

## 9. Tape

`testRun(…, { tape: true | { from = 0, max = 2000 } })` → `run.tape`: `entries`, `count` (operations so far), `to`, `at(i)`. An entry is `{ i, stop, op, a, b, result }` with machine numbers (`b` null for `sqrt`) for every `+ − × / sqrt` at any depth, including tiles and `rotaterows`; `stop` is the stop it belongs to. `tapeText(entry, P)` → `{ a, b, exact, result }` as text, `exact` being the unrounded result. A supplied program's operations are not on the tape (its cycles are still charged).

## 10. Drift

`testRun(…, { trace, drift: true })` puts `drift: { array: worst }` in every trace record, where worst = max |machine − shadow| over the array. `driftOf(state)` → `{ name: { worst, at: [i, j], rel } }`, `rel` being worst / the largest |entry|. The shadow is a float64 that follows the same operations without the machine's rounding. It is not exact where: numbers read in (inputs, literals, a driver's `load`) start with shadow = machine value; comparisons, `argmax` and `stop if` follow the machine, so the shadow takes the machine's path; a supplied program keeps the shadow only if it computes with the machine's operations; float64 itself rounds at about 1e-16 relative.

## 11. Tiles and notation

**Tiles.** `registry(jobs)` checks the list once: duplicate ids, names that are words of the language, a `tiles` list naming a tile no job earns, a job whose routines lack its tile, tiles that call each other in a circle. Each throws an Error starting with the job id, e.g. "refine: tiles call each other in a circle: refine → solve → refine (jobs refine, solve). A tile may not call itself, directly or through other tiles." `tilesFor(job, saved, jobs)` → `{ routines, operators }`: each offered tile as `{ name, params, returns, sheet, program, job, mine, supplied, operator, does, inner() }` (the player's accepted program, else the job's reference), then the job's supplied programs. A tile is earned from the latest job before this one with that `routine`, else the first after it. Inside a tile, what it may call is what its own job offers (`inner()`), plus the other routines of its own program when it has several (callable only there), plus the running job's operators. The running job's `disabled` applies inside tiles; the tile's own job's does not, nor do `products` or `registers`. `graph(jobs, saved)` and `order(job, jobs, saved, program)` give the calls between tiles, dependencies first. `offeredOf(job, jobs)` is the palette (`signs`, `funcs`, `parts`, `loops: { over, kinds, ranges }`, `products`, `tiles`, `disabled`), for the screen and the judge; `checkOffered(job, program, jobs)` lists uses outside it as `[{ routine, block, step, what, kind, message }]` without running.

Notation rules added this round:

1. **Temporaries.** `t = <column or matrix>` with a name not in use makes an array local to the routine run. A row is refused ("a temporary is a column or a matrix, and this is a row of 2: turn it with ' first"). A later `t = …` on the whole of it may change its size. A dimension of the value that spans a whole named dimension keeps the name (elementwise operations keep names; a product takes rows from the left and columns from the right; `'` swaps them); otherwise it has no name, and the temporary can be used only whole. Temporaries are not memory: the checker and `memOf` leave them out; the trace has them as `temps`.
2. **Dimensions.** A dimension is a name, a whole number, or `name+1` / `name-1`. `job.dims` gives defaults. A call works out names from its arguments' sizes and faults on a mismatch. A loop cuts every array whose dimension has the looped dimension's base name (`k+1` is cut with `k`). A position past the end of a shorter array is a fault when a step uses it.
3. **Registers.** With `limits.registers = R`, one run of one of the player's routines may make R new names (numbers, row markers, temporaries). Names already in memory and the routine's own results (its `returns`, or its `out` numbers) are free; a called routine does not inherit its caller's. Tiles and supplied programs are not limited.

## 12. Costs

| operation | Frames (cycles) | old engine (cycles) |
|---|---|---|
| `+` `−` `×` | 1 | 1 |
| `/` | 4 | 4 |
| `sqrt` | 8 | 8 |
| a comparison (`stop if`; each of the m − 1 comparisons of `max`, `argmax` of m numbers) | 1 | 1 |
| `abs`, `sign`, negation, `'`, `first`, copying, `swaprows`, `identity` | 0 | 0 |
| `x' * y`, length n | 2n − 1 | 2n − 1 |
| `A * x`, m × n | m(2n − 1) | m · max(0, 2n − 1) |
| `rotaterows` / `rotatecols` | their arithmetic: 6 per pair of entries | — |
| a supplied program | what it returns (or `cost(io)`) | `cost(io)` |

Measured at n = 3: `x + y` 3, `x / t` 12, `A * x` 15, `A * B` 45, `x * y'` 9, `max(abs(x))` 2, `rotaterows(A, here, next, c, s)` 18. Comparisons were free in the prototype and cost 1 now, as in the old game, so that the old limits carry over and pivot searches show their cost. `job.costs` overrides the table (`{ compare: 0 }`). Effect on all tests of the eleven jobs, in cycles: small-pivot 1342 → 1420, refine 2692 → 2824, length 1420 → 1549, square-up 3290 → 3440, mirror 988 → 1053, mirrors 3858 → 3985; dot, times, triangle, lower and eliminate unchanged. None exceeds its `maxCost`.

## 13. What changed for existing callers

- `FrameError(detail, pos, kind)`: `message` now begins with the place; the reason alone is `detail`.
- `judge()` per test: `fault` is a plain object (§6), not an Error; `value` is Infinity after a fault; `message`, `broken`, `steps` and the rest are new. `decks` is still there (same array as `tests`).
- `routinesFor` records have the shape of §11; `envFor` also returns `operators` and `disabled`. Old-form natives must be adapted (§2).
- `decksOf(job)` is `testsOf(job)`, cached per job object rather than per id.
- Comparisons cost 1 (§12). Calls may be 8 deep (was 6). A position past the end of a shorter array faults (it was clamped).
- `runSheet` and `execOrder` still work synchronously; `runSheet` keeps at most 4,000 stops and then sets `truncated`.

## 14. Where later notation attaches

Each is a new block kind or field, so existing programs keep their meaning; the places are marked `LATER` in `lang.js`:

- **repeat until**: a repeat block with `until: '<comparison>'`, parsed like `stop if`, checked after each pass in `runBlocks`.
- **a loop inside a loop**: a block among a loop's `orders`, run from `runBlocks` with both positions kept.
- **loops over pairs**: `{ kind: 'loop', how: 'pairs', of }`, whose positions `loopInfo` lists as `[i, j]`.
- **conditional steps** (`if a < b: <step>`): parsed in `parseOrder` beside `stop if`, walked in `prep`, skipped in `runBlocks` when the comparison fails.

## 15. Known gaps

- `strict` is checked before the run by `checkOffered`; `env.offered` is not enforced while running, so a product whose shapes are known only at run time is not refused.
- The demo screen lets the player join neighbouring parts by dragging in every job; `checkOffered` refuses joined parts not on `job.parts`, so a strict job would refuse what the screen builds. The screen should use `offeredOf`.
- The step-cap fault has no place (`where` is null).
- A supplied program in the Frames form is charged after it runs; an adapted old one before.
- The tape does not see inside supplied programs; the trace shows a routine's changes to memory late (§8).
- A repeat block runs at most 1,000 passes.
- A call of a tile is one stop, however long the tile runs (GMRES: the whole `arnoldi` call, 2.5 million cycles, is stop 0 of 135). A screen that wants to step inside a tile runs the tile's own job. Slices stay short all the same, since steps inside tiles yield.
- The notation cannot read a number at a computed position, fill a column with its positions, or name "the next row" as a part. The proofs supply small programs for these at no cost (`at(v, k)`, `count(p)`, `gather(b, p, x)`), and rotations go through the built-in `rotaterows` / `rotatecols`.
- An authoring error in one job makes `tilesFor` throw for every job of that list (the message names the job).
- A check that throws gives the player "This test could not be judged: the job's check went wrong."; the cause is in the test verdict's `checkError`.

## 16. Worked examples

`test/fixtures/frames-proofs.js` (the game's STANDING ORDER, TURN and NEAR ONE with their own drivers, checkers and limits; jobs made to break each constraint) and `test/fixtures/frames-gmres.js` (SPAN earns `arnoldi(b, Q, H) → m`, STAIRCASE earns `hessqr(H, Q)`, ONE-WAY FLOW calls both with `dims: { k: 64 }` and its own `apply`; supplied and player versions) are jobs written to this document, with the tests that judge them beside them in `test/frames-judge.test.js` and `test/frames-gmres.test.js`.
