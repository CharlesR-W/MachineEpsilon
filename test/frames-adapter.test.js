// The Frames adapter (src/ui/frames-adapter.js): the one bridge between the screens and src/frames/.
// No DOM; real jobs. Run alone: node --test test/frames-adapter.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import * as A from '../src/ui/frames-adapter.js';
import { JOBS, MAIN_LINE, PUBLISHED } from '../src/frames/jobs.js';
import { tilesEarned } from '../src/frames/tiles.js';
import { testRun, testsOf } from '../src/frames/judge.js';
import { tokenize } from '../src/frames/lang.js';

const job = (id) => A.frameJob(id);
const HEAVY = new Set(['one-way-flow', 'short-memory', 'many-shifts', 'span', 'best-in-span', 'three-vectors', 'staircase']);
const stepsOf = (program) => Object.values(program).flatMap((sheet) => sheet.flatMap(function walk(b) { return (b.orders || []).flatMap((o) => (A.isBlock(o) ? walk(o) : [o])); }));
const json = (x) => JSON.stringify(x);

// ------------------------------------------------------------------ 1. the published list
test('publishedList: every job, main line first in order, hidden as the job says, nothing twice', () => {
  const list = A.publishedList();
  assert.equal(list.length, PUBLISHED.length); assert.equal(list.length, JOBS.length);
  assert.deepEqual(list.slice(0, MAIN_LINE.length).map((e) => e.id), MAIN_LINE);
  assert.ok(list.slice(0, MAIN_LINE.length).every((e) => e.main) && list.slice(MAIN_LINE.length).every((e) => !e.main));
  assert.ok(list.every((e) => e.frames === true && typeof e.title === 'string' && Number.isInteger(e.chapter)));
  for (const e of list) assert.equal(!!e.hidden, !!job(e.id).hidden, e.id);
  assert.ok(list.some((e) => !e.hidden));
  assert.equal(new Set(list.map((e) => e.id)).size, list.length);
  assert.deepEqual(A.mainLine().map((j) => j.id), MAIN_LINE);
  list[0].title = 'CHANGED'; assert.notEqual(A.publishedList()[0].title, 'CHANGED', 'entries are copies');
});

test('publishedList: old-only jobs come last, hidden, with frames:false; known ids are not duplicated', () => {
  const old = [{ id: 'dot', chapter: 0, title: 'OLD DOT' }, { id: 'old-a', chapter: 3, title: 'A' }, { id: 'old-b', chapter: 9, title: 'B' }, { id: 'old-c', chapter: 2, title: 'C', hidden: false }];
  const list = A.publishedList(old), n = PUBLISHED.length;
  assert.equal(list.length, n + 3);
  assert.deepEqual(list.slice(n).map((e) => e.id), ['old-a', 'old-b', 'old-c']);
  assert.ok(list.slice(n).every((e) => e.frames === false && e.main === false && e.hidden === true), 'every old-only job is off the board');
  assert.equal(list.find((e) => e.id === 'dot').title, job('dot').title);
  assert.equal(new Set(list.map((e) => e.id)).size, list.length);
  assert.equal(A.publishedList(old.concat(old)).length, n + 3, 'an old job listed twice appears once');
});

// ------------------------------------------------------------------ 2. graph info
test('graphInfo: dependsOn and versionOf', () => {
  const g = A.graphInfo();
  assert.deepEqual([...g.dependsOn('eliminate')].sort(), ['lower', 'triangle']);
  assert.deepEqual(g.dependsOn('dot'), []);
  assert.deepEqual(g.dependsOn('no-such-job'), []);
  assert.equal(g.versionOf('dot'), job('dot').version ?? 1);
  assert.equal(g.versionOf('no-such-job'), 1);
  const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
  try {
    for (const j of JOBS) {
      const d = g.dependsOn(j.id);
      assert.ok(Array.isArray(d), j.id);
      assert.ok(!d.includes(j.id), `${j.id} depends on itself`);
      assert.equal(new Set(d).size, d.length, `${j.id} has duplicate dependencies`);
      for (const x of d) assert.ok(job(x), `${j.id} depends on unknown ${x}`);
      assert.ok(Number.isInteger(g.versionOf(j.id)));
    }
  } finally { console.warn = warn; }
  assert.equal(warned, 0, 'dependsOn had to catch an engine error');
});

// ------------------------------------------------------------------ 3. programs
test('programOf / referenceOf / sizeOf / isEmpty for every job', async () => {
  for (const j of JOBS) {
    const names = A.routinesOf(j).map((r) => r.name);
    const ref = A.referenceOf(j);
    assert.deepEqual(Object.keys(ref).sort(), [...names].sort(), `${j.id}: reference has every routine`);
    for (const n of names) assert.ok(Array.isArray(ref[n]), `${j.id}.${n}`);
    assert.ok(!A.isEmpty(ref), `${j.id}: reference is not empty`);
    assert.ok(A.sizeOf(ref) > 0, j.id);
    const blank = A.programOf(j);
    assert.deepEqual(Object.keys(blank).sort(), [...names].sort());
    assert.ok(A.isEmpty(blank) && A.sizeOf(blank) === 0, j.id);
    // programOf copies: editing the result must not touch the stored program or the reference
    const before = json(j.reference);
    ref[names[0]].push({ kind: 'once', orders: ['x = 1'] });
    assert.equal(json(j.reference), before, `${j.id}: reference was altered through programOf`);
    for (const r of A.routinesOf(j)) assert.match(r.signature, /\(.*\)$/);
  }
  // a bare sheet is the main routine
  const dot = job('dot');
  assert.deepEqual(A.programOf(dot, A.referenceOf(dot).main), A.referenceOf(dot));
  assert.equal(A.sizeOf(A.referenceOf(dot)), 3);
  assert.ok(A.isEmpty({ a: [], b: [] }) && !A.isEmpty({ a: [], b: [{ kind: 'once', orders: [] }] }));
});

test('judgeAll passes the reference (sample of jobs)', async () => {
  for (const id of ['dot', 'times', 'triangle', 'eliminate', 'refine', 'rank-one', 'curve', 'staircase']) {
    const j = job(id), seen = [];
    const v = await A.judgeAll(j, A.referenceOf(j), { onTest: (_, i) => seen.push(i) });
    assert.ok(v.ok, `${id}: ${v.message}`);
    assert.equal(seen.length, v.tests.length, 'onTest called once per test');
  }
  const j = job('one-way-flow');
  const v = await A.judgeAll(j, A.referenceOf(j));
  assert.ok(v.ok, v.message);
  // an empty program does not pass, and an aborted signal ends it with cancelled
  const dot = job('dot');
  assert.equal((await A.judgeAll(dot, A.programOf(dot))).ok, false);
  const ctl = new AbortController(); ctl.abort();
  const c = await A.judgeAll(dot, A.referenceOf(dot), { signal: ctl.signal });
  assert.equal(c.ok, false); assert.equal(c.cancelled, true);
});

// ------------------------------------------------------------------ 4. checkStep
test('checkStep: ok / wrong / unfinished', () => {
  const ok = A.checkStep("t = x' * y");
  assert.equal(ok.ok, true); assert.ok(Array.isArray(ok.refs) && ok.refs.some((r) => r.name === 'x'));
  assert.equal(ok.refs.find((r) => r.name === 't').write, true);
  for (const bad of ['t = x )', 't = x +* y']) {
    const r = A.checkStep(bad);
    assert.equal(r.ok, false, bad); assert.equal(typeof r.message, 'string'); assert.equal(r.unfinished, false, `"${bad}" is wrong, not unfinished`);
  }
  for (const part of ['t =', "t = x' *", 't = (x', 't = (x + y', 's += x.here *']) {
    const r = A.checkStep(part);
    assert.equal(r.ok, false, part); assert.equal(r.unfinished, true, `"${part}" should be unfinished`);
  }
  assert.equal(A.checkStep('t = x $ y').ok, false);
  assert.equal(A.checkStep('t = x $').unfinished, false, 'a stray sign at the end is wrong, not unfinished');
  assert.equal(A.checkStep('').unfinished, true, 'an empty box is a step not yet started');
  assert.doesNotThrow(() => A.checkStep('   '));
});

test('checkStep: every proper prefix of a valid reference step is ok or unfinished (reports the rest)', () => {
  const steps = new Set();
  for (const j of JOBS) for (const s of stepsOf(A.referenceOf(j))) steps.add(s);
  assert.ok(steps.size > 100);
  const bad = [];
  for (const s of steps) {
    assert.equal(A.checkStep(s).ok, true, `reference step does not check: ${s}`);
    const cuts = new Set(tokenize(s).flatMap((t) => [t.s, t.e]));          // token boundaries ...
    for (let i = 1; i < s.length; i++) cuts.add(i);                         // ... and every character
    for (const i of cuts) {
      if (i <= 0 || i >= s.length) continue;
      const text = s.slice(0, i), r = A.checkStep(text);
      if (!r.ok && !r.unfinished) bad.push(`${json(text)} (of ${json(s)}): ${r.message}`);
    }
  }
  const boundaryOnly = bad.filter((b) => !/^"[^"]*[ ]"/.test(b));
  if (bad.length) console.log(`checkStep prefix cases that are not unfinished: ${bad.length} (e.g.\n  ${bad.slice(0, 15).join('\n  ')})`);
  assert.equal(bad.length, 0, `${bad.length} prefixes are neither ok nor unfinished; first: ${bad[0]}; ${boundaryOnly.length} not ending in a space`);
});

test('checkStep: broken variants of reference steps are wrong or unfinished, never ok by accident', () => {
  for (const s of ['s += x.here * y.here', "A.belowRight -= A.below * A.right", "W.here -= W.left * h.above"]) {
    assert.equal(A.checkStep(s + ' )').ok, false);
    assert.equal(A.checkStep('(' + s).ok, false);
    assert.equal(A.checkStep(s + ' *').unfinished, true);
      }
});

// ------------------------------------------------------------------ 5. palette, tiles, variables, words, texts
test('paletteOf for every job', () => {
  for (const j of JOBS) {
    const p = A.paletteOf(j);
    for (const k of ['signs', 'funcs', 'parts', 'blocks', 'ranges', 'nesting', 'products', 'strict', 'disabled']) assert.ok(k in p, `${j.id}.${k}`);
    assert.ok(Array.isArray(p.blocks) && Array.isArray(p.signs) && Array.isArray(p.funcs) && Array.isArray(p.parts));
    for (const b of p.blocks) { assert.ok(b.block && b.label && b.glyph && b.tip, j.id); assert.ok(['loop', 'repeat', 'once'].includes(b.block.kind)); assert.deepEqual(b.block.orders, []); }
    assert.equal(p.strict, !!j.strict); assert.equal(p.nesting, !!j.nesting);
    assert.equal(typeof p.blocks.length, 'number');
  }
  const dot = A.paletteOf(job('dot'));
  assert.ok(dot.blocks.some((b) => b.block.kind === 'loop' && b.block.of === 'x' && /loop over the entries of x/.test(b.label)));
  const ba = A.paletteOf(job('eliminate'));
  assert.ok(ba.blocks.some((b) => b.block.kind === 'loop' && b.block.how === 'diag' && b.block.of === 'A'));
  assert.deepEqual(A.BASE_SIGNS.slice(0, 3), ['=', '+', '-']);
});

test('loopWords: nouns, directions and glyphs', () => {
  const e = job('eliminate'), d = job('dot');
  const w = A.loopWords(e, { of: 'A', how: 'diag', dir: 'fwd' });
  assert.deepEqual([w.noun, w.over, w.glyph], ['diagonal entry', 'the diagonal of A', '↘']);
  assert.equal(A.loopWords(e, { of: 'A', how: 'rows', dir: 'back' }).dir, 'bottom to top');
  assert.equal(A.loopWords(e, { of: 'A', how: 'cols', dir: 'fwd' }).glyph, '→');
  const v = A.loopWords(d, { of: 'x', how: 'rows', dir: 'fwd' });   // a vector is always looped by entries
  assert.deepEqual([v.how, v.noun, v.over], ['entries', 'entry', 'the entries of x']);
  assert.ok(A.loopWords(e, { of: 'A', how: 'nonsense' }).noun);     // unknown how falls back, no throw
});

test('tilesOf: with and without a saved program', () => {
  const none = A.tilesOf(job('eliminate'));
  assert.deepEqual(none.map((t) => t.name).sort(), ['backsolve', 'lowersolve']);
  assert.ok(none.every((t) => t.from === 'bureau' && t.call.includes(t.name) && Array.isArray(t.params)));
  const tri = job('triangle');
  const saved = A.savedFrom({ triangle: A.referenceOf(tri) });
  assert.deepEqual(saved, { triangle: { accepted: A.referenceOf(tri) } });
  const mine = A.tilesOf(job('eliminate'), saved);
  assert.equal(mine.find((t) => t.name === 'backsolve').from, 'yours');
  assert.equal(mine.find((t) => t.name === 'lowersolve').from, 'bureau');
  assert.equal(mine.find((t) => t.name === 'backsolve').jobId, 'triangle');
  assert.equal(mine.find((t) => t.name === 'backsolve').call, 'backsolve(A, ‹b›, ‹x›)', 'b and x both fit two of eliminate\'s columns: slots (test/frames-prefill.test.js)');
  assert.deepEqual(A.tilesOf(job('dot')), []);
  assert.deepEqual(A.savedFrom(), {});
  for (const j of JOBS) { const ts = A.tilesOf(j); assert.ok(Array.isArray(ts), j.id); for (const t of ts) assert.ok(['bureau', 'yours', 'supplied'].includes(t.from)); }
});

test('variablesOf, signatureOf, textOf, targetsOf, viewsOf', () => {
  const e = job('eliminate');
  assert.deepEqual(A.variablesOf(e, [{ kind: 'once', orders: ['t = 1', 'r = argmax(abs(b))', 'A.here = 2', 'x = 3'] }]).map((v) => [v.name, v.kind]), [['t', 'number'], ['r', 'row marker']]);
  assert.deepEqual(A.variablesOf(e, [{ kind: 'loop', of: 'A', how: 'diag', orders: ['q = 1', 'q = 2', 'not a step ((('] }]).map((v) => v.name), ['q']);
  assert.deepEqual(A.variablesOf(e, []), []);
  assert.equal(A.signatureOf('f', [{ name: 'a', kind: 'num', role: 'in' }, { name: 'r', kind: 'num', role: 'out' }]), 'r = f(a)');
  assert.equal(A.signatureOf('f', [{ name: 'a', kind: 'num' }, { name: 'c', kind: 'num' }, { name: 's', kind: 'num' }], ['c', 's']), 'c, s = f(a)');
  assert.equal(A.signatureOf('f', [{ name: 'a', kind: 'vec' }]), 'f(a)');
  for (const j of JOBS) {
    const t = A.textOf(j);
    for (const k of ['no', 'title', 'task', 'accept', 'fresh', 'does', 'earns']) assert.equal(typeof t[k], 'string', `${j.id}.${k}`);
    assert.ok(Array.isArray(t.hints) && Array.isArray(t.tiles));
    assert.equal(t.no === '', !A.isMain(j.id), j.id);
    assert.equal(t.words, j.words, `${j.id}: the job's words are kept`);
    assert.deepEqual(t.par, A.parOf(j)); assert.deepEqual(t.earned, A.earnedBy(j)); assert.equal(t.tile, t.tiles[0] ?? null);
    const g = A.targetsOf(j);
    assert.deepEqual(Object.keys(g), ['size', 'time', 'perTest', 'par']);
    for (const k of ['size', 'time', 'perTest']) assert.ok(g[k] === null || (typeof g[k] === 'number' && g[k] > 0), j.id);
    const w = A.viewsOf(j);
    assert.deepEqual(Object.keys(w), ['tape', 'drift']); assert.equal(typeof w.tape, 'boolean');
  }
  assert.equal(A.targetsOf(e).perTest, e.limits?.cyclesPerTest ?? e.maxCost ?? null);
  assert.deepEqual(A.viewsOf({ chapter: 5 }), { tape: false, drift: false });
  assert.deepEqual(A.viewsOf({ chapter: 0 }), { tape: true, drift: true });
  assert.deepEqual(A.viewsOf({ chapter: 5, views: ['tape'] }), { tape: true, drift: false });
  assert.deepEqual(A.viewsOf({ chapter: 0, views: [] }), { tape: false, drift: false }, 'a job saying no views gets none');
});

// a job copied with one field changed: the screen must read the field, whatever the chapters hold today
test('job fields through shallow copies: par, hints, views, earnsTiles, words', () => {
  const dot = job('dot');
  assert.deepEqual(A.parOf({ ...dot, par: { cycles: 40, size: 3 } }), { cycles: 40, size: 3, error: null });
  assert.equal(A.parOf({ ...dot, par: undefined }), null);
  assert.deepEqual(A.textOf({ ...dot, par: { error: 1e-6 } }).par, { cycles: null, size: null, error: 1e-6 });
  assert.deepEqual(A.targetsOf({ ...dot, par: { cycles: 9 } }).par.cycles, 9, 'par stays apart from the limits');
  assert.deepEqual(A.textOf({ ...dot, hints: ['one', 'two', 'three'] }).hints, ['one', 'two', 'three']);
  assert.deepEqual(A.textOf({ ...dot, hints: undefined }).hints, []);
  assert.deepEqual(A.viewsOf({ ...dot, views: ['drift'] }), { tape: false, drift: true });
  const so = job('standing-order');
  assert.deepEqual(A.earnedBy({ ...so, earnsTiles: ['lufactor'] }).tiles, ['lufactor']);
  const words = { off: 'off by', of: 'of the answer' };
  assert.equal(A.textOf({ ...dot, words }).words, words);
  for (const j of JOBS) { const p = A.parOf(j); assert.ok(p === null || ['cycles', 'size', 'error'].every((k) => p[k] === null || typeof p[k] === 'number'), j.id); }
});

test('earnedBy: the earns sentence for every job, every tile, and the signs DOT and TIMES earn', () => {
  for (const j of JOBS) {
    const e = A.earnedBy(j);
    assert.equal(e.sentence, j.earns || '', `${j.id}: the sentence is job.earns, also when it earns a tile`);
    assert.deepEqual(e.tiles, tilesEarned(j), j.id);
    for (const t of e.tiles) assert.ok(e.tag.includes(t), `${j.id}: tag names ${t}`);
    assert.equal(e.products.length, e.signs.length, `${j.id}: every sign has its product key`);
    if (e.tiles.length || e.signs.length) assert.ok(e.tag, j.id);
  }
  const d = A.earnedBy(job('dot')), t = A.earnedBy(job('times'));
  assert.deepEqual([d.signs, d.products], [['row × column'], ['row col']]);
  assert.deepEqual([t.signs, t.products], [['matrix × column'], ['blk col']]);
  assert.match(d.tag, /sign row × column/);
  assert.deepEqual(A.earnedBy(job('standing-order')).tiles, ['lufactor', 'lusolve']);
  const later = JOBS.filter((j) => j.chapter > 0);
  assert.ok(later.some((j) => A.paletteOf(j).products === null || A.paletteOf(j).products.includes('row col')), 'the key is one paletteOf().products uses');
});

test('limitsOf: per test, from the test, the allowance or the job; per value for a table job', () => {
  for (const j of JOBS) for (const t of testsOf(j)) {
    const l = A.limitsOf(j, t);
    assert.ok(Array.isArray(l.lines) && l.lines.every((x) => typeof x === 'string' && /\.$/.test(x)), j.id);
    assert.ok(['test', 'allowance', 'job', null].includes(l.cyclesFrom), j.id);
    if (t.cycleCap != null) assert.equal(l.cycles, Number(t.cycleCap), `${j.id}: a test's own cap comes first`);
    if (l.cyclesFrom === 'allowance') assert.equal(l.cycles, 5 * l.allowance);
  }
  const near = job('near-one'), table = testsOf(near).filter((t) => Array.isArray(t.values)).sort((a, b) => b.values.length - a.values.length)[0];
  const l = A.limitsOf(near, table);
  assert.equal(l.perValue.values, table.values.length);
  assert.equal(l.perValue.cycles, Math.round(l.cycles / table.values.length));
  assert.match(l.lines[0], /values on this test, each with at most/);
  const one = testsOf(near).find((t) => Array.isArray(t.values) && t.values.length === 1);
  if (one) assert.equal(A.limitsOf(near, one).perValue, null, 'one value: no per-value line');
  const dot = job('dot');
  const capped = { ...dot, limits: { cyclesPerTest: 50, stepsPerTest: 7, registers: 2, calls: { norm: 1 } } };
  const c = A.limitsOf(capped, { ...testsOf(dot)[0], calls: { norm: 2 } });
  assert.deepEqual([c.cycles, c.cyclesFrom, c.steps, c.registers, c.calls], [50, 'job', 7, 2, { norm: 2 }]);
  assert.ok(c.lines.some((x) => /norm may be called at most 2 times/.test(x)) && c.lines.some((x) => /2 registers/.test(x)));
  assert.deepEqual([A.limitsOf({ ...dot, limits: undefined, maxCost: 30 }, testsOf(dot)[0]).cycles, A.limitsOf({ ...dot, limits: undefined, maxCost: undefined }, null).cycles], [30, null]);
  assert.deepEqual(A.limitsOf(capped, { ...testsOf(dot)[0], cycleCap: 12 }).cyclesFrom, 'test');
  // a hidden matrix's sealed apply is counted as products with the matrix, never as calls to "apply"
  const span = job('span'), spanLines = A.limitsOf(span, testsOf(span)[0]).lines;
  assert.ok(spanLines.some((x) => /^At most \d+ products? with A on this test \(each A \* column is one\)\.$/.test(x)), spanLines.join(' | '));
  assert.ok(!spanLines.some((x) => /apply/.test(x)), spanLines.join(' | '));
  // SIZE's limit says what SIZE counts
  const sized = A.limitsOf({ ...dot, limits: { size: 1200 } }, testsOf(dot)[0]).lines;
  assert.ok(sized.includes('SIZE may be at most 1,200: the program\'s steps, plus one for each loop or repeat.'), sized.join(' | '));
});

test('brokenText: which limit a failed test broke, in plain words', async () => {
  const dot = job('dot'), ref = dot.reference, t0 = testsOf(dot)[0];
  const verdictOf = async (j, prog) => { const v = new A.TestView(j, A.programOf(j, prog), 0); await v.ready; return v.verdict; };
  const cyc = await verdictOf({ ...dot, limits: { cyclesPerTest: 1 } }, ref);
  assert.equal(A.brokenText(cyc).limit, 'cycles'); assert.match(A.brokenText(cyc).text, /limit of 1 cycle/);
  assert.equal(A.brokenText(await verdictOf({ ...dot, limits: { stepsPerTest: 1 } }, ref)).limit, 'steps');
  assert.equal(A.brokenText(await verdictOf({ ...dot, limits: { registers: 1 } }, [{ kind: 'once', orders: ['a = 1', 'b = 2'] }])).limit, 'registers');
  const e = job('eliminate');
  const q = A.brokenText(await verdictOf({ ...e, limits: { ...(e.limits || {}), calls: { backsolve: 0 } } }, e.reference));
  assert.equal(q.limit, 'calls'); assert.match(q.text, /backsolve/);
  const wrong = A.brokenText(await verdictOf(dot, [{ kind: 'once', orders: ['s = 1'] }]));
  assert.equal(wrong.limit, null); assert.ok(wrong.text);
  assert.deepEqual(A.brokenText(await verdictOf(dot, ref)), { limit: null, text: '' });
  assert.deepEqual(A.brokenText({ ok: false, overAllowance: true, time: 130, allowance: 100 }).limit, 'allowance');
  assert.ok(t0);
});

test('tableOf: a table job gives its rows and the worst error by size', async () => {
  const near = job('near-one');
  const v = await A.judgeAll(near, A.referenceOf(near));
  assert.ok(v.ok, v.message);
  const big = v.tests.map(A.tableOf).find((t) => t && t.total > 1);
  assert.ok(big && big.rows.length === big.shown && big.worst);
  assert.ok(big.rows.every((r) => Math.abs(r.error) <= Math.abs(big.worst.error)));
  assert.equal(A.tableOf({ ok: true }), null);
});

// ------------------------------------------------------------------ 5b. jobs of several routines
test('routines: TURN, STANDING ORDER and HALF each give two routines with their own arrays', async () => {
  const want = { turn: ['givens', 'rotate'], 'standing-order': ['lufactor', 'lusolve'], half: ['symfactor', 'symsolve'] };
  for (const [id, names] of Object.entries(want)) {
    const j = job(id), rs = A.routinesOf(j);
    assert.deepEqual(rs.map((r) => r.name), names, id);
    for (const r of rs) {
      assert.deepEqual(r.arrays, r.params.filter((p) => p.kind !== 'num').map((p) => p.name));
      assert.ok(r.signature.includes(`${r.name}(`), r.signature);
    }
    assert.deepEqual(Object.keys(A.programOf(j)), names);
    assert.deepEqual(Object.keys(A.paletteOf(j).routines), names, `${id}: a palette per routine`);
    for (const r of rs) for (const b of A.paletteOf(j).routines[r.name]) if (b.block.kind === 'loop') assert.ok(r.arrays.includes(b.block.of), `${id}.${r.name} loops over its own ${b.block.of}`);
    const v = await A.judgeAll(j, A.referenceOf(j));
    assert.ok(v.ok, `${id}: ${v.message}`);
    assert.ok(Array.isArray(A.tilesOf(j)));
  }
  assert.deepEqual(A.routinesOf(job('turn')).map((r) => r.signature), ['c, s = givens(a, b)', 'rotate(x, y, c, s)']);
  // a routine's variables are its own: lusolve sees no A.here of lufactor's as a new name
  const so = job('standing-order');
  assert.deepEqual(A.variablesOf(so, [{ kind: 'once', orders: ['t = 1', 'x = b'] }], 'lusolve').map((v) => v.name), ['t']);
});

// ------------------------------------------------------------------ 5c. memory as the screen draws it
test('array helpers: markers, half-stored, hidden, sparse, unset', () => {
  const st = (id, i = 0) => A.initialState(job(id), testsOf(job(id))[i]);
  const p = st('standing-order').arrays.p;
  assert.equal(A.arrayInfo(p).marks, true); assert.equal(A.cellKind(p, 0, 0), 'marker');
  assert.equal(A.markText(null), ''); assert.equal(A.markText(0), '1'); assert.equal(A.markText(4), '5');
  const h = st('half').arrays.A, hi = A.arrayInfo(h);
  assert.ok(['lower', 'upper'].includes(hi.half));
  const [i, k] = hi.half === 'lower' ? [0, 1] : [1, 0];
  assert.equal(A.cellKind(h, i, k), 'mirror'); assert.equal(A.cellText(h, i, k), A.cellText(h, k, i), 'the mirror shows the kept entry');
  assert.equal(A.isStored(h, i, k), false); assert.equal(A.isStored(h, k, i), true);
  const hid = st('span').arrays.A;
  assert.equal(A.arrayInfo(hid).hidden, true); assert.equal(A.cellKind(hid, 0, 0), 'hidden'); assert.equal(A.cellText(hid, 0, 0), '');
  const sp = st('relax').arrays.A, si = A.arrayInfo(sp);
  assert.equal(si.sparse, true);
  let zero = null, kept = null;
  for (let r = 0; r < sp.r && (!zero || !kept); r++) for (let c = 0; c < sp.c; c++) { const kd = A.cellKind(sp, r, c); if (kd === 'zero') zero ??= [r, c]; if (kd === 'number') kept ??= [r, c]; }
  assert.ok(zero && kept); assert.equal(A.isStored(sp, ...zero), false); assert.equal(A.isStored(sp, ...kept), true);
  const F = st('refine').arrays.F, fi = A.arrayInfo(F);
  assert.equal(fi.unset, F.r * F.c, 'working space starts with nothing stored');
  const m = A.unsetMask(F);
  assert.ok(m instanceof Uint8Array && m.length === F.r * F.c && m.every((x) => x === 1));
  assert.equal(A.cellKind(F, 0, 0), 'unset'); assert.equal(A.cellText(F, 0, 0), '');
  const x = st('dot').arrays.x;
  assert.equal(A.unsetMask(x), null); assert.deepEqual([A.arrayInfo(x).unset, A.cellKind(x, 0, 0)], [0, 'number']);
  assert.equal(A.cellText(x, 0, 0), A.numText(x.d[0][0]));
});

// ------------------------------------------------------------------ 6. TestView
const plain = (j, program, i, opts = {}) => testRun(j, program, testsOf(j)[i], { jobs: JOBS, ...opts });

test('TestView.ready agrees with a plain engine run (count, status, verdict)', async () => {
  for (const id of ['dot', 'eliminate', 'refine']) {
    const j = job(id), prog = A.referenceOf(j);
    for (let i = 0; i < Math.min(3, testsOf(j).length); i++) {
      const view = new A.TestView(j, prog, i);
      assert.equal(await view.ready, view);
      const run = plain(j, prog, i); run.finish();
      assert.equal(view.count, run.stops, `${id}[${i}] count`);
      assert.equal(view.status, run.status);
      assert.equal(view.fault, run.fault || null);
      assert.equal(view.cycles, run.cycles);
      assert.equal(json(view.verdict), json(run.verdict()), `${id}[${i}] verdict`);
    }
  }
});

// a reference run longer than one window (and quick): tried in this order, then every job
let longOne = null;
async function longRun() {
  if (longOne) return longOne;
  for (const id of ['ledger', 'in-place', 'two-directions', ...JOBS.map((j) => j.id)]) {
    const j = job(id);
    if (!j) continue;
    const view = new A.TestView(j, A.referenceOf(j), 0);
    await view.ready;
    if (view.status === 'done' && view.count > A.TestView.WINDOW + 60) return (longOne = { j, prog: A.referenceOf(j), count: view.count });
  }
  throw new Error('no job runs longer than one window');
}

test('TestView.frame: start state, windows, out of range', async () => {
  const { j, prog } = await longRun();
  const view = new A.TestView(j, prog, 0);
  await view.ready;
  assert.ok(view.count > TestViewWindow(), `needs a run longer than one window (got ${view.count})`);
  const start = await view.frame(-1);
  assert.equal(start.i, -1); assert.equal(start.rec, null);
  assert.equal(json(start.state), json(A.initialState(j, testsOf(j)[0])));
  // fresh synchronous engine run, advanced stop by stop; compare memory after a spread of stops
  const wanted = new Set([0, 1, 5, 239, 240, 241, 250, 300, view.count - 1, Math.floor(view.count / 2)]);
  const run = plain(j, prog, 0, { trace: { from: 0, max: 100000, maxCells: 1e9 } });
  const ref = new Map();
  while (run.running) { run.advance({ stops: 1 }); if (wanted.has(run.stops - 1)) ref.set(run.stops - 1, json(run.state)); if (run.stops > view.count) break; }
  for (const i of [...wanted].sort((a, b) => a - b)) {
    if (i >= view.count) continue;
    const f = await view.frame(i);
    assert.ok(f, `frame ${i}`); assert.equal(f.i, i); assert.equal(f.rec.i, i);
    assert.equal(json(f.state), ref.get(i), `memory after stop ${i}`);
  }
  // a second look at an early stop after the window moved
  const again = await view.frame(2);
  assert.equal(again.rec.i, 2);
  assert.equal(await view.frame(view.count), null);
  assert.equal(await view.frame(-2), null);
  assert.equal(await view.frame(1e6), null);
  // the whole run, backwards in big steps: rec.i === i everywhere
  for (let i = view.count - 1; i >= 0; i -= 37) assert.equal((await view.frame(i)).rec.i, i);
});
function TestViewWindow() { return A.TestView.WINDOW; }

test('TestView.cancel: pending calls resolve null, nothing throws', async () => {
  const { j } = await longRun();
  const view = new A.TestView(j, A.referenceOf(j), 0);
  const pending = view.frame(A.TestView.WINDOW + 30);
  view.cancel();
  assert.equal(await pending, null);
  await view.ready;
  assert.equal(await view.frame(0), null);
  assert.equal(await view.find({ routine: A.mainName(j), path: [0, 0] }), -1);
  assert.doesNotThrow(() => view.cancel());
  const v2 = new A.TestView(j, A.referenceOf(j), 0);
  await v2.ready; v2.cancel();
  assert.equal(await v2.frame(3), null);
  // cancelled before the first slice
  const v3 = new A.TestView(j, A.referenceOf(j), 0); v3.cancel();
  await v3.ready;
  assert.notEqual(v3.status, 'done');
});

test('TestView: a faulting step is the last stop, with its fault; an empty program gives count 0', async () => {
  const dot = job('dot');
  const prog = A.referenceOf(dot);
  const faulty = A.programOf(dot, [{ kind: 'once', orders: ['s = 1', 's = s / 0'] }]);
  const v = new A.TestView(dot, faulty, 0);
  await v.ready;
  assert.equal(v.status, 'fault'); assert.ok(v.fault); assert.equal(v.fault.kind, 'arithmetic');
  assert.equal(v.count, 2, 'one stop, then the step that faults'); assert.equal(v.faultAt, 1);
  assert.equal((await v.frame(0)).fault, null);
  const f = await v.frame(1);
  assert.equal(f.rec.i, 1); assert.ok(f.rec.fault); assert.equal(f.fault.kind, 'arithmetic');
  assert.deepEqual(f.fault.place.path, [0, 1]); assert.equal(f.fault.reason, 'Division by zero');
  assert.equal(await v.frame(2), null);
  assert.deepEqual(await v.callsAt(1), [], 'a faulting stop calls nothing');
  const unknown = new A.TestView(dot, A.programOf(dot, [{ kind: 'once', orders: ['s = 1', 's = nosuch(x)'] }]), 0);
  await unknown.ready;
  assert.equal(unknown.status, 'fault'); assert.equal(unknown.count, 2); assert.equal(unknown.faultAt, 1);
  // found before any step runs (an empty block): stop 0
  const block = new A.TestView(dot, A.programOf(dot, [{ kind: 'once', orders: [] }]), 0);
  await block.ready;
  assert.deepEqual([block.status, block.count, block.faultAt], ['fault', 1, 0]);
  assert.deepEqual((await block.frame(0)).fault.place.path, [0]);
  const empty = new A.TestView(dot, A.programOf(dot), 0);
  await empty.ready;
  assert.equal(empty.count, 0); assert.equal(empty.error, null); assert.equal(empty.faultAt, -1);
  assert.equal(await empty.frame(0), null);
  assert.equal(json((await empty.frame(-1)).state), json(A.initialState(dot, testsOf(dot)[0])));
  assert.equal(await empty.find({ routine: 'main', path: [0] }), -1);
  assert.ok(prog.main.length);
});

test('TestView.find and tapeOf', async () => {
  const e = job('eliminate'), prog = A.referenceOf(e);
  const view = new A.TestView(e, prog, 0, { tape: true });
  await view.ready;
  const f0 = await view.frame(0);
  const place = { routine: f0.rec.routine, path: A.pathOf(f0.rec), pos: f0.rec.pos };
  assert.equal(await view.find(place), 0);
  assert.equal(await view.find({ routine: 'eliminate', path: [99] }), -1);
  assert.equal(await view.find({ path: A.pathOf(f0.rec) }), 0, 'routine may be left out');
  const last = await view.frame(view.count - 1);
  assert.equal(await view.find({ routine: last.rec.routine, path: A.pathOf(last.rec), pos: last.rec.pos }, view.count - 1) <= view.count - 1, true);
  // tape totals equal the engine's tape count per stop
  const run = plain(e, prog, 0, { tape: { from: 0, max: 0 }, trace: { from: 0, max: 1000 } });
  let prev = 0; const per = [];
  while (run.running && per.length < view.count) { run.advance({ stops: 1 }); per.push(run.tape.count - prev); prev = run.tape.count; }
  assert.equal(per.length, view.count);
  for (let i = 0; i < view.count; i++) {
    const t = await view.tapeOf(i);
    assert.equal(t.total, per[i], `tape total at stop ${i}`);
    assert.equal(t.entries.length, Math.min(200, per[i]));
    for (const en of t.entries) assert.ok('op' in en && 'a' in en && 'result' in en);
  }
  assert.equal((await view.tapeOf(view.count + 5)).total, 0);
  const small = await view.tapeOf(0, 2);
  assert.ok(small.entries.length <= 2);
  const notape = new A.TestView(e, prog, 0); await notape.ready;
  assert.deepEqual(await notape.tapeOf(0), { total: 0, entries: [] });
});

// ------------------------------------------------------------------ 7. previewAt
test('previewAt', async () => {
  const e = job('eliminate'), prog = A.referenceOf(e);
  const run = plain(e, prog, 0, { trace: { from: 0, max: 100 } }); run.finish();
  const rec = run.trace.at(3);
  const place = { routine: rec.routine, path: A.pathOf(rec), pos: rec.pos };
  const first = run.trace.records.find((r) => r.depth === 0 && r.routine === place.routine && json(A.pathOf(r)) === json(place.path) && r.pos === place.pos);
  const p = await A.previewAt(e, prog, 0, place);
  assert.equal(p.frame.i, first.i);
  assert.equal(p.frame.rec.i, first.i);
  assert.equal(json(p.frame.state), json(run.trace.stateAt(first.i)));
  assert.equal(json(p.before), json(run.trace.stateAt(first.i - 1)));
  const at0 = await A.previewAt(e, prog, 0, { routine: 'eliminate', path: [0, 0], pos: 0 });
  assert.equal(at0.frame.i, 0); assert.equal(json(at0.before), json(A.initialState(e, testsOf(e)[0])));
  // aborted
  const ctl = new AbortController(); ctl.abort();
  assert.equal(await A.previewAt(e, prog, 0, place, { signal: ctl.signal }), null);
  const ctl2 = new AbortController();
  const slow = A.previewAt(e, prog, 0, { routine: 'eliminate', path: [7, 7] }, { signal: ctl2.signal });
  ctl2.abort();
  const r = await slow; assert.ok(r === null || r.missing || r.far === false, json(r));
  // never runs: the run ends without reaching it
  const miss = await A.previewAt(e, prog, 0, { routine: 'eliminate', path: [42] });
  assert.equal(miss.missing, true); assert.equal(miss.frame, undefined);
  // a run that stops earlier gives the fault
  const dot = job('dot');
  const faulty = A.programOf(dot, [{ kind: 'once', orders: ['s = 1', 's = s / 0'] }, { kind: 'once', orders: ['s = 2'] }]);
  const f = await A.previewAt(dot, faulty, 0, { routine: 'main', path: [1, 0] });
  assert.ok(f.fault, json(f)); assert.equal(f.fault.kind, 'arithmetic');
  // a limit smaller than the distance
  const far = await A.previewAt(e, prog, 0, { routine: 'eliminate', path: [1, 0] }, { limit: 1 });
  assert.ok(far.far === true || far.frame || far.missing, json(far).slice(0, 120));
});

// ------------------------------------------------------------------ 8. no long synchronous stretch
// The adapter works in slices of about 8 ms, so a page stays responsive. A loaded machine (other test files,
// other agents) can stall any process for a moment, so one bad measurement is tried again: two runs that
// both show a gap of 100 ms or more mean a real stretch of work that does not let go.
async function longestGap(work) {
  let last = performance.now(), worst = 0, n = 0;
  const timer = setInterval(() => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; n++; }, 1);
  await new Promise((r) => setTimeout(r, 20)); worst = 0; last = performance.now();
  try { await work(); } finally { clearInterval(timer); }
  return { worst, n };
}
test('event-loop gaps stay short while a TestView and a judgeAll of one-way-flow run', async () => {
  const j = job('one-way-flow'), prog = A.referenceOf(j);
  const tries = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const g = await longestGap(async () => {
      const view = new A.TestView(j, prog, 0, { drift: true, tape: true });
      await view.ready;
      const fr = await view.frame(view.count - 1);
      const v = await A.judgeAll(j, prog);
      assert.ok(fr && v.ok);
    });
    tries.push(g);
    console.log(`event-loop gap, try ${attempt + 1}: longest ${g.worst.toFixed(1)} ms over ${g.n} ticks`);
    if (g.worst < 100) break;
  }
  assert.ok(tries.some((g) => g.worst < 100), `longest gaps ${tries.map((g) => g.worst.toFixed(1)).join(', ')} ms`);
  assert.ok(tries.at(-1).n > 20, 'the timer ran while the work went on');
});

// ------------------------------------------------------------------ 9. runs side by side
// Every run is its own (no module state in the engine): judging, views, previews and the helpers may overlap.
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
test('side by side: span still passes while the helpers, a TestView and a previewAt run beside the judging', async () => {
  const j = job('span'), prog = A.referenceOf(j), tests = testsOf(j);
  const judged = A.judgeAll(j, prog);
  let stop = false, k = 0;
  const helpers = (async () => {
    while (!stop) {
      A.programOf(j, j.reference); A.defaultTest(j);
      A.initialState(j, tests[k++ % tests.length]);
      await settle();
    }
  })();
  await settle(1);
  const view = new A.TestView(j, prog, tests.length - 1);
  const pv = A.previewAt(j, prog, 1, { routine: 'nosuch', path: [42] });
  const v = await judged;
  stop = true; await helpers;
  assert.ok(v.ok, v.message); assert.equal(v.tests.length, tests.length);
  await view.ready;
  assert.equal(view.fault, null, view.fault && view.fault.message);
  assert.equal(view.status, 'done');
  const f = await view.frame(Math.floor(view.count / 2));
  assert.ok(f && f.state);
  assert.equal(view.start, A.initialState(j, tests[tests.length - 1]));
  const p = await pv;
  assert.ok(p && !p.fault && p.missing, JSON.stringify(p).slice(0, 200));
  assert.ok((await A.judgeAll(j, prog)).ok, 'judged again afterwards, still the same verdict');
});

test('side by side: an aborted judgeAll ends cancelled; cancelling one view leaves the others alone', async () => {
  const j = job('span'), prog = A.referenceOf(j);
  const signal = { aborted: false };
  const judged = A.judgeAll(j, prog, { signal });
  const other = new A.TestView(j, prog, 0);
  await settle(5);
  signal.aborted = true;
  assert.equal((await judged).cancelled, true);
  const cancelled = new A.TestView(j, prog, 1), next = new A.TestView(j, prog, 2);
  cancelled.cancel();
  await Promise.all([cancelled.ready, next.ready, other.ready]);
  assert.equal(cancelled.status, 'cancelled'); assert.equal(cancelled.count, 0);
  assert.equal(next.status, 'done'); assert.equal(other.status, 'done'); assert.equal(next.fault, null);
  const s2 = { aborted: true };
  const w = await A.judgeAll(j, prog, { signal: s2 });
  assert.equal(w.cancelled, true); assert.equal(w.tests.length, 0);
  const ctl = new AbortController();
  const pv = A.previewAt(j, prog, 0, { routine: 'nosuch', path: [1] }, { signal: ctl.signal });
  ctl.abort();
  const r = await pv;
  assert.ok(r === null || r.missing, 'aborted, or over before the abort was seen');
  const ctl2 = new AbortController(); ctl2.abort();
  assert.equal(await A.previewAt(j, prog, 0, { routine: 'nosuch', path: [1] }, { signal: ctl2.signal }), null);
  // between(i, verdict) is awaited before the next test starts
  const seen = [];
  const v = await A.judgeAll(job('dot'), A.referenceOf(job('dot')), { between: async (i) => { seen.push(i); await settle(1); } });
  assert.ok(v.ok); assert.ok(seen.length >= v.tests.length - 1);
});

test('defaultTest and programOf do not read test inputs; initialState reads each test once', () => {
  const j = job('one-way-flow'), tests = testsOf(j);
  const before = A.defaultTest(j);
  A.programOf(j, j.reference);
  const a = A.initialState(j, tests[0]);
  assert.equal(A.initialState(j, tests[0]), a, 'kept');
  assert.equal(A.defaultTest(j), before);
  assert.equal(json(a), json(testRun(j, A.referenceOf(j), tests[0], { jobs: JOBS }).state), 'same memory as a run starts with');
});

// ------------------------------------------------------------------ 10. blocks inside blocks, pairs, until
test('nesting: SPECTRUM (pairs inside a repeat), TAKINGS, SUSPECT, MIXED UNITS run, size and show their inner steps', async () => {
  for (const id of ['spectrum', 'takings', 'suspect', 'precondition']) {
    const j = job(id), prog = A.referenceOf(j), main = A.mainName(j);
    const p = A.paletteOf(j);
    assert.equal(p.nesting, true, id); assert.deepEqual(p.nest, { holders: ['loop', 'repeat'], inner: ['loop', 'repeat'], depth: 1 });
    const outer = prog[main].findIndex((b) => (b.orders || []).some(A.isBlock));
    assert.ok(outer >= 0, `${id} holds a block`);
    const o = prog[main][outer].orders.findIndex(A.isBlock), inner = prog[main][outer].orders[o];
    // size: every step, and one more for each heading, also the inner one
    const flat = (orders) => orders.reduce((n, t) => n + (A.isBlock(t) ? 1 + flat(t.orders) : 1), 0);
    assert.equal(A.sizeOf(prog), prog[main].reduce((n, b) => n + (b.kind === 'once' ? 0 : 1) + flat(b.orders), 0), `${id}: size`);
    // variables set only inside the inner block are found
    const names = A.variablesOf(j, prog[main]).map((v) => v.name);
    for (const t of inner.orders.filter((x) => !A.isBlock(x))) { const r = A.checkStep(t); assert.ok(r.ok, `${id}: ${t}`); }
    assert.ok(Array.isArray(names));
    // a stop inside the inner block has a path of three and its place is found again
    const view = new A.TestView(j, prog, A.defaultTest(j));
    await view.ready;
    assert.equal(view.status, 'done', `${id}: ${view.fault?.message}`);
    let hit = null;
    for (let i = 0; i < Math.min(view.count, A.TestView.WINDOW); i++) { const f = await view.frame(i); if (A.pathOf(f.rec).length === 3) { hit = f; break; } }
    assert.ok(hit, `${id}: a stop inside the inner block`);
    assert.deepEqual(A.pathOf(hit.rec).slice(0, 2), [outer, o]);
    assert.ok(hit.rec.inner && Number.isInteger(hit.rec.inner.o));
    const place = { routine: hit.rec.routine, path: A.pathOf(hit.rec), pos: hit.rec.pos, innerPos: hit.rec.inner.pass };
    assert.equal(await view.find(place, hit.i), hit.i);
    const pv = await A.previewAt(j, prog, A.defaultTest(j), place);
    assert.ok(pv.frame, `${id}: preview of an inner step ${json(pv).slice(0, 100)}`);
    assert.deepEqual(A.pathOf(pv.frame.rec), place.path);
    // the cuts of both loops at that stop
    if (inner.kind === 'loop') {
      const c = A.cutOf(inner, hit.state, hit.rec);
      assert.ok(c && c.at === hit.rec.cuts, id);
      assert.ok(Object.values(c.modes).some((m) => m), `${id}: the inner loop cuts something`);
    }
    if (!HEAVY.has(id) && id !== 'precondition') { const v = await A.judgeAll(j, prog); assert.ok(v.ok, `${id}: ${v.message}`); }
  }
});

test('nesting: pairs words and cuts, nestProblem, until blocks (ROOT)', async () => {
  const sp = job('spectrum');
  const pair = A.paletteOf(sp).blocks.find((b) => b.block.how === 'pairs');
  assert.ok(pair && pair.inner, 'a loop over pairs is offered, and may go inside a block');
  const w = A.loopWords(sp, pair.block);
  assert.deepEqual([w.how, w.noun, w.over], ['pairs', 'pair of rows', 'the pairs of rows of A']);
  assert.equal(w.at(1, 4), 'rows 2 and 5');
  const view = new A.TestView(sp, A.referenceOf(sp), A.defaultTest(sp));
  await view.ready;
  const f = await view.frame(0);
  assert.equal(f.rec.cuts.A.mode, 'pairs'); assert.ok(Number.isInteger(f.rec.cuts.A.k2));
  assert.deepEqual(A.cutsAt(f.rec), f.rec.cuts); assert.deepEqual(A.cutsAt(null), {});
  // what may go inside what
  const tk = job('takings'), v = { kind: 'loop', of: 'v', how: 'rows', orders: [] }, wl = { kind: 'loop', of: 'w', how: 'rows', orders: [] };
  assert.equal(A.nestProblem(tk, v, wl), null);
  assert.match(A.nestProblem(tk, v, { ...v }), /already runs over the entries of v/);
  assert.doesNotMatch(A.nestProblem(tk, v, { ...v }), /pairs/, 'no loop over pairs to offer over a vector');
  assert.match(A.nestProblem(tk, { kind: 'once' }, wl), /Only a loop or a repeat can hold/);
  assert.match(A.nestProblem(tk, v, { kind: 'once', orders: [] }), /Only a loop or a repeat can go inside/);
  assert.match(A.nestProblem(tk, v, { ...wl, orders: [{ kind: 'repeat', times: 2, orders: [] }] }), /not three deep/);
  assert.equal(A.nestProblem(tk, { kind: 'repeat', times: 2 }, wl), null);
  assert.match(A.nestProblem(job('dot'), { kind: 'loop', of: 'x', how: 'rows' }, { kind: 'loop', of: 'y', how: 'rows', orders: [] }), /does not offer a block inside a block/);
  // until: ROOT's repeat blocks run until a stop if holds
  const rt = job('root'), prog = A.referenceOf(rt);
  assert.ok(prog.root.some(A.isUntil)); assert.ok(!A.isUntil({ kind: 'repeat', times: 3 })); assert.ok(!A.isUntil({ kind: 'loop' }));
  const until = A.paletteOf(rt).blocks.find((b) => b.label === 'repeat until');
  assert.ok(until && until.block.times === null && A.isUntil(until.block));
  assert.ok(!A.paletteOf(job('dot')).blocks.some((b) => A.isUntil(b.block)), 'only offered where the job offers it');
  assert.ok((await A.judgeAll(rt, prog)).ok);
  const b = prog.root.findIndex(A.isUntil);
  const rv = new A.TestView(rt, prog, 0); await rv.ready;
  const at = await rv.find({ routine: 'root', path: [b, 0] });
  assert.ok(at >= 0); assert.equal((await rv.frame(at)).rec.pass, 0);
  // ROOT's tests call its routine (a driver), so its stops are one call deep: find and previewAt still match
  const pv = await A.previewAt(rt, prog, 0, { routine: 'root', path: [b, 0] });
  assert.equal(pv.frame.i, at);
});

// ------------------------------------------------------------------ 11. every kind of fault reaches the screen
test('faults: every kind of API.md §7 gives kind, message, reason and place', async () => {
  const once = (...o) => ({ kind: 'once', orders: o });
  const faultIn = async (j, prog, i = 0) => {
    const v = new A.TestView(j, A.programOf(j, prog), i); await v.ready;
    assert.equal(v.status, 'fault', `${j.id}: ${v.error?.message ?? 'no fault'}`);
    const f = await v.frame(v.faultAt);
    assert.equal(v.faultAt, v.count - 1);
    assert.ok(f && f.fault); assert.deepEqual(f.fault, A.faultOf(v.fault));
    return f.fault;
  };
  const dot = job('dot'), e = job('eliminate'), seen = new Set();
  const check = (f, kind, path, reason) => {
    seen.add(f.kind);
    assert.equal(f.kind, kind, f.message);
    assert.ok(f.message && f.reason && f.detail, kind);
    assert.ok(!/^(it|step|block|in|inside|over|division) /.test(f.reason), `${kind}: the reason starts as a sentence: ${f.reason}`);
    if (path === null) assert.equal(f.place, null, kind); else assert.deepEqual(f.place.path, path, kind);
    if (reason) assert.match(f.reason, reason);
    if (f.place) assert.ok(!f.reason.startsWith('Step'), `${kind}: the reason leaves out the place`);
  };
  check(await faultIn(dot, [once('s = 1', 's = s / 0')]), 'arithmetic', [0, 1], /^Division by zero/);
  check(await faultIn(dot, [once('s = A.here')]), 'notation', [0, 0], /No array is called A/);
  check(await faultIn(dot, [once()]), 'notation', [0], /no steps/);
  check(await faultIn({ ...dot, limits: { registers: 1 } }, [once('a = 1', 'b = 2')]), 'registers', [0, 1], /registers/);
  check(await faultIn({ ...e, limits: { ...(e.limits || {}), calls: { backsolve: 0 } } }, e.reference), 'call-quota', [1, 0], /backsolve may be called 0 times/);
  const cyc = await faultIn({ ...dot, limits: { cyclesPerTest: 1 } }, dot.reference);
  check(cyc, 'cycle-cap', [1, 0], /limit of 1 cycles/); assert.equal(cyc.place.position, 0); assert.equal(cyc.place.at, 'at entry 1');
  check(await faultIn({ ...dot, limits: { stepsPerTest: 1 } }, dot.reference), 'step-cap', null, /step/);
  const dis = await faultIn(job('root'), [once('x = sqrt(a)')]);
  check(dis, 'disabled', [0, 0], /sqrt is switched off/); assert.equal(dis.place.routine, 'root');
  check(await faultIn({ ...dot, strict: true }, [once('s = sqrt(2)')]), 'not-offered', [0, 0], /^It uses sqrt/);
  const tv = job('three-vectors'), tvMain = A.referenceOf(tv)[A.mainName(tv)];
  const tb = tvMain.findIndex((b) => b.orders.some((t) => typeof t === 'string' && /\bA \*/.test(t)));
  const firstProduct = [tb, tvMain[tb].orders.findIndex((t) => typeof t === 'string' && /\bA \*/.test(t))]; // the first step working out A * …
  check(await faultIn({ ...tv, natives: { ...tv.natives, apply: undefined }, limits: { ...tv.limits, calls: undefined } }, tv.reference), 'no-operator', firstProduct, /supplies no apply/);
  check(await faultIn(job('turn'), { givens: [once('c, s = givens(a, b)')], rotate: [] }), 'depth', [0, 0], /without end/);
  // runaway: a repeat until that never stops, with no cycle cap (a million passes)
  const free = { ...dot, limits: undefined, maxCost: undefined };
  const run = testRun(free, A.programOf(free, [{ kind: 'repeat', times: null, orders: ['stop if 1 < 0', 's = 1'] }]), testsOf(dot)[0], { jobs: JOBS });
  run.finish();
  check(A.faultOf(run.fault), 'runaway', [0], /without stopping/);
  // cancelled: a run stopped from outside has no place
  const c = plain(dot, A.referenceOf(dot), 0); c.advance({ stops: 1 }); c.cancel();
  check(A.faultOf(c.fault), 'cancelled', null, /stopped/);
  assert.deepEqual([...seen].sort(), ['arithmetic', 'call-quota', 'cancelled', 'cycle-cap', 'depth', 'disabled', 'no-operator', 'not-offered', 'notation', 'registers', 'runaway', 'step-cap']);
});

test('faults: inside a block inside a block, inside a tile, in a verdict and before running', async () => {
  const tk = job('takings'), ref = structuredClone(tk.reference);
  const b = ref.findIndex((x) => (x.orders || []).some(A.isBlock)), o = ref[b].orders.findIndex(A.isBlock);
  ref[b].orders[o].orders.splice(1, 0, 'old = old + t / 0');
  const v = new A.TestView(tk, A.programOf(tk, ref), 0); await v.ready;
  const f = (await v.frame(v.faultAt)).fault;
  assert.deepEqual(f.place.path, [b, o, 1]); assert.deepEqual(f.place.inner, { step: 1, position: 0, pass: 0, at: 'at entry 1' });
  assert.match(f.message, /inside the loop over/); assert.doesNotMatch(f.reason, /inside the loop/);
  // the place previewAt gives for that step: the fault, with memory as the step met it
  const pv = await A.previewAt(tk, A.programOf(tk, ref), 0, { routine: f.place.routine, path: f.place.path });
  assert.ok(pv.fault && !pv.frame, 'a step that faults is not shown as passing'); assert.deepEqual(pv.info.place.path, [b, o, 1]); assert.ok(pv.before);
  // inside a tile: placed at the player's step that called it, the tile in the trail
  const e = job('eliminate');
  const t = new A.TestView(e, A.programOf(e, [{ kind: 'once', orders: ['A = 0', 'backsolve(A, b, x)'] }]), 0); await t.ready;
  const tf = A.faultOf(t.fault);
  assert.deepEqual([tf.kind, tf.place.path, tf.trail], ['arithmetic', [0, 1], ['backsolve']]);
  assert.match(tf.reason, /^Inside backsolve/);
  // a verdict's fault (plain object) gives the same
  const verdict = (await A.judgeAll(e, A.programOf(e, [{ kind: 'once', orders: ['A = 0', 'backsolve(A, b, x)'] }]))).tests.find((x) => x.fault);
  const vf = A.faultOf(verdict.fault);
  assert.deepEqual([vf.kind, vf.place.path, vf.trail], ['arithmetic', [0, 1], ['backsolve']]);
  // problemsOf entries (what a strict job would refuse), before running
  const strict = { ...job('dot'), strict: true };
  const probs = A.problemsOf(strict, A.programOf(strict, [{ kind: 'once', orders: ['s = sqrt(2)'] }]));
  assert.ok(probs.length);
  const pf = A.faultOf(probs[0]);
  assert.equal(pf.kind, 'not-offered'); assert.deepEqual(pf.place.path, [0, 0]);
  assert.equal(A.faultOf(null), null);
});

// ------------------------------------------------------------------ 12. opening a call
test('callsAt / openCall: a tile call opens as a view of its own, also one inside another; supplied ones do not', async () => {
  const e = job('eliminate'), view = new A.TestView(e, A.referenceOf(e), 0);
  await view.ready;
  let at = -1;
  for (let i = 0; i < view.count && at < 0; i++) if ((await view.callsAt(i)).length) at = i;
  assert.ok(at >= 0);
  const [call] = await view.callsAt(at);
  assert.deepEqual([call.which, call.name, call.opens, call.why], [0, 'backsolve', true, '']);
  const cv = view.openCall(at, 0);
  assert.ok(cv instanceof A.CallView && cv instanceof A.TestView);
  await cv.ready;
  assert.deepEqual([cv.name, cv.routine, cv.stop, cv.which, cv.parent], ['backsolve', 'backsolve', at, 0, view]);
  assert.equal(cv.status, 'done'); assert.ok(cv.count > 0); assert.deepEqual(cv.results, []);
  assert.ok(cv.start && Object.keys(cv.start.arrays).length);
  const c0 = await cv.frame(0);
  assert.equal(c0.rec.routine, 'backsolve');
  assert.equal(await cv.find({ routine: 'backsolve', path: A.pathOf(c0.rec), pos: c0.rec.pos }), 0, 'find works inside an opened call');
  assert.equal(view.openCall(at, 5), null, 'no such call');
  assert.equal(view.openCall(0, 0), null, 'no call at that stop');
  // one inside another: one-way-flow's arnoldi calls norm
  const o = job('one-way-flow'), ov = new A.TestView(o, A.referenceOf(o), 0);
  await ov.ready;
  const k = (await ov.callsAt(0)).findIndex((c) => c.opens);
  assert.ok(k >= 0);
  const arn = ov.openCall(0, (await ov.callsAt(0))[k].which);
  await arn.ready;
  assert.ok(arn.results.length && arn.results.every((r) => r.name && typeof r.text === 'string'));
  let inner = -1;
  for (let i = 0; i < 12 && inner < 0; i++) if ((await arn.callsAt(i)).length) inner = i;
  assert.ok(inner >= 0, 'arnoldi calls something');
  const deeper = arn.openCall(inner, 0);
  await deeper.ready;
  assert.equal(deeper.parent, arn); assert.equal(deeper.status, 'done');
  assert.deepEqual(deeper.results.map((r) => r.name), deeper.opened.call.returns);
  // supplied: listed with opens false and the reason; openCall gives null; tilesOf says opens false
  const cu = job('curve'), cuv = new A.TestView(cu, A.referenceOf(cu), 0);
  await cuv.ready;
  let sup = null;
  for (let i = 0; i < Math.min(cuv.count, 20) && !sup; i++) { const c = (await cuv.callsAt(i)).find((x) => !x.opens); if (c) sup = { i, c }; }
  assert.ok(sup, 'curve calls a supplied program');
  assert.match(sup.c.why, /is supplied with the job/);
  assert.equal(cuv.openCall(sup.i, sup.c.which), null);
  assert.equal(A.tilesOf(cu).find((t) => t.name === sup.c.name).opens, false);
});

test('draftOf: empty blocks and an until without its stop run quietly; paths and the finished program unchanged', async () => {
  const tk = job('takings'), ref = A.referenceOf(tk);
  assert.deepEqual(A.draftOf(ref), ref);   // nothing to fill in: the same program
  const run = async (j, p) => { const v = new A.TestView(j, p, A.defaultTest(j)); await v.ready; return v; };
  // an empty loop inside the loop over v: the real program faults before its first step, the draft runs
  const p = structuredClone(ref); p.main[1].orders.push({ kind: 'loop', of: 'w', how: 'rows', dir: 'fwd', range: 'all', orders: [] });
  p.main.push({ kind: 'once', orders: [] });
  assert.equal((await run(tk, p)).status, 'fault');
  const d = A.draftOf(p);
  assert.equal(d.main.length, p.main.length); assert.equal(d.main[1].orders.length, p.main[1].orders.length);
  const v = await run(tk, d);
  assert.equal(v.status, 'done'); assert.equal(v.count, (await run(tk, ref)).count);   // the idle blocks cost nothing
  // a repeat until without its own stop: the draft runs its steps once
  const rt = job('root'), r = structuredClone(A.referenceOf(rt));
  r.root[1].orders.shift();
  assert.equal((await run(rt, r)).status, 'fault');
  assert.equal(A.draftOf(r).root[1].times, 1);
  assert.notEqual((await run(rt, A.draftOf(r))).fault?.message, (await run(rt, r)).fault?.message);
  assert.equal(A.draftOf(A.referenceOf(rt)).root[1].times, null);
});

test('callsIn: the programs a step calls, in order; built-in functions and bad text give none', () => {
  assert.deepEqual(A.callsIn('x = norm(u) + backsolve(H, g, y) * abs(s)'), ['norm', 'backsolve']);
  assert.deepEqual(A.callsIn('c, s = jacobiRotation(A.here, A.cross, A.there)'), ['jacobiRotation']);
  assert.deepEqual(A.callsIn('s = max(abs(x))'), []);
  assert.deepEqual(A.callsIn('x = = ('), []);
});

test('cutsFor: the cuts worked out for composing match the cuts the run records, also in blocks inside blocks and loops over pairs', async () => {
  for (const id of ['takings', 'spectrum', 'standing-order']) {
    const j = job(id), prog = A.referenceOf(j), v = new A.TestView(j, prog, A.defaultTest(j));
    await v.ready;
    let n = 0;
    for (let i = 0; i < Math.min(v.count, 60); i++) {
      const f = await v.frame(i), r = f.rec;
      if (!r || !r.cuts) continue;
      const path = A.pathOf(r), outer = prog[r.routine][path[0]];
      const levels = [{ blk: outer, pos: r.pos }];
      if (r.inner && path.length > 2) levels.push({ blk: outer.orders[path[1]], pos: r.inner.pass });
      const got = A.cutsFor(levels, f.state), want = Object.fromEntries(Object.entries(r.cuts).filter(([, c]) => c && c.mode));
      // a driver's state also holds the arrays the routine does not see: compare those it does
      assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, got[k]])), want, `${id} stop ${i}`);
      n++;
    }
    assert.ok(n > 0, `${id}: some stops inside loops`);
  }
  assert.deepEqual(A.cutsFor([], null), {});
});

// ------------------------------------------------------------------ every reference can be built from the palette
// A loop over a vector is offered once per length (tiles.js loopOptions: "columns of the same length are cut
// together, so one stands for all"), so these reference loops have no tile of their own: the player builds the
// same loop over the offered vector of that length, which cuts every array the same way (checked below: the
// judged verdict is the same). Not an adapter fault: offeredOf(job).loops.over does not list them either.
const REF_STAND_INS = [
  { id: 'suspect', routine: 'cond', at: [4], of: 'x', standIn: 'p' },
  { id: 'precondition', routine: 'pcg', at: [1], of: 'z', standIn: 'f' },
  { id: 'precondition', routine: 'pcg', at: [3, 5], of: 'z', standIn: 'f' },
];
test('reference blocks: every block of every published reference (inner ones too) is a block tile of its routine, ranges only where offered', async () => {
  const vecOf = (j, routine, name) => (A.routinesOf(j).find((r) => r.name === routine)?.params || j.params).find((p) => p.name === name)?.kind === 'vec';
  const fits = (j, routine, b, t) => {
    if (b.kind !== t.kind) return false;
    if (b.kind === 'repeat') return A.isUntil(b) === A.isUntil(t);
    if (b.kind !== 'loop') return true;
    const how = (h) => (vecOf(j, routine, b.of) && (h === 'rows' || h === 'entries') ? 'rows' : h);
    return b.of === t.of && how(b.how) === how(t.how);
  };
  const missing = [];
  let n = 0;
  for (const e of A.PUBLISHED) {
    const j = job(e.id);
    if (!j) continue;
    const pal = A.paletteOf(j), ref = A.referenceOf(j);
    for (const [routine, sheet] of Object.entries(ref)) {
      const tiles = (pal.routines[routine] || pal.blocks).map((t) => ({ ...t.block, inner: t.inner }));
      sheet.forEach((b, bi) => {
        n++;
        if (!tiles.some((t) => fits(j, routine, b, t))) missing.push({ id: e.id, routine, at: [bi], of: b.of });
        if (b.range && b.range !== 'all') assert.ok(pal.ranges, `${e.id} ${routine} block ${bi + 1}: range ${b.range} and the job offers no ranges`);
        (b.orders || []).forEach((o, oi) => {
          if (!A.isBlock(o)) return;
          n++;
          assert.ok(pal.nest && pal.nest.inner.includes(o.kind), `${e.id} ${routine} block ${bi + 1} step ${oi + 1}: a ${o.kind} inside a block, and the palette nests none`);
          assert.equal(A.nestProblem(j, b, o, routine), null, `${e.id} ${routine} block ${bi + 1} step ${oi + 1}`);
          if (!tiles.some((t) => t.inner && fits(j, routine, o, t))) missing.push({ id: e.id, routine, at: [bi, oi], of: o.of });
          if (o.range && o.range !== 'all') assert.ok(pal.ranges, `${e.id} ${routine} block ${bi + 1} step ${oi + 1}: range ${o.range}`);
        });
      });
    }
  }
  assert.ok(n > 100, `${n} blocks looked at`);
  assert.deepEqual(missing, REF_STAND_INS.map(({ id, routine, at, of }) => ({ id, routine, at, of })), 'reference blocks with no tile (update REF_STAND_INS)');
  // the stand-in is on the palette and gives the same verdict
  for (const id of new Set(REF_STAND_INS.map((s) => s.id))) {
    const j = job(id), ref = A.referenceOf(j), sub = structuredClone(ref);
    for (const s of REF_STAND_INS.filter((x) => x.id === id)) {
      const blk = s.at.length === 1 ? sub[s.routine][s.at[0]] : sub[s.routine][s.at[0]].orders[s.at[1]];
      assert.equal(blk.of, s.of); blk.of = s.standIn;
      assert.ok(A.paletteOf(j).routines[s.routine].some((t) => t.block.kind === 'loop' && t.block.of === s.standIn), `${id}: ${s.standIn} is offered`);
    }
    assert.deepEqual(A.problemsOf({ ...j, strict: true }, sub), []);
    const [a, b] = [await A.judgeAll(j, ref), await A.judgeAll(j, sub)];
    assert.ok(a.ok && b.ok, id);
    assert.deepEqual(b.tests.map((t) => [t.time, t.error]), a.tests.map((t) => [t.time, t.error]), `${id}: the stand-in loop runs the same`);
  }
});

test('problemsOf: every published reference uses only what its job offers (signs, functions, parts, tiles, loops), strict or not', () => {
  for (const e of A.PUBLISHED) {
    const j = job(e.id);
    if (!j) continue;
    const ref = A.referenceOf(j);
    assert.deepEqual(A.problemsOf(j, ref).map((p) => p.message), [], e.id);
    assert.deepEqual(A.problemsOf({ ...j, strict: true }, ref).map((p) => p.message), [], `${e.id} (strict)`);
  }
  // and problemsOf does find something when it is there (a switched-off function)
  const sd = job('small-difference'), bad = A.programOf(sd, { excess: [{ kind: 'once', orders: ['e = wide(x)'] }] });
  assert.deepEqual(A.problemsOf(sd, bad).map((p) => p.kind), ['disabled']);
});

// ------------------------------------------------------------------ fault kinds the published jobs can produce
// The shortest program for each, on the job's default test (checked to fault so on the screen's TestView too).
const FAULT_CASES = [
  { kind: 'registers', id: 'three-vectors', program: { lanczos: [{ kind: 'once', orders: ['z = A * b'] }] }, path: [0, 0], limit: 'registers', reason: /^Not enough registers: the temporary z, a column of \d+, would take \d+ numbers, and this job's machine has 16 registers beyond its memory/ },
  { kind: 'call-quota', id: 'span', program: { arnoldi: [{ kind: 'once', orders: ['lam = dominant(A, b)'] }] }, path: [0, 0], limit: 'calls', reason: /^Inside dominant \(step 1 of the repeat block, on pass 4\): at most 3 products with A \(calls of apply\) are allowed in one test, and this is number 4$/, broken: 'This test allows at most 3 products with A, and the program asked for more.' },
  { kind: 'step-cap', id: 'near-one', program: { near: [{ kind: 'repeat', times: 101, orders: ['x = 1'] }] }, path: null, limit: 'steps', reason: /^Over the step limit for this job: at most 100 steps on this test$/, broken: 'Over the step limit for this job: at most 100 steps on this test.' },
  { kind: 'depth', id: 'small-difference', program: { excess: [{ kind: 'once', orders: ['e = excess(x)'] }] }, path: [0, 0], limit: null, reason: /^Programs call each other without end$/ },
  { kind: 'notation', id: 'downhill', program: { steepestDescent: [{ kind: 'once', orders: ['jacobi(A, f, u, r)'] }] }, path: [0, 0], limit: null, reason: /^jacobi takes 3 things here: A, f, u\. Its working array r is its own and is not passed$/ },
  { kind: 'disabled', id: 'small-difference', program: { excess: [{ kind: 'once', orders: ['e = wide(x)'] }] }, path: [0, 0], limit: 'disabled', reason: /^wide is switched off in this job$/, broken: 'wide is switched off in this job.' },
];
test('fault kinds from published jobs: registers, call quota, step cap, depth, a call listing a working array, a switched-off function', async () => {
  for (const c of FAULT_CASES) {
    const j = job(c.id), i = A.defaultTest(j), program = A.programOf(j, c.program), name = `${c.kind} on ${c.id}`;
    assert.ok(!j.hidden, `${c.id} is playable`);
    const v = new A.TestView(j, program, i);
    await v.ready;
    assert.equal(v.status, 'fault', name);
    const f = A.faultOf(v.fault);
    assert.equal(f.kind, c.kind, name);
    assert.match(f.reason, c.reason, name);
    assert.deepEqual(f.place?.path ?? null, c.path, name);
    if (c.path) assert.equal(f.place.routine, A.mainName(j), name);
    const r = plain(j, program, i); r.finish();
    const verdict = r.verdict(), b = A.brokenText(verdict);
    assert.equal(verdict.fault.kind, c.kind, name);
    assert.equal(b.limit, c.limit, name);
    if (c.broken) assert.equal(b.text, c.broken, name);
    else assert.ok(b.text.includes(f.reason.replace(/^./, (x) => x.toLowerCase())) || b.text.includes(f.reason), `${name}: ${b.text}`);
    assert.doesNotMatch(b.text, /undefined|\[object|NaN/, name);
  }
});

// ------------------------------------------------------------------ switched-off blocks no published job switches off
test('switched-off blocks (nesting, pairs, until): no published job switches them off; a copy that does faults "disabled", in plain words, at the block', () => {
  for (const e of A.PUBLISHED) for (const k of ['nesting', 'pairs', 'until']) assert.ok(!(job(e.id)?.disabled || []).includes(k), `${e.id} switches off ${k}: give it a real case`);
  const cases = [
    { id: 'spectrum', key: 'pairs', reason: 'A loop over pairs is switched off in this job', path: [0, 0] },
    { id: 'root', key: 'until', reason: 'A repeat until is switched off in this job', path: [1] },
    { id: 'precondition', key: 'nesting', reason: 'A block inside a block is switched off in this job', path: [3, 5] },
    { id: 'takings', key: 'nesting', reason: 'A block inside a block is switched off in this job', path: [1, 1] },
  ];
  for (const c of cases) {
    const j0 = job(c.id), j = { ...j0, disabled: [...(j0.disabled || []), c.key] }, ref = A.referenceOf(j0), i = A.defaultTest(j0);
    const r = plain(j, ref, i); r.finish();
    const f = A.faultOf(r.fault), name = `${c.id} without ${c.key}`;
    assert.equal(f.kind, 'disabled', name);
    assert.equal(f.reason, c.reason, name);
    assert.deepEqual(f.place.path, c.path, name);
    assert.match(f.message, new RegExp(`: ${c.reason.replace(/^A/, 'a')}$`), name);
    const verdict = r.verdict(), b = A.brokenText(verdict);
    assert.equal(verdict.broken, 'disabled', name);
    assert.deepEqual(b, { limit: 'disabled', text: `${c.reason}.` }, name);
    // the same through a verdict-shaped fault (no Run): still a sentence
    const again = A.brokenText({ ok: false, fault: { kind: 'disabled', message: f.message, detail: f.detail, where: r.fault.where }, quotas: {} });
    assert.equal(again.text, `${c.reason}.`, name);
    // and problemsOf says so before running, with kind disabled
    assert.ok(A.problemsOf(j, ref).length > 0 && A.problemsOf(j, ref).every((p) => p.kind === 'disabled'), name);
  }
});

// ------------------------------------------------------------------ join-ups: one wording, positions, counts
test('sentence: one wording for faults everywhere: digits grouped, a capital unless a name starts it, a full stop', () => {
  assert.equal(A.sentence('on pass 40001: over the limit of 40000 cycles for one test'), 'On pass 40,001: over the limit of 40,000 cycles for one test.');
  assert.equal(A.sentence('x is 0.00012345 and 1.5e-12345 and a12345'), 'x is 0.00012345 and 1.5e-12345 and a12345.');
  assert.equal(A.sentence('sqrt is switched off in this job'), 'sqrt is switched off in this job.');
  assert.equal(A.sentence('jacobi takes 3 things here: A, f, u'), 'jacobi takes 3 things here: A, f, u.');
  assert.equal(A.sentence('over the limit.'), 'Over the limit.');
  assert.equal(A.sentence(''), '');
});

test('faultOf: a repeat gives its pass as position and pass; short has only the position of the step\'s own block', async () => {
  const root = job('root'), ri = A.defaultTest(root);
  const p = structuredClone(A.referenceOf(root)); p.root[1].orders[0] = 'stop if b < 0';
  const v = new A.TestView(root, p, ri); await v.ready;
  const F = A.faultOf(v.fault);
  assert.deepEqual([F.place.path, F.place.position, F.place.pass, F.place.at], [[1, 2], 300, 300, 'on pass 301']);
  assert.match(A.sentence(F.short), /^On pass 301: overflow: .*\.$/);
  assert.match(F.message, /^In root, step 3 of the repeat block, on pass 301: overflow/);
  // a step inside a block inside a block: only the inner position in front (the outer one is on its block)
  const tk = job('takings'), q = structuredClone(A.referenceOf(tk)); q.main[1].orders[1].orders[0] = 'old = w.here / 2';
  const r = plain(tk, q, A.defaultTest(tk)); r.finish();
  assert.equal(A.sentence(A.faultOf(r.fault).short), 'At entry 1: division is switched off in this job.');
});

test('loopWords count: singular and plural, pairs of rows too', () => {
  const sp = job('spectrum'), pairs = A.loopWords(sp, A.referenceOf(sp).spectrum[0].orders[0]);
  assert.deepEqual([pairs.count(1), pairs.count(3)], ['1 pair of rows', '3 pairs of rows']);
  const tk = job('takings'), ent = A.loopWords(tk, A.referenceOf(tk).main[1]);
  assert.deepEqual([ent.count(1), ent.count(1105)], ['1 entry', '1,105 entries']);
});

test('needOf / draftNeed: the first unfinished block, outer before inner, with the note the block shows', () => {
  const ref = A.referenceOf(job('root'));
  assert.equal(A.draftNeed(ref), null);
  const p = structuredClone(ref);
  p.root.splice(3, 0, { kind: 'repeat', times: null, orders: ['b = b'] });
  assert.deepEqual(A.draftNeed(p), { routine: 'root', path: [3], note: A.needOf(p.root[3])[0] });
  assert.match(A.draftNeed(p).note, /stop if/);
  p.root[3].orders = [];
  assert.match(A.draftNeed(p).note, /no steps yet/);
  const tk = structuredClone(A.referenceOf(job('takings')));
  tk.main[1].orders[1].orders = [];
  assert.deepEqual(A.draftNeed(tk).path, [1, 1]);
});

test('tables: the count over the tolerance and the worst rows are of every value, not of the rows kept (NO DIVIDER, x = 1)', async () => {
  const j = job('no-divider'), i = testsOf(j).findIndex((t) => t.name === 'every a');
  const program = A.programOf(j, { [A.mainName(j)]: [{ kind: 'once', orders: ['x = 1'] }] });
  // the engine: worked out before thinning
  const r = plain(j, program, i); r.finish();
  const t = r.verdict().table;
  assert.equal(t.total, 9001);
  assert.ok(t.rows.length < t.total);
  assert.equal(t.over, 8997);
  assert.equal(t.rows.filter((x) => Math.abs(x.error) > j.tol).length < t.over, true);
  assert.equal(t.worst.length, 8);
  assert.deepEqual(t.worst.map((x) => x.error), [...t.worst.map((x) => x.error)].sort((a, b) => Math.abs(b) - Math.abs(a)));
  assert.equal(t.worst[0].error, 9);
  // the adapter passes them on
  const T = A.tableOf(r.verdict());
  assert.equal(T.over, 8997);
  assert.equal(T.worstRows[0], T.worst);
  assert.equal(T.worst.error, 9);
  // an old verdict without them: over unknown (null), the worst from the kept rows
  const old = A.tableOf({ table: { total: 10, rows: [{ error: 0.1 }, { error: -0.5 }, { error: 0.2 }] } });
  assert.deepEqual([old.over, old.worstRows.map((x) => x.error)], [null, [-0.5, 0.2, 0.1]]);
});

test('TestView.frame: scrubbing back across a window boundary keeps every stop\'s record (NEAR ONE, x = 2 - a)', async () => {
  const j = job('near-one'), i = testsOf(j).findIndex((t) => t.name === 'every a');
  const v = new A.TestView(j, A.programOf(j, { [A.mainName(j)]: [{ kind: 'once', orders: ['x = 2 - a'] }] }), i);
  await v.ready;
  assert.ok(v.count > 400);
  for (const k of [400, 320, 319, 318, 319, 0, 239, 240, 241, 240]) {
    const f = await v.frame(k);
    assert.ok(f && f.state, `frame ${k}`);
    assert.ok(f.rec && f.rec.i === k, `frame ${k} has its record`);
  }
  const s = await v.frame(-1);
  assert.ok(s && s.state && s.rec === null, 'the start has memory and no record');
});

test('openCall: the call is kept as it was handed, so the stops inside it are the engine\'s and seeking never runs the program around it again (ONE-WAY FLOW, arnoldi)', async () => {
  const { openCall: engineOpenCall } = await import('../src/frames/run.js');
  const o = job('one-way-flow'), ti = testsOf(o).findIndex((t) => t.name === 'eddy 6, corners');
  assert.ok(ti >= 0);
  const view = new A.TestView(o, A.referenceOf(o), ti, { tape: true });
  await view.ready;
  let at = -1, which = -1;
  for (let i = 0; i < view.count && at < 0; i++) { const c = (await view.callsAt(i)).find((x) => x.name === 'arnoldi'); if (c) { at = i; which = c.which; } }
  assert.ok(at >= 0, 'a stop calls arnoldi');
  // from here on, count every run of the program around the call
  let outer = 0;
  const runner = view.runner.bind(view);
  view.runner = (...a) => { outer++; return runner(...a); };
  const cv = view.openCall(at, which);
  await cv.ready;
  assert.equal(cv.status, 'done');
  assert.ok(cv.count > 2 * A.TestView.WINDOW, `arnoldi makes ${cv.count} stops, more than two windows`);
  // the engine's own openCall (it runs the program around the call again) gives the same records and memory
  const ref = (s) => {
    const r = engineOpenCall((t) => runner(t, null), at, { which, trace: { from: s, max: 1, maxCells: 200000 } });
    r.advance({ stops: s + 1 });
    const out = { rec: r.trace.at(s), state: r.trace.stateAt(s) };
    r.cancel();
    return out;
  };
  const stops = [0, 7, cv.count - 1, Math.floor(cv.count / 2), 3, cv.count - 2];
  const want = new Map(stops.map((s) => [s, ref(s)]));
  outer = 0;
  for (const s of stops) {
    const f = await cv.frame(s);
    assert.ok(f && f.rec && f.rec.i === s, `stop ${s} inside arnoldi`);
    assert.equal(f.rec.routine, 'arnoldi');
    assert.deepEqual(f.rec, want.get(s).rec, `record at stop ${s}`);
    assert.deepEqual(f.state, want.get(s).state, `memory after stop ${s}`);
  }
  const far = await cv.tapeOf(cv.count - 1, 20);
  assert.ok(far.total > 0 && far.entries.length > 0, 'the tape of the last stop inside the call');
  let inner = -1;
  for (let i = 0; i < 12 && inner < 0; i++) if ((await cv.callsAt(i)).length) inner = i;
  assert.ok(inner >= 0, 'arnoldi calls something');
  const deeper = cv.openCall(inner, 0);
  await deeper.ready; await deeper.frame(deeper.count - 1);
  assert.equal(deeper.status, 'done');
  assert.equal(outer, 0, 'seeking, the tape, calls and a call inside the call never run the program around arnoldi again');
  // opened without callsAt first: the program runs to the stop once, at the opening, and the stops are the same
  const v2 = new A.TestView(o, A.referenceOf(o), ti);
  await v2.ready;
  const cold = v2.openCall(at, which);
  await cold.ready;
  assert.equal(cold.count, cv.count);
  assert.deepEqual((await cold.frame(cv.count - 1)).rec, want.get(cv.count - 1).rec);
});

// ------------------------------------------------------------------ a fresh or half-written program (screen.js, tests.js)
test('IdleView: every published job opens on its start without running; resultNeed says what a begun program lacks', async () => {
  for (const { id } of PUBLISHED) {
    const j = job(id), v = new A.IdleView(j, A.programOf(j, null), A.defaultTest(j));
    await v.ready;
    assert.equal(v.status, 'idle', id);
    assert.ok(v.start, `${id}: the test's start is shown`);
    assert.equal(v.fault, null, `${id}: no fault`);
  }
  const turn = job('turn'), root = job('root');
  assert.equal(A.resultNeed(turn, A.programOf(turn, null)), null, 'nothing written: nothing to say');
  const half = { givens: [{ kind: 'once', orders: ['c = a / b'] }], rotate: [] };
  assert.equal(A.resultNeed(turn, half)?.routine, 'rotate');
  assert.equal(A.resultNeed(turn, half)?.name, null);
  const r = A.resultNeed(root, { root: [{ kind: 'once', orders: ['t = a'] }] });
  assert.equal(r?.routine, 'root'); assert.equal(r?.name, 'r');
  assert.equal(A.resultNeed(root, A.referenceOf(root)), null, 'the reference lacks nothing');
  assert.equal(A.resultNeed(job('dot'), { dot: [{ kind: 'once', orders: ['s = 0'] }] }), null, 'not a driver job: the run itself judges');
});

test('a repeat with no count yet: needs a count, runs 0 times in the draft, and the engine takes it as stored', async () => {
  const blk = { kind: 'repeat', times: 0, unset: true, orders: ['s = s + 1'] };
  assert.ok(A.countUnset(blk));
  assert.ok(!A.countUnset({ ...blk, unset: undefined }), 'a given count');
  assert.ok(!A.countUnset({ ...blk, times: null }), 'an until has no count to give');
  assert.equal(A.needOf(blk)?.[1], null, 'a note only: the engine has nothing against it');
  const program = { dot: [{ kind: 'once', orders: ['s = 0'] }, { kind: 'loop', of: 'x', how: 'each', dir: 'fwd', range: 'all', orders: [{ ...blk }] }] };
  assert.deepEqual(A.unsetCount(program), { routine: 'dot', path: [1, 0] });
  assert.deepEqual(A.draftNeed(program)?.path, [1, 0]);
  assert.equal(A.unsetCount({ dot: [{ kind: 'once', orders: ['s = 0'] }] }), null);
  const j = job('dot'), p = { dot: [{ kind: 'once', orders: ['s = 0'] }, { kind: 'repeat', times: 0, unset: true, orders: ['s = s + 1'] }] };
  const v = new A.TestView(j, A.draftOf(p), 0);
  await v.ready;
  assert.notEqual(v.status, 'error', 'the stored form runs');
  assert.ok(!v.fault || !/times|count/i.test(v.fault.message || ''), 'times 0 is a count the engine takes');
});
