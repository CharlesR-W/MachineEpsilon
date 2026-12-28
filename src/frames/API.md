# Frames engine: the interface

This file states what the screen and the chapter files may rely on. Where this file and the code disagree,
the code is right and this file has a bug. The language itself (every block, part, sign, function, flag and
price, each with an example the tests run) is in `NOTATION.md`; this file is the interface. Changes since the
first prototype are listed in §13. Terms used throughout:

- **step**: one line of a program (`t = x' * y`); **block**: a list of steps run once, a number of times, or once per position of a loop.
- **stop**: a step of the player's own program, numbered from 0 across the whole test. Steps inside tiles and supplied programs are steps but not stops.
- **steps** (`meter.steps`, `run.steps`, `ctx.steps`, `info.steps`, a verdict's `steps`, the step cap): every step at any depth; in a test the judge runs, also one for each driver `ctx.call` (and, without a driver, one for the run of the main routine), as in the old runner. A supplied program counts as part of the step that calls it, or as the driver call's one step.
- **tile**: a program a job earns (`job.routine`), callable by later jobs. **Supplied program**: a JavaScript function a job provides (`job.natives`).
- **cycle**: the unit of time (one addition); **fault**: a run that stops because a step cannot be done or a limit is reached.

## 1. Modules

| file | import from it |
|---|---|
| `kit.js` | `M`, `V`, `N` (parameters), `loop`, `once`, `repeat`, `until`, `pairs` (blocks), `fromGame`, `tableDriver`, `written`, `runWritten`, `gameTests`, `smallTests`, `solveMeasure`, `colOf`, `vecOf`, `matOf`, `withParts`, `figureParts`, `orthoWhere` (a check's named parts, §4) |
| `jobs.js` | `JOBS`, `MAIN_LINE`, `PUBLISHED`, `jobById`, `versionOf`, `tileOf`, `earnerOf`, `dependsOn`, `arraysOf`, `decksOf`, `loadDeck`, `routinesFor`, `envFor`, `measure`, `judge(job, program, saved)` (§11, "What the screen and the saves read") |
| `judge.js` | `testRun`, `judgeJob`, `judgeJobAsync`, `testsOf`, `memOf` |
| `run.js` | `Run`, `Trace`, `Tape`, `tapeText`, `driftOf`, `replayTo`, `openCall` |
| `tiles.js` | `registry`, `tilesFor`, `tilesEarned`, `graph`, `order`, `offeredOf`, `checkOffered`, `programRoutines` |
| `lang.js` | `execSheet`, `callRoutine`, `makeState`, `makeEnv`, `makeMeter`, `FrameError`, `faultMessage`, `COSTS`, `MAX_DEPTH` (8), `runSheet`, `execOrder`, `sheetSize`, `parseOrder`, `signatureOf`, `openedCall`, `ownArray`, `cutBy`, `MAX_PASSES` (1,000,000), `patternOf`, `sparseStoreText`, the part tables (`PARTS`, `JOINS`, `FUNCS`, `partsOf`, `partWords`, `partShape`, …) |
| `native.js` | `adaptNative`, `frameParam` |

Chapter files import only `kit.js`. `kit.js`, `judge.js`, `run.js`, `tiles.js`, `lang.js` and `native.js` use no DOM and no Node-only API.

## 2. The job format

A job is a plain object. The fields of the first prototype:

- `id`, `chapter`, `title`; `P` (decimal digits the machine keeps); `routine` (name of the tile it earns, or null); `earns` (sentence shown on passing).
- `params: [{ name, kind: 'mat'|'vec'|'num', role: 'in'|'out'|'inout'|'scratch', dims, mask }]` (made with `M`, `V`, `N`). This is the job's **memory**. `out` numbers are not loaded from the test. A `scratch` entry the test does not load starts unset (§11, rule 5; `makeState` marks it `arr.unset = { n, m }`).
- `M(name, role, dims, mask, opts)` and `V(name, role, dims, opts)` copy `opts` onto the parameter. The options:
  - `marks: true` on a vector (`V('p', 'out', ['n'], { marks: true })`): a **column of row markers**; each entry holds a row (counted from 0) or nothing yet (§11, rule 7).
  - `symmetric: true` on a masked matrix (`M('A', 'inout', ['n','n'], 'lower', { symmetric: true })`): **half-stored**, one half of a symmetric matrix (§11, rule 8).
  - `tall: true`: the first dimension is "at least". The routine sees the top rows (first entries) of what it is handed, and nothing below them; a triangle rule applies to that top square. No copy and no cycles when the routine only reads it; written, it is copied and its top rows written back. A tall parameter whose first dimension is not among its own other dimensions binds after the other parameters, so that they settle its size. backsolve's U and b are tall.
  - `sparse: true` or `hidden: true` on a full matrix (no mask, no marks; not both): §11, rule 11.
- `task`, `does`, `fresh`, `accept` (texts); `loops` (from `'diag'`, `'rows'`, `'cols'`, `'entries'`, `'repeat'`, `'once'`, `'pairs'` (loops over pairs of rows of a square matrix), `'until'` (repeat until)); `nesting` (true: one level of blocks inside blocks); `ranges` (true: loops may skip their first or last position); `signs`, `funcs`, `parts` (extra palette entries); `products` (allowed matrix products; omitted: all); `tiles` (names offered; omitted: every tile earned by an earlier job).
- `tests()` → `[{ name, dims: { n, … }, inputs: { name: number | number[] | number[][] } }]`, made once per job object.
- `measure(test, state)` → the error as a number; a test passes when it is at most `tol` (default 0.03). `words`; `reference` (a program that passes); `maxCost` (cycle cap per test); `solutions` (programs `scripts/frames-check.mjs` judges).

Fields added this round (all optional):

| field | meaning |
|---|---|
| `routines: [{ name, params, returns: ['c','s'] }]` | Several routines. `params` stays the memory; each routine sees only its own parameters, its named numbers and its temporaries. |
| `driver: function*(ctx, test)` | Runs the test as the old game does (§4). Without it, the job's main routine runs once on memory. |
| `check(test, mem, info)` | Judges a finished test as the old game does (§4). Without it, `measure` judges. |
| `explain(test, state)` → parts | With `measure` only: on a failing test, the requirements the measure stands for, as a check's `parts` (§4). Never changes the verdict; if it throws, `partsError` says so. `fromGame(src, tol, { parts })` sets it (with `full`, it wraps the game's check instead: `withParts`). |
| `limits: { size, cycles, cyclesPerTest, registers, stepsPerTest, stepsStated, calls: { name: n } }` | Limits as in `src/engine/runner.js` (§5). |
| `allowance(dims, test)` → cycles | A test's allowance (§5). |
| `disabled: ['/', 'sqrt', 'max', tileName, …]` | Signs, functions and tiles that fault when used, also inside tiles called from this job; also `'wide'`, `'nesting'`, `'pairs'`, `'until'`. `offeredOf` leaves them out of the palette. |
| `earnsTiles: ['lufactor', 'lusolve']` | Several tiles from one job: each named routine becomes a tile. It must begin with `routine`; each name must be one of `routines` and have a reference. `tilesEarned(job)` (tiles.js) → `earnsTiles ?? [routine]`. A job whose `tiles` list names only some of them is offered only those. |
| `version: 2` | A whole number from 1 (default 1); a save made under an older version is stale (`versionOf`). |
| `strict: true` | Refuse, before running, any use the palette does not offer (§5). |
| `dims: { k: 64 }` | Sizes for dimension names a test does not set. |
| `costs: { compare: 0, '/': 10 }` | Overrides entries of the cost table (§12) for this job; `add`, `sub`, `mul`, `div`, `cmp` are accepted as names. |
| `table: { by, limit }` | How `ctx.keep` rows are thinned in the verdict (default: by `error`, at most 2,000 rows). |

Per test, also optional: `cycleCap`, `stepCap`, `calls: { name: n }`, `allowance` (a number).

`natives: { name: record }` gives supplied programs in either form:

- **Frames form**: `{ params, returns?, does, operator?, native(sub, env, info) → cycles }`. `sub` holds the bound parameters (`sub.arrays[name]`, `sub.scal[name]` as machine numbers); the program writes its results into `sub.scal`. `info = { name, binds, state, env }`. The returned cycles are charged after it runs. `returns` defaults to the names of its `out` number parameters.
- **Old game form**: `{ params, cost(io), run(io) }` (`src/engine/API.md` §10.7). Wrap it with `adaptNative(name, record, { operator })`; `fromGame(src, tol, { full: true })` does so for every native of a game job. Its cost is charged before `run`, so the cycle cap faults before anything is written.
- `operator: true` (the default for adapted records) means a call of that name, wherever it is made (also inside a tile), runs the *running* job's program of that name. A job that has none gives the fault `no-operator`.
- In a job with a hidden matrix (a parameter with `hidden: true`), the job's own `natives.apply` is **sealed**: not offered as a routine. `tilesFor` puts it only in `operators.apply`, with `sealed: '<matrix name>'`. It runs only for a product such as `A * x` (one call each, counted as `apply`); calling it by name, from a step or a driver, is the `notation` fault "A is hidden, so apply cannot be called by name: it is how the job works out A * x. Write A * x instead, as in w = A * x".
- `written(params, does, sheet)` (kit.js) is a supplied program written in Frames. Run by a test it shares the test's meter and env (the env keeps `judge`), so its steps are charged once and a hidden product inside it (`A * x`) runs the job's `apply`, charged and counted like the player's.

**A prototype-format job** (no `limits`): the cycle cap of a test is `job.maxCost`, or no cap. There is no step cap, call quota, register limit, allowance, size limit or time limit, and the per-test `cycleCap`, `stepCap`, `calls` and `allowance` are ignored. `disabled`, `strict`, `costs`, `dims`, `products`, `driver` and `check` apply, since they are job-level. `fromGame(src, tol)` with two arguments gives such a job; `{ full: true }` adds `limits` (`{}` when the game job has none), `allowance`, `driver`, `check`, `table`, `disabled` (a copy) and the adapted `natives`. A game job without `limits` gives `maxCost` undefined: no cap.

- `fromGame(src, tol, { full: true, calls: { factor: 'lufactor' } })` renames the routines the game's driver calls (`ctx.call('factor')` runs `lufactor`; GROWTH: `grow` → `main`; TEN TO THE K: `expo` → `exp`). The driver is otherwise unchanged.
- **Table jobs.** `fromGame(src, tol, { full: true })` gives a game table job its driver (the game's `tableDriver`: one call per value, a row per value, a per-value allowance of cycles and steps), its check (the game's `sweep`, which names the worst value: "Worst at a = 0.9006: x = 1.099, 1/a = 1.11. 3.4× the tolerance"), its decks with every value, and each deck's `cycleCap`/`stepCap` (values × per-value allowance). The verdict's `table` holds `{ total, rows }` (rows thinned for display by `job.table`). A value over its allowance fails the test with `driverFailure` "Value X took N cycles; at most C are allowed" (broken `error`).
- `tableDriver({ routine, values: (test) => [...], cycles, steps?, format, row: (x, results) => ({ at, value, error }) })` is re-exported from kit.js for a job that writes its own driver (EVEN ERROR).

## 3. The program format

A **sheet** is a list of blocks; a **program** is a sheet or `{ [routineName]: sheet }`. A bare sheet is the job's main routine (`job.routine ?? job.routines[0].name ?? 'main'`); `programRoutines(job, program)` gives the map.

```js
{ kind: 'loop', of: 'A', how: 'diag' | 'rows' | 'cols' | 'pairs', dir: 'fwd' | 'back', range: 'all' | 'butFirst' | 'butLast', orders }
{ kind: 'repeat', times: 20, orders }      // a whole number 0..1,000,000 (MAX_PASSES)
{ kind: 'repeat', times: null, orders }    // repeat until: needs a stop if of its own; gives up after 1,000,000 passes (fault 'runaway')
{ kind: 'once', orders }
```

An entry of a loop's or a repeat's `orders` may be a loop or a repeat (one level; never `once`): it runs whole at its place on each outer pass, and its `stop if` ends only itself. A loop inside a loop must run over a different dimension. A loop over pairs runs over a square matrix, every pair (i, j), i < j, in order (`range` must be `'all'`). `sheetSize` counts an inner block's header as one more step.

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
- `onTest(verdict, i)` is called after each test; `between(i, verdict)`, if given, is called and awaited after it, before the next test starts (a screen can pause the judging there). `judgeJobAsync` gives the event loop a turn every `sliceMs` milliseconds and between tests. When `signal` is aborted it stops the running test; the verdict then has `cancelled: true`, `ok: false` and the tests judged so far.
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

- `call` in the positional form lists the `in`, `out` and `inout` parameters only, as a step does, and makes the routine's working arrays afresh. A list with the working arrays too throws ("Frames: dbl takes 2 arguments (dbl(x, y)), and the call gives 3: its working arrays (w) are its own, not passed").
- With named bindings, a working array is **lent** from memory when the bindings name it or memory has an array of that name, and is made afresh otherwise. This is kept on purpose (game drivers depend on it, and the job's main routine works in memory's `scratch`, which the screen shows); it is the only way a working array is ever lent.
- `read`, `array` and the checker's `mem` read unset entries as 0; `load` stores every entry.
- A column of row markers reads as ints (the row, from 0), −1 for none; `load` takes the same and throws on anything else. `array(name).get(i)` and the checker's `mem` give the same ints.
- A hidden matrix: `read(name)` and `array(name)` give undefined; `load` throws. `load` into a sparse matrix recomputes its pattern.

**Check** (`job.check(test, mem, info)`). `mem` is memory as plain numbers (temporaries left out). `info = { loaded, result, p, dims, cycles, steps, finished, calls, returns, state, table, published }`: `loaded` is memory before the run; `result` is the driver's return value, or, without a driver, the main routine's results as JS numbers (null where unset); `calls` counts every call by name; `returns` counts the driver's `ctx.call`s by name; `table` and `published` are frozen. It returns `true`, `false` or an object with at least one of: a boolean `ok`; a number `error` ≥ 0 (Infinity allowed); `quantity` and `tolerance`, both finite and ≥ 0; `label` and `message` may go beside them. The error is `error`, else `quantity / tolerance`, else 0 or Infinity by `ok`; errors up to 1 + 8ε count as 1. A test passes when `ok !== false` and the error is at most 1. A check that throws or returns anything else (nothing, `{}`, an array, a Promise, only misspelt fields, `ok` that is not a boolean, a negative or NaN number, `quantity` without `tolerance`) does not pass: the player reads "This test could not be judged: the job's check went wrong." and `checkError` says why (`invalid check verdict: …` or `check failed: …`).

**Parts** (optional, with a check of several requirements): `parts: [{ name, error, where? }]`, one per requirement, `name` the requirement in plain words ("the columns of Q must be orthonormal"), `error` its own error ÷ its allowance (≥ 0, Infinity allowed), `where` a string or `{ rows | columns | entries: [i, …] (from 0), of? }`. They only *explain* the verdict: the error and pass/fail come from `ok`/`error`/`quantity` as above and never from the parts. A malformed part (no name, an error that is negative, NaN or not a number, an empty or non-integer `where` list) or a `parts` that is not an array is dropped and named in the test's `partsError` (`parts[2]: …`, `parts is not an array`); a passing test stays passing. The screen names the worst part over 1: "Failed: the columns of Q must be orthonormal; in columns 2 and 10 the error is 110× the allowance." (counted from 1). kit `figureParts(names)` turns a game check's `figures` (its own measures over their tolerances, in order) into parts; `withParts(check, parts)` adds them to a check; `orthoWhere(Q, m)` is the pair of columns of Q furthest from orthonormal.

## 5. Constraints

Precedence follows `src/engine/runner.js`: strict is checked before the run; during the run the first limit met
stops it; the allowance is judged when the run is over; size and time over the whole job. Of these, only
strict, disabled and `job.maxCost` apply to a prototype-format job.

| constraint | where it is set | when broken |
|---|---|---|
| strict | `job.strict` | before running: the first use not offered; fault `not-offered` or `disabled`, 0 cycles |
| disabled | `job.disabled` | fault `disabled` at the use |
| step cap | `test.stepCap`, else `limits.stepsPerTest`; steps at any depth, plus one per driver call (see **steps** at the top), plus one per inner block that ran no step (`meter.idle`, §13 fixeng) | fault `step-cap` after the step that is one too many; a driver call that is one too many faults before its routine starts; `limits.stepsStated` picks the wording |
| cycle cap | `test.cycleCap`, else 5 × allowance, else `limits.cyclesPerTest`, else `job.maxCost`, else 10⁹ | fault `cycle-cap`, before the step that would pass it is computed |
| call quota | `test.calls[name]`, else `limits.calls[name]`; every call in the test, whoever makes it | fault `call-quota` at the call one too many |
| registers | `limits.registers` | fault `registers` when a number, a temporary or a working array would pass R (§11, rule 3) |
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
  result, table: null | { total, rows, worst, over }, published,   // worst: the 8 rows with the largest |error| (by job.table.by), largest first, from every row; over: rows with |error| > job.tol (null without a numeric tol); both counted before thinning
  quantity, tolerance, label, checkError?, overAllowance?, driverFailure?,
  parts?, partsError?,   // a check's (or explain's) named requirements and what was wrong with malformed ones (§4)
}
JobVerdict = { ok, tests, decks /* = tests */, time, size, error, broken: [], message,
               limits: { size, cycles, cyclesPerTest }, cancelled }
```

`broken` per test: a fault of kind `cycle-cap`, `call-quota`, `disabled`, `registers`, `step-cap`, `not-offered` or `cancelled` gives that kind; any other fault gives `'fault'`; `ctx.fail` or a failed check gives `'error'`; over the allowance gives `'allowance'`. The job's `broken` lists the tests' values once each, then `'size'`, `'time'`, `'cancelled'`.

Messages: a test that passes says "Passed in 36 cycles."; a failed check says "The answer is off by 2.5 times what is allowed.", or, when the error is not finite, "The answer does not pass this test." (with `check`) or "The answer could not be measured: a result is missing or is not a finite number." (with `measure`); over the allowance, "130 cycles, over this test's allowance of 120." comes first. A job says "Passed every test: 3212 cycles in all, 9 steps.", else its parts joined by spaces: `On the test "n = 7": <test message>`, "The program has 9 steps, and this job allows at most 5.", "The tests took 6630 cycles in all, and this job allows at most 1000.", or "The run was stopped.". The screen does not show these test messages as they are: the adapter's `resultText(v)` words each test once, starting "Passed" or "Failed: ", with the error as "N× the allowance" (error ÷ allowance, `fmtTimes` in `src/ui/format.js`): "Passed in 4,704 cycles; the error is 0.0093× the allowance.", "Failed: this test used up its limit of 1,000 cycles.", a fault's sentence, a named part (§4), else "Failed: the error is 88× the allowance." with the check's own message after it, its old "× the tolerance" clause left out.

## 7. Faults

A fault is a `FrameError` (`lang.js`) with `kind`, `detail` (the reason, capitalised), `where` and `trail`; `message` is composed by `faultMessage` as `place: inside T (place in T): … : reason`. The place is "Step s of the loop over the rows of A, at row k" (or diagonal entry, entry, column; "on pass p" in a repeat block; "Step s of block b" for steps outside a loop; "Block b (…)" for the block as a whole), prefixed "In routine, " inside one of the player's own routines. Numbers count from 1. A trail longer than four tiles keeps the first two and the last, with "…" between. In a verdict, `where` is `{ routine, block, step, position }` counting from 0 (`step` null for a block as a whole, `position` null outside a loop), or null. Inside a block inside a block the place is the inner place, then ", inside " and the outer one: "Step 2 of the loop over the entries of w, at entry 3, inside the loop over the entries of v, at entry 1"; a loop over pairs is at "rows 2 and 5". `where` then also has `inner: { step, position }`.

`detail` starts with a capital and has no full stop; after the place, `faultMessage` lowers the first letter of a leading ordinary word ("Division", "Nothing", "A column") but not of an array name ("W has…", "A is…", "A.here…"): "Division is switched off in this job" becomes "Step 1 of block 1: division is switched off in this job". A detail that begins with a function or program name keeps its case ("sqrt is switched off in this job").

Messages from the tests (`message`), or, in italics, the form:

| kind | example |
|---|---|
| `arithmetic` | Step 2 of the loop over the columns of Q, at column 2: division by zero: first(Q.here) is 0 |
| `notation` | Step 1 of the loop over the diagonal of H, at diagonal entry 3: Q has only 2 columns, so Q.here does not exist at this position |
| `notation` | Step 1 of block 1: shape wants H to have k+1 rows; Q makes k 2, so that is 3, and H has 2 |
| `notation` (in a supplied program) | Step 1 of block 1: inside poke: entry 6 is outside x, which has 2 entries |
| `registers` | Step 3 of block 1: not enough registers: c would be one more number, and this job's machine has 2 registers beyond its memory, all in use (a, b). Reuse a name, or keep numbers in the job's memory |
| `registers` (a tile's working array) | Step 1 of block 1: inside big: not enough registers: the working array w would take 3 numbers, and this job's machine has 3 registers beyond its memory, 1 in use (1 in main). Hold fewer numbers of your own when you call big |
| `notation` (unset) | Step 2 of block 1: entries 2 and 3 of w have nothing stored in them yet |
| `notation` (call) | Step 1 of block 1: dominant takes 2 things here: A, v |
| `notation` (call listing working arrays) | Step 1 of block 1: dbl takes 2 things here: x, y. Its working array w is its own and is not passed ("Its working arrays w, r are …" for several) |
| `notation` (hidden matrix) | Step 1 of block 1: A is hidden, so apply cannot be called by name: it is how the job works out A * x. Write A * x instead, as in w = A * x |
| `notation` (tall) | backsolve wants U to have at least as many rows as columns: H has 3 rows and 5 columns; backsolve wants b to have at least 3 entries; U makes n 3, and g has 2 |
| `call-quota` | Step 3 of block 1: inside twice (step 2 of block 1): at most 3 products with A (calls of apply) are allowed in one test, and this is number 4 |
| `cycle-cap` | In near, step 1 of the repeat block, on pass 20: over the limit of 20 cycles for one test |
| `cycle-cap` (cap from allowance) | *place: over the limit of 5A cycles for one test, five times this test's allowance of A* |
| `step-cap` | Over the step limit for this job: at most 1 step on this test (with `stepsStated`; else "Over the limit of N steps for one test"; no place) |
| `disabled` | Step 3 of block 1: sqrt is switched off in this job |
| `not-offered` | In rotate, block 1 is a loop over the entries of x, which this job does not offer. |
| `no-operator` | *place: inside refine (place): this job supplies no apply for refine to use* ("This job supplies no apply" in the player's own program) |
| `depth` | *place: …: programs call each other without end* (a call more than 8 deep) |
| `cancelled` | The run was stopped |
| `runaway` | Block 2 (the repeat block), on pass 1000000: this repeat has run 1000000 times without stopping |

`gameKind` keeps an old supplied program's own kind (`divide-by-zero`, `index`, …). Fault messages end without a full stop; strict refusals, limit and verdict sentences end with one. A screen that already shows the place shows `faultMessage({ detail, trail, where: null })`. An Error that is not a `FrameError` or machine fault is a bug in a job or the engine: it is thrown, not kept.

## 8. Running, the trace, replay

```js
const run = testRun(job, program, test, { trace: { from: 0, max: 4000, maxCells: 200000 } });
run.advance();                       // one step; or { steps, stops, ms }
run.finish(); await run.finishAsync({ sliceMs: 8, signal, onSlice });
run.cancel();
```

- `run.status` is `'ready'`, `'paused'`, `'done'`, `'fault'` or `'cancelled'`; `run.running` is true for the first two. Also `cycles`, `steps`, `stops`, `calls`, `fault`, `result`, `trace`, `tape`, `state`.
- **The unit of slicing is the step.** `advance({ ms })` reads the clock every 16 steps or every 8,192 cycles and stops after the step that crosses the time; it cannot stop inside a step. The longest step measured is 18,432 cycles, 1.4–1.6 ms (ONE-WAY FLOW, ch08: GMRES at k = 64 on the 144-entry plate; the step `w -= Q.hereLeft * d` inside `arnoldi`, at the last column; each whole test, 2,772,513 cycles, runs untraced in 0.26–0.34 s; §16), so a slice of 8 ms overruns by a few milliseconds at most. A harder stop needs the run in a Worker, ended with `terminate()`.
- `run.trace` (`Trace`) keeps a window of stops: `from`, `to` (one past the last kept), `count`, `records`, `at(i)` (a record or null), `stateAt(i)` (a fresh copy of memory after stop i, for i in `[from − 1, to)`, else a RangeError). It closes after `max` stops or `maxCells` changed cells. A record is `{ i, routine, depth, b, o, k, pass, cycles, cost, note, explain, reads, writes, shape, stop, numbers, temps, changes, drift? }`; `changes` are `{ kind: 'cell', name, i, j, old, new }`, `{ kind: 'number' | 'mark', name, old, new }` or `{ kind: 'array', name, old, new }`.
- **Explanation text** (`note`, `explain`) is made only for traced stops, and a step makes at most `TEXT_BUDGET` (100,000, `lang.js`) characters of it in full. Past that an entry is written with its operands shown by their values (`0.0000893 × 0.500000 + 0.0000893 × 0.250000`), or, when that is over 2,000 characters, as its own value; a text is never cut inside an expression. A traced step of 30 products of 2 × 2 matrices (360 cycles) takes about 10 ms.
- A record inside an inner block keeps the outer `b`, `o` (the inner block's place among the outer steps), `k` and `pass`, and adds `inner: { o, k, pass }` (`o` −1 on arriving in it). A loop over pairs adds `k2`, the second row. A traced record has `cuts: { name: { mode, k, k2 } }`, how the running loops cut each array (null outside a loop). `runSheet` stops carry `inner` and `k2` the same way.
- In a column of row markers a cell is a JS int (row from 0) or null, never a machine number; a store into one explains as `row k+1`. A write into a half-stored array across its diagonal has `half: 'lower' | 'upper'` in its `writes` entry, and `explain` has only the kept entries. A hidden matrix has no cells in the trace; a product with it adds the note `apply ran for A × …: N cycles` and no read of A.
- Memory in a trace is the test's top-level memory. A step inside one of the player's routines shows there once its effect reaches caller memory: whole arrays at once, parts when the routine returns. `numbers` holds that routine's own numbers.
- `replayTo(makeRun, i, { from = i, max, maxCells })` calls `makeRun(traceOptions)` for a fresh run and stops it after stop i, so any stop can be inspected without keeping the whole trace: `replayTo((t) => testRun(job, program, test, { trace: t }), 900)`.
- **Opening a call** (`openCall`, run.js): `openCall(makeRun, i, { which = 0, trace = true, tape, drift })` gives the call of a tile (or of one of the player's own routines) made at stop i as a Run of its own, for the screen to show what happens inside it. `makeRun` is as for `replayTo`; it is run again, untraced, as far as stop i, where the call is caught as it is about to run, and then cancelled. `which` is the call's place among the calls of that step, from 0 (`x = f(u) + g(v)` has two). The new Run is not started; it runs the called program on exactly what it was handed (same digits, costs, switched-off operations and job operators; working arrays made afresh), its stops are the program's own steps, it is traced as asked, and `run.call = { name, stop: i, which, sheet, params, returns, own }` (`sheet`: the called program's blocks, for drawing it; `params`: its parameters; `returns`: the names of its results in order; `own`: one of the player's own routines). Its cycles count from 0 and it has no cycle ceiling, call quotas or register limit. When done, `run.result.returns` holds the program's results in order. null when stop i makes no such call (or the run ended before it) or the program is a supplied one. It nests: `openCall((t) => openCall(makeRun, i, { trace: t }), j)`. Built from `env.hooks.call(stop, n, name)` (lang.js; called for each call a step of the player's own program is about to make) and `openedCall(held)`.
- **A step that faults is a stop.** The trace adds a last record for it, with `fault` (the FrameError) and memory as the step left it; `run.stops` does not count it, and `run.faultStop` is its index (`run.stops` when the run ended in a fault, else −1). A fault found before any step (an empty block, a strict refusal) is stop 0. A FrameError's `top` (the outermost place, for a fault inside a tile) also has `routine`.
- A change `{ kind: 'unset', name, old, new }` (copies of the array's unset mask, a `Uint8Array` or null) records entries of working space getting a value; `stateAt` and replay apply it, so an unset entry stays unset in every copy of memory.
- Speed: 0.07–0.12 µs per cycle without a trace; 0.2–5 µs with one; 0.08 with a tape; 0.28 with trace and drift.

## 9. Tape

`testRun(…, { tape: true | { from = 0, max = 2000 } })` → `run.tape`: `entries`, `count` (operations so far), `to`, `at(i)`. An entry is `{ i, stop, op, a, b, result, wide }` with machine numbers (`b` null for `sqrt`) for every `+ − × / sqrt` at any depth, including tiles and `rotaterows`; `stop` is the stop it belongs to. `wide` is true for an operation inside `wide(…)`, whose `result` keeps twice the machine's digits; the single rounding to P at the end of `wide` is not an operation (it shows in the step's explanation). `tapeText(entry, P)` → `{ a, b, exact, result }` as text, `exact` being the unrounded result (for a `wide` entry worked out to 2P digits). An `env.hooks.op` hook is called as `op(op, a, b, result, wide)`; the fifth argument is `true` inside `wide` and absent otherwise. A supplied program's operations are not on the tape (its cycles are still charged).

## 10. Drift

`testRun(…, { trace, drift: true })` puts `drift: { array: worst }` in every trace record, where worst = max |machine − shadow| over the array. `driftOf(state)` → `{ name: { worst, at: [i, j], rel } }`, `rel` being worst / the largest |entry|. The shadow is a float64 that follows the same operations without the machine's rounding. It is not exact where: numbers read in (inputs, literals, a driver's `load`) start with shadow = machine value; comparisons, `argmax` and `stop if` follow the machine, so the shadow takes the machine's path; a supplied program keeps the shadow only if it computes with the machine's operations; float64 itself rounds at about 1e-16 relative. Arrays with `marks` or `hidden` have no drift (`driftOf` skips them).

## 11. Tiles and notation

**Tiles.** `registry(jobs)` checks the list once and records authoring errors instead of throwing. It returns `{ jobs, earners, problems, before, offers, earnerOf, problemOf, sound, withheld, find }`:

- `problems`: `[{ id, message }]`, one per job set aside. Authoring errors: two jobs with one id (the later one), a tile name earned by two jobs (tile names are unique: the later earner), a tile or supplied program named like a word of the language, routines lacking the job's tile, a reference without it, a supplied program with neither native nor run, a `tiles` list that is not a list or names a tile no job earns, references that call each other in a circle (the first job of the circle), e.g. "refine: tiles call each other in a circle: refine → solve → refine (jobs refine, solve). A tile may not call itself, directly or through other tiles."
- `problemOf(job)` → its message or null. `sound(job)` returns the job, or throws an Error whose message starts with its id; `tilesFor`, `offeredOf`, `order` and judging a set-aside job throw so. Every other job of the list works.
- A set-aside job's tile is not offered to other jobs. `withheld` maps such a tile's name to `{ id, message }`, and a program calling it gets the fault "No program is called X", to which the judge adds ": {id}, which earns it, has an authoring error ({message})".
- A job's own supplied program (`natives`) shadows a tile of the same name inside that job: the job calls its supplied program, and the call is no edge of the graph (IN PLACE and OVERSHOOT, ch06, keep their own `backsolve`, priced by A's pattern, beside TRIANGLE's tile). Elsewhere the name is the tile.

`tilesFor(job, saved, jobs)` → `{ routines, operators }`: each offered tile as `{ name, params, returns, sheet, program, job, mine, supplied, operator, does, signature, sizes, inner() }` (the player's accepted program, else the job's reference), then the job's supplied programs (their own fields with `name`, `params`, `returns`, `job`, `mine: false`, `supplied: true`, `operator`, `does`, `signature`, `sizes`; no `sheet`, `program` or `inner`), except, in a job with a hidden matrix, its `apply`, which is in `operators` only, marked `sealed` (§2). `operators` holds the job's supplied programs with `operator: true`. `signature` is the call as text (`'lam = dominant(A, v)'`) and `sizes` each parameter's size in words (below). A tile is earned from the latest job before this one with that `routine` (or `earnsTiles`), else the first after it. Inside a tile, what it may call is what its own job offers (`inner()`), plus the other routines of its own program when it has several (callable only there), plus the running job's operators. The running job's `disabled` applies inside tiles; the tile's own job's does not, nor do `products`; the running job's `registers` count the whole stack, tiles included (rule 3). `graph(jobs, saved)` and `order(job, jobs, saved, program)` give the calls between tiles, dependencies first.

**The palette.** `offeredOf(job, jobs)` → `{ signs, funcs, parts, loops: { over, kinds, ranges, nesting? }, products, tiles, disabled }` is the palette, for the screen and the judge. Signs and functions are gathered from every job so far (with `'stop if'` among the signs); `loops.over` lists `{ of, how }` (with `how: 'pairs'` for a square matrix when offered); `loops.nesting` is `true` when the job offers nesting (absent otherwise). Everything in `job.disabled` is left out. **The screen must take its palette from `offeredOf(job, jobs)`, not from the job's own fields or a copy of them**: today's UI copy shows `sqrt` on jobs that switch it off, and the player would build steps the job refuses. `checkOffered(job, program, jobs)` lists uses outside it as `[{ routine, block, step, what, kind, message }]` without running (an entry inside an inner block also has `inner`, its step there).

**What the screen and the saves read** (`jobs.js`):

| export | what it is |
|---|---|
| `MAIN_LINE` | the ids of the main line, in the order they are played |
| `PUBLISHED` | every job as the game lists it, in `JOBS` order, frozen: `{ id, chapter, title, main, hidden, frames: true }` (`hidden`: chapter 10, judged but not shown yet) |
| `versionOf(id)` | `job.version`, a whole number; 1 when not given or for an unknown id. A save made under an older version is stale |
| `tileOf(id)` | the tile a job earns, or null (also for an unknown id) |
| `earnerOf(name)` | the id of the job that earns a tile, or null (tile names are unique; a job set aside by the registry earns nothing) |
| `dependsOn(id)` | the ids of the jobs whose tiles this job can call, transitively (offered, not only called), dependencies first, without repeats, never the job itself; `[]` for an unknown id. A fresh array each time |

Caches are keyed by job objects or by registry, never by job id, so a job list made in a test cannot read another list's results.

Notation rules (each with examples in `NOTATION.md`):

1. **Temporaries.** `t = <column or matrix>` with a name not in use makes an array local to the routine run. A row is refused ("a temporary is a column or a matrix, and this is a row of 2: turn it with ' first, as in r = (…)'"). A later `t = …` on the whole of it may change its size. A dimension of the value that spans a whole named dimension keeps the name (elementwise operations keep names; a product takes rows from the left and columns from the right; `'` swaps them); otherwise it has no name, and the temporary can be used only whole. Temporaries are not memory: the checker and `memOf` leave them out; the trace has them as `temps`.
2. **Dimensions and the cut rule.** A dimension is a name, a whole number, or `name+1` / `name-1`. `job.dims` gives defaults. A call works out names from its arguments' sizes and faults on a mismatch. A position past the end of a shorter array is a fault when a step uses it. A loop cuts every array whose dimension has the looped dimension's base name (`k+1` is cut with `k`):
   - Along the diagonal: a matrix with the name on both dimensions is cut both ways, with the parts `X.row` and `X.col` (its whole current row and column).
   - Over the rows of a matrix that has the name on both dimensions: other arrays are cut by rows if their rows have it, else by columns. Over the columns, the mirror image.
   - Beside a loop over an array without the name on both dimensions: a matrix that has it on both is cut both ways.
   - In a block inside a block: an array cut by rows by one loop and by columns by the other is cut both ways. A loop over pairs and another cut on one array is a fault when a step uses a part of it.
   - `cutBy(how, set, kind, d0, d1, isA, squareA)` (lang.js) is the one copy of the rule; tiles.js uses it. A shape fault says how the loop cut the array.
3. **Registers.**
   - With `limits.registers = R`, the program holds at most R numbers at one time beyond the job's memory, across the whole call stack (the player's routines and tiles; supplied programs hold none).
   - A new named number or row marker counts 1. A temporary counts its entries (growing takes more, shrinking gives back). A routine's private working arrays count their entries while it runs.
   - Names in memory, parameters, a routine's own results (`returns`, or its `out` numbers) and working arrays lent by a driver's named `ctx.call` (§4) are free. A routine's registers come back when its run ends.
   - The fault (kind `registers`) says what would not fit, R, and what holds the registers now: the running routine's names, temporaries with their sizes, and the other routines by count ("1 in main").
4. **Working arrays and the short call.**
   - A call lists a routine's `in`, `out` and `inout` parameters only: `lam = dominant(A, v)`. `signatureOf(rec, name)` (lang.js) → `{ ins, all, scratch, rets, legacy, text, sizes }`. `sizes` maps each parameter to its size in words for the screen: `{ U: 'n or more rows, n columns', b: 'n or more entries', x: 'n entries', A: 'n rows, n columns, kept sparse', B: 'n rows, n columns, hidden (only multiplied by columns)' }` (`'a number'` for a number). Tile records carry `signature` (the text) and `sizes`; their `params` carry `tall`, `sparse`, `hidden` where set.
   - Each call makes the `scratch` parameters afresh, unset. Their sizes come from the dimensions the arguments settle, else from the `dims` of the tile's job (for the player's own routines, the test's `dims` over `job.dims`, `env.dims`), else it is a fault ("The working array w needs a size for k, and nothing in the call settles it"). They vanish on return. The main routine's working arrays are memory's `scratch` entries.
   - Any other number of arguments faults: "dominant takes 2 things here: A, v". A call that lists the working arrays too (the old call form, as many arguments as all the parameters) gets the reason added: "dbl takes 2 things here: x, y. Its working array w is its own and is not passed" ("Its working arrays w, r are its own and are not passed" for several). A step never lends its arrays to a routine; only a driver's named `ctx.call` does (§4).
5. **Unset entries.**
   - A private working array, and a memory `scratch` entry the test does not load, start with nothing stored (`arr.unset = { n, m }`, m one byte per entry). They hold 0 meanwhile.
   - A step that reads an unset entry faults (kind `notation`): "Nothing has been stored in w yet", "Entry 3 of w has nothing stored in it yet", "Entries 2, 3, 4 and 3 others of w …", "W has nothing stored yet at row 1, column 2; …". A rotation names every gap in both of its lines.
   - Writing stores exactly the entries written. Drivers, checkers, supplied programs, the trace and the screen read 0. `ctx.load` stores every entry. When a supplied program returns, its `out`, `inout` and `scratch` arrays count as fully stored. `out` and `inout` arrays are never unset.
6. **`in` arrays.** An `in` argument passed whole is shared with the caller (`cow: true`) until the routine first writes it; then the routine gets its own copy (`ownArray(arr)`). The caller never sees the write. An `in` argument also passed as `out` or `inout` in the same call is copied before the call. A Frames-form supplied program gets its `in` arrays copied before it runs; an adapted old-form one copies on its first `set`.
7. **Row markers.** In a column of row markers each entry holds a row marker or nothing. `p.here = argmax(…)`, `= here`, `= next`, `= i`, `= q.here` store one; `p.here`, `first(p.below)` read one (as a row for `swaprows`, or into a name). Markers are not numbers: arithmetic, comparisons, storing a number into p or a marker into a number array, and parts of p of more than one entry fault. A call binds p only to a parameter with `marks: true`, and the other way round.
8. **Half-stored symmetric arrays.** Parts of A wholly in the kept half work as usual. The missing half cannot be read or written (the fault names the mirror part). A step that stores into a part of A across its diagonal works out, charges and writes only its kept entries, and may read parts across the diagonal of A or of another symmetric array; a value that would need a missing entry anywhere else (a product operand, `max`, a turned part whose kept half is the missing one) faults. A diagonal block (or A whole) may be handed to a parameter that keeps the same half of a symmetric array; A whole also to a plain triangle of the same mask.
9. **wide.** `wide(<formula>)` works the formula out with twice the machine's digits (2P) and rounds each entry once to P. Numbers read in keep their P digits. It may stand anywhere a value may, with any shape, and is offered through `job.funcs` (`'wide'`, a reserved word). A program call or a second `wide` inside it is a fault when the step is read. Machines of more than 7 digits fault ("wide needs twice this machine's 8 digits, and works only on machines of at most 7 digits"). `disabled: ['wide']` switches it off, also inside tiles.
10. **identity in arithmetic.** A multiple of `identity` (`s * identity`, `identity * s`, `-identity`) may be added to or taken from a square matrix: `F = A - mu * identity`, `A -= c * identity`, `2 * identity - A`. Its size comes from the block. `Q = s * identity` stores s on the diagonal. Every other use faults with "identity can be stored whole into a square matrix, as in Q = identity, or a multiple of it added to or taken from a square matrix, as in F = A - mu * identity"; a partner that is not a square matrix with "identity is added to or taken from a square matrix, and this is a column of 2".
11. **Sparse and hidden matrices.**
    - *sparse*: `makeState` stores `arr.sparse = { rows, cols, inP }` = `patternOf(d, r, c)`: the pattern by rows and by columns (`{ rp, ci, w }`, CSR-style, `w` = fullest line) and `inP[i*c+j]` = 1 inside it. Products with the array whole cost w mul + (w−1) add per result entry and read only stored entries. Entries read and store as usual; a nonzero store outside the pattern faults with `sparseStoreText(name, i, j)` (also used by a native's `arr.set`). Other arithmetic with A whole faults ("A is kept sparse: it can multiply a column or a matrix (as in A * u or A' * u), be handed whole to a program, or be copied whole (as in F = A). Other arithmetic needs a copy").
    - *hidden*: the array is `{ hidden: true, d: [] }`. `A * column` runs the job's operator `apply` (via `invoke`, at its price, one call against `test.calls.apply`). Anything else faults ("A is hidden: its entries cannot be read. It can only multiply a column, as in A * u, or be handed whole to a program"). The job's `apply` is sealed: it cannot be called by name (§2). `memOf` omits hidden arrays (§4 for `ctx`). Native (old-sheet) tiles refuse a hidden argument.
12. **Several results and lone calls.** `c, s = givens(a, b)` stores a routine's results in order, only with `=`. A call alone as a step is for a routine that gives no number; one that gives a number faults ("norm gives 1 number: store it with \"r = norm(…)\"").

**Settled tile interfaces (chapters 4–5).** `c, s = givens(a, b)` (TURN): c·a + s·b = r, c·b − s·a = 0, c² + s² = 1; c = 1, s = 0 when b = 0. `alpha, beta = mirror(x, v)` (MIRROR): H = I − beta·v·vᵀ sends x to (alpha, 0, …); for x = 0 it returns alpha = 0, beta = 0 and a v whose first entry is not zero (the reference gives (1, 0, …, 0)). `hessenbergQR(H, g)` (STAIRCASE): H inout, (k+1)×k; g inout, k+1 entries; afterwards H's top k rows are upper triangular and the last entry of g is ± the residual. `householderQR(A, beta, b)`, `gramSchmidt(A, Q, R)`, `leastSquares(A, b, x)`, `norm(x)`, `lam = dominant(A, v)`, `sigma = rankOne(A, u, v)`, `spectrum(A, lam)`, `tridiagonalize(A)`: callers list only these; working arrays are the tile's own. A job judged by a game driver over several routines (TURN) gives `routines`, a `driver`, and a sheet map as its reference; `fromGame(src, tol, { full: true })` supplies the check and limit.

## 12. Costs

| operation | Frames (cycles) | old engine (cycles) |
|---|---|---|
| `+` `−` `×` | 1 | 1 |
| `/` | 4 | 4 |
| `sqrt` | 8 | 8 |
| a comparison (`stop if`; each of the m − 1 comparisons of `max`, `argmax` of m numbers) | 1 | 1 |
| `abs`, `sign`, negation, `'`, `first`, copying, `swaprows`, `identity`, `s * identity` | 0 | 0 |
| `x' * y`, length n | 2n − 1 | 2n − 1 |
| `A * x`, m × n | m(2n − 1) | m · max(0, 2n − 1) |
| `rotaterows` / `rotatecols` | their arithmetic: 6 per pair of entries | — |
| `A ± s * identity`, n × n | n | — |
| `wide(f)` | what f costs | — (the old game's `acc` register) |
| a product with a sparse matrix whose fullest line has w entries | w mul + (w − 1) add per result entry | — |
| `A * u` with a hidden A | what the job's `apply` costs | `apply`'s cost |
| a step storing across the diagonal of a half-stored array | only the kept entries | — |
| a supplied program | what it returns (or `cost(io)`) | `cost(io)` |

The full price list with examples is `NOTATION.md` §9. Measured at n = 3: `x + y` 3, `x / t` 12, `A * x` 15, `A * B` 45, `x * y'` 9, `max(abs(x))` 2, `rotaterows(A, here, next, c, s)` 18. Comparisons were free in the prototype and cost 1 now, as in the old game, so that the old limits carry over and pivot searches show their cost. `job.costs` overrides the table (`{ compare: 0 }`). Effect on all tests of the eleven jobs, in cycles: small-pivot 1342 → 1420, refine 2692 → 2824, length 1420 → 1549, square-up 3290 → 3440, mirror 988 → 1053, mirrors 3858 → 3985; dot, times, triangle, lower and eliminate unchanged. None exceeds its `maxCost`.

## 13. What changed for existing callers

- `FrameError(detail, pos, kind)`: `message` now begins with the place; the reason alone is `detail`.
- `judge()` per test: `fault` is a plain object (§6), not an Error; `value` is Infinity after a fault; `message`, `broken`, `steps` and the rest are new. `decks` is still there (same array as `tests`).
- `routinesFor` records have the shape of §11; `envFor` also returns `operators` and `disabled`. Old-form natives must be adapted (§2).
- `decksOf(job)` is `testsOf(job)`, cached per job object rather than per id.
- Comparisons cost 1 (§12). Calls may be 8 deep (was 6). A position past the end of a shorter array faults (it was clamped).
- `runSheet` and `execOrder` still work synchronously; `runSheet` keeps at most 4,000 stops and then sets `truncated`.

Changes of the engine rounds since (blocks, wide, marks, calls, ops, low, mid, tables, docs). Additions are listed with the section that describes them; nothing listed here breaks a program that worked before unless it says so.

- **Blocks** (§2, §3, §7, §8, §11): loops over pairs (`how: 'pairs'`, kit `pairs`), repeat until (`times: null`, kit `until`), one level of blocks inside blocks (`nesting: true`); `disabled` may name `'nesting'`, `'pairs'`, `'until'`. Faults inside an inner block have the inner place and `where.inner`; new fault kind `runaway`. Trace records have `inner`, `k2` and `cuts`. `offeredOf().loops.nesting`; `over` with pairs; `checkOffered` entries have `inner`. The 1,000-pass clamp is gone: a count outside 0..1,000,000 or not whole is a fault. `there` is a reserved word. A loop over the rows (columns) of a square A cuts a square X by rows (columns), not both ways (**changes the parts of such an X**). `partRect` and `partAt` take an optional `k2`. New exports `cutBy`, `MAX_PASSES` (lang.js), `until`, `pairs` (kit.js).
- **Table counts** (§6): a verdict's `table` also has `worst` (the 8 rows with the largest |error|, from every row) and `over` (how many rows are over `job.tol`), both worked out before the rows are thinned, so a screen never counts the kept rows as if they were all.
- **wide and identity** (§9, §11 rules 9–10, §12): `wide(…)` (a reserved word, in `FUNCS`); tape entries have a `wide` field and `hooks.op` gets a fifth argument. `A ± s * identity`. The misused-`identity` message now reads "identity can be stored whole into a square matrix, as in Q = identity, or a multiple of it added to or taken from a square matrix, as in F = A - mu * identity". The supplied programs `longdot` (RESIDUE) and `discriminant` (TWO ROOTS) are gone; their jobs use `wide`.
- **Row markers and half-stored arrays** (§2, §4, §8, §11 rules 7–8): `marks` and `symmetric` options; `earnsTiles` and `tilesEarned`; `fromGame(…, { calls })`. `ctx.read`/`load` give markers as ints (−1 for none). Marker cells in the trace are ints or null; `half` on writes. STANDING ORDER keeps row markers and no longer needs `count`/`gather`.
- **Working arrays, unset entries, registers, `in` copies** (§2, §4, §5, §7, §11 rules 3–6): a call lists only `in`/`out`/`inout` (the old full list kept working until the clean round below); working arrays are made afresh and start unset; registers count numbers across the whole stack, tiles included (they used to count names per routine, and not inside tiles); `in` arrays are copied on first write (`ownArray`). New exports `signatureOf`, `ownArray`.
- **Sparse and hidden** (§2, §4, §8, §11 rule 11, §12): `sparse`/`hidden` options; `patternOf`, `sparseStoreText`. `memOf` omits hidden arrays; `ctx.read`/`array` give undefined for them, `ctx.load` throws. Drift skips `marks` and `hidden` arrays (a traced run with drift on STANDING ORDER used to crash). `lowerFirst` no longer lowers `A.here` at the start of a detail.
- **Tall parameters** (§2, §7, §11 rule 4): `tall` option; `signatureOf(…).sizes`. backsolve accepts a tall U and b (such a call used to fault on the sizes). SUSPECT's p is in lufactor's form (row exchanges) and SUSPECT has no supplied programs. REFINE's reference calls lufactor and lusolve; its tiles are solve, lufactor, lusolve, residual.
- **Tile interfaces** (§11, "Settled tile interfaces"): `hessenbergQR(H, g)` replaces `hessqr`; the chapter 4–5 tiles list only their arguments.
- **Table jobs** (§2): `fromGame(…, { full: true })` builds table jobs; `tableDriver` re-exported from kit.js; `disabled` copied from the game job.
- **Registry** (§11): authoring errors are recorded in `registry(jobs).problems` (`problemOf`, `sound`, `withheld`) instead of making `tilesFor` throw for every job of the list; only the faulty job throws when used. Tile names are unique (a second earner is an authoring error). A job's own supplied program shadows a same-name tile inside that job. "No program is called X" names a withheld tile's authoring error.
- **jobs.js** (§1, §11): `PUBLISHED`, `versionOf`, `tileOf`, `earnerOf`, `dependsOn`; `MAIN_LINE` now has 24 jobs. `fromGame` accepts a game job without `limits` (no cap).
- **docs round** (this file, `NOTATION.md`):
  - `openCall` (run.js), `openedCall` and `hooks.call` (lang.js): a screen can open a tile's own run at the stop that calls it (§8).
  - Tile records carry `sizes`; `signatureOf(…).sizes` says "kept sparse" and "hidden (only multiplied by columns)".
  - Messages: a switched-off sign's detail starts with a capital ("Division is switched off in this job"; the composed message is unchanged). A table job's `driverFailure` starts with a capital ("Value 0.9 took …"), and so does the test message built from it ("On the test "every a": Value 1.05 took …"). A rotation over unset entries names every gap in both lines. The working-array size fault reads "The working array w needs a size for k, and nothing in the call settles it". A working array that does not fit in the registers reads "not enough registers: the working array w would take 3 numbers, and this job's machine has …", with the advice "Hold fewer numbers of your own when you call big"; such faults inside the player's own routine have the "inside f:" prefix.
  - `dependsOn` is cached per registry and job object (no cache is keyed by id) and returns a fresh array.
- **ch06** (sparse argument in chapter 6): no change to this file. The chapter's tiles take the short call with A sparse inside (`jacobi(A, f, u)`, `steepestDescent(A, f, u)`, `conjugateGradient(A, f, u, goal)`).
- **ch08** (hidden matrix judged the game's way; §2, §7, §11, §16):
  - The supplied `apply` of a job with a hidden matrix is sealed: in `tilesFor(…).operators` only, with `sealed: '<matrix name>'`, neither offered nor callable by name; calling it is the new `notation` fault "A is hidden, so apply cannot be called by name: …". (SPAN's player could call `apply(x, y)` before.)
  - `makeEnv` keeps `judge`, so a `written` supplied program run by a test can make a hidden product, charged and counted like the player's.
  - `test/fixtures/frames-gmres.js` now uses the chapter's own SPAN, STAIRCASE and ONE-WAY FLOW (§16); ONE-WAY FLOW earns `gmres` (was `gcr`) and runs at k = 64.
- **clean** (§1, §4, §7, §11 rule 4; **breaks programs that still use the old call form**):
  - A call from a step that lists a routine's working arrays too is a fault: the usual "f takes N things here: …", with the reason added when the count is that of the old full list (". Its working array w is its own and is not passed"). No job's reference or solution used it.
  - A driver's positional `ctx.call` with the working arrays listed throws the same way ("…, and the call gives 3: its working arrays (w) are its own, not passed"). Named bindings still lend memory's working arrays (§4), unchanged.
  - The export `lentCalls` (tiles.js), which counted such calls, is removed, and `frames-check` no longer prints "N calls still pass working arrays".
  - The GMRES figures (§8, §15, §16) are measured again on ONE-WAY FLOW.
- **fixeng** (faults found in review; no job or solution changes result):
  - A block with no steps (`repeat(N)`, `once()`, an empty inner block) is a `notation` fault when the sheet is read: "this repeat has no steps. Give it a step, or take it out" (loop, block likewise). Two nested empty repeats used to hang the page.
  - `disabled: ['nesting' | 'pairs' | 'until']` is enforced by the executor when the block is reached, also inside tiles (kind `disabled`, "a block inside a block is switched off in this job"; "a loop over pairs …", "a repeat until …"), not only by `checkOffered`.
  - `rotaterows`/`rotatecols` refuse a column of row markers ("p holds row markers, so its rows cannot be rotated. Exchange them with swaprows"); it used to throw a TypeError.
  - `identity` beside a hidden, sparse or marker value gives that value's own fault; `identity` and `wide` on a half-stored array work out the kept half and leave the rest as holes, so a product that needs the other half gives the half-stored fault ("this step needs entries of A across its diagonal, …"), as does a hidden product of such a column. These used to throw TypeErrors or read entries not stored.
  - A tile's private working array keeps `marks` and `symmetric` in the short call form (it was made as a plain numeric array). Storing a marker into an `in` column of markers no longer writes the caller's.
  - An inner block that runs no step (a `repeat(0, …)`, a loop over nothing) is still free in cycles and is not a step, but it is metered: `meter.idle` counts it, the step cap compares `steps + idle` (same `step-cap` fault), and the generator yields `IDLE` (−2, `lang.js`) after it, which `Run.advance` does not count as a step or a stop but does count for its clock. `repeat(1000000, repeat(0, …))` under a cap of 100 now faults in milliseconds (it ran 0.2 s unseen; 100 empty repeats a pass, 15 s), and without a cap a slice of `advance({ ms })` ends on time and `cancel()` works. A driver or test that drains a generator itself sees the extra −2 yields.
  - A half-stored array read across its diagonal (as in `W = identity - W`, `W = wide(W + W)`, `W -= W`, `W = W'`) checks its kept entries for unset ones, with the usual fault ("nothing has been stored in W yet", or "W has nothing stored yet at row 2, column 1; …", naming kept entries only). A tile's private half-stored scratch used to read its zeros.
- **finish** (Frames job screen; additions only): the fault stop (`Trace` record with `fault`, `run.faultStop`) and the `unset` change kind (§8); `run.call` of an opened call has `sheet`, `params`, `returns`, `own` (§8); `judgeJobAsync(…, { between })` (§4); `top.routine` on a placed FrameError. The adapter (`src/ui/frames-adapter.js`) no longer takes turns between runs: no chapter keeps module state now (`withApply` is gone).
- **Named parts** (§2, §4, §6; additions only, no verdict changes): a check may return `parts`, a measure-judged job may have `explain`; the verdict gains `parts?`/`partsError?`. kit `withParts`, `figureParts`, `orthoWhere`, `fromGame(…, { parts })`. The game's checks in `src/jobs` (ch04 `worstOf`, ch05 `eigenVerdict`/`noShear`, ch08 `spanCheck`) add a `figures` field the game ignores. Named in TURN, SQUARE UP, NEARLY PARALLEL, MIRRORS, DOMINANT, QUOTIENT, NEAREST, FAST, NO SHEAR, RANK ONE, RANK K, SPAN.

## 14. Where later notation attaches

A new block kind or field, so existing programs keep their meaning; the place is marked `LATER` in `lang.js`. Repeat until, blocks inside blocks and loops over pairs, listed here before, are done (§3).

- **conditional steps** (`if a < b: <step>`): parsed in `parseOrder` beside `stop if`, walked in `prep`, skipped in `runBlocks` when the comparison fails.

## 15. Known gaps

- `strict` is checked before the run by `checkOffered`; `env.offered` is not enforced while running, so a product whose shapes are known only at run time is not refused.
- The demo screen lets the player join neighbouring parts by dragging in every job, and its palette copy shows `sqrt` on jobs that switch it off; `checkOffered` refuses joined parts not on `job.parts`, so a strict job would refuse what the screen builds. The screen must take its palette from `offeredOf(job, jobs)` (§11).
- The step-cap fault has no place (`where` is null).
- A supplied program in the Frames form is charged after it runs; an adapted old one before.
- The tape does not see inside supplied programs; the trace shows a routine's changes to memory late (§8).
- Blocks go one level deep. `play.js` does not yet show pairs, until or nesting; `test/frames-tiles.test.js`'s copy of its loop options has the pairs line.
- A call of a tile is one stop, however long the tile runs (ONE-WAY FLOW: the whole `arnoldi` call, 2,721,528 of the test's 2,772,513 cycles, is stop 0 of 6). A screen that wants to step inside a tile opens the call with `openCall` (§8); the opened run starts from what the tile was handed, has no limits of its own, and cannot open a supplied program. Slices stay short all the same, since steps inside tiles yield.
- The notation cannot read a number at a computed position, fill a column with its positions, or name "the next row" as a part. The proofs supply a small program for this at no cost (`at(v, k)`), and rotations go through the built-in `rotaterows` / `rotatecols`. (Row markers took the place of `count`/`gather`.)
- In a half step, a value shaped like the target that still has holes cannot be a product operand (`A.belowRight -= (A.below * A.below') * B` faults); the kept half is worked out only at the store. A plain lower triangle handed to a symmetric parameter is accepted and read as symmetric.
- `wide` refuses calls of programs inside it, including tiles written in Frames: a call's result is worked out at P digits before the formula runs.
- A triangle (masked matrix) cannot be used whole in arithmetic (`y = L * x` faults: "L stores nothing above its diagonal, so L cannot be read"); only its parts inside the kept half.
- `p.here = next` at the last position of a loop stores a marker for a row past the end; nothing faults until it is used. The rotations take their lines as markers only (`here`, `next`, `there`, a marker name or entry), not as numbers (`rotatecols(A, 1, 2, c, s)` is refused).
- Strict refusals ("… which this job does not offer.") end with a full stop, unlike fault details.
- A check that throws gives the player "This test could not be judged: the job's check went wrong."; the cause is in the test verdict's `checkError`.

## 16. Worked examples

`test/fixtures/frames-proofs.js` (the game's STANDING ORDER, TURN and NEAR ONE with their own drivers, checkers and limits; jobs made to break each constraint) and `test/fixtures/frames-gmres.js` (the chapter's own SPAN, STAIRCASE and ONE-WAY FLOW: SPAN earns `m = arnoldi(A, b, Q, H)`, STAIRCASE earns `hessenbergQR(H, g)`, ONE-WAY FLOW's reference is GMRES from `arnoldi`, `hessenbergQR` and `backsolve` with `dims: { k: 64 }` and A hidden; `makeFlowJob(k)` rebuilds it at other k; player versions beside the references) are jobs written to this document, with the tests that judge them beside them in `test/frames-judge.test.js` and `test/frames-gmres.test.js`.

**GMRES in figures** (ONE-WAY FLOW, `one-way-flow` in ch08; reference `m = arnoldi(A, f, Q, H)`, `g = 0`, `first(g) = norm(f)`, `hessenbergQR(H, g)`, `backsolve(H, g, y)`, `u = Q * y`; k = 64, n = 144; measured 2026-12-27 on the 4-core VPS). Each of the three tests takes 2,772,513 cycles (the job's limit is 3,300,000; the original game's is 3,000,000), 2,001 steps, 6 stops and 64 calls of `apply`, and runs untraced in 0.26–0.34 s. The `arnoldi` call is stop 0 of 6 and takes 2,721,528 cycles; then `norm` 1,592, `hessenbergQR` 26,816, `backsolve` 4,289 and `u = Q * y` 18,288. The longest single step is `w -= Q.hereLeft * d` inside `arnoldi` at the last column: 18,432 cycles, 1.4–1.6 ms.

`NOTATION.md` holds a small example of every rule, each run by `test/frames-docs.test.js`; `test/frames-docs.test.js` also opens the `norm` call of SQUARE UP with `openCall` and checks the opened run against what the outer step stored.
