// Parser and static-check tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, analyze, countStatements, LangError } from '../src/engine/index.js';

function parseErr(src, opts) {
  try { parse(src, opts); } catch (e) { assert.ok(e instanceof LangError, 'expected LangError, got ' + e); return e; }
  assert.fail('expected a parse error for:\n' + src);
}

test('parses the design example into an AST with line numbers', () => {
  const src = `# elimination without pivoting
for k = 1 to n-1
  for i = k+1 to n
    m = A[i,k] / A[k,k]
    for j = k to n
      A[i,j] = A[i,j] - m * A[k,j]
    b[i] -= m * b[k]
`;
  const ast = parse(src);
  assert.equal(ast.length, 1);
  const f = ast[0];
  assert.equal(f.type, 'for'); assert.equal(f.line, 2); assert.equal(f.var, 'k'); assert.equal(f.down, false);
  const inner = f.body[0];
  assert.equal(inner.line, 3);
  assert.equal(inner.body.length, 3);
  assert.equal(inner.body[0].type, 'assign');
  assert.equal(inner.body[0].expr.op, '/');
  assert.equal(inner.body[2].op, '-=');
  assert.equal(inner.body[2].line, 7);
  assert.equal(countStatements(ast), 6);
});

test('precedence, unary minus, literals, if/else if/else, swap, calls', () => {
  const ast = parse(`x = -a + b * c / d - 1e-3
if x > 0 and not y <= 2 or z == 1
  swap v[i], v[j]
else if x < 0
  solve(A, b, x)
else
  return
while i != 3
  break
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
  assert.equal(ast[2].body[0].type, 'break');
  // 1 assign + if + else-if + swap + call + return + while + break
  assert.equal(countStatements(ast), 8);
});

test('slices parse', () => {
  const ast = parse(`v[2:n] = A[i, :] + A[1:n-1, j]
solve(A[k:n, k:n], b)`);
  const t = ast[0].target;
  assert.equal(t.parts[0].type, 'range');
  assert.equal(ast[0].expr.left.parts[1].type, 'all');
  assert.equal(ast[1].args[0].parts.length, 2);
});

test('tabs and uniform indentation are accepted', () => {
  const ast = parse('  for i = 1 to 3\n\tx = i\n');
  assert.equal(ast[0].body.length, 1);
});

test('parse errors carry line, column and a readable message', () => {
  let e = parseErr('x = 1\n  y = 2');
  assert.equal(e.line, 2); assert.match(e.message, /unexpected indentation/);
  e = parseErr('for i = 1 to n\nx = 1');
  assert.equal(e.line, 1); assert.match(e.message, /indented block after this 'for'/);
  e = parseErr('y = A[i][j]');
  assert.match(e.message, /A\[i, j\]/); assert.equal(e.line, 1);
  e = parseErr('if x = 1\n  y = 2');
  assert.match(e.message, /'=='/);
  e = parseErr('if x > 1:\n  y = 2');
  assert.match(e.message, /remove the ':'/);
  e = parseErr('y = x ^ 2');
  assert.match(e.message, /no power operator/); assert.equal(e.col, 7);
  e = parseErr('elif x > 0\n  y = 1');
  assert.match(e.message, /else if/);
  e = parseErr('for i in 1 to n\n  y = 1');
  assert.match(e.message, /for i = a to b/);
  e = parseErr('for i = 1 til n\n  y = 1');
  assert.match(e.message, /expected 'to' or 'downto'/);
  e = parseErr('if a < b < c\n  y = 1');
  assert.match(e.message, /cannot be chained/);
  e = parseErr('x = 10000000000');
  assert.match(e.message, /too large/);
  e = parseErr('x = (1 + 2');
  assert.match(e.message, /close the parenthesis/);
  e = parseErr('else\n  x = 1');
  assert.match(e.message, /without a matching 'if'/);
  e = parseErr('x == 1');
  assert.match(e.message, /use '=' to assign/);
  e = parseErr('x = 1\nend');
  assert.match(e.message, /blocks end by indentation/);
  e = parseErr('for i = 1 to 3\n    x = 1\n  y = 2');
  assert.equal(e.line, 3);
  e = parseErr('x = 1 2');
  assert.equal(e.col, 7); assert.match(e.message, /unexpected '2'/);
});

const P = (name, kind, mode = 'inout', shape, type = 'real', mask) => ({ name, kind, mode, shape: shape || (kind === 'matrix' ? ['n', 'n'] : kind === 'vector' ? ['n'] : []), type, mask });
function check(src, { params = [], features = ['vector', 'acc'], disabled = [], callables = new Map() } = {}) {
  const ast = parse(src);
  return analyze(ast, { name: 'main', params, features: new Set(features), disabled: new Set(disabled), callables });
}
function errs(src, opts) { return check(src, opts).errors.map((e) => `${e.line}:${e.message}`); }

test('static checks: names, routines, argument counts', () => {
  const callables = new Map([['solve', { params: [P('A', 'matrix', 'in'), P('b', 'vector', 'in'), P('x', 'vector', 'out')] }],
    ['norm', { params: [P('v', 'vector', 'in'), P('s', 'scalar', 'out')] }]]);
  const params = [P('A', 'matrix'), P('b', 'vector'), P('x', 'vector'), P('k', 'scalar', 'in', [], 'int')];
  assert.match(errs('y = z + 1', { params })[0], /^1:unknown name 'z': it is not a parameter/);
  assert.match(errs('frobnicate(A)', { params })[0], /unknown routine 'frobnicate'/);
  assert.match(errs('solve(A, b)', { params, callables })[0], /solve takes 3 arguments \(A, b, x\), not 2/);
  assert.deepEqual(errs('solve(A, b, x)\nnorm(x, s)\ny = s', { params, callables }), []);
  assert.match(errs('norm(x, 2.0)', { params, callables })[0], /out parameter; pass a variable name/);
  assert.match(errs('norm(A, s)', { params, callables })[0], /must be a vector/);
  assert.match(errs('y = solve(A, b, x)', { params, callables })[0], /is a routine; call it on its own line/);
  assert.match(errs('y = b(1)', { params, callables })[0], /square brackets/);
  assert.match(errs('n = 3', { params })[0], /array size and cannot be changed/);
  assert.match(errs('sqrt = 3', { params })[0], /built-in function/);
  assert.match(errs('break', { params })[0], /only allowed inside a loop/);
  assert.deepEqual(errs('while k > 0\n  if k == 2\n    break\n  k = k - 1', { params }), []);
  assert.match(errs('y = A[1]', { params })[0], /index it like A\[i, j\]/);
  assert.match(errs('y = b[1, 2]', { params })[0], /index it like b\[i\]/);
  assert.match(errs('if b[1]\n  y = 1', { params })[0], /condition must be a comparison/);
  assert.match(errs('y = b[1] > 0', { params })[0], /cannot be stored/);
  assert.match(errs('y = b', { params })[0], /vector cannot be stored in a single number/);
  assert.match(errs('y = A', { params })[0], /is a matrix/);
  assert.match(errs('y = sqrt(1, 2)', { params })[0], /takes 1 argument/);
  assert.match(errs('y = foo(1)', { params })[0], /unknown function/);
  assert.match(errs('for n = 1 to 3\n  y = 1', { params })[0], /array size and cannot be a loop variable/);
});

test('static checks: vectors, slices, matrices', () => {
  const params = [P('A', 'matrix'), P('b', 'vector'), P('x', 'vector'), P('U', 'matrix', 'in')];
  const callables = new Map([['blk', { params: [P('M', 'matrix', 'inout', ['m', 'm'])] }]]);
  assert.deepEqual(errs('x[1:n] = b[1:n] + 2 * A[1, :]\ny = dot(x, b)\nx = b\nblk(A[1:2, 1:2])', { params, callables }), []);
  assert.match(errs('y = A[1:2, 1:2]', { params })[0], /sub-matrix .* can only be passed to a routine/);
  assert.match(errs('x = b * b', { params })[0], /use dot\(u, v\)/);
  assert.match(errs('x = b + 1', { params })[0], /add a vector and a number/);
  assert.match(errs('y = dot(x[1], b)', { params })[0], /dot takes two vectors/);
  assert.match(errs('swap x[1], b', { params })[0], /cannot swap a number with a vector/);
  assert.match(errs('U[1,1] = 2', { params })[0], /read-only/);
  assert.match(errs('blk(U)', { params, callables })[0], /'U' is read-only here, but blk may write/);
  assert.match(errs('A = 0', { params })[0], /whole matrix/);
});

test('feature gating and disabled built-ins', () => {
  const params = [P('b', 'vector'), P('x', 'vector')];
  const nov = { params, features: [] };
  assert.match(errs('x[1:2] = b[1:2]', nov)[0], /needs the vector unit/);
  assert.match(errs('y = dot(x, b)', nov)[0], /needs the vector unit/);
  assert.match(errs('x = b', nov)[0], /needs the vector unit/);
  assert.match(errs('y = b', nov)[0], /is an array; use one entry at a time, like b\[i\]/);
  assert.match(errs('acc = 1', nov)[0], /accumulator 'acc' is not available/);
  assert.match(errs('y = acc', nov)[0], /accumulator 'acc' is not available/);
  assert.match(errs('y = sqrt(2.0)', { params, disabled: ['sqrt'] })[0], /'sqrt' is disabled in this job/);
  assert.deepEqual(errs('acc = 1\nacc += b[1] * x[1]\ny = acc', { params }), []);
  assert.match(errs('swap acc, y\ny = 1', { params })[0], /cannot be swapped/);
});

test('compile errors that teach: the fix, with the line\'s own names', () => {
  const outS = [P('v', 'vector', 'in'), P('s', 'scalar', 'out')];
  assert.match(errs('s = v[1]\nreturn s', { params: outS })[0], /^2:return takes no value: s is an out parameter.*Remove 's' after return/);
  assert.match(errs('t = v[1]\nreturn t * 2', { params: outS })[0], /Write s = t \* 2 instead, then .return. alone/);
  assert.match(errs('return v[1]', { params: [...outS, P('r', 'scalar', 'out')] })[0], /Assign the result to an out parameter/);
  assert.equal(parse('if n > 0\n  return').length, 1);           // a bare return still compiles
  assert.deepEqual(errs('if v[1] > 0\n  return\ns = 1', { params: outS }), []);
  let e;
  e = parseErr('for i in range(n):\n  s = s + v[i]');
  assert.match(e.message, /write 'for i = 1 to n'/);
  e = parseErr('for k in range(n - 1)\n  s = 1');
  assert.match(e.message, /write 'for k = 1 to n - 1'/);
  e = parseErr('for k in range(1, n)\n  s = 1');
  assert.match(e.message, /write 'for k = a to b'/);
  e = parseErr('y = x ** 2');
  assert.match(e.message, /no power operator '\*\*'/); assert.equal(e.col, 7);
  e = parseErr('if a > 0 && b > 0\n  y = 1');
  assert.match(e.message, /write 'and'/);
  e = parseErr('let s = 0');
  assert.match(e.message, /need no declaration.*s = 0/);
  e = parseErr('i++');
  assert.match(e.message, /write i \+= 1/);
  e = parseErr('v[k + 1]++');
  assert.match(e.message, /write v\[k \+ 1\] \+= 1/);
  assert.equal(parse('done', { allowExpr: true })[0].type, 'expr');  // block-end words are names on the immediate line
  e = parseErr('break = 0');
  assert.doesNotMatch(e.message, /one assignment per line/);
  e = parseErr('if x > 0 then\n  y = 1');
  assert.match(e.message, /remove 'then'/);
  e = parseErr('for i = 1 to n step 2\n  y = 1');
  assert.match(e.message, /while loop/);
  e = parseErr('x = y = 0');
  assert.match(e.message, /one assignment per line/);
});

test('static checks suggest names and list what exists', () => {
  const params = [P('A', 'matrix'), P('v', 'vector', 'in'), P('total', 'scalar', 'out')];
  const callables = new Map([['backsolve', { params: [P('U', 'matrix', 'in'), P('b', 'vector', 'in'), P('x', 'vector', 'out')] }]]);
  assert.match(errs('totl = v[1]\ntotal = totl + tota', { params })[0], /unknown name 'tota'.*did you mean 'total'/);
  assert.match(errs('y = a[1, 1]', { params })[0], /did you mean 'A'/);
  assert.match(errs('y = len(v)', { params })[0], /there is no len\(\); the length of v is n/);
  assert.match(errs('y = pow(v[1], 2)', { params })[0], /multiply instead/);
  assert.match(errs('y = sqr(v[1])', { params })[0], /did you mean 'sqrt'/);
  assert.match(errs('backsolv(A, v, v)', { params, callables })[0], /unknown routine 'backsolv'; did you mean 'backsolve'\?. This job may call backsolve/);
  assert.match(errs('print(total)', { params })[0], /there is no print/);
  assert.match(errs('y = sqr(v[1])', { params, disabled: ['sqrt'] })[0], /^1:unknown function 'sqr'; the functions are abs,/);
  assert.match(errs('total = backsolve + 1', { params, callables })[0], /'backsolve' is a routine; call it on its own line/);
  assert.match(errs('y = totl[1]\ntotal = 1', { params })[0], /unknown array 'totl'; your routine can use only/);
});
