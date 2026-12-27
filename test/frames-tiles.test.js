// The tiles registry (src/frames/tiles.js): which job earns which tile, what a job may call (transitively,
// player's programs before supplied ones, operators from the running job), the dependency graph and its
// cycles, and the palette (offeredOf, checkOffered).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, routinesFor } from '../src/frames/jobs.js';
import { registry, tilesFor, graph, order, offeredOf, checkOffered, tilesEarned } from '../src/frames/tiles.js';
import { M, V, N, loop, once, repeat } from '../src/frames/kit.js';
import * as fp from '../src/engine/fp.js';

const byId = (id) => JOBS.find((j) => j.id === id);

// ---------- small made-up jobs ----------
const native = (does) => ({ params: [V('x'), V('y', 'out')], does, native: () => 1 });
/** A job earning `routine` whose reference runs the given steps once. */
const job = (id, routine, steps, extra = {}) => ({
  id, routine, params: [V('x'), V('y', 'out')], does: `does ${id}`, loops: ['once'], reference: [once(...steps)], ...extra,
});

// ---------- the real list of jobs, as routinesFor gives them ----------
test('every job offers the same callable names, in the same order, as routinesFor', () => {
  for (const j of JOBS) {
    const today = routinesFor(j), now = tilesFor(j, {}, JOBS).routines;
    assert.deepEqual(Object.keys(now), Object.keys(today), j.id);
    for (const [name, r] of Object.entries(today)) {
      assert.equal(now[name].params, r.params, `${j.id} ${name} params`);
      assert.equal(now[name].sheet, r.sheet, `${j.id} ${name} sheet`);
      assert.equal(!!now[name].mine, !!r.mine, `${j.id} ${name} mine`);
      assert.equal(!!now[name].supplied, !!r.supplied, `${j.id} ${name} supplied`);
      assert.equal(now[name].name, name);
    }
  }
});

test('records have the shape the executor reads', () => {
  const { routines, operators } = tilesFor(byId('refine'), {}, JOBS);
  const solve = routines.solve;
  assert.equal(solve.job, byId('small-pivot'));
  assert.equal(solve.does, byId('small-pivot').does);
  assert.deepEqual(solve.returns, []);
  assert.deepEqual(Object.keys(solve.program), ['solve']);
  assert.equal(solve.operator, false);
  // residual is RESIDUE's tile; FAST's own shifted is a supplied program
  assert.equal(routines.residual.job, byId('residue'));
  assert.equal(routines.residual.supplied, false);
  const { shifted } = tilesFor(byId('fast'), {}, JOBS).routines;
  assert.equal(shifted.supplied, true);
  assert.equal(typeof shifted.native, 'function');
  assert.equal(shifted.job, byId('fast'));
  assert.deepEqual(operators, {}, 'nothing here is an operator');
  assert.deepEqual(tilesFor(byId('mirrors'), {}, JOBS).routines.mirror.returns, ['alpha', 'beta']);
});

test('inside a tile, what its own job offers is callable (refine → solve → backsolve)', () => {
  const { routines } = tilesFor(byId('mirrors'), {}, JOBS);
  const inSolve = routines.refine.inner().solve.inner();
  assert.ok(inSolve.backsolve, 'backsolve is callable inside solve');
  assert.ok(!inSolve.solve && !inSolve.refine, 'nothing from after small-pivot');
  assert.ok(routines.refine.inner().residual, "refine's residual tile is callable inside it");
  assert.equal(routines.refine.inner(), routines.refine.inner(), 'inner() is memoised');
});

test('a job that is not in the list comes after all of them', () => {
  const fixture = job('proof', null, ['y = x']);
  const names = Object.keys(tilesFor(fixture, {}, JOBS).routines);
  assert.deepEqual(names, JOBS.flatMap(tilesEarned)); // STANDING ORDER earns two: lufactor, lusolve
});

// ---------- player's programs ----------
test("the player's accepted program replaces the supplied one, also inside other tiles", () => {
  const mineBack = [loop('U', 'diag', ['x.here = (b.here - U.right * x.below) / U.here'], 'back')];
  const saved = { triangle: { accepted: mineBack } };
  const { routines } = tilesFor(byId('mirrors'), saved, JOBS);
  assert.equal(routines.backsolve.sheet, mineBack);
  assert.equal(routines.backsolve.mine, true);
  assert.equal(routines.solve.mine, false);
  assert.equal(routines.solve.sheet, byId('small-pivot').reference);
  assert.equal(routines.solve.inner().backsolve.sheet, mineBack, 'solve calls the player backsolve');
  assert.equal(routines.refine.inner().solve.inner().backsolve.sheet, mineBack, 'and so does refine, through solve');
  assert.equal(routinesFor(byId('mirrors'), saved).backsolve.sheet, mineBack, 'as routinesFor does');
});

test('an accepted program may be a map of routines', () => {
  const helper = [once('y = x')];
  const main = [once('helper(x, y)')];
  const saved = { 'small-pivot': { accepted: { solve: main, helper } } };
  const solve = tilesFor(byId('refine'), saved, JOBS).routines.solve;
  assert.equal(solve.sheet, main);
  assert.equal(solve.program.helper, helper);
  assert.equal(solve.mine, true);
  // A map without the tile's routine is not the tile: the supplied program stays.
  const odd = tilesFor(byId('refine'), { 'small-pivot': { accepted: { helper } } }, JOBS).routines.solve;
  assert.equal(odd.mine, false);
});

test('a job with routines earns the routine named by job.routine, with its own parameters', () => {
  const span = {
    id: 'span', routine: 'arnoldi', params: [V('b'), M('Q', 'out', ['n', 'k']), N('m', 'out')],
    routines: [{ name: 'arnoldi', params: [V('b'), M('Q', 'out', ['n', 'k'])], returns: ['m'] }],
    reference: { arnoldi: [once('Q = 0')] },
  };
  const flow = job('flow', null, ['m = arnoldi(x, Q)']);
  const r = tilesFor(flow, {}, [span, flow]).routines.arnoldi;
  assert.deepEqual(r.params.map((p) => p.name), ['b', 'Q']);
  assert.deepEqual(r.returns, ['m']);
  assert.equal(r.sheet, span.reference.arnoldi);
  const odd = { ...span, routines: [{ name: 'other', params: [] }] };
  assert.deepEqual(registry([odd]).problems, [{ id: 'span', message: 'it earns the tile arnoldi, and none of its routines has that name' }]);
  assert.throws(() => tilesFor(odd, {}, [odd]), /^Error: span: it earns the tile arnoldi, and none of its routines/);
});

// ---------- operators ----------
test("operators come from the running job; other supplied programs stay with their tile's job", () => {
  const apply = (does) => ({ ...native(does), operator: true });
  const span = job('span', 'arnoldi', ['apply(x, y)', 'clean(x, y)'], { natives: { apply: apply('sealed'), clean: native('clean') } });
  const flow = job('flow', null, ['arnoldi(x, y)'], { natives: { apply: apply('plate') } });
  const jobs = [span, flow];
  const { routines, operators } = tilesFor(flow, {}, jobs);
  assert.deepEqual(Object.keys(operators), ['apply']);
  assert.equal(operators.apply.does, 'plate');
  assert.equal(operators.apply, routines.apply, 'the running job may call its operator itself');
  const inside = routines.arnoldi.inner();
  assert.equal(inside.apply.operator, true, 'inside arnoldi, apply is marked: the executor takes it from operators');
  assert.equal(inside.clean.operator, false);
  assert.equal(inside.clean.job, span);
  assert.deepEqual(tilesFor(job('plain', null, ['y = x']), {}, jobs).operators, {}, 'a job that supplies no operator');
});

// ---------- registry and authoring errors ----------
test('tile names are unique: a second earner of a name is set aside, and the first earns it', () => {
  const a1 = job('a1', 'fa', ['y = x']), a2 = job('a2', 'fa', ['y = 2 * x']);
  const early = job('early', null, ['fa(x, y)'], { tiles: ['fa'] });
  const late = job('late', null, ['fa(x, y)']);
  const jobs = [early, a1, a2, late];
  const reg = registry(jobs);
  assert.deepEqual(reg.problems, [{ id: 'a2', message: 'it earns the tile fa, which a1 already earns: tile names must be unique' }]);
  assert.equal(tilesFor(late, {}, jobs).routines.fa.job, a1);
  assert.equal(tilesFor(early, {}, jobs).routines.fa.job, a1, 'offered by a later job: the tiles list may name it');
  assert.equal(reg.earnerOf('fa', late), a1);
  assert.deepEqual(reg.earners.fa, [a1, a2]);
  assert.throws(() => tilesFor(a2, {}, jobs), { message: 'a2: it earns the tile fa, which a1 already earns: tile names must be unique' });
  assert.throws(() => order(a2, jobs), /^Error: a2: it earns the tile fa/);
  assert.throws(() => offeredOf(a2, jobs), /^Error: a2: /);
});

test("a job's own supplied program shadows a tile of the same name inside that job, and nowhere else", () => {
  const a = job('a', 'fa', ['y = x']);
  const own = native('stand-in');
  const b = job('b', 'fb', ['fa(x, y)'], { natives: { fa: own } });
  const c = job('c', null, ['fa(x, y)', 'fb(x, y)']);
  const jobs = [a, b, c];
  assert.deepEqual(registry(jobs).problems, []);
  const inB = tilesFor(b, {}, jobs).routines;
  assert.equal(inB.fa.supplied, true);
  assert.equal(inB.fa.does, 'stand-in');
  assert.deepEqual(graph(jobs).b.calls, [], 'a call to the supplied program is no edge');
  const inC = tilesFor(c, {}, jobs).routines;
  assert.equal(inC.fa.job, a, 'in another job the name is the tile');
  assert.equal(inC.fb.inner().fa.supplied, true, "inside b's tile, b's own fa");
  assert.deepEqual(order(c, jobs), [{ name: 'fa', job: 'a' }, { name: 'fb', job: 'b' }]);
});

test('authoring errors are recorded per job, name the job when it is used, and do not stop the list', () => {
  const a = job('a', 'fa', ['y = x']);
  const cases = [
    [job('b', null, ['y = x'], { tiles: ['nothing'] }), 'no job earns the tile nothing'],
    [job('a', 'fb', ['y = x']), 'two jobs have this id'],
    [job('c', 'sqrt', ['y = x']), 'a tile cannot be called sqrt: that word is already part of the language'],
    [job('d', null, ['y = x'], { natives: { max: native('m') } }), 'a supplied program cannot be called max: that word is already part of the language'],
    [job('e', null, ['y = x'], { natives: { f: { params: [] } } }), 'the supplied program f has neither native nor run'],
    [job('g', 'fg', ['y = x'], { reference: { other: [once('y = x')] } }), 'its reference has no routine fg'],
    [job('h', null, ['y = x'], { tiles: 'fa' }), 'tiles must be a list of tile names'],
    [job('i', 7, ['y = x']), 'routine must be the name of the tile it earns'],
  ];
  for (const [bad, message] of cases) {
    const after = job('after', null, ['fa(x, y)']);
    const jobs = [a, bad, after];
    assert.deepEqual(registry(jobs).problems, [{ id: bad.id, message }], bad.id);
    assert.throws(() => tilesFor(bad, {}, jobs), { message: `${bad.id}: ${message}` });
    assert.equal(tilesFor(after, {}, jobs).routines.fa.job, a, `${bad.id}: the other jobs still work`);
    assert.doesNotThrow(() => graph(jobs));
  }
  assert.throws(() => tilesFor(a, {}, undefined), /list of jobs must be given/);
});

test("a tile whose job is set aside is not offered; calling it is the ordinary fault, with the job's problem", async () => {
  const { judgeJob } = await import('../src/frames/judge.js');
  const x = V('x', 'inout');
  const exact = (t, st) => Math.abs(fp.toNumber(st.arrays.x.d[0][0]) - 2);
  const base = { chapter: 0, title: 'T', P: 7, tol: 1e-9, params: [x], loops: ['once'], tests: () => [{ name: 't', dims: { n: 1 }, inputs: { x: [1] } }], measure: exact };
  const a = { ...base, id: 'twice-a', routine: 'twice', reference: [once('x = x + x')], natives: { max: native('bad') } };
  const b = { ...base, id: 'calls-b', routine: 'twiceAgain', tiles: ['twice'], reference: [once('twice(x)')] };
  const c = { ...base, id: 'calls-c', routine: null, tiles: ['twiceAgain'], reference: [once('twiceAgain(x)')] };
  const jobs = [a, b, c];
  assert.deepEqual(registry(jobs).problems.map((p) => p.id), ['twice-a']);
  assert.deepEqual(registry(jobs).withheld, { twice: { id: 'twice-a', message: 'a supplied program cannot be called max: that word is already part of the language' } });
  assert.ok(!('twice' in tilesFor(b, {}, jobs).routines));
  assert.deepEqual(offeredOf(b, jobs).tiles, []);
  assert.throws(() => judgeJob(a, a.reference, { jobs }), /^Error: twice-a: a supplied program cannot be called max/);
  for (const j of [b, c]) {
    const f = judgeJob(j, j.reference, { jobs }).tests[0].fault;
    assert.equal(f.kind, 'notation', j.id);
    assert.equal(f.detail, 'No program is called twice: twice-a, which earns it, has an authoring error (a supplied program cannot be called max: that word is already part of the language)');
  }
  // a name nobody earns is the plain fault
  assert.equal(judgeJob(c, [once('nobody(x)')], { jobs }).tests[0].fault.detail, 'No program is called nobody');
});

// ---------- graph, order, cycles ----------
test('graph and order: the tiles a job depends on, dependencies first', () => {
  assert.deepEqual(graph(JOBS).refine, { tile: 'refine', calls: [{ name: 'lufactor', job: 'standing-order' }, { name: 'lusolve', job: 'standing-order' }, { name: 'residual', job: 'residue' }] });
  assert.deepEqual(graph(JOBS).dot, { tile: null, calls: [] });
  assert.deepEqual(order(byId('refine'), JOBS), [{ name: 'lowersolve', job: 'lower' }, { name: 'backsolve', job: 'triangle' }, { name: 'lufactor', job: 'standing-order' }, { name: 'residual', job: 'residue' }]);
  assert.deepEqual(order(byId('mirrors'), JOBS).map((t) => t.name), ['norm', 'mirror']);
  // the player's own programs count: a solve that does not call backsolve
  const saved = { 'small-pivot': { accepted: [once('x = b')] } };
  assert.deepEqual(order(byId('refine'), JOBS, saved, [once('solve(A, b, x)')]).map((t) => t.name), ['solve']);
  // and a program given directly
  assert.deepEqual(order(byId('refine'), JOBS, {}, [once('solve(A, b, x)')]).map((t) => t.name), ['backsolve', 'solve']);
});

test('tiles that call each other in a circle are rejected, naming the circle', () => {
  const a = job('a', 'refine', ['solve(x, y)'], { tiles: ['solve'] });
  const b = job('b', 'solve', ['refine(x, y)'], { tiles: ['refine'] });
  // the first job of the circle is set aside: its tile is no longer offered, which ends the circle
  assert.deepEqual(registry([a, b]).problems.map((p) => p.id), ['a']);
  assert.throws(() => tilesFor(a, {}, [a, b]), /^Error: a: tiles call each other in a circle: refine → solve → refine \(jobs a, b\)\. A tile may not call itself/);
  assert.deepEqual(graph([a, b]).b, { tile: 'solve', calls: [] }, 'refine is withheld from b');
  // longer circles, and a tile's job calling the job's own tile through a later job
  const p = job('p', 'f1', ['f2(x, y)'], { tiles: ['f2'] }), q = job('q', 'f2', ['f3(x, y)'], { tiles: ['f3'] }), r = job('r', 'f3', ['f1(x, y)']);
  assert.match(registry([p, q, r]).problems[0].message, /f1 → f2 → f3 → f1/);
  assert.equal(registry([p, q, r]).problems.length, 1);
});

test('being offered a later tile is not a circle; only calls count, also in player programs', () => {
  const a = job('a', 'refine', ['solve(x, y)'], { tiles: ['solve'] });
  const b = job('b', 'solve', ['y = x'], { tiles: ['refine'] });
  const jobs = [a, b];
  assert.doesNotThrow(() => registry(jobs));
  const { routines } = tilesFor(a, {}, jobs);
  // mutual offers resolve lazily and finitely
  const deep = routines.solve.inner().refine.inner().solve.inner().refine;
  assert.equal(deep.job, a);
  assert.equal(routines.solve.inner().refine.inner(), routines, 'the same map, memoised');
  assert.deepEqual(order(a, jobs), [{ name: 'solve', job: 'b' }]);
  // the player's accepted solve calls refine: now the programs in force do make a circle
  const saved = { b: { accepted: [once('refine(x, y)')] } };
  assert.throws(() => order(a, jobs, saved), /^Error: a: tiles call each other in a circle: refine → solve → refine/);
  assert.ok(tilesFor(a, saved, jobs).routines.solve.inner().refine, 'tilesFor stays safe with such a circle');
});

// ---------- the palette ----------
// What docs/frames/play.js computes today (toolsFor and loopOptions, copied; play.js needs a DOM).
function screenTools(job) {
  const signs = new Set(), funcs = new Set();
  for (const j of JOBS) { j.signs.forEach((s) => signs.add(s)); j.funcs.forEach((f) => funcs.add(f)); if (j === job) break; }
  if (job.loops.includes('repeat') || signs.has('stop if')) funcs.add('stop if');
  signs.delete('stop if');
  const off = (x) => !(job.disabled || []).includes(x); // ch12 switches off sqrt (engine/tables); src/ui does not hide it yet
  return { signs: [...signs].filter(off), funcs: [...funcs].filter(off) };
}
function screenLoops(job) {
  const out = [], seen = new Set();
  for (const p of job.params.filter((q) => q.kind !== 'num')) {
    if (p.kind === 'mat') {
      for (const how of ['diag', 'rows', 'cols']) if (job.loops.includes(how)) out.push({ of: p.name, how });
      // not in play.js yet (engine/blocks): a loop over pairs, for a matrix square by its dimension names
      const d = (p.dims || ['n', 'n']).map((x) => String(x).replace(/[+-]\d+$/, ''));
      if (job.loops.includes('pairs') && d[0] === d[1]) out.push({ of: p.name, how: 'pairs' });
    }
    else if (job.loops.includes('entries')) { const d = String((p.dims || ['n'])[0]); if (!seen.has(d)) { seen.add(d); out.push({ of: p.name, how: 'rows' }); } }
  }
  return out;
}

test('offeredOf is what the screen shows', () => {
  for (const j of JOBS) {
    const off = offeredOf(j, JOBS), screen = screenTools(j);
    assert.deepEqual(off.signs, screen.signs, `${j.id} signs`);
    assert.deepEqual(off.funcs, screen.funcs, `${j.id} funcs`);
    assert.deepEqual(off.parts, j.parts, `${j.id} parts`);
    assert.deepEqual(off.loops.over, screenLoops(j), `${j.id} loops`);
    assert.deepEqual(off.loops.kinds, j.loops);
    assert.deepEqual(off.tiles, Object.keys(routinesFor(j)), `${j.id} tiles`);
    assert.deepEqual(off.products, j.products ?? null);
  }
  assert.deepEqual(offeredOf(byId('dot'), JOBS), {
    signs: ['+='], funcs: [], parts: [], loops: { over: [{ of: 'x', how: 'rows' }], kinds: ['once', 'entries'], ranges: false },
    products: [], tiles: [], disabled: [],
  });
  const len = offeredOf(byId('length'), JOBS);
  assert.deepEqual(len.signs, ['+=', '-=']);
  assert.deepEqual(len.funcs, ['abs', 'argmax', 'swaprows', 'wide', 'max', 'sqrt', 'stop if']);
  assert.deepEqual(offeredOf(byId('refine'), JOBS).tiles, ['solve', 'lufactor', 'lusolve', 'residual']);
});

test('offeredOf leaves out what the job switches off', () => {
  const j = { ...byId('mirror'), disabled: ['sqrt', 'norm'] };
  const off = offeredOf(j, JOBS);
  assert.ok(!off.funcs.includes('sqrt') && off.funcs.includes('sign'));
  assert.ok(!off.tiles.includes('norm') && off.tiles.includes('backsolve'));
  assert.deepEqual(off.disabled, ['sqrt', 'norm']);
});

// ---------- checkOffered ----------
test('every reference uses only what its job offers', () => {
  for (const j of JOBS) assert.deepEqual(checkOffered(j, j.reference, JOBS), [], j.id);
});

test('checkOffered names each use the job does not offer, with its step', () => {
  const times = byId('times');
  const found = checkOffered(times, [
    loop('A', 'rows', ['y.here = A.here * x', 'y.here /= 2', 'y.here = sqrt(abs(A.here * x))', 'y.here = norm(x)']),
    loop('A', 'cols', ["y = A.here * A.here'"]),
  ], JOBS);
  const brief = found.map(({ routine, block, step, what, kind }) => ({ routine, block, step, what, kind }));
  assert.deepEqual(brief, [
    { routine: 'main', block: 0, step: 1, what: '/=', kind: 'sign' },
    { routine: 'main', block: 0, step: 2, what: 'abs', kind: 'function' },
    { routine: 'main', block: 0, step: 2, what: 'sqrt', kind: 'function' },
    { routine: 'main', block: 0, step: 3, what: 'norm', kind: 'tile' },
    { routine: 'main', block: 1, step: null, what: 'cols A', kind: 'loop' },
    { routine: 'main', block: 1, step: 0, what: 'col row', kind: 'product' },
  ]);
  assert.equal(found[0].message, 'Step 2 of the loop over the rows of A uses /=, which this job does not offer.');
  assert.equal(found[3].message, 'Step 4 of the loop over the rows of A uses the tile norm, which this job does not offer.');
  assert.equal(found[4].message, 'Block 2 is a loop over the columns of A, which this job does not offer.');
  assert.equal(found[5].message, 'Step 1 of the loop over the columns of A uses a column × a row, which this job does not offer.');
});

test('checkOffered: switched-off signs, blocks, joined parts, ranges, unreadable steps, several routines', () => {
  const j = { ...byId('eliminate'), disabled: ['/'] };
  const found = checkOffered(j, [
    loop('A', 'diag', ['A.below = A.below / A.here', 'b.hereDown -= A.hereDown * 2'], 'fwd', 'butLast'),
    repeat(2, 'x = b'),
    once('x = = b'),
  ], JOBS);
  const msgs = found.map((p) => p.message);
  assert.deepEqual(msgs.slice(0, 4), [
    'Block 1 skips its last position, which this job does not offer.',
    'Step 1 of the loop along the diagonal of A uses division, which is switched off in this job.',
    'Step 2 of the loop along the diagonal of A uses the joined part b.hereDown, which this job does not offer.',
    'Step 2 of the loop along the diagonal of A uses the joined part A.hereDown, which this job does not offer.',
  ]);
  assert.equal(found[4].message, 'Block 2 is a repeat block, which this job does not offer.');
  assert.equal(found[5].kind, 'notation');
  assert.match(found[5].message, /^Step 1 of the steps outside a loop cannot be read: /);
  // the player's own routines are callable; with several, the message says which routine
  const sp = byId('small-pivot');
  const two = checkOffered(sp, { solve: [once('helper(A, b, x)')], helper: [once('x = sqrt(b)')] }, JOBS);
  assert.deepEqual(two.map((p) => p.message), ['In helper, step 1 of the steps outside a loop uses sqrt, which this job does not offer.']);
});

test('a tile whose program has several routines: its helpers are callable inside it, and only there', async () => {
  const { judgeJob } = await import('../src/frames/judge.js');
  const { V, once } = await import('../src/frames/kit.js');
  const x = V('x', 'inout');
  const worst = (want) => (t, st) => Math.max(...st.arrays[Object.keys(st.arrays)[0]].d.map(([v], i) => Math.abs(fp.toNumber(v) - want[i])));
  const a = {
    id: 'tile-a', chapter: 0, title: 'A', P: 7, routine: 'twice', tol: 1e-9, params: [x], tiles: [],
    routines: [{ name: 'twice', params: [x] }, { name: 'help', params: [x] }],
    reference: { twice: [once('help(x)')], help: [once('x = x + x')] },
    tests: () => [{ name: 't', dims: { n: 2 }, inputs: { x: [1, 2] } }], measure: worst([2, 4]),
  };
  const b = {
    id: 'tile-b', chapter: 0, title: 'B', P: 7, routine: null, tol: 1e-9, params: [V('y', 'inout')], tiles: ['twice'],
    reference: [once('twice(y)')],
    tests: () => [{ name: 't', dims: { n: 2 }, inputs: { y: [1, 2] } }], measure: worst([2, 4]),
  };
  const jobs = [a, b];
  assert.equal(judgeJob(a, a.reference, { jobs }).ok, true);
  assert.equal(judgeJob(b, b.reference, { jobs }).ok, true);
  // the player's accepted two-routine program for A, written differently, is what B's tile runs
  const mine = { twice: [once('help(x)', 'help(x)')], help: [once('x = x + x')] };
  const v = judgeJob(b, b.reference, { jobs, saved: { 'tile-a': { accepted: mine } } });
  assert.equal(v.ok, false); // 4 × y, not 2 × y: the accepted program ran, helpers and all
  assert.equal(v.tests[0].fault, null);
  // B itself cannot call A's helper
  const bad = judgeJob(b, [once('help(y)')], { jobs });
  assert.equal(bad.ok, false);
  assert.match(bad.tests[0].message, /help/);
});
