// The UI's pure logic: the keyboard table, what the screens read from a card, the run controller
// and library listing as the job screen sees them (docs/redesign/INTERFACES.md §1, §3, §4),
// player-facing number formats, the pictures, limits, and navigation between jobs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, matchKey, keyList, keyRows, keysTableHtml } from '../src/ui/keys.js';
import { fmtNum, fmtErr } from '../src/ui/format.js';
import { briefOf, summaryOf, introOf } from '../src/ui/brief.js';
import { card } from '../src/jobs/card.js';

const key = (key, mods = {}) => ({ key, code: /^[a-zA-Z]$/.test(key) ? `Key${key.toUpperCase()}` : key, ...mods });

test('keys: Run, Step, Reset, Stop, tests, views and the manual', () => {
  assert.equal(matchKey(key('Enter', { ctrlKey: true })), 'run');
  assert.equal(matchKey(key('F5')), 'run');
  assert.equal(matchKey(key('Enter', { ctrlKey: true, shiftKey: true })), 'step');
  assert.equal(matchKey(key('F10')), 'step');
  assert.equal(matchKey(key('Backspace', { ctrlKey: true, shiftKey: true })), 'reset');
  assert.equal(matchKey(key('Escape')), 'stop');
  assert.equal(matchKey(key('ArrowUp', { altKey: true })), 'test-prev');
  assert.equal(matchKey(key('ArrowDown', { altKey: true })), 'test-next');
  assert.equal(matchKey(key('v', { altKey: true })), 'view-value');
  assert.equal(matchKey(key('d', { altKey: true })), 'view-drift');
  assert.equal(matchKey(key('F1')), 'manual');
  for (const gone of [key('F6'), key('F9'), key('l', { altKey: true })]) assert.equal(matchKey(gone), null, 'no FAST, no LOG view');
  assert.deepEqual(KEYS.map((k) => k.id), ['run', 'step', 'reset', 'stop', 'test-prev', 'test-next', 'view-value', 'view-drift', 'manual']);
});

test('keys: no bare letter or digit is a shortcut, so none can type into the editor', () => {
  for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789') {
    assert.equal(matchKey(key(c)), null, c);
    assert.equal(matchKey(key(c, { shiftKey: true })), null, c);
  }
  assert.equal(matchKey(key('Enter')), null);
  assert.equal(matchKey(key('ArrowUp')), null);
  assert.equal(matchKey(key('v', { altKey: true, ctrlKey: true })), null);
  assert.equal(matchKey(key('Enter', { ctrlKey: true, metaKey: true })), null);
  for (const k of KEYS) for (const chord of k.keys) assert.match(chord, /^(F\d+|Esc|(Ctrl|Alt)\+)/, chord);
});

test('keys: tooltips and the manual\'s table come from the one list', () => {
  assert.equal(keyList('run'), 'Ctrl+Enter or F5');
  assert.equal(keyList('test-next'), 'Alt+↓');
  assert.equal(keyList('nothing'), '');
  assert.equal(keyRows().length, KEYS.length);
  const html = keysTableHtml();
  for (const k of KEYS) assert.ok(html.includes(k.label), k.id);
});

// ------------------------------------------------------------------ cards (INTERFACES §3)
test('card version 2: the fields as given; the board line is the summary', () => {
  const job = { brief: card({ summary: 'Solve A·x = b when a diagonal entry can be 0', task: 'Solve A&middot;x = b.', accept: 'Within 3%.', detail: '<p>More.</p>' }),
    intro: [{ name: 'a, b = b, a', text: 'Swaps.', code: 'b[k], b[q] = b[q], b[k]' }, { bad: true }] };
  assert.deepEqual(briefOf(job), { task: 'Solve A&middot;x = b.', accept: 'Within 3%.', limit: null, inputs: null, detail: '<p>More.</p>' });
  assert.equal(summaryOf(job), 'Solve A·x = b when a diagonal entry can be 0');
  assert.deepEqual(introOf(job).map((x) => x.name), ['a, b = b, a']);
  assert.deepEqual(introOf({}), []);
});

test('card version 1 (until step F): its ret as the task, its accept, nothing else; the summary is the first sentence', () => {
  const v1 = { brief: card({ from: 'Office', body: '<p>Story.</p>', given: 'A and b.', ret: '<code>x</code> with A&middot;x = b. Then more.', accept: 'Residual at most 0.02.', note: 'n' }) };
  assert.deepEqual(briefOf(v1), { task: '<code>x</code> with A&middot;x = b. Then more.', accept: 'Residual at most 0.02.', limit: null, inputs: null, detail: null });
  assert.equal(summaryOf(v1), 'x with A·x = b');
  const html = { brief: '<p>Scale every entry of A by 1.01.</p><p class="acc">Accepted when…</p>' };
  assert.equal(briefOf(html).task, html.brief);
  assert.equal(summaryOf(html), 'Scale every entry of A by 1.01');
});


// ------------------------------------------------------------------ numbers
test('player-facing numbers: no e-notation, ERROR never contradicts the verdict', () => {
  assert.equal(fmtNum(0.41), '0.41');
  assert.equal(fmtNum(3.1e-4), '3.1 × 10⁻⁴');
  assert.equal(fmtNum(123456), '1.2 × 10⁵');
  assert.equal(fmtNum(12345), '12 000');
  assert.equal(fmtNum(-0.5), '−0.5');
  assert.equal(fmtNum(0), '0');
  assert.equal(fmtErr(1.004), '> 1');
  assert.equal(fmtErr(1), '1');
  assert.equal(fmtErr(0.96), '0.96');
  assert.equal(fmtErr(3.24), '3.2');
  assert.equal(fmtErr(Infinity), '—');
  assert.equal(fmtErr(null), '—');
  for (const x of [1e-9, 0.00012, 0.5, 7, 1234, 9.9e7]) assert.doesNotMatch(fmtNum(x) + fmtErr(x), /e[-+]?\d/);
});

// =================================================================== expansion platform (INTERFACES §9)
const { VIEW_KINDS, GRID_MAX, SERIES_MAX, spyModel, heatModel, fieldModel, chartModel, traceSeries, plotSeries, ticksModel, storeModel, modelFor, decimate, binFor, pow10 } = await import('../src/ui/view-model.js');
const { limitRows, limitReason, rowText, allowanceOf, hasStatedLimits, quotasOf, runCalls, runStore, identity } = await import('../src/ui/engine-adapter.js');
const { JobSession, runJob, validateViews, checkViewData } = await import('../src/engine/index.js');
const viewProblems = (views) => validateViews({ views });
const demo = await import('../src/jobs/ch99-demo.js');
const campaignJobs = await import('../src/jobs/index.js');
const demoJob = (id) => demo.jobs.find((j) => j.id === id);
const finished = (job, deck = 0, sources = job.solutions.intended.sources) => { const run = new JobSession(job, sources).startDeck(deck, { tracing: true }); run.run(); return run; };

test('views: a declaration is checked; the seven kinds; the demo and the campaign declare sound views', () => {
  assert.deepEqual([...VIEW_KINDS], ['spy', 'heat', 'trace', 'plot', 'ticks', 'field', 'store']);
  assert.deepEqual(viewProblems(undefined), []);
  assert.deepEqual(validateViews({ store: { lines: 2, words: 2, miss: 1 }, views: [{ kind: 'spy', title: 'Pattern', about: 'What it shows.', data: () => null }, { kind: 'store', title: 'Store' }] }), []);
  assert.match(viewProblems([{ kind: 'spy', title: 'x', data() {}, colour: 'red' }])[0], /unknown key 'colour'/);
  assert.equal(viewProblems({}).length, 1);
  assert.match(viewProblems([{ kind: 'pie', title: 'x', data() {} }])[0], /kind must be one of/);
  assert.match(viewProblems([{ kind: 'spy', title: '', data() {} }])[0], /title/);
  assert.match(viewProblems([{ kind: 'spy', title: 'x' }])[0], /data\(test, mem, info\) must be a function/);
  assert.match(viewProblems([{ kind: 'spy', title: 'x', data() {} }, { kind: 'heat', title: 'x', data() {} }])[0], /used twice/);
  assert.match(viewProblems([{ kind: 'spy', title: 'x'.repeat(29), data() {} }])[0], /longer than 28/);
  for (const j of [...demo.jobs, ...campaignJobs.jobs]) assert.deepEqual(validateViews(j), [], j.id);
  // every kind is drawn by some demonstration job
  const kinds = new Set(demo.jobs.flatMap((j) => (j.views || []).map((v) => v.kind)));
  for (const k of VIEW_KINDS) assert.ok(kinds.has(k), `no demonstration of '${k}'`);
});

test('spy: counts, new entries against the pattern as sent, entries not stored, binning of a large grid', () => {
  const m = spyModel({ cells: [[1, 0, 0], [2, 3, 0], [0, 0, null]], base: [[1, 0, 0], [1, 0, 0], [0, 1, 0]] }, { w: 200, h: 200 });
  assert.equal(m.state, 'ok');
  assert.deepEqual([...m.cell], [1, 0, 0, 1, 2, 0, 0, 3, 4]);
  assert.deepEqual(m.counts, { nonzero: 3, fresh: 1, gone: 1, absent: 1, odd: 0 });
  assert.equal(m.summary, '3 not zero · 1 new · 1 now zero · 1 not stored');
  assert.equal(m.bin, 1);
  // threshold: a fraction of the largest size
  assert.equal(spyModel({ cells: [[100, 0.5], [2, 0]], threshold: 0.01 }).counts.nonzero, 2);
  // NaN and ±∞ are not sizes: they are their own state, do not count as not zero and do not move the threshold
  const odd = spyModel({ cells: [[NaN, 0.001, 6], [Infinity, 0, null]], threshold: 0.5 });
  assert.deepEqual([[...odd.cell], odd.counts.nonzero, odd.counts.odd, odd.counts.absent], [[5, 0, 1, 5, 0, 4], 1, 2, 1]);
  assert.match(odd.summary, /^1 not zero · 1 not stored · 2 entries are not numbers$/);
  assert.equal(spyModel({ cells: [[NaN, NaN]] }, { w: 240, h: 240 }).state, 'ok');
  // 330 × 330 in 240 pixels: bins of 3, and a lone entry still shows
  const n = 330, big = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j || (i === 7 && j === 301) ? 1 : 0)));
  const b = spyModel({ cells: big }, { w: 240, h: 240 });
  assert.equal(b.bin, 3);
  assert.equal(b.R, 110);
  assert.equal(b.cell[Math.floor(7 / 3) * b.C + Math.floor(301 / 3)], 1, 'the lone entry far from the diagonal is drawn');
  assert.equal(b.counts.nonzero, n + 1, 'the count is of entries, not of dots');
  assert.match(b.summary, /1 dot = 3 × 3 entries/);
  assert.equal(binFor(330, 330, 240, 240, 2), 3);
  // quiet states
  assert.equal(spyModel(null).state, 'empty');
  assert.equal(spyModel({ cells: [] }).state, 'empty');
  assert.equal(spyModel({ cells: [[null]] }).state, 'empty');
  assert.equal(spyModel({ cells: 'no' }).state, 'bad');
  assert.equal(spyModel({ cells: [[1, 2], [3]] }).state, 'bad');
  assert.equal(spyModel({ cells: [['a']] }).state, 'bad');
  assert.equal(spyModel({ cells: [[1]], base: [[1, 2]] }).state, 'bad');
  assert.equal(spyModel({ cells: Array.from({ length: GRID_MAX + 1 }, () => [0]) }).state, 'bad');
  assert.equal(spyModel({ cells: [[0, 0]] }).summary, '0 not zero');
});

test('heat and field: a log scale on request, zero stays paper, not-a-number is hatched, the largest wins a bin', () => {
  const m = heatModel({ cells: [[1000, 1], [0, -1e-9], [NaN, null]], log: true }, { w: 100, h: 100 }, 6);
  assert.equal(m.state, 'ok');
  assert.equal(m.log, true);
  assert.equal(m.level[0], 1);                              // the largest
  assert.ok(m.level[1] > 0.5 && m.level[1] < 0.7, `1 against 1000 on eight decades: ${m.level[1]}`);
  assert.equal(m.level[2], -1);                             // zero: paper
  assert.equal(m.level[3], -1);                             // under the floor: paper
  assert.ok(Number.isNaN(m.level[4]));                      // not a number: hatched
  assert.equal(m.level[5], -2);                             // not stored
  assert.equal(m.odd, 1);
  assert.match(m.summary, /1 entry is not a number/);
  assert.equal(m.legend.hi, fmtNum(1000, 2));
  assert.equal(heatModel({ cells: [[4, 2], [0, 1]] }).level[1], 0.5, 'without log the scale is linear');
  assert.equal(heatModel({ cells: [[0, 0]] }).summary, 'all zero');
  assert.equal(heatModel({ cells: [[1]], floor: -1 }).state, 'bad');
  // binning keeps the largest size in each bin
  const big = Array.from({ length: 300 }, (_, i) => Array.from({ length: 300 }, (_, j) => (i === 10 && j === 200 ? -50 : 1)));
  const b = heatModel({ cells: big }, { w: 100, h: 100 });
  assert.equal(b.bin, 3);
  assert.equal(b.value[Math.floor(10 / 3) * b.C + Math.floor(200 / 3)], -50);
  // field: sign and depth, symmetric about zero
  const f = fieldModel({ cells: [[2, -1], [0, null]] });
  assert.deepEqual([f.level[0], f.level[1], f.level[2]], [1, -0.5, 0]);
  assert.ok(Number.isNaN(f.level[3]));
  assert.equal(f.legend.hi, `+${fmtNum(2, 2)}`);
  assert.equal(fieldModel({ cells: [[4]], scale: 8 }).level[0], 0.5);
  assert.equal(fieldModel({ cells: [[0]] }).summary, 'all zero');
});

test('trace and plot: samples and channels, zeros and negatives on a log axis, gaps, stated lines, the previous run', () => {
  // a trace arrives from run.viewData with every series resolved to x and y (API §10.6)
  const data = { series: [{ label: 'error', from: 'samples', channel: 'error', x: [1, 2, 3, 4], y: [0.5, 0.05, 0, -1] }, { label: 'other', from: 'samples', channel: 'other', x: [1, 2, 3, 4], y: [9, null, 7, 6] }],
    x: { calls: 'apply' }, logy: true, floor: 1e-6, lines: [{ y: 1e-3, label: 'allowed' }] };
  const m = modelFor('trace', data, {});
  assert.equal(m.state, 'ok');
  const [err, other] = m.series;
  assert.deepEqual(err.points.map((p) => p.x), [1, 2, 3, 4]);
  assert.deepEqual(err.points.map((p) => p.at), [false, false, true, true], 'zero and a negative value sit on the floor of a log axis');
  assert.deepEqual(err.points.slice(2).map((p) => p.v), [0, 0]);
  assert.equal(m.counts.atFloor, 2);
  assert.match(m.summary, /2 values at or below .* are drawn hollow on the bottom line/);
  assert.deepEqual(other.points.map((p) => p.start), [true, true, false], 'a missing sample breaks the line');
  assert.equal(m.lines.length, 1);
  assert.ok(m.lines[0].v > 0 && m.lines[0].v < 1);
  // the words under the axis say what the samples are counted in
  assert.equal(m.xlabel, 'calls of apply');
  assert.deepEqual(['cycles', 'steps', 'k', undefined].map((x) => modelFor('trace', { ...data, x }, {}).xlabel), ['cycles', 'steps', 'checkpoints', 'cycles']);
  assert.equal(modelFor('trace', { ...data, xlabel: 'products' }, {}).xlabel, 'products');
  assert.equal(modelFor('trace', { series: [{ label: 'own', x: [0, 1], y: [3, 4] }] }, {}).xlabel, '');
  // the previous program's series is drawn under the same label, dashed
  const prev = [{ label: 'error', x: [1, 2], y: [0.9, 0.8] }, { label: 'gone', x: [1], y: [1] }];
  const c = modelFor('trace', data, { previous: prev });
  assert.deepEqual(c.series.map((s) => `${s.role}:${s.label}`), ['previous:error', 'now:error', 'now:other']);
  assert.match(c.summary, /dashed: the previous program on this deck/);
  // nothing yet, and nonsense
  assert.equal(modelFor('trace', { series: [{ label: 'a', from: 'samples', x: [], y: [] }] }, {}).state, 'empty');
  assert.equal(modelFor('trace', { series: [] }, {}).state, 'bad');
  assert.equal(modelFor('trace', { series: [{ label: 'a', from: 'samples' }] }, {}).state, 'bad', 'a series the engine has not resolved is not drawn');
  assert.equal(modelFor('trace', { series: [{ label: 'a', y: new Array(SERIES_MAX + 1).fill(1) }] }, {}).state, 'bad');
  // the engine's resolution and the model meet: the demonstration's samples, one point a call and the answer last
  const power = demoJob('demo-power'), pr = finished(power), got = pr.viewData(0);
  assert.equal(got.ok, true, got.error);
  const pm = modelFor('trace', got.data, {});
  assert.equal(pm.state, 'ok');
  assert.deepEqual(pm.series.map((q) => q.label), ['x·A·x − λ₁', 'halving each call']);
  assert.deepEqual(pm.series[0].points.map((q) => q.x), [...Array.from({ length: 36 }, (_, k) => k + 1), 36]);
  assert.equal(pm.series[1].points.length, 36, 'the end point has no value on the halving channel: a gap');
  assert.ok(pm.series[0].points.at(-1).y < 1e-4);
  // plot: points, a log x axis leaves out x <= 0, select shows one series at a time
  const p = modelFor('plot', { x: [0, 0.5, 1, 2], series: [{ label: 'a', y: [1, 2, 3, 4] }, { label: 'b', y: [4, 3, 2, 1] }], logx: true, points: true, select: true }, { selected: 1 });
  assert.equal(p.state, 'ok');
  assert.equal(p.marks, true);
  assert.deepEqual(p.select, { labels: ['a', 'b'], selected: 1 });
  assert.deepEqual(p.series.map((s) => s.label), ['b']);
  assert.equal(p.series[0].points.length, 3);
  assert.match(p.summary, /1 point with x at or below zero is left out/);
  assert.ok(p.xAxis.ticks.some((t) => t.v === 1) && p.xAxis.lo > 0.4, 'a log axis over less than a decade and a half hugs the data');
  const cat = modelFor('plot', { x: [0, 1, 2], xlabels: ['row 0', 'row 1', 'row 2'], series: [{ label: 'new', y: [3, 0, 5] }] }, {});
  assert.equal(cat.xAxis.categorical, true);
  assert.deepEqual(cat.xAxis.ticks.map((t) => t.label), ['row 0', 'row 1', 'row 2']);
  assert.equal(modelFor('plot', { x: [1, 2], series: [{ label: 'a', y: [1] }] }, {}).state, 'bad');
  assert.equal(modelFor('plot', { x: [1, 2], series: [{ label: 'a', y: [NaN, null] }] }, {}).state, 'empty');
  assert.equal(modelFor('plot', 'no', {}).state, 'bad');
  assert.equal(pow10(-9), '10⁻⁹');
  // a long series keeps its spike when it is thinned to the pixels there are
  const long = Array.from({ length: 50000 }, (_, i) => ({ u: i / 49999, v: i === 31234 ? 1 : 0.1 }));
  const thin = decimate(long, 300);
  assert.ok(thin.length <= 1200);
  assert.ok(thin.some((q) => q.v === 1), 'the spike survives');
  // a gap in the data stays a gap after thinning, wherever in a pixel column it falls
  const gapped = Array.from({ length: 5000 }, (_, i) => ({ u: i / 4999, v: 0.5 + 0.4 * Math.sin(i), start: i === 0 || i === 2501 }));
  const g = decimate(gapped, 100);
  assert.deepEqual(g.filter((q) => q.start).map((q) => q.u), [0, 2501 / 4999], 'the first point after the gap starts a new line');
  assert.ok(g.length < 1000);
  // an explicit floor is the clipping line exactly, not the decade under it
  const fl = modelFor('plot', { x: [1, 2, 3, 4], series: [{ label: 'r', y: [0.02, 0.05, 0.06, 1] }], logy: true, floor: 0.05 }, {});
  assert.deepEqual(fl.series[0].points.map((q) => q.at), [true, true, false, false], 'values at or below the stated floor are hollow');
  assert.match(fl.summary, /^2 values at or below 0\.05 are drawn hollow/);
  const auto = modelFor('plot', { x: [1, 2, 3], series: [{ label: 'r', y: [1e-3, 0, 1] }], logy: true }, {});
  assert.deepEqual(auto.series[0].points.map((q) => q.at), [false, true, false], 'with no floor stated only zero and negatives are hollow');
  assert.match(auto.summary, /^1 value at or below zero is drawn hollow/);
  // values one rounding error apart: an axis with a few ticks, at once
  const tight = modelFor('plot', { x: [1, 2], series: [{ label: 'r', y: [1, 1 + Number.EPSILON] }] }, {});
  assert.equal(tight.state, 'ok');
  assert.ok(tight.yAxis.ticks.length >= 1 && tight.yAxis.ticks.length <= 61);
  assert.ok(modelFor('plot', { x: [1e300, 1.0000000000000002e300], series: [{ label: 'r', y: [1, 2] }] }, {}).xAxis.ticks.length <= 61);
  assert.ok(modelFor('plot', { x: [1, 2], series: [{ label: 'r', y: [-1e308, 1e308] }] }, {}).yAxis.ticks.length <= 61);
  // an empty series under `select` keeps the switch
  const sel = modelFor('plot', { x: [1, 2], series: [{ label: 'a', y: [null, null] }, { label: 'b', y: [1, 2] }], select: true }, { selected: 0 });
  assert.equal(sel.state, 'empty');
  assert.deepEqual(sel.select, { labels: ['a', 'b'], selected: 0 });
});

test('ticks: stacks where values coincide, values off the window are counted, a log window', () => {
  const m = ticksModel({ truth: [1, 2, 3, 4], marks: [1.001, 1.002, 1.0, 3.5, 0.2, 9, NaN], window: [0.5, 4.5] }, 300, 9);
  assert.equal(m.state, 'ok');
  assert.equal(m.stacks.length, 2);
  assert.equal(m.stacks[0].n, 3);
  assert.equal(m.below, 1);
  assert.equal(m.above, 1);
  assert.equal(m.lost, 1);
  assert.equal(m.truth.length, 4);
  assert.match(m.summary, /6 values of yours · 4 ticks · 1 place holds more than one of your values · 1 below the axis · 1 above the axis · 1 value is not a number/);
  assert.equal(ticksModel({ truth: [1], marks: [1, 1], stack: false }).stacks.length, 2);
  assert.equal(ticksModel({ truth: [], marks: [] }).state, 'empty');
  assert.equal(ticksModel({ truth: [1], marks: [1], window: [2, 1] }).state, 'bad');
  assert.equal(ticksModel({ truth: [1], marks: [1], log: true, window: [0, 1] }).state, 'bad');
  assert.equal(ticksModel({ truth: [0.01, 1], marks: [0.1, -3], log: true }).lost, 1);
  // scale: every value is drawn divided by it, and the window is in those units
  const sc = ticksModel({ truth: [50, 100], marks: [90, 300], scale: 100, window: [0.4, 1.05] }, 300, 9);
  assert.deepEqual([sc.truth.map((t) => t.v), sc.stacks.map((t) => t.values[0]), sc.above], [[0.5, 1], [0.9], 1]);
  assert.equal(ticksModel({ truth: [1], marks: [1], scale: 0 }).state, 'bad');
  // the same with no window: truth 2 and 1 at scale 2 are drawn at 1 and 0.5, the mark 2 on the tick at 1
  const s2 = ticksModel({ truth: [2, 1], marks: [2], scale: 2 });
  assert.deepEqual([s2.truth.map((t) => t.v), s2.stacks.map((t) => t.values)], [[1, 0.5], [[1]]]);
  assert.equal(s2.stacks[0].u, s2.truth[0].u);
  assert.ok(s2.axis.lo < 0.5 && s2.axis.hi > 1 && s2.axis.hi < 1.5, 'the axis is in the scaled units');
});

test('store: lines held newest first, the next to leave, fetches by array and by call, the allowance', () => {
  // the form of run.store() (API §10.7)
  const tele = {
    lines: 2, words: 4, miss: 20, misses: 5, drumCycles: 100, touches: 10, hits: 5, evictions: 3, totalLines: 6,
    layout: [{ name: 'A', kind: 'matrix', rows: 2, cols: 8, base: 0, perRow: 2, lines: 4 }, { name: 'c', kind: 'vector', rows: 6, cols: 1, base: 4, perRow: 2, lines: 2 }],
    resident: [1, 4], fetches: Int32Array.from([1, 2, 0, 1, 1, 0]),
    last: [{ array: 'c', index: 0, line: 4, write: false, hit: false, evicted: 0 }, { array: 'A', index: 4, line: 1, write: false, hit: true, evicted: null }],
    calls: [{ routine: 'colsums', touches: 9, hits: 5, misses: 4, byArray: { A: 3, c: 1 }, state: 'done' }, { routine: 'colsums', touches: 1, hits: 0, misses: 1, byArray: { A: 1 }, state: 'stopped' }],
  };
  const m = storeModel(tele, { cycles: 130, allowance: 120, finished: true, previous: { layout: tele.layout, fetches: [2, 2, 2, 2, 0, 0] } });
  assert.equal(m.state, 'ok');
  assert.deepEqual(m.slots.map((s) => s.text), ['c · 0–3', 'A row 0 · 4–7']);
  assert.deepEqual(m.slots.map((s) => s.leaves), [false, true]);
  assert.equal(m.label(5), 'c · 4–5', 'the last line of a vector of 6 holds two cells');
  assert.equal(m.label(2), 'A row 1 · 0–3');
  assert.equal(m.free, 0);
  assert.deepEqual(m.perArray.map((a) => [a.name, a.fetches, a.previous]), [['A', 4, 8], ['c', 1, 0]]);
  assert.equal(m.drum, 100);
  assert.equal(m.arithmetic, 30);
  assert.equal(m.over, true);
  assert.deepEqual([m.call.index, m.call.state, m.call.completed], [1, 'stopped', false]);
  assert.equal(storeModel(tele, { call: 0 }).call.misses, 4);
  assert.deepEqual(m.touches.map((t) => [t.text, t.hit, t.gone]), [['c · 0–3', false, 'A row 0 · 0–3'], ['A row 0 · 4–7', true, null]]);
  assert.equal(m.summary, '5 lines fetched from the drum · 100 drum cycles');
  assert.equal(storeModel(null).state, 'empty');
  assert.equal(storeModel({ lines: 2 }).state, 'bad');
  assert.equal(storeModel({ ...tele, resident: [1] }).free, 1);
  assert.deepEqual(storeModel({ ...tele, last: null }).touches, [], 'a run that was not tracing has no last touches');

  // the drum itself: COLUMN SUMS along the rows, and down the columns (over its allowance)
  const job = demoJob('demo-colsums'), deck = new JobSession(job, job.solutions.intended.sources).decks[0];
  const model = (run) => storeModel(runStore(run), { cycles: run.vm.cycles, allowance: allowanceOf(job, deck), finished: run.finished });
  const rows = finished(job), a = model(rows);
  assert.equal(allowanceOf(job, deck), 908);
  assert.deepEqual([a.misses, a.drum, a.arithmetic, a.cycles, a.over], [34, 680, 128, 808, false]);
  assert.deepEqual(a.perArray.map((x) => [x.name, x.lines, x.fetches]), [['A', 32, 32], ['c', 2, 2]]);
  assert.equal(a.slots.length, 8);
  assert.equal(a.slots.at(-1).leaves, true);
  assert.deepEqual([a.calls.length, a.call.routine, a.call.state, a.call.misses], [1, 'colsums', 'done', 34]);
  assert.equal(a.traced, true);
  assert.equal(rows.result.ok, true);
  const cols = finished(job, 0, job.solutions.downTheColumns.sources), b = model(cols);
  assert.deepEqual([b.misses, b.drum, b.cycles, b.over], [130, 2600, 2728, true]);
  assert.deepEqual([cols.result.ok, cols.result.overAllowance, cols.result.allowance], [false, true, 908]);
  // paused inside the call: the record is still running, and the last statement's touches are there
  const paused = new JobSession(job, job.solutions.downTheColumns.sources).startDeck(0, { tracing: true });
  paused.run({ maxSteps: 40 });
  let c = model(paused);
  for (let k = 0; k < 4 && !c.touches.length; k++) { paused.step(); c = model(paused); }      // a `for` line touches nothing
  assert.equal(c.call.state, 'running');
  assert.deepEqual(c.touches.map((t) => t.array), ['A', 'c', 'c'], 'c[j] += A[i, j] reads A, reads c, writes c');
  assert.ok(c.touches.every((t) => typeof t.text === 'string'));
  assert.equal(c.finished, false);
  // a job without a store has none
  assert.equal(runStore(finished(demoJob('demo-fill'))), null);
});

test('views cannot touch the run: a meddling or attacking view leaves results, memory and decks as they were', () => {
  const job = demoJob('demo-odd');
  const plain = JSON.stringify(runJob(job, job.solutions.intended.sources));
  const session = new JobSession(job, job.solutions.intended.sources);
  const decksBefore = JSON.stringify(session.decks);
  const run = session.startDeck(0, { tracing: true });
  run.run();
  const resultBefore = JSON.stringify(run.result), memBefore = JSON.stringify(run.snapshot());
  const seen = Object.fromEntries(job.views.map((v, k) => { const o = run.viewData(k); return [v.title, o.ok ? 'data' : o.error]; }));
  assert.match(seen.Meddles, /read only/);
  assert.equal(seen.Throws, 'a view that fails');
  assert.match(seen.Nonsense, /cells must be an array of rows/);
  // a view that goes round the front door: through descriptors, into typed arrays, into nested lists
  const attack = (test, mem, info) => {
    const all = (o, depth = 0) => {
      if (!o || typeof o !== 'object' || depth > 6) return;
      if (ArrayBuffer.isView(o) && o.fill) { o.fill(1e6); return; }
      for (const k of Reflect.ownKeys(o)) {
        const d = Reflect.getOwnPropertyDescriptor(o, k);
        if (d && d.value && typeof d.value === 'object') all(d.value, depth + 1);
        try { o[k] = 1e6; } catch { /* frozen */ }
      }
    };
    all(test); all(info); all(mem);
    return { cells: [[1]] };
  };
  for (const base of demo.jobs.filter((j) => j.views)) {
    const job2 = { ...base, views: [{ kind: 'spy', title: 'attack', data: attack }] };
    const s2 = new JobSession(job2, job2.solutions.intended.sources);
    const first = s2.decks.map((_, i) => { const r2 = s2.startDeck(i); r2.run(); return JSON.stringify(r2.result); });
    s2.decks.forEach((deck, i) => { const r2 = s2.startDeck(i, { tracing: true }); r2.run(); const before = JSON.stringify(r2.snapshot()); r2.viewData(0); assert.equal(JSON.stringify(r2.snapshot()), before, `${job2.id}: memory`); });
    const again = s2.decks.map((_, i) => { const r2 = s2.startDeck(i); r2.run(); return JSON.stringify(r2.result); });
    assert.deepEqual(again, first, `${job2.id}: the same session gives the same results after a view has attacked its arguments`);
  }
  assert.equal(JSON.stringify(run.result), resultBefore, 'the result of the run is as it was');
  assert.equal(JSON.stringify(run.snapshot()), memBefore, 'memory is as it was');
  assert.equal(JSON.stringify(session.decks), decksBefore, 'the decks are as they were');
  assert.equal(JSON.stringify(runJob(job, job.solutions.intended.sources)), plain, 'a check afterwards gives the same result');
  // what comes back is detached: changing it changes nothing a second reading sees
  const p = demoJob('demo-power'), pr = finished(p), one = pr.viewData(0);
  one.data.series[0].y.fill(7);
  assert.notEqual(pr.viewData(0).data.series[0].y[0], 7);
});

test('every demonstration view draws from a finished run of its job, on every deck, and while it is paused', () => {
  const expectQuiet = { 'Nothing yet': 'empty', Throws: 'bad', Nonsense: 'bad', Meddles: 'bad', 'Empty choice': 'empty' };
  const modelOf = (job, deck, run, k) => {
    const v = job.views[k], out = run.viewData(k);
    if (!out.ok) return { state: 'bad', why: out.error };
    if (v.kind === 'store') return storeModel(out.data, { cycles: run.vm.cycles, allowance: allowanceOf(job, deck), finished: run.finished });
    assert.deepEqual(checkViewData(v.kind, v.kind === 'trace' ? { ...out.data, series: out.data.series.map(({ x, y, ...rest }) => rest) } : out.data, job), [], `${job.id} '${v.title}'`);
    return modelFor(v.kind, out.data, { box: { w: 360, h: 180 }, p: job.precision, width: 300, dot: 9 });
  };
  for (const job of demo.jobs.filter((j) => j.views)) {
    const session = new JobSession(job, job.solutions.intended.sources);
    session.decks.forEach((deck, i) => {
      const run = session.startDeck(i, { tracing: true });
      // a few statements in: every picture has something to say, or says there is nothing yet
      run.run({ maxSteps: 7 });
      job.views.forEach((v, k) => { const m = modelOf(job, deck, run, k); assert.ok(['ok', 'empty'].includes(m.state) || expectQuiet[v.title] === 'bad', `${job.id} deck ${i} '${v.title}' while paused: ${m.why || ''}`); });
      run.run();
      job.views.forEach((v, k) => { const m = modelOf(job, deck, run, k); assert.equal(m.state, expectQuiet[v.title] || 'ok', `${job.id} deck ${i} '${v.title}': ${m.why || ''}`); });
    });
  }
  // the wide deck (n = 330) is binned, and its long ties are still there
  const wide = demoJob('demo-wide'), s = new JobSession(wide, wide.solutions.intended.sources);
  const k = s.decks.findIndex((d) => d.dims.n === 330), run = s.startDeck(k, { tracing: true });
  run.run();
  const spy = modelFor('spy', run.viewData(0).data, { box: { w: 360, h: 180 } });
  assert.equal(spy.rows, 330);
  assert.ok(spy.bin >= 4, `bin ${spy.bin}`);
  assert.ok(spy.counts.nonzero > 330);
  // the table driver's rows reach the plot: one point a value, all 400 of them
  const recip = demoJob('demo-recip'), rr = finished(recip, 1), plot = modelFor('plot', rr.viewData(0).data, { selected: 0 });
  assert.equal(plot.series[0].points.length, 400);
  assert.equal(rr.result.table.total, 400);
  // the ticks are drawn from the samples: the last six estimates, as fractions of the largest eigenvalue
  const power = demoJob('demo-power'), tk = modelFor('ticks', finished(power).viewData(1).data, { width: 300, dot: 9 });
  assert.equal(tk.truth.length, 6);
  assert.ok(tk.stacks.reduce((n, x) => n + x.n, 0) === 6);
});

test('limit rows: steps against a stated step limit, cycles against an allowance, calls against a quota, over allowance', () => {
  const fmt = (rows) => rows.map((r) => `${r.id} ${rowText(r)}${r.over ? ' over' : ''}`);
  // a per-deck cycle cap; a cycle limit the job states for every deck
  assert.deepEqual(fmt(limitRows({}, { cycleCap: 2600 }, { cycles: 1848 })), ['cycles 1 848 of 2 600']);
  assert.deepEqual(fmt(limitRows({}, { cycleCap: 2600 }, {})), ['cycles — of 2 600']);
  assert.deepEqual(limitRows({}, {}, { cycles: 5 }), []);
  assert.deepEqual(limitRows({ limits: { cyclesPerTest: 900 } }, {}, { cycles: 5 }), [], 'a cap the job does not state is not a row');
  assert.deepEqual(fmt(limitRows({ limits: { cyclesPerTest: 900, cyclesStated: true } }, {}, { cycles: 5 })), ['cycles 5 of 900']);
  // an allowance is the limit shown; the ceiling behind it is left out
  const drum = { allowance: (d) => 3 * d.m * d.n };
  const rows = limitRows(drum, { dims: { m: 16, n: 8 } }, { cycles: 400 });
  assert.deepEqual(fmt(rows), ['cycles 400 of 384 over']);
  assert.equal(rows[0].hard, false);
  assert.equal(allowanceOf(drum, { dims: { m: 2, n: 2 }, allowance: 99 }), 99, "the deck's own allowance comes first");
  assert.equal(allowanceOf({ allowance() { throw new Error('x'); } }, {}), null);
  assert.equal(allowanceOf({}, {}), null);
  // steps only when the job states them
  assert.deepEqual(limitRows({ limits: { stepsPerTest: 500 } }, { stepCap: 82 }, { steps: 51 }), []);
  assert.deepEqual(fmt(limitRows({ limits: { stepsStated: true, stepsPerTest: 500 } }, { stepCap: 82 }, { steps: 83 })), ['steps 83 of 82 over']);
  assert.deepEqual(fmt(limitRows({ limits: { stepsStated: true, stepsPerTest: 500 } }, {}, { steps: 3 })), ['steps 3 of 500']);
  // call quotas: a deck's own overrides the job's name by name (API §10.2); a routine not called yet counts 0
  const quota = { limits: { calls: { apply: 40, dot: 5 } } };
  assert.deepEqual(fmt(limitRows(quota, {}, { calls: { apply: 41 } })), ['calls:apply 41 of 40 over', 'calls:dot 0 of 5']);
  assert.deepEqual(quotasOf(quota, { calls: { apply: 12 } }), { apply: 12, dot: 5 });
  assert.deepEqual(quotasOf(quota, { calls: { apply: 0 } }), { apply: 0, dot: 5 }, 'a quota of 0 is a quota');
  assert.deepEqual(fmt(limitRows(quota, {}, {})), ['calls:apply — of 40', 'calls:dot — of 5']);
  assert.equal(hasStatedLimits({}, [{}, {}]), false);
  assert.equal(hasStatedLimits({}, [{ cycleCap: 9 }]), true);
  assert.equal(hasStatedLimits(quota, []), true);
  assert.equal(hasStatedLimits(drum, []), true);
  assert.equal(hasStatedLimits({ limits: { cyclesStated: true } }, []), true);
  // the reasons these limits add
  const inner = (r) => `the sums are wrong${r.message ? ` (${r.message})` : ''}`;
  assert.equal(limitReason({ limits: { stepsStated: true } }, { stepCap: 82 }, { fault: { kind: 'step-cap' }, stepCap: 82 }, inner), 'it went over the step limit: at most 82 steps on this deck');
  assert.equal(limitReason({ limits: {} }, { stepCap: 82 }, { fault: { kind: 'step-cap' } }, inner), null);
  assert.equal(limitReason(drum, {}, { ok: true }, inner), null);
  assert.equal(limitReason(drum, {}, { fault: { kind: 'cycle-cap' }, allowance: 384, overAllowance: true }, inner), "it was stopped at 1 920 cycles, five times this deck's allowance of 384");
  assert.equal(limitReason(drum, { cycleCap: 700 }, { fault: { kind: 'cycle-cap' }, allowance: 384, overAllowance: true }, inner), null, "a deck's own cap keeps the usual wording");
  assert.equal(limitReason(drum, {}, { overAllowance: true, allowance: 384, cycles: 500, error: Infinity, driverFailure: 'value 3 took too long' }, inner), null);
  assert.match(limitReason(drum, {}, { overAllowance: true, allowance: 384, cycles: 500, error: 7, message: "TIME 500 is over this deck's allowance of 384 cycles. column 2 is off" }, inner), /^it took 500 cycles, over this deck's allowance of 384\. The answer did not pass either: the sums are wrong \(column 2 is off\)$/);
  assert.notEqual(identity('a', { x: 1 }), identity('a', { x: 2 }));

  // the demonstration jobs carry each kind of limit, and the engine's own results give these reasons
  const wide = demoJob('demo-wide'), s = new JobSession(wide, wide.solutions.intended.sources);
  assert.deepEqual(limitRows(wide, s.decks[0], {}).map((r) => r.id), ['steps']);
  const bad = runJob(wide, wide.solutions.everyEntry.sources);
  assert.equal(bad.decks[0].fault.kind, 'step-cap');
  assert.equal(limitReason(wide, s.decks[0], bad.decks[0], inner), 'it went over the step limit: at most 82 steps on this deck');
  // a quota: calls so far from the run, the denied call in the result
  const power = demoJob('demo-power'), deck = new JobSession(power, power.solutions.intended.sources).decks[0];
  const pr = finished(power);
  assert.deepEqual(runCalls(pr).apply, 36);
  assert.deepEqual(fmt(limitRows(power, deck, { cycles: pr.vm.cycles, steps: pr.vm.steps, calls: runCalls(pr) })), ['calls:apply 36 of 40']);
  const denied = runJob(power, power.solutions.tooManyCalls.sources).decks[0];
  assert.equal(denied.fault.kind, 'call-quota');
  assert.deepEqual(fmt(limitRows(power, deck, { calls: denied.calls })), ['calls:apply 41 of 40 over']);
  assert.equal(limitReason(power, deck, denied, inner), 'it called <code>apply</code> more than the 40 times this deck allows');
  assert.deepEqual(runCalls(null), {});
  // an allowance: the answer passes and the time does not
  const col = demoJob('demo-colsums'), cdeck = new JobSession(col, col.solutions.intended.sources).decks[0];
  const slow = runJob(col, col.solutions.downTheColumns.sources).decks[0];
  assert.deepEqual(fmt(limitRows(col, cdeck, { cycles: slow.cycles })), ['cycles 2 728 of 908 over']);
  assert.match(limitReason(col, cdeck, slow, inner), /^it took 2 728 cycles, over this deck's allowance of 908\. The answer itself passed: error [\d.]+ of the 1 allowed$/);
  // a cycle limit stated deck by deck
  const fill = demoJob('demo-fill'), fr = runJob(fill, fill.solutions.intended.sources);
  assert.deepEqual(fr.decks.map((d) => d.cycleCap), [2600, 400, 12000]);
});

// ---- navigation needs the campaign and a save; the save lives in localStorage in the browser
{
  const mem = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, clear: () => mem.clear() } });
  if (!globalThis.window) globalThis.window = { addEventListener() {} };
}
const P = await import('../src/ui/progress.js');
const store = await import('../src/ui/store.js');
function loadCampaign() {
  globalThis.localStorage.clear();
  const shown = demo.withDemo(campaignJobs.chapters, campaignJobs.jobs);            // what ?demo loads
  P.initCampaign(shown.chapters, shown.jobs);
  store.init(P.saveInfo(), { demo: true });
  store.resetAll();
}
const solve = (...ids) => { for (const id of ids) store.markSolved(id); };
const idsOf = (list) => list.map((j) => j.id);

test('tracks: scopes, what a track is suggested after, and a job that adds its own chapter', () => {
  loadCampaign();
  const by = (id) => P.campaign.byId.get(id);
  assert.equal(P.scopeOf(by('add')), 'core');
  assert.equal(P.scopeOf(by('demo-fill')), 'patterns');
  assert.deepEqual(P.scopes().slice(0, 3), ['core', 'subspaces', 'patterns']);
  const coreNumbers = new Set(campaignJobs.chapters.filter((c) => c.track === undefined).map((c) => c.number));
  assert.equal(P.scopeJobs('core').length, campaignJobs.jobs.filter((j) => coreNumbers.has(j.chapter)).length, 'the core is one scope');
  const ch = (n) => P.campaign.chapters.find((c) => c.number === n);
  assert.deepEqual(P.afterOf(ch(8)), [4, 5]);
  assert.deepEqual(P.afterOf(ch(10)), [1]);
  assert.deepEqual(P.afterOf(ch(3)), []);
  assert.deepEqual(P.afterOf(ch(99)), []);
  assert.equal(P.chapterList([4, 5]), 'Chapters 4 and 5');
  assert.equal(P.chapterList([2]), 'Chapter 2');
  assert.equal(P.chapterList([4, 5, 7]), 'Chapters 4, 5 and 7');
  const later = P.scopeJobs('patterns').find((j) => P.extraAfter(j).length);
  assert.ok(later, 'a demonstration job carries its own `after`');
  assert.deepEqual(P.afterOf(later), [2, 6]);
  assert.deepEqual(P.extraAfter(later), [6]);
  assert.equal(P.chaptersDone([0]), false);
  solve(...idsOf(P.jobsIn(0).filter((j) => !j.optional)));
  assert.equal(P.chaptersDone([0]), true, 'optional jobs do not count');
  assert.equal(P.chaptersDone([]), false);
});

test('navigation stays inside the scope: Next, the end of a track, the recommendation, Continue after a reload', () => {
  loadCampaign();
  const by = (id) => P.campaign.byId.get(id);
  const pat = P.scopeJobs('patterns'), core = P.scopeJobs('core');
  // a fresh save: the core's first job
  assert.equal(P.currentJob().id, 'add');
  assert.equal(P.continueTarget().id, 'add');
  // Next inside a track never leaves it
  assert.equal(P.nextJob(pat[0]), pat[1]);
  assert.equal(P.nextJob(pat.at(-1)), null, 'the last job of a track has no Next: the board is offered');
  assert.equal(P.nextJob(core.at(-1)), null, 'nor has the last job of the core: it does not run on into Track 8');
  for (const j of pat) { const n = P.nextJob(j); assert.ok(n === null || P.scopeOf(n) === 'patterns'); }
  for (const j of core) { const n = P.nextJob(j); assert.ok(n === null || P.scopeOf(n) === 'core'); }
  // Next skips what is solved, and prefers required jobs
  solve(pat[1].id);
  assert.equal(P.nextJob(pat[0]), pat.slice(2).find((j) => !j.optional));
  // working in a track: the recommendation and Continue follow the track, also after a reload
  store.setLast(pat[0].id);
  assert.equal(P.activeScope(), 'patterns');
  assert.equal(P.currentJob(), pat[0]);
  assert.equal(P.continueTarget(), pat[0]);
  solve(pat[0].id);
  assert.equal(P.continueTarget(), pat.slice(2).find((j) => !j.optional), 'Continue goes on in the track, not back to 0.0');
  store.flush();                                             // the page writes its save as it unloads
  store.init(P.saveInfo(), { demo: true });                  // a reload reads the same save
  assert.equal(P.activeScope(), 'patterns');
  assert.equal(P.continueTarget(), pat.slice(2).find((j) => !j.optional));
  // the end of the track: its required jobs done, the recommendation goes to the core, then to other tracks
  solve(...idsOf(pat.filter((j) => !j.optional)));
  const [req, opt] = P.scopeOpen(pat.at(-1));
  assert.equal(req, 0);
  assert.ok(opt >= 1);
  assert.equal(P.currentJob().id, 'add');
  solve(...idsOf(core.filter((j) => !j.optional)));
  assert.equal(P.scopeOf(P.currentJob()), 'subspaces', 'with the core done, the first track that has work');
  // nothing required left anywhere: optional jobs, the active scope first
  solve(...idsOf(P.campaign.jobs.filter((j) => !j.optional)));
  assert.equal(P.scopeOf(P.currentJob()), 'patterns');
  assert.equal(P.currentJob().optional, true);
  solve(...P.campaign.order);
  assert.equal(P.currentJob(), null);
});

// ---------------------------------------------- Run and the library tab, as the job screen sees them
const { startRun, listing, accessesOf } = await import('../src/ui/engine-adapter.js');

test('Run: stops before a breakpoint line each time it is reached, continues, and ends accepted', () => {
  const job = campaignJobs.jobs.find((j) => j.id === 'triangle');
  const session = new JobSession(job, job.solutions.intended.sources);
  const bps = new Set(['backsolve:4']);
  const ctl = startRun(session, bps);
  assert.equal(ctl.advance(Infinity), 'breakpoint');
  assert.equal(ctl.current.vm.position().line, 4);
  assert.equal(ctl.current.index, 0);
  const j0 = ctl.current.frame(ctl.current.vm.callStack().length - 1).scalars.find((v) => v.name === 'j').value;
  ctl.continue();
  assert.equal(ctl.advance(Infinity), 'breakpoint', 'the same line again, one pass later');
  assert.notEqual(ctl.current.frame(ctl.current.vm.callStack().length - 1).scalars.find((v) => v.name === 'j').value, j0);
  bps.clear();                                   // the screen edits the same set
  ctl.continue();
  assert.equal(ctl.advance(Infinity), 'accepted');
  assert.equal(ctl.result.passed, true);
  assert.equal(ctl.result.complete, true);
  assert.equal(ctl.decks.length, session.decks.length);
  assert.ok(ctl.current && ctl.current.finished, 'the last test stays in memory');
});

test('Run: the first failing test stops the run and stays current; a fault is told apart', () => {
  const job = campaignJobs.jobs.find((j) => j.id === 'triangle');
  const wrong = startRun(new JobSession(job, job.solutions['top down'].sources), new Set());
  assert.equal(wrong.advance(Infinity), 'rejected');
  assert.equal(wrong.result.passed, false);
  assert.equal(wrong.result.complete, false);
  assert.equal(wrong.current.index, wrong.decks.at(-1).index);
  assert.equal(wrong.decks.at(-1).ok, false);
  const faulty = startRun(new JobSession(job, { backsolve: 'x[0] = 1 / 0\n' }), new Set());
  assert.equal(faulty.advance(Infinity), 'fault');
  assert.ok(faulty.current.fault);
  const stopped = startRun(new JobSession(job, job.solutions.intended.sources), new Set(['backsolve:1']));
  stopped.advance(Infinity);
  stopped.stop();
  assert.equal(stopped.status, 'stopped');
});

test('library tab: built-ins, the job\'s natives, and the routines it may call, sealed until their job is solved', () => {
  loadCampaign();
  const job = P.campaign.byId.get('eliminate');
  const L = listing(job, P.libraryFor(job), new Set());
  assert.ok(L.builtins.some((b) => b.name === 'sqrt' && b.signature && b.description));
  const back = L.routines.find((r) => r.name === 'backsolve');
  assert.ok(back, 'backsolve is callable in ELIMINATE');
  assert.match(back.signature, /^def backsolve\(/);
  assert.equal(back.source, null, 'the Bureau\'s source stays sealed while TRIANGLE is unsolved');
  const open = listing(job, P.libraryFor(job), new Set(['triangle'])).routines.find((r) => r.name === 'backsolve');
  assert.equal(typeof open.source, 'string');
  const relax = demo.jobs.find((j) => j.natives && Object.keys(j.natives).length);
  if (relax) for (const n of listing(relax, P.libraryFor(relax), new Set()).natives) assert.ok(n.signature && n.cost != null, n.name);
  assert.deepEqual(accessesOf(null), { scalarReads: [], scalarWrites: [], indexOnly: [], cellReads: [], cellWrites: [] });
});

test('Run: a breakpoint on the first line of a test stops before it runs', () => {
  const job = campaignJobs.jobs.find((j) => j.id === 'triangle');
  const ctl = startRun(new JobSession(job, job.solutions.intended.sources), new Set(['backsolve:1']));
  assert.equal(ctl.advance(Infinity), 'breakpoint');
  assert.equal(ctl.current.vm.position().line, 1);
  assert.equal(ctl.current.statements, 0);
  ctl.continue();
  assert.equal(ctl.advance(Infinity), 'breakpoint', 'line 1 is the loop: it is reached again');
  assert.ok(ctl.current.statements > 0 || ctl.current.index > 0, 'Continue does not stop where it stood');
});
