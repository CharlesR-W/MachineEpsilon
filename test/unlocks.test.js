// Gradual unlocking, guided steps, coach marks and notes are gone (docs/redesign/PLAN.md §2.3).
// unlocks.js survives only as a legacy stub for the old curriculum test; step F deletes it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { isPointTarget } from '../src/ui/unlocks.js';

const UI = new URL('../src/ui/', import.meta.url);

test('no screen uses the unlock schedule, the tutorial or the notes', () => {
  assert.ok(!existsSync(new URL('tutorial.js', UI)));
  assert.ok(!existsSync(new URL('notes.js', UI)));
  for (const f of readdirSync(UI).filter((n) => n.endsWith('.js') && n !== 'unlocks.js')) {
    const src = readFileSync(new URL(f, UI), 'utf8');
    assert.ok(!/from '\.\/(unlocks|tutorial|notes)\.js'/.test(src), `${f} imports the old machinery`);
    assert.ok(!/data-ui=|uiVisible|showAllControls|coach/.test(src), `${f} still refers to unlocks or coach marks`);
  }
});

test('legacy stub: isPointTarget accepts the old targets and named decks only', () => {
  assert.equal(isPointTarget('run'), true);
  assert.equal(isPointTarget('deck:by hand', ['by hand']), true);
  assert.equal(isPointTarget('deck:other', ['by hand']), false);
  assert.equal(isPointTarget('nowhere'), false);
  assert.equal(isPointTarget(3), false);
  const src = readFileSync(new URL('unlocks.js', UI), 'utf8');
  assert.deepEqual([...src.matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => m[1]), ['isPointTarget']);
});
