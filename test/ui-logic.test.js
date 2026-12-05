// The UI's pure logic: tutorial conditions and controller (INTERFACES §2), keyboard table
// (ONBOARDING §6.6), save migration (ONBOARDING §3.5, PLAN), and player-facing number formats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchCondition, fillPlaceholders, stepHtml, Tutorial, EVENT_FIELDS } from '../src/ui/tutorial.js';
import { KEYS, matchKey, keyHint, keyRows } from '../src/ui/keys.js';
import { normalize, blank, VERSION } from '../src/ui/save-format.js';
import { fmtNum, fmtErr } from '../src/ui/format.js';
import { UI_IDS, unlocksThrough } from '../src/ui/unlocks.js';

const ctx = (over = {}) => ({ source: 's = 0\nfor i = 1 to n\n  s += x[i] * y[i]\n', view: 'value', loadedDeck: 'three items', ...over });
const ev = (name, fields = {}) => ({ name, ...fields });

// ------------------------------------------------------------------ conditions
test('matchCondition: event name and strict equality on fields', () => {
  assert.equal(matchCondition({ on: 'checked' }, ev('checked', { accepted: false, failedDeck: 'x = 40' }), ctx()), true);
  assert.equal(matchCondition({ on: 'checked', accepted: true }, ev('checked', { accepted: false, failedDeck: 'x = 40' }), ctx()), false);
  assert.equal(matchCondition({ on: 'checked', failedDeck: null }, ev('checked', { accepted: true, failedDeck: null }), ctx()), true);
  assert.equal(matchCondition({ on: 'run', deck: 'old numbers in y', passed: false }, ev('run', { deck: 'old numbers in y', passed: false, fault: null }), ctx()), true);
  assert.equal(matchCondition({ on: 'run', deck: 'old numbers in y', passed: false }, ev('run', { deck: 'two by two', passed: false, fault: null }), ctx()), false);
  assert.equal(matchCondition({ on: 'fault', kind: 'unassigned' }, ev('fault', { kind: 'unassigned', line: 2 }), ctx()), true);
  assert.equal(matchCondition({ on: 'fault', kind: 'unassigned' }, ev('step', { line: 2 }), ctx()), false);
  assert.equal(matchCondition({ on: 'hint', k: 2 }, ev('hint', { k: '2' }), ctx()), false);
});

test('matchCondition: source is a regex on all routines, count means at least', () => {
  assert.equal(matchCondition({ on: 'step', source: '\\S' }, ev('step', { line: 1, count: 1, rounded: false }), ctx()), true);
  assert.equal(matchCondition({ on: 'step', source: '\\S' }, ev('step', { line: 1, count: 1, rounded: false }), ctx({ source: '  \n' })), false);
  const noFor = { on: 'checked', accepted: false, source: '^(?![\\s\\S]*\\bfor\\b)' };
  assert.equal(matchCondition(noFor, ev('checked', { accepted: false, failedDeck: 'a' }), ctx({ source: 's = v[1] + v[2]' })), true);
  assert.equal(matchCondition(noFor, ev('checked', { accepted: false, failedDeck: 'a' }), ctx()), false);
  assert.equal(matchCondition({ on: 'step', count: 3 }, ev('step', { count: 2 }), ctx()), false);
  assert.equal(matchCondition({ on: 'step', count: 3 }, ev('step', { count: 5 }), ctx()), true);
  assert.equal(matchCondition({ on: 'deck', source: 'for' }, ev('deck', { deck: 'a', index: 0 }), ctx()), true);    // source with any event
});

test('matchCondition: state conditions need no event', () => {
  assert.equal(matchCondition({ state: 'view', is: 'drift' }, null, ctx({ view: 'drift' })), true);
  assert.equal(matchCondition({ state: 'view', is: 'drift' }, ev('step'), ctx()), false);
  assert.equal(matchCondition({ on: 'next' }, null, ctx()), false);
});

test('placeholders are filled and escaped; variants pick on exact machine values', () => {
  assert.equal(fillPlaceholders('s is {s}; failed on <em>{failedDeck}</em>; {other}', { outs: { s: '108' }, failedDeck: 'a<b' }), 's is 108; failed on <em>a&lt;b</em>; {other}');
  assert.equal(fillPlaceholders('{s} {failedDeck}', { outs: { s: null }, failedDeck: null }), '— —');
  const step = { variants: [{ when: { out: { s: 108 } }, html: 'tie' }, { html: 'other' }], done: { on: 'next' } };
  assert.equal(stepHtml(step, { s: 108 }), 'tie');
  assert.equal(stepHtml(step, { s: 107 }), 'other');
  assert.equal(stepHtml({ html: 'plain' }), 'plain');
});

// ------------------------------------------------------------------ controller
const PRODUCT = {    // INTERFACES §6
  steps: [
    { html: 'Write the routine, then press STEP instead of RUN.', point: 'step', done: { on: 'step', source: '\\S' } },
    { html: 'Keep pressing STEP and watch the tape.', point: 'tape', done: { on: 'step', rounded: true } },
    { html: 'Press RUN to finish this deck and check the others.', point: 'run', done: { on: 'checked', accepted: true } },
  ],
  tips: [{ id: 'unset-s', on: 'fault', kind: 'unassigned', html: 's has no value until you assign one.' }],
};

test('0.2 PRODUCT: one STEP can tick two steps; the tip shows once', () => {
  const t = new Tutorial(PRODUCT, null);
  assert.equal(t.point, 'step');
  let r = t.handle(ev('step', { line: 1, count: 1, rounded: false }), ctx());
  assert.equal(t.step, 1); assert.equal(r.moved, true);
  r = t.handle(ev('step', { line: 3, count: 3, rounded: true }), ctx());
  assert.equal(t.step, 2); assert.equal(t.point, 'run');
  r = t.handle(ev('fault', { kind: 'unassigned', line: 3 }), ctx());
  assert.deepEqual(r.tips.map((x) => x.id), ['unset-s']);
  r = t.handle(ev('fault', { kind: 'unassigned', line: 3 }), ctx());
  assert.deepEqual(r.tips, []);
  t.handle(ev('checked', { accepted: true, failedDeck: null }), ctx());
  assert.equal(t.done, true);
  assert.deepEqual(t.saved(), { step: 3, tips: ['unset-s'] });
  // a rounded first statement ticks steps 1 and 2 with the same event
  const u = new Tutorial(PRODUCT, null);
  u.handle(ev('step', { line: 1, count: 1, rounded: true }), ctx());
  assert.equal(u.step, 2);
});

test('acceptance ends the steps; an already accepted job opens with its steps done', () => {
  const t = new Tutorial(PRODUCT, null);
  const r = t.handle(ev('checked', { accepted: true, failedDeck: null }), ctx());
  assert.equal(t.done, true); assert.deepEqual(r.tips, []);
  assert.equal(new Tutorial(PRODUCT, { step: 1, tips: [] }, { accepted: true }).done, true);
  assert.equal(new Tutorial(PRODUCT, { step: 1, tips: [] }).step, 1);
  assert.equal(new Tutorial(undefined, null).done, true);          // a job without notes
});

const ADD = {    // ONBOARDING §7.2
  steps: [
    { html: 'Press RUN.', point: 'run', done: { on: 'checked' } },
    { html: 'Not accepted: s is {s}.', point: 'editor', done: { on: 'checked', accepted: true } },
    { variants: [{ when: { out: { s: 108 } }, html: 'Accepted. s holds 108.' }, { html: 'Accepted. s holds {s}.' }], done: { on: 'next' }, button: { label: 'Next job ▸', goto: 'next-job' } },
  ],
};

test('0.0 ADD: a failed check, an accepted check, then the Next button', () => {
  const t = new Tutorial(ADD, null);
  t.handle(ev('checked', { accepted: false, failedDeck: 'four numbers' }), ctx());
  assert.equal(t.step, 1); assert.equal(t.failedDeck, 'four numbers');
  t.handle(ev('checked', { accepted: true, failedDeck: null }), ctx());
  assert.equal(t.step, 2);                                          // the `next` step is still shown
  assert.equal(t.handle(ev('edit'), ctx()).moved, false);
  const r = t.handle(ev('next'), ctx());
  assert.equal(t.done, true); assert.equal(r.goto, 'next-job');
  // accepted on the first RUN: step 1 by its condition, step 2 by the same event
  const u = new Tutorial(ADD, null);
  u.handle(ev('checked', { accepted: true, failedDeck: null }), ctx());
  assert.equal(u.step, 2);
});

const SMALL = {    // ONBOARDING §7.2, 0.4
  steps: [
    { html: 'Write e and press RUN.', point: 'run', done: { on: 'checked' } },
    { html: 'It failed on {failedDeck}. Switch to DRIFT.', point: 'drift', needs: 'failed-run', done: { state: 'view', is: 'drift' } },
    { html: 'Restart the deck and STEP through it.', point: 'step', done: { on: 'checked', accepted: true } },
  ],
  tips: [{ id: 'why', on: 'after-accept', html: 'Accepted. To see why the card\'s formula fails…' }],
};

test('0.4: needs a failed run; rewinds when the run is gone; after-accept only when steps were skipped', () => {
  const t = new Tutorial(SMALL, null);
  t.handle(ev('checked', { accepted: false, failedDeck: 'x = 40' }), ctx());
  assert.equal(t.step, 1);
  t.handle(ev('restart', { deck: 'x = 40' }), ctx());                // the failed run is gone
  assert.equal(t.step, 0);
  t.handle(ev('checked', { accepted: false, failedDeck: 'x = 40' }), ctx());
  assert.equal(t.settle(ctx({ view: 'drift' })), true);             // the view changed
  assert.equal(t.step, 2);
  const r = t.handle(ev('checked', { accepted: true, failedDeck: null }), ctx({ view: 'drift' }));
  assert.equal(t.done, true); assert.deepEqual(r.tips, []);         // followed the steps: no tip
  // already in DRIFT when the check fails: steps 1 and 2 tick together
  const u = new Tutorial(SMALL, null);
  u.handle(ev('checked', { accepted: false, failedDeck: 'x = 40' }), ctx({ view: 'drift' }));
  assert.equal(u.step, 2);
  // accepted on the first RUN: step 2 cannot be tested, acceptance marks 2 and 3 done, the tip shows
  const v = new Tutorial(SMALL, null);
  const rv = v.handle(ev('checked', { accepted: true, failedDeck: null }), ctx());
  assert.equal(v.done, true); assert.deepEqual(rv.tips.map((x) => x.id), ['why']);
  // reopening at step 2 with no run on screen goes back to step 1
  assert.equal(new Tutorial(SMALL, { step: 1, tips: [] }).step, 0);
  // a whole-run rejection (failedDeck null) is a run but not a failed run
  const w = new Tutorial(SMALL, null);
  w.handle(ev('checked', { accepted: false, failedDeck: null }), ctx({ view: 'drift' }));
  assert.equal(w.step, 1);
});

test('guidedSteps off: tips are neither shown nor marked shown, steps are still tracked', () => {
  const t = new Tutorial(PRODUCT, null, { guided: false });
  assert.equal(t.point, null);
  const r = t.handle(ev('fault', { kind: 'unassigned', line: 3 }), ctx());
  assert.deepEqual(r.tips, []); assert.deepEqual(t.saved().tips, []);
  t.handle(ev('step', { line: 1, count: 1, rounded: false }), ctx());
  assert.equal(t.step, 1);
  t.hide();
  assert.equal(t.done, true);
});

test('every event in the table has its fields listed', () => {
  for (const name of ['edit', 'step', 'run', 'checked', 'fault', 'compile-error', 'deck', 'restart', 'view', 'pause', 'immediate', 'hint', 'next', 'after-accept']) assert.ok(Array.isArray(EVENT_FIELDS[name]), name);
});

// ------------------------------------------------------------------ keys
const key = (key, mods = {}) => ({ key, code: /^[a-zA-Z]$/.test(key) ? `Key${key.toUpperCase()}` : key, ...mods });

test('keys: the chords of ONBOARDING §6.6', () => {
  assert.equal(matchKey(key('Enter', { ctrlKey: true })), 'run');
  assert.equal(matchKey(key('F5')), 'run');
  assert.equal(matchKey(key('Enter', { ctrlKey: true, shiftKey: true })), 'step');
  assert.equal(matchKey(key('F10')), 'step');
  assert.equal(matchKey(key('F6')), 'fast');
  assert.equal(matchKey(key('F9')), 'fast');
  assert.equal(matchKey(key('Escape')), 'stop');
  assert.equal(matchKey(key('ArrowUp', { altKey: true })), 'deck-prev');
  assert.equal(matchKey(key('ArrowDown', { altKey: true })), 'deck-next');
  assert.equal(matchKey(key('v', { altKey: true })), 'view-value');
  assert.equal(matchKey(key('d', { altKey: true })), 'view-drift');
  assert.equal(matchKey(key('l', { altKey: true })), 'view-log');
  assert.equal(matchKey(key('F1')), 'manual');
});

test('keys: no bare letter or digit is a shortcut, so none can type into the editor', () => {
  for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789') {
    assert.equal(matchKey(key(c)), null, c);
    assert.equal(matchKey(key(c, { shiftKey: true })), null, c);
  }
  assert.equal(matchKey(key('Enter')), null);
  assert.equal(matchKey(key('ArrowUp')), null);
  assert.equal(matchKey(key('v', { altKey: true, ctrlKey: true })), null);
  for (const k of KEYS) for (const chord of k.keys) assert.match(chord, /^(F\d+|Esc|(Ctrl|Alt)\+)/, chord);
  for (const k of KEYS) if (k.ui) assert.ok(UI_IDS.includes(k.ui), k.ui);
});

test('keys: button hints and the Keyboard list', () => {
  assert.equal(keyHint('run'), 'F5');
  assert.equal(keyHint('step'), 'F10');
  assert.equal(keyHint('deck-next'), 'Alt+↓');
  assert.equal(keyRows(() => false).some(([label]) => /STEP/.test(label)), false);     // hidden controls are not listed
  assert.equal(keyRows().length, KEYS.length);
});

// ------------------------------------------------------------------ save migration
const ORDER = ['add', 'total', 'product', 'table', 'small-difference', 'ledger', 'triangle', 'lower', 'eliminate', 'zero'];
const INFO = { order: ORDER, syntax: { add: ['statements'], total: ['for'], product: ['compound-assign'], table: ['matrix-index'], 'small-difference': ['sqrt-divide'], triangle: ['downto'], eliminate: ['calls'] } };
const slot = (sources = null, result = null) => ({ sources, result });
const oldNotice = '# Written in the old order code, which counted from 1. Kept as comments; write the routine below.';
const v1job = (o = {}) => ({ slot: 0, slots: [slot(o.sources, o.result), slot(), slot()], memos: o.memos || [], solved: !!o.solved, skipped: !!o.skipped, ...(o.accepted ? { accepted: o.accepted } : {}) });

function v1save() {    // paused in Chapter 1: ch0 done (ledger skipped over), TRIANGLE accepted, LOWER in progress
  const res = { passed: true, time: 61, size: 3, error: 0.1, hash: 'h', libVersions: {}, memos: 0, at: 1 };
  const acc = { slot: 0, time: 61, size: 3, error: 0.1, libVersions: {}, at: 1 };
  return {
    version: 1, settings: { sound: true, speed: 9, view: 'drift' }, seen: { chapters: [0, 1] }, last: 'lower',
    library: { product: { sources: { inner: 's = 0\n' }, slot: 0, version: 1, from: 'player', at: 1, figures: null } },
    jobs: {
      total: v1job({ solved: true, sources: { total: 's = 0\n' }, result: res, accepted: acc, memos: [0, 1] }),
      product: v1job({ solved: true, sources: { inner: 's = 0\n' }, result: res, accepted: acc }),
      table: v1job({ solved: true }), 'small-difference': v1job({ skipped: true }),
      triangle: v1job({ solved: true, sources: { backsolve: 'x[1] = 0\n' } }),
      lower: v1job({ sources: { forsolve: '# draft\nx[1] = b[1]\n' }, memos: [0] }),
      zero: v1job(),                                    // a record the old chart created; never opened
    },
  };
}

test('migration: a version-1 save paused in Chapter 1 keeps its place and has no notes pending', () => {
  const s = normalize(v1save(), INFO);
  assert.equal(s.version, VERSION);
  assert.equal(s.jobs.add.solved, true);                           // 0.0 ADD counts as done: Chapter 1 stays open
  assert.equal(s.ui.reached, ORDER.indexOf('lower'));
  assert.deepEqual([...s.ui.unlocked].sort(), [...new Set([...unlocksThrough('lower', ORDER), 'zoom', 'pin', 'natives'])].sort());
  assert.deepEqual([...s.ui.introduced].sort(), [...s.ui.unlocked].sort());
  assert.deepEqual(s.ui.syntaxSeen, ['statements', 'for', 'compound-assign', 'matrix-index', 'sqrt-divide', 'downto']);
  assert.equal(s.jobs.total.notes.hints, 2);                        // opened memos become opened hints
  assert.equal(s.jobs.lower.notes.hints, 1);
  assert.equal(s.jobs.lower.slots[0].sources.forsolve, oldNotice + '\n# # draft\n# x[1] = b[1]\n#\n\n');     // drafts are kept as comments
  assert.equal(s.jobs.total.accepted.oldCode, true);
  assert.equal(s.jobs.total.slots[0].result.oldCode, true);
  assert.equal(s.jobs.product.slots[0].result.stale, true);         // PRODUCT's decks changed
  assert.equal(s.jobs.product.accepted.stale, true);
  assert.equal(s.jobs.total.accepted.stale, undefined);
  assert.deepEqual(s.library, {});
  assert.equal(s.archivedLibrary.product.version, 1);
  assert.equal(s.last, 'lower');
  assert.deepEqual(s.settings, { sound: true, speed: blank().settings.speed, view: 'drift', showAllControls: false, guidedSteps: true, theme: 'auto' });
  assert.equal(s.jobs.total.ran, true);
  assert.equal(s.jobs.zero.ran, false);
});

test('migration: an untouched version-1 save stays a fresh profile; a draft alone counts as work', () => {
  const empty = normalize({ version: 1, settings: {}, jobs: { total: v1job(), product: v1job() }, library: {}, seen: {}, last: null }, INFO);
  assert.equal(empty.ui.reached, -1);
  assert.equal(empty.jobs.add, undefined);
  assert.deepEqual(empty.ui.unlocked, []);
  const draft = normalize({ version: 1, jobs: { total: v1job({ sources: { total: 's = 0\n' } }) } }, INFO);
  assert.equal(draft.jobs.add.solved, true);
  assert.equal(draft.ui.reached, ORDER.indexOf('total'));
  assert.ok(draft.ui.unlocked.includes('decks'));
  assert.ok(!draft.ui.unlocked.includes('step'));
});

test('migration: ADD is counted as done even when this build has no such job; a hint alone counts as work', () => {
  const info = { order: ORDER.filter((id) => id !== 'add'), syntax: {} };
  const s = normalize(v1save(), info);
  assert.equal(s.jobs.add.solved, true);
  assert.equal(s.archivedLibrary.product.figures, null);            // measured on PRODUCT's old decks
  const hint = normalize({ version: 1, jobs: { total: v1job({ memos: [0] }) } }, INFO);
  assert.equal(hint.jobs.add.solved, true);
  assert.equal(hint.ui.reached, ORDER.indexOf('total'));
});

test('migration: a draft in the old last chapter survives, and the chapters inserted before it are not marked done', () => {
  const order = [...ORDER, 'survey', 'dominant', 'relax', 'rank-one'];
  const jobs = {};
  for (const id of order.slice(1, order.indexOf('dominant'))) jobs[id] = v1job({ solved: true });
  const s = normalize({ version: 1, jobs: { ...jobs, 'rank-one': v1job({ sources: { update: '# draft\nx[1] = 0\n' } }) }, last: 'rank-one' }, { order, syntax: {} });
  assert.equal(s.jobs.dominant, undefined);
  assert.equal(s.jobs.relax, undefined);
  assert.equal(s.jobs['rank-one'].slots[0].sources.update, oldNotice + '\n# # draft\n# x[1] = 0\n#\n\n');
  assert.equal(s.last, 'rank-one');
  assert.equal(s.ui.reached, order.indexOf('rank-one'));      // controls up to the job they were in
});

test('a version-3 save round-trips; a broken file is refused', () => {
  const s = normalize(v1save(), INFO);
  s.ui.unlocked.push('breakpoints'); s.jobs.lower.notes = { step: 2, tips: ['k0'], hints: 1, texts: ['one', 'one'], fresh: ['fast'] }; s.jobs.lower.view = { deck: 3, checked: 'abc' }; s.settings.showAllControls = true;
  const again = normalize(JSON.parse(JSON.stringify(s)), INFO);
  assert.deepEqual(again, s);
  assert.throws(() => normalize({ version: 4, jobs: {} }, INFO), /version/);
  assert.throws(() => normalize({ version: 2 }, INFO), /job records/);
  assert.throws(() => normalize({ version: 2, jobs: { total: { slots: [] } } }, INFO), /job total/);
  assert.throws(() => normalize(null, INFO));
  assert.deepEqual(normalize(blank(), INFO), blank());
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
const { viewProblems, VIEW_KINDS, GRID_MAX, SERIES_MAX, spyModel, heatModel, fieldModel, chartModel, traceSeries, plotSeries, ticksModel, storeModel, modelFor, decimate, binFor, pow10 } = await import('../src/ui/view-model.js');
const { readOnly, viewArgs, limitRows, limitReason, rowText, allowanceOf, hasStatedLimits, quotasOf, runSamples, runStore, identity } = await import('../src/ui/engine-adapter.js');
const { JobSession, runJob } = await import('../src/engine/index.js');
const demo = await import('../src/jobs/ch99-demo.js');
const campaignJobs = await import('../src/jobs/index.js');
const demoJob = (id) => demo.jobs.find((j) => j.id === id);
const finished = (job, deck = 0, sources = job.solutions.intended.sources) => { const run = new JobSession(job, sources).startDeck(deck, { tracing: true }); run.run(); return run; };

test('views: a declaration is checked; the seven kinds; the demo and the campaign declare sound views', () => {
  assert.deepEqual([...VIEW_KINDS], ['spy', 'heat', 'trace', 'plot', 'ticks', 'field', 'store']);
  assert.deepEqual(viewProblems(undefined), []);
  assert.deepEqual(viewProblems([{ kind: 'spy', title: 'Pattern', data: () => null }, { kind: 'store', title: 'Store' }]), []);
  assert.equal(viewProblems({}).length, 1);
  assert.match(viewProblems([{ kind: 'pie', title: 'x', data() {} }])[0], /unknown kind 'pie'/);
  assert.match(viewProblems([{ kind: 'spy', title: '', data() {} }])[0], /title/);
  assert.match(viewProblems([{ kind: 'spy', title: 'x' }])[0], /data\(test, mem, info\) must be a function/);
  assert.match(viewProblems([{ kind: 'spy', title: 'x', data() {} }, { kind: 'heat', title: 'x', data() {} }])[0], /used twice/);
  assert.match(viewProblems([{ kind: 'spy', title: 'x'.repeat(29), data() {} }])[0], /longer than 28/);
  for (const j of [...demo.jobs, ...campaignJobs.jobs]) assert.deepEqual(viewProblems(j.views), [], j.id);
  // every kind is drawn by some demonstration job
  const kinds = new Set(demo.jobs.flatMap((j) => (j.views || []).map((v) => v.kind)));
  for (const k of VIEW_KINDS) assert.ok(kinds.has(k), `no demonstration of '${k}'`);
});

test('spy: counts, new entries against the pattern as sent, entries not stored, binning of a large grid', () => {
  const m = spyModel({ cells: [[1, 0, 0], [2, 3, 0], [0, 0, null]], base: [[1, 0, 0], [1, 0, 0], [0, 1, 0]] }, { w: 200, h: 200 });
  assert.equal(m.state, 'ok');
  assert.deepEqual([...m.cell], [1, 0, 0, 1, 2, 0, 0, 3, 4]);
  assert.deepEqual(m.counts, { nonzero: 3, fresh: 1, gone: 1, absent: 1 });
  assert.equal(m.summary, '3 not zero · 1 new · 1 now zero · 1 not stored');
  assert.equal(m.bin, 1);
  // threshold: a fraction of the largest size
  assert.equal(spyModel({ cells: [[100, 0.5], [2, 0]], threshold: 0.01 }).counts.nonzero, 2);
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

test('heat and field: log scale by default, zero stays paper, not-a-number is hatched, the largest wins a bin', () => {
  const m = heatModel({ cells: [[1000, 1], [0, -1e-9], [NaN, null]] }, { w: 100, h: 100 }, 6);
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
  assert.equal(heatModel({ cells: [[4, 2], [0, 1]], log: false }).level[1], 0.5);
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
  const samples = [{ call: 1, cycles: 40, values: [0.5, 9] }, { call: 2, cycles: 90, values: [0.05, null] }, { call: 3, cycles: 130, values: [0, 7] }, { call: 4, cycles: 180, values: [-1, 6] }];
  const data = { series: [{ label: 'error', from: 'samples' }, { label: 'other', from: 'samples', channel: 1 }], logy: true, floor: 1e-6, lines: [{ y: 1e-3, label: 'allowed' }] };
  const m = modelFor('trace', data, { samples });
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
  assert.equal(m.xlabel, 'calls');
  assert.equal(modelFor('trace', { ...data, x: 'cycles' }, { samples }).series[0].points[1].x, 90);
  // the previous program's series is drawn under the same label, dashed
  const prev = [{ label: 'error', x: [1, 2], y: [0.9, 0.8] }, { label: 'gone', x: [1], y: [1] }];
  const c = modelFor('trace', data, { samples, previous: prev });
  assert.deepEqual(c.series.map((s) => `${s.role}:${s.label}`), ['previous:error', 'now:error', 'now:other']);
  assert.match(c.summary, /dashed: the previous program on this deck/);
  // nothing yet, and nonsense
  assert.equal(modelFor('trace', data, { samples: [] }).state, 'empty');
  assert.equal(modelFor('trace', { series: [] }, {}).state, 'bad');
  assert.equal(modelFor('trace', { series: [{ label: 'a', from: 7 }] }, {}).state, 'bad');
  assert.equal(modelFor('trace', { series: [{ label: 'a', from: new Array(SERIES_MAX + 1).fill(1) }] }, {}).state, 'bad');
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
  assert.equal(modelFor('trace', { series: [{ label: 'a', from: 'samples' }] }, { samples: new Array(SERIES_MAX + 1).fill({ call: 1, cycles: 1, values: [1] }) }).state, 'bad');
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
});

test('store: lines held newest first, the next to leave, fetches by array and by call, the allowance', () => {
  const tele = {
    lines: 2, words: 4, miss: 20, misses: 5,
    layout: [{ name: 'A', base: 0, lines: 4, rows: 2, perRow: 2 }, { name: 'c', base: 4, lines: 2, rows: 1, perRow: 2 }],
    resident: [1, 4], fetches: [1, 2, 0, 1, 1, 0],
    lastTouches: [{ line: 4, hit: false, evicted: 0 }, { line: 1, hit: true }],
    calls: [{ routine: 'colsums', completed: true, byArray: { A: 3, c: 1 } }, { routine: 'colsums', completed: false, byArray: { A: 1 } }],
  };
  const m = storeModel(tele, { cycles: 130, allowance: 120, finished: true, previous: { layout: tele.layout, fetches: [2, 2, 2, 2, 0, 0] } });
  assert.equal(m.state, 'ok');
  assert.deepEqual(m.slots.map((s) => s.text), ['c · 0–3', 'A row 0 · 4–7']);
  assert.deepEqual(m.slots.map((s) => s.leaves), [false, true]);
  assert.equal(m.free, 0);
  assert.deepEqual(m.perArray.map((a) => [a.name, a.fetches, a.previous]), [['A', 4, 8], ['c', 1, 0]]);
  assert.equal(m.drum, 100);
  assert.equal(m.arithmetic, 30);
  assert.equal(m.over, true);
  assert.equal(m.call.index, 1);
  assert.equal(m.call.completed, false);
  assert.equal(storeModel(tele, { call: 0 }).call.misses, 4);
  assert.deepEqual(m.touches.map((t) => [t.text, t.hit, t.gone]), [['c · 0–3', false, 'A row 0 · 0–3'], ['A row 0 · 4–7', true, null]]);
  assert.equal(m.summary, '5 lines fetched from the drum · 100 drum cycles');
  assert.equal(storeModel(null).state, 'empty');
  assert.equal(storeModel({ lines: 2 }).state, 'bad');
  assert.equal(storeModel({ ...tele, resident: [1] }).free, 1);
});

test('views cannot touch the run: read-only arguments, and a meddling view leaves results and decks as they were', () => {
  const inner = { deep: [1, 2] }, buf = new Float64Array([1, 2, 3, 4]);
  const x = { a: [1, 2, { b: 3 }], f: buf.subarray(1, 3), dv: new DataView(buf.buffer), m: new Map([['k', inner]]), s: new Set([inner]),
    frozen: Object.freeze({ k: inner }), fn() { inner.deep.push(9); }, e: Object.assign(new Error('boom'), { kind: 'cycle-cap' }) };
  x.self = x;
  const r = readOnly(x);
  assert.equal(r.a[2].b, 3);
  assert.equal(r.self, r, 'a cycle is copied as a cycle');
  assert.throws(() => { r.a[0] = 9; }, TypeError);
  assert.throws(() => { r.a[2].b = 9; }, TypeError);
  assert.throws(() => { r.z = 1; }, TypeError);
  assert.throws(() => { delete r.a; }, TypeError);
  assert.throws(() => r.a.push(4), TypeError);
  assert.equal(r.fn, undefined, "the deck's functions are not handed to a view");
  assert.deepEqual([r.e.message, r.e.kind], ['boom', 'cycle-cap']);
  // nothing reachable from the copy is the original, whatever route is taken
  assert.deepEqual([...r.f], [2, 3]);
  r.f.fill(99); r.dv.setFloat64(0, 99); new Float64Array(r.f.buffer).fill(99);
  r.m.get('k').deep === undefined; r.m.set('k', 0);
  assert.throws(() => { Object.getOwnPropertyDescriptor(r.frozen, 'k').value.deep.push(9); }, TypeError);
  assert.throws(() => { [...r.s][0].deep[0] = 9; }, TypeError);
  assert.throws(() => { Reflect.getOwnPropertyDescriptor(r, 'a').value[2].b = 9; }, TypeError);
  assert.deepEqual([...buf], [1, 2, 3, 4]);
  assert.deepEqual(inner, { deep: [1, 2] });
  assert.equal(x.m.get('k'), inner);
  assert.deepEqual(x.a, [1, 2, { b: 3 }]);
  assert.equal(readOnly(7), 7);
  assert.equal(readOnly(null), null);

  const job = demoJob('demo-odd');
  const plain = JSON.stringify(runJob(job, job.solutions.intended.sources));
  const session = new JobSession(job, job.solutions.intended.sources);
  const decksBefore = JSON.stringify(session.decks);
  const run = session.startDeck(0, { tracing: true });
  run.run();
  const resultBefore = JSON.stringify(run.result), memBefore = JSON.stringify(run.snapshot());
  const seen = {};
  for (const v of job.views) {
    try { const out = v.data(...viewArgs(run, job, session.decks[0], 0)); seen[v.title] = out === null || out === undefined ? 'nothing' : 'data'; } catch (e) { seen[v.title] = `threw: ${e.message}`; }
  }
  assert.match(seen.Meddles, /^threw: /);
  assert.match(seen.Throws, /^threw/);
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
  };
  for (const job2 of demo.jobs.filter((j) => j.views)) {
    const s2 = new JobSession(job2, job2.solutions.intended.sources);
    const first = s2.decks.map((_, i) => { const r2 = s2.startDeck(i); r2.run(); return JSON.stringify(r2.result); });
    s2.decks.forEach((deck, i) => { const r2 = s2.startDeck(i, { tracing: true }); r2.run(); attack(...viewArgs(r2, job2, deck, i)); });
    const again = s2.decks.map((_, i) => { const r2 = s2.startDeck(i); r2.run(); return JSON.stringify(r2.result); });
    assert.deepEqual(again, first, `${job2.id}: the same session gives the same results after a view has attacked its arguments`);
  }
  assert.equal(JSON.stringify(run.result), resultBefore, 'the result of the run is as it was');
  assert.equal(JSON.stringify(run.snapshot()), memBefore, 'memory is as it was');
  assert.equal(JSON.stringify(session.decks), decksBefore, 'the decks are as they were');
  assert.equal(JSON.stringify(runJob(job, job.solutions.intended.sources)), plain, 'a check afterwards gives the same result');
  // mem is a copy: writing to it changes nothing in the machine
  const [, mem, info] = viewArgs(run, job, session.decks[0], 0);
  for (const k of Object.keys(mem)) if (Array.isArray(mem[k])) mem[k].length = 0;
  assert.equal(JSON.stringify(run.snapshot()), memBefore);
  assert.throws(() => { info.cycles = 0; }, TypeError);
  assert.throws(() => { info.samples.push(1); }, TypeError);
  assert.deepEqual(Object.keys(info).sort(), ['calls', 'cycles', 'deck', 'dims', 'fault', 'finished', 'loaded', 'p', 'published', 'returned', 'samples', 'state', 'steps', 'store', 'table']);
});

test('every demonstration view draws from a finished run of its job, on every deck', () => {
  const expectQuiet = { 'Nothing yet': 'empty', Throws: 'bad', Nonsense: 'bad', Meddles: 'bad', 'Empty choice': 'empty' };
  for (const job of demo.jobs.filter((j) => j.views)) {
    const session = new JobSession(job, job.solutions.intended.sources);
    session.decks.forEach((deck, i) => {
      const run = session.startDeck(i, { tracing: true });
      run.run();
      for (const v of job.views) {
        let m;
        if (v.kind === 'store') m = storeModel(runStore(run, job, deck), { cycles: run.vm.cycles, allowance: allowanceOf(job, deck), finished: true });
        else {
          let data, args;
          try { args = viewArgs(run, job, deck, i); data = v.data(...args); } catch (e) { m = { state: 'bad', why: e.message }; }
          if (!m) m = modelFor(v.kind, data, { box: { w: 360, h: 180 }, p: job.precision, samples: args[2].samples, width: 300, dot: 9 });
        }
        assert.equal(m.state, expectQuiet[v.title] || 'ok', `${job.id} deck ${i} '${v.title}': ${m.why || ''}`);
      }
    });
  }
  // the wide deck (n = 330) is binned, and its long ties are still there
  const wide = demoJob('demo-wide'), s = new JobSession(wide, wide.solutions.intended.sources);
  const k = s.decks.findIndex((d) => d.dims.n === 330), run = s.startDeck(k, { tracing: true });
  run.run();
  const spy = modelFor('spy', wide.views[0].data(...viewArgs(run, wide, s.decks[k], k)), { box: { w: 360, h: 180 } });
  assert.equal(spy.rows, 330);
  assert.ok(spy.bin >= 4, `bin ${spy.bin}`);
  assert.ok(spy.counts.nonzero > 330);
  // samples reach a trace in the adapter's one form
  const power = demoJob('demo-power'), pr = finished(power);
  const sm = runSamples(pr, power, new JobSession(power, power.solutions.intended.sources).decks[0]);
  assert.ok(sm.length > 5);
  assert.deepEqual(Object.keys(sm[0]).sort(), ['at', 'call', 'cycles', 'values']);
  assert.ok(Array.isArray(sm[0].values));
});

test('limit rows: steps against a stated step limit, cycles against an allowance, calls against a quota, over allowance', () => {
  const fmt = (rows) => rows.map((r) => `${r.id} ${rowText(r)}${r.over ? ' over' : ''}`);
  // a per-deck cycle cap
  assert.deepEqual(fmt(limitRows({}, { cycleCap: 2600 }, { cycles: 1848 })), ['cycles 1 848 of 2 600']);
  assert.deepEqual(fmt(limitRows({}, { cycleCap: 2600 }, {})), ['cycles — of 2 600']);
  assert.deepEqual(limitRows({}, {}, { cycles: 5 }), []);
  // an allowance is the limit shown; the guard behind it is left out
  const drum = { allowance: (d) => 3 * d.m * d.n };
  const rows = limitRows(drum, { dims: { m: 16, n: 8 }, cycleCap: 5000 }, { cycles: 400 });
  assert.deepEqual(fmt(rows), ['cycles 400 of 384 over']);
  assert.equal(rows[0].hard, false);
  assert.equal(allowanceOf(drum, { dims: { m: 2, n: 2 }, allowance: 99 }), 99, "the deck's own allowance comes first");
  assert.equal(allowanceOf({ allowance() { throw new Error('x'); } }, {}), null);
  // steps only when the job states them
  assert.deepEqual(limitRows({ limits: { stepsPerTest: 500 } }, { stepCap: 82 }, { steps: 51 }), []);
  assert.deepEqual(fmt(limitRows({ limits: { stepsStated: true, stepsPerTest: 500 } }, { stepCap: 82 }, { steps: 83 })), ['steps 83 of 82 over']);
  assert.deepEqual(fmt(limitRows({ limits: { stepsStated: true, stepsPerTest: 500 } }, {}, { steps: 3 })), ['steps 3 of 500']);
  // call quotas: the deck's own replaces the job's; a routine not called yet counts 0
  const quota = { limits: { calls: { apply: 40, dot: 5 } } };
  assert.deepEqual(fmt(limitRows(quota, {}, { calls: { apply: 41 } })), ['calls:apply 41 of 40 over', 'calls:dot 0 of 5']);
  assert.deepEqual(quotasOf(quota, { calls: { apply: 12 } }), { apply: 12 });
  assert.deepEqual(fmt(limitRows(quota, {}, {})), ['calls:apply — of 40', 'calls:dot — of 5']);
  assert.equal(hasStatedLimits({}, [{}, {}]), false);
  assert.equal(hasStatedLimits({}, [{ cycleCap: 9 }]), true);
  assert.equal(hasStatedLimits(quota, []), true);
  assert.equal(hasStatedLimits(drum, []), true);
  // the reasons these limits add
  const inner = () => 'the sums are wrong';
  assert.equal(limitReason({ limits: { stepsStated: true } }, { stepCap: 82 }, { fault: { kind: 'step-cap' } }, inner), 'it went over the step limit: at most 82 steps on this deck');
  assert.equal(limitReason({ limits: {} }, { stepCap: 82 }, { fault: { kind: 'step-cap' } }, inner), null);
  assert.equal(limitReason({}, {}, { fault: { kind: 'call-quota', message: 'apply was called 41 times; this deck allows 40' } }, inner), 'apply was called 41 times; this deck allows 40');
  const over = limitReason(drum, { dims: { m: 16, n: 8 } }, { overAllowance: true, cycles: 69032, error: 0.25, checkOk: true }, inner);
  assert.match(over, /^TIME 69 032 is over this deck's allowance of 384 cycles\. The answer itself passed: error 0\.25 of the 1 allowed$/);
  assert.match(limitReason(drum, { dims: { m: 16, n: 8 } }, { overAllowance: true, cycles: 500, error: 7, checkOk: false }, inner), /The answer did not pass either: the sums are wrong$/);
  assert.match(limitReason(drum, { dims: { m: 16, n: 8 } }, { overAllowance: true, cycles: 500, error: 0.5 }, inner), /The answer itself passed/);
  assert.equal(limitReason(drum, {}, { ok: true }, inner), null);
  assert.notEqual(identity('a', { x: 1 }), identity('a', { x: 2 }));
  // the demonstration jobs carry each kind of limit
  const wide = demoJob('demo-wide'), s = new JobSession(wide, wide.solutions.intended.sources);
  assert.deepEqual(limitRows(wide, s.decks[0], {}).map((r) => r.id), ['steps']);
  const failing = Object.values(wide.solutions).find((x) => x.expect !== 'pass');
  const bad = runJob(wide, failing.sources);
  assert.equal(bad.passed, false);
  const d = bad.decks.findIndex((r) => r.fault && r.fault.kind === 'step-cap');
  assert.ok(d >= 0, 'the failing control goes over the stated step limit');
  assert.match(limitReason(wide, s.decks[d], bad.decks[d], inner), /over the step limit: at most [\d ]+ steps on this deck/);
});

// ---- navigation and unlocks need the campaign and a save; the save lives in localStorage in the browser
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
  // every job is open whatever `after` says
  for (const j of P.campaign.jobs) assert.equal(P.jobOpen(j), true);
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

test('entering a track directly: the controls its jobs need are shown, and no more than its entry point gives', () => {
  loadCampaign();
  const by = (id) => P.campaign.byId.get(id);
  // Track 10 stands after Chapter 1: opened on a fresh save, it gives what Chapter 1's last job would
  const drum = by('demo-colsums');
  assert.equal(P.horizonOf(drum), P.jobsIn(1).at(-1));
  const through1 = unlocksThrough(P.jobsIn(1).at(-1).id, P.campaign.order);
  const got = P.scheduledFor(drum);
  for (const id of through1) assert.ok(got.includes(id), `${id} from Chapter 1`);
  for (const id of ['cycles', 'figures', 'step', 'tape', 'deck-load', 'drift', 'jobs', 'manual']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('views') && !got.includes('memory-hierarchy'), 'pictures come by their own trigger');
  P.visit(drum);
  for (const id of ['run', 'step', 'cycles', 'figures', 'decks', 'deck-load', 'views', 'memory-hierarchy']) assert.ok(P.visible(id), `${id} is shown in 10.1 on a fresh save`);
  const late = unlocksThrough(P.campaign.jobs.filter((j) => P.scopeOf(j) === 'core').at(-1).id, P.campaign.order).filter((id) => !got.includes(id));
  assert.ok(late.length > 0);
  for (const id of late) assert.ok(!P.visible(id), `${id} belongs to later chapters and stays hidden`);
  // a track with no `after` stands after Chapter 0
  assert.equal(P.horizonOf(by('demo-odd')), P.jobsIn(0).at(-1));
  // a job that calls library routines gets the library controls whatever its entry point
  assert.ok(P.neededBy({ routines: [{}], library: ['dot'] }).includes('library'));
  assert.ok(P.neededBy({ routines: [{}, {}] }).includes('tabs'));
  assert.ok(P.neededBy({ routines: [{}], limits: { calls: { apply: 4 } } }).includes('cycles'));
  // the core keeps the index rule exactly
  assert.deepEqual(P.scheduledFor(by('total')), unlocksThrough('total', P.campaign.order));
  // a core job's syntax notes count the core only; a track job's count the core up to its entry point and its own track
  const early = P.earlierJobs(drum);
  assert.ok(early.every((j) => (P.scopeOf(j) === 'core' && j.chapter <= 1) || P.scopeOf(j) === 'drum'));
  assert.ok(P.earlierJobs(by('rank-one') || P.scopeJobs('core').at(-1)).every((j) => P.scopeOf(j) === 'core'));
  // opening a core job after the track changes nothing about what the track showed
  P.visit(by('add'));
  assert.ok(P.visible('views'));
});
