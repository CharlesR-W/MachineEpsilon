// src/frames/NOTATION.md cannot drift from the engine: every fenced `js example` is run here as a small job,
// the parts tables are checked against lang.js, and every example quoted in a table appears in a run example.
// Also the loose ends of the docs task: capitalised details, the names of every gap, sizes in signatures,
// the registry's dependsOn, and opening a call's own run (run.js openCall).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fp from '../src/engine/fp.js';
import * as kit from '../src/frames/kit.js';
import { testRun, testsOf, memOf } from '../src/frames/judge.js';
import { FrameError, makeEnv, partsOf, partShape, partWords, runSheet, signatureOf, SHAPE_WORD } from '../src/frames/lang.js';
import { openCall } from '../src/frames/run.js';
import { dependsOn, jobById } from '../src/frames/jobs.js';

const { M, V, N, once, loop, repeat, until, pairs } = kit;
const PAGE = readFileSync(new URL('../src/frames/NOTATION.md', import.meta.url), 'utf8');
const EXAMPLES = [...PAGE.matchAll(/```js example\n([\s\S]*?)```/g)].map((m) => m[1]);
const NAMES = ['n', 'm', 'k', 'l', 'q'];
const make = new Function('M', 'V', 'N', 'once', 'loop', 'repeat', 'until', 'pairs', 'fp', 'src', 'return eval("({" + src + "})")');
const read = (src) => make(M, V, N, once, loop, repeat, until, pairs, fp, src);

/** Runs one example as a job of its own (and one job per tile it calls); gives memory, cycles and fault. */
function runExample(ex, no) {
  const inputs = ex.memory || {};
  let params = ex.params;
  if (!params) { // numbers, columns and matrices of memory, every one read and written; sizes named square-first
    const names = new Map(), dim = (s) => { if (!names.has(s)) names.set(s, NAMES[names.size]); return names.get(s); };
    for (const v of Object.values(inputs)) if (Array.isArray(v) && Array.isArray(v[0]) && v.length === v[0].length) dim(v.length);
    params = Object.entries(inputs).map(([name, v]) => (!Array.isArray(v) ? N(name, 'inout')
      : Array.isArray(v[0]) ? M(name, 'inout', [dim(v.length), dim(v[0].length)]) : V(name, 'inout', [dim(v.length)])));
  }
  const dims = {};
  for (const q of params) {
    const v = inputs[q.name];
    if (v === undefined || q.kind === 'num') continue;
    const sizes = q.kind === 'vec' ? [v.length] : [v.length, v[0].length];
    q.dims.forEach((d, i) => { if (/^[A-Za-z_]\w*$/.test(String(d)) && !(d in dims)) dims[d] = sizes[i]; });
  }
  Object.assign(dims, ex.dims || {});
  const program = ex.program || ex.sheet;
  const earners = Object.entries(ex.tiles || {}).map(([name, t]) => ({
    id: `tile-${name}-${no}`, chapter: 0, title: name, P: ex.P ?? 6, routine: name, params: t.params,
    routines: [{ name, params: t.params, returns: t.returns || [] }], dims: t.dims,
    reference: { [name]: t.sheet }, tests: () => [], measure: () => 0,
  }));
  const job = {
    id: `example-${no}`, chapter: 0, title: 'EXAMPLE', P: ex.P ?? 6, routine: null, params,
    routines: ex.routines, natives: ex.natives, disabled: ex.disabled, costs: ex.costs, limits: ex.limits,
    products: ex.products, loops: ex.loops, ranges: ex.ranges, nesting: ex.nesting, signs: ex.signs, funcs: ex.funcs,
    parts: ex.parts, strict: ex.strict, tests: () => [{ name: 'example', dims, inputs }], measure: () => 0, reference: program,
  };
  if (ex.routines && !Array.isArray(program)) job.routines = [{ name: 'main', params, returns: [] }, ...ex.routines];
  const run = testRun(job, program, job.tests()[0], { jobs: [...earners, job] });
  run.finish();
  const v = run.verdict(), st = run.state, mem = memOf(st);
  for (const [n, a] of Object.entries(st.arrays)) if (a.marks) mem[n] = a.d.map(([r]) => (r === null ? null : r + 1));
  for (const [n, r] of Object.entries(st.marks || {})) mem[n] = r === null ? null : r + 1;
  return { mem, cycles: run.cycles, fault: v.fault };
}

const close = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)));
function same(got, want, where) {
  if (Array.isArray(want)) {
    assert.ok(Array.isArray(got) && got.length === want.length, `${where}: ${JSON.stringify(got)} is not ${JSON.stringify(want)}`);
    want.forEach((w, i) => same(got[i], w, `${where}[${i}]`));
  } else assert.ok(close(got, want), `${where}: ${JSON.stringify(got)} is not ${JSON.stringify(want)}`);
}

test('NOTATION.md has examples, and each one runs as the page says', () => {
  assert.ok(EXAMPLES.length >= 40, `only ${EXAMPLES.length} examples`);
  EXAMPLES.forEach((src, no) => {
    const ex = read(src), first = src.split('\n').find((l) => !l.startsWith('//'));
    const r = runExample(ex, no), where = `example ${no + 1} (${first.trim()})`;
    if (ex.fault) {
      assert.ok(r.fault, `${where}: no fault`);
      assert.equal(r.fault.message, ex.fault, where);
      return;
    }
    assert.equal(r.fault, null, `${where}: ${r.fault && r.fault.message}`);
    for (const [name, want] of Object.entries(ex.gives || {})) same(r.mem[name], want, `${where}: ${name}`);
    if (ex.cycles !== undefined) assert.equal(r.cycles, ex.cycles, `${where}: cycles`);
  });
});

test('the parts tables of NOTATION.md say what lang.js has', () => {
  const tables = [...PAGE.matchAll(/<!-- parts: ([\w ]+) -->\n((?:\|.*\n)+)/g)];
  const seen = new Set();
  assert.equal(tables.length, 3);
  for (const [, modes, body] of tables) {
    const ms = modes.trim().split(' ');
    const rows = body.trim().split('\n').slice(2).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
    for (const [i, mode] of ms.entries()) {
      seen.add(mode);
      const listed = rows.filter((r) => r[i + 1] !== '—').map((r) => r[0].replace(/`/g, ''));
      assert.deepEqual(listed.slice().sort(), partsOf(mode).slice().sort(), mode);
      for (const r of rows) {
        const part = r[0].replace(/`/g, '');
        if (r[i + 1] === '—') continue;
        assert.equal(r[i + 1], `${partWords(mode, part)} (${SHAPE_WORD[partShape(null, mode, part)]})`, `${mode} ${part}`);
      }
    }
  }
  assert.deepEqual([...seen].sort(), ['both', 'cols', 'pairCols', 'pairRows', 'pairVec', 'pairs', 'rows', 'vec']);
});

test('every example a table quotes is in an example that runs', () => {
  const code = EXAMPLES.join('\n');
  const rows = PAGE.split('\n').filter((l) => l.startsWith('|') && !/^\|[-| ]+\|$/.test(l));
  let quoted = 0;
  const missing = [];
  for (const head of PAGE.split('\n').filter((l) => /^\| .*\| example \|$/.test(l))) {
    const at = rows.indexOf(head);
    for (const row of rows.slice(at + 1)) {
      if (/\| example \|$/.test(row) && row !== head) break;
      const cell = row.split('|').slice(-2, -1)[0].trim(), m = cell.match(/^`([^`]+)`/);
      if (!m) continue;
      quoted++;
      // a fault quoted in part: each piece around "..." is in a run example
      if (!m[1].split('...').every((piece) => code.includes(piece.trim()))) missing.push(m[1]);
    }
  }
  assert.deepEqual(missing, [], 'quoted in a table and run nowhere');
  assert.ok(quoted >= 40, `only ${quoted} quoted examples`);
});

// ---------- loose ends ----------

const P = 6;
const R = (x) => fp.fromValue(x, P);
const vecOf = (name, xs) => ({ name, kind: 'vec', r: xs.length, c: 1, dims: ['n'], mask: null, d: xs.map((x) => [R(x)]) });

test('a switched-off sign gives a detail that starts with a capital, and the place lowers it', () => {
  const st = { arrays: { x: vecOf('x', [1, 2]) }, scal: {}, marks: {} };
  const r = runSheet([once('x = x / 2')], st, makeEnv({ disabled: ['/'], P }));
  assert.ok(r.error instanceof FrameError);
  assert.equal(r.error.kind, 'disabled');
  assert.equal(r.error.detail, 'Division is switched off in this job');
  assert.equal(r.error.message, 'Step 1 of block 1: division is switched off in this job');
});

test('signatures say when a matrix is kept sparse or hidden, and tiles carry the sizes', () => {
  const rec = { params: [M('A', 'in', ['n', 'n'], null, { sparse: true }), M('B', 'in', ['n', 'n'], null, { hidden: true }), V('x')], returns: [] };
  const s = signatureOf(rec, 'f');
  assert.equal(s.sizes.A, 'n rows, n columns, kept sparse');
  assert.equal(s.sizes.B, 'n rows, n columns, hidden (only multiplied by columns)');
});

test('dependsOn gives a fresh copy each time, keyed by the job, not its id', () => {
  const a = dependsOn('mirrors');
  assert.ok(a.includes('mirror'), a.join(' '));
  a.length = 0;
  assert.ok(dependsOn('mirrors').includes('mirror'));
});

// ---------- opening a call's own run ----------

const SQUARE = jobById('square-up'), SQ_TEST = testsOf(SQUARE)[0];
const makeSquare = (trace) => testRun(SQUARE, SQUARE.reference, SQ_TEST, { trace });

test('openCall opens the norm call inside square-up and its run gives what the outer step stored', () => {
  const outer = makeSquare(true);
  outer.finish();
  const opened = openCall(makeSquare, 6);
  assert.ok(opened, 'nothing opened at stop 6');
  const { sheet, params, returns, ...call } = opened.call;
  assert.deepEqual(call, { name: 'norm', stop: 6, which: 0, own: false });
  assert.ok(Array.isArray(sheet) && sheet.length > 0, 'the opened call carries the blocks of norm');
  assert.deepEqual(params.map((p) => p.name), ['v', 's'], 'the parameters of norm');
  assert.deepEqual(returns, ['s'], 'the result of norm');
  opened.finish();
  assert.equal(opened.cycles, 41);
  assert.equal(opened.status, 'done');
  const r = fp.toNumber(outer.state.arrays.R.d[1][1]), got = fp.toNumber(opened.result.returns[0]);
  assert.equal(SQ_TEST.name, 'two columns');
  assert.equal(got, r, `norm gave ${got}, and the outer step stored R(2,2) = ${r}`);
  assert.equal(r, 13);
});

test('openCall gives null where there is no call to open', () => {
  assert.equal(openCall(makeSquare, 6, { which: 5 }), null);
  assert.equal(openCall(makeSquare, 0), null);
});

test('householderQR on a zero column faults on division by zero (a known gap, API.md §15)', () => {
  const job = jobById('mirrors'), t = testsOf(job)[0], inputs = structuredClone(t.inputs);
  for (const row of inputs.A) row[0] = 0;
  const run = testRun(job, job.reference, { ...t, inputs });
  run.finish();
  assert.equal(run.fault.kind, 'arithmetic');
  assert.equal(run.fault.message, 'Step 5 of the loop over the diagonal of A, at diagonal entry 1: division by zero: v.here is 0');
});
