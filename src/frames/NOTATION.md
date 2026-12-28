# The Frames notation on one page

For chapter authors and the manual writer: every block, part, sign, function and rule of the language the
player writes, with its exact spelling, what it means, what it costs, and an example. `API.md` is the
interface for the screen; `PORTING.md` says how a game job becomes a Frames job.

**Words used here.**

- **Memory**: the arrays and numbers a job holds (its `params`). A **column** is a list of numbers (a
  vector of n entries); a **matrix** has rows and columns; a **number** is one number.
- **Step**: one line of a program, a string such as `"s = x' * y"`. **Block**: a list of steps run once,
  a number of times, or once per position of a loop. **Sheet**: a list of blocks, one routine's program.
- **Part**: a piece of an array named after the loop's current position, such as `A.below`.
- **Tile**: the program a job earns, which later jobs may call. **Cycle**: the unit of time (one addition).
- **Fault**: the run stops because a step cannot be done. Its message names the place ("Step 2 of block
  1: ...") and then the reason.

**How to read the examples.** Each grey box below is run by `test/frames-docs.test.js` as a small job, so
the page cannot drift from the engine. `memory` is what memory holds before the run: a list is a column, a
list of lists a matrix (by rows), a plain number a number. Sizes get names in order of size, square
matrices first (`n`, then `m`, `k`), unless `params` declares them. `gives` is what memory holds after
the run (a number made by a step stays, a temporary does not). `cycles` is the cost of the whole run.
`fault` is the message of a run that stops. The machine keeps 6 significant digits unless `P` says
otherwise. Row markers are shown as rows counted from 1.

## 1. Sheets and blocks

A chapter file writes blocks with the helpers of `kit.js`. A step is a string; a block's steps run in order.

| block | spelling (kit.js) | runs its steps | example |
|---|---|---|---|
| once | `once(step, ...)` | once | `once('s = s + 1')` |
| loop along the diagonal | `loop('A', 'diag', [steps])` | once per diagonal entry of A, k = 1 ... min(rows, columns) | `loop('A', 'diag', ["X.row = A.col'"])` |
| loop over the rows | `loop('A', 'rows', [steps])` | once per row of A | `loop('A', 'rows', ['X.here = 2 * A.here', 'x.here = A.here * x'])` |
| loop over the columns | `loop('A', 'cols', [steps])` | once per column of A | `loop('A', 'cols', ["x.here = A.here' * A.here"])` |
| loop over the entries | `loop('x', 'rows', [steps])` | once per entry of the column x (any `how` means entries on a column) | `loop('x', 'rows', ['s = 10 * s + x.here'], 'back', 'butFirst')` |
| loop over pairs | `pairs('A', [steps])` | once per pair of rows (i, j), i < j, of a square A: (1,2), (1,3), ..., (2,3), ... | `pairs('A', ['s = s + A.cross'])` |
| repeat N times | `repeat(N, step, ...)` | N times, N a whole number from 0 to 1,000,000 | `repeat(10, 's = 2 * s', 'stop if s >= 8')` |
| repeat until | `until(step, ...)` | until one of its own `stop if` steps holds; it must have one | `until('stop if b < 100', 'b = 0.01 * b', 'f = 10 * f')` |

- **Direction and range** (loops only): `loop(of, how, steps, dir, range)`. `dir` is `'fwd'` (the default)
  or `'back'` (last position first). `range` is `'all'` (the default), `'butFirst'` or `'butLast'` (skip
  one end). A loop over pairs takes `dir` but no range.
- **`stop if a < b`** (also `<=`, `>`, `>=`, `=`; `==` is the same as `=`) compares two numbers, 1 cycle.
  When it holds, it ends the block it is written in: the rest of this pass and all later passes. In a
  once block it ends the whole sheet.
- **A block inside a block**: a loop or a repeat may stand among the steps of a loop or a repeat, one
  level deep. It runs whole at its place on every outer pass. A loop inside a loop must run over an array
  with a different dimension. A `stop if` inside it ends the inner block only. A job offers this with
  `nesting: true`.
- Block headers cost nothing; a pass costs its steps. A repeat until that has not stopped after
  1,000,000 passes faults (kind `runaway`).
- Every block has at least one step. A block with none, inner blocks included, faults when the sheet is
  read, before anything runs.

```js example
memory: { x: [1, 2, 3, 4], s: 0 },
sheet:  [loop('x', 'rows', ['s = 10 * s + x.here'], 'back', 'butFirst')],
gives:  { s: 432 }, cycles: 6,
```

```js example
memory: { s: 1 },
sheet:  [repeat(10, 's = 2 * s', 'stop if s >= 8'), once('s = s + 1')],
gives:  { s: 9 }, cycles: 7,
```

```js example
memory: { b: 5000, f: 1 },
sheet:  [until('stop if b < 100', 'b = 0.01 * b', 'f = 10 * f')],
gives:  { b: 50, f: 10 }, cycles: 4,
```

```js example
// a once block: stop if ends the whole sheet
memory: { s: 1 },
sheet:  [once('stop if s > 0', 's = 2'), once('s = 3')],
gives:  { s: 1 }, cycles: 1,
```

```js example
// pairs (1,2), (1,3), (2,3): A.cross is the entry in row i, column j
memory: { A: [[2, 1, 0], [1, 3, 1], [0, 1, 4]], s: 0 },
sheet:  [pairs('A', ['s = s + A.cross'])],
gives:  { s: 2 }, cycles: 3,
```

```js example
// a loop inside a loop: count the entries of v in binary; w holds the digits, lowest first
memory: { v: [1, 1, 1, 1, 1], w: [0, 0, 0] },
sheet:  [loop('v', 'rows', ['t = v.here', loop('w', 'rows', ['w.here = w.here + t', 'stop if w.here < 2', 'w.here = w.here - 2'])])],
gives:  { w: [1, 0, 1] }, cycles: 19,
```

## 2. Steps and signs

| step | meaning | example |
|---|---|---|
| `target = formula` | work out the formula and store it | `s = x' * y` |
| `target += formula` (also `-=`, `*=`, `/=`) | `target = target + (formula)`, and so on | `x *= 2` |
| `a, b = routine(...)` | store a routine's several results, in order (only with `=`) | `c, s = givens(a, b)` |
| `routine(...)` | a call alone, for a routine that gives no number | `dbl(a, b)` |
| `stop if a < b` | end the block when it holds (§1) | `stop if s >= 8` |

A target is a name, a part (`A.below`), `first(...)` of a column part, or an array whole.

| sign | meaning | cycles |
|---|---|---|
| `+` `-` | add, subtract (numbers, or two arrays of the same shape, entry by entry) | 1 per entry |
| `*` | multiply: a number by anything, or a product of arrays (§4) | 1 per multiplication |
| `/` | divide by a number | 4 per entry |
| `-x` | change sign | 0 |
| `'` | turn: a column becomes a row, a matrix its transpose | 0 |
| `( )` | brackets | 0 |
| `<` `<=` `>` `>=` `=` | compare, in `stop if` only | 1 |

- Multiplication and division go before addition and subtraction; `'` and `-x` before both.
- The screen may show `− × · ÷ ᵀ ≤ ≥`; the engine reads them as `- * * / ' <= >=`.
- Numbers are written `2`, `2.5`, `.5`, `1e-3`; a negative number is `-2`.

```js example
memory: { s: 0 },
sheet:  [once('s = (1 + 2) * 3 - 4 / 2')],
gives:  { s: 7 }, cycles: 7,
```

```js example
memory: { x: [3, 6] },
sheet:  [once('x *= 2', 'x /= 4', 'x += x', 'x = -x')],
gives:  { x: [-3, -6] }, cycles: 12,
```

```js example
// the screen's signs
memory: { x: [1, 2], y: [3, 4] },
sheet:  [once('s = xᵀ × y', 't = s ÷ 2 − 1', 'u = 2·t')],
gives:  { s: 11, t: 4.5, u: 9 }, cycles: 9,
```

## 3. Parts

Inside a loop, every array that shares a dimension with the loop is **cut** at the loop's position, and
its parts have names. A part is written `A.below`; part names may be written in any case.

**The cut rule.** The loop runs over a dimension name (A's rows, say `n`). Every array with a dimension
named `n` (or `n+1`, `n-1`) is cut; others are not, and have no parts there.

- **Along the diagonal**, a matrix is cut both ways where both its dimensions are looped names, else by
  the one that is; a column with the name is cut by entries.
- **Over the rows of A**, A is cut by rows. When A has the name on both dimensions (square), another
  matrix is cut by rows if its rows have the name, else by columns. Over the columns, the mirror image.
- **Beside a loop over an array that does not have the name twice** (Q, n × k; a column), a square matrix
  is still cut both ways (Arnoldi's `H.hereUp` over the columns of Q).
- **In a loop inside a loop**, each array is cut by the inner loop if it cuts it, else by the outer one. An
  array cut by rows by one and by columns by the other is cut both ways: `X.here` is the entry where
  they meet.
- **Over pairs**, a square matrix has `here`, `there` and `cross`; other arrays are cut as along the
  diagonal, with two rows, columns or entries.

**Along the diagonal** (a matrix cut both ways; k is the current position):

<!-- parts: both -->
| part | what it is (shape) |
|---|---|
| `here` | the current diagonal entry (number) |
| `left` | the current row, left of the diagonal (row) |
| `right` | the current row, right of the diagonal (row) |
| `above` | the current column, above the diagonal (column) |
| `below` | the current column, below the diagonal (column) |
| `aboveLeft` | the part above and to the left (matrix) |
| `aboveRight` | the part above and to the right (matrix) |
| `belowLeft` | the part below and to the left (matrix) |
| `belowRight` | the part below and to the right (matrix) |
| `hereDown` | the current column, from the diagonal entry down (column) |
| `hereUp` | the current column, from the top to the diagonal entry (column) |
| `hereLeft` | the current row, from its start to the diagonal entry (row) |
| `hereRight` | the current row, from the diagonal entry to its end (row) |
| `rightDown` | every column right of the current one, from the current row down (matrix) |
| `row` | the whole current row (row) |
| `col` | the whole current column (column) |

**By rows, by columns, by entries** (a matrix cut by rows or by columns; a column cut by entries):

<!-- parts: rows cols vec -->
| part | cut by rows | cut by columns | a column, by entries |
|---|---|---|---|
| `here` | the current row (row) | the current column (column) | the current entry (number) |
| `above` | the rows above the current row (matrix) | — | the entries above the current entry (column) |
| `below` | the rows below the current row (matrix) | — | the entries below the current entry (column) |
| `hereDown` | the rows from the current row down (matrix) | — | the entries from the current one down (column) |
| `hereUp` | the rows from the top to the current row (matrix) | — | the entries from the top to the current one (column) |
| `left` | — | the columns left of the current column (matrix) | — |
| `right` | — | the columns right of the current column (matrix) | — |
| `hereLeft` | — | the columns from the first to the current one (matrix) | — |
| `hereRight` | — | the columns from the current one to the last (matrix) | — |

**Over pairs** (i is the first row of the pair, j the second):

<!-- parts: pairs pairRows pairCols pairVec -->
| part | the square matrix looped over, or one of its size | cut by pairs of rows | cut by pairs of columns | a column |
|---|---|---|---|---|
| `here` | the diagonal entry of the first row of the pair (number) | the first row of the pair (row) | the first column of the pair (column) | the first entry of the pair (number) |
| `there` | the diagonal entry of the second row of the pair (number) | the second row of the pair (row) | the second column of the pair (column) | the second entry of the pair (number) |
| `cross` | the entry in the first row and the second column of the pair (number) | — | — | — |

- `hereDown`, `hereUp`, `hereLeft`, `hereRight` and `rightDown` are **joined parts** (two neighbours
  joined); a job puts the ones it offers on its palette with `parts: ['A.hereDown', ...]`.
- A part that is empty at this position (`A.below` at the last row) is an empty column: storing into it
  does nothing, and costs nothing.
- A loop over the columns of a square A cuts a square X by columns, so `X.here` is X's current column.

```js example
// Gaussian elimination along the diagonal
memory: { A: [[1, 2, 3], [4, 5, 6], [7, 8, 10]] },
sheet:  [loop('A', 'diag', ['A.below = A.below / A.here', "A.belowRight -= A.below * A.right"])],
gives:  { A: [[1, 2, 3], [4, -3, -6], [7, 2, 1]] }, cycles: 22,
```

```js example
// over the rows of A, a square X is cut by rows, and x by entries
memory: { A: [[1, 2], [3, 4]], X: [[0, 0], [0, 0]], x: [5, 6] },
sheet:  [loop('A', 'rows', ['X.here = 2 * A.here', 'x.here = A.here * x'])],
gives:  { X: [[2, 4], [6, 8]], x: [17, 75] }, cycles: 10,
```

```js example
// over the columns: A.here is a column
memory: { A: [[1, 2], [3, 4]], x: [0, 0] },
sheet:  [loop('A', 'cols', ["x.here = A.here' * A.here"])],
gives:  { x: [10, 20] }, cycles: 6,
```

```js example
// row and col along the diagonal
memory: { A: [[1, 2], [3, 4]], X: [[0, 0], [0, 0]] },
sheet:  [loop('A', 'diag', ["X.row = A.col'"])],
gives:  { X: [[1, 3], [2, 4]] }, cycles: 0,
```

```js example
// pairs, backwards: x is cut into two entries, A.there is A's entry (j, j)
memory: { A: [[1, 0, 0], [0, 2, 0], [0, 0, 3]], x: [10, 20, 30] },
sheet:  [pairs('A', ['x.here = x.here + A.there'], 'back')],
gives:  { x: [15, 23, 30] }, cycles: 3,
```

```js example
// a loop inside a loop: rows by one, columns by the other, so X.here is one entry
params: [M('A', 'in', ['n', 'm']), M('X', 'inout', ['n', 'm'])],
memory: { A: [[1, 2, 3], [4, 5, 6]], X: [[0, 0, 0], [0, 0, 0]] },
sheet:  [loop('A', 'rows', [loop('A', 'cols', ['X.here = A.here * 10'])])],
gives:  { X: [[10, 20, 30], [40, 50, 60]] }, cycles: 6,
```

## 4. Values and shapes

Every formula has a **shape**: a number, a column of n, a row of n, an m × n block, a row marker, or
`identity`.

| value | how it is written | shape |
|---|---|---|
| a number | `2.5`, a name holding a number, a part that is one entry, `x' * y` | number |
| a column | a column array (`x`), a column part (`A.below`), `A * x` | column |
| a row | a row part (`A.right`), a turned column (`x'`), `x' * A` | row |
| a matrix | a matrix (`A`), a matrix part (`A.belowRight`), `x * y'` | matrix |
| a row marker | `argmax(...)`; `here`, `next`, `there` (in swaprows, the rotations, and stored into a marker entry: `p.here = here`); a name or entry holding one (§6) | marker |
| the identity matrix | `identity`, also `s * identity`, `-identity` | takes its size from where it goes |

What arithmetic accepts (anything else faults, saying which shapes met):

| formula | gives | cycles | example |
|---|---|---|---|
| number ± number, column ± column, row ± row, matrix ± matrix (same sizes) | same shape | 1 per entry | `x += x` |
| number × anything, anything × number | that shape | 1 per entry | `x = 3 * x` |
| anything / number | that shape | 4 per entry | `y = y / 2` |
| row × column (n entries each) | number | 2n − 1 | `s = x' * y` |
| column × row | matrix | one per entry of the matrix | `B = x * y'` |
| m × n matrix × column of n | column of m | m(2n − 1) | `y = A * x` |
| row × matrix | row | per entry of the result, 2n − 1 | `x = (x' * A)'` |
| matrix × matrix | matrix | per entry of the result, 2n − 1 | `C = A * B` |
| matrix ± s × `identity` (square) | matrix | n (only the diagonal changes) | `A -= 0.5 * identity` |
| `Q = identity` | the identity matrix, stored | 0 | `Q = identity` |
| turning `'`, `-x`, copying | — | 0 | `B = A'` |

- A value stored into a part or an array must have its shape and size; a number stored into a part fills
  every entry of it.
- A number is never added to a column: `x - 1` faults. Write `x - c` with a column c of ones, or loop.
- A job may allow only some products: `products: ['row col', 'blk col']` (§10).

```js example
memory: { x: [1, 2, 3], y: [1, 0, 2], B: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] },
sheet:  [once("s = x' * y", "B = x * y'")],
gives:  { s: 7, B: [[1, 0, 2], [2, 0, 4], [3, 0, 6]] }, cycles: 14,
```

```js example
memory: { A: [[1, 2, 3], [4, 5, 6]], x: [1, 1, 1], y: [0, 0] },
sheet:  [once('y = A * x', 'y = y / 2')],
gives:  { y: [3, 7.5] }, cycles: 18,
```

```js example
memory: { A: [[1, 2], [3, 4]], B: [[0, 1], [1, 0]], C: [[0, 0], [0, 0]], x: [1, 1] },
sheet:  [once('C = A * B', "x = (x' * A)'", "B = A'", 'A -= 0.5 * identity', 'x = 3 * x')],
gives:  { C: [[2, 1], [4, 3]], x: [12, 18], B: [[1, 3], [2, 4]], A: [[0.5, 2], [3, 3.5]] }, cycles: 22,
```

```js example
memory: { Q: [[1, 2], [3, 4]] },
sheet:  [once('Q = identity')],
gives:  { Q: [[1, 0], [0, 1]] }, cycles: 0,
```

## 5. Functions

| function | meaning | cycles | example |
|---|---|---|---|
| `abs(v)` | each entry without its sign | 0 | `x = abs(x)` |
| `sign(v)` | each entry's sign, 1 or −1 (0 counts as positive) | 0 | `y = sign(-2)` |
| `sqrt(v)` | each entry's square root; a negative entry faults | 8 per entry | `x = sqrt(x)` |
| `max(v)` | the largest entry of a column, row or block | m − 1 for m entries | `s = max(x)` |
| `argmax(c)` | the row of the largest entry of a column part, as a row marker | m − 1 | `p.here = argmax(abs(A.hereDown))` |
| `first(c)` | the first entry of a column or column part; may be a target | 0 | `s = first(x.hereDown)` |
| `swaprows(A, ..., r1, r2)` | exchange two rows of one or more arrays | 0 | `swaprows(A, b, here, p.here)` |
| `rotaterows(A, ..., r1, r2, c, s)` | rows r1, r2 become c·r1 + s·r2 and c·r2 − s·r1 | 6 per pair of entries | `rotaterows(A, here, next, c, s)` |
| `rotatecols(A, ..., c1, c2, c, s)` | the same for two columns | 6 per pair of entries | `rotatecols(A, here, there, c, s)` |
| `wide(f)` | the formula f worked out with twice the machine's digits, each entry rounded once at the end | what f costs | `r = wide(b - A * x)` |

- The rows of `swaprows` and the rotations are row markers: `here`, `next`, `there`, a name or an entry
  holding a marker (§6). They are steps of their own and give no value.
- A column of row markers may be among the arrays of `swaprows` (its markers move with the rows), not
  among those of the rotations.
- `wide` holds one formula with no program call and no other `wide` inside. It works on machines of at
  most 7 digits.
- `identity` (§4) is a word, not a function.

```js example
memory: { x: [-4, 9], s: 0 },
sheet:  [once('x = abs(x)', 's = max(x)', 'x = sqrt(x)', 'y = sign(-2)')],
gives:  { x: [2, 3], s: 9, y: -1 }, cycles: 17,
```

```js example
memory: { x: [5, 6, 7] },
sheet:  [loop('x', 'rows', ['s = first(x.hereDown)']), once('first(x) = 1')],
gives:  { x: [1, 6, 7], s: 7 }, cycles: 0,
```

```js example
// partial pivoting: p keeps the row each exchange came from
params: [M('A'), V('b'), V('p', 'out', ['n'], { marks: true })],
memory: { A: [[1, 2], [3, 4]], b: [5, 6] },
sheet:  [loop('A', 'diag', ['p.here = argmax(abs(A.hereDown))', 'swaprows(A, b, here, p.here)'])],
gives:  { A: [[3, 4], [1, 2]], b: [6, 5], p: [2, 2] }, cycles: 1,
```

```js example
memory: { A: [[3, 1], [4, 2]] },
sheet:  [once('c = 0.6', 's = 0.8'), loop('A', 'diag', ['rotaterows(A, here, next, c, s)'], 'fwd', 'butLast')],
gives:  { A: [[5, 2.2], [0, 0.4]] }, cycles: 12,
```

```js example
// one Jacobi sweep's rotations of the columns, over pairs
memory: { A: [[3, 4], [1, 2]] },
sheet:  [once('c = 0.6', 's = 0.8'), pairs('A', ['rotatecols(A, here, there, c, s)'])],
gives:  { A: [[5, 0], [2.2, 0.4]] }, cycles: 12,
```

```js example
// at 4 digits, the residual wide works out against the one the machine rounds to 0
P: 4,
memory: { A: [[1.234, 2.345], [3.456, 4.567]], x: [1.111, 2.222], b: [6.582, 13.98], r: [0, 0], q: [0, 0] },
sheet:  [once('r = wide(b - A * x)', 'q = b - A * x')],
gives:  { r: [0.000436, -0.00749], q: [0, -0.01] }, cycles: 16,
```

## 6. Names

| name | made by | holds | registers (§10) |
|---|---|---|---|
| a number | `t = <number>` with a new name | one number, kept to the end of the run | 1 |
| a row marker | `i = argmax(...)`, `i = p.here` (a name cannot take `here` or `next` itself) | a row | 1 |
| a temporary | `t = <column or block>` with a new name | an array of the routine's run, dropped when it ends | its entries |

- A name that holds a number cannot become a temporary ("s already holds a number, so it cannot become a
  column of 2"); a temporary's name may later hold a number, and a number's name a marker. A number stored
  into an array or a part fills every entry of it. A row cannot be a temporary: turn it first, `t = (x' * A)'`.
- Reading a name nothing has stored faults ("t holds no number yet. Give it one first, for example t = 0").
- These words are the language's and cannot be names: `abs sign sqrt max argmax first swaprows rotaterows
  rotatecols wide here next there identity stop if`.
- **Unset entries.** A working array (a `scratch` parameter) starts with nothing stored. Reading an entry
  nothing has stored faults; writing stores exactly the entries written.
- **Row markers.** `here` is the loop's current row, `next` the one after it, `there` the second row
  of a pair. A marker names a row for `swaprows` and the rotations; it cannot be used in arithmetic or
  compared. A column of row markers (§7) keeps one per entry.

```js example
memory: { x: [1, 2] },
sheet:  [once('t = x + x', 't = 2 * t', "s = t' * x")],
gives:  { s: 20 }, cycles: 7,
```

```js example
// a name holding a number can then hold a row marker
params: [M('A'), V('p', 'out', ['n'], { marks: true })],
memory: { A: [[1, 2], [3, 4]] },
sheet:  [once('i = 1'), loop('A', 'diag', ['i = argmax(abs(A.hereDown))', 'p.here = i', 'swaprows(A, here, i)'])],
gives:  { A: [[3, 4], [1, 2]], p: [2, 2], i: 2 }, cycles: 1,
```

```js example
params: [V('x'), V('w', 'scratch')],
memory: { x: [1, 2] },
sheet:  [once('first(w) = 1', "s = w' * x")],
fault:  'Step 2 of block 1: entry 2 of w has nothing stored in it yet',
```

## 7. Parameters and flags

A job's memory and each routine's parameters are declared with `M` (matrix), `V` (column) and `N`
(number): `M(name, role, dims, mask, opts)`, `V(name, role, dims, opts)`, `N(name, role)`. Dims are names
(`'n'`), whole numbers, or a name plus or minus a number (`'k+1'`); defaults `['n', 'n']` and `['n']`.

| role | the routine | in a call |
|---|---|---|
| `in` (default) | reads it; a write makes its own copy, which the caller never sees | listed |
| `out` | writes it (an `out` number is a result) | listed |
| `inout` | reads and writes it | listed |
| `scratch` | a working array of its own, made afresh and unset for each call, gone when it returns | not listed |

| flag | spelling | meaning | example |
|---|---|---|---|
| a triangle | `M('L', 'in', ['n','n'], 'lower')` (or `'upper'`) | stores only that triangle: parts inside it can be read and written, the other half cannot, nor L whole | `M('L', 'in', ['n', 'n'], 'lower')` |
| half-stored symmetric | `M('A', 'inout', ['n','n'], 'lower', { symmetric: true })` | keeps one half of a symmetric matrix; a step that stores across the diagonal works out (and pays for) only the kept half | `M('A', 'inout', ['n', 'n'], 'lower', { symmetric: true })` |
| a column of row markers | `V('p', 'out', ['n'], { marks: true })` | each entry holds a row marker or nothing | `V('p', 'out', ['n'], { marks: true })` |
| tall | `V('b', 'in', ['n'], { tall: true })` | "n or more": the routine sees the top n rows of what it is handed | `V('b', 'in', ['n'], { tall: true })` |
| sparse | `M('A', 'in', ['n','n'], null, { sparse: true })` | keeps where the entries that arrived were not zero; products skip the rest | `M('A', 'in', ['n', 'n'], null, { sparse: true })` |
| hidden | `M('A', 'in', ['n','n'], null, { hidden: true })` | no entries in memory: `A * u` runs the job's supplied program `apply` | `M('A', 'in', ['n', 'n'], null, { hidden: true })` |

- A sparse matrix can multiply a column or a matrix, be handed whole to a program, or be copied whole;
  storing a number other than zero outside its pattern faults. A hidden one can only multiply a column
  or be handed whole to a program; each product is one call of the job's `apply` (counted against any
  quota on `apply`), and `apply` cannot be called by name (§11). Neither can be both, nor have a mask.
- The screen shows a parameter's size in words: "n rows, n columns, kept sparse", "n or more entries"
  (`signatureOf` in lang.js).

```js example
// a lower triangle is read and written by its parts
params: [M('L', 'in', ['n', 'n'], 'lower'), V('x'), V('y', 'out')],
memory: { L: [[1, 0], [2, 3]], x: [1, 1] },
sheet:  [loop('L', 'diag', ['y.here = L.hereLeft * x.hereUp'])],
gives:  { y: [1, 5] }, cycles: 4,
```

```js example
// Cholesky on the lower half: 44 cycles, against 48 on the whole matrix
params: [M('A', 'inout', ['n', 'n'], 'lower', { symmetric: true })],
memory: { A: [[4, 0, 0], [2, 5, 0], [2, 1, 6]] },
sheet:  [loop('A', 'diag', ['A.here = sqrt(A.here)', 'A.below = A.below / A.here', "A.belowRight -= A.below * A.below'"])],
gives:  { A: [[2, 0, 0], [1, 2, 0], [1, 0, 2.23607]] }, cycles: 44,
```

```js example
// a sparse product: the fullest row has 2 entries, so each entry of y costs 2 × and 1 +
params: [M('A', 'in', ['n', 'n'], null, { sparse: true }), V('x'), V('y', 'out')],
memory: { A: [[2, 0, 0], [0, 3, 1], [0, 0, 4]], x: [1, 1, 1] },
sheet:  [once('y = A * x')],
gives:  { y: [2, 4, 4] }, cycles: 9,
```

```js example
// a part of a sparse matrix is an ordinary row: each A.here * x costs 5, zeros included (15, against 9 above)
params: [M('A', 'in', ['n', 'n'], null, { sparse: true }), V('x'), V('y', 'out')],
memory: { A: [[2, 0, 0], [0, 3, 1], [0, 0, 4]], x: [1, 1, 1] },
sheet:  [loop('A', 'rows', ['y.here = A.here * x'])],
gives:  { y: [2, 4, 4] }, cycles: 15,
```

```js example
// a hidden matrix: the job's apply (here A is the identity: it copies u, and says it took 3 cycles)
params: [M('A', 'in', ['n', 'n'], null, { hidden: true }), V('x'), V('y', 'out')],
memory: { x: [1, 2] }, dims: { n: 2 },
natives: { apply: { params: [V('u'), V('v', 'out')], operator: true,
  native(sub) { sub.arrays.u.d.forEach((row, i) => { sub.arrays.v.d[i][0] = row[0]; }); return 3; } } },
sheet:  [once('y = A * x')],
gives:  { y: [1, 2] }, cycles: 3,
```

```js example
// tall: top takes b of n or more entries; U settles n = 2, so it sees the top 2 entries of g
tiles:  { top: { params: [M('U'), V('b', 'in', ['n'], { tall: true }), N('r', 'out')], returns: ['r'], sheet: [once("r = b' * b")] } },
memory: { U: [[1, 0], [0, 1]], g: [1, 2, 3], s: 0 },
sheet:  [once('s = top(U, g)')],
gives:  { s: 5 }, cycles: 3,
```

## 8. Calling tiles and routines

| call | meaning | example |
|---|---|---|
| `s = norm(u)` | a routine that gives one number, inside any formula | `s = 2 * norm(u) + norm(u)` |
| `c, s = givens(a, b)` | several results, stored in order | `c, s = givens(a, b)` |
| `dbl(a, b)` | a routine that gives no number, as a step | `dbl(a, b)` |
| a part as an argument | the routine works on that piece of the array | `d.here = norm(A.here)` |

- **What a call lists**: the routine's `in`, `out` and `inout` parameters, in order, and nothing else.
  Its working arrays (`scratch`) are its own: made afresh with nothing stored, sized from what the
  arguments settle (else from the `dims` of the job that earns the tile), gone when it returns.
- **`in` copies**: an `in` argument is the routine's own copy once it writes it; the caller's array is
  unchanged. Passed as `in` and as `out` at once, the `in` side is copied first.
- **Sizes**: a call works out each dimension name from its arguments and faults on a mismatch.
- **Who may be called**: the tiles the job offers (every earlier job's tile unless the job lists
  `tiles`), the routines of the player's own program, and the job's supplied programs (but not the `apply`
  of a job whose matrix is hidden: it runs only for `A * x`). Calls may go 8 deep.
- **Cost**: the call itself is free; the routine's steps cost what they cost. A supplied program costs
  what it says.
- **Working arrays are never passed**: a call that lists them too (the form before the short call) faults,
  and the message says which arrays are the routine's own (§11).

```js example
tiles:  { norm: { params: [V('x'), N('r', 'out')], returns: ['r'], sheet: [once("r = sqrt(x' * x)")] } },
memory: { u: [3, 4], s: 0, A: [[3, 1], [4, 0]], d: [0, 0] },
sheet:  [once('s = 2 * norm(u) + norm(u)'), loop('A', 'cols', ['d.here = norm(A.here)'])],
gives:  { s: 15, d: [5, 1] }, cycles: 46,
```

```js example
tiles:  { givens: { params: [N('a'), N('b'), N('c', 'out'), N('s', 'out')], returns: ['c', 's'],
                    sheet: [once('r = sqrt(a*a + b*b)', 'c = a / r', 's = b / r')] } },
memory: { a: 3, b: 4 },
sheet:  [once('c, s = givens(a, b)')],
gives:  { c: 0.6, s: 0.8 }, cycles: 19,
```

```js example
// w is dbl's working array: not listed, not seen by the caller
tiles:  { dbl: { params: [V('x'), V('y', 'out'), V('w', 'scratch')], sheet: [once('w = x', 'y = w + w')] } },
memory: { a: [1, 2], b: [0, 0] },
sheet:  [once('dbl(a, b)')],
gives:  { a: [1, 2], b: [2, 4] }, cycles: 2,
```

```js example
// x is half's own copy once it writes it
tiles:  { half: { params: [V('x'), V('y', 'out')], sheet: [once('x /= 2', 'y = x')] } },
memory: { a: [2, 4], b: [0, 0] },
sheet:  [once('half(a, b)')],
gives:  { a: [2, 4], b: [1, 2] }, cycles: 8,
```

```js example
// the player's own helper routine, declared by the job's routines
routines: [{ name: 'sq', params: [N('a'), N('r', 'out')], returns: ['r'] }],
memory: { x: 3, y: 0 },
program: { main: [once('y = sq(x) + 1')], sq: [once('r = a * a')] },
gives:  { y: 10 }, cycles: 2,
```

## 9. Costs in cycles

The whole price list (a job may change it with `costs`, §10):

| operation | cycles |
|---|---|
| `+`, `-` | 1 per entry |
| `*` | 1 per multiplication |
| `/` | 4 per entry |
| `sqrt` | 8 per entry worked out |
| a comparison: `stop if`; `max` and `argmax` of m numbers make m − 1 | 1 each |
| `abs`, `sign`, `-x`, `'`, `first`, copying, storing, `swaprows`, `identity`, `s * identity`, `here`, `next` | 0 |
| row × column, n entries: n multiplications and n − 1 additions | 2n − 1 |
| m × n block × column; row × block; block × block | 2n − 1 per entry of the result |
| column × row | 1 per entry of the result |
| matrix ± s × `identity`, n × n | n |
| `rotaterows`, `rotatecols`: 4 ×, 1 +, 1 − per pair of entries | 6 per pair |
| `wide(f)` | what f costs; the final rounding is free |
| a product with a sparse matrix whose fullest row (or column, turned or on the right) has w entries | w × and w − 1 + per entry of the result; only with the matrix whole: a part of it, or a copy `F = A`, costs as an ordinary block, zeros included |
| a product with a hidden matrix | what the job's `apply` costs, once per product (one call of `apply`) |
| a step in a half-stored matrix across its diagonal | only the kept entries |
| a call | the routine's own steps; a supplied program what it says |
| a block header, a pass, a call, a name | 0 |

```js example
// a job that charges 10 for a division and nothing for a comparison
costs: { '/': 10, compare: 0 },
memory: { x: [1, 2] },
sheet:  [once('x = x / 2', 's = max(x)')],
gives:  { x: [0.5, 1], s: 1 }, cycles: 20,
```

## 10. What a job offers, switches off and limits

| field | meaning | example |
|---|---|---|
| `loops` | the blocks on the palette: `'diag'`, `'rows'`, `'cols'`, `'entries'`, `'repeat'`, `'once'`, `'pairs'`, `'until'` | `loops: ['diag', 'once']` |
| `ranges: true` | loops may skip their first or last position | `ranges: true` |
| `nesting: true` | a loop or repeat may hold one loop or repeat | `nesting: true` |
| `signs` | extra signs, kept for later jobs: `'+='`, `'-='`, `'*='`, `'/='`, `'stop if'` | `signs: ['+=', 'stop if']` |
| `funcs` | functions, kept for later jobs: the names of §5, and `'identity'` | `funcs: ['abs', 'argmax', 'swaprows']` |
| `parts` | the joined parts on the palette | `parts: ['A.hereDown', 'A.rightDown']` |
| `products` | the products allowed: `'row col'`, `'col row'`, `'blk col'`, `'row blk'`, `'blk blk'` (default all) | `products: ['row col']` |
| `tiles` | the tiles it offers (default: every earlier job's) | tiles: ['norm'] |
| `disabled` | signs (`'/'`, `'*'`, `'+'`, `'-'`), functions, tiles, `'nesting'`, `'pairs'`, `'until'` that fault when used, also inside tiles | `disabled: ['/']` |
| `strict: true` | refuse before running any use the palette does not offer | `strict: true` |
| `costs` | changes the price list (`'+'`, `'-'`, `'*'`, `'/'`, `sqrt`, `compare`) | `costs: { '/': 10, compare: 0 }` |
| `limits.registers` | the most numbers held at one time beyond memory, over every routine running | `limits: { registers: 2 }` |
| `limits.calls` | the most calls of a routine in one test | `limits: { calls: { norm: 1 } }` |
| `limits.cyclesPerTest`, `maxCost` | the cycles one test may take | `limits: { cyclesPerTest: 5 }` |
| `limits.stepsPerTest` | the steps one test may take, at any depth | `limits: { stepsPerTest: 2 }` |
| `limits.size`, `limits.cycles` | the program's steps; the cycles of all tests together (judged after the run) | limits: { size: 9 } |

The palette the screen shows is `offeredOf(job, jobs)` (tiles.js): signs and functions gathered from
every job so far, less what this job switches off. The engine runs anything the language has unless the
job is `strict` or switches it off.

```js example
// a strict job runs only what its palette offers
strict: true, loops: ['diag', 'once'], ranges: true, nesting: true, signs: ['+=', 'stop if'],
funcs: ['abs', 'argmax', 'swaprows'], parts: ['A.hereDown', 'A.rightDown'],
memory: { A: [[4, 1], [1, 3]], s: 0 },
sheet:  [loop('A', 'diag', ['s += abs(A.here)'], 'fwd', 'butLast')],
gives:  { s: 4 }, cycles: 1,
```

```js example
strict: true, loops: ['diag', 'once'], funcs: ['abs'], parts: ['A.hereDown'],
memory: { A: [[4, 1], [1, 3]], s: 0 },
sheet:  [loop('A', 'diag', ['s = max(A.hereDown)'])],
fault:  'Step 1 of the loop along the diagonal of A uses max, which this job does not offer.',
```

```js example
strict: true, loops: ['diag', 'once'],
memory: { A: [[4, 1], [1, 3]], s: 0 },
sheet:  [loop('A', 'rows', ['s += 1'])],
fault:  'Block 1 is a loop over the rows of A, which this job does not offer.',
```

```js example
disabled: ['/'],
memory: { x: [1, 2] },
sheet:  [once('x = x / 2')],
fault:  'Step 1 of block 1: division is switched off in this job',
```

```js example
products: ['row col'],
memory: { A: [[1, 2], [3, 4]], x: [1, 1] },
sheet:  [once('x = A * x')],
fault:  'Step 1 of block 1: this job does not offer a matrix × a column. Write it with a loop, one entry at a time',
```

```js example
limits: { registers: 2 },
memory: { x: [1, 2] },
sheet:  [once('a = 1', 't = x + x')],
fault:  "Step 2 of block 1: not enough registers: the temporary t, a column of 2, would take 2 numbers, and this job's machine has 2 registers beyond its memory, 1 in use (a). Keep the numbers in the job's memory",
```

```js example
tiles:  { norm: { params: [V('x'), N('r', 'out')], returns: ['r'], sheet: [once("r = sqrt(x' * x)")] } },
limits: { calls: { norm: 1 } },
memory: { u: [3, 4], s: 0 },
sheet:  [once('s = norm(u)', 's = norm(u)')],
fault:  'Step 2 of block 1: norm may be called 1 time in one test, and this is call 2',
```

```js example
limits: { cyclesPerTest: 5 },
memory: { x: [1, 2, 3], y: [1, 1, 1] },
sheet:  [once("s = x' * y", "s = x' * y")],
fault:  'Step 2 of block 1: over the limit of 5 cycles for one test',
```

```js example
limits: { stepsPerTest: 2 },
memory: { s: 0 },
sheet:  [once('s = 1', 's = 2', 's = 3')],
fault:  'Over the limit of 2 steps for one test',
```

## 11. Refusals that surprise

The language leaves these out on purpose; each faults (kind `notation`).

| written | why | the fault says |
|---|---|---|
| `if x < 1: x = 2` | there is no conditional step; use `stop if` in a block of its own | `":" is not a sign of this language` |
| `x = x .* x` | no entry-by-entry product; loop, or use `x' * x` | `"." is not a sign of this language` |
| `x = 1 + x` | a number is not added to a column | `a column of 2 cannot be added to a number` |
| `z = x * y` | two columns do not multiply; turn one | `a column of 2 times a column of 2 is not defined. ...` |
| `z = x / y` | division is by a number only | `division is by a number only, and this divides by a column of 2` |
| `r = x' * A` | a row cannot be a temporary | `a temporary is a column or a matrix, and this is a row of 2: ...` |
| three blocks deep | blocks nest one level | `blocks go one inside another, not three deep` |
| `repeat(10)`, or an inner `repeat(10)` | a block needs a step | `this repeat has no steps. Give it a step, or take it out` |
| `loop('x', ...)` inside `loop('y', ...)`, both n | an inner loop needs a different dimension | `the outer loop already runs over ... the same number of positions again: ...` |
| `once(...)` inside a loop | only a loop or a repeat goes inside a block | `only a loop or a repeat can go inside a block` |
| `stop if x > 1` with a column x | comparisons are between numbers | `a comparison is between two numbers, and this is a column of 2` |
| `c, s += givens(a, b)` | several results take `=` | `several results are stored with "=", not "+="` |
| `norm(u)` alone | a result must be stored | `norm gives 1 number: store it with "r = norm(…)"` |
| `s = wide(norm(u) + 1)` | no program inside `wide` | `norm is a program, and no program can run inside wide: ...` |
| `y = L * x` with a lower L | a triangle is used by its parts, not whole | `L stores nothing above its diagonal, so L cannot be read` |
| `here = 1` | a word of the language | `here is a word of the language and cannot be a variable` |
| `dbl(a, b, c)`, c for dbl's working array | working arrays are the routine's own (§8) | `dbl takes 2 things here: x, y. Its working array w is its own and is not passed` |
| `apply(x, y)` with A hidden | the job's `apply` runs only for `A * x` | `A is hidden, so apply cannot be called by name: ...` |

```js example
memory: { x: [1, 2] },
sheet:  [once('if x < 1: x = 2')],
fault:  'Step 1 of block 1: ":" is not a sign of this language',
```

```js example
memory: { x: [1, 2] },
sheet:  [once('x = x .* x')],
fault:  'Step 1 of block 1: "." is not a sign of this language',
```

```js example
memory: { x: [1, 2] },
sheet:  [once('x = 1 + x')],
fault:  'Step 1 of block 1: a column of 2 cannot be added to a number',
```

```js example
memory: { x: [1, 2], y: [3, 4] },
sheet:  [once('z = x * y')],
fault:  "Step 1 of block 1: a column of 2 times a column of 2 is not defined. Transpose one of them with ᵀ (type '): a row × a column is a number, a column × a row is a whole matrix",
```

```js example
memory: { x: [1, 2], y: [3, 4] },
sheet:  [once('z = x / y')],
fault:  'Step 1 of block 1: division is by a number only, and this divides by a column of 2',
```

```js example
memory: { A: [[1, 2], [3, 4]], x: [1, 1] },
sheet:  [once("r = x' * A")],
fault:  "Step 1 of block 1: a temporary is a column or a matrix, and this is a row of 2: turn it with ' first, as in r = (…)'",
```

```js example
memory: { s: 0 },
sheet:  [repeat(2, repeat(2, repeat(2, 's = 1')))],
fault:  'Step 1 of the repeat block: blocks go one inside another, not three deep',
```

```js example
memory: { s: 0 },
sheet:  [repeat(10, repeat(10))],
fault:  'Step 1 of the repeat block: this repeat has no steps. Give it a step, or take it out',
```

```js example
memory: { x: [1, 2], y: [3, 4] },
sheet:  [loop('x', 'rows', [loop('y', 'rows', ['s = 1'])])],
fault:  'The loop over the entries of y, inside the loop over the entries of x, at entry 1: the outer loop already runs over the entries of x, so a loop inside it cannot run over the same number of positions again: loop over an array of a different size',
```

```js example
memory: { x: [1, 2] },
sheet:  [loop('x', 'rows', [once('s = 1')])],
fault:  'Step 1 of the loop over the entries of x: only a loop or a repeat can go inside a block',
```

```js example
memory: { x: [1, 2] },
sheet:  [once('stop if x > 1')],
fault:  'Step 1 of block 1: a comparison is between two numbers, and this is a column of 2',
```

```js example
tiles:  { givens: { params: [N('a'), N('b'), N('c', 'out'), N('s', 'out')], returns: ['c', 's'],
                    sheet: [once('r = sqrt(a*a + b*b)', 'c = a / r', 's = b / r')] } },
memory: { a: 3, b: 4 },
sheet:  [once('c, s += givens(a, b)')],
fault:  'Step 1 of block 1: several results are stored with "=", not "+="',
```

```js example
tiles:  { norm: { params: [V('x'), N('r', 'out')], returns: ['r'], sheet: [once("r = sqrt(x' * x)")] } },
memory: { u: [3, 4], s: 0 },
sheet:  [once('norm(u)'), once('s = wide(norm(u) + 1)')],
fault:  'Step 1 of block 1: norm gives 1 number: store it with "r = norm(…)"',
```

```js example
tiles:  { norm: { params: [V('x'), N('r', 'out')], returns: ['r'], sheet: [once("r = sqrt(x' * x)")] } },
memory: { u: [3, 4], s: 0 },
sheet:  [once('s = wide(norm(u) + 1)')],
fault:  'Step 1 of block 1: norm is a program, and no program can run inside wide: work it out in a step of its own first, as in t = norm(…), then use t inside wide',
```

```js example
params: [M('L', 'in', ['n', 'n'], 'lower'), V('x'), V('y', 'out')],
memory: { L: [[1, 0], [2, 3]], x: [1, 1] },
sheet:  [once('y = L * x')],
fault:  'Step 1 of block 1: L stores nothing above its diagonal, so L cannot be read',
```

```js example
params: [M('L', 'in', ['n', 'n'], 'lower'), V('x'), V('y', 'out')],
memory: { L: [[1, 0], [2, 3]], x: [1, 1] },
sheet:  [loop('L', 'diag', ['L.right = 1'])],
fault:  'Step 1 of the loop over the diagonal of L, at diagonal entry 1: L stores nothing above its diagonal, so L.right cannot be written',
```

```js example
memory: { x: [1, 2] },
sheet:  [once('here = 1')],
fault:  'Step 1 of block 1: here is a word of the language and cannot be a variable',
```

```js example
tiles:  { dbl: { params: [V('x'), V('y', 'out'), V('w', 'scratch')], sheet: [once('w = x', 'y = w + w')] } },
memory: { a: [1, 2], b: [0, 0], c: [0, 0] },
sheet:  [once('dbl(a, b, c)')],
fault:  'Step 1 of block 1: dbl takes 2 things here: x, y. Its working array w is its own and is not passed',
```

```js example
params: [M('A', 'in', ['n', 'n'], null, { hidden: true }), V('x'), V('y', 'out')],
memory: { x: [1, 2] }, dims: { n: 2 },
natives: { apply: { params: [V('u'), V('v', 'out')], operator: true,
  native(sub) { sub.arrays.u.d.forEach((row, i) => { sub.arrays.v.d[i][0] = row[0]; }); return 3; } } },
sheet:  [once('apply(x, y)')],
fault:  'Step 1 of block 1: A is hidden, so apply cannot be called by name: it is how the job works out A * x. Write A * x instead, as in w = A * x',
```
