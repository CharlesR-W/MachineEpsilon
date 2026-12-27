// The Frames adapter (src/ui/frames-adapter.js): the one bridge between the screens and src/frames/.
// No DOM; real jobs. Run alone: node --test test/frames-adapter.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import * as A from '../src/ui/frames-adapter.js';
import { JOBS, MAIN_LINE } from '../src/frames/jobs.js';
import { testRun, testsOf } from '../src/frames/judge.js';
import { tokenize } from '../src/frames/lang.js';

const job = (id) => A.frameJob(id);
const HEAVY = new Set(['one-way-flow', 'short-memory', 'many-shifts', 'span', 'best-in-span', 'three-vectors', 'staircase']);
const stepsOf = (program) => Object.values(program).flatMap((sheet) => sheet.flatMap(function walk(b) { return (b.orders || []).flatMap((o) => (A.isBlock(o) ? walk(o) : [o])); }));
const json = (x) => JSON.stringify(x);

// ------------------------------------------------------------------ 1. the published list
test('publishedList: every Frames job, main line first in order, chapters 9 and 10 hidden, old-only jobs last', () => {
  const list = A.publishedList();
  assert.equal(list.length, JOBS.length);
  assert.deepEqual(list.slice(0, MAIN_LINE.length).map((e) => e.id), MAIN_LINE);
  assert.ok(list.slice(0, MAIN_LINE.length).every((e) => e.main) && list.slice(MAIN_LINE.length).every((e) => !e.main));
  assert.ok(list.every((e) => e.frames === true && typeof e.title === 'string' && Number.isInteger(e.chapter)));
  for (const e of list) assert.equal(e.hidden, e.chapter === 9 || e.chapter === 10 || !!job(e.id).hidden, e.id);
  assert.ok(list.some((e) => e.hidden) && list.some((e) => !e.hidden));
  assert.equal(new Set(list.map((e) => e.id)).size, list.length);
  assert.deepEqual(A.mainLine().map((j) => j.id), MAIN_LINE);
});

test('publishedList: old-only jobs are appended with frames:false; known ids are not duplicated', () => {
  const old = [{ id: 'dot', chapter: 0, title: 'OLD DOT' }, { id: 'old-a', chapter: 3, title: 'A' }, { id: 'old-b', chapter: 9, title: 'B' }, { id: 'old-c', chapter: 2, title: 'C', hidden: true }];
  const list = A.publishedList(old);
  assert.equal(list.length, JOBS.length + 3);
  assert.deepEqual(list.slice(JOBS.length).map((e) => e.id), ['old-a', 'old-b', 'old-c']);
  assert.ok(list.slice(JOBS.length).every((e) => e.frames === false && e.main === false));
  assert.deepEqual(list.slice(JOBS.length).map((e) => e.hidden), [false, true, true]);
  assert.equal(list.find((e) => e.id === 'dot').title, 'DOT');
  assert.equal(new Set(list.map((e) => e.id)).size, list.length);
  assert.equal(A.publishedList(old.concat(old)).length, JOBS.length + 3, 'an old job listed twice appears once');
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
  assert.equal(mine.find((t) => t.name === 'backsolve').call, 'backsolve(A, b, x)');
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
    assert.ok(Array.isArray(t.hints));
    assert.equal(t.no === '', !A.isMain(j.id), j.id);
    const g = A.targetsOf(j);
    assert.deepEqual(Object.keys(g), ['size', 'time', 'perTest']);
    for (const v of Object.values(g)) assert.ok(v === null || (typeof v === 'number' && v > 0), j.id);
    const w = A.viewsOf(j);
    assert.deepEqual(Object.keys(w), ['tape', 'drift']); assert.equal(typeof w.tape, 'boolean');
  }
  assert.equal(A.targetsOf(e).perTest, e.limits?.cyclesPerTest ?? e.maxCost ?? null);
  assert.deepEqual(A.viewsOf({ chapter: 5 }), { tape: false, drift: false });
  assert.deepEqual(A.viewsOf({ chapter: 0 }), { tape: true, drift: true });
  assert.deepEqual(A.viewsOf({ chapter: 5, views: ['tape'] }), { tape: true, drift: false });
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

test('TestView.frame: start state, windows, out of range', async () => {
  const j = job('one-way-flow'), prog = A.referenceOf(j);
  const view = new A.TestView(j, prog, 0);
  await view.ready;
  assert.ok(view.count > TestViewWindow() , `needs a run longer than one window (got ${view.count})`);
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
  const j = job('one-way-flow');
  const view = new A.TestView(j, A.referenceOf(j), 0);
  const pending = view.frame(300);
  view.cancel();
  assert.equal(await pending, null);
  await view.ready;
  assert.equal(await view.frame(0), null);
  assert.equal(await view.find({ routine: 'gcr', path: [0, 0] }), -1);
  assert.doesNotThrow(() => view.cancel());
  const v2 = new A.TestView(j, A.referenceOf(j), 0);
  await v2.ready; v2.cancel();
  assert.equal(await v2.frame(3), null);
  // cancelled before the first slice
  const v3 = new A.TestView(j, A.referenceOf(j), 0); v3.cancel();
  await v3.ready;
  assert.notEqual(v3.status, 'done');
});

test('TestView: a fault gives fault and the stops before it; an empty program gives count 0', async () => {
  const dot = job('dot');
  const prog = A.referenceOf(dot);
  const faulty = A.programOf(dot, [{ kind: 'once', orders: ['s = 1', 's = s / 0'] }]);
  const v = new A.TestView(dot, faulty, 0);
  await v.ready;
  assert.equal(v.status, 'fault'); assert.ok(v.fault); assert.equal(v.count, 1, 'the faulting step is not a stop');
  assert.equal(v.fault.kind, 'arithmetic');
  assert.equal((await v.frame(0)).rec.i, 0);
  assert.equal(await v.frame(1), null);
  const unknown = new A.TestView(dot, A.programOf(dot, [{ kind: 'once', orders: ['s = 1', 's = nosuch(x)'] }]), 0);
  await unknown.ready;
  assert.equal(unknown.status, 'fault'); assert.ok(unknown.fault); assert.equal(unknown.count, 1);
  const empty = new A.TestView(dot, A.programOf(dot), 0);
  await empty.ready;
  assert.equal(empty.count, 0); assert.equal(empty.error, null);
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
test('event-loop gaps stay short while a TestView and a judgeAll of one-way-flow run', async () => {
  const j = job('one-way-flow'), prog = A.referenceOf(j);
  let last = performance.now(), worst = 0, n = 0;
  const timer = setInterval(() => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; n++; }, 1);
  await new Promise((r) => setTimeout(r, 20)); worst = 0; last = performance.now();
  const t0 = performance.now();
  const view = new A.TestView(j, prog, 0, { drift: true, tape: true });
  await view.ready;
  const tView = performance.now() - t0;
  const afterView = worst;
  const fr = await view.frame(view.count - 1);          // a second window: replayed from near the end
  const v = await A.judgeAll(j, prog);
  clearInterval(timer);
  assert.ok(fr && v.ok);
  console.log(`event-loop gap: TestView.ready ${tView.toFixed(0)} ms total, longest gap ${afterView.toFixed(1)} ms; whole run (+ far frame + judgeAll) longest gap ${worst.toFixed(1)} ms over ${n} ticks`);
  assert.ok(worst < 100, `longest gap ${worst.toFixed(1)} ms`);
});

// ------------------------------------------------------------------ 9. one engine run at a time (chapter 8's operator)
// span's tests open their operator when their inputs are read (ch08.js withApply): runs take turns at the
// adapter's gate, and the synchronous helpers read a test's inputs at most once.
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
test('gate: span judged alone passes', async () => {
  const j = job('span');
  const v = await A.judgeAll(j, A.referenceOf(j));
  assert.ok(v.ok, v.message); assert.equal(v.tests.length, testsOf(j).length);
});

test('gate: span still passes while the helpers, a TestView and a previewAt run beside the judging', async () => {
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
  assert.ok(v.ok, v.message);
  await view.ready;
  assert.equal(view.fault, null, view.fault && view.fault.message);
  assert.equal(view.status, 'done');
  const f = await view.frame(Math.floor(view.count / 2));
  assert.ok(f && f.state);
  assert.equal(view.start, A.initialState(j, tests[tests.length - 1]));
  const p = await pv;
  assert.ok(p && !p.fault, JSON.stringify(p).slice(0, 200));
  // judged again afterwards, still the same verdict
  assert.ok((await A.judgeAll(j, prog)).ok);
});

test('gate: an aborted judgeAll lets go; a cancelled waiting TestView does not hold up later ones', async () => {
  const j = job('span'), prog = A.referenceOf(j);
  const signal = { aborted: false };
  const judged = A.judgeAll(j, prog, { signal });
  await settle(5);
  signal.aborted = true;
  const after = new A.TestView(j, prog, 0);
  assert.equal((await judged).cancelled, true);
  await after.ready;
  assert.equal(after.status, 'done'); assert.equal(after.fault, null);
  // aborted while still waiting: gives up without running
  const busy = new A.TestView(j, prog, 1);
  const s2 = { aborted: false };
  const waiting = A.judgeAll(j, prog, { signal: s2 });
  s2.aborted = true;
  const w = await waiting;
  assert.equal(w.cancelled, true); assert.equal(w.tests.length, 0);
  // a TestView cancelled while it waits: its ready resolves without running, and the next one still runs
  const cancelled = new A.TestView(j, prog, 2);
  const next = new A.TestView(j, prog, 3);
  cancelled.cancel();
  await cancelled.ready;
  assert.equal(cancelled.status, 'cancelled'); assert.equal(cancelled.count, 0);
  await busy.ready; await next.ready;
  assert.equal(busy.status, 'done'); assert.equal(next.status, 'done'); assert.equal(next.fault, null);
  // an aborted waiting previewAt gives null
  const blocker = new A.TestView(j, prog, 4);
  const ctl = new AbortController();
  const pv = A.previewAt(j, prog, 0, { routine: 'nosuch', path: [1] }, { signal: ctl.signal });
  ctl.abort();
  assert.equal(await pv, null);
  await blocker.ready;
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
