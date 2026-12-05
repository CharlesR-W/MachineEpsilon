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
  features: [],                       // 'vector', 'acc'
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
| `features` | string[] | `'vector'` (slices, `dot`, vector expressions), `'acc'` (the 2p-digit accumulator) |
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
| `session.startDeck(i, { tracing = true })` | a new `DeckRun` on deck i (fresh memory); throws if `!ok` |
| `session.verify(opts?)` | a new `Verify` (fresh, untraced). `opts`: `order` (deck indices to run, in that order; default all), `stopAtFail` (finish at the first deck not accepted), `keep` (a deck index whose finished `DeckRun` is kept) |

Make a new session whenever a source changes (editing stops the run, §7.3).

### 3.3 `DeckRun`

Created paused at the first statement of the first routine the driver calls (or already finished if the routine is empty or a fault happened while loading).

After a fault the call stack is **kept**: `state().position` is the faulting statement, `state().stack`, `frame(depth)` (variables, arrays, `acc`) and the immediate line all describe the machine at the moment of the fault, whether or not tracing was on. Nothing further runs.

| member | description |
|---|---|
| `status` | `'paused'`, `'done'` or `'faulted'` |
| `finished` | `status !== 'paused'` |
| `step()` | execute one statement; returns `state()` |
| `run({ maxSteps, ms, breakpoints, untilStatement })` | run until finished, `maxSteps` statements, `untilStatement` (stop once that many statements have executed in this deck, i.e. `statements === untilStatement`; to stop just before a fault from an earlier run, pass `fault.statement - 1`), `ms` milliseconds (the clock is read between statements after about every 1000 units of work, counting steps including vector elements plus cycles, so a slice overruns by at most one statement and that much work), or a breakpoint (a `Set` of `'routine:line'` strings; a breakpoint stops *before* that line, but never on the statement the run resumes from, so calling `run` again continues past it). Returns the status (unchanged for compatibility); `run.ran` then holds the number of statements this call executed. For Run/Fast use `ms: 8` per animation frame. |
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

Runs one simple statement (an assignment, including augmented and slice assignment; a swap `a, b = b, a`; a call, with its results assigned as in `t = inner(x, y)`) or evaluates one expression against the paused state (§6.13): the innermost frame, or memory when nothing is running (before, between or after calls). New variable names are created in that frame. Cycles, steps and statements are **not** counted. A call runs to completion, bounded by `opts.stepCap` (default 200,000 steps, `IMMEDIATE_STEP_CAP`); beyond that it fails with a `step-cap` fault ("machine stopped by operator … nothing was changed"). **A line that fails changes nothing**: memory, variables and `acc` are restored to how they were. A successful statement that changes state marks the run `tampered`.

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

Block headers (`for`, `while`, `if`, …), `return`, `break`, `continue` and `pass` are rejected ("the immediate line takes one simple statement or expression"). Errors are always returned, never thrown; afterwards the machine's tracing flag, caps, counters and `state().access`/`tape` (which still describe the last real statement) are restored. A routine or native cannot share a built-in's name (§6.1), so `dot(x, y)` is always the built-in and a call is never ambiguous.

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
| `index` | index or slice bound out of range, including any negative index or bound (§6.4, §6.5); a cell that does not exist (mask) |
| `type` | real index, slice bound or `range` argument; `range` step 0; a real operand of `//` or `%`; real stored into an int array; real passed to an int parameter or returned as an int result, … |
| `shape` | vector lengths differ, argument shapes inconsistent with the parameters |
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
- `a slice needs the vector unit, which this job does not have; use a for loop over the entries instead`
- `'U' is read-only: it is an input (an 'in' parameter), so this routine cannot change it`
- `recursion is not allowed: a → b → a`
- `library routine 'backsolve' is not available`

The static checks: syntax (§6.2–§6.8, including every rejection of §6.14); unknown names, routines and functions; argument counts and kinds (array vs scalar, vector vs matrix); a call's results go into plain variables, exactly one per result, and a call is a statement of its own; `return` values against the routine's results (§6.9); feature gating (`vector`, `acc`); disabled built-ins; `break` and `continue` outside a loop; assignment to dimensions, built-ins, routines, reserved names, bare array names or `in` arrays; passing a read-only array to a writable parameter; arrays stored in variables; sub-matrix slices outside call arguments; conditions that are not comparisons; comparisons used as numbers; real literals out of range; integer literals above 10⁹; recursion in the call graph.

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
def backsolve(U, b, x):      # n = len(b); writes x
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
- A routine or native may not be named like a built-in function (§6.7), a keyword (§6.8) or
  `acc` (`validateJob` reports it), so `t = name(…)` is never ambiguous.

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
  of §6.8, the built-in names of §6.7, `acc` (except as §6.11 allows), the routine's dimension
  names, its array names (except as targets of element, slice or in-place assignment), and the
  names of routines and natives it may call.

There are no strings, lists, tuples as values, dicts, sets, classes or objects.

### 6.4 Arrays and indexing

- The routine's arrays are its array parameters and nothing else. Arrays cannot be created:
  `np.zeros(n)`, `[0] * n`, `[1, 2]` and the like are compile errors ("arrays cannot be created
  here; the arrays you may use are the ones in the def line, including its scratch arrays").
- Indices are ints and count from 0: `v[i]` for 0 ≤ i < len(v); `A[i, j]` for 0 ≤ i < rows and
  0 ≤ j < columns.
- **A negative index is out of range**: the fault `index`, raised when the access executes, with
  the message "x[-1] is out of range: x has 5 entries, x[0] to x[4]. A negative index does not
  count from the end here: the last entry is x[len(x) - 1]". (It is a fault, not a compile error,
  so an access on a path that never runs costs nothing, as before.)
- A real index is the fault `type` ("an index must be an integer, but this one is the real 2.00;
  '/' always gives a real, so use // for a whole-number quotient").
- `A[i][j]` is a compile error ("write A[i, j]"). `A[i]` on a matrix is a compile error ("write
  A[i, j] for one entry", adding "or A[i, :] for row i" where the job has the vector unit).
- Masks (§2.1) are unchanged: a cell outside the stored triangle faults `index`; a routine
  parameter's mask limits its view the same way.

### 6.5 Slices (vector unit)

| form | selects | where allowed |
|---|---|---|
| `v[a:b]` | entries a … b−1 of vector v | anywhere a vector is |
| `v[:b]`, `v[a:]`, `v[:]` | a defaults to 0, b to len(v) | anywhere a vector is |
| `A[i, a:b]`, `A[i, :]` (and omitted bounds) | part of row i | anywhere a vector is |
| `A[a:b, j]`, `A[:, j]` | part of column j | anywhere a vector is |
| `A[a:b, c:d]`, `A[:, c:d]`, `A[a:b, :]`, `A[:, :]` | a sub-matrix, a strided view | only as a call argument to a matrix parameter |
| `v` (bare vector name) | all of v | anywhere a vector is, except as a swap target (write `v[:]`) |
| `A` (bare matrix name) | all of A | only as a call argument, and in `len(A)` |

- **Half-open**: `v[a:b]` is entries a, a+1, …, b−1 and has b − a entries when b > a.
- **Bounds**, checked on every axis whenever the slice is evaluated, empty or not: each written
  bound must be an int (fault `type`) with 0 ≤ a ≤ length and 0 ≤ b ≤ length, else the fault
  `index`: "x[2:9] is out of range: x has 5 entries, so slice bounds run from 0 to 5". This also
  catches the NumPy habit `x[:-1]`: "a negative slice bound does not count from the end here:
  write x[:len(x) - 1]". With both bounds in range, b ≤ a gives an empty slice (as in Python).
  The machine never clamps out-of-range bounds, as Python does.
- A slice step (`v[a:b:c]`, `v[::-1]`) is a compile error.
- A slice is a view of the array: storing into it stores into the array, and passing it to a
  routine passes that part of the array by reference, strides and all.
- A slice or bare vector name is a vector operand: in vector expressions, `dot`, `len`, slice
  assignment and swaps (a swap names slices, §6.8), and as a call argument. A matrix operand
  (bare name or sub-matrix) is only a call argument; a bare matrix name may also be the argument
  of `len`.

### 6.6 Expressions

Operators, lowest precedence first:

| level | operators | notes |
|---|---|---|
| 1 | `or` | short-circuit; both sides are conditions |
| 2 | `and` | short-circuit |
| 3 | `not` | |
| 4 | `<` `<=` `>` `>=` `==` `!=` | not chained: `a < b < c` is a compile error ("write a < b and b < c") |
| 5 | `+` `-` | left to right |
| 6 | `*` `/` `//` `%` | left to right |
| 7 | unary `-`, `+` | |
| 8 | literal, name, `v[…]`, `A[…, …]`, built-in call, `( … )` | |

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
- **Vector expressions** (vector unit): `u + v` and `u - v` (equal lengths, else fault `shape`),
  `s * v`, `v * s`, `v / s`, `-v`, with `s` a scalar. Each element costs what the scalar
  operation costs. `u * v` and `u / v` are compile errors ("there is no element-by-element
  product; for the sum of products use dot(u, v)"); so are `v + s`, `s + v`, `v - s` and `s - v`,
  with a message that keeps the operator and the order ("write a loop over the entries, like
  w[i] = v[i] - s (or v[:] -= s to change v itself)"; for `s - v`, "like w[i] = s - v[i]"). A
  matrix never appears in arithmetic.
- Not in the language (compile errors that say what to write): `**` and `^` ("multiply:
  x * x"), `@` ("no matrix product operator: write the loop"), bitwise operators, conditional
  expressions (`a if c else b`), `lambda`, attribute access (`x.shape`, `np.dot`, `math.sqrt`).
- A routine call is never part of an expression (§6.9).

### 6.7 Built-in functions

| call | result | cost |
|---|---|---|
| `sqrt(x)` | real; a negative machine value is the fault `sqrt-negative` | 8 |
| `abs(x)` | same type as x | free |
| `sign(x)` | int: 1 if x ≥ 0, −1 if x < 0. **`sign(0) == 1`** (NumPy's `sign(0)` is 0). Machine-only, no shadow | free |
| `min(a, b)`, `max(a, b)` | exactly two scalar arguments; an int if both are ints | ints free, else 1 |
| `len(a)` | int: the number of entries of a bare vector name or a vector slice (`v[a:b]`, `A[i, a:b]`, `A[a:b, j]`, omitted bounds allowed), or the number of rows of a bare matrix name. Nothing else: not a sub-matrix, a vector expression or a number (compile error). The slice's bounds and row or column index are evaluated as anywhere else (their reads, cycles and faults count); the query itself reads no entry, costs nothing and takes no step. Needs the vector unit only for a slice argument | free |
| `dot(u, v)` | vector unit; real; u, v vector operands of equal length (else fault `shape`). For n = 0 the real 0 at no cost; otherwise n products and n − 1 additions, accumulated left to right (`u[0]v[0] + u[1]v[1]`, then `+ u[2]v[2]`, …), each rounded; int entries are converted to reals first | 2n − 1 (0 for n = 0); n steps |

- Built-ins are used only inside expressions. A job may disable any of them (`job.disabled`);
  using a disabled built-in is a compile error.
- Not available, each a compile error with the replacement: `div(a, b)` and `mod(a, b)` (the old
  names: "write a // b" / "write a % b"), `pow`, `round`, `int`, `float`, `sum`, `print`, `zip`,
  `enumerate`, `range` outside a `for` header, and anything written `module.name`.
- `max(v)` or `min(v)` of one vector, and three or more arguments, are compile errors.

### 6.8 Statements

| statement | form | SIZE | steps |
|---|---|---|---|
| assignment | `target = expr` | 1 | 1 (+1 per element stored into a slice) |
| augmented | `target += expr`, `-=`, `*=`, `/=` | 1 | as assignment |
| swap | `a, b = b, a` | 1 | 1 (+1 per element per side for slices) |
| call | `f(args)`, `t = f(args)`, `t1, t2 = f(args)` | 1 | 1 |
| `if` / `elif` / `else` | `if cond:` … `elif cond:` … `else:` … | 1 per `if` and per `elif`; `else:` 0 | 1 per condition evaluated |
| `while` | `while cond:` | 1 | 1 per test, including the last |
| `for` | `for i in range(…):` | 1 | 1 on entry, 1 per further test, including the last |
| `break`, `continue` | | 1 | 1 |
| `return` | `return`, `return e`, `return e1, e2, …` | 1, except the final return: 0 | 1, except the final return: 0 |
| `pass` | | 0 | 0 |

**Words.** Keywords: `if elif else while for in break continue pass return and or not`.
Rejected with a message naming the word: `def class import from as lambda global nonlocal try
except finally raise with assert del yield is True False None async await match`. None of these,
and not `range`, can name a variable, routine, native or parameter. (Jobs whose results were
called `lambda` call them `lam`.)

**Assignment targets**: a variable; an element `v[i]` or `A[i, j]`; a slice (vector unit); a bare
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
  `x += y`, `x -= t * y` (vector unit). On a bare matrix name it is a compile error.
- A bare array name with `=` is a compile error: "x is an array: to store into every entry write
  x[:] = …" (vector unit) or "store its entries one at a time, as in x[i] = …" (otherwise); for a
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

Any other tuple assignment (`a, b = 1, 2`, `a, b = b, a + b`) is a compile error: "write one
assignment per line (a, b = b, a is the only two-target form, for a swap)", except the results of
a call (§6.9).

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
- `for x in v:`, `for i, x in enumerate(v):` and `for` over anything but `range(…)` are compile
  errors ("for loops count: for i in range(len(v)): … v[i]"). `for … else` and `while … else`
  are compile errors.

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

A routine's dimension names (§2.1) are read-only ints inside it. The signature line is generated
from the routine's declaration and lives outside the body (§6.1): it is not saved, hashed,
counted or numbered. `signature(job, routineName)` (exported by `runner.js`) returns what the UI
shows above the editor, also for read-only library tabs (where `job` is the owning job):

```js
{ def: 'def eliminate(A, b, x):', note: 'n = len(b); changes A, b; writes x',
  params: [{ name, kind, type, mode }], results: [{ name, type }],
  dims: [{ name, text: 'n = len(b)' }] }
```

- `def` lists the parameters (§6.1); an `int` parameter is written `p: int`.
- `note` joins these parts with `; `:
  1. **Dimensions**, each described from the first `(parameter, axis, offset)` that binds it,
     taking vectors before matrices and offset 0 before others: a vector axis gives
     `n = len(x)`; a matrix row axis gives `m = len(A)`; a matrix column axis gives
     `n = columns of A`; a shape entry `n-k` or `n+k` adds `+ k` or `- k` (`n = len(e) + 1`). A
     job dimension that no shape mentions is described by `job.dimText[name]` (for example
     `m = cells along a side of the plate`), else `m given`. The values on the current deck are
     shown by the console's variables, not in this line.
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
  `/` 4; `sqrt` 8; `dot` of length n 2n − 1 (0 when n = 0). Free: everything on ints
  (`+ - * // %`, comparisons, `min`/`max`), converting an int to a real, `abs`, unary minus, `sign`,
  `len`, assignment, swap, indexing, slicing, control flow, calls and returns. Natives cost their
  stated cost. Vector expressions cost per element what the scalar loop would.
- Steps: one per executed statement (each `if`/`elif` condition evaluated, each loop test
  including the one that leaves the loop, each call, `break`, `continue`, and every `return`
  except the final return); plus one per element for each slice store, slice swap and `dot`;
  plus one per driver `ctx.call`. `pass` and the final return take none.
- **SIZE** counts statements as in §6.8: not counted are `else:` lines, comments, `pass` and the
  final return (§6.9).
- **When faults fall.** These orders are the old machine's and are kept exactly, since a run that
  faults reports the cycles and steps spent up to the fault:
  - cycles are charged by each primitive operation as it succeeds (the one that faults charges
    nothing); the cycle and step caps are checked after each counted statement, after each
    native, before a `return` publishes results, and when a driver's `ctx.call` has charged its
    step (before the routine starts);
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
(`A[0, 0] * 2`, `x[0:3]`, `dot(x, y)`, `A[1, 1] < 0`, `len(x)`). `return`, `break`, `continue`,
`pass` and block headers are rejected ("the immediate line takes one simple statement or
expression").

### 6.14 Differences from Python, in one place

Python habits that the machine treats differently, or rejects. The manual repeats this table.
Every rejection says what to write instead; all are compile errors except negative indices and
`//`/`%` on reals, which fault when they execute.

**Works differently (runs, with a different result):**

| Python / NumPy | the order code |
|---|---|
| ints are unbounded | ints stay within ±10⁹ (fault `integer-overflow`) |
| floats are binary doubles | reals are p-digit decimals, every result rounded |
| `np.sign(0) == 0` | `sign(0) == 1` |
| `//` and `%` work on floats | `//` and `%` take ints only (fault `type` on a real) |
| slice bounds past the end are clamped | they fault `index` |
| `A[0, :], A[1, :] = A[1, :], A[0, :]` copies a view (both rows end equal) | the rows are exchanged |
| `i, x[i] = x[i], i` assigns i, then writes x at the new i | both addresses are taken first |
| any value can be a condition | conditions are comparisons |
| `x = y` binds a name to an array | rejected: `x[:] = y` copies |

**Rejected:**

| written | message says |
|---|---|
| `x[-1]` (when run) | fault `index`: a negative index does not count from the end; the last entry is `x[len(x) - 1]` |
| `x[:-1]` (when run) | fault `index`: all but the last entry is `x[:len(x) - 1]` |
| `x, y = y, x` (arrays) | `x[:], y[:] = y[:], x[:]` exchanges the contents |
| `x ** 2`, `x ^ 2`, `pow(x, 2)` | multiply: `x * x` |
| `[0] * n`, `[1, 2]`, `np.zeros(n)`, `np.array(…)` | arrays cannot be created; use the def line's arrays (scratch included) |
| `A[i][j]` | write `A[i, j]` |
| `A[i]` (matrix) | write `A[i, j]`, or `A[i, :]` for row i (vector unit) |
| `x = y`, `x = 0` (x an array) | write `x[:] = y`, `x[:] = 0` (vector unit), or one entry at a time |
| `y = x` (x an array, y a variable) | a variable holds one number |
| `x[a:b:c]`, `x[::-1]` | slices have no step |
| `a < b < c` | write `a < b and b < c` |
| `if x:`, `while k:` | write the comparison: `if x != 0:` |
| `True`, `False`, `None` | conditions are comparisons; there are no truth values to store |
| `else if` | write `elif` |
| `for x in v:`, `enumerate`, `zip` | `for i in range(len(v)):` and use `v[i]` |
| `for … else`, `while … else` | not in the order code |
| `a, b = 1, 2`; `a = b = 0` | one assignment per line (two targets only for a swap or a call's results) |
| `k //= 2`, `k %= 2`, `x **= 2` | `k = k // 2`; `k = k % 2`; `x = x * x` |
| `div(a, b)`, `mod(a, b)` | write `a // b`, `a % b` |
| `int(x)`, `float(k)`, `round(x)` | ints become reals by themselves when mixed with a real; a real never becomes an int |
| `sum(v)`, `max(v)`, `min(a, b, c)` | write the loop; `max(a, b)` takes two numbers |
| `w[:] = v + 1` (vector plus number) | a loop: `w[i] = v[i] + 1`; or `v[:] += 1` to change v itself |
| `print(…)` | memory shows every variable and array as the program runs |
| `def …`, `class`, `import`, `from`, `lambda`, `global`, `try`, `with`, `assert`, `del`, `yield`, `raise`, `is` | not in the order code (each named) |
| `x.shape`, `np.dot(…)`, `math.sqrt(…)` | no modules or attributes: `sqrt` and `dot` are built in; sizes are `n`, `len(x)` |
| `A @ x` | no matrix product operator: write the loop |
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
- negative indices fault as before, with a message about counting from the end;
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
agree:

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

`tokenize(src)`, `parse(src, { allowExpr })` → statement AST of a routine body (nodes carry `line`, `col`; statements `assign`, `swap`, `call` with its result targets, `for` over `range`, `while`, `if` with its `elif` branches, `break`, `continue`, `pass`, `return`), `analyze(ast, env)` → `{ errors, locals, dims, calls }` (annotates expression nodes with `.shape`: `'s'`, `'v'`, `'m'`, `'b'`, and marks the final return `.final`), `finalReturn(ast)` (the final return of §6.9, or null), `countStatements(ast)` (SIZE, §6.12), `LangError`, `BUILTINS`, `KEYWORDS`, `RESERVED` (every name that cannot name a variable, routine or parameter, §6.8), `INT_LIMIT`.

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
31. Step counting: see §6. A breakpoint never stops on the statement a run resumes from.
32. `sign(x)` is an integer, machine-only observation with no shadow of its own (coordinator's decision).
33. Time slices: the clock is read between statements only, after about 1000 units of work (steps + cycles); one statement is never interrupted, and its work is bounded by the array sizes involved.
34. A fault keeps the call stack for inspection (§3.3); `state().position` is then the faulting statement rather than null.
35. `div`/`mod` are floored (Python's convention, `mod` takes the sign of `b`), free, and int-only at run time (types are dynamic, so a real argument is a `type` fault rather than a compile error). Like the other built-ins they become reserved names, and jobs may disable them. *(Superseded by §6.6–§6.7: the operators `//` and `%` replace them, with the same floored, free, int-only behaviour; `div(a, b)` and `mod(a, b)` are compile errors naming the operator.)*
36. `ctx.fail(message)` is a failure, not a fault: there is no faulting statement, so `fault` stays null and `state().position` is wherever the machine stopped (normally null, after the last call returned). `checkNow()` on such a run returns the same failure.
