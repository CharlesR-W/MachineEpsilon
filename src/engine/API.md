# MACHINE EPSILON engine — API

The engine is plain ES modules with no DOM dependency. It runs in the browser and under Node (`node --test test/`). Import everything from `src/engine/index.js`:

```js
import { JobSession, runJob, ref, makeRng, fp } from './src/engine/index.js';
```

Contents:

1. [Quick start: define a job and run it](#1-quick-start)
2. [Job definitions](#2-job-definitions) (for puzzle authors)
3. [Running jobs](#3-running-jobs): `runJob`, `JobSession`, `DeckRun`, `Verify` (for the UI)
4. [Inspecting a paused machine](#4-inspecting-a-paused-machine): positions, frames, memory, reads/writes, tape, immediate line
5. [Faults and compile errors](#5-faults-and-compile-errors)
6. [The order code](#6-the-order-code): semantics the engine implements
7. [`ref.js`](#7-refjs-float64-helpers-and-the-prng): PRNG and float64 helpers for test generators and checks
8. [Low-level modules](#8-low-level-modules): `fp`, `lang`, `vm`
9. [Decisions](#9-decisions): where the design was silent and what the engine does

---

## 1. Quick start

```js
import { runJob, JobSession, ref } from './src/engine/index.js';

const TRIANGLE = {
  id: 'back-substitution',            // also the default PRNG seed
  title: 'TRIANGLE', chapter: 1, order: 1,   // ignored by the engine, used by the UI
  precision: 3,                       // digits, 1..7 (Mark I–IV = 3, 4, 6, 7)
  features: [],                       // add 'acc' for the double-length accumulator
  library: [],                        // names of library routines callable here
  dims: ['n'],
  routines: [{
    name: 'backsolve',
    params: [
      { name: 'U', kind: 'matrix', shape: ['n', 'n'], mode: 'in' },
      { name: 'b', kind: 'vector', shape: ['n'],      mode: 'in' },
      { name: 'x', kind: 'vector', shape: ['n'],      mode: 'out' },
    ],
    starter: '',
  }],
  tests(rng) {
    const decks = [{ name: 'by hand', dims: { n: 3 },
                     inputs: { U: [[2, 1, 1], [0, 4, 2], [0, 0, 5]], b: [7, 14, 15] } }];
    for (let k = 0; k < 4; k++) {
      const n = rng.int(3, 6);
      const U = ref.zeros(n, n);
      for (let i = 0; i < n; i++) for (let j = i; j < n; j++) U[i][j] = rng.uniform(-9, 9);
      for (let i = 0; i < n; i++) U[i][i] = 5 + rng.uniform(0, 5);
      decks.push({ name: `random ${k + 1}`, dims: { n }, inputs: { U, b: rng.vector(n, -10, 10) } });
    }
    return decks;
  },
  // mem: machine values after the run; info.loaded: the rounded inputs actually loaded
  check(test, mem, info) {
    const r = ref.scaledResidual(info.loaded.U, mem.x, info.loaded.b);
    return { quantity: r, tolerance: 1e-2, label: 'scaled residual' };
  },
  limits: { cyclesPerTest: 1e4, cycles: null, size: null },
  par: { cycles: 150, size: 5, error: 0.1 },   // shown by the UI; not used by the engine
};

// The routine's body only: the UI shows the generated line `def backsolve(U, b, x):` above it (§6.10).
const source = `for i in range(n - 1, -1, -1):
    s = b[i]
    for j in range(i + 1, n):
        s -= U[i, j] * x[j]
    x[i] = s / U[i, i]
`;

// Synchronous: compile, run every deck, aggregate (what Verify produces).
const result = runJob(TRIANGLE, { backsolve: source });
// result.passed === true; result.time (cycles), result.size === 5, result.error (≤ 1 passes)

// A later job that calls the player's backsolve from the library:
const ELIMINATE = { /* … */ library: ['backsolve'], /* … */ };
runJob(ELIMINATE, { gauss: '…' }, { library: { backsolve: { source, job: TRIANGLE } } });

// Steppable, for the UI:
const session = new JobSession(TRIANGLE, { backsolve: source });
if (!session.ok) console.log(session.errors);    // LangError list: {routine, line, col, message}
const run = session.startDeck(0);                // paused at the first statement
run.step();                                      // one statement
run.state();                                     // position, cycles, reads/writes, tape, …
run.execImmediate('U[0, 0] * 2');                // the immediate line
run.run({ ms: 8 });                              // a time slice; repeat until run.finished
run.result;                                      // the deck's verdict once finished
```

The full example (with ELIMINATE, nested libraries, a custom driver, natives) is in `test/runner.test.js`.

---

## 2. Job definitions

A job is a plain object. Fields the engine reads (others, such as `title`, `brief`, `hints`, `chapter`, `order`, `par`, `solutions`, are for the UI and the curriculum suite and are ignored here):

| field | type | meaning |
|---|---|---|
| `id` | string | required; default PRNG seed |
| `seed` | any | optional PRNG seed (default `id`) |
| `precision` | int 1..7 | significant digits p of the machine |
| `features` | string[] | `'acc'` enables the 2p-digit accumulator. Vector operations are always available; legacy `'vector'` is accepted |
| `disabled` | string[] | built-in functions disabled in this job, e.g. `['sqrt']`. Applies to library code called from this job too |
| `library` | string[] | library routine names this job's routines may call |
| `dims` | string[] | dimension names decks provide; usable as read-only ints in the job's routines even when no array shape mentions them |
| `dimText` | `{name: string}` | optional; how the signature line describes a job dimension that no array shape fixes, e.g. `{ m: 'cells along a side of the plate' }` gives `m = cells along a side of the plate` (§6.10). Without it the line says `m given` |
| `routines` | Routine[] | the routines the player writes (one editor tab each); `routines[0]` is what the default driver calls |
| `memory` | Decl[] | optional explicit job memory; default is the union of all routines' params by name |
| `natives` | `{name: Native}` | JS black-box routines, callable from the player's code |
| `tests(rng)` | function → Deck[] | called once per `JobSession` with a seeded PRNG |
| `*driver(ctx, test)` | generator | optional; default calls `routines[0]` |
| `check(test, mem, info)` | function → verdict | acceptance test, float64 |
| `limits` | object | `{ cyclesPerTest, stepsPerTest, cycles, size }` |
| `exports` | string[] | routine names this job issues to the library once solved or requisitioned; default all its routine names. Must name the job's routines. Read via `jobExports(job)` |
| `reference` | `{ routine: source }` | the bureau reference sources issued when the job is requisitioned; default `solutions.intended.sources`. Read via `jobReference(job)` |

`validateJob(job)` returns a list of problems (strings); `new JobSession` throws if there are any.

### 2.1 Declarations (params and memory)

```js
{ name: 'A', kind: 'matrix', type: 'real', shape: ['n', 'n'], mode: 'inout', mask: 'lower' }
```

| key | values | default |
|---|---|---|
| `name` | identifier | required |
| `kind` | `'matrix'`, `'vector'`, `'scalar'` | required |
| `type` | `'real'`, `'int'` | `'real'` |
| `shape` | matrix: 2 entries, vector: 1, scalar: none. Each entry is an integer, a dimension name `'n'`, or `'n+k'` / `'n-k'` | — |
| `mode` | `'in'` read-only (arrays) / by value (scalars); `'out'` (for a scalar: a result, §6.1); `'inout'` (arrays and memory scalars only); `'scratch'` (arrays only; same as `inout`, documents intent) | `'inout'` in `memory`, required in params |
| `mask` | `'lower'` (only i ≥ j exists) or `'upper'` (only i ≤ j); matrices only | none |

- **Arrays** bind by reference. `in` arrays are read-only inside the routine (static error to assign, runtime fault through any other path). Passing a read-only array to an `out`/`inout`/`scratch` parameter is an error.
- **`in` scalars** are copied in. An `int` parameter given a real faults; a `real` parameter given an int converts it (rounded to p, free).
- **`out` scalars** are the routine's **results** (§6.1, §6.9). In the order code they are not parameters or variables: the routine hands them back with `return s`, and a caller receives them as `s = inner(x, y)`. A real returned into an `int` result faults `type`; an int returned into a real one is converted. A routine with results that reaches the end of its body without `return` faults `unassigned`. A driver's `ctx.call` stores them in memory scalars (§2.5).
- **`inout` scalars** exist only in job memory (`job.memory`). A routine or native parameter cannot be an `inout` scalar (`validateJob` reports it): write an `in` scalar plus an `out` scalar of another name.
- **`int` vectors** hold permutations and counters (integers within ±10⁹).
- **Masks** on a job memory array mean the other triangle does not exist at all: touching it faults, `mem` shows it as 0. A mask on a routine parameter restricts that routine's view the same way, whatever was passed.
- **Dimensions**: a routine's dimension names are the names used in its params' shapes plus its job's `dims`. Names in shapes are bound at each call from the actual argument shapes (`'n-1'` binds `n` to length+1); any others take the running deck's value (`test.dims`), and a call faults if the deck lacks it. They are read-only ints inside the routine. Inconsistent shapes fault ("shape mismatch").
- **Memory**: the arrays and scalars that exist during a deck. Programs cannot allocate arrays; every array (including scratch) must be declared. With no `job.memory`, memory is the union of the routines' params by name (two routines declaring the same name differently is an error). Memory arrays start at zero (except inputs); memory scalars start with no value.

### 2.2 Routines

```js
{ name: 'solve', params: [/* Decl */], starter: '' }
```

The player's source for a routine is its body only (the signature is the job's; the UI shows it as a generated `def` line above the editor, from `signature(job, name)`, §6.10). Line 1 is the body's first line. Sources are passed as `{ routineName: text }`; a missing source falls back to `starter` (order code, written like any body), then to the empty body. Routine names may not be built-in function names, keywords or `acc` (§6.1).

### 2.3 Decks (`tests(rng)`)

`tests(rng)` returns a non-empty array of decks:

```js
{
  name: 'zero pivot',              // shown in the UI; defaults to 'deck k'
  dims: { n: 3 },                  // every dimension memory shapes need
  inputs: { A: [[0, 2], [1, 1]], b: [1, 2], k: 3 },   // memory name -> value
  cycleCap: 5e4,                   // optional per-deck override of limits.cyclesPerTest
  stepCap: 1e6,                    // optional per-deck override of limits.stepsPerTest
  /* any other fields: available to driver, check and natives as `test` */
}
```

Input values: matrices as arrays of rows, vectors as arrays, scalars as single values. Each real is a JS number or a decimal string, **read as decimal text** (a number through its shortest round-trip form, so `0.155` means 0.155) and correctly rounded to p digits, ties to even. Its shadow starts equal to the rounded value. Int inputs must be integers within ±10⁹; index data in them (permutations, index lists) is 0-based (§6.16). Masked-out cells are ignored. Inputs not given are zero (arrays) or unset (scalars). An unknown input name or a malformed shape throws an `Error` (an authoring bug); an input above 9.99…×10³⁰⁰ faults the deck (`overflow`); one below 10⁻³⁰⁰ loads as 0.

The PRNG is seeded with `job.seed ?? job.id`, so decks are identical on every run and machine.

### 2.4 `check(test, mem, info)`

Runs in float64 after the driver finishes (and on demand while paused; see `checkNow`).

- `test`: the deck object.
- `mem`: plain data, **machine values as doubles**: matrices `number[][]` (rows, 0-based), vectors `number[]`, scalars `number` or `undefined` if never assigned. Nonexistent (masked) cells are 0.
- `info`: `{ loaded, result, p, dims, cycles, steps, finished }`. `loaded` has the same shape as `mem`, taken just after the inputs were loaded and rounded (check contracts against this, §7.6). `result` is the driver's return value. `finished` is false when called from `checkNow` on a paused run.

Return a verdict:

```js
{ quantity: 3.1e-4, tolerance: 1e-3, label: 'scaled residual', message: '' }   // error = quantity / tolerance
{ error: 0.31, message: '…' }        // the normalised ERROR directly
{ ok: false, message: 'x is not a permutation' }   // structural failure (error = Infinity)
true / false                         // shorthand
```

Normalisation:

- `error` if given; else `quantity / tolerance` if both are given (with `tolerance` 0: error 0 when `quantity` is 0, else Infinity); else 0, or Infinity when `ok === false`.
- `error`, `quantity` and `tolerance` must be finite and ≥ 0 when present. A negative, NaN, infinite or non-numeric value makes the verdict **invalid**: the deck fails with `checkError: 'invalid check verdict: …'`. (So compute residuals with the scaled helpers in `ref.js`, which do not overflow.)
- A deck is accepted when it did not fault, `ok !== false`, and `error ≤ 1`.
- **At the pass mark.** `quantity / tolerance` is a float64 quotient of float64 results, so a quantity that equals its tolerance on paper can come out a few units in the last place above 1 (|0.997 − 1| / 0.003 is 1.0000000000000009). An `error` in (1, 1 + 8·2⁻⁵²] is read as exactly 1 and accepted (`settleError(error)`, exported by `runner.js`; `verdict()` in `src/jobs/util.js` applies it too, so its message says 1). The band is about 1.8·10⁻¹⁵ wide; nothing else is loosened.
- If `check` throws, the deck fails with `checkError` set (an authoring bug, reported in the deck message).

### 2.5 Drivers

The default driver is

```js
function* (ctx, test) { yield* ctx.call(job.routines[0].name); }
```

A custom driver is a generator method `*driver(ctx, test)` and must call routines with `yield* ctx.call(...)` so the UI can step through them. Its return value reaches `check` as `info.result`. The `ctx` object:

| member | description |
|---|---|
| `ctx.test`, `ctx.p`, `ctx.dims` | the deck, the precision, the deck's dims |
| `ctx.cycles`, `ctx.steps` | read-only: the scored cycles and the steps used so far in this deck (the same counts the `DeckResult` reports; the immediate line adds none) |
| `ctx.fail(message)` | end the deck now as **failed** with this message (not a fault; `check` is not run). It throws, so nothing after it in the driver runs. |
| `yield* ctx.call(name, bindings?)` | call a job routine, a routine in `job.library`, or a native. `bindings` maps param name → memory name (string), a `ctx.view(...)`, or for `in` scalars a number/string (rounded like an input). Unbound params use the memory item of the same name. `out` scalars (the routine's results) must bind to memory scalars; they are stored there when the routine returns (§6.9). |
| `ctx.load(name, values)` | load values into a memory array/scalar, rounded like inputs (the shadow restarts at the rounded value) |
| `ctx.read(name)` | plain copy of a memory array (machine values as doubles) or scalar |
| `ctx.array(name)` | the `MemArray` inspector |
| `ctx.view(name, rows?, cols?)` | a view to bind: `rows`/`cols` are, per axis, a 0-based index, a half-open `[lo, hi)` pair (`[lo, lo]` is empty) or `null` (all), as §6.16 says. `ctx.view('B', null, 2)` is column 2 of B (its third column, `B[:, 2]`); `ctx.view('B', 1, null)` is row 1 (`B[1, :]`); `ctx.view('x', [0, 3])` is `x[0:3]`. A selection outside the array throws an `Error` (an authoring bug). |

To enforce a rule of the job's own, such as "at most N cycles after the factorisation", read `ctx.cycles` around the calls and call `ctx.fail(...)`; the deck result then has `ok: false`, `error: Infinity`, `fault: null`, `message` and `driverFailure` set to the message, and the run's status is `'done'`. (A driver can also hand facts to `check` through its return value, but `ctx.fail` gives the message directly and skips `check`.) The deck cap `limits.cyclesPerTest` still bounds a runaway call.

Driver code between calls runs instantly and costs nothing; each `ctx.call` counts one step (§7.3), and a native called by the driver obeys the deck's cycle and step caps. Faults inside a call (including binding errors such as shape mismatches) end the deck. Throwing a plain `Error` is an authoring bug and propagates.

Example (factor once, solve several right-hand sides):

```js
*driver(ctx, test) {
  yield* ctx.call('factor');
  const xs = [];
  for (const b of test.rhs) {
    ctx.load('b', b);
    yield* ctx.call('solve');
    xs.push(ctx.read('x'));
  }
  return xs;            // -> info.result in check
}
```

### 2.6 Natives

```js
natives: {
  apply: {
    params: [ { name: 'x', kind: 'vector', shape: ['n'], mode: 'in' },
              { name: 'y', kind: 'vector', shape: ['n'], mode: 'out' } ],
    cost: (io) => 5 * io.dims.n,          // or a number; the stated cost for the card
    run(io) {
      const { x, y } = io.args;
      for (let i = 0; i < x.length; i++) {
        // compute from machine values, and separately from shadows
        y.set(i, f(x, i, 'get'), f(x, i, 'shadow'));
      }
    },
  },
}
```

A native is called like a routine, with the same binding, shape and read-only checks: `apply(u, w)`, or `t = name(x)` for a native with a result (an `out` scalar param). It costs `cost` cycles and one step. `io`:

- `io.args[name]` for arrays: `{ rows, cols, length, type, get(i[, j]), shadow(i[, j]), set(i[, j], value, shadow = value) }`, **0-based** into the argument as the native sees it (a slice argument starts at its own 0; §6.16). `get` returns the machine value as a double. `set` rounds `value` to p digits as decimal text (like inputs) and stores `shadow` unrounded. Writes to `in` arrays fault. A native that returns indices (in an int array) returns 0-based ones.
- `io.args[name]` for `in` scalars: `{ value, shadow }` (machine value as a double, and its shadow).
- `io.args[name]` for results (`out` scalars): a handle `{ value, shadow, set(value, shadow = value) }`; `value` is `undefined` until set. `set` **stages** the result: `set` on an `int` result requires an integer within ±10⁹ (else a `type` fault); on a `real` one it rounds like inputs. The caller's targets are assigned only after `run` has returned, every result has a value, and the cost has been charged and the cycle and step caps checked (§6.9). A native that finishes without setting every result faults `native` ("native norm did not give a value for s"), an authoring bug. What `run` wrote into arrays stays written whatever happens after.
- Native parameters cannot be `inout` scalars (`validateJob` reports it).
- `io.dims` (bound dimensions), `io.p`, `io.test` (the deck), `io.fault(message)` raises a machine fault (kind `native`).

Natives are callable from the job's own routines and from library routines running inside the job (the running job's natives win).

### 2.7 Limits and scoring (§7.9)

- `limits.cyclesPerTest`: hard cap per deck; exceeding it is the fault `cycle-cap`. Default: none (10⁹).
- `limits.stepsPerTest`: unscored step cap per deck (§7.3); exceeding it is the fault `step-cap`, "machine stopped by operator". Default 5,000,000.
- `limits.cycles`: TIME budget over all decks; exceeding it fails the job (no fault).
- `limits.size`: SIZE budget; exceeding it fails the job.
- TIME = cycles summed over all decks, including library routines and natives.
- SIZE = statements in this job's own routines (library routines are not counted). Every statement counts 1 (assignment, swap, `for`, `while`, `if`, each `elif`, `break`, `continue`, `return`, call); `else:` lines, comments, `pass` and the final return (§6.9) do not (§6.12).
- ERROR = max over decks of the normalised error. A faulted deck has error `Infinity`.
- The job passes when there are no compile errors, every deck is accepted, ERROR ≤ 1, and TIME and SIZE are within their limits.

### 2.8 Library

`opts.library` maps a routine name to `{ source, job }`: the accepted (pinned) source of that routine and the job definition that declares it. Pinning and staleness are the UI's business; the engine resolves by name from this map.

- A job may call the names in its own `library` list. A library routine may call its own job's routines and its own job's `library` list, resolved again from the map (so nested libraries work), and the running job's natives.
- A library routine runs at the **running job's precision**, with its own job's features, and with its own job's disabled built-ins plus the running job's.
- A missing entry is the compile error "library routine 'x' is not available". A requisitioned job simply has the bureau reference source in the map.
- `session.libraryUsed` / `result.libraryUsed` list the library routines reachable from this job's routines (transitively), for staleness tracking.

---

## 3. Running jobs

### 3.1 `runJob(job, sources, opts?) → Result`

Compiles, runs every deck from fresh inputs without tracing, and aggregates. `opts = { library }`. Throws only for authoring bugs (invalid job, bad inputs, exceptions in drivers). The `Result`:

```js
{
  passed: true,
  errors: [ { routine, line, col, message } ],     // compile errors; no decks run if any
  time: 1234,                // TIME
  size: 5,                   // SIZE
  error: 0.12,               // ERROR (Infinity if a deck faulted or no decks ran)
  decks: [ DeckResult ],
  failures: [ "deck 'zero pivot': fault: division by zero: 1.00 / 0", "TIME 1234 is over the limit of 1000" ],
  limits: { cycles, size, cyclesPerTest },
  libraryUsed: ['backsolve'],
}
```

`DeckResult`:

```js
{
  name, index,
  ok,                        // accepted
  error,                     // normalised error (Infinity on fault)
  quantity, tolerance, label, message,   // from check (message = fault message on fault)
  cycles, steps,
  fault: null | Fault,       // see §5
  checkError?: string,       // check threw
  driverFailure?: string,    // the driver called ctx.fail(message); message is the same text
}
```

### 3.1a Library helpers

- `jobExports(job)`: the routine names the job issues to the library (`job.exports` or all routine names).
- `jobReference(job)`: the bureau reference sources (`job.reference` or `job.solutions.intended.sources` or `{}`).
- `libraryEntries(job, sources?)`: `{ name: { source, job } }` for each exported routine, ready to merge into `opts.library`; uses `sources[name]` (the player's accepted source) when given, else the reference.

### 3.2 `new JobSession(job, sources, opts?)`

Validates the job, collects library routines, parses and checks all sources, and generates the decks.

| member | description |
|---|---|
| `session.ok` | no compile errors |
| `session.errors` | `LangError[]` (each has `routine`, `line`, `col`, `message`, and `toJSON()`) |
| `session.decks` | the deck objects from `tests(rng)` |
| `session.size` | SIZE of the current sources |
| `session.libraryUsed` | reachable library routine names |
| `session.p` | precision |
| `session.startDeck(i, { tracing = true })` | a new `DeckRun` on deck i (fresh memory); throws if `!ok`. (Also `storeSink`, test-only, §10.7. `new DeckRun(session, i, { deadline })`, which Verify uses, ends the driver's first run at a clock time; `startDeck` gives none.) |
| `session.startRun({ breakpoints } = {})` | a traced graded Run in test order (§3.5) |
| `session.verify(opts?)` | a new `Verify` (fresh, untraced). `opts`: `order` (deck indices to run, in that order; default all), `stopAtFail` (finish at the first deck not accepted), `keep` (a deck index whose finished `DeckRun` is kept) |

Make a new session whenever a source changes (editing stops the run, §7.3).

### 3.3 `DeckRun`

Created paused at the first statement of the first routine the driver calls (or already finished if the routine is empty or a fault happened while loading).

After a fault the call stack is **kept**: `state().position` is the faulting statement (null for a load or driver fault outside a routine), `state().stack`, `frame(depth)` (variables, arrays, `acc`) and the immediate line all describe the machine at the moment of the fault, whether or not tracing was on. Nothing further runs.

| member | description |
|---|---|
| `status` | `'paused'`, `'done'` or `'faulted'` |
| `finished` | `status !== 'paused'` |
| `step()` | execute one statement; returns `state()` |
| `run({ maxSteps, ms, breakpoints, untilStatement })` | run to a verdict, statement limit, deadline or breakpoint. `maxSteps` counts statements in this slice; `untilStatement` is an absolute deck statement count. Breakpoints use `'routine:line'` keys and skip the starting position on resume. A generator, comprehension, unary reduction or matrix-vector product can yield mid-statement with its source position retained. Returns the deck status. |
| `ran` | statements executed by the last `step()`/`run()` call |
| `statements` | statements executed so far in this deck (also `state().statements`) |
| `tracing`, `setTracing(on)` | whether reads, writes and the tape are recorded; switch it at any time between calls (e.g. off for Run/Fast, on for Step). Switching clears the last statement's trace. Results are identical either way. |
| `*stepper()` | generator: yields `state()` after every statement until finished |
| `state()` | see §4.1 |
| `frame(depth?)` | see §4.2 |
| `memory()` | see §4.3 |
| `endFrame()` | `{ routine, scalars }`: the job routine's variables (locals included) as they were when it returned, traced or not; `null` before that. For showing a finished routine's variables greyed |
| `checkNow()` | the job's check on the current memory, normalised (works while paused; for the live acceptance quantity, §7.4) |
| `checkLive()` | the check as it would come out if the routine stopped now: memory plus the provisional previews of the outermost routine's results (`previews()`). Returns `{ waiting: [names] }` while a memory scalar still has no value |
| `previews()` | `{ memoryName: value \| undefined }`: while the outermost routine runs, a provisional value for each of its results, by the memory scalar the result is bound to, taken from the variable its final return names in that position (`undefined`: waiting). Display only, labelled provisional; the value that counts is the one returned (§6.9). Empty when no routine is running |
| `execImmediate(text, { stepCap })` | see §4.5 |
| `accesses()` | what the next statement would read and write, without effects: see §4.6 |
| `snapshot()` | plain copy of memory (as `check` sees it) |
| `loaded` | plain copy of memory just after inputs were loaded |
| `result` | `DeckResult` once finished, else `null` |
| `fault` | `Fault` or `null` |
| `tampered` | true once a successful immediate-line statement changed state |
| `vm` | the underlying `VM` (advanced use) |

Stopping a run is simply not calling it again. There are no callbacks or events: the UI drives the run and reads `state()` after each call.

### 3.4 `Verify`

```js
const v = session.verify();
function frame() { if (!v.advance(8)) requestAnimationFrame(frame); else show(v.result); }
```

| member | description |
|---|---|
| `advance(ms = 8)` | work for about `ms` (Infinity: to the end); returns `true` when done |
| `done`, `result` | the `Result` of §3.1 once done |
| `progress` | `{ deck, of }` |
| `stop()` | abandon |
| `failed` | with `stopAtFail`: the `DeckRun` of the deck that failed (memory as it ended), else `null` |
| `kept` | the finished `DeckRun` of deck `opts.keep`, once it has run |
| `decks` | `DeckResult`s in the order run (`result.decks` is sorted by deck index; `result.complete` is false when not every deck ran) |

Verify always builds fresh memory from the decks, so immediate-line experiments never affect a score.

### 3.5 Run: `session.startRun({ breakpoints }) → RunController`

The Run button: every test in deck order, from fresh memory, traced, pausable, with breakpoints
(a `Set` of `'routine:line'` strings that the controller reads live). `advance(ms = 8)` works for
a time slice and returns the status: `running`, then exactly one of `breakpoint` (paused;
`continue()` passes it once), `fault` (paused on the faulting line; the position is `null` when a
driver raised the fault), `rejected` (a test finished without a fault and is not ok: its check
failed, a per-test allowance was exceeded, or the driver called `ctx.fail`; `current` holds its
end state and the engine's reason), `over-limit` (every test was accepted but an aggregate limit,
`limits.cycles` or `limits.size`, failed), `accepted`; or `stopped` after `stop()`. A statement typed into the
immediate line while paused marks `current.tampered`, and `continue()` then restarts from the
first test with fresh memory: the job is graded only by a fresh run. Members (`status`,
`current`, `decks`, `result`, `advance`, `continue`, `stop`) and every rule are specified in
`docs/redesign/INTERFACES.md` §1, which is the contract.

### 3.6 Library listing: `libraryListing(job, { library, info, solved }) → Listing`

Pure. Everything the player can call in this job, for the Library tab: `builtins` (minus
`job.disabled`), `natives` (with their cost text) and the job's direct library `routines`
(signature, one-line description, owner, `'player'` or `'bureau'`, and source, which is `null`
for a Bureau routine while its job is unsolved). Specified in `docs/redesign/INTERFACES.md` §4.

---

## 4. Inspecting a paused machine

Tracing (reads, writes, tape) is on by default in `startDeck`; pass `{ tracing: false }` for fast runs. Results are identical either way (tested).

### 4.1 `run.state()`

```js
{
  status: 'paused',
  fault: null,
  position: { routine: 'backsolve', line: 4, depth: 1 },   // the NEXT statement to execute; the faulting one after a fault; null when done. Lines are 1-based; line 1 is the body's first line
  stack: [ { routine: 'gauss', line: 17 }, { routine: 'backsolve', line: 4 } ],  // outermost first; callers show the call line
  cycles: 812,              // TIME so far (scored)
  steps: 1033,              // steps so far (unscored; statements, calls, vector elements)
  statements: 1001,         // statements executed so far
  ran: 1,                   // statements executed by the last step()/run() call
  access: {                 // the statement just executed (null when tracing is off)
    reads:  [ { array: 'A', i: 1, j: 2, index: 5 } ],   // memory array name, 0-based coordinates in it (A[1, 2]), flat index
    writes: [ { array: 'x', i: 1, j: null, index: 1 } ],
    scalars: ['s'],         // variables assigned (including loop variables, acc, and a call's result targets)
  },
  tape: [ TapeEntry ],      // real operations of the statement just executed (null when tracing is off)
  tapeTruncated: false,     // more than 2000 operations in one statement
  tampered: false,
  result: null,             // DeckResult once finished
}
```

Array names in `access` are **memory** array names (what the memory panel shows), even when the routine accessed them under a parameter name or through a slice.

### 4.2 `run.frame(depth?)`

`depth` 0 is the outermost routine; default the innermost. When nothing is running, it describes the memory frame (`routine: '(memory)'`).

```js
{
  routine: 'backsolve',
  line: 4,
  scalars: [ { name, role, type, value, text, shadow } ],
  arrays:  [ { name, kind, type, shape, readonly, array, view } ],
  acc: null | { type: 'real', value, text, shadow },
}
```

- `role`: `'dim'`, `'in'`, `'local'`, `'memory'`. A routine's results are not variables (§6.1), so they have no entry here while it runs; see `previews()` (§3.3).
- `type`: `'int'`, `'real'`, or `null` (no value yet; then `value`/`shadow` are null and `text` is `'—'`).
- `value`: the machine value as a double; `text`: its exact decimal text with all p digits (`'1.20'`); `shadow`: the float64 shadow (may be NaN/±Infinity if it diverged).
- `arrays[].array` is the memory array the view points into; `shape` is the view's shape (`[rows, cols]` or `[n]`); `view` is the `View` object.
- `acc` is present when the routine uses `acc`; its text shows 2p digits.

### 4.3 `run.memory()` and `MemArray`

```js
{ arrays: [MemArray], scalars: [ { name, type, value, text, shadow } ], dims: { n: 3 } }
```

`MemArray` (one per memory array):

| member | description |
|---|---|
| `name`, `kind`, `type`, `mask`, `mode`, `shape`, `rows`, `cols` | declaration (vectors: `cols = 1`) |
| `exists(i, j?)` | false for masked-out cells |
| `value(i, j?)` | machine value as a double (0 if masked out) |
| `text(i, j?)` | exact decimal text, all p digits (`''` if masked out) |
| `shadow(i, j?)` | float64 shadow (ints: the value) |
| `drift(i, j?, p)` | the drift measure of §7.4: `|v − s| / max(|s|, 10^−p · max|s|)`; NaN if the shadow diverged (draw hatched) |
| `driftAll(p)` | drift of every cell in one pass, row-major `Float64Array`, same scale as `drift` (max over existing cells); NaN where the shadow diverged; 0 for int arrays and nonexistent cells |
| `values()`, `shadows()` | all cells row-major as `Float64Array` |
| `toPlain()` | `number[][]` or `number[]` |
| `buf` | the underlying `Buffer` (`m` Int32Array mantissas, `e` Int16Array exponents, `s` Float64Array shadows; int arrays: `iv`) |

Indices are 0-based everywhere in this API, as in the order code (§6.16): `value(i, j)` and the others, `state().access`, `toPlain()`/`mem`, and flat `index`. Only source line and column numbers are 1-based.

### 4.4 Tape entries

```js
{ op: '*', a: '1.23', b: '4.56', exact: '5.6088', stored: '5.61', digits: 3, cost: 1, line: 4,
  text: '1.23 × 4.56 = 5.6088 → 5.61' }
```

| `op` | meaning | `text` |
|---|---|---|
| `+ - * /` | arithmetic | `a ⊕ b = exact → stored` (× ÷ −) |
| `sqrt` | square root | `√a = exact → stored` |
| `< <= > >= == !=` | real comparison (`exact`/`stored` are `'true'`/`'false'`) | `a < b → true` |
| `max`, `min` | real max/min | `max(a, b) = stored` |
| `convert` | an int rounded on its way to a real (only when the rounding changed it) | `1234 → 1230` (p = 3) |
| `round` | reading `acc` outside an acc statement rounded it | `acc 5.6088 → 5.61` |

`exact` is the exact result. Non-terminating quotients and roots show 2P+2 significant digits (truncated) followed by `…`, where P is the precision of the operation (p, or 2p inside an acc statement). A truncated result never invents digits: when the cut falls before the decimal point it is written in scientific form (`1e9 ÷ 3` at p = 3 is `3.3333333e+8…`). `digits` is that P. `cost` is the cycles charged. Integer arithmetic is free and does not appear.

### 4.5 The immediate line: `run.execImmediate(text)`

Runs one simple statement (an assignment, including augmented and slice assignment; a swap `a, b = b, a`; a call, with its results assigned as in `t = inner(x, y)`) or evaluates one expression against the paused state (§6.13): the innermost frame, or memory when nothing is running (before, between or after calls). New variable names are created in that frame. Cycles, steps and statements are **not** counted. The line runs synchronously, to completion, under a small step budget: a call, comprehension or generator in it is bounded by `opts.stepCap` (default `IMMEDIATE_STEP_CAP`, 200,000 steps); beyond that it fails with a `step-cap` fault ("machine stopped by operator … nothing was changed"). **A line that fails changes nothing**: memory, variables and `acc` are restored to how they were. A successful statement that changes state marks the run `tampered`.

```js
run.execImmediate('A[1, 1] * 3')
// { ok: true, value: { kind: 'scalar', type: 'real', value: 6.66, text: '6.66', shadow: 6.66 },
//   tape: [TapeEntry], access: { reads, writes, scalars } }
run.execImmediate('t = sqrt(2.0)')   // { ok: true, tape, access }   (t now shows in frame())
run.execImmediate('x[0:3]')          // value: { kind: 'vector', items: [ {type, value, text, shadow} ] }  (x[0], x[1], x[2])
run.execImmediate('A[0, 0] < 0')     // value: { kind: 'boolean', value: false }
run.execImmediate('s = inner(x, y)') // { ok: true, tape, access }   (a call with its result assigned)
run.execImmediate('y = ')            // { ok: false, error: LangError }
run.execImmediate('1e301')           // { ok: false, error: LangError 'number 1e301 is out of range' }
run.execImmediate('z = x[9]')        // { ok: false, fault: Fault }   (the run itself continues)
```

Block headers (`for`, `while`, `if`, …), `return`, `break`, `continue` and `pass` are rejected ("the immediate line takes one simple statement or expression"). Errors are always returned, never thrown; afterwards the machine's tracing flag, caps, counters and `state().access`/`tape` (which still describe the last real statement) are restored. For compatibility, a declared routine called `sum` retains precedence in a standalone call or call assignment.

### 4.6 Access preview: `run.accesses()`

What the **next** statement (the one at `state().position`) would read and write, for the
access colours, without effects: it touches no memory, tape, counter, drum recency, native call
count, PRNG or `tampered`, traced or not.

```js
{ scalarReads: ['k', 'm'], scalarWrites: ['m'], indexOnly: ['i', 'n'],
  cellReads: [ { array: 'A', i: 1, j: 2, index: 5 } ], cellWrites: [ { array: 'b', i: 1, j: null, index: 1 } ] }
```

Cells are in memory coordinates (as `state().access`, also through a parameter, slice or `.T`);
`indexOnly` holds variables that occur only inside subscripts and slice bounds; lists are
deduplicated in first-occurrence order. `a and b` includes `b` only when `a` does not decide. A
call line reports each array argument whole, by parameter mode. The preview never runs a
generator or comprehension: for a statement containing one it reports, conservatively, every
named array (whole view) and every named frame scalar. Comprehension-local names are excluded. Otherwise accesses stop at the point
where evaluation would fault. All lists are empty when no statement is next. Specified in full in
`docs/redesign/INTERFACES.md` §2.

---

## 5. Faults and compile errors

### 5.1 `Fault`

```js
{ kind: 'divide-by-zero', message: 'division by zero: 1.00 / 0', routine: 'gauss', line: 3,
  stack: [ { routine: 'gauss', line: 3 } ],
  statement: 412 }   // number of the faulting statement in this deck (1-based); absent for load faults
```

A fault ends the deck (it fails). `kind`:

| kind | cause |
|---|---|
| `divide-by-zero` | real division by zero; `//` or `%` by zero |
| `sqrt-negative` | `sqrt` of a negative machine value |
| `overflow` | a result above 9.99…×10³⁰⁰ (the "non-finite value" of DESIGN §2.6) |
| `integer-overflow` | an integer value or intermediate outside ±10⁹ |
| `index` | index or slice bound out of range, of either sign (a negative one counts from the end first, §6.4, §6.5); a cell that does not exist (mask) |
| `type` | real index, slice bound or `range` argument; `range` step 0; a real operand of `//` or `%`; real stored into an int array; real passed to an int parameter or returned as an int result, … |
| `shape` | vector lengths differ (also `zip`, `@`), argument shapes inconsistent with the parameters |
| `read-only` | write to a read-only array |
| `unassigned` | a variable read before it has a value; a routine with results that reaches the end of its body without `return` |
| `cycle-cap` | more than `cyclesPerTest` cycles |
| `step-cap` | "machine stopped by operator": more than `stepsPerTest` steps |
| `call-depth` | more than 32 nested calls, or recursion at run time |
| `native` | raised by a native via `io.fault`; a native that finished without setting every result |

Loading a deck's inputs can fault (`routine: '(load)'`). Faults raised while binding a driver call report the called routine.

### 5.2 `LangError` (compile errors)

`{ routine, line, col, message }` (1-based line and column; line 1 is the body's first line, the generated def line is not numbered; `toJSON()` gives the plain object). Parse errors stop at the first error in a routine; static checks report every error they find. Messages are written for players and say what to write instead (§6.14 lists the Python habits they catch), for example:

- `unexpected indentation: indent a line only when it belongs to the if, elif, else, while or for line above it (that line ends with ':')`
- `expected an indented block after this 'for' line: indent the lines that belong to it (write pass for none)`
- `end the for line with ':'`
- `write a matrix entry as A[i, j] (one pair of brackets, with a comma), not A[i][j]`
- `'=' assigns; to compare two numbers write '=='` / `use '=' to assign; '==' is only for comparisons in an if, elif or while`
- `there is no power operator '**': multiply instead, like x * x for x squared`
- `write elif instead of else if`
- `write for i in range(n): — indices count from 0, so range(n) gives 0, 1, …, n - 1` (the old `for i = 1 to n`)
- `write a swap as a, b = b, a` / `there is no div(a, b): write a // b`
- `unknown name 'z': it is not a parameter or a dimension, and no line of this routine assigns to it. Assign it first, as in z = 0`
- `unknown routine 'frobnicate'; this job does not let you call any routines`
- `solve takes 3 arguments (A, b, x), not 2`
- `inner returns t: keep it, as in t = inner(…)` / `call inner on a line of its own: write t = inner(…), then use t`
- `inner must hand back s: end it with return s`
- `'sqrt' is disabled in this job; compute it another way`
- `the accumulator 'acc' is not available in this job`
- `'U' is read-only: it is an input (an 'in' parameter), so this routine cannot change it`
- `recursion is not allowed: a → b → a`
- `library routine 'backsolve' is not available`

The static checks: syntax (§6.2–§6.8, including every rejection of §6.14); unknown names, routines and functions; argument counts and kinds (array vs scalar, vector vs matrix); a call's results go into plain variables, exactly one per result, and a call is a statement of its own; `return` values against the routine's results (§6.9); availability of `acc`; disabled built-ins; `break` and `continue` outside a loop; assignment to dimensions, built-ins, routines, reserved names, bare array names or `in` arrays; passing a read-only array to a writable parameter; arrays stored in variables; invalid uses of matrix operands; conditions that are not comparisons; comparisons used as numbers; real literals out of range; integer literals above 10⁹; recursion in the call graph.

---

## 6. The order code

The order code reads like Python with NumPy arrays, cut down to what the machine does. This
section is its specification: the engine implements exactly this, and the in-game manual is
written from it. The machine underneath (decimal arithmetic, costs, faults, shadows, steps,
scoring) is the one of DESIGN §2 and §7; only the surface changed (DESIGN §7.14). §6.15 maps the
old surface to the new one; §6.14 lists, in one place, every deliberate difference from Python.

### 6.1 Routines, parameters, results

The job declares each routine's signature (`routines[].params`, §2.1); the player writes only the
body. The UI shows the signature as a read-only line above the editor (§6.10):

```python
def backsolve(U, b, x):      # given: n = len(b); writes x
    for i in range(n - 1, -1, -1):
        s = b[i]
        for j in range(i + 1, n):
            s -= U[i, j] * x[j]
        x[i] = s / U[i, i]
```

- **Parameters** (in the `def` line, in declaration order): every array parameter, whatever its
  mode, and every `in` scalar.
- **Results**: the routine's `out` scalar params, in declaration order, with their declared
  `type`. This is the result contract: the job definition is unchanged (an `out` scalar is still
  declared in `params`, so it is still job memory when `job.memory` is absent, and the default
  driver and `ctx.call` still bind it to the memory scalar of the same name or to the one named in
  `bindings`). In the order code results are not parameters and not variables: the routine hands
  them back with `return` (§6.9). Inside the body their names mean nothing special.
- **Dimensions** (`n`, `m`, …) are read-only ints available by name (§6.10).
- Routine and native parameters cannot be `inout` scalars (`validateJob` reports it): a value that
  goes in and comes back out is an `in` scalar plus an `out` scalar of another name. Memory
  scalars (`job.memory`) keep any mode, so a driver may still pass one call's result into another
  call. Array modes (`in`, `out`, `inout`, `scratch`) are unchanged.
- Keywords, `acc` and the original built-in names are reserved. Existing declarations
  named `sum`, `enumerate` or `zip` remain valid. A declared `sum` takes precedence in a
  standalone routine call or call assignment; in arithmetic `sum` is the reduction.

**The body** is the text in the editor, and only the body is saved, hashed, counted for SIZE and
numbered: line 1 is the body's first line. Its first statement may start in any column; every
top-level statement must start in that column (so a body written at column 0 and one pasted from a
Python file with 4-space indentation both work). A line beginning with `def` in the body is a
compile error ("the def line is given above; write only the body").

### 6.2 Lines, blocks and comments

- One statement per line. `;` is a compile error. A statement may not continue onto the next line:
  a `\` at the end of a line, or a bracket left open at the end of a line, is a compile error
  ("a statement must fit on one line").
- `#` starts a comment, to the end of the line. Blank lines and comment-only lines are ignored
  (also for indentation). There are no docstrings: a quote character is a compile error.
- **Blocks.** `if`, `elif`, `else`, `while` and `for` lines end with `:` and own the lines below
  them that are indented further. The first line of a block sets its indentation; every line of
  the block has exactly that indentation (a line indented less ends the block; one indented to a
  column between the two is a compile error). A tab advances to the next multiple of 8 columns, as
in Python, and, as in Python, mixing tabs and spaces so that the indentation would mean something
else with another tab width is a compile error ("indent with spaces only"). A
  block has at least one statement (write `pass` for none). The block may not share the header's
  line: `if x > 0: y = 1` is a compile error ("put the block on the next line, indented").

### 6.3 Values, types, names

- **int**: an exact integer. Every int value the program computes or stores is within ±10⁹;
  beyond that is the fault `integer-overflow`. An int literal is digits only (`0`, `42`); one above
  10⁹ is a compile error ("write 2000000000.0 to make it a real").
- **real**: a p-digit decimal with a float64 shadow (DESIGN §7.2). A real literal has a `.` or an
  exponent (`0.5`, `2.`, `.5`, `1e-3`, `1.5E+4`). It is rounded from its decimal text to the
  precision it is evaluated at (p digits; 2p digits in the value part of a statement that assigns
  to `acc`, §6.11), and its shadow is that rounded value. A literal out of range is a compile error.
  Underscores in numbers, hex, and `j` suffixes are compile errors.
- **Truth values** come only from comparisons and `and`/`or`/`not`, and may be used only as the
  condition of `if`, `elif` and `while`. They cannot be stored or used in arithmetic. `True`,
  `False` and `None` do not exist (compile error saying what to write instead).
- **Variables** are created by assignment, are local to one activation of one routine, and take
  the type of the value last assigned (`s = 0` then `s += x[i]` makes `s` real). Reading a
  variable before it has a value is the fault `unassigned`. A variable holds one number, never an
  array.
- **Names** are `[A-Za-z_][A-Za-z0-9_]*`. Not assignable: the keywords and rejected Python words
  of §6.8, the built-in names of §6.7 except `sum`, `zip` and `enumerate` (existing programs use
  them as scalar variable names, which stays valid), `acc` (except as §6.11 allows), the routine's dimension
  names, its array names (except as targets of element, slice or in-place assignment), and the
  names of routines and natives it may call.

Collections beyond the temporary vectors and array shapes described below are unavailable.

### 6.4 Arrays and indexing

- The routine's arrays are its array parameters and nothing else. Arrays cannot be created:
  `np.zeros(n)`, `[0] * n`, `[1, 2]` and the like are compile errors ("arrays cannot be created
  here; the arrays you may use are the ones in the def line, including its scratch arrays").
- Indices are ints and count from 0: `v[i]` for 0 ≤ i < len(v); `A[i, j]` for 0 ≤ i < rows and
  0 ≤ j < columns.
- **A negative index counts from the end**, as in Python: `v[-1]` is `v[len(v) - 1]`, and on each
  axis of a matrix `A[-1, 0]` is the last row's first entry. So the valid indices on an axis of
  length n are −n … n − 1; anything else is the fault `index`, raised when the access executes
  ("x[-6] is out of range: x has 5 entries, x[0] to x[4]"; never clamped). Free, like any
  indexing. This holds in the player's code only (also the immediate line): the host APIs
  (natives' `io.args`, drivers' `ctx.view`, `MemArray`, §6.16) stay strictly 0-based, and a
  negative index there is out of range.
- A real index is the fault `type` ("an index must be an integer, but this one is the real 2.00;
  '/' always gives a real, so use // for a whole-number quotient").
- `A[i][j]` is a compile error ("write A[i, j]"). `A[i]` on a matrix is a compile error ("write
  A[i, j] for one entry", adding "or A[i, :] for row i").
- Masks (§2.1) are unchanged: a cell outside the stored triangle faults `index`; a routine
  parameter's mask limits its view the same way.

### 6.5 Slices

| form | selects | where allowed |
|---|---|---|
| `v[a:b]` | entries a … b−1 of vector v | anywhere a vector is |
| `v[:b]`, `v[a:]`, `v[:]` | a defaults to 0, b to len(v) | anywhere a vector is |
| `A[i, a:b]`, `A[i, :]` (and omitted bounds) | part of row i | anywhere a vector is |
| `A[a:b, j]`, `A[:, j]` | part of column j | anywhere a vector is |
| `A[a:b, c:d]`, `A[:, c:d]`, `A[a:b, :]`, `A[:, :]` | a sub-matrix, a strided view | as a matrix argument, in `.shape`, or on the left of `@` |
| `v` (bare vector name) | all of v | anywhere a vector is, except as a swap target (write `v[:]`) |
| `A` (bare matrix name) | all of A | only as a call argument, in `len(A)`, `A.shape`, `A.T` and as the left operand of `@` |
| `A.T` | the transpose of A: a view of the same storage | indexed and sliced like a matrix (`A.T[i, j]` is `A[j, i]`), as a call argument, in `len(A.T)` (the columns of A) and as the left operand of `@` |

- **Half-open**: `v[a:b]` is entries a, a+1, …, b−1 and has b − a entries when b > a.
- **Bounds**, checked on every axis whenever the slice is evaluated, empty or not: each written
  bound must be an int (fault `type`). A negative bound counts from the end, as in Python
  (`x[:-1]` is all but the last entry, `x[-2:]` the last two); after that, 0 ≤ a ≤ length and
  0 ≤ b ≤ length, else the fault `index`: "x[2:9] is out of range: x has 5 entries, so slice
  bounds run from 0 to 5" (from −5 to 5 when a bound was negative). With both bounds in range,
  b ≤ a gives an empty slice (as in Python). The machine never clamps out-of-range bounds, as
  Python does. A fixed row or column index in a slice (`A[-1, :]`) counts from the end too.
- A slice step (`v[a:b:c]`, `v[::-1]`) is a compile error.
- A slice is a view of the array: storing into it stores into the array, and passing it to a
  routine passes that part of the array by reference, strides and all.
- A slice or bare vector name is a vector operand: in vector expressions, `dot`, `@`, `len`,
  `sum`/`max`/`min`, as the iterable of a `for` or a comprehension, in slice assignment and swaps
  (a swap names slices, §6.8), and as a call argument. A matrix operand (bare name, `A.T` or
  sub-matrix) can be passed to a matrix parameter, inspected with `.shape`, or multiplied by a vector with `@`.
  A bare matrix name or `A.T` can also be the argument of `len`.
- **`A.T`** is a view of A's storage with the axes exchanged: no copy, free, A's read-only flag
  kept (stores through it go into A). Its accesses are reported in A's coordinates. `A.T` of an
  array with a triangular mask (upper or lower) is a fault with a plain message.
- `rows, cols = A.shape` unpacks a matrix's dimensions into two writable scalar names.
  `a.shape[k]` reads axis k of a vector or matrix view; k is any integer expression.
  Negative axes count from the end. An invalid axis faults `index`; a real axis faults
  `type`. Try can display `a.shape` directly as a vector of integers. The metadata query itself reads no elements and costs no cycles.

### 6.6 Expressions

Operators, lowest precedence first:

| level | operators | notes |
|---|---|---|
| 1 | `or` | short-circuit; both sides are conditions |
| 2 | `and` | short-circuit |
| 3 | `not` | |
| 4 | `<` `<=` `>` `>=` `==` `!=` | not chained: `a < b < c` is a compile error ("write a < b and b < c") |
| 5 | `+` `-` | left to right |
| 6 | `*` `@` `/` `//` `%` | left to right |
| 7 | unary `-`, `+` | |
| 8 | literal, name, `v[…]`, `A[…, …]`, `A.T`, `A.shape`, built-in call, comprehension `[…]`, `( … )` | |

- Operands are evaluated left to right; each real operation is rounded once to the statement's
  precision (DESIGN §7.2). Nothing is fused or reassociated.
- `+ - *`: int with int gives an int; with a real involved the int is converted to a real (rounded
  to the statement's precision, free) and the result is real.
- `/` always gives a real (`7 / 2` is 3.5, as in Python 3).
- `//` and `%` take ints only and are **floored**, as in Python: `-7 // 2 == -4`,
  `-7 % 2 == 1`, `7 % -2 == -1`, and `a == b * (a // b) + a % b`. A real operand is the fault
  `type` when the operation executes ("// takes whole numbers only, but 2.50 is a real. There is no
  whole-number quotient of reals"). A zero divisor is the fault `divide-by-zero`. Both are free.
- Comparisons of two ints are free; a comparison involving a real is a real comparison (1 cycle),
  the int converted first. `==` and `!=` on reals compare machine values exactly.
- **Vector expressions**: `u + v` and `u - v` (equal lengths, else fault `shape`),
  `s * v`, `v * s`, `v / s`, `-v`, with `s` a scalar. Each element costs what the scalar
  operation costs. `u * v` and `u / v` are compile errors ("there is no element-by-element
  product; for the sum of products use dot(u, v)"); so are `v + s`, `s + v`, `v - s` and `s - v`,
  with a message that keeps the operator and the order ("write a loop over the entries, like
  w[i] = v[i] - s (or v[:] -= s to change v itself)"; for `s - v`, "like w[i] = s - v[i]"). A
  matrix never appears in arithmetic, except as the left operand of `@`.
- **`@`**. `x @ y` with two vector operands is exactly `dot(x, y)` (same value, rounding, cycles,
  steps and faults). `A @ x`, with `A` a matrix (bare name or `A.T`) and `x` a vector operand of
  length columns(A) (else fault `shape`), is the vector whose entry i is `dot(A[i, :], x)`, rows in
  order: m·max(0, 2n − 1) cycles and m·n steps for m rows and n columns. Memory is read row by row,
  `A[i, :]` and then `x` for each row in turn (on drum jobs that is the access order charged). A
  computed right operand (a vector expression or comprehension) is evaluated once into a
  temporary before the first row, and each row reads the temporary. Like every vector expression
  it is evaluated in full before anything is stored, so `x[:] = A @ x` uses the old `x` in every
  row. `A @ B` (matrix by matrix) is a compile error. `@` is part of `dot`: a job that disables
  `dot` disables `@` too (§10.3). `dot` itself is unchanged.
- **Comprehensions and generator expressions**: `[e for v in it]`, `[e for v in it if c]`, and the
  same without brackets as the sole argument of `sum`, `max` or `min`
  (`sum(a * b for a, b in zip(x, y))`). One `for` clause and at most one `if` filter. The
  iterable `it` is one of those a `for` loop takes (§6.8: a vector operand, `range(…)`,
  `zip(…)`, `enumerate(…)`), with the same unpacking. The binders (`v`, or `i, x`) are local to
  the comprehension: they do not create or change the routine's variables, and a binder may
  reuse a variable's name, which is unchanged afterwards. Each candidate, filtered out or not,
  takes one step; `e` and `c` cost what they would as scalar expressions. A comprehension is a
  temporary vector operand. Use it in vector arithmetic, slice assignment, `dot`,
  `sum`, `max`, `min` or `@`. Binding it to a name or passing it by reference to a routine is a compile error. Its length is capped at the number of cells of the largest array in
  the job's memory, or 64 if that is larger; a longer one faults. The step cap, the time slice
  and Stop are honoured inside the traversal (§3.3). Unary reductions and matrix-vector products also yield during evaluation.
  A fault in one of these statements discards its pending assignments; recorded machine work still counts.
- Not in the language (compile errors that say what to write): `**` and `^` ("multiply:
  x * x"), bitwise operators, conditional expressions (`a if c else b`), `lambda`, attribute
  access other than `A.T` and `A.shape` (`x.size`, `np.dot`, `math.sqrt`).
- A routine call is never part of an expression (§6.9).

### 6.7 Built-in functions

| call | result | cost |
|---|---|---|
| `sqrt(x)` | real; a negative machine value is the fault `sqrt-negative` | 8 |
| `abs(x)` | same type as x | free |
| `sign(x)` | int: 1 if x ≥ 0, −1 if x < 0. **`sign(0) == 1`** (NumPy's `sign(0)` is 0). Machine-only, no shadow | free |
| `min(a, b)`, `max(a, b)` | exactly two scalar arguments; an int if both are ints | ints free, else 1 |
| `sum(s)`, `max(s)`, `min(s)` | one argument `s`: a vector operand, a comprehension or a generator expression. Seeded with the first element, then left to right, each operation rounded (`sum` of ints stays an exact int, as int arithmetic is). Empty: `sum` gives the int 0; `max` and `min` fault | n − 1 operations at the usual cost (int operations free); steps: n for a vector operand; for a generator, one per candidate only; for a comprehension, one per candidate plus n |
| `len(a)` | int: the number of entries of a bare vector name or a vector slice (`v[a:b]`, `A[i, a:b]`, `A[a:b, j]`, omitted bounds allowed), or the number of rows of a bare matrix name or of `A.T`. Nothing else: not a sub-matrix, a vector expression or a number (compile error). The slice's bounds and row or column index are evaluated as anywhere else (their reads, cycles and faults count); the query itself reads no entry, costs nothing and takes no step | free |
| `dot(u, v)` | real; u, v vector operands of equal length (else fault `shape`). For n = 0 the real 0 at no cost; otherwise n products and n − 1 additions, accumulated left to right (`u[0]v[0] + u[1]v[1]`, then `+ u[2]v[2]`, …), each rounded; int entries are converted to reals first | 2n − 1 (0 for n = 0); n steps |

- Built-ins are used only inside expressions. A job may disable any of them (`job.disabled`);
  using a disabled built-in is a compile error.
- `zip(u, v)` and `enumerate(v)` are used only as the iterable of a `for` loop or a
  comprehension (§6.8); `range` likewise.
- In a statement that assigns to `acc` (§6.11), `sum`, `dot` and `@` are evaluated at double
  length, as `dot` always was.
- Not available, each a compile error with the replacement: `div(a, b)` and `mod(a, b)` (the old
  names: "write a // b" / "write a % b"), `pow`, `round`, `int`, `float`, `print`, `reversed`,
  `sorted`, `list`, and anything written `module.name`.
- `max` or `min` with three or more arguments is a compile error.

### 6.8 Statements

| statement | form | SIZE | steps |
|---|---|---|---|
| assignment | `target = expr` | 1 | 1 (+1 per element stored into a slice) |
| augmented | `target += expr`, `-=`, `*=`, `/=` | 1 | as assignment |
| swap | `a, b = b, a` | 1 | 1 (+1 per element per side for slices) |
| call | `f(args)`, `t = f(args)`, `t1, t2 = f(args)` | 1 | 1 |
| `if` / `elif` / `else` | `if cond:` … `elif cond:` … `else:` … | 1 per `if` and per `elif`; `else:` 0 | 1 per condition evaluated |
| `while` | `while cond:` | 1 | 1 per test, including the last |
| `for` | `for i in range(…):`, `for x in v:`, `for i, x in enumerate(v):`, `for a, b in zip(u, v):` | 1 | 1 on entry, 1 per further test, including the last (n + 1 for n iterations) |
| `break`, `continue` | | 1 | 1 |
| `return` | `return`, `return e`, `return e1, e2, …` | 1, except the final return: 0 | 1, except the final return: 0 |
| `pass` | | 0 | 0 |

**Words.** Keywords: `if elif else while for in break continue pass return and or not`.
Rejected with a message naming the word: `def class import from as lambda global nonlocal try
except finally raise with assert del yield is True False None async await match`. None of these,
and not `range`, can name a variable, routine, native or parameter. (Jobs whose results were
called `lambda` call them `lam`.)

**Tuple unpacking** is allowed only where these forms need it: `for i, x in enumerate(…)`,
`for a, b in zip(…)`, the same in a comprehension, `m, n = A.shape`, a swap and a call's results.

**Assignment targets**: a variable; an element `v[i]` or `A[i, j]`; a slice; a bare
vector name with an augmented operator; `acc`. The target's address (its index expressions and
slice bounds) is evaluated once, before the right side. Then the right side is evaluated in full;
for a slice target every element of the right side is computed before any is stored, so
overlapping slices behave as copies (`x[1:] = x[:2]` on `[1, 2, 3]` gives `[1, 1, 2]`); then the
lengths are compared (fault `shape`); then the stores happen from the first element to the last.
A fault at any point before the stores leaves memory unchanged.

- Right sides: a variable, an element or `acc` takes a scalar. A slice takes a vector of the same
  length or a scalar (every entry gets it: `x[:] = 0`, `x[a:b] += 1.0`).
- Augmented assignment `t op= e` computes `t op e` once with the target's address evaluated once
  (so `v[k] += e` reads and writes the same cell): the same arithmetic, cost and rounding as
  `t = t op e` apart from the cycles of evaluating the address a second time. On a variable it
  needs the variable to have a value (fault `unassigned`, checked before the right side is
  evaluated). On a bare vector name it works in place, as in NumPy: `v /= s`,
  `x += y`, `x -= t * y`. On a bare matrix name it is a compile error.
- A bare array name with `=` is a compile error: "x is an array: to store into every entry write
  x[:] = …"; for a
  matrix "assign A's entries one at a time, like A[i, j] = …". This catches the NumPy habit
  `x = y`, which would rebind a name rather than copy.
- A variable cannot be given an array: `y = x` with x an array, or `y = x[0:3]`, is a compile
  error ("a variable holds one number; to copy x into another array write z[:] = x").
- `//=`, `%=` and `**=` are compile errors, each with its own spelling ("write k = k // 2",
  "write k = k % 2", "there is no power operator: write x = x * x"). Chained assignment
  (`a = b = 0`) is a compile error.

**Swap.** A line with two targets on the left and two expressions on the right is a swap when the
right side is exactly the left side's two targets in the other order, compared token by token as
written (spacing aside): `a, b = b, a`, `x[i], x[k] = x[k], x[i]`,
`A[k, :], A[q, :] = A[q, :], A[k, :]`. Order of work: the left target's address, then the right
target's; then both values are read (slices copied in full); then the left target is stored, then
the right. Both targets are scalars (variables or elements) or both are vector operands of equal
length (else fault `shape`); `acc` cannot be swapped. Vectors are swapped by naming slices:
`x[:], y[:] = y[:], x[:]` exchanges the contents; `x, y = y, x` with x, y arrays is a compile error
saying so (in Python it would only exchange the names). A swap costs nothing.

Two deliberate differences from Python, both stated in the manual:
- Slices swap by value. In NumPy `A[0, :], A[1, :] = A[1, :], A[0, :]` leaves both rows equal to
  the second (the right side holds views); the machine exchanges them.
- Addresses are taken before anything is stored. `i, x[i] = x[i], i` with `i = 0` writes x[0];
  Python would assign i first and then write x at the new i.

Multiple assignment supports swaps, matrix shapes and routine results (§6.9).
For other expressions such as `a, b = b, a + b`, use separate statements.

**Conditions** of `if`, `elif` and `while` are comparisons, possibly joined by `and`, `or`,
`not` and parentheses. A bare number or variable as a condition is a compile error ("write the
comparison: if x != 0:"). `else if` is a compile error ("write elif").

**`for i in range(…)`**: `range(stop)`, `range(start, stop)` or `range(start, stop, step)`.

- The arguments are evaluated once, on entry, left to right. They must be ints (fault `type`
  naming the real value), and `step` must not be 0 (fault `type`: "range step must not be 0").
- The values are start, start + step, start + 2·step, … while < stop (step > 0) or > stop
  (step < 0). `start` defaults to 0 and `step` to 1. An empty range runs the body zero times.
  `range(n - 1, -1, -1)` counts n − 1 down to 0. The values given to the loop variable all lie
  between start and stop, so within ±10⁹; the hidden counter that finds the end never faults.
- Each iteration assigns the next value to the loop variable. Assigning to the loop variable in
  the body does not change the iteration. After the loop the variable holds the last value it was
  given (unchanged if the body never ran).
- The loop variable may not be an array, a dimension, `acc` or a reserved name.

**`for x in v`, `enumerate`, `zip`**: `for x in v:` with v a vector operand (bare name, slice,
including slices of `A.T`); `for i, x in enumerate(v):` (i counts from 0); `for a, b in zip(u, v):`
(vector operands, one variable each). The views and their lengths are fixed on entry;
`zip` of unequal lengths is the fault `shape`, on entry. Each iteration costs one step, as a
`range` loop does (n + 1 tests for n entries), and reads its elements at the start of the
iteration, so a store into a later entry in the body is seen when the loop reaches it. The
loop variables follow the rules of `for i in range`: they keep their last values afterwards.
The same iterables, with `range(…)`, serve comprehensions (§6.6). `for` over anything else is a
compile error. `for … else` and
`while … else` are compile errors.

**`break`** leaves the innermost loop. **`continue`** goes on to the innermost loop's next
iteration: in a `for`, the counter advances and the loop test runs (a step); in a `while`, the
condition is tested again. Outside a loop both are compile errors.

**`pass`** does nothing: it is not counted in SIZE, executes no step and cannot carry a
breakpoint.

### 6.9 Calls and results

A routine (or native) the job may call is called only as a statement:

```python
backsolve(A, b, x)          # a routine without results
s = inner(x, y)             # one result
c, s = turn(x, y, k)        # two results, in the order of the signature line
```

- **Arguments**: one per parameter of the def line, in order; keyword arguments (`f(x=1)`) are
  compile errors. An array parameter takes a bare array name or a slice (a sub-matrix
  `A[a:b, c:d]` only here); an `in` scalar takes any scalar expression, including `acc` (read
  rounded to p). An `int` parameter faults `type` on a real; a `real` parameter converts an int.
  Arrays bind by reference, dimensions are bound from the argument shapes, and the read-only rules
  hold (§2.1). Arguments are evaluated left to right before the call.
- **Targets**: a routine with k results must be called with exactly k targets on the left, each a
  plain variable name (not an element, slice, array, dimension, reserved name or `acc`): "a
  routine's results go into variables: write t = inner(x, y), then v[i] = t". Calling it without
  targets (discarding its results) is a compile error. A routine without results cannot have
  targets.
- A call inside an expression (`y = 2 * inner(x, y)`, `if inner(x, y) > 0:`, `s += inner(x, y)`)
  is a compile error: "call inner on a line of its own: t = inner(x, y), then use t". So a call
  is always one statement, and stepping and cost are as before.
- **`return`** ends the routine. In a routine with k results it must give exactly k values,
  `return e1, …, ek` (compile error otherwise). The values are evaluated left to right at the
  routine's precision; then each is checked against its result's type (a real for an `int` result
  is the fault `type`, raised at the `return`; an int for a real result is converted, free); then
  the cycle and step caps are checked; only when all this passes does the routine end and are the
  caller's targets assigned, in order, with values and shadows. A fault in a `return` (including a
  cap reached by its own work) leaves the caller's variables as they were.
  - `return` with no value in a routine that has results is a compile error ("inner returns s:
    write return s").
  - A routine with results whose body has no `return` with values is a compile error ("inner
    must end with return s").
  - Reaching the end of the body without a `return` in a routine with results is the fault
    `unassigned`: "inner ended without returning s: end it with return s".
  - In a routine without results, `return` alone leaves early and `return e` is a compile error
    ("backsolve returns nothing: its results are written into x").
  - A result cannot be an array (`return x` with x an array is a compile error).
- **The final return** is the `return` that is the last statement of the body at top level
  (ignoring `pass`), when each value it gives is a variable name or `acc` (or it gives none). It
  executes as the routine's ending: it takes no step and is not counted in SIZE. Any other
  `return` (inside a block, or giving a literal or an expression) is a statement like any other:
  one step, one SIZE. So converting a routine that set its `out` scalars and ended by falling off
  the end (or by an early `return`) to one that ends with `return s` (and has `return s` where it
  had `return`) changes neither steps nor SIZE.
- **Natives** are called the same way. A native's result handles (`io.args[name].set(…)`) stage
  the value; the caller's targets are assigned only after `run` has returned, every result has a
  value, and the native's cost has been charged and the cycle and step caps checked. A native that
  finishes without setting every result is the fault `native` ("… did not give a value for s"), a
  job authoring bug. Only results are staged: what `run` wrote into arrays stays written whatever
  happens after.
- No recursion (compile error over the whole call graph; fault `call-depth` as a backstop); at
  most 32 nested calls.

The driver (`ctx.call`, §2.5) is unchanged: results are stored in the memory scalars bound to the
`out` parameters (by default those of the same name), under the same rules.

**While a routine runs** its results do not exist yet. What the console and `checkLive()` (§3.3)
show for one is a **provisional preview**, labelled as such: the outermost routine's variable that
its final return names in that result's position (`return t` previews the result from `t`), while
that variable has a value. If the routine has no final return, or the final return gives `acc` in
that position, the result is shown as waiting. The preview reaches the memory scalar the result is
bound to (`bindings`), and it belongs to the call that is running: a driver's later call starts
with its results waiting again. A deck run gives these as
`previews(): { memoryName: value | undefined }`. The value that counts is always the one returned.

### 6.10 Dimensions and the signature line

A routine's dimension names (§2.1) are read-only ints inside it. They stay predefined for now
(PLAN §2.1 removes them in a later step); `len(v)`, `len(A)` and `A.shape` give the same sizes. The signature line is generated
from the routine's declaration and lives outside the body (§6.1): it is not saved, hashed,
counted or numbered. `signature(job, routineName)` (exported by `runner.js`) returns what the UI
shows above the editor, also for read-only library tabs (where `job` is the owning job):

```js
{ def: 'def eliminate(A, b, x):', note: 'given: n = len(b); changes A, b; writes x',
  params: [{ name, kind, type, mode }], results: [{ name, type }],
  dims: [{ name, text: 'n = len(b)' }] }
```

- `def` lists the parameters (§6.1); an `int` parameter is written `p: int`.
- `note` joins these parts with `; `:
  1. **Dimensions**, as one part `given: m = len(w), n = len(B)` (the texts joined with `, `). The
     word `given:` makes the line read as a statement of what the routine already has: without it
     a playtester typed `m = len(w)` as the first line of the body. Each is described from the first `(parameter, axis, offset)` that binds it,
     taking vectors before matrices and offset 0 before others: a vector axis gives
     `n = len(x)`; a matrix row axis gives `m = len(A)`; a matrix column axis gives
     `n = columns of A`; a shape entry `n-k` or `n+k` adds `+ k` or `- k` (`n = len(e) + 1`). A
     job dimension that no shape mentions is described by `job.dimText[name]` (for example
     `m = cells along a side of the plate`), else `m given` (in `note` just its name:
     `given: n = len(b), m`). The values on the current deck are shown by the console's variables,
     not in this line. Assigning to a dimension is a compile error that says it is already given.
  2. `changes A, b` for `inout` arrays; `writes x` for `out` arrays; `scratch w` for `scratch`
     arrays (`in` arrays are not listed: the routine only reads them).
  3. `returns s` / `returns c, s` for results.
- The card's `given` names every dimension the routine uses and says what it is.

### 6.11 The accumulator (feature `acc`)

`acc` is a register with 2p digits, one per routine activation, starting at 0. The value of a
statement that assigns to `acc` (`acc = …`, `acc += …`) is evaluated at 2p digits: its real
literals are rounded from their text to 2p digits, ints met in real arithmetic are converted at
2p, products of p-digit numbers are therefore exact, and `acc` itself is read unrounded; int-only
subexpressions stay ints. **Addresses are not widened**: an index or slice bound inside such a
statement (`acc += A[i, k + sign(t - 1.0)] * x[k]`) is evaluated at p digits like anywhere else,
`acc` read there rounded to p. Reading `acc` in any other statement rounds it to p digits (free;
tape entry `round`).
`acc` cannot be swapped, be a loop variable or receive a call's result; it may be passed to an
`in` scalar parameter and returned (`return acc`), both rounded to p.

### 6.12 Costs, steps and SIZE

Costs and steps are those of the machine (§2.7, DESIGN §2.2, §7.3), with the new operators placed
as the old ones were:

- Cycles: real `+ − ×` 1; real comparison (including int with real) 1; real `max`/`min` 1; real
  `/` 4; `sqrt` 8; `dot` and `x @ y` of length n 2n − 1 (0 when n = 0); `A @ x` m·max(0, 2n − 1);
  `sum`/`max`/`min` of n elements n − 1 operations. Free: everything on ints
  (`+ - * // %`, comparisons, `min`/`max`), converting an int to a real, `abs`, unary minus, `sign`,
  `len`, `.shape`, `.T`, negative indices, assignment, swap, indexing, slicing, control flow,
  calls and returns. Natives cost their
  stated cost. Vector expressions cost per element what the scalar loop would.
- Steps: one per executed statement (each `if`/`elif` condition evaluated, each loop test
  including the one that leaves the loop, each call, `break`, `continue`, and every `return`
  except the final return); plus one per element for each slice store, slice swap, `dot` and
  `x @ y`; m·n for `A @ x`; n for `sum`/`max`/`min` of a vector operand; one per candidate of a
  comprehension or generator (a reduction over a comprehension adds n more for the n elements
  it produced; one over a generator adds nothing); plus one per driver `ctx.call`. `pass` and the final return charge no statement step. A
  `for x in v`/`enumerate`/`zip` loop takes n + 1 steps for its tests, like `range`.
- **Access order.** A vector statement reads all its operands, then writes (§6.8). On drum jobs
  that is a different access order from the element loop and costs accordingly; `A @ x` reads
  `A[i, :]` then the memory-backed `x` for each row in turn.
- **SIZE** counts statements as in §6.8: not counted are `else:` lines, comments, `pass` and the
  final return (§6.9).
- **When faults fall.** These orders are the old machine's and are kept exactly, since a run that
  faults reports the cycles and steps spent up to the fault:
  - cycles are charged by each primitive operation as it succeeds (the one that faults charges
    nothing); the cycle and step caps are checked after each counted statement, after each
    native, before a `return` publishes results, and when a driver's `ctx.call` has charged its
    step (before the routine starts). New traversals also check caps within the statement (§6.6);
  - a statement's step is charged before it executes; the final return charges none, but the
    debugger stops on it (it counts in `statements`, the number used to replay a run to just
    before a fault);
  - `dot(u, v)` evaluates both operands, checks their lengths, then charges its n element steps,
    then multiplies and adds left to right (a fault in the second product still leaves all n steps
    charged);
  - an augmented assignment to a variable reads the variable (fault `unassigned`) before
    evaluating the right side; to an element, it evaluates the address, then the right side, then
    reads the old value; to a slice or bare vector, it evaluates the target's view, then the right
    side, then compares lengths, then reads the old entries;
  - a slice store checks the target is writable and that every destination entry exists (masks)
    before storing any, then stores from the first entry to the last, then charges one step per
    entry.

### 6.13 The immediate line

One simple statement or one expression, in the same syntax, run against the paused frame (§4.5):
an assignment (including augmented and slice assignment), a swap, a call with its results assigned
(`t = inner(x, y)`; new variable names are created), or an expression whose value is shown
(`A[0, 0] * 2`, `x[0:3]`, `dot(x, y)`, `A[1, 1] < 0`, `len(x)`, `x[-1]`, `A @ x`,
`sum(x[i] * y[i] for i in range(len(x)))`). Dimension names stay available there for now. `return`, `break`, `continue`,
`pass` and block headers are rejected ("the immediate line takes one simple statement or
expression").

### 6.14 Differences from Python, in one place

Python habits that the machine treats differently, or rejects. The manual repeats this table.
Every rejection says what to write instead; all are compile errors except `//`/`%` on reals,
which fault when they execute.

**Works differently (runs, with a different result):**

| Python / NumPy | the order code |
|---|---|
| ints are unbounded | ints stay within ±10⁹ (fault `integer-overflow`) |
| floats are binary doubles | reals are p-digit decimals, every result rounded |
| `np.sign(0) == 0` | `sign(0) == 1` |
| `//` and `%` work on floats | `//` and `%` take ints only (fault `type` on a real) |
| slice bounds past the end are clamped | they fault `index` (negative indices and bounds do count from the end, as in Python) |
| `A.T` of any array | a fault on an array with a triangular mask |
| `x[:] = A @ x` | the same (the right side is complete before any store), at dot's cost per row |
| `A[0, :], A[1, :] = A[1, :], A[0, :]` copies a view (both rows end equal) | the rows are exchanged |
| `i, x[i] = x[i], i` assigns i, then writes x at the new i | both addresses are taken first |
| any value can be a condition | conditions are comparisons |
| `x = y` binds a name to an array | rejected: `x[:] = y` copies |

**Rejected:**

| written | message says |
|---|---|
| `x, y = y, x` (arrays) | `x[:], y[:] = y[:], x[:]` exchanges the contents |
| `x ** 2`, `x ^ 2`, `pow(x, 2)` | multiply: `x * x` |
| `[0] * n`, `[1, 2]`, `np.zeros(n)`, `np.array(…)` | arrays cannot be created; use the def line's arrays (scratch included) |
| `A[i][j]` | write `A[i, j]` |
| `A[i]` (matrix) | write `A[i, j]`, or `A[i, :]` for row i |
| `x = y`, `x = 0` (x an array) | write `x[:] = y`, `x[:] = 0`, or one entry at a time |
| `y = x` (x an array, y a variable) | a variable holds one number |
| `x[a:b:c]`, `x[::-1]` | slices have no step |
| `a < b < c` | write `a < b and b < c` |
| `if x:`, `while k:` | write the comparison: `if x != 0:` |
| `True`, `False`, `None` | conditions are comparisons; there are no truth values to store |
| `else if` | write `elif` |
| `for` over anything but a vector, `range`, `zip` or `enumerate` | `for i in range(len(v)):` and use `v[i]` |
| `[e for i in a for j in b]`, a second `if` in a comprehension | one `for` clause and at most one `if` filter |
| `y = [e for …]`, a comprehension passed to a routine | a comprehension is a temporary: assign it to a slice (`y[:] = […]`) or reduce it |
| `for … else`, `while … else` | not in the order code |
| `a, b = 1, 2`; `a = b = 0` | one assignment per line (two-target forms are a swap, shape unpacking or a call's results) |
| `k //= 2`, `k %= 2`, `x **= 2` | `k = k // 2`; `k = k % 2`; `x = x * x` |
| `div(a, b)`, `mod(a, b)` | write `a // b`, `a % b` |
| `int(x)`, `float(k)`, `round(x)` | ints become reals by themselves when mixed with a real; a real never becomes an int |
| `min(a, b, c)` | `max` and `min` take two numbers or one sequence |
| `w[:] = v + 1` (vector plus number) | a loop: `w[i] = v[i] + 1`; or `v[:] += 1` to change v itself |
| `print(…)` | memory shows every variable and array as the program runs |
| `def …`, `class`, `import`, `from`, `lambda`, `global`, `try`, `with`, `assert`, `del`, `yield`, `raise`, `is` | not in the order code (each named) |
| `x.size`, `np.dot(…)`, `math.sqrt(…)` | no modules or attributes other than `A.T` and `A.shape`: `sqrt` and `dot` are built in; sizes are `len(x)`, `A.shape` |
| `A @ B` (two matrices) | no matrix-by-matrix product: write the loop |
| `"…"`, `'…'` | there are no strings |
| `;`, `\` at the end of a line, a bracket left open at the end of a line | one statement per line, on one line |
| `if x > 0: y = 1` | put the block on the next line, indented |
| `return` without a value where results are due; `return x` in a routine without results | see §6.9 |
| `y = 2 * f(x)` (a routine call in an expression); `f(x)` with its results dropped | see §6.9 |
| `f(x=1)` | arguments are given in the order of the def line |

### 6.15 From the old order code

For authors converting sources:

| old | new |
|---|---|
| `for i = 1 to n` | `for i in range(n):`, and every index made from i shifts down by one |
| `for i = n downto 1` | `for i in range(n - 1, -1, -1):` |
| `for j = i+1 to n` | `for j in range(i + 1, n):` (with i already 0-based) |
| `while c` / `if c` / `else if c` / `else` | `while c:` / `if c:` / `elif c:` / `else:` |
| `swap a, b` | `a, b = b, a` (`a[:], b[:] = b[:], a[:]` for whole vectors) |
| `div(a, b)`, `mod(a, b)` | `a // b`, `a % b` |
| `v[a:b]` (inclusive, 1-based) | `v[a-1:b]` (half-open, 0-based) |
| `v = expr` (whole vector) | `v[:] = expr` |
| `s = …` into an `out` scalar, then the end of the routine | the same assignment, then `return s` as the final return |
| `return` in a routine with `out` scalars | `return s` (results by name) |
| `f(x, y, s)` with s an `out` scalar | `s = f(x, y)` |
| a result named `lambda` | `lam` |
| permutation and index vectors holding 1 … n | holding 0 … n − 1 |

Only **addresses** shift. A loop variable used as a number keeps its old value: `v[i] = i` over
`for i = 1 to n` becomes `v[i] = i + 1` over `for i in range(n)` (the starting vector is still
1, 2, …, n). An iteration counter whose value matters (`if mod(it, 4) == 0` over
`for it = 1 to 400`) keeps its old range: `for it in range(1, 401):` with `if it % 4 == 0:`. Keep
the old statements (a converted routine should have the same statements, so the same steps and
SIZE): `c = 1`, `s = 0`, `return` becomes `c = 1`, `s = 0`, `return c, s`, not `return 1, 0`.

**What is preserved, and the exceptions.** The machine did not change, so a faithful conversion of
a program gives the same cycles, steps, acceptance, ERROR and fault kind on every deck, and leaves
the same real values and shadows in memory. `test/migration-baseline.test.js` holds every listed
solution and Bureau source to that, deck by deck (decks by position, since their names may now
read `x[0]`), against figures frozen on the old code: `test/fixtures/order-code-baseline.json`
(`scripts/baseline.mjs`) and `test/fixtures/order-code-state.json`
(`scripts/baseline-state.mjs`, fingerprints of the real inputs and of the real memory and scalars
left behind; int arrays are left out because index data moved to 0-based). Old programs in
general can behave differently in these ways, all deliberate:

- a slice with a bound out of range now faults even when it would be empty (old `x[9:3]` on three
  entries was empty; `x[8:3]` faults);
- a routine's results reach the caller together, at `return`, after all are checked: a fault part
  way through no longer leaves some results assigned; a native's results likewise, after its cost
  and the caps; a native that sets no value for a result faults `native`;
- a routine with results that ends without `return` faults `unassigned`, where it used to leave
  its unset `out` scalars as they were;
- negative indices and slice bounds, which faulted, now count from the end (redesign step A);
- an explicit `return` that was the old routine's last statement (`s = 1`, then `return`) cost a
  step and a SIZE; its conversion, the final return `return s`, costs neither (no shipped source
  ended that way);
- a driver's `ctx.call` that takes the run over the step cap now faults before the routine
  starts, where the old machine entered it and faulted after its first statement (one statement's
  work less is done and counted);
- the debugger now also stops on the final return (it takes no step: `statements` counts it,
  `steps` does not), so STEP shows the routine about to return.

**Saves** (`src/ui/save-format.js`, save version 3). The game converts no player program. When a
version 1 or 2 save is loaded or imported:

- every non-empty routine text in every slot becomes a comment block: one notice line ("# Written
  in the old order code, which counted from 1. Kept as comments; write the routine below.") and
  the old lines, each behind `# `, then an empty line. The routine body is otherwise empty: a
  routine with results does not compile until rewritten, and one without does nothing (its slot's
  figures are those of the old code until it is checked again). Comment lines never count as
  typed code (tutorial steps, "has the player written anything");
- each slot's recorded result and the job's accepted figures are kept and marked `oldCode: true`;
  the UI shows them as figures of the old code. A job accepted before stays accepted (`solved`),
  so no chapter locks again;
- the player's library pins move out of `library` into `archivedLibrary`, which nothing resolves:
  every library routine is the Bureau's again (version 0) until the player pins anew. A new pin
  takes a version above the archived one, so no old record of library versions can look current;
  accepted figures that used old pins are therefore stale as well as old;
- `view.checked` (the hash of the checked program on screen) is cleared;
- the migration is idempotent (a version 3 save passes through unchanged) and the save is written
  under a new storage key (`machine-epsilon.save.v3`), so an old tab still open on version 2 code
  cannot overwrite it; the version 2 key is read once for migration and never written.

### 6.16 Index conventions outside the order code

Everything that holds or takes an index is 0-based, so that a job author's JS and a player's code
agree. Only the player's code accepts negative indices (§6.4); every host API below is strict, and
a negative index there is out of range:

- Natives: `io.args[name].get(i[, j])`, `shadow(i[, j])`, `set(i[, j], value, shadow)` take
  0-based indices into the argument as the native sees it (a slice argument starts at its own 0).
  A native that returns indices (in an int array) returns 0-based ones.
- Drivers: `ctx.view(name, rows, cols)` takes, per axis, an index, a half-open `[lo, hi)` pair or
  `null` (all), 0-based: `ctx.view('B', null, 2)` is column 2 of B (its third column);
  `ctx.view('x', [0, 3])` is x[0:3].
- `MemArray.value/text/shadow/exists/drift(i, j)` are 0-based, and `state().access` reads and
  writes give 0-based `i`, `j` of the memory array (with flat `index` as before). `mem`,
  `toPlain()` and `index` already were 0-based.
- Fault and check messages print indices the player's way: `x[0]`, `A[2, 0]`.
- Deck data: permutation vectors, index lists and any index in a deck or a check are 0-based.
- Source line and column numbers (compile errors, faults, breakpoints, positions, tape) stay
  1-based: line 1 is the body's first line.

---

## 7. `ref.js`: float64 helpers and the PRNG

Exported as `ref` (namespace) from `index.js`; `makeRng` is also exported directly. Vectors are `number[]`, matrices `number[][]` (rows), 0-based.

**PRNG** — `makeRng(seed)` (sfc32 seeded by a hash of `String(seed)`; identical sequences everywhere):

| method | result |
|---|---|
| `next()` | uniform in [0, 1), 53 random bits |
| `uniform(lo = 0, hi = 1)` | uniform real in [lo, hi) |
| `int(lo, hi)` | uniform integer in [lo, hi], inclusive |
| `normal(mu = 0, sigma = 1)` | normal deviate (Box–Muller) |
| `choice(arr)`, `shuffle(arr)` | random element; in-place shuffle (returns arr) |
| `vector(n, lo = -1, hi = 1)`, `matrix(r, c = r, lo = -1, hi = 1)` | uniform random arrays |
| `fork(label)` | an independent generator derived from this one |

**Linear algebra** (all float64):

| function | result |
|---|---|
| `zeros(n)`, `zeros(r, c)`, `identity(n)`, `copy(A)`, `column(A, j)` | constructors |
| `dot(x, y)`, `add(x, y)`, `sub(x, y)`, `scale(a, x)` | vector arithmetic |
| `norm1(x)`, `norm2(x)` (overflow-safe), `normInf(x)`, `relError(x, y)` = ‖x−y‖∞/‖y‖∞ | vector norms |
| `transpose(A)`, `matvec(A, x)`, `matmul(A, B)`, `matsub(A, B)` | matrix arithmetic |
| `matNorm1(A)`, `matNormInf(A)`, `normFro(A)`, `maxAbs(A)` | matrix norms |
| `residual(A, x, b)` | b − Ax |
| `scaledResidual(A, x, b)` | ‖b − Ax‖∞ / (‖A‖∞‖x‖∞ + ‖b‖∞), computed on scaled copies so it never under- or overflows (any finite inputs; 0 when A or x is zero and b is zero, 1 when only b is nonzero) |
| `orthogonalityError(Q)` | ‖QᵀQ − I‖_F |
| `lu(A)` | `{ LU, perm, sign }`, partial pivoting; throws if exactly singular |
| `solve(A, b)` | dense solve (GEPP) |
| `solveUpper(U, b)`, `solveLower(L, b, unit = false)` | triangular solves |
| `inverse(A)`, `det(A)`, `cond1(A)` (Infinity if singular) | |
| `symEig(A)` | `{ values (ascending), vectors }`: cyclic Jacobi on A scaled to max |aᵢⱼ| = 1 (robust from 1e-300 to 1e300); column k of `vectors` is the unit eigenvector for `values[k]`; uses the symmetric part of A |

---

## 8. Low-level modules

Most code needs only §§1–7. These are exported for tests, tools and advanced UI use.

### 8.1 `fp` (exact decimal arithmetic)

A real is `Real { m, e, s }`: value m × 10^e with m an integer normalised to P digits (10^(P−1) ≤ |m| < 10^P), zero is (0, 0), s is the shadow. Treat Reals as immutable.

| export | description |
|---|---|
| `add(a, b, P)`, `sub`, `mul`, `div`, `sqrt(a, P)` | exact, rounded once to P digits, ties to even; P ≤ 7 uses float64 integers, larger P uses BigInt. Throw `MachineFault` (`divide-by-zero`, `sqrt-negative`, `overflow`); results below 10⁻³⁰⁰ flush to zero |
| `fast`, `big` | the two implementations `{ add, sub, mul, div, sqrt }` (for differential tests) |
| `neg(a)`, `abs(a)`, `cmp(a, b)` (−1/0/1, exact for any normalisation), `round(a, P)` | |
| `fromInt(n, P)` | int → real (shadow = n) |
| `fromString(text, P)`, `fromValue(x, P)` | correctly rounded from decimal text / a number via its shortest text (shadow = rounded value) |
| `toNumber(a)` | nearest double |
| `toText(a)` | exact decimal text with all mantissa digits: positional for exponents −7…14 (`'0.000123'`, `'1.20'`, `'12300'`), scientific otherwise (`'1.23e-8'`, `'4.5e+20'`) |
| `exactText(op, a, b, P)` | the exact result for the tape (`op` in `+ - * / sqrt`) |
| `ZERO`, `MAX_FAST_P` (7), `MAX_P` (14), `EXP_LIMIT` (300), `MachineFault` | |

### 8.2 `lang`

`tokenize(src)`, `parse(src, { allowExpr })` → statement AST of a routine body (nodes carry `line`, `col`; statements `assign`, `swap`, `call` with its result targets, `for` over `range`, `foreach` over vector views, `unpack` for matrix shape, `while`, `if` with its `elif` branches, `break`, `continue`, `pass`, `return`), `analyze(ast, env)` → `{ errors, locals, dims, calls }` (annotates expression nodes with `.shape`: `'s'`, `'v'`, `'m'`, `'b'`, and marks the final return `.final`), `finalReturn(ast)` (the final return of §6.9, or null), `countStatements(ast)` (SIZE, §6.12), `LangError`, `BUILTINS`, `KEYWORDS`, `RESERVED` (every name that cannot name a variable, routine or parameter, §6.8), `INT_LIMIT`.

### 8.3 `vm`

`prepareProgram({ p, routines: [{ name, params, source, features, disabled, callables }], natives })` → program with `errors`; `new VM(program, { cycleCap, stepCap, tracing, test })`; `vm.invoke(name, args, callerFrame, line)`; `vm.run(maxSteps, deadline, breakpoints)` → `'paused' | 'done' | 'fault'`; `vm.position()`, `vm.callStack()`, `vm.frameInfo(depth)`, `vm.lastAccess()`, `vm.execImmediate(text)`, `vm.cycles`, `vm.steps`, `vm.tape`, `vm.fault`. `Buffer`, `View`, `Frame`, `describeValue(v)`, `DEFAULT_STEP_CAP`, `DEFAULT_CYCLE_CAP`, `MAX_DEPTH`. The runner wraps all of this; prefer `JobSession`.

---

## 9. Decisions

Where DESIGN.md is silent or ambiguous, the engine does the following. These decisions were made for the first, BASIC-like order code; where the Python-style order code of §6 changed one, the entry says so and §6 is what holds.

**Arithmetic**
1. The exponent limit is on the scientific exponent: nonzero machine values lie in [10⁻³⁰⁰, 9.99…×10³⁰⁰]. Results above fault `overflow`. Results whose rounded value is below 10⁻³⁰⁰ flush to zero (no subnormals, no fault; coordinator's decision): the machine value and the tape's stored value are 0, the shadow keeps the unrounded float64 value. The same applies to literals and inputs.
2. Addition: the float64 path computes exactly whenever the exponent gap is ≤ p+1 (< 10¹⁵ < 2⁵³) and returns the larger operand unchanged when the gap is ≥ p+2, which provably equals rounding with a p+2-digit alignment and sticky digit (the smaller operand is below a hundredth of the larger's last place). The literal p+2-with-sticky rule would need 10^(2p+2) = 10¹⁶ > 2⁵³ at p = 7. The BigInt path implements the sticky rule literally; both are differential-tested against decimal.js.
3. Division rounds from the integer quotient of m₁·10^(P+1) by m₂ with the remainder as a sticky bit; square root from the integer root of a 2P−1 or 2P digit integer with the remainder test "round up iff N − r² > r" (ties are impossible).
4. JS number inputs (and native outputs) are read through their shortest round-trip decimal text, then correctly rounded: `0.155` at 2 digits is 0.16, although the double is slightly below 0.155. Strings are accepted for exact decimal input.
5. Literals' and inputs' shadows equal the rounded machine value; an int converted to a real has the exact int as its shadow.
6. Display text keeps all p digits (`1.20`), positional for exponents −7…14, scientific otherwise.
7. Tape: a non-terminating exact result shows 2P+2 truncated digits and `…`, where P is the precision of that operation (so 4p+2 inside acc statements); scientific form when the cut precedes the decimal point.

**Language**
8. Variables are dynamically typed (take the type of the last assigned value). Truth values cannot be stored. `and`/`or` short-circuit (skipped comparisons cost nothing).
9. `sign` returns an int. `abs` and negation apply to the shadow. Real `max`/`min` cost 1 and pick by machine value; the shadow is max/min of the shadows (the unrounded program would compute that). Int-only `max`/`min` are free.
10. A mixed int/real comparison is a real comparison (int rounded to p, 1 cycle).
11. `dot` of length n costs 2n − 1 (no addition to an initial zero), accumulating left to right. It is always real (§2.4 says `dot(u, v) → real`): int elements are converted and cost like reals; `dot` of empty vectors is the real 0.
12. Routines are called only as statements; built-ins only inside expressions; in statement position a declared routine resolves before a built-in. Hence a library routine named `dot` (job 0.2 exports one) and the vector built-in `dot()` coexist: `dot(x, y, s)` on its own line is the routine, `s = dot(x, y)` is the built-in. (On the immediate line, where a bare expression is also allowed, the argument count decides.) *(Superseded by §6.1 and §6.9: a routine or native may not be named like a built-in, and job 0.2 exports `inner`; a routine is still called only as a statement, its results received as `t = inner(x, y)`.)*
13. `for`: hidden counter; the loop variable keeps the last value assigned; assigning it in the body does not affect iteration. Loop bounds are ints (thus within ±10⁹). *(Kept by §6.8 for `for i in range(…)`, which adds a step argument and the fault for a step of 0.)*
14. Slices with b < a are empty; bounds are checked only for non-empty slices. Bare array names: whole vector in vector contexts; passing bare array names to routines needs no feature (Chapter 1 calls `backsolve(A, b, x)` before the vector unit exists). *(Changed by §6.5: slices are half-open and 0-based, and bounds are checked whenever a slice is evaluated, empty or not. Bare array names are unchanged.)*
15. `acc` is per routine activation (a callee cannot clobber the caller's), starts at 0, and is not allowed as a loop variable, swap operand or `out` argument. Acc statements cost the same as ordinary ones. *(Restated by §6.11: `acc` cannot receive a call's result, since there are no `out` arguments; it may be returned.)*
16. SIZE counts statements as in §2.7; `else` lines are not statements. *(Extended by §6.12: `pass` and the final return are not counted either.)*
17. A tab advances to the next multiple of 4 columns. A uniformly indented body is accepted. *(Kept by §6.1–§6.2.)*
18. Integer literals above 10⁹ are compile errors (the message suggests a real literal); real literals out of range are compile errors. *(Kept by §6.3.)*

**Arrays and calls**
19. Param modes are `in`, `out`, `inout` and `scratch` (arrays; behaves as `inout`). Out arrays are not cleared on a call; memory starts at zero. `out` scalars start unassigned and must be assigned before returning; `inout` scalars copy in and out. *(Changed by §6.1 and §6.9: `out` scalars are results, given by `return`; routine and native parameters cannot be `inout` scalars.)*
20. No scratch is allocated automatically: callers pass every array, so a job's declared storage is the whole truth (§7.8).
21. A routine's dimension names are the names in its params' shapes (bound from argument shapes at each call) plus its job's `dims` (taken from the running deck when no argument fixes them). Shape entries may be `n`, `n+k`, `n-k` or an integer.
22. Masks exist at two levels: memory arrays (cells that do not exist at all) and parameters (the routine may use only that triangle of what it was given; sub-matrices shift the diagonal accordingly).
23. Read-only violations are caught statically when the routine writes its own `in` array or passes it to a writable parameter; run-time checks remain for everything else.
24. Recursion is a static error over the whole call graph (including library routines); a run-time depth limit of 32 remains.

**Runner**
25. Memory is `job.memory` if given, else the union of all routines' params by name (inconsistent declarations are an error). The default driver binds `routines[0]`'s params to the memory items of the same names.
26. Library routines run at the running job's precision, with their own job's features, and with the union of their own and the running job's disabled built-ins (so a library routine cannot smuggle `sqrt` into NO ROOTS). Their callable names are their own job's routines, their own job's library list (resolved from the same map), and the running job's natives. Library routines do not count toward SIZE.
27. `check` may return `{ quantity, tolerance, label }` so the UI can show the acceptance quantity itself; ERROR = quantity / tolerance; tolerance 0 accepts only quantity 0; negative or non-finite values make the verdict invalid (deck fails with `checkError`). A faulted deck has ERROR = Infinity.
28. `limits.cyclesPerTest` is a per-deck cap that faults; `limits.cycles` and `limits.size` are budgets that fail the job without a fault. Default step cap 5,000,000 per deck; default cycle cap 10⁹.
29. The immediate line counts no cycles, steps or statements; a successful state-changing line marks the run `tampered`, a failed line is undone; calls from it are capped at 200,000 steps by default. Verify always starts from fresh inputs, so only Verify results should be scored or pinned.
30. Decks are generated once per `JobSession`, from `makeRng(job.seed ?? job.id)`.
31. Step counting: see §6. A breakpoint never stops on the statement a run resumes from. The first statement of a call the driver begins during `run()` is not such a statement, also when the run was paused between two calls (§10.4) and nothing has run yet: a breakpoint there stops with `ran === 0`.
32. `sign(x)` is an integer, machine-only observation with no shadow of its own (coordinator's decision).
33. Time slices: the clock is read between statements only, after about 1000 units of work (steps + cycles); one statement is never interrupted, and its work is bounded by the array sizes involved.
34. A fault keeps the call stack for inspection (§3.3); `state().position` is then the faulting statement rather than null.
35. `div`/`mod` are floored (Python's convention, `mod` takes the sign of `b`), free, and int-only at run time (types are dynamic, so a real argument is a `type` fault rather than a compile error). Like the other built-ins they become reserved names, and jobs may disable them. *(Superseded by §6.6–§6.7: the operators `//` and `%` replace them, with the same floored, free, int-only behaviour; `div(a, b)` and `mod(a, b)` are compile errors naming the operator.)*
36. `ctx.fail(message)` is a failure, not a fault: there is no faulting statement, so `fault` stays null and `state().position` is wherever the machine stopped (normally null, after the last call returned). `checkNow()` on such a run returns the same failure.

---

## 10. Track platform (EXPANSION step B)

Features the track chapters (EXPANSION §6) use. **Every one is opt-in.** For a job that sets none
of the fields below, the engine behaves as before: every count, fault, message, result field and
`par` of the 46 core jobs is unchanged. `test/migration-baseline.test.js` holds their counts and
memory to the figures frozen before the order-code change, and `test/platform-baseline.test.js`
holds every deck result (messages, fault records and the set of result fields included) and every
compile error of every listed solution and Bureau source to a fingerprint taken just before this
section was implemented. Three deliberate exceptions apply to every job, and none touches a valid
core job: the positional form of `ctx.call` is new (the bindings form returns `undefined`, as
before); duplicate and colliding routine and native names are now errors (§10.2); a driver that
calls natives may now be paused between them by a time slice (§10.4, "Host cost"), with
identical counts.

| job / deck field | section | what it does |
|---|---|---|
| (none: always available) | §10.1 | `io.state` / `ctx.state` per-run state, `ctx.keep`, `ctx.publish`, the positional `ctx.call` that returns results, `info.calls` and `info.returns` |
| `limits.calls`, `test.calls` | §10.2 | hard call quotas (fault `call-quota`) |
| `disabled: ['/', 'sqrt', …]` | §10.3 | operators and built-ins disabled everywhere |
| `samples` | §10.4 | diagnostic series at call checkpoints |
| `table` | §10.5 | thinning of `ctx.keep` rows kept in the deck result |
| `views` | §10.6 | pictures beside memory: the schema (the reference for it), `run.viewData(k)` |
| `store`, `limits.registers` | §10.7 | the drum (memory cost model) and the register limit |
| `allowance(dims, test)`, `test.allowance` | §10.8 | a TIME allowance per deck with a runaway ceiling |
| `limits.stepsStated`, `limits.cyclesStated` | §10.9 | caps stated as rules of the job |
| `rejects` | §10.10 | programs that must not compile (curriculum suite) |

Natives gain `io.job` (the job's id), `io.name` (the name the native was called by), `io.state`, `io.overlaps(a, b)` and a `kind` argument to
`io.fault` (§10.9). Shared job helpers (`src/jobs/util.js`): §10.11. `ref.svd` and the
serialisable generator: §10.12. Decisions on the platform review's findings: §11. Three complete
jobs that use most of this, run as written: `docs/JOB-AUTHORING.md` §4.1 (kept honest by
`test/platform-examples.test.js`).

### 10.1 Run state, kept rows, published values, results from the driver

**Run state.** Each deck run owns one plain object, created empty (`{}`) when the deck starts.
Natives see it as `io.state` (in `cost(io)` and in `run(io)`), the driver as `ctx.state`. It is the
same object for every native and for the driver within one deck run, and a new one for every deck
run (every `startDeck`, every Verify deck, every rerun). Rules:

- It holds **plain data only**: numbers (NaN and ±Infinity included), strings, booleans, `null`,
  arrays, plain objects, and typed arrays not backed by a `SharedArrayBuffer`. No functions,
  class instances, `Map`s, `Set`s or cycles. The engine copies it with `structuredClone`; a value
  that cannot be copied makes the copy throw an `Error` (an authoring bug).
- **Namespacing** is by convention: a native keeps its data under its own key (`io.state.draw`), a
  helper under the key it was given (§10.11). The driver may read and write any key.
- `check`, `samples.measure` and view `data` receive a fresh **copy** as `info.state` (§10.4),
  never the live object.

**Kept rows** (`ctx.keep(record)`, for sweeps over an input range; platform review 8). The driver
appends one record at a time. `record` is a plain object whose values are numbers (any, including
NaN and ±Infinity), strings, booleans or `null`; anything else (a nested object, an array, a
function, a typed array) throws an `Error`. The engine stores a frozen shallow copy in
`run.table` (an array, in the order kept). `check`, `measure` and views receive the rows as
`info.table`: a frozen array of the frozen rows (all rows once finished, the rows so far while
paused). The deck result keeps a thinned copy (§10.5), so the rows survive Verify.

**Published values** (`ctx.publish(name, value)`, Track 10 §8.6). The driver hands the views a
value without touching memory, the store or any counter. `value` is plain data as for run state;
the engine stores a deep-frozen copy in which every typed array has become a frozen plain array,
under `name`, replacing any earlier value. `check`, `measure` and views read them as
`info.published[name]`; `run.published()` returns them.

**The positional `ctx.call`, which returns results** (for table drivers):

```js
const [x] = yield* ctx.call('recip', [a]);     // one entry per def-line parameter, in order
```

When the second argument is an **array**, it gives one entry per parameter of the def line (§6.1;
results are not parameters): for an array parameter a memory name or a `ctx.view(...)`; for an
`in` scalar a **value**, converted exactly as a deck input of that type is loaded (§2.3): for a
real parameter a finite number or a decimal string, rounded to p digits (`7`, `"7"`, `7.5` and
`"2.167"` are all accepted); for an `int` parameter an integer number or a string of one within
±10⁹ (`7` and `"7"` are accepted; `7.5`, `"7.5"` and `1000000001` throw an `Error`). A string is
always a value here, never the name of a memory scalar. A conversion failure or a wrong number of
entries throws an `Error` (authoring bug), before the call's step is counted. The call
**returns** the routine's or native's results as an array of JS numbers (machine values as
doubles; an int result as an integer), in the order of its signature (`[]` when it has none);
they are not stored in memory. Everything else (the call's step, its cost, caps, faults) is as
for the bindings form, and
`previews()` (§3.3) is empty during a positional call. The bindings form (an object or nothing as
second argument, §2.5) is unchanged: results go to the bound memory scalars and it returns
`undefined`.

**Call counts** (always available).
- `info.calls` / `run.calls()`: `{ name: count }` of **invocations**: every call that passed its
  binding (shapes, types and read-only rules checked), including one denied by a quota (§10.2) and
  one that then faulted inside the callee. A call is counted at that **invocation boundary**,
  before the callee does anything (a routine's first statement; a native's `cost` and `run`). A
  call whose binding faults is not counted.
- `info.returns` / `run.returns()`: `{ name: count }` of **completed** calls (the callee finished
  and its results reached the caller).
- Both list every routine (job and library) and native the job can reach, starting at 0, and count
  calls by anyone in the deck run (player code, library code, the driver). The immediate line's
  calls are not counted.

**The immediate line** (platform review 11). One policy for all state:

| | statement succeeds | statement fails (compile error or fault) |
|---|---|---|
| memory arrays, memory scalars, frame variables, `acc` | kept, and the run is marked `tampered` (as before) | restored (as before; a name the failed line introduced stays listed without a value, as before) |
| run state | **untouched**: natives called from the line see a temporary copy, discarded afterwards; the run's object and everything a driver holds a reference to are never changed | untouched |
| call counts, call quotas (§10.2) | not counted, not applied | not counted, not applied |
| samples (§10.4) | not taken | not taken |
| kept rows, published values | unchanged (drivers do not run) | unchanged |
| the store (§10.7): resident lines, recency, counters, per-call records | untouched: accounting is suspended | untouched |
| cycles, steps, statements | not counted (as before) | not counted |
| disabled operators and built-ins (§10.3) | apply: compile error, as in code | — |
| register limit (§10.7) | does not limit names the line creates | — |

So an experiment on the immediate line can change memory, never the run's random stream, quotas,
samples, store or counters; Verify always starts every deck from fresh run state. Example: `draw(v)`
typed while paused fills `v` (kept) and leaves the generator where it was, so the run goes on to
draw the numbers it would have drawn anyway.

### 10.2 Call quotas

```js
limits: { calls: { apply: 3 } },                                        // every deck
tests() { return [{ name: 'in the plane', calls: { apply: 2 }, … }]; }   // a deck overrides by name
```

- The quota for a name on a deck is `test.calls[name]` if the deck has one, else
  `limits.calls[name]`. Values are integers ≥ 0; quota 0 is allowed (any call faults).
- **Validation.** A quota key must name a native of the job, a job routine or a name in
  `job.library`: `validateJob` reports an unknown key or a bad value in `limits.calls`, and
  `new JobSession` throws on one in a deck's `calls`.
- **Enforcement point**: the invocation boundary (§10.1). The invocation count is incremented; if
  it now exceeds the quota the call is **denied**: the fault `call-quota` is raised before the
  callee does anything (no cost, no cycles, no writes, no steps beyond the calling statement's
  own). Message: `call quota: apply may be called 3 times on this deck; this was call 4`. The
  denied attempt stays in `info.calls` (so the deck shows `apply: 4 of 3`) and is not in
  `info.returns`.
- **Fault attribution**: the statement that made the call (the caller's routine and line), as for
  any fault of a call statement; for a call made by the driver, the called name with line 0, as for
  the other faults raised while binding a driver call (§5.1).
- **Who counts**: every call in the deck run, whoever makes it (player code, library routines,
  the driver). A driver that calls a quota'd name spends the quota too.
- **Results.** When the job declares any quota (`limits.calls`, or `calls` on any deck), every
  `DeckResult` gains `calls` (final invocation counts of the quota'd names, including a denied
  attempt, kept on a faulted deck) and `quotas` (`{ name: quota }` in force on that deck).
  Otherwise neither field is present.
- A hard quota is a rule of the job, stated on the card, and exempt from the 70 % headroom rule.

**Unique names** (platform review 12). Each name the job can call is exactly one callee:
- `validateJob` reports two job routines with the same name, a native with the name of a job
  routine, and a name in `job.library` that is also a job routine or a native of the job;
- compiling reports a library routine reached through another library routine's job (a sibling
  or a name in that job's `library`) whose name is one of the running job's routines or natives:
  `library routine 'apply' (job three-probes) has the name of this job's native apply`. (Before,
  the running job's routine or native silently took the call.)

### 10.3 Disabling operators and built-ins

```js
disabled: ['/', 'sqrt']
```

- Entries: the operator `'/'`, or a built-in name (`sqrt abs sign min max len dot`).
  `validateJob` reports anything else.
- `'/'` disables real division in every form: `a / b` in a scalar expression (also between two
  ints: `7 / 2` is a real division), `v / s` in a vector expression, the augmented `/=` on a
  variable, an element, a slice or a bare vector, and all of these inside an `acc` statement.
  Integer `//` and `%` stay available. The compile error: `'/' is disabled in this job: the machine
  has no divider (whole-number // and % still work)`.
- A disabled built-in is the compile error `'sqrt' is disabled in this job; compute it another
  way`.
- Disabling `dot` also disables `@` (`x @ y` is `dot`, and `A @ x` is a `dot` per row).
- **Where it applies**: every routine compiled for the job, which is the job's own routines **and
  every library routine collected through `library` lists, whether or not anything calls it**
  (each with the union of its own job's and the running job's `disabled`, §9 decision 26), and the
  immediate line in every frame. A library routine that uses a disabled operator therefore makes
  the job fail to compile, with the error on that library routine. This is the eager rule; the
  reason is in §11 (finding 13). Authoring rule: a job that disables something lists only library
  routines whose owning jobs disable it too (Track 12 does).
- **Natives** are JS and are not restricted; they are the job's own machinery. A job that
  disables `/` must not offer a native that divides on the player's behalf.
- **Bureau stand-ins** compile under the same rule, so `test/curriculum-bureau.test.js` catches
  one that divides.

### 10.4 Samples: diagnostic series at checkpoints

A job may record quantities at defined moments of every deck run, in every mode (Step, Run, Fast,
Verify), identically whether tracing is on or off:

```js
samples: {
  at: ['apply'],                     // checkpoints after completed calls of these routines or natives
  before: ['apply'],                 // checkpoints at the start of calls of these (default none)
  args: ['x'],                       // arguments copied at each watched call's start (default none)
  channels: ['claimed', 'true'],     // named series (default ['value'])
  limit: 2000,                       // points kept: an even integer ≥ 16 (default 2000)
  measure(test, mem, info, event) {  // float64, free, cannot disturb the run
    return { claimed: norm(mem.r), true: norm(residual(test.A, mem.x, test.b)) };
  },
},
```

**Checkpoints.**
- **Call checkpoints**: each **completed** call, anywhere in the deck run, of a name in `at` (a
  native, a job routine or a library routine; validated like quota keys). It is taken after the
  callee has finished and its results have reached the caller: a native after `run`, its charge
  and the caps; a routine after its `return`. A call that faults or is denied is not a
  checkpoint.
- **Before checkpoints**: each call, anywhere in the deck run, of a name in `before` (validated the
  same way), taken at its invocation boundary (§10.1: after binding and the quota check, before the
  callee does anything). Memory is then exactly what the caller has formed from the calls before
  it: Track 8's "your u" at the checkpoint before each `apply`, so the point at 25 completed
  applies is the u formed from 25 tests. A call whose binding faults or that a quota denies has no
  before checkpoint. A name may be in both lists.
- **The end checkpoint** is implied (listing `'end'` in `at` is allowed and changes nothing; a
  callable named `end` cannot be watched). It is taken once, when the deck finishes: done, failed
  by `ctx.fail`, or faulted (memory is then as it was at the fault).
- Checkpoints are numbered in the order they happen by one ordinal **k** = 1, 2, 3, … over the
  whole deck run (before checkpoints included; nested calls included: a watched call inside
  another completes first and gets the smaller k); the end checkpoint has the last k.
- `event` is a fresh object `{ kind: 'before' | 'call' | 'end', at, k, n, args, results, fault,
  failure }`: `at` is the called name (`'end'` for the end); `n` is the number of **completed**
  calls of `at` so far (for `'call'` including this one, for `'before'` not including it; for the
  end, `null`); `args` holds copies of the arguments named in `samples.args`, **as they were when
  the call began**, by parameter name (other parameters are absent): arrays as `number[]` (a
  vector or slice, in view order) or `number[][]` (a matrix or sub-matrix) of machine values,
  masked cells as 0, scalars as numbers; `results` holds the returned results by result name
  (`{}` before a call). For the end, `args` and `results` are `{}`, and `fault` (a copy of the
  `Fault`) or `failure` (the `ctx.fail` message) is set when the deck did not finish normally,
  else `null`.
- So a job can measure what is meaningful **whatever method the player uses**: the memory the
  caller has formed when it hands work to the operator (`before`), the vector it hands over
  (`event.args.x`), the memory the player's routine leaves at its return (list that routine in
  `at`), the final state. Nothing depends on the names of a player's variables.
- **Cost of `args`**: the listed arguments are copied at the start of **every** call of a name in
  `at` (which calls will be measured is known only at completion) and at every before checkpoint
  that is measured, by direct reads that never touch the store and never fault. Copying a vector
  costs the host about what a native reading it does; list only what `measure` uses. A call that
  does not complete discards its copy.

**`measure(test, mem, info, event)`** returns, per point: a number or `null` (one channel only),
an array of numbers or `null`s aligned with `channels`, or an object `{ channel: number | null }`
(a missing channel is `null`). `null` is a gap (breakdown, nothing to measure yet). Non-finite
numbers are stored as `null`. Any other return value is a diagnostic error.

**What `measure` receives (noninterference, platform review 6).**
- `test`: a deep-frozen copy of the deck, made once per deck run on first use, in which typed
  arrays have become frozen plain arrays. It holds the deck's plain data only: a `Map`, `Set`,
  `Date`, class instance, shared-memory array or cycle on the deck is **left out** of it, so
  nothing of the live deck is reachable through it. Functions on the deck are kept as they are:
  they are the job's own code, and what they close over is the author's business. A helper that caches on the deck object must use a `WeakMap` (the copy cannot take
  new properties).
- `mem`: memory as plain copies (as `check` sees it), built lazily and freshly for each call: an
  array is copied when `measure` first reads it. Mutating it changes nothing.
- `info`: `{ p, dims, cycles, steps, calls, returns, finished, fault, failure, loaded, state,
  table, published, diag }`. `dims`, `calls`, `returns` and `fault` are fresh copies; `loaded` is
  deep-frozen; `state` is a fresh copy of run state, made only if read; `table` and `published` are
  frozen. **`diag`** is a plain object owned by `measure` alone, persisting from one `measure` call
  to the next within the deck run: there a job accumulates what its views draw (Track 8 keeps the
  vectors passed to `apply`). Views get a fresh copy of it, never the object itself. Nothing a
  diagnostic function can reach is the run's own memory, run state, deck, driver result or fault
  record.
- **Errors**: if preparing the arguments fails (a run state that cannot be copied), `measure`
  throws, or it returns a malformed value, the engine records a diagnostic error
  `{ where: 'samples', at, k, message }` (in `run.diagnosticErrors` and in the result's
  `samples.errors`), stops calling `measure` for the rest of that deck run (later checkpoints,
  the end included, are still counted and the end point is still kept, with `null` in every
  channel), and carries on. A diagnostic error **never** changes a verdict, a fault, a count or
  memory.

**Points and thinning (platform reviews 7, 21).** The algorithm, exactly:

```
stride = 1; points = []
at a call or before checkpoint k:  if measuring is on and (k − 1) mod stride == 0:
                          points.push(point(k));
                          if points.length == limit: keep points[0], points[2], points[4], …; stride *= 2
at the end checkpoint k:  points.push(point(k))        (always, even if k fails the stride test)
```

A point is `{ kind, at, k, n, cycles, steps, calls, y }`: `cycles` and `steps` are the deck's counts
at the checkpoint, `calls` the **completed** counts (`info.returns`) of every name in `at` and `before` at that
moment, and `y` one value or `null` per channel. After any thinning the call and before points
kept are exactly those with (k − 1) mod stride = 0, so at most `limit` of them plus the end point
are kept. For K call and before checkpoints, `measure` is called at most K times when K ≤ `limit`,
and at most `limit + (limit/2)·⌈log₂(K/limit)⌉` times when K > `limit`, plus once at the end. The
series always ends with the final state at its actual coordinates.

**Host cost and Stop (platform review 7).** `measure` runs inside a time slice. The clock is read
at statement boundaries (every ~1000 units of work, as before), after every `measure` call at the
next such boundary, and between two driver calls: the driver is now resumed one call at a time (a
driver-level native call is a scheduling point, as a routine call always was), including during
the start of each new Verify deck within `advance(ms)` (`startDeck` still runs the driver to the
first statement of its first routine call, as before, so Step mode starts where it did). So
`run({ ms })` and `advance(ms)` overrun their slice by at most: the polling interval (about 1000
units of work, as before), plus one statement, one native call or one `measure` call in progress,
plus the job's own synchronous JS that the engine cannot interrupt (the driver's code between two
calls, `check`, and building the deck). Counts are unaffected.

**Paused between driver calls.** A slice that ends between two driver calls leaves the run with
`status: 'paused'`, an empty call stack, `state().position === null` and `state().stack` empty:
the driver is between calls and memory is as the last call left it. This state is new (before,
a paused run always had a next statement). `checkLive()` then returns `checkNow()`, the check on
memory as it stands; `previews()` is empty; `step()` resumes the driver and executes the next
call's first statement; `run()` goes on as usual. The UI should show such a run as running
("between calls"), not as finished: `status` and `finished` say which. Keep
one `measure` call cheap (a few operator applications at most), and a check that must be slow
(Track 12's EVEN ERROR, ~30 ms) is the author's to accept; the engine does not time them.

**Reading samples.**
- `run.samples()` (paused or finished): `{ channels, points, checkpoints, stride, errors }`, a
  detached copy; `checkpoints` is the number of checkpoints so far (the end included once
  finished).
- `DeckResult.samples` (on every deck of a job with `samples`): the same, final, captured when the
  deck finishes, so it survives Verify.

### 10.5 Tables for sweeps (`ctx.keep`) and the `table` field

The rows the driver keeps (§10.1) are complete on the deck run (`run.table`, `info.table`). The
deck result, which must survive Verify without holding 90 000 rows per deck, keeps them thinned:

```js
table: { by: 'error', limit: 2000 }        // both optional; limit an integer ≥ 2
```

`DeckResult.table = { total, rows }` (present whenever the driver kept at least one row) is
`thinRows(run.table, job.table)`:

```
n = rows.length; if n ≤ limit: keep every row
else: keep rows[0] and rows[n − 1]; split rows[1 … n − 2] (m = n − 2 rows) into B = limit − 2 runs,
      run b = rows[1 + ⌊b·m/B⌋ … 1 + ⌊(b + 1)·m/B⌋ − 1] (b = 0 … B − 1, skipping empty runs);
      from each run keep the row with the largest score, the first such on a tie, where
      score = +∞ if row[by] is NaN or ±Infinity; |row[by]| if it is a finite number;
              −1 if it is missing or not a number
```

The kept rows stay in their original order with all their fields (actual coordinates). A missing
or non-numeric `by` field never outranks a measured one; NaN and infinities (failures) always do.
The same function is `thinRows(rows, { by, limit })` in `src/jobs/util.js`, for a view that thins
when it draws.

**Table drivers.** `tableDriver(...)` (§10.11) is the standard driver for a routine that maps
scalar inputs to scalar results: one positional call per value, one kept row per value, and
`ctx.fail` when a call exceeds a per-value cycle or step allowance, naming the value.

### 10.6 Views

```js
views: [{ kind: 'spy', title: 'Pattern of L', about: 'One dot for each entry of L that is not zero.',
          data(test, mem, info) { return { cells: mem.L, base: test.pattern }; } }]
```

**This section is the reference for the schema of views**: what a job declares, what `data` may
return, and how each key is drawn. The UI document (`docs/rework/INTERFACES.md` §9.4–9.6) points
here for all of that and covers only the panel itself (where it sits, when it redraws, the
comparison). The schema is checked by `validateViews(job) → string[]` (the declarations; empty when
fine; part of `validateJob`) and `checkViewData(kind, data, job?) → string[]` (a returned value),
both exported from `src/engine/views.js` (and `index.js`) and re-exported by `src/jobs/util.js`.
`src/engine/views.js` also exports `VIEW_KEYS` (every key by kind) and `VIEW_LIMITS`. The panels
draw exactly what these checks accept: **a key that is not listed here is a problem**, in a
declaration, in the data and in a series, so a misspelt option (`logY`) is reported and not
silently ignored.

**The declaration.** `{ kind, title, about?, data }` and nothing else.
- `kind`: `spy | heat | trace | plot | ticks | field | store`.
- `title`: plain text, not empty, at most 28 characters, unique within the job. It is the label of
  the picture's tab.
- `about`: optional plain text, one or two sentences, shown under the tabs.
- `data(test, mem, info)`: a function; required for every kind but `store`, which has none. It is
  called in the browser, in float64, each time the picture is redrawn (while stepping: after every
  statement), so it must be a pure function of its arguments and return within a few milliseconds.
  Returning `null` or `undefined` is an error; "nothing to draw yet" is an empty grid or an empty
  series (below).

**What `data` returns.** Every kind's object may carry `caption` (plain text, put first on the
line under the picture, e.g. `'envelope 412 of 500 allowed'`). `?` marks an optional key.

| kind | `data` returns | drawn as |
|---|---|---|
| `spy` | `{ cells: number[][], base?: boolean[][], threshold?: number, groups?: number[] }` | One dot per entry with \|a\| > `threshold` × the largest \|a\| (`threshold` default 0; 0 ≤ `threshold` < 1), so an all-zero matrix shows no dots. With `base` (same shape; `true` = in the pattern as sent): dots outside `base` in the warning colour (**new** entries), and cells of `base` that are zero now as hollow rings (grey squares when a cell is under 5 pixels, where a ring cannot be drawn: an entry of the pattern is never left out). `groups` (whole numbers ≥ 0, one per column) tints each column's dots by its group. Under the picture: `144 not zero · 110 new`. |
| `heat` | `{ cells: number[][], log?: boolean, floor?: number, max?: number }` | Magnitude map, paper to green. Without `log`: linear in \|a\| / `max`. With `log: true`: by log₁₀\|a\| from `floor` to `max`, and zero and anything under `floor` stay plain paper. Defaults: `max` the largest magnitude present, `floor` `max` × 10^−(p+2). Both must be > 0. |
| `field` | `{ cells: number[][], scale?: number }` | Signed map on a scale symmetric about 0: positive green, negative ink, depth by \|a\| / `scale` (default the largest magnitude; > 0). |
| `trace` | `{ series: [ { label, from: 'samples', channel?, faint? } or { label, y: number[], x?: number[], faint? } ], x?: 'cycles' \| 'steps' \| 'k' \| { calls: name }, …chart options }` | Lines. A `from: 'samples'` series is the job's sample points (§10.4): y from `channel` (a channel **name**; default the first), x from each point by `x` (default `'cycles'`; `'k'` the checkpoint ordinal; `{ calls: 'apply' }` the point's completed calls of `apply`). A series with its own `y` uses its `x` if given, else 0, 1, 2, …. |
| `plot` | `{ x: number[], series: [{ label, y: number[], faint? }], xlabels?: string[], …chart options }` | Series against `x`; `x` and every `y` have the same length. `xlabels` (one string per `x`) makes the axis categorical: positions evenly spaced, labelled as given. |
| `ticks` | `{ truth: number[], marks: number[], scale?: number, log?: boolean, window?: [lo, hi], stack?: boolean }` | An axis with `truth` as tall ticks and `marks` as dots above it. Every value is drawn divided by `scale` (default 1; > 0), and `window` (`lo < hi`; `lo > 0` with `log`) is in those units (Track 8's COPIES: `scale: lam1, window: [0.4, 1.05]`). Dots closer than one dot width share a stack with its count (`×3`); `stack: false` overlays them. Marks outside the window are counted at its ends (`◂ 2`), not drawn. At most 2 000 of each. |
| `store` | no `data`: the panel reads `run.store()` (§10.7) | The store panel, INTERFACES §9.6. A `store` view needs a job with `store`. |

**Chart options** (`trace` and `plot`): `logx?`, `logy?` (a log₁₀ axis); `floor?: number > 0`;
`lines?: [{ y: number, label?: string }]` (horizontal dashed rules: a tolerance, a band; the y axis
always includes them); `points?: boolean` (marks without joining them; x need not be sorted);
`select?: boolean` (one series at a time, with a switch under the picture; a series with no values
yet keeps the switch); `compare?: boolean` (`false` turns off the comparison with the previous
program, INTERFACES §9.5); `xlabel?`, `ylabel?` (plain text; a trace of samples is labelled by its
`x` when no `xlabel` is given: `cycles`, `steps`, `checkpoints`, `calls of apply`). In a series,
`faint: true` is a reference series, drawn thin and grey. On a log y axis with a stated `floor`,
the floor is the bottom of the axis exactly, and values at or below it (zero and negatives
included) are drawn **on** the bottom line as hollow marks, counted under the picture. With no
`floor` the axis goes down to the decade at or under the smallest positive value, at most 16
decades under the largest, and only zero, negatives and anything under that are hollow. On a log x
axis, points with x ≤ 0 are left out and counted. A log axis over less than a decade and a half
hugs the data, with ticks at 1, 2 and 5.

**Validation rules** (what `checkViewData` reports; a view with problems is not drawn: its panel
says *No picture* and the problems are in the console and in the panel's tooltip):
- `data` returns a plain object with only the keys of its kind (the table and the chart options).
- `cells` is an array of rows of equal length, at most 400 × 400 (0 rows, or rows of 0 entries: the
  panel says *Nothing to draw yet.*). Rows may be typed arrays. `base` has the same shape and holds
  booleans. An entry is a number or `null`: `null` is a cell that is not stored (hatched ground, no
  dot); `NaN` and ±∞ are allowed and drawn hatched, counted as *not a number*.
- In `trace`, `plot` and `ticks`, every entry is a number or `null`, and a list has at most 200 000
  entries (2 000 for `ticks`); lists may be typed arrays. A `null`, `NaN` or ±∞ in `y` is a gap in
  the line; in `x` it drops that point; in `ticks` it is left out and counted. `x` and each `y` of a
  plot have the same length; a trace series with its own `x` has `x.length === y.length`;
  `xlabels` has `x`'s length. `series` holds at least one series; a `label` is a non-empty string.
- `floor`, `max` and `scale` are finite and > 0. `window` is `[lo, hi]`, finite, `lo < hi`.
  Flags are booleans; `caption`, `xlabel`, `ylabel` and a line's `label` are strings.
- A `from: 'samples'` series needs a job with `samples`, and its `channel` must be one of
  `samples.channels`; `{ calls: name }` must name one of `samples.at` or `samples.before`.
  (`checkViewData` checks these when it is given the job, as `run.viewData` does.)

**Large and empty data.** A grid larger than the panel has pixels for is binned, `b × b` entries to
one cell: a `spy` bin is *new* if any entry in it is new, else *not zero* if any is; a `heat` or
`field` bin shows the entry of largest magnitude; the line under the picture says `1 dot = 4 × 4
entries`, and counts are always of entries. A series longer than the panel is wide is drawn as the
lowest and highest point of each pixel column, so no spike is lost. An empty grid, an empty series
or one that is all gaps: *Nothing to draw yet.* An all-zero `spy`: an empty frame and `0 not zero`;
an all-zero `heat` or `field`: plain paper and `all zero`.

**`run.viewData(k)`** is the one way a view's data is computed, for tests and for the panel alike.
It calls `job.views[k].data(test, mem, info)` with the protected arguments of `measure` (§10.4;
`info.diag` a fresh copy) plus `info.samples` (the series so far, a copy: `{ channels, points, … }`)
and `info.status` (`'paused'`, `'done'` or `'faulted'`), catches anything it throws, checks the
result with `checkViewData`, and returns a **detached** copy: `{ ok: true, kind, title, data }` or
`{ ok: false, kind, title, error }`. In the data of a `trace`, every series comes back resolved:
it keeps its own keys and gains `x` and `y` arrays (for `from: 'samples'`, from the sample points
as the table says). For `store` it returns `{ ok: true, kind: 'store', title, data: run.store() }`.
A view's error never affects the run. `test/curriculum.test.js` calls `viewData` for every view of
every listed job on its intended solution, so a view that breaks its schema fails the suite.

**When views exist.** Views are computed from a deck run: paused (between two driver calls too),
finished, or the deck a Verify kept with `opts.keep`. A deck Verify did not keep has no view data
(its `DeckResult` keeps only `samples`, `table` and `store` counts). **The comparison** (EXPANSION
§5, "the last verified run kept faint") is the UI's: it keeps the series of `trace` and `plot`
views, and the fetch counts of a `store` view, from finished runs of each deck, and draws those of
the most recent run of a *different program* dashed beside the current one. The exact rule is
INTERFACES §9.5.

### 10.7 The drum: memory cost model and register limit

This is the model of `docs/expansion/track-10.md` §2, implemented exactly; its fixtures (§2.4) are
the tests in `test/store.test.js`.

```js
store: { lines: 32, words: 8, miss: 100 },     // positive integers
limits: { registers: 16 },                     // optional, independent of store
```

**Layout.** At deck start every array of job memory (`job.memory`, or the union of the routines'
params) is laid out in declaration order, each array and each row of a matrix starting a fresh
line: a vector of n entries takes ⌈n/words⌉ lines (entry t is in local line ⌊t/words⌋); a matrix of
r × c takes r·⌈c/words⌉ lines (cell (i, j) is in local line i·⌈c/words⌉ + ⌊j/words⌋). Masked slots
keep their space. Int arrays are on the drum too. An array's **base** is the number of lines laid
out before it; a line id is base + local line (ids are for display: the store is fully associative,
so no cost depends on them). Scalars, loop counters, dimensions and `acc` are registers.

**The store.** It holds at most `lines` lines; the least recently used leaves first. Every read or
write of an array cell is a **touch**, and makes its line the most recent. A touch of an absent line
is a **miss**: the line comes in (a write fetches the line too), the least recent line leaves if
the store was full (an **eviction**, free), and `miss` cycles are added to the deck's cycles at
once, inside the statement. Hits and evictions cost nothing; misses add no steps. The store starts
empty on every deck and persists across all calls of the deck.

**What touches** (in the engine's evaluation order, Track 10 §2.3; the fixtures pin it): every
array read and write made by order code, in the job's routines and in library routines, including
`dot`, vector statements, swaps, index expressions, conditions, `range` arguments, call arguments
and `return` values. Touches made by a callee through a view are touches of the caller's array.
**What does not touch**: loading a deck's inputs; `ctx.read`, `ctx.array`, every inspector,
`check`, diagnostics (including `samples.args` copies) and views; `len` and dimensions; building a
view (only the array elements its bounds read do); **natives** (accounting is suspended while
`cost(io)` and `run(io)` run, including their `get`, `shadow` and `set`: a native costs only its
stated cost); and the immediate line (suspended, §10.1). `ctx.load(name, …)` removes every line of
that array from the store, free, and leaves the recency of the others unchanged. Accounting does
not depend on tracing: Step, Run, Fast and Verify give identical touches, misses and cycles.

Touches made in a statement before a fault inside it stay counted. The cycle cap is checked after
the statement, as always, so a fault inside the statement wins over `cycle-cap`.

**Telemetry for the `store` panel: `run.store()`** (every run mode, paused or finished; `null` for a
job without `store`). It returns a detached copy:

```js
{
  lines: 32, words: 8, miss: 100,
  layout: [ { name: 'A', kind: 'matrix', rows: 64, cols: 16, base: 0,   perRow: 2, lines: 128 },
            { name: 'c', kind: 'vector', rows: 16, cols: 1,  base: 128, perRow: 2, lines: 2 } ],
            // perRow: lines per row; a vector counts as one row of ⌈n/words⌉ lines
  totalLines: 130,
  resident: [ 17, 3, … ],        // line ids in the store, least recent first (resident[0] leaves next)
  fetches: Int32Array(130),      // per line id: misses that brought it in, cumulative this deck
  touches, hits, misses, evictions,             // deck totals
  drumCycles,                                   // misses × miss (already included in cycles)
  byArray: { A: { touches, hits, misses }, c: { … } },
  calls: [ { routine: 'totals', touches, hits, misses, byArray: { A: 1024, c: 2 }, state: 'done' } ],
  last: [ { array: 'A', index: 17, line: 2, write: false, hit: false, evicted: 40 } ] | null,
}
```

- **`calls`**: one record per **driver-level** call, in order. A record opens when the call passes
  its invocation boundary (so a call whose binding faults, or that a quota denies, has no record),
  is updated live, and closes when the call returns (`state: 'done'`) or when a fault or a cap stops
  it (`state: 'stopped'`; it is then the deck's last record). While the call is running (the run is
  paused inside it) its `state` is `'running'`. `byArray` counts misses by array. A library call
  made inside a routine counts in that routine's record; a driver-level native call has a record
  with no touches.
- **`last`**: the touches of the statement just executed, in order: the first 2000 of them when
  tracing is on, `null` when it is off. `index` is the flat cell index in the memory array;
  `evicted` is the line id that left, or `null`.
- A line id belongs to the layout entry with `base ≤ id < base + lines`; for a matrix its row is
  ⌊(id − base) / perRow⌋ and its first column words·((id − base) mod perRow); for a vector its first
  entry is words·(id − base).
- The deck result keeps the counts after Verify: `DeckResult.store = { touches, hits, misses,
  evictions, drumCycles, byArray, calls }` (on every deck of a job with `store`; `fetches`,
  `resident` and `last` are not kept).

**Test-only event sink.** `session.startDeck(i, { tracing, storeSink })`: `storeSink(event)` is
called for every touch, in every mode, with `{ array, index, line, write, hit, evicted }`. Ordered
fixtures are tested through it with tracing on and off; Verify is compared with traced and untraced
runs by the totals in `DeckResult.store`. The UI does not use the sink.

**The register limit** (`limits.registers: N`, Track 10 §2.6). A routine's **names** are its `in`
scalar parameters, every dimension name available to it (those in its parameters' shapes and its
job's `dims`, used or not), and every name it assigns (loop variables included). Results, array
names, built-ins and expression temporaries (including comprehension-local binders) do not count. A routine with more than N names does
not compile, with the error on its line 1: `too many names: the machine has 16 registers, and this
routine uses 17 names (i, j, n, s, …); reuse a name, or keep values in an array`. It applies to
every routine compiled for the job, library routines included (each counted on its own, with its
own job's dims), and needs no `store`. Names the immediate line creates are not limited.

### 10.8 Allowance and runaway ceiling

```js
allowance: ({ m, n }, test) => m * n + 150 * (m * Math.ceil(n / 8) + Math.ceil(n / 8)) + 1000,
// or on a deck: { name: 'long ledger', allowance: 21524, … }
```

- A deck's allowance is `test.allowance` if set, else `job.allowance(test.dims, test)` if the job
  has one, else none. It must be a finite number > 0, else `new JobSession` throws (authoring bug).
  Exported: `deckAllowance(job, test) → number | null`.
- The deck's cycle cap is `test.cycleCap` if set; else **5 × the allowance** if there is one (the
  **runaway ceiling**); else `limits.cyclesPerTest`; else the default (10⁹), as before.
- Outcomes, for a deck with an allowance (a deck without one gains no fields and behaves as before):

| how the deck ended | `ok` | `error` | `message` |
|---|---|---|---|
| finished, cycles ≤ allowance | the check's | the check's | the check's |
| finished, cycles > allowance | `false` | the check's ERROR | `TIME 105024 is over this deck's allowance of 21524 cycles. ` + the check's message |
| failed by `ctx.fail` | `false` | ∞ | the failure, as before |
| any fault (index, …), or the cap | `false` | ∞ | the fault's, as before |

  Every deck with an allowance gains `allowance` and `overAllowance` (`cycles > allowance`) in all
  four cases. When the cap that stopped the deck is the derived runaway ceiling (no `test.cycleCap`),
  the `cycle-cap` fault's message reads `stopped at the runaway ceiling: over 107620 cycles, five
  times this deck's allowance of 21524`; with a deck's own `cycleCap` it is the usual message.
- For the curriculum suite an over-allowance deck fails its deck clearly (as a fault does) for
  `failsOn`, and the 70 % headroom rule reads the allowance, not the cap.

### 10.9 Stated limits; natives: cost from arguments, overlap, fault kinds

- `limits.stepsStated: true` (Track 9 P1): the step cap is a rule of the job. Its fault (kind
  `step-cap`) reads `over the step limit for this job: at most 1820 steps on this deck` instead of
  the endless-loop text, and every `DeckResult` gains `stepCap`.
- `limits.cyclesStated: true` (Track 9 P2): every `DeckResult` gains `cycleCap` (the deck's cap
  after §10.8), so the deck line can show `cycles 69032 / 53529`.
- **A native's cost from its arguments** (Track 9 P4): `cost(io)` may read `io.args` (machine values
  and shadows), `io.state`, `io.dims` and `io.test`. It runs at the invocation boundary, after the
  quota check and before `run`; its reads are free and never touch the store; it may call
  `io.fault(…)` (before anything is charged). It must return a finite number ≥ 0, else an `Error`
  is thrown (authoring bug). The cost is **charged after `run` returns**, then the caps are checked
  (§2.6); a native that faults is charged nothing, as a machine operation that faults is charged
  nothing (§6.12).
- **`io.overlaps(a, b)`**: whether the array arguments named `a` and `b` share any cell of memory
  (the same memory array and an overlapping set of cells, strides included). For a native whose
  contract forbids aliasing (Track 9's `helper`, `operatorNative`).
- **`io.fault(message, kind = 'native')`**: `kind` may be `'native'` or one of the machine's own
  kinds `'divide-by-zero'`, `'sqrt-negative'`, `'overflow'`, `'shape'`, `'index'`, `'type'`, so a
  numerical native fails as the player's own code would (Track 9: a zero pivot in `helper` is
  `divide-by-zero`). Any other kind throws an `Error`.
- `io.job` is the running job's id; `io.name` the name the native was called by (for messages:
  a helper built once may be installed under any name, §10.11).

### 10.10 Programs that must not compile

`rejects: [{ label, sources: { routine: text }, error: 'too many names' }]`: each must fail to
compile, with a compile error whose message contains `error`. The curriculum suite checks them
(they cannot be `solutions`, which must compile).

### 10.11 Shared job helpers (`src/jobs/util.js`)

**`drawNative(opts)`** returns a native that draws random numbers from an explicit generator kept
in run state (platform review 19). The numbers are fixed per deck and per sequence of draws.

```js
natives: {
  draw: drawNative({ kind: 'sign', shape: 'vector' }),     // draw(v): each v[i] = ±1
  pick: drawNative({ kind: 'index', key: 'pick' }),        // k = pick(m): 0 ≤ k < m
}
```

| option | meaning | default |
|---|---|---|
| `kind` | `'sign'`, `'uniform'`, `'normal'`, `'index'` | required |
| `shape` | `'scalar'`: one result `r` (`r = draw()`; `k = pick(m)`); `'vector'`: fills an `out` vector `v` (`draw(v)`; `pick(m, v)`) | `'scalar'` |
| `lo`, `hi` | `uniform` only: finite, each exactly representable at the precision of the job (checked at the first draw: else the run throws an `Error`), `lo < hi` | 0, 1 |
| `mu`, `sigma` | `normal` only: finite, `sigma ≥ 0` | 0, 1 |
| `cost` | cycles per number drawn: finite, ≥ 0 | 1 |
| `key` | the run-state key (namespace): natives with one key share one stream; not a property every object has (`'constructor'`, `'__proto__'`, …) | `'draw'` |
| `seed` | text mixed into each deck's seed | `''` |

Options are checked when `drawNative` is called (an `Error` for a bad value), except
representability, which needs the job's precision.

- **Generator**: sfc32 (`ref.rngState`, `ref.rngU32`, `ref.rngNext`, `ref.rngNormal`, §10.12). The
  state is `io.state[key] = { w: [a, b, c, d], spare: null | number }`, plain data, created at the
  first draw of a deck from the text `` `${io.job}:${test.name}:${key}:${seed}` ``. Natives that
  share a key share the stream; the first one to draw creates it, so give natives with different
  seeds different keys.
- **Outputs** (machine values after rounding to p digits; the shadow equals the machine value):
  - `sign`: −1 or +1 (reals), each with probability ½ (one 32-bit word per number).
  - `uniform`: lo + (hi − lo)·u for u = `rngNext` in [0, 1), rounded; a draw that rounds to `hi`
    is drawn again, so every number lies in **[lo, hi)** after rounding (the platform review's
    0.99999648 → 1.000 cannot happen). An interval so narrow at this precision that 64 draws in a
    row round to `hi` (for example lo = −10⁻³⁰⁰, hi = 0, where almost every draw underflows to 0)
    throws an `Error` naming the interval (authoring bug), so one call is bounded.
  - `normal`: mu + sigma·z with z from `rngNormal` (Box–Muller; the second value is kept as the
    spare), rounded.
  - `index`: an int, uniform in **[0, m)** for an `in` int argument `m` with 1 ≤ m ≤ 10⁹, without
    modulo bias: with L = ⌊2³²/m⌋·m, a 32-bit word w ≥ L is drawn again, else the index is
    w mod m (fewer than half the words are ever rejected); `m < 1` faults
    `native`: `pick needs m ≥ 1, got 0` (and m > 2³², which no machine int reaches, faults too).
  - Vector shape: entries drawn in index order, `v[0]` first. Cost `cost × length`, charged after
    the draws, as for any native.

**`operatorNative(opts)`** returns a sealed linear operator, y = A·x or y = Aᵀ·x, the only way the
player reaches A (Tracks 8 and 9):

```js
natives: { apply: operatorNative({ matrix: (test) => test.T, cost: ({ n }) => 5 * n }) }
// the player writes apply(v, y): v an in vector of n entries, y an out vector of n entries
```

| option | meaning | default |
|---|---|---|
| `matrix(test)` | A as `number[][]` (float64), called once per deck object (cached in a `WeakMap`) | one of `matrix`, `apply` |
| `apply(test, x)` | matrix-free: A·x as a float64 array of A's row count, given a float64 `x` | |
| `transpose` | `true`: compute Aᵀ·x (with `matrix` only) | `false` |
| `cost` | a number, or `(dims, test) → number` with the dims bound from the arguments | required |
| `shape` | `[rows, cols]` of A as shape entries | `['n', 'n']` |
| `x`, `y` | parameter names | `'x'`, `'y'` |

- **Shapes**: `x` is an `in` real vector of A's column count and `y` an `out` real vector of its
  row count (swapped under `transpose`), as declared by `shape`; arguments that disagree with each
  other fault `shape` at binding (not counted). If the deck's actual matrix does not have the bound
  sizes, the call faults `shape` in `cost` (counted, charged nothing): `apply: the operator is 12 ×
  12, but x has 10 entries`.
- **Aliasing**: if `x` and `y` share any cell (`io.overlaps`), the call faults `native` before
  anything is written or charged: `apply: x and y must be different vectors`.
- **Machine and shadow**: with `matrix`, the machine result is the **exact product rounded once**:
  each entry of A and each machine value of `x` is read as a decimal (a double through its shortest
  round-trip text, as a deck's numbers are read, §2.3), entry i is the exact sum of the products
  and is rounded once to p digits, ties to even. So with rows written in decimals,
  2.1 − 2·2.2 + 2.3 is 0, where the float64 sum gave −4.44·10⁻¹⁶. (Why not machine arithmetic:
  the result would depend on the order of the sum and would round A itself to p digits, and the
  rig is meant to be a black box that is right to the last digit it reports. The float64 sum is
  used when every number within its error bound rounds to the same p digits, and an exact integer
  sum otherwise, so the cost is that of the float64 product except on cancelling rows.) With
  `apply`, the author's function is the product: its float64 result is rounded once to p digits,
  so a matrix-free operator whose rows can cancel should add them up carefully. Either way an
  entry whose size rounds to 10³⁰¹ or more faults `overflow` (with `matrix` this is decided from
  the exact product, so terms that overflow a double but cancel do not fault) and a non-finite
  one (with `matrix`, a row of A holding a non-finite entry) faults `native`; the shadow is
  the float64 product of A and `x`'s shadows, unrounded. All of `y` is computed before any of it
  is written.
- **Quotas and the store**: an ordinary native: `limits.calls: { apply: q }` counts it (§10.2);
  under `store` it touches nothing and costs only `cost` (§10.7).

**`tableDriver(opts)`** returns a driver for table jobs (Track 12 P2):

```js
driver: tableDriver({
  routine: 'recip',
  values: (test) => test.values,                             // the inputs, in order
  args: (a, test) => [a],                                    // default (a) => [a]
  row: (a, [x], test) => ({ at: a, value: x, error: x * a - 1 }),   // default { at: a, value: results[0] }
  cycles: 30, steps: 200,                                    // per-value allowances (optional)
  format: (a) => String(a),                                  // a value in messages (default String)
}),
```

For each value it calls the routine with the positional form, adds `cycles` and `steps` (that
call's own) to the row, keeps it (`ctx.keep`), then fails the deck (`ctx.fail`) if the call took
more than `cycles` cycles (`value 2.167 took 32 cycles; at most 30 are allowed`) or more than
`steps` steps (`value 1.67 took 1200013 steps; at most 200 are allowed`). A fault inside a call
ends the deck as usual; the rows kept so far stay in `run.table`. It returns the rows, which reach
`check` as `info.result`.

**Others.**
- `thinRows(rows, { by = 'error', limit = 2000 })`: §10.5.
- `machineOps(p)`: `{ add, sub, mul, div, sqrt, round }` on JS numbers, each rounded to p digits
  exactly as the machine rounds (through `fp`; inputs are first read as the machine reads a deck's
  numbers), for screened deck generators and for a check and a view that evaluate a formula as the
  machine would (Track 12 P5, Track 10 §8.9). Faults (division by zero, overflow) throw
  `MachineFault`.
- `memoLast(fn, keyOf)`: returns a function that calls `fn(...args)` only when `keyOf(...args)` (a
  string) differs from the previous call's, and otherwise returns the previous result. `fn` must
  be pure (depend only on its arguments), and **equal keys must mean equal results**: the key must
  encode every argument the result depends on (the deck's name, p, the coefficients…), not only
  the one that usually changes. The result must be plain data as for run state (§10.1); it is
  returned as a deep-frozen copy in which typed arrays have become frozen plain arrays (as
  `ctx.publish` does), so a check and a view that share it cannot change it for each other.
- `validateViews(job)`, `checkViewData(kind, data)`: §10.6.
- `validateChapters(chapters, jobs) → string[]`: problems with the chapter fields `track` (a
  non-empty string id; absent on core chapters 0–7, present on every later chapter) and `after` (an
  array of existing chapter numbers, not containing the chapter's own), and with a job's own
  `after` (the same rule). The curriculum suite calls it.

The engine's guarantee that diagnostics cannot change a verdict covers what the engine hands them
(§10.4). State that a job's own JS shares outside the engine (a module-level cache, `memoLast`) is
the author's to keep pure.

### 10.12 `ref.svd(A)` and the serialisable generator

`svd(A, { maxSweeps = 60 } = {}) → { U, s, V }` for any real m × n matrix (float64, `number[][]`),
without forming AᵀA: one-sided Jacobi rotations on the columns of A (of Aᵀ when m < n). No square
of an entry is ever formed (column norms are computed scaled, and each rotation from the cosine
between normalised columns; both sums are compensated), so tiny entries do not underflow; a
matrix whose largest entry is above 2⁵⁰⁰ or below 2⁻⁵⁰⁰ is first scaled by a power of two near it
(exact), so subnormal matrices work too. Two columns count as orthogonal when that cosine is at
most 4ε, whatever m is (zero rows change nothing). Entries must be finite (else an `Error`).

- k = min(m, n). `s`: the k singular values, descending, ≥ 0. `V`: n × k with orthonormal columns.
  `U`: m × k with orthonormal columns; uᵢ = Avᵢ / sᵢ where sᵢ > m·ε·‖A‖_F (the noise level
  below), and the columns for smaller sᵢ (rank-deficient A) complete an orthonormal set: each is
  Avᵢ/sᵢ orthogonalised twice against the columns so far when that keeps at least half its length
  (so a small genuine singular vector keeps its direction), else the coordinate vector least
  represented in those columns, orthogonalised twice (O(m·n·k) work). ‖A − U·diag(s)·Vᵀ‖ is about
  10⁻¹⁵·‖A‖, plus at most about the noise level m·ε·‖A‖_F where columns at or below it were
  completed (several small, mutually non-orthogonal columns in a matrix of thousands of rows: a
  review found 3·10⁻¹⁴·‖A‖ for 8192 × 33; for m ≤ 45 the noise level itself is below
  10⁻¹⁴·‖A‖_F).
- Accuracy: every sᵢ to about 10⁻¹⁵·s₁ (an absolute bound). Beyond that, one-sided Jacobi keeps
  the small singular values to high **relative** accuracy when A = B·D with D diagonal and B's
  columns well conditioned (columns of very different size), where the square roots of the
  eigenvalues of AᵀA lose everything below about 10⁻⁸·s₁ (`[[1, 0.5e-200], [0.5, 1e-200]]` gives
  s₂ to 10⁻¹⁴ relative). Columns at or below the noise level m·ε·‖A‖_F (what cancellation leaves
  of a rank-deficient matrix's columns) are rotated too but hold up convergence for at most three
  extra sweeps, so a column below that level that carries structure may keep only the absolute
  accuracy. No relative accuracy is promised for rows of very different size, nor for entries
  more than about 10³⁰⁸ below a largest entry above 2⁵⁰⁰, which underflow when it is scaled
  (`[[1e300, 1e300], [1e-300, -1e-300]]` gives s₂ = 0, within the absolute bound).
- Repeated values: any orthonormal basis of their subspace. A zero matrix: `s` all 0, and `U`, `V`
  the first columns of the identity. An empty matrix (m or n = 0): `s = []`.
- Not converging within `maxSweeps` sweeps throws an `Error` (convergence is quadratic; the jobs'
  sizes are far below that).
- `singularValues(A)` is `svd(A).s`.

**Serialisable generator** (for run state): `rngState(seedText) → { w: [a, b, c, d], spare: null }`
(the same seeding as `makeRng`); `rngU32(st)` → the next 32-bit word (advances `st.w`);
`rngNext(st)` → a uniform double in [0, 1) from 53 random bits (two words); `rngNormal(st)` → a
standard normal deviate (Box–Muller, the second deviate of each pair kept in `st.spare`). For one
seed, `rngNext` gives the same sequence as `makeRng(seed).next()` (the same 15-word warm-up), and
`rngNormal` the same as `makeRng(seed).normal()`; `makeRng` is unchanged, so no deck changes.

## 11. Decisions on the platform review (`docs/expansion/review-platform.md`)

- **4 (samples see the wrong stage).** Checkpoints are the start of calls of named routines or
  natives (`before`), their completion (`at`, with the call's arguments as passed and its
  results), and the end (§10.4). The job measures what any method must materialise at a
  checkpoint (memory as the caller hands work to the operator, the vector handed over, memory after
  the player's routine returns, the final state), never a variable of the player's. Faults and failures
  give an end point carrying the fault; a method that never calls the watched name still has the
  end. No checkpoints inside a routine (an assignment, a line): no design needs them (Track 12 P6 is
  optional) and they would depend on the player's code.
- **5 (cache semantics).** Track 10 §2 is the specification, implemented exactly, with its 34
  fixtures as tests in traced and untraced runs, and the tests it lists as not piloted: natives and
  their `cost` touch nothing, the immediate line leaves the store untouched, the modes agree, and
  per-call records (§10.7).
- **6 (noninterference).** Diagnostic functions receive frozen or fresh copies (deck, memory,
  loaded inputs, run state, counts, faults) and a `diag` object that belongs to `measure` alone;
  their errors are caught, recorded and never change a verdict; tests run features with
  diagnostics on and off, and with diagnostics that mutate their arguments and throw, and compare
  verdicts, counts and memory (§10.4, §10.6). A job's own shared JS state is the author's.
- **7 (diagnostic cost).** No snapshots: `mem` is copied lazily, `args` only for the listed
  parameters; deterministic online thinning with a doubling stride bounds `measure` calls; the
  clock is also read at the first statement boundary after a `measure` call and between driver
  calls, so a slice overruns by at most the bound stated in §10.4 ("Host cost and Stop"); views
  run only when the UI asks (§10.4).
- **8 (sweeps).** The review's option 1: a multipoint driver retaining outputs (`ctx.keep`,
  `info.table`, `tableDriver`), plus `machineOps` for a specified evaluator of returned
  coefficients (§10.5, §10.11).
- **9 (dependency gate).** Process, not engine. Every feature of §10 is exercised by
  `test/platform.test.js`, `test/platform-samples.test.js`, `test/platform-helpers.test.js` and
  `test/store.test.js` (the snippets in §10 are illustrations, not all run verbatim); the three
  complete jobs of `docs/JOB-AUTHORING.md` §4.1 are run as written by
  `test/platform-examples.test.js`. A chapter agent checks its design's minimal examples against
  §10 before building jobs.
- **10 (serialisable state).** `io.state`/`ctx.state`: plain data, fresh per deck run, namespaced
  by key, copied with `structuredClone`; `drawNative` keeps explicit generator words and the normal
  spare in it (§10.1, §10.11, §10.12).
- **11 (immediate line).** One table for all state (§10.1): memory as before; run state (through a
  temporary copy), counts, quotas, samples, the store and counters never change; Verify starts
  clean.
- **12 (quotas).** Counted once at the invocation boundary after binding, before side effects;
  denied calls fault `call-quota` at the calling statement and stay in the invocation count;
  completed calls counted separately; names validated as unique; counts kept on faulted decks;
  every path (player, library, Bureau, driver) counts; the immediate line does not (§10.2).
- **13 (disabling).** Table in §10.3. `/` is distinct from `//` and `%`. The rule is **eager**:
  every collected library source is checked, called or not. Reason: the immediate line can call any
  listed library routine, so a reachability rule would need a second check at every immediate call
  and would let a job compile with routines that cannot run; eager checking is what the engine
  already did for built-ins, is simple to state, and costs a player nothing when the owning jobs
  share the restriction (the authoring rule). Natives are unrestricted machinery.
- **19 (helpers).** `drawNative` and `operatorNative` contracts in §10.11, with tests of endpoints,
  n = 1, the normal spare, aliasing and repeated runs.
- **20 (SVD).** §10.12, tested on rectangular (tall and wide), rank-deficient, rotated nearly
  parallel and badly scaled inputs against values computed independently (NumPy's LAPACK SVD,
  frozen in `test/fixtures/svd-reference.json`) and against constructed spectra.
- **21 (samples schema).** Named channels, a global checkpoint ordinal and real coordinates (cycles,
  steps, completed call counts), `null` gaps, a stated deterministic thinning that keeps the final
  point, paused access through `run.samples()`, and the final series in the deck result before
  Verify discards the run (§10.4, §10.6).

**What the track designs asked for and was built differently, or not built.**
- Track 8 P2 writes into `info.state` from `measure`; here `measure` gets a copy of run state and
  accumulates in `info.diag` instead, so a diagnostic can never change what a native reads. Its
  "your u" curve uses `before: ['apply']` (the checkpoint before each `apply`, as the design asks)
  and indexes the reference curve by `event.n` (completed applies), not by the invocation count.
- Track 8 P3 (`info.returned`): not built. A routine's results are memory scalars (`out` scalar
  params are job memory, §2.1), so `check` reads `mem.m`; a routine that ends without `return`
  already faults (`unassigned`).
- Track 9 P1 and P2: `limits.stepsStated` and `limits.cyclesStated`, opt-in so that core results do
  not change.
- Track 9 P6 asks that `helper`'s cost be "charged before it runs". Kept as everywhere else: the
  cost is computed before `run` (in `cost(io)`, so it may depend on the arguments) and charged after
  it; a call that faults is charged nothing, as a faulting machine operation is. A zero pivot raises
  `io.fault(…, 'divide-by-zero')`, the player's own fault kind. Its aliasing rule uses
  `io.overlaps`.
- Track 10 §8.6 (driver-published inspection state): `ctx.publish` (§10.1).
- Track 10 §2.6 `rejects[].reason: 'registers' | 'read-only'`: built as `rejects[].error`, a
  substring of the expected compile error (`'too many names'`, `'read-only'`), so any rejection can
  be stated.
- Track 12 P5 (shared evaluator): no engine hook; `machineOps(p)` evaluates exactly as the machine,
  and `memoLast` lets a check and a view share the result.
- Track 12 P6 (checkpoints on assignments): not built (optional in the design; see finding 4).
- Track 12 P2's driver is `tableDriver` (or a driver written with the positional `ctx.call`).
