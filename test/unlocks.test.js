// Unlock table (src/ui/unlocks.js): data integrity and uiVisible semantics.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNLOCKS, UNLOCK_BY_ID, UNLOCK_TRIGGERS, ALWAYS_VISIBLE, UI_IDS, uiVisible, unlocksThrough,
  unlocksForTrigger, anchorOf, isPointTarget, fillNote } from '../src/ui/unlocks.js';
import { jobs } from '../src/jobs/index.js';

const order = jobs.map((j) => j.id);

test('unlocks: table is well formed', () => {
  const ids = new Set();
  for (const u of UNLOCKS) {
    assert.match(u.id, /^[a-z][a-z0-9-]*$/, u.id);
    assert.ok(!ids.has(u.id), `duplicate ${u.id}`); ids.add(u.id);
    assert.ok(!ALWAYS_VISIBLE.includes(u.id), `${u.id} is also always visible`);
    if (u.reserved) { assert.ok(!u.at && !u.on, `${u.id}: reserved entries have no at/on`); continue; }
    assert.ok(!!u.at !== !!u.on, `${u.id}: exactly one of at / on`);
    if (u.at) assert.ok(order.includes(u.at), `${u.id}: at '${u.at}' is not a job`);
    if (u.on) assert.ok(Object.hasOwn(UNLOCK_TRIGGERS, u.on), `${u.id}: unknown trigger ${u.on}`);
    assert.ok(u.note === null || typeof u.note === 'string', `${u.id}: note`);
    if (u.anchor) assert.ok(UI_IDS.includes(u.anchor), `${u.id}: anchor ${u.anchor}`);
  }
  // The store panel of the drum track (Track 10) uses the id that was reserved for it; nothing is reserved now.
  assert.ok(!UNLOCK_BY_ID['memory-hierarchy'].reserved);
  assert.equal(UNLOCK_BY_ID['memory-hierarchy'].on, 'store-job');
  assert.ok(UI_IDS.includes('memory-hierarchy') && UI_IDS.includes('views'));
  assert.ok(!UNLOCKS.some((u) => u.reserved));
});

test('unlocks: no non-optional job introduces more than three controls', () => {
  for (const j of jobs) {
    const n = UNLOCKS.filter((u) => u.at === j.id && u.note !== null && !u.quiet && u.id !== 'board-lines').length;
    assert.ok(n <= 3, `${j.id} introduces ${n} controls`);
  }
  // a player who skips the optional 0.5 gets its control at 1.1, and that is still at most three
  const at = (id) => UNLOCKS.filter((u) => u.at === id && u.note !== null && !u.quiet).length;
  assert.ok(at('ledger') + at('triangle') <= 3);
  // TIME and SIZE do not arrive with the cycle readout, nor slots with FAST
  const when = (id) => UNLOCKS.find((u) => u.id === id).at;
  assert.notEqual(when('figures'), when('cycles'));
  assert.notEqual(when('figures'), 'triangle');
  assert.notEqual(when('slots'), when('fast'));
});

test('uiVisible: always-visible, schedule, show-all, reserved, unknown', () => {
  const none = { unlocked: [] };
  for (const id of ALWAYS_VISIBLE) assert.equal(uiVisible(id, none, {}), true, id);
  assert.equal(uiVisible('step', none, {}), false);
  assert.equal(uiVisible('step', { unlocked: ['step'] }, {}), true);
  assert.equal(uiVisible('step', none, { showAllControls: true }), true);
  assert.equal(uiVisible('step', undefined, undefined), false);
  assert.equal(uiVisible('memory-hierarchy', none, {}), false);
  assert.equal(uiVisible('memory-hierarchy', { unlocked: ['memory-hierarchy'] }, {}), true);
  assert.equal(uiVisible('views', none, { showAllControls: true }), true);
  assert.throws(() => uiVisible('stpe', none, {}), /unknown ui id/);
});

test('unlocksThrough: index rule, visibility only grows, skipped optional job', () => {
  assert.deepEqual(unlocksThrough('total', order), ['decks', 'hints', 'jobs', 'manual', 'skip']);
  assert.ok(unlocksThrough('product', order).includes('step'));
  assert.ok(!unlocksThrough('product', order).includes('drift'));
  // 0.5 LEDGER is optional: a player who goes 0.4 → 1.1 still gets cycles at 1.1.
  assert.ok(!unlocksThrough('small-difference', order).includes('cycles'));
  assert.ok(unlocksThrough('triangle', order).includes('cycles'));
  // Monotone along the campaign.
  let prev = [];
  for (const id of order) {
    const cur = unlocksThrough(id, order);
    for (const x of prev) assert.ok(cur.includes(x), `${x} lost at ${id}`);
    prev = cur;
  }
  assert.deepEqual(unlocksThrough('fx-total', order), []);
  assert.ok(!unlocksThrough(order.at(-1), order).includes('zoom'), 'event unlocks are never scheduled');
  assert.ok(!unlocksThrough(order.at(-1), order).includes('views') && !unlocksThrough(order.at(-1), order).includes('memory-hierarchy'));
});

test('triggers, anchors, point targets, placeholders', () => {
  assert.deepEqual(unlocksForTrigger('array-too-large'), ['zoom']);
  assert.deepEqual(unlocksForTrigger('views-job'), ['views']);
  assert.deepEqual(unlocksForTrigger('store-job'), ['memory-hierarchy']);
  assert.equal(anchorOf('memory-hierarchy'), 'views');
  assert.throws(() => unlocksForTrigger('nope'));
  assert.equal(anchorOf('deck-load'), 'decks');
  assert.equal(anchorOf('step'), 'step');
  assert.ok(isPointTarget('run') && isPointTarget('tape') && isPointTarget('drift'));
  assert.ok(isPointTarget('deck:two zeros', ['two zeros']));
  assert.ok(!isPointTarget('deck:x', ['two zeros']));
  assert.ok(!isPointTarget('verify'));
  assert.equal(fillNote('You may call {routine}, from {owner}. {x}', { routine: 'backsolve', owner: '1.1' }),
    'You may call backsolve, from 1.1. {x}');
});
