// Parser and static-check tests for the Python-style order code (API.md §6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, analyze, countStatements, LangError, RESERVED } from '../src/engine/index.js';

function parseErr(src, opts) {
  try { parse(src, opts); } catch (e) { assert.ok(e instanceof LangError, 'expected LangError, got ' + e); return e; }
  assert.fail('expected a parse error for:\n' + src);
}

test('parses blocks, range loops and line numbers', () => {
  const src = `n = len(b)  # elimination without pivoting
for k in range(n - 1):
    for i in range(k + 1, n):
        m = A[i, k] / A[k, k]
        for j in range(k, n):
            A[i, j] = A[i, j] - m * A[k, j]
        b[i] -= m * b[k]
`;
  const ast = parse(src);
  assert.equal(ast.length, 2);
  const f = ast[1];
  assert.equal(f.type, 'for'); assert.equal(f.line, 2); assert.equal(f.var, 'k');
  assert.equal(f.from, null); assert.equal(f.to.op, '-'); assert.equal(f.step, null);
  const inner = f.body[0];
  assert.equal(inner.line, 3); assert.equal(inner.from.op, '+');
  assert.equal(inner.body.length, 3);
  assert.equal(inner.body[0].type, 'assign');
  assert.equal(inner.body[2].op, '-=');
  assert.equal(inner.body[2].line, 7);
  assert.equal(countStatements(ast), 7);
  const down = parse('for i in range(len(x) - 1, -1, -1):\n    x[i] = 0\n')[0];
  assert.equal(down.step.type, 'neg');
});

test('precedence, //, %, unary minus, literals, if/elif/else, swap, calls, break/continue/pass', () => {
  const ast = parse(`x = -a + b * c / d - 1e-3
if x > 0 and not y <= 2 or z == 1:
    v[i], v[j] = v[j], v[i]
elif x < 0:
    solve(A, b, x)
else:
    return
while i != 3:
    k = i // 2 + i % 2
    if k > 1:
        continue
    pass
    break
c, s = turn(x, y, k)
t = metric(x, y)
`);
  const e = ast[0].expr;
  assert.equal(e.op, '-'); assert.equal(e.right.type, 'real'); assert.equal(e.right.text, '1e-3');
  assert.equal(e.left.op, '+'); assert.equal(e.left.left.type, 'neg');
  assert.equal(e.left.right.op, '/'); assert.equal(e.left.right.left.op, '*');
  const c = ast[1].branches[0].cond;
  assert.equal(c.op, 'or'); assert.equal(c.left.op, 'and'); assert.equal(c.left.right.type, 'not');
  assert.equal(ast[1].branches.length, 2);
  assert.equal(ast[1].elseBody[0].type, 'return');
  assert.equal(ast[1].branches[0].body[0].type, 'swap');
  assert.equal(ast[1].branches[1].body[0].type, 'call');
  const w = ast[2].body;
  assert.equal(w[0].expr.left.op, '//'); assert.equal(w[0].expr.right.op, '%');
  assert.equal(w[1].branches[0].body[0].type, 'continue'); assert.equal(w[2].type, 'pass'); assert.equal(w[3].type, 'break');
  assert.equal(ast[3].type, 'call'); assert.deepEqual(ast[3].targets.map((t) => t.name), ['c', 's']);
  assert.equal(ast[4].type, 'call'); assert.equal(ast[4].targets.length, 1);
  // assign + if + elif + swap + call + return + while + k= + if + continue + break + call + call (else and pass are free)
  assert.equal(countStatements(ast), 13);
});

test('slices parse, with omitted bounds', () => {
  const ast = parse(`v[2:len(v)] = A[i, :] + A[1:len(A) - 1, j]
solve(A[k:, k:], b)
w[:k] = v[k + 1:]`);
  const t = ast[0].target;
  assert.equal(t.parts[0].type, 'range');
  assert.equal(ast[0].expr.left.parts[1].type, 'all');
  assert.equal(ast[1].args[0].parts.length, 2);
  assert.equal(ast[1].args[0].parts[1].hi, null);
  assert.equal(ast[2].target.parts[0].lo, null);
  assert.equal(ast[2].expr.parts[0].hi, null);
});

test('tabs and uniform indentation are accepted; the body may be indented as under a def', () => {
  const ast = parse('\tfor i in range(3):\n\t\tx = i\n\t\ty = x\n');
  assert.equal(ast[0].body.length, 2);
  assert.equal(parse('    s = 0\n    return s\n').length, 2);
  // a tab is 8 columns, as in Python
  assert.equal(parse('if 1 == 1:\n\tx = 1\n\tif 2 == 2:\n\t    y = 2\n')[0].branches[0].body[1].branches[0].body.length, 1);
  assert.match(parseErr('if 1 == 1:\n        x = 1\n\ty = 2\n').message, /mixes tabs and spaces/);
  // mixed tabs and spaces that Python accepts mean what they mean in Python: s += 2 is inside the inner if
  const mixed = parse('s = 0\nif 1 == 1:\n    \tif 0 == 1:\n    \t\ts += 1\n   \t \ts += 2\n');
  assert.equal(mixed[1].branches[0].body[0].branches[0].body.length, 2);
  // a mixture whose meaning depends on the tab width is refused, as Python's TabError
  assert.match(parseErr('if 1 == 1:\n        x = 1\n\ty = 2\n').message, /mixes tabs and spaces.*indent with spaces only/);
  // closed blocks do not constrain later ones (Python compares with the open levels only)
  assert.equal(parse('if 1 == 1:\n\tx = 1\nif 1 == 1:\n    y = 2\n').length, 2);
});

test('names that are JavaScript object properties are ordinary names', () => {
  assert.deepEqual(errs('constructor = 1\ntoString = 2\nhasOwnProperty = constructor + toString\nreturn hasOwnProperty', { params: [P('s', 'scalar', 'out')] }), []);
});

test('SIZE: else lines, pass and the final return are free; other returns count', () => {
  assert.equal(countStatements(parse('s = 0\nfor i in range(len(v)):\n    s += v[i]\nreturn s\n')), 3);
  assert.equal(countStatements(parse('s = 0\nreturn s\npass\n')), 1);                  // pass after the final return
  assert.equal(countStatements(parse('return v[0] + v[1]\n')), 1);                      // computes something: counted
  assert.equal(countStatements(parse('return 1, 0\n')), 1);                             // literals: counted
  assert.equal(countStatements(parse('if a > 0:\n    return a\nreturn b\n')), 2);      // the early return counts
  assert.equal(countStatements(parse('for i in range(len(x)):\n    x[i] = 0\nreturn\n')), 2); // a bare final return
  assert.equal(countStatements(parse('if a > 0:\n    pass\nelse:\n    b = 1\n')), 2);
  assert.equal(countStatements(parse('return acc\n')), 0);
  assert.equal(countStatements(parse('x = 7\nreturn +x\n')), 2);                       // +x is an expression
});

test('parse errors carry line, column and a message that says what to write', () => {
  const cases = [
    ['x = 1\n  y = 2', /unexpected indentation/, 2],
    ['for i in range(n):\nx = 1', /indented block after this 'for' line/, 1],
    ['y = A[i][j]', /A\[i, j\]/, 1],
    ['if x = 1:\n  y = 2', /'=='/],
    ['if x > 1\n  y = 2', /end the if line with ':'/],
    ['while k < n\n  k += 1', /end the while line with ':'/],
    ['for i in range(n)\n  x = 1', /end the for line with ':'/],
    ['if x > 1: y = 2', /put the block on the next line/],
    ['y = x ^ 2', /no power operator/],
    ['y = x ** 2', /no power operator '\*\*'/],
    ['x **= 2', /no power operator/],
    ['else if x > 0:\n  y = 1', /without a matching 'if'/],
    ['if a > 0:\n  y = 1\nelse if a < 0:\n  y = 2', /write elif/],
    ['for i = 1 to n\n  y = 1', /write for i in range\(n\):.*count from 0/],
    ['for i in range():\n  y = 1', /range takes one, two or three numbers/],
    ['for i in range(1, 2, 3, 4):\n  y = 1', /range takes one, two or three/],
    ['for i in range(n):\n  y = 1\nelse:\n  y = 2', /there is no for … else/],
    ['while k < n:\n  k += 1\nelse:\n  y = 2', /there is no while … else/],
    ['if a < b < c:\n  y = 1', /cannot be chained/],
    ['x = 10000000000', /too large/],
    ['x = (1 + 2', /not closed.*one line/],
    ['x = (1 +\n 2)', /not closed/],
    ['x = 1 + \\', /no line continuation/],
    ['x = 1; y = 2', /one statement on each line/],
    ['x == 1', /use '=' to assign/],
    ['x = 1\nend', /blocks end by indentation/],
    ['for i in range(3):\n    x = 1\n  y = 2', /indented less|unexpected indentation/],
    ['x = 1 2', /unexpected '2'/],
    ['x = y = 0', /one assignment per line/],
    ['a, b = 1, 2', /one assignment per line.*swap/],
    ['a, b = b, a + b', /one assignment per line/],
    ['a = 1, 2', /no tuples/],
    ['k //= 2', /write k = k \/\/ …/],
    ['k %= 2', /write k = k % …/],
    ['swap a, b', /write a swap as a, b = b, a/],
    ['x = [0] * n', /arrays cannot be created/],
    ['x = [1, 2]', /arrays cannot be created/],
    ['x = np.zeros(n)', /arrays cannot be created/],
    ['y = np.sqrt(x)', /sqrt is built in/],
    ['y = math.sqrt(x)', /sqrt is built in/],
    ['y = np.linalg.norm(x)', /no modules/],
    ['x[a:b:c] = 0', /no step/],
    ['y = x[::-1]', /no step/],
    ['s = "abc"', /no strings/],
    ["s = 'abc'", /no strings/],
    ['def f(x):\n  return x', /def line is given above/],
    ['import numpy as np', /nothing to import/],
    ['from math import sqrt', /nothing to import/],
    ['class A:', /no classes/],
    ['lambda x: x', /no lambda/],
    ['global k', /no global variables/],
    ['try:', /no try/],
    ['assert x > 0', /no assert/],
    ['del x', /no del/],
    ['yield x', /no yield/],
    ['raise x', /no raise/],
    ['with x:', /no 'with'/],
    ['while True:\n  k += 1', /there is no True/],
    ['x = None', /there is no None/],
    ['if x is y:\n  k = 1', /no 'is'/],
    ['if x in v:\n  k = 1', /no lists to search/],
    ['y = a if c else b', /no conditional expressions/],
    ['y = 1_000', /not a number the machine reads/],
    ['y = 0x1F', /not a number the machine reads/],
    ['y = 2j', /not a number the machine reads/],
    ['print(x)', /there is no print/],
    ['let s = 0', /need no declaration.*s = 0/],
    ['i++', /write i \+= 1/],
    ['f(x=1)', /arguments have no names/],
    ['if a > 0 && b > 0:\n  y = 1', /write 'and'/],
    ['x = y +', /expected a value/],
    ['s += metric(x, y)', /call stands alone/],
    ['metric(x, y) + 1', /call stands alone/],
    ['y = range(3)', /range\(…\) supplies a loop or comprehension/],
    ['return s,', /expected a value/],
  ];
  for (const [src, re, line] of cases) {
    const e = parseErr(src);
    assert.match(e.message, re, src);
    if (line) assert.equal(e.line, line, src);
  }
  const e = parseErr('y = x ^ 2');
  assert.equal(e.col, 7);
});

const P = (name, kind, mode = 'inout', shape, type = 'real', mask) => ({ name, kind, mode, shape: shape || (kind === 'matrix' ? ['n', 'n'] : kind === 'vector' ? ['n'] : []), type, mask });
function check(src, { params = [], features = ['acc'], disabled = [], callables = new Map(), name = 'main' } = {}) {
  const ast = parse(src);
  return analyze(ast, { name, params, features: new Set(features), disabled: new Set(disabled), callables });
}
function errs(src, opts) { return check(src, opts).errors.map((e) => `${e.line}:${e.message}`); }

const CALLABLES = new Map([
  ['solve', { params: [P('A', 'matrix', 'in'), P('b', 'vector', 'in'), P('x', 'vector', 'out')] }],
  ['norm', { params: [P('v', 'vector', 'in'), P('s', 'scalar', 'out')] }],
  ['turn', { params: [P('x', 'vector', 'inout'), P('y', 'vector', 'inout'), P('k', 'scalar', 'in', [], 'int'), P('c', 'scalar', 'out'), P('s', 'scalar', 'out')] }],
]);
const PARAMS = [P('A', 'matrix'), P('b', 'vector'), P('x', 'vector'), P('k', 'scalar', 'in', [], 'int')];

test('an unknown conversion reports one error when assigned to an array entry', () => {
  const o = { params: [P('k', 'vector'), P('v', 'vector', 'in')] };
  const [error, ...others] = check('k[0] = int(v[0])', o).errors;
  assert.match(error.message, /there is no int\(\)/);
  assert.equal(error.col, 8);
  assert.deepEqual(others, []);
});

test('static checks: names, routines, calls with results', () => {
  const o = { params: PARAMS, callables: CALLABLES };
  assert.match(errs('y = z + 1', o)[0], /^1:unknown name 'z': it is not a parameter/);
  assert.match(errs('frobnicate(A)', o)[0], /unknown routine 'frobnicate'/);
  assert.match(errs('solve(A, b)', o)[0], /solve takes 3 arguments \(A, b, x\), not 2/);
  assert.deepEqual(errs('solve(A, b, x)\nt = norm(x)\ny = t\nc, s = turn(b, x, k)', o), []);
  assert.match(errs('norm(x)', o)[0], /norm returns s: keep it, as in s = norm\(…\)/);
  assert.match(errs('c = turn(b, x, k)', o)[0], /turn returns 2 values \(c, s\), so write 2 names/);
  assert.match(errs('t = solve(A, b, x)', o)[0], /solve returns nothing/);
  assert.match(errs('acc = norm(x)', o)[0], /'acc' cannot receive a routine's result; write t = norm\(…\), then acc = t/);
  assert.match(errs('x[0] = norm(x)', o)[0], /results go into variables/);
  assert.match(errs('b = norm(x)', o)[0], /results go into variables, not arrays/);
  assert.deepEqual(errs('n = norm(x)', o), []);
  assert.match(errs('y = 2 * norm(x)', o)[0], /call norm on a line of its own: write t = norm\(…\)/);
  assert.match(errs('if norm(x) > 0:\n    y = 1', o)[0], /call norm on a line of its own/);
  assert.match(errs('t = norm(A)', o)[0], /must be a vector/);
  assert.match(errs('y = solve', o)[0], /'solve' is a routine; call it on a line of its own/);
  assert.match(errs('y = b(1)', o)[0], /square brackets/);
  assert.deepEqual(errs('n = 3', o), []);
  assert.match(errs('sqrt = 3', o)[0], /built-in function/);
  assert.match(errs('break', o)[0], /only allowed inside a loop/);
  assert.match(errs('continue', o)[0], /'continue' is only allowed inside a loop/);
  assert.deepEqual(errs('while k > 0:\n    if k == 2:\n        break\n    k = k - 1', o), []);
  assert.match(errs('y = A[1]', o)[0], /'A' is a matrix: write A\[i, j\] for one entry, or A\[i, :\] for row i/);
  assert.deepEqual(errs('y = A[1]', { ...o, features: [] }), errs('y = A[1]', o));
  assert.match(errs('y = b[1, 2]', o)[0], /index it like b\[i\]/);
  assert.match(errs('if b[1]:\n    y = 1', o)[0], /condition must be a comparison: write it out, like if x != 0:/);
  assert.match(errs('y = b[1] > 0', o)[0], /cannot be stored/);
  assert.match(errs('y = b', o)[0], /a variable holds one number, not an array; to copy into another array write z\[:\] = b/);
  assert.match(errs('y = b[0:3]', o)[0], /a variable holds one number/);
  assert.match(errs('y = A', o)[0], /matrix cannot be assigned/);
  assert.match(errs('y = sqrt(1, 2)', o)[0], /takes 1 argument/);
  assert.deepEqual(errs('y = max(b)', o), []);
  assert.match(errs('y = min(1, 2, 3)', o)[0], /takes 2 arguments/);
  assert.match(errs('y = foo(1)', o)[0], /unknown function/);
  assert.deepEqual(errs('for n in range(3):\n    y = 1', o), []);
  assert.match(errs('solve(A, b, x)', { ...o, name: 'solve' })[0], /cannot call itself/);
  assert.match(errs('for norm in range(3):\n    y = 1', o)[0], /'norm' is a routine and cannot be a loop variable/);
  assert.match(errs('y = len(+A)', o)[0], /len takes an array or a slice/);
});

test('static checks: python names that are not here', () => {
  const o = { params: PARAMS, callables: CALLABLES };
  assert.match(errs('q = div(k, 2)', o)[0], /there is no div\(a, b\): write a \/\/ b/);
  assert.match(errs('q = mod(k, 2)', o)[0], /write a % b/);
  assert.match(errs('y = pow(k, 2)', o)[0], /multiply instead/);
  assert.match(errs('y = int(b[0])', o)[0], /a real never becomes an integer/);
  assert.match(errs('y = float(k)', o)[0], /becomes a real by itself/);
  assert.match(errs('y = round(b[0])', o)[0], /there is no round/);
  assert.deepEqual(errs('y = sum(b)', o), []);
  assert.match(errs('y = sqr(b[1])', o)[0], /did you mean 'sqrt'/);
  assert.match(errs('y = len(b)\nz = len(A)\nw = len(A[0, :])', o).join(), /^$/);
  assert.match(errs('y = len(k)', o)[0], /len takes an array or a slice/);
  assert.match(errs('y = len(A[0:2, 0:2])', o)[0], /len takes a vector or a matrix's name/);
  assert.match(errs('y = len(b + x)', o)[0], /len takes an array or a slice/);
});

test('static checks: arrays, slices, vectors, swaps', () => {
  const params = [P('A', 'matrix'), P('b', 'vector'), P('x', 'vector'), P('U', 'matrix', 'in'), P('c', 'vector', 'in')];
  const callables = new Map([['blk', { params: [P('M', 'matrix', 'inout', ['m', 'm'])] }]]);
  const o = { params, callables };
  assert.deepEqual(errs('x[1:] = b[1:] + 2 * A[1, :]\ny = dot(x, b)\nx[:] = b\nblk(A[1:3, 1:3])\nx /= 2.0\nx += b\nx[:] = 0\nx[0:2] += 1.0', o), []);
  assert.match(errs('x = b', o)[0], /'x' is an array: to store into every entry write x\[:\] = … \(writing x = … would not change the array\)/);
  assert.match(errs('x = 0', o)[0], /x\[:\] = …/);
  assert.deepEqual(errs('x = b', { ...o, features: [] }), errs('x = b', o));
  assert.match(errs('A = 0', o)[0], /'A' is a matrix: assign its entries one at a time/);
  assert.match(errs('A += 1', o)[0], /'A' is a matrix/);
  assert.match(errs('c = b', o)[0], /'c' is read-only/);
  assert.match(errs('y = A[1:2, 1:2]', o)[0], /sub-matrix .* can only be passed to a routine/);
  assert.match(errs('x[:] = b * b', o)[0], /use dot\(u, v\)/);
  assert.match(errs('x[:] = b + 1', o)[0], /add a vector and a number: write a loop over the entries, like w\[i\] = v\[i\] \+ s \(or v\[:\] \+= s to change v itself\)/);
  assert.match(errs('x[:] = 1.0 - b', o)[0], /subtract a vector and a number: .*w\[i\] = s - v\[i\]$/);
  assert.match(errs('x[:] = b // 2', o)[0], /takes two whole numbers, not vectors/);
  assert.match(errs('x *= b', o)[0], /element by element/);
  assert.match(errs('y = dot(x[1], b)', o)[0], /dot takes two vectors/);
  assert.match(errs('x[1], b = b, x[1]', o)[0], /cannot swap a number with a vector/);
  assert.match(errs('x, b = b, x', o)[0], /write x\[:\], b\[:\] = b\[:\], x\[:\]/);
  assert.deepEqual(errs('x[:], b[:] = b[:], x[:]\nA[0, :], A[1, :] = A[1, :], A[0, :]\nx[0], b[1] = b[1], x[0]\nt = 0\nk2 = 1\nt, k2 = k2, t', o), []);
  assert.match(errs('U[1, 1] = 2', o)[0], /read-only/);
  assert.match(errs('blk(U)', o)[0], /'U' is read-only here, but blk may write/);
  assert.match(errs('return x', o)[0], /returns nothing/);
});

test('vectors are always available; acc and disabled built-ins still depend on the job', () => {
  const params = [P('b', 'vector'), P('x', 'vector')];
  const nov = { params, features: [] };
  assert.deepEqual(errs('x[1:2] = b[1:2]\ny = dot(x, b)\nx /= 2.0', nov), []);
  assert.match(errs('y = b', nov)[0], /a variable holds one number/);
  assert.match(errs('acc = 1', nov)[0], /accumulator 'acc' is not available/);
  assert.match(errs('y = acc', nov)[0], /accumulator 'acc' is not available/);
  assert.match(errs('y = sqrt(2.0)', { params, disabled: ['sqrt'] })[0], /'sqrt' is disabled in this job/);
  assert.deepEqual(errs('acc = 1\nacc += b[1] * x[1]\ny = acc', { params }), []);
  assert.match(errs('y = 1\nacc, y = y, acc', { params })[0], /cannot be swapped/);
});

test('returns: results are handed back by return, checked statically', () => {
  const outS = [P('v', 'vector', 'in'), P('s', 'scalar', 'out')];
  const two = [P('v', 'vector', 'in'), P('c', 'scalar', 'out'), P('s', 'scalar', 'out')];
  assert.deepEqual(errs('t = v[0]\nreturn t', { params: outS }), []);
  assert.deepEqual(errs('if v[0] > 0:\n    return v[0]\nreturn 0', { params: outS }), []);
  assert.match(errs('s = v[0]', { params: outS, name: 'total' })[0], /total must hand back s: end it with return s/);
  assert.match(errs('s = v[0]\nreturn', { params: outS, name: 'total' })[0], /total returns s: write return s/);
  assert.match(errs('return 1', { params: two, name: 'turn' })[0], /turn returns 2 values \(c, s\), not 1: write return c, s/);
  assert.match(errs('return v', { params: outS })[0], /a result is one number/);
  assert.match(errs('t = s + 1\nreturn t', { params: outS, name: 'total' })[0], /'s' has no value: nothing in this routine assigns to it. s is the routine's result, so compute it in a variable, as in s = 0, and hand it back with return s/);
  assert.match(errs('return 1', { params: [P('x', 'vector', 'out')], name: 'backsolve' })[0], /backsolve returns nothing: its results are written into x/);
  const ast = parse('s = 0\nreturn s\n');
  analyze(ast, { name: 'm', params: outS, features: new Set(), disabled: new Set(), callables: new Map() });
  assert.equal(ast[1].final, true);
  const ast2 = parse('if v[0] > 0:\n    return 1\nreturn v[0] * 2\n');
  analyze(ast2, { name: 'm', params: outS, features: new Set(), disabled: new Set(), callables: new Map() });
  assert.ok(!ast2[1].final);
});

test('static checks suggest names and list what exists', () => {
  const params = [P('A', 'matrix'), P('v', 'vector', 'in'), P('total', 'scalar', 'out')];
  const callables = new Map([['backsolve', { params: [P('U', 'matrix', 'in'), P('b', 'vector', 'in'), P('x', 'vector', 'out')] }]]);
  assert.match(errs('totl = v[1]\ntot = totl + totk\nreturn tot', { params })[0], /unknown name 'totk'.*did you mean 'totl'/);
  assert.match(errs('y = a[1, 1]\nreturn y', { params })[0], /did you mean 'A'/);
  assert.match(errs('backsolv(A, v, v)\nreturn 0', { params, callables })[0], /unknown routine 'backsolv'; did you mean 'backsolve'\?. This job may call backsolve/);
  assert.match(errs('y = sqr(v[1])\nreturn y', { params, disabled: ['sqrt'] })[0], /^1:unknown function 'sqr'; the functions are abs,/);
  assert.match(errs('y = totl[1]\nreturn 1', { params })[0], /unknown array 'totl'; your routine can use only the arrays in its def line/);
});

test('reserved words include keywords, rejected Python words, built-ins, acc and range', () => {
  for (const w of ['if', 'elif', 'lambda', 'def', 'True', 'None', 'is', 'sqrt', 'len', 'dot', 'acc', 'range']) assert.ok(RESERVED.has(w), w);
  assert.ok(!RESERVED.has('lam'));
});

test('shapes, transposes and @ use view operands; @ shares multiplication precedence', () => {
  const opts = { params: PARAMS, features: [], callables: CALLABLES };
  const src = 'rows, cols = A.T.shape\ny = A.T.shape[-1]\nz = len(A.T)\nx[:] = 2 * (A @ b) + b\nt = A.T[0, :] @ b\nsolve(A.T, b, x)';
  assert.deepEqual(errs(src, opts), []);
  assert.equal(parse('t = b @ x * k')[0].expr.left.op, '@');
  assert.match(errs('t = A @ A', opts)[0], /use a loop for other products/);
  assert.match(errs('t = b.T @ x', opts)[0], /only a matrix has a transpose/);
  assert.match(errs('t = A.shape', opts)[0], /unpack the shape/);
  assert.match(errs('r, c, d = A.shape', opts)[0], /this shape has 2 sizes/);
  assert.match(errs('r, c = b.shape', opts)[0], /use n = v.shape\[0\]/);
  assert.match(errs('t = b @ x', { ...opts, disabled: ['dot'] })[0], /disabled.*@/);
});

test('comprehensions bind private names, and iteration checks arity and inputs', () => {
  const opts = { params: PARAMS, features: [], callables: CALLABLES };
  const src = `for val in x:
    pass
for j, entry in enumerate(b):
    x[j] = entry
for u, v in zip(b, x):
    ans = u + v
x[:] = [a / d for a, d in zip(x, b) if d != 0]
t = sum(z * z for z in b if z > 0)
q = dot([b[k] for k in range(len(x))], x)
r = min((w for w in x))
s = max(b)
`;
  const analysis = check(src, opts);
  assert.deepEqual(analysis.errors, []);
  assert.deepEqual(analysis.locals.sort(), ['ans', 'entry', 'j', 'q', 'r', 's', 't', 'u', 'v', 'val'].sort());
  assert.equal(countStatements(parse(src)), 10);
  assert.match(errs('t = sum(i for i in range(len(x)))\ny = i', opts)[0], /unknown name 'i'/);
  assert.match(errs('t = [i for i in range(len(x))]', opts)[0], /comprehension cannot be kept in a variable.*x\[:\]/);
  assert.match(errs('t = norm([z for z in b])', opts)[0], /store the vector into an array first/);
  assert.match(errs('t = dot((z for z in x), b)', opts)[0], /generator inside sum, max or min/);
  assert.match(errs('t = sum(z for z in b if z)', opts)[0], /condition must be a comparison/);
  assert.match(errs('for z in A:\n    pass', opts)[0], /iterate over a vector or a vector slice/);
  assert.match(parseErr('for z in zip(b, x):\n    pass').message, /for a, b in zip\(u, v\)/);
  assert.match(parseErr('for i, z in enumerate(b, 1):\n    pass').message, /write enumerate\(v\)/);
  assert.match(parseErr('x[:] = [i + j for i in range(len(x)) for j in range(len(x))]').message, /use nested loops/);
  assert.match(errs('t = sum(z for z in b)', { ...opts, disabled: ['sum'] })[0], /sum.*disabled/);
  assert.match(errs('for j in range(len(x)):\n    pass', { ...opts, disabled: ['range'] })[0], /range.*disabled/);
  assert.match(errs('t = sum(a for a,b in zip(x,b))', { ...opts, disabled: ['zip'] })[0], /zip.*disabled/);
});

test('older scalar and routine names remain legal alongside the new built-ins', () => {
  assert.deepEqual(errs('sum = 0\nfor enumerate in b:\n    sum += enumerate\nzip = sum', { params: PARAMS }), []);
  const callables = new Map([['sum', { params: [P('x', 'vector', 'in'), P('res', 'scalar', 'out')] }]]);
  const ast = parse('t = sum(x)');
  const analysis = analyze(ast, { name: 'caller', params: PARAMS, callables });
  assert.deepEqual(analysis.errors, []);
  assert.equal(ast[0].type, 'call');
});
