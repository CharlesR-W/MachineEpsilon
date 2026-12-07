// Gradual unlocking, guided steps, coach marks and notes are gone (docs/redesign/PLAN.md §2.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const UI = new URL('../src/ui/', import.meta.url);

test('no screen uses the unlock schedule, the tutorial or the notes', () => {
  for (const f of ['tutorial.js', 'notes.js', 'unlocks.js', 'manual-sections.js']) assert.ok(!existsSync(new URL(f, UI)), f);
  for (const f of readdirSync(UI).filter((n) => n.endsWith('.js'))) {
    const src = readFileSync(new URL(f, UI), 'utf8');
    assert.ok(!/from '\.\/(unlocks|tutorial|notes)\.js'/.test(src), `${f} imports the old machinery`);
    assert.ok(!/data-ui=|uiVisible|showAllControls|coach/.test(src), `${f} still refers to unlocks or coach marks`);
  }
});
