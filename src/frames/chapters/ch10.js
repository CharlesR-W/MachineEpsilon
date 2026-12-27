// Chapter 10: the drum. The job format is described in ../kit.js.
//
// The chapter is about the cost of moving numbers between a slow memory (the drum) and a small fast store,
// so its jobs cannot be judged by arithmetic alone. This file holds
//   jobs      the two jobs whose programs can be written in today's notation. frames-check.mjs judges their
//             numbers only; drum.solutions says what must happen once traffic is charged.
//   wanted    the four other jobs; three need loops taking several lines at a time ({ kind: 'loop', …, by: 8 }).
//             Not offered to the player yet.
//   runOnDrum, judgeOnDrum, checkDrum   a working model of the charge and of `by`, to be replaced by the
//             interpreter's own. Run: node -e "import('./src/frames/chapters/ch10.js').then(m => m.checkDrum())"
import * as fp from '../../engine/fp.js';
import { parseOrder, execOrder, loopInfo, normBlock, partRect, partShape } from '../lang.js';
import * as old from '../../jobs/ch10-drum.js';
import { makeRng } from '../../engine/ref.js';
import { M, V, N, loop, once, repeat, fromGame, gameTests } from '../kit.js';

// ============================================================================ the charge for the drum
// Layout and store are the engine's (src/engine/API.md 10.7): lines of 8 numbers, every array and every row
// of a matrix starting a new line, 32 lines in the store, least recently used out, 100 cycles per fetch.
// The rule for a step: it is worked out one entry at a time, along the rows of what it writes. For each
// entry the formula is read left to right, a product as its sum of terms, then the entry is written.
// A number (one entry, a row × a column, max) is worked out once, first, and held in a register. A product
// used as a factor of another product is worked out first, by the same rule, into a new array on the drum.
export class Drum {
  constructor({ lines = 32, words = 8, miss = 100 } = {}) { Object.assign(this, { lines, words, miss, next: 0, misses: 0, resident: new Map(), fetches: {} }); }
  /** Give an array its place on the drum: arr.at(i, j) is the line of an entry. */
  lay(arr, name = arr.name) {
    const base = this.next, w = this.words, per = Math.ceil((arr.kind === 'vec' ? arr.r : arr.c) / w);
    this.next += arr.kind === 'vec' ? per : arr.r * per;
    arr.at = arr.kind === 'vec' ? (i) => base + Math.floor(i / w) : (i, j) => base + i * per + Math.floor(j / w);
    arr.drumName = name;
    return arr;
  }
  touch(arr, i, j) {
    const id = arr.at(i, j), res = this.resident;
    if (!res.delete(id)) { this.misses++; this.fetches[arr.drumName] = (this.fetches[arr.drumName] || 0) + 1; }
    res.set(id, true);
    if (res.size > this.lines) res.delete(res.keys().next().value);
  }
  /** The lines of an array leave the store, free: it was loaded again, or was a temporary. */
  drop(arr) { for (let i = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++) this.resident.delete(arr.at(i, j)); }
}

const view = (arr, { r0, c0 }) => (i, j) => arr.at(r0 + i, c0 + j);
const NUM = { t: 'num', r: 1, c: 1, read() {} };

/** Touch what a step touches, in order, before it is executed. */
function touchStep(node, st, k, env, modes, drum) {
  const temps = [];
  const rectOf = (nd) => {
    const arr = st.arrays[nd.name], rect = partRect(arr, modes && modes[nd.name], nd.part, k);
    return nd.first ? { r0: rect.r0, r1: rect.r0 + 1, c0: rect.c0, c1: rect.c0 + 1 } : rect;
  };
  const shapeOf = (nd) => (nd.first ? 'num' : partShape(st.arrays[nd.name], modes && modes[nd.name], nd.part));
  const each = (r, c, f) => { for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) f(i, j); };
  const held = (p) => { each(p.r, p.c, p.read); return NUM; };
  /** A factor that itself contains a product is worked out first and kept. */
  function kept(p) {
    if (!p.heavy) return p;
    const tmp = drum.lay({ kind: p.t === 'blk' ? 'mat' : 'vec', r: p.t === 'row' ? p.c : p.r, c: p.t === 'blk' ? p.c : 1 }, 'temporary');
    const at = (i, j) => (p.t === 'row' ? [j, 0] : [i, j]);
    temps.push(tmp);
    each(p.r, p.c, (i, j) => { p.read(i, j); drum.touch(tmp, ...at(i, j)); });
    return { ...p, heavy: false, read: (i, j) => drum.touch(tmp, ...at(i, j)) };
  }
  function plan(nd) {
    if (nd.k === 'num') return NUM;
    if (nd.k === 'ref') {
      const arr = st.arrays[nd.name];
      if (!arr) return NUM;
      const rect = rectOf(nd), t = shapeOf(nd);
      const p = { t, r: rect.r1 - rect.r0, c: rect.c1 - rect.c0, read: (i, j) => drum.touch(arr, rect.r0 + i, rect.c0 + j) };
      return t === 'num' ? held(p) : p;
    }
    if (nd.k === 'paren' || nd.k === 'neg') return plan(nd.a);
    if (nd.k === 'tr') { const p = plan(nd.a); return { ...p, t: { num: 'num', col: 'row', row: 'col', blk: 'blk' }[p.t], r: p.c, c: p.r, read: (i, j) => p.read(j, i) }; }
    if (nd.k === 'call') {
      if (['abs', 'sign', 'sqrt'].includes(nd.fn.toLowerCase())) return plan(nd.args[0]);
      if (['max', 'argmax'].includes(nd.fn.toLowerCase())) return held(plan(nd.args[0]));
      touchCall(nd); return NUM;
    }
    let a = plan(nd.a), b = plan(nd.b);
    if (nd.op !== '*' || a.t === 'num' || b.t === 'num') {
      const big = a.t === 'num' ? b : a;
      return { ...big, heavy: a.heavy || b.heavy, read: (i, j) => { a.read(i, j); b.read(i, j); } };
    }
    a = kept(a); b = kept(b);
    const t = { 'row col': 'num', 'blk col': 'col', 'row blk': 'row' }[`${a.t} ${b.t}`] || 'blk';
    const p = { t, r: a.r, c: b.c, heavy: true, read: (i, j) => { for (let q = 0; q < a.c; q++) { a.read(i, q); b.read(q, j); } } };
    return t === 'num' ? held(p) : p;
  }
  /** A finished program works on the caller's entries where they are; a supplied one costs only its cycles. */
  function touchCall(nd) {
    const rt = env.routines[nd.fn];
    const sub = { arrays: {}, scal: {}, marks: {} };
    rt.params.filter((q) => !(q.kind === 'num' && q.role === 'out')).forEach((q, x) => {
      const a = nd.args[x];
      if (q.kind === 'num') {
        plan(a);
        const tgt = { k: 'ref', name: 'argument', part: null, pos: a.pos }, tmp = { ...st, scal: { ...st.scal } };
        execOrder({ k: 'set', op: '=', target: tgt, targets: [tgt], expr: a, pos: a.pos }, tmp, k, env, modes);
        sub.scal[q.name] = tmp.scal.argument;
        return;
      }
      const arr = st.arrays[a.name], rect = rectOf(a), flip = shapeOf(a) === 'row';
      const R = flip ? rect.c1 - rect.c0 : rect.r1 - rect.r0, C = flip ? 1 : rect.c1 - rect.c0;
      const from = (i, j) => (flip ? [rect.r0, rect.c0 + i] : [rect.r0 + i, rect.c0 + j]);
      sub.arrays[q.name] = {
        name: q.name, kind: q.kind, r: R, c: C, dims: q.dims, mask: q.mask || null, drumName: arr.drumName,
        d: Array.from({ length: R }, (_, i) => Array.from({ length: C }, (_, j) => { const [y, z] = from(i, j); return arr.d[y][z]; })),
        at: (i, j) => arr.at(...from(i, j)),
      };
    });
    if (rt.sheet) runOnDrum(rt.sheet, sub, { ...env, routines: { ...env.routines, ...(rt.job?.natives || {}) } }, drum);
  }
  const write = (t, rd = null) => {
    const arr = st.arrays[t.name];
    if (!arr) { if (rd) held(rd); return; }
    const { r0, r1, c0, c1 } = rectOf(t);
    each(r1 - r0, c1 - c0, (i, j) => { if (rd) rd.read(i, j); drum.touch(arr, r0 + i, c0 + j); });
  };
  if (node.k === 'stop') { plan(node.a); plan(node.b); }
  else if (node.k === 'set') {
    const p = plan(node.expr);
    if (node.targets.length > 1) node.targets.forEach((t) => write(t));
    else if (node.op === '=' || !st.arrays[node.target.name]) write(node.target, p);
    else { const { r0, c0 } = rectOf(node.target), arr = st.arrays[node.target.name]; write(node.target, { ...p, read: (i, j) => { drum.touch(arr, r0 + i, c0 + j); p.read(i, j); } }); }
  } else if (/^(swap|rotate)(rows|cols)$/i.test(node.call.fn)) {
    const byRow = /rows$/i.test(node.call.fn), names = node.call.args.map((a) => a.name);
    const at = (x) => (x === 'here' ? k : x === 'next' ? k + 1 : st.marks[x]);
    const arrs = names.filter((x) => st.arrays[x]), [l1, l2] = names.filter((x) => !st.arrays[x]).slice(0, 2).map(at);
    if (l1 !== l2) for (const x of arrs) { const a = st.arrays[x]; for (let j = 0; j < (byRow ? a.c : a.r); j++) for (const l of [l1, l2]) drum.touch(a, byRow ? l : j, byRow ? j : l); }
  } else touchCall(node.call);
  temps.forEach((t) => drum.drop(t));
}

// ---------- loops that take several lines at a time ----------
// `by: 8` visits positions 0, 8, 16, …; `here` is the next 8 rows (columns, diagonal entries), or those that
// are left at the end, and above, below, left and right are what lies before and after the whole band. Every
// part of a matrix is then a block, every part of a column a column.
function bandRect(arr, mode, part, k, w) {
  const rect = part === 'leftDown' ? { r0: k, r1: arr.r, c0: 0, c1: k } : partRect(arr, mode, part, k);
  const lo = (x) => (x === k + 1 ? k + w : x), hi = (x) => (x === k + 1 ? k + w : x);
  if (mode !== 'cols') { rect.r0 = lo(rect.r0); rect.r1 = hi(rect.r1); }
  if ((mode === 'cols' || mode === 'both') && part !== 'leftDown') { rect.c0 = lo(rect.c0); rect.c1 = hi(rect.c1); }
  return rect;
}
/** One step of a band: every part it names becomes an array of its own, on the same lines of the drum. */
function bandStep(text, st, info, k, w, env, drum) {
  // leftDown (the columns left of here, from here down) is not a part of the interpreter yet
  const node = parseOrder(text.replaceAll('.leftDown', '__leftDown')), arrays = { ...st.arrays }, back = [];
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.k === 'ref' && n.name.endsWith('__leftDown')) { n.name = n.name.replace('__leftDown', ''); n.part = 'leftDown'; }
    if (n.k === 'ref' && n.part) {
      const arr = st.arrays[n.name], rect = bandRect(arr, info.modes[n.name], n.part, k, w), key = `${n.name}.${n.part}`;
      if (!arrays[key]) {
        const was = arr.d.slice(rect.r0, rect.r1).map((row) => row.slice(rect.c0, rect.c1)), d = was.map((row) => row.slice());
        arrays[key] = { name: key, kind: arr.kind, r: rect.r1 - rect.r0, c: rect.c1 - rect.c0, dims: arr.dims, mask: null, d, at: view(arr, rect), drumName: arr.drumName };
        back.push(() => d.forEach((row, i) => row.forEach((x, j) => { if (x !== was[i][j]) arr.d[rect.r0 + i][rect.c0 + j] = x; })));
      }
      n.name = key; n.part = null;
      return;
    }
    Object.values(n).forEach(walk);
  })(node);
  const sub = { arrays, scal: st.scal, marks: st.marks };
  touchStep(node, sub, null, env, null, drum);
  const { cost } = execOrder(node, sub, null, env, null);
  back.forEach((f) => f());
  return cost;
}
/** runSheet with the drum's charge and `by`. Returns { cost, error }; cost includes the fetches. */
export function runOnDrum(sheet, st, env, drum) {
  for (const a of Object.values(st.arrays)) if (!a.at) drum.lay(a);
  const before = drum.misses;
  let cost = 0;
  try {
    for (const raw of sheet) {
      const blk = normBlock(raw, st.arrays), info = blk.kind === 'loop' ? loopInfo(blk, st.arrays) : null;
      const by = blk.by || 1;
      const ks = info ? info.ks.filter((k) => k % by === 0) : Array.from({ length: blk.times ?? 1 }, () => null);
      if (blk.by) { for (const k of ks) for (const text of blk.orders) cost += bandStep(text, st, info, k, Math.min(by, info.N - k), env, drum); continue; }
      passes: for (const k of ks) for (const text of blk.orders) {
        const node = parseOrder(text);
        touchStep(node, st, k, env, info && info.modes, drum);
        const res = execOrder(node, st, k, env, info && info.modes);
        cost += res.cost;
        if (res.stop) break passes;
      }
    }
  } catch (error) { return { cost: cost + drum.miss * (drum.misses - before), error }; }
  return { cost: cost + drum.miss * (drum.misses - before), error: null };
}

/** Judge a program with the drum charged: a test passes if its numbers do and its cycles are within the allowance. */
export async function judgeOnDrum(job, sheet) {
  const { loadDeck, routinesFor } = await import('../jobs.js');
  const env = { P: job.P, routines: routinesFor(job) };
  return (job.drum.tests ?? job.tests)().map((test) => {
    const drum = new Drum(), allowance = job.drum.allowance(test.dims);
    let cost, error, value;
    if (job.drum.drive) ({ cost, error, value } = job.drum.drive(test, (st) => runOnDrum(sheet, st, env, drum), drum));
    else {
      const st = loadDeck(job, test);
      ({ cost, error } = runOnDrum(sheet, st, env, drum));
      value = error ? Infinity : job.measure(test, st);
    }
    const right = !error && value <= job.tol;
    return { name: test.name, ok: right && cost <= allowance, right, error, value: value / job.tol, cost, allowance, fetches: drum.fetches };
  });
}
/** Judge every program under drum.solutions and print one line each. */
export async function checkDrum(names = null) {
  let bad = 0;
  for (const job of [...jobs, ...wanted]) {
    if (names && !names.includes(job.id)) continue;
    console.log(job.title);
    for (const [name, { sheet, expect, failsOn, why }] of Object.entries(job.drum.solutions)) {
      const tests = await judgeOnDrum(job, sheet), ok = tests.every((t) => t.ok), on = tests.find((t) => t.name === failsOn);
      const matches = ok === (expect === 'pass') && (!failsOn || (!on.ok && on.right === (why === 'traffic')));
      if (!matches) bad++;
      const tight = tests.reduce((a, b) => (b.cost / b.allowance > a.cost / a.allowance ? b : a));
      const error = Math.max(...tests.map((t) => t.value));
      console.log(`  ${matches ? 'ok  ' : 'FAIL'} ${name}: ${ok ? 'passes' : 'fails'} ${tests.filter((t) => t.ok).length}/${tests.length} · time ${tests.reduce((s, t) => s + t.cost, 0)} · error ${error.toPrecision(3)} · most of its allowance: ${(100 * tight.cost / tight.allowance).toFixed(0)}% on "${tight.name}" (${tight.cost} of ${tight.allowance}; fetches ${JSON.stringify(tight.fetches)})${tests.find((t) => t.error) ? ` · fault: ${tests.find((t) => t.error).error.message}` : ''}`);
    }
  }
  console.log(bad ? `${bad} programs did not do as expected` : 'all as expected');
  return bad;
}

const by = (size, block) => ({ ...block, by: size });
const lines = (rows, cols) => rows * Math.ceil(cols / 8);
const traffic = (failsOn) => ({ expect: 'fail', failsOn, why: 'traffic' });
const numbers = (failsOn) => ({ expect: 'fail', failsOn, why: 'numbers' });

// ============================================================================ 10.1 ROWS OR COLUMNS
// The old job totals the columns, which in Frames has one obvious program (c += A.here'). Weighted totals,
// y = Aᵀ·x, keep the wrong way open: it is the one-step program y = A' * x.
const weighted = fromGame(old.rowsOrColumns, 0.002);
const rowsOrColumns = {
  ...weighted, routine: 'timesT',
  params: [M('A', 'in', ['m', 'n']), V('x', 'in', ['m']), V('y', 'out', ['n'])],
  task: 'Put Aᵀ·x in y: row i of A counts x_i times.',
  does: 'Puts Aᵀ·x in y, reading A along its rows.',
  loops: ['rows', 'cols', 'once'], signs: ['+='],
  tests: () => {
    const rng = makeRng('frames-timesT');
    return gameTests(old.rowsOrColumns)().map(({ name, dims, inputs: { A, c } }) => ({
      name: name === 'old numbers in c' ? 'old numbers in y' : name, dims,
      inputs: { A, x: A.map(() => Math.round(rng.uniform(0.5, 3) * 10) / 10), ...(c ? { y: c } : {}) },
    }));
  },
  measure: (test, st) => weighted.measure(
    { ...test, inputs: { A: test.inputs.A.map((row, i) => row.map((a) => a * test.inputs.x[i])) } },
    { ...st, arrays: { c: st.arrays.y } }),
  reference: [once('y = 0'), loop('A', 'rows', ["y += A.here' * x.here"])],
  solutions: { 'adds into y without clearing it': { sheet: [loop('A', 'rows', ["y += A.here' * x.here"])], expect: 'fail', failsOn: 'old numbers in y' } },
  drum: {
    allowance: ({ m, n }) => 2 * m * n + 150 * (lines(m, n) + lines(1, n) + lines(1, m)) + 1000,
    solutions: {
      intended: { sheet: [once('y = 0'), loop('A', 'rows', ["y += A.here' * x.here"])], expect: 'pass' },
      naive: { sheet: [once("y = A' * x")], ...traffic('long ledger') },
      'one column at a time': { sheet: [loop('A', 'cols', ["y.here = A.here' * x"])], ...traffic('long ledger') },
    },
  },
};

// ============================================================================ 10.6 CHANNEL BY CHANNEL
// The game calls the program once for every channel, with the columns returned so far. Today's judge runs a
// program once, so each test here is one of those calls, with earlier columns that are right to 4 digits.
// drum.drive is the game's own driver.
const TOL6 = 0.01;
function columnsSoFar(A, j) { // Gram–Schmidt twice in float64, rounded to 4 digits; the first j columns
  const Q = A.map(() => []);
  for (let c = 0; c < j; c++) {
    const v = A.map((row) => row[c]);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < c; i++) {
      const d = v.reduce((s, x, r) => s + x * Q[r][i], 0);
      v.forEach((x, r) => { v[r] = x - d * Q[r][i]; });
    }
    const len = Math.hypot(...v);
    v.forEach((x, r) => Q[r].push(x / len));
  }
  return Q.map((row) => row.map((x) => Number(x.toPrecision(4))));
}
const numbersOf = (arr) => arr.d.map((row) => fp.toNumber(row[0]));
const channel = {
  ...fromGame(old.channelByChannel, TOL6), routine: 'orthogonalize',
  params: [M('Q', 'in', ['n', 'j']), V('v', 'inout'), V('c', 'out', ['j']), N('s', 'out'), V('h', 'scratch', ['j'])],
  task: 'The columns of Q are perpendicular and of length one. Make v perpendicular to all of them and of length one, and keep in c and s what you took off: the old v is Q·c + s·v.',
  does: 'Makes v perpendicular to the columns of Q and of length one; the old v is Q·c + s·v.',
  loops: ['rows', 'cols', 'repeat', 'once'], signs: ['+=', '-=', '/='], funcs: ['sqrt'], tiles: ['timesT', 'norm'],
  // wide is switched off (the game had no acc here): one pass with v - Q·(Qᵀ·v) inside wide passes (wideOnce),
  // and the lesson is that a second pass brings back what one pass loses.
  disabled: ['wide'],
  maxCost: undefined,
  tests: () => gameTests(old.channelByChannel)().map(({ name, A }) => {
    const n = A.length, j = A[0].length - 1;
    return { name, dims: { n, j }, inputs: { Q: columnsSoFar(A, j), v: A.map((row) => row[j]), c: new Array(j).fill(99) }, A };
  }),
  measure(test, st) {
    const { Q, v } = test.inputs, j = test.dims.j, u = numbersOf(st.arrays.v), c = numbersOf(st.arrays.c), s = fp.toNumber(st.scal.s);
    const dot = (a, b) => a.reduce((t, x, i) => t + x * b[i], 0);
    let worst = Math.abs(dot(u, u) - 1), off = 0;
    for (let i = 0; i < j; i++) worst = Math.max(worst, Math.abs(dot(u, Q.map((row) => row[i]))));
    v.forEach((x, r) => { off = Math.max(off, Math.abs(x - s * u[r] - Q[r].reduce((t, q, i) => t + q * c[i], 0))); });
    return Math.max(worst, off / Math.max(...test.A.flat().map(Math.abs)));
  },
};
const FIN = ['s = norm(v)', 'v /= s'];
const byRows = [once('c = 0'), repeat(2, 'timesT(Q, v, h)', 'v -= Q * h', 'c += h'), once(...FIN)];
channel.reference = byRows;
channel.solutions = {
  naive: { sheet: [loop('Q', 'cols', ["c.here = Q.here' * v", 'v -= Q.here * c.here']), once(...FIN)], expect: 'fail', failsOn: 'nearly parallel' },
  'all columns at once, once': { sheet: [once("c = Q' * v", 'v -= Q * c', ...FIN)], expect: 'fail', failsOn: 'nearly parallel' },
  // passes with wide on; switched off, it faults on the first test
  wideOnce: { sheet: [once("c = Q' * v", "v = wide(v - Q * (Q' * v))", ...FIN)], expect: 'fail', failsOn: 'two columns' },
};
channel.drum = {
  allowance: ({ n, k }) => 54 * n * k * k + 300 * n * k + 1000,
  tests: gameTests(old.channelByChannel),
  drive(test, call, drum) {
    const { n, k } = test.dims, A = test.A.map((row) => row.slice());
    const Q = A.map(() => new Array(k).fill(0)), R = Array.from({ length: k }, () => new Array(k).fill(0));
    const real = (x) => fp.fromValue(x, channel.P), col = (list) => list.map((x) => [real(x)]);
    const place = Object.fromEntries([['Q', 'mat', n, k], ['v', 'vec', n, 1], ['c', 'vec', k, 1], ['h', 'vec', k, 1]].map(([name, kind, r, c]) => [name, drum.lay({ name, kind, r, c })]));
    let cost = 0, worst = 0;
    for (let j = 0; j < k; j++) {
      drum.drop(place.Q); drum.drop(place.v);
      const v = col(A.map((row) => row[j]));
      v.forEach(([x], r) => { A[r][j] = fp.toNumber(x); });
      const arr = (name, r, c, dims, d) => ({ ...place[name], name, r, c, dims, mask: null, d });
      const st = { scal: {}, marks: {}, arrays: {
        Q: arr('Q', n, j, ['n', 'j'], Q.map((row) => row.slice(0, j).map(real))), v: arr('v', n, 1, ['n'], v),
        c: arr('c', j, 1, ['j'], col(new Array(j).fill(99))), h: arr('h', j, 1, ['j'], col(new Array(j).fill(0))),
      } };
      const run = call(st);
      cost += run.cost;
      if (run.error) return { cost, error: run.error, value: Infinity };
      numbersOf(st.arrays.v).forEach((x, r) => { Q[r][j] = x; });
      [...numbersOf(st.arrays.c), fp.toNumber(st.scal.s)].forEach((x, i) => { R[i][j] = x; });
      worst = Math.max(worst, old.prefixError(A, Q, R, j + 1).error);
    }
    return { cost, error: null, value: worst };
  },
  solutions: {
    intended: { sheet: byRows, expect: 'pass' },
    naive: { ...channel.solutions.naive, ...numbers('nearly parallel') },
    'one column at a time, twice': { sheet: [once('c = 0'), ...[1, 2].map(() => loop('Q', 'cols', ["h.here = Q.here' * v", 'v -= Q.here * h.here', 'c.here += h.here'])), once(...FIN)], ...traffic('well apart') },
    'all columns at once, once': { sheet: [once('timesT(Q, v, c)', 'v -= Q * c', ...FIN)], ...numbers('nearly parallel') },
    "all at once, twice, with Q' * v": { sheet: [once('c = 0'), repeat(2, "h = Q' * v", 'v -= Q * h', 'c += h'), once(...FIN)], ...traffic('well apart') },
  },
};

export const jobs = [rowsOrColumns, channel];

// ============================================================================ jobs that need `by`

// 10.2 TRANSPOSE
const transpose = {
  ...fromGame(old.turnTheTable, 1), routine: 'transpose',
  params: [M('A', 'in', ['m', 'n']), M('B', 'out', ['n', 'm'])],
  task: 'Put Aᵀ in B.', does: 'Puts Aᵀ in B, eight rows of A at a time.',
  loops: ['rows', 'cols', 'once'],
  reference: [by(8, loop('A', 'rows', ["B.here = A.here'"]))],
};
transpose.drum = {
  allowance: ({ m, n }) => 160 * (lines(m, n) + lines(n, m)) + 1000,
  solutions: {
    intended: { sheet: transpose.reference, expect: 'pass' },
    naive: { sheet: [once("B = A'")], ...traffic('square, 64') },
    'one row at a time': { sheet: [loop('A', 'rows', ["B.here = A.here'"])], ...traffic('square, 64') },
    'one column at a time': { sheet: [loop('A', 'cols', ["B.here = A.here'"])], ...traffic('square, 64') },
    '8 columns of A at a time': { sheet: [by(8, loop('A', 'cols', ["B.here = A.here'"]))], ...traffic('square, 64') },
    '2 rows at a time': { sheet: [by(2, loop('A', 'rows', ["B.here = A.here'"]))], ...traffic('square, 64') },
    '32 rows at a time': { sheet: [by(32, loop('A', 'rows', ["B.here = A.here'"]))], ...traffic('square, 64') },
    '4 rows at a time': { sheet: [by(4, loop('A', 'rows', ["B.here = A.here'"]))], expect: 'pass' },
    '16 rows at a time': { sheet: [by(16, loop('A', 'rows', ["B.here = A.here'"]))], expect: 'pass' },
  },
};

// 10.3 EIGHT FORECASTS: judged only to show that one step does it. Merged into MATRIX PRODUCT.
const eightForecasts = {
  ...fromGame(old.eightForecasts, 0.02), routine: null,
  params: [M('A'), M('X', 'in', ['n', 'k']), M('Y', 'out', ['n', 'k'])],
  task: 'Put A·X in Y.', does: '', reference: [once('Y = A * X')],
  drum: {
    allowance: ({ n, k }) => 2 * n * n * k + 200 * (lines(n, n) + 2 * lines(n, k)) + 1000,
    solutions: {
      'one step': { sheet: [once('Y = A * X')], expect: 'pass' },
      'one column of X at a time': { sheet: [loop('X', 'cols', ['Y.here = A * X.here'])], ...traffic('full size, 24') },
      'one row of A at a time': { sheet: [loop('A', 'rows', ['Y.here = A.here * X'])], expect: 'pass' },
    },
  },
};

// 10.4 MATRIX PRODUCT
const product = {
  ...fromGame(old.productOfTables, 0.02), routine: 'product',
  // Each side has its own name although all are equal here: with ['n', 'n'] for all three, a loop over the
  // columns of B would cut A and C along their diagonals.
  params: [M('A', 'in', ['m', 'k']), M('B', 'in', ['k', 'n']), M('C', 'out', ['m', 'n'])],
  tests: () => gameTests(old.productOfTables)().map((t) => ({ ...t, dims: { n: t.dims.n, m: t.dims.n, k: t.dims.n } })),
  task: 'Put A·B in C.', does: 'Puts A·B in C, eight columns of B at a time.',
  loops: ['rows', 'cols', 'once'],
  reference: [by(8, loop('B', 'cols', ['C.here = A * B.here']))],
};
product.drum = {
  allowance: ({ n }) => 2 * n ** 3 + 350 * 3 * lines(n, n) + 1000,
  solutions: {
    intended: { sheet: product.reference, expect: 'pass' },
    naive: { sheet: [once('C = A * B')], ...traffic('full size, 24') },
    'one row of A at a time': { sheet: [loop('A', 'rows', ['C.here = A.here * B'])], ...traffic('full size, 24') },
    'one column of B at a time': { sheet: [loop('B', 'cols', ['C.here = A * B.here'])], ...traffic('full size, 24') },
    'a column of A times a row of B, one at a time': { sheet: [once('C = 0'), loop('A', 'cols', ['C += A.here * B.here'])], ...traffic('full size, 24') },
    '8 columns of A times 8 rows of B at a time': { sheet: [once('C = 0'), by(8, loop('A', 'cols', ['C += A.here * B.here']))], expect: 'pass' },
    '8 rows of A at a time': { sheet: [by(8, loop('A', 'rows', ['C.here = A.here * B']))], ...traffic('full size, 24') },
    '2 columns of B at a time': { sheet: [by(2, loop('B', 'cols', ['C.here = A * B.here']))], ...traffic('full size, 24') },
    '16 columns of B at a time': { sheet: [by(16, loop('B', 'cols', ['C.here = A * B.here']))], ...traffic('full size, 24') },
    '4 columns of B at a time': { sheet: [by(4, loop('B', 'cols', ['C.here = A * B.here']))], expect: 'pass' },
  },
};

// 10.5 THE FRAME
const oneStepLU = (A, also) => loop(A, 'diag', [`r = argmax(abs(${A}.hereDown))`, `swaprows(${[A, ...also].join(', ')}, here, r)`, `${A}.below /= ${A}.here`, `${A}.belowRight -= ${A}.below * ${A}.right`]);
const frame = {
  ...fromGame(old.theFrame, 0.02), routine: 'blockLU',
  params: [M('A', 'inout'), V('p', 'inout')],
  task: 'Factor A into L·U in place, exchanging rows of A and p together. p starts as 0, 1, 2, …',
  does: 'Factors A into L·U with row exchanges, eight columns at a time.',
  loops: ['diag', 'once'], signs: ['-=', '/='], funcs: ['abs', 'argmax', 'swaprows'],
  // p holds row numbers, which no formula can make, so it arrives as 0, 1, 2, …
  tests: () => gameTests(old.theFrame)().map((t) => ({ ...t, inputs: { ...t.inputs, p: t.inputs.A.map((_, i) => i) } })),
  tiles: [],
  natives: {
    // Stand-in for a tile earned earlier: the player's own LU with row exchanges, on a tall block P. The
    // rows of the blocks to its left and right, and of p, are exchanged with those of P.
    lu: { params: [M('P', 'inout', ['m', 'b']), M('left', 'inout', ['m', 'l']), M('right', 'inout', ['m', 'r']), V('p', 'inout', ['m'])],
      does: 'Factors a tall block with row exchanges.', sheet: [oneStepLU('P', ['left', 'right', 'p'])] },
    // LOWER with a block in place of b and x. Its one step is the same.
    lowersolve: { params: [M('L', 'in', ['b', 'b']), M('X', 'inout', ['b', 'r'])], does: 'Solves L·X = B for a block, in place.', sheet: [loop('L', 'diag', ['X.here -= L.left * X.above'])] },
  },
};
const blockLU = (b) => [by(b, loop('A', 'diag', [
  'lu(A.hereDown, A.leftDown, A.rightDown, p.hereDown)',
  'lowersolve(A.here, A.right)',
  'A.belowRight -= A.below * A.right',
]))];
frame.reference = blockLU(8);
frame.drum = {
  allowance: ({ n }) => n ** 3 + 700 * (lines(n, n) + lines(1, n)) + 1000,
  solutions: {
    intended: { sheet: blockLU(8), expect: 'pass' },
    naive: { sheet: [oneStepLU('A', ['p'])], ...traffic('full size, 32') },
    'no row exchanges': { sheet: [loop('A', 'diag', ['A.below /= A.here', 'A.belowRight -= A.below * A.right'])], ...numbers('tiny corner') },
    '4 columns at a time': { sheet: blockLU(4), expect: 'pass' },
    '2 columns at a time': { sheet: blockLU(2), ...traffic('full size, 32') },
    '16 columns at a time': { sheet: blockLU(16), ...traffic('full size, 32') },
  },
};

export const wanted = [transpose, eightForecasts, product, frame];
