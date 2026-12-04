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
  assert.equal(s.jobs.lower.slots[0].sources.forsolve, '# draft\nx[1] = b[1]\n');     // drafts are kept
  assert.equal(s.jobs.product.slots[0].result.stale, true);         // PRODUCT's decks changed
  assert.equal(s.jobs.product.accepted.stale, true);
  assert.equal(s.jobs.total.accepted.stale, undefined);
  assert.equal(s.library.product.version, 1);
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
  assert.equal(s.library.product.figures, null);                    // measured on PRODUCT's old decks
  const hint = normalize({ version: 1, jobs: { total: v1job({ memos: [0] }) } }, INFO);
  assert.equal(hint.jobs.add.solved, true);
  assert.equal(hint.ui.reached, ORDER.indexOf('total'));
});

test('migration: Chapter 7, earned before Chapters 5 and 6 existed, stays open; the new chapters are not marked done', () => {
  const order = [...ORDER, 'survey', 'staircase', 'dominant', 'relax', 'rank-one', 'rank-k'];
  const chapters = { add: 0, total: 0, product: 0, table: 0, 'small-difference': 0, ledger: 0, triangle: 1, lower: 1, eliminate: 1, zero: 1, survey: 4, staircase: 4, dominant: 5, relax: 6, 'rank-one': 7, 'rank-k': 7 };
  const info = { order, chapters, optional: ['ledger', 'staircase'], syntax: {} };
  const jobs = {};
  for (const id of order) if (chapters[id] < 5 && id !== 'add' && id !== 'staircase') jobs[id] = v1job({ solved: true });
  const all = normalize({ version: 1, jobs: { ...jobs, 'rank-one': v1job({ sources: { update: '# draft\n' } }) }, last: 'rank-one' }, info);
  assert.deepEqual(all.ui.granted, [7]);
  assert.equal(all.jobs.dominant, undefined);
  assert.equal(all.jobs['rank-one'].slots[0].sources.update, '# draft\n');
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(all)), info).ui.granted, [7]);
  // earned but not yet opened
  assert.deepEqual(normalize({ version: 1, jobs }, info).ui.granted, [7]);
  // not earned: a required job before Chapter 5 is still to do
  const { survey, ...short } = jobs;
  assert.deepEqual(normalize({ version: 1, jobs: short }, info).ui.granted, []);
  assert.deepEqual(normalize(v1save(), INFO).ui.granted, []);
});

test('a version-2 save round-trips; a broken file is refused', () => {
  const s = normalize(v1save(), INFO);
  s.ui.unlocked.push('breakpoints'); s.jobs.lower.notes = { step: 2, tips: ['k0'], hints: 1, texts: ['one', 'one'], fresh: ['fast'] }; s.jobs.lower.view = { deck: 3, checked: 'abc' }; s.settings.showAllControls = true;
  const again = normalize(JSON.parse(JSON.stringify(s)), INFO);
  assert.deepEqual(again, s);
  assert.throws(() => normalize({ version: 3, jobs: {} }, INFO), /version/);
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
